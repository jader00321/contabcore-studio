import type {
  SyncClientNoteRecord,
  SyncClientRecord,
  SyncDeltaPayload,
  SyncRevocationCheckResult,
  SyncRevocationReason,
  SyncSnapshotPayload,
  SyncVaultEntryRecord,
  VaultPortalCode,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { appendAuditEvent } from '../audit/audit-service';
import {
  extractBearerToken,
  gateAuth,
  getCurrentSyncSeq,
  inspectTokenRevocation,
  parseOr400,
  type AuthenticatedActor,
  type ServerRuntimeContext,
} from '../auth/auth-middleware';
import { decryptVaultSecret, wipeBuffer } from '../crypto/vault-cipher';
import { requireLicenseFeature } from '../middleware/license-guards';

const DeltaQuerySchema = z.object({ cursor: z.coerce.number().int().min(0) });
type Row = Record<string, unknown>;

interface RawVaultRow {
  id: string;
  client_id: string;
  portal_code: VaultPortalCode;
  label: string;
  username_plain: string | null;
  secret_ciphertext: Buffer;
  secret_iv: Buffer;
  secret_auth_tag: Buffer;
  key_version: number;
  health_status: SyncVaultEntryRecord['healthStatus'];
  last_login_at: string | null;
  updated_at: string;
  sync_seq: number;
}

const SQL = {
  CLIENTS_ALL: 'SELECT * FROM clients WHERE is_deleted = 0 ORDER BY sync_seq ASC',
  CLIENTS_SCOPED:
    'SELECT c.* FROM clients c WHERE c.is_deleted = 0 AND EXISTS (SELECT 1 FROM client_assignments ca WHERE ca.client_id = c.id AND ca.user_id = ? AND ca.is_active = 1) ORDER BY c.sync_seq ASC',
  DELTA_ALL: 'SELECT * FROM clients WHERE is_deleted = 0 AND sync_seq > ? ORDER BY sync_seq ASC',
  DELTA_SCOPED:
    'SELECT DISTINCT c.* FROM clients c JOIN client_assignments ca ON ca.client_id = c.id WHERE c.is_deleted = 0 AND ca.user_id = ? AND ca.is_active = 1 AND (c.sync_seq > ? OR ca.sync_seq > ?) ORDER BY c.sync_seq ASC',
  NOTES: 'SELECT * FROM client_notes ORDER BY sync_seq ASC',
  VAULT: 'SELECT * FROM vault_entries ORDER BY sync_seq ASC',
  ASSIGNED_ON: 'SELECT client_id FROM client_assignments WHERE user_id = ? AND is_active = 1',
  ASSIGNED_DELTA_ON:
    'SELECT DISTINCT client_id FROM client_assignments WHERE user_id = ? AND is_active = 1 AND sync_seq > ?',
  ASSIGNED_DELTA_OFF:
    'SELECT DISTINCT client_id FROM client_assignments WHERE user_id = ? AND is_active = 0 AND sync_seq > ?',
} as const;

const isScoped = (a: AuthenticatedActor) =>
  a.role === 'ACCOUNTANT_WORKER' ||
  (a.role === 'TRUSTED_REMOTE_ADMIN' && a.secretScope !== 'GLOBAL');
const canNotes = (a: AuthenticatedActor) =>
  a.role !== 'ACCOUNTANT_WORKER' && a.offlineCachePolicy === 'FULL_READONLY';
const canVault = (a: AuthenticatedActor) =>
  canNotes(a) && a.canViewSecretsDirect && a.secretScope !== 'NONE';
const idSet = (db: Database.Database, sql: string, ...args: unknown[]) =>
  new Set((db.prepare(sql).all(...args) as Array<{ client_id: string }>).map((r) => r.client_id));

function mapClient(r: Row, dirOnly: boolean): SyncClientRecord {
  const base: SyncClientRecord = {
    id: r.id as string,
    ruc: (r.ruc as string | null) ?? null,
    ultimoDigito: (r.ultimo_digito as number | null) ?? null,
    razonSocial: r.razon_social as string,
    dniTitular: (r.dni_titular as string | null) ?? null,
    lifecycleStatus: r.lifecycle_status as SyncClientRecord['lifecycleStatus'],
    posibleRetorno: r.posible_retorno === 1,
    regimen: r.regimen as SyncClientRecord['regimen'],
    plameMode: r.plame_mode as string,
    sireAfecto: r.sire_afecto === 1,
    esPrico: r.es_prico === 1,
    telefono: (r.telefono as string | null) ?? null,
    isDeleted: r.is_deleted === 1,
    syncSeq: r.sync_seq as number,
    updatedAt: r.updated_at as string,
  };
  return dirOnly
    ? base
    : {
        ...base,
        nombreComercial: (r.nombre_comercial as string | null) ?? null,
        direccion: (r.direccion as string | null) ?? null,
        fechaInicio: (r.fecha_inicio as string | null) ?? null,
        cuentasBancarias: (r.cuentas_bancarias as string | null) ?? null,
      };
}

const mapNote = (n: Row): SyncClientNoteRecord => ({
  id: n.id as string,
  clientId: n.client_id as string,
  noteType: n.note_type as SyncClientNoteRecord['noteType'],
  originSheet: (n.origin_sheet as string | null) ?? null,
  originCell: (n.origin_cell as string | null) ?? null,
  content: n.content as string,
  createdBy: (n.created_by as string | null) ?? null,
  createdAt: n.created_at as string,
  updatedAt: n.updated_at as string,
  syncSeq: n.sync_seq as number,
});

function decryptVaultRows(
  rows: RawVaultRow[],
  vmk: Buffer,
  allowed: ReadonlySet<string> | null,
): SyncVaultEntryRecord[] {
  const out: SyncVaultEntryRecord[] = [];
  for (const r of rows) {
    if (allowed && !allowed.has(r.client_id)) continue;
    const enc = {
      secretCiphertext: r.secret_ciphertext,
      secretIv: r.secret_iv,
      secretAuthTag: r.secret_auth_tag,
      keyVersion: r.key_version,
    };
    const aad = {
      clientId: r.client_id,
      portalCode: r.portal_code,
      vaultEntryId: r.id,
      keyVersion: r.key_version,
    };
    const buf = decryptVaultSecret(vmk, enc, aad);
    let secretPlain: string;
    try {
      secretPlain = buf.toString('utf8');
    } finally {
      wipeBuffer(buf);
    }
    out.push({
      id: r.id,
      clientId: r.client_id,
      portalCode: r.portal_code,
      label: r.label,
      usernamePlain: r.username_plain,
      secretPlain,
      healthStatus: r.health_status,
      lastLoginAt: r.last_login_at,
      updatedAt: r.updated_at,
      syncSeq: r.sync_seq,
    });
  }
  return out;
}

const vaultScopeSet = (db: Database.Database, a: AuthenticatedActor) =>
  a.secretScope === 'GLOBAL' || (a.role === 'OPERATIONAL_ADMIN' && a.secretScope === 'SUPERVISED')
    ? null
    : idSet(db, SQL.ASSIGNED_ON, a.userId);

/** Registra rutas de sincronizacion unidireccional Servidor -> Cliente (/api/v1/sync/*). */
export async function registerSyncRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  app.get('/api/v1/sync/snapshot', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT' || actor.offlineCachePolicy === 'DISABLED') {
      return reply.code(403).send({ error: 'OFFLINE_SYNC_FORBIDDEN' });
    }
    if (!requireLicenseFeature(ctx, 'offlineCache', reply)) return;
    const scoped = isScoped(actor);
    const dirOnly =
      actor.role === 'ACCOUNTANT_WORKER' || actor.offlineCachePolicy !== 'FULL_READONLY';
    const ttlSql = "SELECT offline_cache_ttl_hours FROM studio_settings WHERE id = 'default'";
    const ttl = ctx.db.prepare(ttlSql).get() as { offline_cache_ttl_hours?: number } | undefined;
    const cRows = (
      scoped
        ? ctx.db.prepare(SQL.CLIENTS_SCOPED).all(actor.userId)
        : ctx.db.prepare(SQL.CLIENTS_ALL).all()
    ) as Row[];
    const clients = cRows.map((r) => mapClient(r, dirOnly));
    const allowed = new Set(clients.map((c) => c.id));
    const notes = canNotes(actor)
      ? (ctx.db.prepare(SQL.NOTES).all() as Row[])
          .filter((n) => allowed.has(n.client_id as string))
          .map(mapNote)
      : [];
    const vaultEntries = canVault(actor)
      ? decryptVaultRows(
          ctx.db.prepare(SQL.VAULT).all() as RawVaultRow[],
          ctx.vmk,
          vaultScopeSet(ctx.db, actor),
        )
      : [];
    const issuedAt = ctx.now().toISOString();
    const syncSeq = getCurrentSyncSeq(ctx.db);
    appendAuditEvent(ctx.db, {
      eventType: 'OFFLINE_SYNC_SNAPSHOT',
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      entityType: 'sync_snapshot',
      summary: `Snapshot offline (${actor.offlineCachePolicy})`,
      metadata: {
        syncSeq,
        cachePolicy: actor.offlineCachePolicy,
        clientCount: clients.length,
        vaultEntryCount: vaultEntries.length,
      },
      createdAt: issuedAt,
    });
    const res: SyncSnapshotPayload = {
      syncSeq,
      issuedAt,
      ttlHours: ttl?.offline_cache_ttl_hours ?? 72,
      cachePolicy: actor.offlineCachePolicy,
      userId: actor.userId,
      role: actor.role,
      deviceId: actor.deviceId,
      clients,
      notes,
      vaultEntries,
    };
    return res;
  });

  app.get('/api/v1/sync/delta', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT' || actor.offlineCachePolicy === 'DISABLED') {
      return reply.code(403).send({ error: 'OFFLINE_SYNC_FORBIDDEN' });
    }
    if (!requireLicenseFeature(ctx, 'offlineCache', reply)) return;
    const query = await parseOr400(DeltaQuerySchema, req.query ?? {}, reply);
    if (!query) return;

    const { cursor } = query;
    const scoped = isScoped(actor);
    const dirOnly =
      actor.role === 'ACCOUNTANT_WORKER' || actor.offlineCachePolicy !== 'FULL_READONLY';
    const delSql = 'SELECT id FROM clients WHERE is_deleted = 1 AND sync_seq > ?';
    const delRows = ctx.db.prepare(delSql).all(cursor) as Array<{ id: string }>;
    const revoked = new Set(delRows.map((r) => r.id));
    const activeSet = scoped ? idSet(ctx.db, SQL.ASSIGNED_ON, actor.userId) : null;
    if (activeSet) {
      for (const cid of idSet(ctx.db, SQL.ASSIGNED_DELTA_OFF, actor.userId, cursor)) {
        if (!activeSet.has(cid)) revoked.add(cid);
      }
    }
    const cRows = (
      scoped
        ? ctx.db.prepare(SQL.DELTA_SCOPED).all(actor.userId, cursor, cursor)
        : ctx.db.prepare(SQL.DELTA_ALL).all(cursor)
    ) as Row[];
    const newlyOn =
      scoped || actor.secretScope === 'ASSIGNED'
        ? idSet(ctx.db, SQL.ASSIGNED_DELTA_ON, actor.userId, cursor)
        : new Set<string>();

    const notes = canNotes(actor)
      ? (ctx.db.prepare(SQL.NOTES).all() as Row[])
          .filter(
            (n) =>
              (!activeSet || activeSet.has(n.client_id as string)) &&
              ((n.sync_seq as number) > cursor || newlyOn.has(n.client_id as string)),
          )
          .map(mapNote)
      : [];
    const vaultRows = canVault(actor)
      ? (ctx.db.prepare(SQL.VAULT).all() as RawVaultRow[]).filter(
          (v) => v.sync_seq > cursor || newlyOn.has(v.client_id),
        )
      : [];
    const payload: SyncDeltaPayload = {
      cursor,
      latestSyncSeq: Math.max(cursor, getCurrentSyncSeq(ctx.db)),
      issuedAt: ctx.now().toISOString(),
      cachePolicy: actor.offlineCachePolicy,
      clients: cRows.map((r) => mapClient(r, dirOnly)),
      notes,
      vaultEntries: canVault(actor)
        ? decryptVaultRows(vaultRows, ctx.vmk, vaultScopeSet(ctx.db, actor))
        : [],
      revokedClientIds: [...revoked],
    };
    return payload;
  });

  app.get('/api/v1/sync/revocation-check', async (req, reply) => {
    const token = extractBearerToken(req.headers.authorization);
    const now = ctx.now();
    const info = inspectTokenRevocation(ctx.db, token, ctx.tlsIdentity.serverIdentityPubPem, now);
    if (!info) return reply.code(401).send({ error: 'UNAUTHORIZED' });
    let reason: SyncRevocationReason | undefined;
    if (!info.userIsActive) reason = 'USER_INACTIVE';
    else if (info.deviceIsRevoked) reason = 'DEVICE_REVOKED';
    else if (info.sessionRevoked || info.sessionExpired) reason = 'SESSION_REVOKED';
    else if (info.offlineCachePolicy === 'DISABLED' || info.role === 'TECH_SUPPORT') {
      reason = 'POLICY_DISABLED';
    }
    const res: SyncRevocationCheckResult = {
      revoked: Boolean(reason),
      ...(reason ? { reason } : {}),
      currentPolicy: info.offlineCachePolicy,
      serverTimeUtc: now.toISOString(),
    };
    return res;
  });
}
