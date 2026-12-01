import crypto from 'node:crypto';
import type {
  FindingCategory,
  FindingCommentDto,
  FindingCommentScope,
  FindingDetailDto,
  FindingSeverity,
  FindingStatus,
  UserRole,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { appendAuditEvent } from '../audit/audit-service';
import { canAccessClient, nextSyncSeq, type AuthenticatedActor } from '../auth/auth-middleware';
import { hErr } from './hierarchy-error';

interface RawFindingJoined {
  id: string;
  client_id: string;
  client_ruc: string | null;
  client_razon_social: string;
  campaign_item_id: string | null;
  reported_by: string;
  reporter_full_name: string;
  triaged_by: string | null;
  triager_full_name: string | null;
  escalated_to_boss_by: string | null;
  category: FindingCategory;
  severity: FindingSeverity;
  status: FindingStatus;
  title: string;
  description: string;
  resolution_summary: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  sync_seq: number;
}

interface RawCommentJoined {
  id: string;
  finding_id: string;
  author_user_id: string;
  author_full_name: string;
  author_role: UserRole;
  visibility_scope: FindingCommentScope;
  body: string;
  created_at: string;
  sync_seq: number;
}

export interface ListFindingsFilter {
  status?: FindingStatus;
  severity?: FindingSeverity;
  clientId?: string;
  includeAll?: boolean;
}

const FINDING_SELECT =
  'SELECT f.*, c.ruc AS client_ruc, c.razon_social AS client_razon_social, ur.full_name AS reporter_full_name, ut.full_name AS triager_full_name FROM findings f JOIN clients c ON c.id = f.client_id JOIN users ur ON ur.id = f.reported_by LEFT JOIN users ut ON ut.id = f.triaged_by';

export const isFindingPortfolioScoped = (a: AuthenticatedActor): boolean =>
  a.role === 'ACCOUNTANT_WORKER' ||
  (a.role === 'TRUSTED_REMOTE_ADMIN' && a.secretScope !== 'GLOBAL');

export const assertNotTechRole = (actor: AuthenticatedActor): void => {
  if (actor.role === 'TECH_SUPPORT')
    throw hErr(403, 'FORBIDDEN_ROLE', 'Rol sin acceso a hallazgos.');
};

export interface CoreFindingRow {
  id: string;
  client_id: string;
  reported_by: string;
  status: FindingStatus;
}

export function getCoreFindingOrThrow(db: Database.Database, findingId: string): CoreFindingRow {
  const row = db
    .prepare('SELECT id, client_id, reported_by, status FROM findings WHERE id = ?')
    .get(findingId) as CoreFindingRow | undefined;
  if (!row) throw hErr(404, 'FINDING_NOT_FOUND', 'Hallazgo no encontrado.');
  return row;
}

export function insertFindingCommentRow(
  db: Database.Database,
  findingId: string,
  authorUserId: string,
  scope: FindingCommentScope,
  body: string,
  createdAt: string,
): string {
  const cid = crypto.randomUUID();
  db.prepare(
    'INSERT INTO finding_comments (id, finding_id, author_user_id, visibility_scope, body, created_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(cid, findingId, authorUserId, scope, body, createdAt, nextSyncSeq(db));
  return cid;
}

export function logFindingAudit(
  db: Database.Database,
  actor: AuthenticatedActor,
  eventType: string,
  clientId: string,
  findingId: string,
  summary: string,
  metadata: Record<string, unknown>,
  createdAt: string,
): void {
  appendAuditEvent(db, {
    eventType,
    actorUserId: actor.userId,
    actorRole: actor.role,
    deviceId: actor.deviceId,
    clientId,
    entityType: 'findings',
    entityId: findingId,
    summary,
    metadata,
    createdAt,
  });
}

function loadFindingComments(
  db: Database.Database,
  findingIds: readonly string[],
  includeBossNotes: boolean,
): Map<string, FindingCommentDto[]> {
  const map = new Map<string, FindingCommentDto[]>();
  if (findingIds.length === 0) return map;
  const ph = findingIds.map(() => '?').join(', ');
  const scopeFilter = includeBossNotes ? '' : " AND fc.visibility_scope = 'INTERNAL'";
  const sql = `SELECT fc.*, u.full_name AS author_full_name, u.role AS author_role FROM finding_comments fc JOIN users u ON u.id = fc.author_user_id WHERE fc.finding_id IN (${ph})${scopeFilter} ORDER BY fc.created_at ASC, fc.sync_seq ASC`;
  for (const r of db.prepare(sql).all(...findingIds) as RawCommentJoined[]) {
    const dto: FindingCommentDto = {
      id: r.id,
      findingId: r.finding_id,
      authorUserId: r.author_user_id,
      authorFullName: r.author_full_name,
      authorRole: r.author_role,
      visibilityScope: r.visibility_scope,
      body: r.body,
      createdAt: r.created_at,
      syncSeq: r.sync_seq,
    };
    const list = map.get(r.finding_id);
    if (list) list.push(dto);
    else map.set(r.finding_id, [dto]);
  }
  return map;
}

function mapFindingRow(r: RawFindingJoined, comments: FindingCommentDto[]): FindingDetailDto {
  return {
    id: r.id,
    clientId: r.client_id,
    clientRuc: r.client_ruc,
    clientRazonSocial: r.client_razon_social,
    campaignItemId: r.campaign_item_id,
    reportedBy: r.reported_by,
    reporterFullName: r.reporter_full_name,
    triagedBy: r.triaged_by,
    triagerFullName: r.triager_full_name,
    escalatedToBossBy: r.escalated_to_boss_by,
    category: r.category,
    severity: r.severity,
    status: r.status,
    title: r.title,
    description: r.description,
    resolutionSummary: r.resolution_summary,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    closedAt: r.closed_at,
    syncSeq: r.sync_seq,
    comments,
  };
}

/** Obtiene un hallazgo con comentarios respetando alcance RBAC. */
export function getFindingDetail(
  db: Database.Database,
  actor: AuthenticatedActor,
  findingId: string,
): FindingDetailDto {
  assertNotTechRole(actor);
  const row = db.prepare(`${FINDING_SELECT} WHERE f.id = ?`).get(findingId) as
    RawFindingJoined | undefined;
  if (!row) throw hErr(404, 'FINDING_NOT_FOUND', 'Hallazgo no encontrado.');
  if (
    isFindingPortfolioScoped(actor) &&
    row.reported_by !== actor.userId &&
    !canAccessClient(db, actor, row.client_id)
  ) {
    throw hErr(403, 'FORBIDDEN_CLIENT_SCOPE', 'Hallazgo fuera de cartera asignada.');
  }
  const includeBoss = actor.role === 'SUPERADMIN' || actor.role === 'OPERATIONAL_ADMIN';
  return mapFindingRow(row, loadFindingComments(db, [findingId], includeBoss).get(findingId) ?? []);
}

/** Lista hallazgos filtrados por rol (Jefe por defecto ESCALADO_JEFE, CPA triaje, trabajador cartera). */
export function listFindings(
  db: Database.Database,
  actor: AuthenticatedActor,
  filters?: ListFindingsFilter,
): FindingDetailDto[] {
  assertNotTechRole(actor);
  const clauses = ['c.is_deleted = 0'];
  const params: unknown[] = [];
  if (isFindingPortfolioScoped(actor)) {
    clauses.push(
      '(f.reported_by = ? OR EXISTS (SELECT 1 FROM client_assignments ca WHERE ca.client_id = f.client_id AND ca.user_id = ? AND ca.is_active = 1))',
    );
    params.push(actor.userId, actor.userId);
  }
  if (filters?.status) {
    clauses.push('f.status = ?');
    params.push(filters.status);
  } else if (actor.role === 'SUPERADMIN' && !filters?.includeAll) {
    clauses.push("f.status = 'ESCALADO_JEFE'");
  }
  if (filters?.severity) {
    clauses.push('f.severity = ?');
    params.push(filters.severity);
  }
  if (filters?.clientId) {
    clauses.push('f.client_id = ?');
    params.push(filters.clientId);
  }
  const rows = db
    .prepare(`${FINDING_SELECT} WHERE ${clauses.join(' AND ')} ORDER BY f.updated_at DESC`)
    .all(...params) as RawFindingJoined[];
  const includeBoss = actor.role === 'SUPERADMIN' || actor.role === 'OPERATIONAL_ADMIN';
  const cMap = loadFindingComments(
    db,
    rows.map((r) => r.id),
    includeBoss,
  );
  return rows.map((r) => mapFindingRow(r, cMap.get(r.id) ?? []));
}
