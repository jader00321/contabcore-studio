import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { runImmediateTransaction } from '../db/connection';

export const AUDIT_GENESIS_PREV_HASH = '0'.repeat(64);

export interface AuditHashInput {
  seq: number;
  id: string;
  createdAt: string;
  eventType: string;
  actorUserId: string | null;
  entityType: string;
  entityId: string | null;
  metadataJson: string;
  prevHash: string;
}

export interface AppendAuditEventInput {
  id?: string;
  eventType: string;
  actorUserId?: string | null;
  actorRole?: string | null;
  deviceId?: string | null;
  clientId?: string | null;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown> | string;
  createdAt?: string;
}

export interface AppendedAuditReceipt {
  seq: number;
  id: string;
  prevHash: string;
  entryHash: string;
  createdAt: string;
}

export interface AuditLogRow {
  seq: number;
  id: string;
  event_type: string;
  actor_user_id: string | null;
  actor_role: string | null;
  device_id: string | null;
  client_id: string | null;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  metadata_json: string;
  prev_hash: string;
  entry_hash: string;
  created_at: string;
}

export interface QueryAuditEventsFilter {
  clientId?: string;
  eventType?: string;
  eventTypes?: readonly string[];
  actorUserId?: string;
  entityType?: string;
  from?: string;
  to?: string;
  excludeRoles?: readonly string[];
  excludeEventPrefixes?: readonly string[];
  excludeEntityTypes?: readonly string[];
  limit?: number;
  offset?: number;
}

export interface AuditChainVerificationResult {
  valid: boolean;
  totalEntries: number;
  brokenAtSeq: number | null;
  reason?: string;
}

/**
 * Genera un identificador UUIDv7 ordenable cronologicamente (RFC 9562) usando node:crypto.
 */
export function generateUuidV7(nowMs = Date.now()): string {
  const bytes = crypto.randomBytes(16);
  const ts = BigInt(Math.trunc(nowMs));
  for (let i = 0; i < 6; i++) bytes[i] = Number((ts >> BigInt((5 - i) * 8)) & 0xffn);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const h = bytes.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/**
 * Calcula determinísticamente entry_hash SHA-256 segun la formula exacta de DOC-03 §6.1.
 */
export function computeAuditEntryHash(input: AuditHashInput): string {
  const payload = [
    String(input.seq),
    input.id,
    input.createdAt,
    input.eventType,
    input.actorUserId ?? '',
    input.entityType,
    input.entityId ?? '',
    input.metadataJson,
    input.prevHash,
  ].join('|');
  return crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
}

/**
 * Inserta un asiento inmutable en audit_logs en un unico INSERT dentro de transaccion IMMEDIATE.
 */
export function appendAuditEvent(
  db: Database.Database,
  input: AppendAuditEventInput,
): AppendedAuditReceipt {
  if (!input.eventType.trim() || !input.entityType.trim() || !input.summary.trim()) {
    throw new Error('eventType, entityType y summary son obligatorios en audit_logs.');
  }

  const id = input.id ?? generateUuidV7();
  const createdAt = input.createdAt ?? new Date().toISOString();
  const metadataJson =
    input.metadata === undefined
      ? '{}'
      : typeof input.metadata === 'string'
        ? input.metadata
        : JSON.stringify(input.metadata);
  const actorUserId = input.actorUserId ?? null;
  const entityId = input.entityId ?? null;

  return runImmediateTransaction(db, () => {
    const lastRow = db
      .prepare('SELECT seq, entry_hash FROM audit_logs ORDER BY seq DESC LIMIT 1')
      .get() as { seq: number; entry_hash: string } | undefined;

    const nextSeq = lastRow ? lastRow.seq + 1 : 1;
    const prevHash = lastRow ? lastRow.entry_hash : AUDIT_GENESIS_PREV_HASH;
    const entryHash = computeAuditEntryHash({
      seq: nextSeq,
      id,
      createdAt,
      eventType: input.eventType,
      actorUserId,
      entityType: input.entityType,
      entityId,
      metadataJson,
      prevHash,
    });

    db.prepare(
      'INSERT INTO audit_logs (seq, id, event_type, actor_user_id, actor_role, device_id, client_id, entity_type, entity_id, summary, metadata_json, prev_hash, entry_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(
      nextSeq,
      id,
      input.eventType,
      actorUserId,
      input.actorRole ?? null,
      input.deviceId ?? null,
      input.clientId ?? null,
      input.entityType,
      entityId,
      input.summary,
      metadataJson,
      prevHash,
      entryHash,
      createdAt,
    );
    return { seq: nextSeq, id, prevHash, entryHash, createdAt };
  });
}

function buildAuditWhereClause(filter?: QueryAuditEventsFilter): {
  whereSql: string;
  params: unknown[];
} {
  const filters: [string, string | undefined][] = [
    ['client_id', filter?.clientId],
    ['event_type', filter?.eventType],
    ['entity_type', filter?.entityType],
  ];
  const clauses: string[] = [];
  const params: unknown[] = [];
  for (const [col, val] of filters) {
    if (val) {
      clauses.push(`${col} = ?`);
      params.push(val);
    }
  }
  if (filter?.actorUserId === 'SYSTEM') {
    clauses.push('actor_user_id IS NULL');
  } else if (filter?.actorUserId) {
    clauses.push('actor_user_id = ?');
    params.push(filter.actorUserId);
  }
  if (filter?.eventTypes && filter.eventTypes.length > 0) {
    const placeholders = filter.eventTypes.map(() => '?').join(', ');
    clauses.push(`event_type IN (${placeholders})`);
    params.push(...filter.eventTypes);
  }
  if (filter?.from) {
    clauses.push('created_at >= ?');
    params.push(filter.from);
  }
  if (filter?.to) {
    const normalizedTo = /^\d{4}-\d{2}-\d{2}$/.test(filter.to)
      ? `${filter.to}T23:59:59.999Z`
      : filter.to;
    clauses.push('created_at <= ?');
    params.push(normalizedTo);
  }
  if (filter?.excludeRoles && filter.excludeRoles.length > 0) {
    const placeholders = filter.excludeRoles.map(() => '?').join(', ');
    clauses.push(`(actor_role IS NULL OR actor_role NOT IN (${placeholders}))`);
    params.push(...filter.excludeRoles);
  }
  if (filter?.excludeEventPrefixes) {
    for (const prefix of filter.excludeEventPrefixes) {
      const escaped = prefix.replace(/[\\%_]/g, '\\$&');
      clauses.push("event_type NOT LIKE ? ESCAPE '\\'");
      params.push(`${escaped}%`);
    }
  }
  if (filter?.excludeEntityTypes && filter.excludeEntityTypes.length > 0) {
    const placeholders = filter.excludeEntityTypes.map(() => '?').join(', ');
    clauses.push(`entity_type NOT IN (${placeholders})`);
    params.push(...filter.excludeEntityTypes);
  }
  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  return { whereSql, params };
}

/**
 * Consulta eventos de audit_logs con filtros parametrizados ordenados del mas reciente al mas antiguo.
 */
export function queryAuditEvents(
  db: Database.Database,
  filter?: QueryAuditEventsFilter,
): AuditLogRow[] {
  const { whereSql, params } = buildAuditWhereClause(filter);
  const limit = Math.min(Math.max(filter?.limit ?? 100, 1), 1000);
  const offset = Math.max(filter?.offset ?? 0, 0);
  return db
    .prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY seq DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as AuditLogRow[];
}

/**
 * Cuenta el total de filas de audit_logs coincidentes con los filtros aplicados.
 */
export function countAuditEvents(db: Database.Database, filter?: QueryAuditEventsFilter): number {
  const { whereSql, params } = buildAuditWhereClause(filter);
  const row = db.prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${whereSql}`).get(...params) as {
    cnt: number;
  };
  return row.cnt;
}

/**
 * Verifica integralmente la cadena secuencial y criptografica SHA-256 de audit_logs.
 */
export function verifyAuditChain(db: Database.Database): AuditChainVerificationResult {
  const rows = db
    .prepare(
      'SELECT seq, id, event_type, actor_user_id, entity_type, entity_id, metadata_json, prev_hash, entry_hash, created_at FROM audit_logs ORDER BY seq ASC',
    )
    .all() as Omit<AuditLogRow, 'actor_role' | 'device_id' | 'client_id' | 'summary'>[];

  let expectedPrevHash = AUDIT_GENESIS_PREV_HASH;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index]!;
    const expectedSeq = index + 1;
    if (row.seq !== expectedSeq) {
      return {
        valid: false,
        totalEntries: rows.length,
        brokenAtSeq: expectedSeq,
        reason: `Salto de secuencia en seq=${expectedSeq}.`,
      };
    }
    if (row.prev_hash !== expectedPrevHash) {
      return {
        valid: false,
        totalEntries: rows.length,
        brokenAtSeq: row.seq,
        reason: `Ruptura prev_hash en seq=${row.seq}.`,
      };
    }
    const recomputed = computeAuditEntryHash({
      seq: row.seq,
      id: row.id,
      createdAt: row.created_at,
      eventType: row.event_type,
      actorUserId: row.actor_user_id,
      entityType: row.entity_type,
      entityId: row.entity_id,
      metadataJson: row.metadata_json,
      prevHash: row.prev_hash,
    });
    if (row.entry_hash !== recomputed) {
      return {
        valid: false,
        totalEntries: rows.length,
        brokenAtSeq: row.seq,
        reason: `Discrepancia entry_hash en seq=${row.seq}.`,
      };
    }
    expectedPrevHash = row.entry_hash;
  }

  return { valid: true, totalEntries: rows.length, brokenAtSeq: null };
}
