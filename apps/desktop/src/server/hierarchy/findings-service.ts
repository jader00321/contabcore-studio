import crypto from 'node:crypto';
import {
  AddFindingCommentRequestSchema,
  CreateFindingRequestSchema,
  EscalateFindingRequestSchema,
  ResolveFindingRequestSchema,
  TriageFindingRequestSchema,
  type AddFindingCommentRequest,
  type CreateFindingRequest,
  type EscalateFindingRequest,
  type FindingDetailDto,
  type FindingStatus,
  type ResolveFindingRequest,
  type TriageFindingRequest,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { canAccessClient, nextSyncSeq, type AuthenticatedActor } from '../auth/auth-middleware';
import { runImmediateTransaction } from '../db/connection';
import type { SocketHub } from '../realtime/socket-hub';
import {
  assertNotTechRole,
  getCoreFindingOrThrow,
  getFindingDetail,
  insertFindingCommentRow,
  isFindingPortfolioScoped,
  logFindingAudit,
} from './findings-queries';
import { hErr } from './hierarchy-error';

export { getFindingDetail, listFindings, type ListFindingsFilter } from './findings-queries';

/** Crea un hallazgo operativo dirigido a la bandeja de triaje del Contador Principal (OPERATIONAL_ADMIN). */
export function createFinding(
  db: Database.Database,
  socketHub: SocketHub,
  actor: AuthenticatedActor,
  rawInput: CreateFindingRequest,
  nowUtc: Date = new Date(),
): FindingDetailDto {
  assertNotTechRole(actor);
  const parsed = CreateFindingRequestSchema.safeParse(rawInput);
  if (!parsed.success)
    throw hErr(400, 'VALIDATION_ERROR', 'Datos de hallazgo invalidos.', parsed.error);
  const d = parsed.data;
  const cli = db.prepare('SELECT id, is_deleted FROM clients WHERE id = ?').get(d.clientId) as
    { id: string; is_deleted: number } | undefined;
  if (!cli || cli.is_deleted === 1) throw hErr(404, 'CLIENT_NOT_FOUND', 'Cliente no existe.');
  if (!canAccessClient(db, actor, d.clientId))
    throw hErr(403, 'FORBIDDEN_CLIENT_SCOPE', 'Empresa fuera de cartera.');
  if (d.campaignItemId) {
    const ci = db
      .prepare('SELECT id, client_id FROM campaign_items WHERE id = ?')
      .get(d.campaignItemId) as { id: string; client_id: string } | undefined;
    if (!ci) throw hErr(404, 'CAMPAIGN_ITEM_NOT_FOUND', 'Item de campana no existe.');
    if (ci.client_id !== d.clientId)
      throw hErr(400, 'CAMPAIGN_ITEM_CLIENT_MISMATCH', 'Item pertenece a otro cliente.');
  }

  const id = crypto.randomUUID();
  const nowIso = nowUtc.toISOString();
  runImmediateTransaction(db, () => {
    db.prepare(
      "INSERT INTO findings (id, client_id, campaign_item_id, reported_by, triaged_by, escalated_to_boss_by, category, severity, status, title, description, resolution_summary, created_at, updated_at, closed_at, sync_seq) VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, 'ABIERTO', ?, ?, NULL, ?, ?, NULL, ?)",
    ).run(
      id,
      d.clientId,
      d.campaignItemId ?? null,
      actor.userId,
      d.category,
      d.severity,
      d.title,
      d.description,
      nowIso,
      nowIso,
      nextSyncSeq(db),
    );
  });

  logFindingAudit(
    db,
    actor,
    'FINDING_CREATED',
    d.clientId,
    id,
    `Hallazgo ${d.severity}: ${d.title}`,
    { category: d.category, severity: d.severity },
    nowIso,
  );
  socketHub.emitFindingCreated({ findingId: id, clientId: d.clientId, severity: d.severity });
  return getFindingDetail(db, actor, id);
}

/** Agrega un comentario en un hallazgo respetando alcance de cliente y visibility_scope. */
export function addFindingComment(
  db: Database.Database,
  actor: AuthenticatedActor,
  findingId: string,
  rawInput: AddFindingCommentRequest,
  nowUtc: Date = new Date(),
): FindingDetailDto {
  assertNotTechRole(actor);
  const parsed = AddFindingCommentRequestSchema.safeParse(rawInput);
  if (!parsed.success) throw hErr(400, 'VALIDATION_ERROR', 'Comentario invalido.', parsed.error);
  const existing = getCoreFindingOrThrow(db, findingId);
  if (
    isFindingPortfolioScoped(actor) &&
    existing.reported_by !== actor.userId &&
    !canAccessClient(db, actor, existing.client_id)
  ) {
    throw hErr(403, 'FORBIDDEN_CLIENT_SCOPE', 'Hallazgo fuera de cartera.');
  }
  const scope = parsed.data.visibilityScope;
  if (
    scope === 'BOSS_ESCALATION_NOTE' &&
    actor.role !== 'OPERATIONAL_ADMIN' &&
    actor.role !== 'SUPERADMIN'
  ) {
    throw hErr(
      403,
      'FORBIDDEN_VISIBILITY_SCOPE',
      'Solo Contador Principal o Jefe publican notas de escalamiento.',
    );
  }

  const nowIso = nowUtc.toISOString();
  const cid = runImmediateTransaction(db, () => {
    const commentId = insertFindingCommentRow(
      db,
      findingId,
      actor.userId,
      scope,
      parsed.data.body,
      nowIso,
    );
    db.prepare('UPDATE findings SET updated_at = ?, sync_seq = ? WHERE id = ?').run(
      nowIso,
      nextSyncSeq(db),
      findingId,
    );
    return commentId;
  });
  logFindingAudit(
    db,
    actor,
    'FINDING_COMMENT_ADDED',
    existing.client_id,
    findingId,
    'Comentario agregado a hallazgo',
    { commentId: cid, visibilityScope: scope },
    nowIso,
  );
  return getFindingDetail(db, actor, findingId);
}

/** Triaje operativo por Contador Principal o Jefe: solicita aclaracion o resuelve localmente. */
export function triageOrClarifyFinding(
  db: Database.Database,
  socketHub: SocketHub,
  actor: AuthenticatedActor,
  findingId: string,
  rawInput: TriageFindingRequest,
  nowUtc: Date = new Date(),
): FindingDetailDto {
  if (actor.role !== 'OPERATIONAL_ADMIN' && actor.role !== 'SUPERADMIN') {
    throw hErr(403, 'FORBIDDEN_ROLE', 'Solo Contador Principal o Jefe ejecutan triaje.');
  }
  const parsed = TriageFindingRequestSchema.safeParse(rawInput);
  if (!parsed.success)
    throw hErr(400, 'VALIDATION_ERROR', 'Datos de triaje invalidos.', parsed.error);
  const existing = getCoreFindingOrThrow(db, findingId);
  if (existing.status === 'CERRADO')
    throw hErr(409, 'FINDING_ALREADY_CLOSED', 'El hallazgo ya esta cerrado.');
  if (existing.status === 'ESCALADO_JEFE' && actor.role !== 'SUPERADMIN') {
    throw hErr(409, 'FINDING_ALREADY_ESCALATED', 'Hallazgo ya escalado al Jefe.');
  }

  const d = parsed.data;
  const isClarify = d.action === 'REQUEST_CLARIFICATION' || d.status === 'EN_TRIAJE_CONTADOR';
  const nextStatus: FindingStatus = isClarify ? 'EN_TRIAJE_CONTADOR' : (d.status ?? 'RESUELTO');
  const summary = isClarify ? null : (d.resolutionSummary ?? d.comment ?? '').trim();
  const commentText = (d.comment ?? summary ?? '').trim();
  const nowIso = nowUtc.toISOString();

  runImmediateTransaction(db, () => {
    db.prepare(
      'UPDATE findings SET status = ?, triaged_by = ?, resolution_summary = COALESCE(?, resolution_summary), closed_at = ?, updated_at = ?, sync_seq = ? WHERE id = ?',
    ).run(
      nextStatus,
      actor.userId,
      summary,
      isClarify ? null : nowIso,
      nowIso,
      nextSyncSeq(db),
      findingId,
    );
    if (commentText)
      insertFindingCommentRow(db, findingId, actor.userId, 'INTERNAL', commentText, nowIso);
  });

  logFindingAudit(
    db,
    actor,
    'FINDING_TRIAGED',
    existing.client_id,
    findingId,
    `Triaje: ${existing.status} -> ${nextStatus}`,
    { previousStatus: existing.status, newStatus: nextStatus },
    nowIso,
  );
  socketHub.emitFindingUpdated(existing.reported_by, {
    findingId,
    clientId: existing.client_id,
    status: nextStatus,
    updatedByUserId: actor.userId,
  });
  return getFindingDetail(db, actor, findingId);
}

/** Escala un hallazgo filtrado al Jefe (exclusivo OPERATIONAL_ADMIN; bloquea salto directo RN-16). */
export function escalateFindingToBoss(
  db: Database.Database,
  socketHub: SocketHub,
  actor: AuthenticatedActor,
  findingId: string,
  rawInput: EscalateFindingRequest,
  nowUtc: Date = new Date(),
): FindingDetailDto {
  if (actor.role === 'ACCOUNTANT_WORKER' || actor.role === 'TRUSTED_REMOTE_ADMIN') {
    throw hErr(
      403,
      'DIRECT_BOSS_ESCALATION_FORBIDDEN',
      'No puede escalar directo al Jefe sin triaje del Contador Principal.',
    );
  }
  if (actor.role !== 'OPERATIONAL_ADMIN') {
    throw hErr(403, 'FORBIDDEN_ROLE', 'Unicamente OPERATIONAL_ADMIN escala hallazgos al Jefe.');
  }
  const parsed = EscalateFindingRequestSchema.safeParse(rawInput);
  if (!parsed.success)
    throw hErr(400, 'VALIDATION_ERROR', 'escalationNote minimo 5 caracteres.', parsed.error);

  const existing = getCoreFindingOrThrow(db, findingId);
  if (
    existing.status === 'ESCALADO_JEFE' ||
    existing.status === 'RESUELTO' ||
    existing.status === 'CERRADO'
  ) {
    throw hErr(409, 'INVALID_FINDING_STATE', `No escalable desde estado ${existing.status}.`);
  }

  const nowIso = nowUtc.toISOString();
  runImmediateTransaction(db, () => {
    db.prepare(
      "UPDATE findings SET status = 'ESCALADO_JEFE', triaged_by = COALESCE(triaged_by, ?), escalated_to_boss_by = ?, updated_at = ?, sync_seq = ? WHERE id = ?",
    ).run(actor.userId, actor.userId, nowIso, nextSyncSeq(db), findingId);
    insertFindingCommentRow(
      db,
      findingId,
      actor.userId,
      'BOSS_ESCALATION_NOTE',
      parsed.data.escalationNote,
      nowIso,
    );
  });

  logFindingAudit(
    db,
    actor,
    'FINDING_ESCALATED_TO_BOSS',
    existing.client_id,
    findingId,
    'Hallazgo escalado al Jefe tras triaje CPA',
    { escalationNote: parsed.data.escalationNote },
    nowIso,
  );
  socketHub.emitFindingEscalated({
    findingId,
    clientId: existing.client_id,
    escalatedByUserId: actor.userId,
  });
  return getFindingDetail(db, actor, findingId);
}

/** Decision gerencial final exclusiva de SUPERADMIN sobre hallazgo en estado ESCALADO_JEFE. */
export function decideEscalatedFinding(
  db: Database.Database,
  socketHub: SocketHub,
  actor: AuthenticatedActor,
  findingId: string,
  rawInput: ResolveFindingRequest,
  nowUtc: Date = new Date(),
): FindingDetailDto {
  if (actor.role !== 'SUPERADMIN')
    throw hErr(403, 'FORBIDDEN_ROLE', 'Unicamente SUPERADMIN decide casos escalados.');
  const parsed = ResolveFindingRequestSchema.safeParse(rawInput);
  if (!parsed.success)
    throw hErr(400, 'VALIDATION_ERROR', 'resolutionSummary minimo 5 caracteres.', parsed.error);

  const existing = getCoreFindingOrThrow(db, findingId);
  if (existing.status !== 'ESCALADO_JEFE')
    throw hErr(409, 'FINDING_NOT_ESCALATED', `Estado actual ${existing.status}.`);

  const nowIso = nowUtc.toISOString();
  const { resolutionSummary, finalStatus } = parsed.data;
  runImmediateTransaction(db, () => {
    db.prepare(
      'UPDATE findings SET status = ?, resolution_summary = ?, closed_at = ?, updated_at = ?, sync_seq = ? WHERE id = ?',
    ).run(finalStatus, resolutionSummary, nowIso, nowIso, nextSyncSeq(db), findingId);
    insertFindingCommentRow(db, findingId, actor.userId, 'INTERNAL', resolutionSummary, nowIso);
  });

  logFindingAudit(
    db,
    actor,
    'FINDING_BOSS_DECIDED',
    existing.client_id,
    findingId,
    `Decision final Gerencia: ${finalStatus}`,
    { finalStatus, resolutionSummary },
    nowIso,
  );
  socketHub.emitFindingUpdated(existing.reported_by, {
    findingId,
    clientId: existing.client_id,
    status: finalStatus,
    updatedByUserId: actor.userId,
  });
  return getFindingDetail(db, actor, findingId);
}
