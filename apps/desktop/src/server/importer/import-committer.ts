import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { appendAuditEvent } from '../audit/audit-service';
import type { AuthenticatedActor } from '../auth/auth-middleware';
import { createHotSqliteBackup, runImmediateTransaction } from '../db/connection';
import { persistSingleClient } from './import-client-persister';
import type { DryRunPlanResult } from './importer-types';

export * from './import-templates-repo';

export interface CommitImportOptions {
  sourceFilename: string;
  sourceSha256: string;
  templateId?: string | null;
  backupDir?: string;
  nowIso?: string;
  preImportBackupHook?: (destPath: string) => Promise<void>;
  onRowPersisted?: (index: number, clientId: string) => void;
}

export interface CommitImportReceipt {
  batchId: string;
  preImportBackupId: string;
  preImportBackupPath: string;
  createdCount: number;
  updatedCount: number;
  duplicatesResolved: number;
  commentsRescued: number;
  spacesTrimmed: number;
  formulasHandled: number;
  rucErrorsFixed: number;
  rowsWithoutRuc: number;
}

export class ImportCommitError extends Error {
  readonly code: 'UNRESOLVED_IMPORT_CONFLICTS' | 'BACKUP_PRE_IMPORT_FAILED';
  constructor(code: ImportCommitError['code'], message: string) {
    super(message);
    this.name = 'ImportCommitError';
    this.code = code;
  }
}

const SQL_INSERT_BATCH =
  'INSERT INTO import_batches (id, source_filename, source_sha256, template_id, pre_import_backup_id, total_rows_read, created_count, updated_count, duplicates_resolved, comments_rescued, spaces_trimmed, formulas_handled, ruc_errors_fixed, rows_without_ruc, status, summary_json, executed_by, executed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';

function resolveBackupDir(db: Database.Database, overrideDir?: string): string {
  if (overrideDir) return overrideDir;
  if (db.name && db.name !== ':memory:') return path.join(path.dirname(db.name), 'backups');
  throw new ImportCommitError(
    'BACKUP_PRE_IMPORT_FAILED',
    'backupDir requerido para respaldo PRE_IMPORT.',
  );
}

async function createPreImportBackup(
  db: Database.Database,
  actor: AuthenticatedActor,
  batchId: string,
  nowIso: string,
  options: CommitImportOptions,
): Promise<{ backupId: string; backupPath: string }> {
  const dir = resolveBackupDir(db, options.backupDir);
  const fileName = `pre-import-${nowIso.replace(/[:.]/g, '-')}-${batchId.slice(0, 8)}.sqlite`;
  const destPath = path.join(dir, fileName);
  const backupId = crypto.randomUUID();
  const insBak =
    'INSERT INTO backup_history (id, target_type, file_name, destination_path_or_id, size_bytes, sha256, status, trigger_mode, triggered_by, origin_device_id, error_message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
  try {
    if (options.preImportBackupHook) await options.preImportBackupHook(destPath);
    else await createHotSqliteBackup(db, destPath);
    const buf = fs.readFileSync(destPath);
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    db.prepare(insBak).run(
      backupId,
      'LOCAL',
      fileName,
      destPath,
      buf.length,
      sha,
      'EXITOSO',
      'PRE_IMPORT',
      actor.userId,
      actor.deviceId,
      null,
      nowIso,
    );
    return { backupId, backupPath: destPath };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Fallo creando respaldo PRE_IMPORT.';
    try {
      db.prepare(insBak).run(
        backupId,
        'LOCAL',
        fileName,
        destPath,
        0,
        '0'.repeat(64),
        'FALLIDO',
        'PRE_IMPORT',
        actor.userId,
        actor.deviceId,
        msg.slice(0, 240),
        nowIso,
      );
    } catch {
      /* secondary */
    }
    throw new ImportCommitError('BACKUP_PRE_IMPORT_FAILED', `Importacion abortada (RN-18): ${msg}`);
  }
}

/** Ejecuta respaldo PRE_IMPORT obligatorio (RN-18) y persiste atomicamente el lote Excel bajo transaccion IMMEDIATE. */
export async function commitExcelImport(
  db: Database.Database,
  vmk: Buffer,
  actor: AuthenticatedActor,
  plan: DryRunPlanResult,
  options: CommitImportOptions,
): Promise<CommitImportReceipt> {
  if (!plan.report.canCommit) {
    throw new ImportCommitError(
      'UNRESOLVED_IMPORT_CONFLICTS',
      'Existen duplicados o filas sin RUC sin resolver antes del commit.',
    );
  }
  const batchId = crypto.randomUUID();
  const nowIso = options.nowIso ?? new Date().toISOString();
  const backup = await createPreImportBackup(db, actor, batchId, nowIso, options);
  const m = plan.report.metrics;
  const tagCache = new Map<string, string>();
  const defCache = new Map<string, string>();

  try {
    let createdCount = 0;
    let updatedCount = 0;
    runImmediateTransaction(db, () => {
      plan.operations.forEach((op, index) => {
        const res = persistSingleClient(db, vmk, actor, op, nowIso, tagCache, defCache);
        if (res.mode === 'INSERT') createdCount++;
        else updatedCount++;
        options.onRowPersisted?.(index, res.clientId);
      });
      const summaryJson = JSON.stringify({
        metrics: { ...m, newClientsCount: createdCount, updateClientsCount: updatedCount },
        warningsCount: plan.report.warnings.length,
      });
      const head = [
        batchId,
        options.sourceFilename,
        options.sourceSha256,
        options.templateId ?? null,
        backup.backupId,
      ];
      const counts = [
        m.totalRowsRead,
        createdCount,
        updatedCount,
        m.duplicatesResolved,
        m.commentsRescued,
      ];
      const forensic = [m.spacesTrimmed, m.formulasHandled, m.rucErrorsFixed, m.rowsWithoutRuc];
      db.prepare(SQL_INSERT_BATCH).run(
        ...head,
        ...counts,
        ...forensic,
        'COMMITTED',
        summaryJson,
        actor.userId,
        nowIso,
      );
      appendAuditEvent(db, {
        eventType: 'EXCEL_IMPORT_COMMITTED',
        actorUserId: actor.userId,
        actorRole: actor.role,
        deviceId: actor.deviceId,
        entityType: 'import_batches',
        entityId: batchId,
        summary: `Importacion Excel ${options.sourceFilename}: ${createdCount} creados, ${updatedCount} actualizados`,
        metadata: {
          batchId,
          preImportBackupId: backup.backupId,
          createdCount,
          updatedCount,
          commentsRescued: m.commentsRescued,
        },
        createdAt: nowIso,
      });
    });
    return {
      batchId,
      preImportBackupId: backup.backupId,
      preImportBackupPath: backup.backupPath,
      createdCount,
      updatedCount,
      duplicatesResolved: m.duplicatesResolved,
      commentsRescued: m.commentsRescued,
      spacesTrimmed: m.spacesTrimmed,
      formulasHandled: m.formulasHandled,
      rucErrorsFixed: m.rucErrorsFixed,
      rowsWithoutRuc: m.rowsWithoutRuc,
    };
  } catch (err) {
    const errMsg = (err instanceof Error ? err.message : 'Fallo en commit Excel').slice(0, 240);
    try {
      const head = [
        batchId,
        options.sourceFilename,
        options.sourceSha256,
        options.templateId ?? null,
        backup.backupId,
      ];
      const counts = [m.totalRowsRead, 0, 0, m.duplicatesResolved, m.commentsRescued];
      const forensic = [m.spacesTrimmed, m.formulasHandled, m.rucErrorsFixed, m.rowsWithoutRuc];
      db.prepare(SQL_INSERT_BATCH).run(
        ...head,
        ...counts,
        ...forensic,
        'FAILED',
        JSON.stringify({ error: errMsg }),
        actor.userId,
        nowIso,
      );
      appendAuditEvent(db, {
        eventType: 'EXCEL_IMPORT_FAILED',
        actorUserId: actor.userId,
        actorRole: actor.role,
        deviceId: actor.deviceId,
        entityType: 'import_batches',
        entityId: batchId,
        summary: `Importacion Excel revertida tras fallo: ${errMsg}`,
        metadata: { batchId, preImportBackupId: backup.backupId, error: errMsg },
        createdAt: nowIso,
      });
    } catch {
      /* secondary */
    }
    throw err;
  }
}
