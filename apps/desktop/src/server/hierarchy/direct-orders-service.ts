import crypto from 'node:crypto';
import {
  AckDirectOrderRequestSchema,
  CompleteDirectOrderRequestSchema,
  CreateDirectOrderRequestSchema,
  type AckDirectOrderRequest,
  type CompleteDirectOrderRequest,
  type CreateDirectOrderRequest,
  type DirectOrderDto,
  type DirectOrderStatus,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { appendAuditEvent } from '../audit/audit-service';
import { canAccessClient, nextSyncSeq, type AuthenticatedActor } from '../auth/auth-middleware';
import { runImmediateTransaction } from '../db/connection';
import type { SocketHub } from '../realtime/socket-hub';
import { fetchOrderById } from './direct-orders-queries';
import { hErr } from './hierarchy-error';

export { listDirectOrders, type ListDirectOrdersFilter } from './direct-orders-queries';

interface CoreOrderRow {
  id: string;
  issued_by: string;
  assigned_to: string;
  client_id: string | null;
  status: DirectOrderStatus;
}

const getCoreOrderOrThrow = (db: Database.Database, orderId: string): CoreOrderRow => {
  const row = db
    .prepare('SELECT id, issued_by, assigned_to, client_id, status FROM direct_orders WHERE id = ?')
    .get(orderId) as CoreOrderRow | undefined;
  if (!row) throw hErr(404, 'DIRECT_ORDER_NOT_FOUND', 'Orden directa no encontrada.');
  return row;
};

/** Emite una o mas Ordenes Directas prioritarias (exclusivo SUPERADMIN, RF-39). */
export function issueDirectOrder(
  db: Database.Database,
  socketHub: SocketHub,
  actor: AuthenticatedActor,
  rawInput: CreateDirectOrderRequest,
  nowUtc: Date = new Date(),
): { primaryOrder: DirectOrderDto; createdOrders: DirectOrderDto[] } {
  if (actor.role !== 'SUPERADMIN') {
    throw hErr(403, 'FORBIDDEN_ROLE', 'Unicamente SUPERADMIN puede emitir ordenes directas.');
  }
  const parsed = CreateDirectOrderRequestSchema.safeParse(rawInput);
  if (!parsed.success)
    throw hErr(400, 'VALIDATION_ERROR', 'Datos de orden invalidos.', parsed.error);
  const d = parsed.data;

  const assignee = db
    .prepare('SELECT id, role, is_active FROM users WHERE id = ?')
    .get(d.assignedTo) as { id: string; role: string; is_active: number } | undefined;
  if (!assignee || assignee.is_active !== 1)
    throw hErr(404, 'ASSIGNEE_NOT_FOUND', 'Destinatario no activo.');
  if (assignee.role === 'TECH_SUPPORT')
    throw hErr(400, 'INVALID_ASSIGNEE', 'No se asignan ordenes a TECH_SUPPORT.');

  const targetClients: Array<string | null> = d.clientIds?.length
    ? [...new Set(d.clientIds)]
    : d.clientId
      ? [d.clientId]
      : [null];

  const chkClient = db.prepare('SELECT id, is_deleted FROM clients WHERE id = ?');
  for (const cid of targetClients) {
    if (cid === null) continue;
    const cli = chkClient.get(cid) as { id: string; is_deleted: number } | undefined;
    if (!cli || cli.is_deleted === 1)
      throw hErr(404, 'CLIENT_NOT_FOUND', `Cliente no existe: ${cid}`);
  }

  const nowIso = nowUtc.toISOString();
  const ids = runImmediateTransaction(db, () => {
    const ins = db.prepare(
      "INSERT INTO direct_orders (id, issued_by, assigned_to, client_id, title, instructions, priority, status, due_at, acked_at, completed_at, evidence_note, evidence_download_id, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, 'EMITIDA', ?, NULL, NULL, NULL, NULL, ?, ?, ?)",
    );
    return targetClients.map((cid) => {
      const id = crypto.randomUUID();
      ins.run(
        id,
        actor.userId,
        d.assignedTo,
        cid,
        d.title,
        d.instructions,
        d.priority,
        d.dueAt ?? null,
        nowIso,
        nowIso,
        nextSyncSeq(db),
      );
      return { id, clientId: cid };
    });
  });

  for (const item of ids) {
    appendAuditEvent(db, {
      eventType: 'DIRECT_ORDER_ISSUED',
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      clientId: item.clientId,
      entityType: 'direct_orders',
      entityId: item.id,
      summary: `Orden directa ${d.priority}: ${d.title}`,
      metadata: { assignedTo: d.assignedTo, priority: d.priority, dueAt: d.dueAt ?? null },
      createdAt: nowIso,
    });
    socketHub.emitOrderIssued({
      orderId: item.id,
      assignedToUserId: d.assignedTo,
      priority: d.priority,
    });
  }

  const createdOrders = ids.map((item) => fetchOrderById(db, item.id));
  return { primaryOrder: createdOrders[0]!, createdOrders };
}

/** Registra acuse de lectura del destinatario sobre la orden directa. */
export function acknowledgeDirectOrder(
  db: Database.Database,
  socketHub: SocketHub,
  actor: AuthenticatedActor,
  orderId: string,
  rawInput?: AckDirectOrderRequest,
  nowUtc: Date = new Date(),
): DirectOrderDto {
  if (actor.role === 'TECH_SUPPORT') throw hErr(403, 'FORBIDDEN_ROLE', 'Rol sin acceso a ordenes.');
  const parsed = AckDirectOrderRequestSchema.safeParse(rawInput ?? {});
  if (!parsed.success)
    throw hErr(400, 'VALIDATION_ERROR', 'Datos de acuse invalidos.', parsed.error);

  const row = getCoreOrderOrThrow(db, orderId);
  if (row.assigned_to !== actor.userId) {
    throw hErr(
      403,
      'FORBIDDEN_ORDER_ASSIGNEE',
      'Solo el destinatario asignado puede acusar lectura.',
    );
  }
  if (row.status === 'COMPLETADA' || row.status === 'CANCELADA') {
    throw hErr(409, 'INVALID_ORDER_STATE', `La orden esta en estado ${row.status}.`);
  }

  const nextStatus: DirectOrderStatus = parsed.data.inProgress ? 'EN_PROGRESO' : 'LEIDA';
  const nowIso = nowUtc.toISOString();
  runImmediateTransaction(db, () => {
    db.prepare(
      'UPDATE direct_orders SET status = ?, acked_at = COALESCE(acked_at, ?), updated_at = ?, sync_seq = ? WHERE id = ?',
    ).run(nextStatus, nowIso, nowIso, nextSyncSeq(db), orderId);
  });

  appendAuditEvent(db, {
    eventType: 'DIRECT_ORDER_ACKNOWLEDGED',
    actorUserId: actor.userId,
    actorRole: actor.role,
    deviceId: actor.deviceId,
    clientId: row.client_id,
    entityType: 'direct_orders',
    entityId: orderId,
    summary: `Acuse de orden directa (${nextStatus})`,
    metadata: { status: nextStatus },
    createdAt: nowIso,
  });
  socketHub.emitOrderUpdated({
    orderId,
    assignedToUserId: row.assigned_to,
    issuedByUserId: row.issued_by,
    status: nextStatus,
    updatedByUserId: actor.userId,
  });
  return fetchOrderById(db, orderId);
}

/** Cierra orden directa exigiendo evidencia obligatoria (downloadId valido y/o completionNote >= 5). */
export function completeDirectOrder(
  db: Database.Database,
  socketHub: SocketHub,
  actor: AuthenticatedActor,
  orderId: string,
  rawInput: CompleteDirectOrderRequest,
  nowUtc: Date = new Date(),
): DirectOrderDto {
  if (actor.role === 'TECH_SUPPORT') throw hErr(403, 'FORBIDDEN_ROLE', 'Rol sin acceso a ordenes.');
  const row = getCoreOrderOrThrow(db, orderId);
  if (row.assigned_to !== actor.userId && actor.role !== 'SUPERADMIN') {
    throw hErr(
      403,
      'FORBIDDEN_ORDER_ASSIGNEE',
      'Solo el destinatario o SUPERADMIN puede completar la orden.',
    );
  }
  if (row.status === 'COMPLETADA' || row.status === 'CANCELADA') {
    throw hErr(409, 'INVALID_ORDER_STATE', `La orden esta en estado ${row.status}.`);
  }

  const parsed = CompleteDirectOrderRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw hErr(
      400,
      'ORDER_EVIDENCE_REQUIRED',
      'Debe adjuntar evidencia o nota minima de 5 caracteres.',
      parsed.error,
    );
  }

  const dlId = (parsed.data.downloadId ?? parsed.data.evidenceDownloadId)?.trim() || null;
  const note = (parsed.data.completionNote ?? parsed.data.evidenceNote)?.trim() || null;
  if (dlId) {
    const dl = db.prepare('SELECT id, client_id FROM client_downloads WHERE id = ?').get(dlId) as
      { id: string; client_id: string } | undefined;
    if (!dl) throw hErr(404, 'DOWNLOAD_NOT_FOUND', 'Descarga de evidencia no existe.');
    if (row.client_id !== null && dl.client_id !== row.client_id) {
      throw hErr(400, 'EVIDENCE_CLIENT_MISMATCH', 'La constancia pertenece a otra empresa.');
    }
    if (row.client_id === null && !canAccessClient(db, actor, dl.client_id)) {
      throw hErr(403, 'FORBIDDEN_CLIENT_SCOPE', 'Evidencia fuera de cartera.');
    }
  }

  const nowIso = nowUtc.toISOString();
  runImmediateTransaction(db, () => {
    db.prepare(
      "UPDATE direct_orders SET status = 'COMPLETADA', acked_at = COALESCE(acked_at, ?), completed_at = ?, evidence_note = ?, evidence_download_id = ?, updated_at = ?, sync_seq = ? WHERE id = ?",
    ).run(nowIso, nowIso, note, dlId, nowIso, nextSyncSeq(db), orderId);
  });

  appendAuditEvent(db, {
    eventType: 'DIRECT_ORDER_COMPLETED',
    actorUserId: actor.userId,
    actorRole: actor.role,
    deviceId: actor.deviceId,
    clientId: row.client_id,
    entityType: 'direct_orders',
    entityId: orderId,
    summary: 'Orden directa completada con evidencia verificada',
    metadata: { evidenceDownloadId: dlId, evidenceNote: note },
    createdAt: nowIso,
  });
  socketHub.emitOrderUpdated({
    orderId,
    assignedToUserId: row.assigned_to,
    issuedByUserId: row.issued_by,
    status: 'COMPLETADA',
    updatedByUserId: actor.userId,
  });
  return fetchOrderById(db, orderId);
}
