import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AuditLogEntryDto,
  SqliteDiagnosticCommandName,
  SqliteDiagnosticsStatusDto,
} from '@contabcore/shared';
import type { ServerRuntimeContext } from '../auth/auth-middleware';
import { recordBackupHistoryAndAudit } from '../backups/backup-history-repo';
import { createHotSqliteBackup } from '../db/connection';
import type { AuditLogRow, QueryAuditEventsFilter } from './audit-service';

export const OP_ADMIN_AUDIT_SCOPE: Pick<
  QueryAuditEventsFilter,
  'excludeRoles' | 'excludeEventPrefixes' | 'excludeEntityTypes'
> = {
  excludeRoles: ['SUPERADMIN', 'TECH_SUPPORT'],
  excludeEventPrefixes: [
    'TECH_',
    'VAULT_',
    'BACKUP_',
    'AUDIT_',
    'USB_DEVICE_',
    'STUDIO_SETTINGS_',
    'LICENSE_',
    'RECOVERY_',
  ],
  excludeEntityTypes: [
    'vault_entries',
    'backup_history',
    'authorized_usb_devices',
    'studio_settings',
    'license_state',
    'audit_logs',
    'system_updates',
  ],
};

const FREE_SQL_PATTERN =
  /(;|--|\b(?:SELECT|UPDATE|DELETE|DROP|PRAGMA|INSERT|ALTER|ATTACH|DETACH|REINDEX)\b)/i;

export function mapAuditRowToDto(row: AuditLogRow): AuditLogEntryDto {
  return {
    seq: row.seq,
    id: row.id,
    eventType: row.event_type,
    actorUserId: row.actor_user_id,
    actorRole: row.actor_role,
    deviceId: row.device_id,
    clientId: row.client_id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    summary: row.summary,
    metadataJson: row.metadata_json,
    prevHash: row.prev_hash,
    entryHash: row.entry_hash,
    createdAt: row.created_at,
  };
}

export function resolveDbPathInfo(ctx: ServerRuntimeContext): {
  dbLocalPath: string;
  readOnlyUri: string;
} {
  const dbName = typeof ctx.db.name === 'string' && ctx.db.name.length > 0 ? ctx.db.name : '';
  const dbLocalPath = ctx.dbPath ?? (dbName || ':memory:');
  const readOnlyUri =
    dbLocalPath === ':memory:'
      ? 'file::memory:?mode=ro'
      : `file:${path.resolve(dbLocalPath).replace(/\\/g, '/')}?mode=ro`;
  return { dbLocalPath, readOnlyUri };
}

export function readSqliteStatus(ctx: ServerRuntimeContext): SqliteDiagnosticsStatusDto {
  const { dbLocalPath, readOnlyUri } = resolveDbPathInfo(ctx);
  const journalMode = String(
    ctx.db.pragma('journal_mode', { simple: true }) ?? 'wal',
  ).toLowerCase();
  let dbSizeBytes = 0;
  let walSizeBytes = 0;
  if (dbLocalPath !== ':memory:' && fs.existsSync(dbLocalPath)) {
    dbSizeBytes = fs.statSync(dbLocalPath).size;
    if (fs.existsSync(`${dbLocalPath}-wal`)) walSizeBytes = fs.statSync(`${dbLocalPath}-wal`).size;
  } else {
    const pages = Number(ctx.db.pragma('page_count', { simple: true }) ?? 0);
    const size = Number(ctx.db.pragma('page_size', { simple: true }) ?? 4096);
    dbSizeBytes = Math.max(0, pages * size);
  }
  let schemaVersion = '001';
  try {
    const row = ctx.db
      .prepare('SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1')
      .get() as { version?: string } | undefined;
    if (row?.version) schemaVersion = row.version;
  } catch {
    schemaVersion = '001';
  }
  return {
    journalMode,
    dbSizeBytes,
    walSizeBytes,
    schemaVersion,
    dbLocalPath,
    readOnlyUri,
    vaultEncryptionNote:
      'Cifrado AES-256-GCM activo en vault_entries (secretos ilegibles incluso con ?mode=ro).',
  };
}

export function detectForbiddenSqlSnippet(rawBody: unknown): string | null {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) return 'INVALID_BODY';
  const record = rawBody as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== 'command') return `DISALLOWED_KEY:${key}`;
    const value = record[key];
    if (typeof value === 'string' && FREE_SQL_PATTERN.test(value)) return value.slice(0, 80);
  }
  return null;
}

/** Aplica scrubber regex sin mutar UUIDs/timestamps, retornando texto sanitizado y conteo. */
export function sanitizeDiagnosticText(rawText: string): {
  sanitizedContent: string;
  redactedItemsCount: number;
} {
  let redactedItemsCount = 0;
  const scrub = (text: string, re: RegExp, fn: (...args: string[]) => string): string =>
    text.replace(re, (...m: string[]) => {
      redactedItemsCount += 1;
      return fn(...m);
    });
  let next = scrub(
    rawText,
    /((?:\\"|")(?:secret|password|passphrase|vmk|token|recoveryKey|clave_sol|secret_ciphertext|auth_tag|iv)(?:\\"|")\s*:\s*(?:\\"|"))([^"\\]*(?:\\[^"][^"\\]*)*)((?:\\"|"))/gi,
    (_m, pre, val, post) => {
      if (val === '[SECRETO_REDACTADO]') redactedItemsCount -= 1;
      return `${pre}[SECRETO_REDACTADO]${post}`;
    },
  );
  next = scrub(
    next,
    /(\b(?:secret|password|passphrase|vmk|token|recoveryKey|clave_sol)=)([^\s,;]+)/gi,
    (_m, pre) => `${pre}[SECRETO_REDACTADO]`,
  );
  next = scrub(next, /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, () => 'Bearer [TOKEN_REDACTADO]');
  next = scrub(next, /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, () => '[EMAIL_REDACTADO]');
  next = scrub(next, /(?<![0-9a-fA-F-])\d{11}(?![0-9a-fA-F-])/g, () => '[RUC_REDACTADO]');
  next = scrub(next, /(?<![0-9a-fA-F-])\d{8}(?![0-9a-fA-F-])/g, () => '[DNI_REDACTADO]');
  return { sanitizedContent: next, redactedItemsCount };
}

export async function runPreVacuumBackup(
  ctx: ServerRuntimeContext,
  actorUserId: string,
  actorDeviceId: string,
  nowIso: string,
): Promise<{ backupPath: string; backupId: string }> {
  const { dbLocalPath } = resolveDbPathInfo(ctx);
  const backupDir =
    ctx.backupDir ??
    (dbLocalPath !== ':memory:'
      ? path.join(path.dirname(dbLocalPath), 'backups')
      : path.join(os.tmpdir(), 'contabcore-maintenance-backups'));
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = nowIso
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, '')
    .replace('T', '_');
  const fileName = `pre-maintenance-vacuum-${stamp}-${crypto.randomBytes(3).toString('hex')}.sqlite`;
  const backupPath = path.join(backupDir, fileName);

  await createHotSqliteBackup(ctx.db, backupPath);
  const bytes = fs.readFileSync(backupPath);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const backupId = recordBackupHistoryAndAudit(ctx.db, {
    targetType: 'LOCAL',
    fileName,
    destinationPathOrId: backupPath,
    sizeBytes: bytes.length,
    sha256,
    status: 'EXITOSO',
    triggerMode: 'PRE_RESTORE',
    triggeredBy: actorUserId,
    actorRole: 'TECH_SUPPORT',
    originDeviceId: actorDeviceId,
    eventType: 'BACKUP_PRE_MAINTENANCE_CREATED',
    summary: `Respaldo preventivo previo a VACUUM: ${fileName}`,
    metadata: { reason: 'PRE_MAINTENANCE', operation: 'vacuum', backupPath },
    createdAt: nowIso,
  });
  return { backupPath, backupId };
}

export function executeWhitelistedSqliteOp(
  ctx: ServerRuntimeContext,
  command: SqliteDiagnosticCommandName,
): { ok: boolean; summary: string; details: string } {
  switch (command) {
    case 'quick_check':
    case 'integrity_check': {
      const rows = ctx.db.pragma(command) as Array<Record<string, string>>;
      const values = rows.map((r) => String(Object.values(r)[0] ?? 'unknown'));
      const ok = values.length > 0 && values.every((v) => v.toLowerCase() === 'ok');
      return {
        ok,
        summary: `PRAGMA ${command}: ${ok ? 'ok' : 'con inconsistencias'}`,
        details: values.slice(0, 20).join(' | '),
      };
    }
    case 'wal_checkpoint_truncate': {
      const rows = ctx.db.pragma('wal_checkpoint(TRUNCATE)') as Array<Record<string, number>>;
      const stats = rows[0] ?? { busy: 0, log: 0, checkpointed: 0 };
      const ok = Number(stats.busy ?? 0) === 0;
      return {
        ok,
        summary: ok
          ? 'PRAGMA wal_checkpoint(TRUNCATE) completado sin bloqueos'
          : 'PRAGMA wal_checkpoint(TRUNCATE) reporto paginas ocupadas',
        details: JSON.stringify(stats),
      };
    }
    case 'vacuum':
      ctx.db.exec('VACUUM');
      return {
        ok: true,
        summary: 'VACUUM completado con respaldo preventivo previo registrado',
        details: 'Compactacion de paginas libres y reconstruccion de indices finalizada.',
      };
  }
}
