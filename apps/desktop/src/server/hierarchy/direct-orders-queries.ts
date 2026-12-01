import type { DirectOrderDto, DirectOrderPriority, DirectOrderStatus } from '@contabcore/shared';
import type Database from 'better-sqlite3';
import type { AuthenticatedActor } from '../auth/auth-middleware';
import { hErr } from './hierarchy-error';

interface RawOrderJoined {
  id: string;
  issued_by: string;
  issuer_full_name: string;
  assigned_to: string;
  assignee_full_name: string;
  client_id: string | null;
  client_ruc: string | null;
  client_razon_social: string | null;
  title: string;
  instructions: string;
  priority: DirectOrderPriority;
  status: DirectOrderStatus;
  due_at: string | null;
  acked_at: string | null;
  completed_at: string | null;
  evidence_note: string | null;
  evidence_download_id: string | null;
  evidence_file_name: string | null;
  evidence_relative_path: string | null;
  created_at: string;
  updated_at: string;
  sync_seq: number;
}

export interface ListDirectOrdersFilter {
  assignedTo?: string;
  status?: DirectOrderStatus;
  priority?: DirectOrderPriority;
  clientId?: string;
}

const ORDER_SELECT =
  'SELECT o.*, ui.full_name AS issuer_full_name, ua.full_name AS assignee_full_name, c.ruc AS client_ruc, c.razon_social AS client_razon_social, cd.file_name AS evidence_file_name, cd.relative_path AS evidence_relative_path FROM direct_orders o JOIN users ui ON ui.id = o.issued_by JOIN users ua ON ua.id = o.assigned_to LEFT JOIN clients c ON c.id = o.client_id LEFT JOIN client_downloads cd ON cd.id = o.evidence_download_id';

function mapOrderRow(r: RawOrderJoined): DirectOrderDto {
  return {
    id: r.id,
    issuedBy: r.issued_by,
    issuerFullName: r.issuer_full_name,
    assignedTo: r.assigned_to,
    assigneeFullName: r.assignee_full_name,
    clientId: r.client_id,
    clientRuc: r.client_ruc,
    clientRazonSocial: r.client_razon_social,
    title: r.title,
    instructions: r.instructions,
    priority: r.priority,
    status: r.status,
    dueAt: r.due_at,
    ackedAt: r.acked_at,
    completedAt: r.completed_at,
    evidenceNote: r.evidence_note,
    evidenceDownloadId: r.evidence_download_id,
    evidenceFileName: r.evidence_file_name,
    evidenceRelativePath: r.evidence_relative_path,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    syncSeq: r.sync_seq,
  };
}

export const fetchOrderById = (db: Database.Database, orderId: string): DirectOrderDto =>
  mapOrderRow(db.prepare(`${ORDER_SELECT} WHERE o.id = ?`).get(orderId) as RawOrderJoined);

/** Lista ordenes directas (SUPERADMIN global; resto de roles solo asignadas a su usuario). */
export function listDirectOrders(
  db: Database.Database,
  actor: AuthenticatedActor,
  filters?: ListDirectOrdersFilter,
): DirectOrderDto[] {
  if (actor.role === 'TECH_SUPPORT') throw hErr(403, 'FORBIDDEN_ROLE', 'Rol sin acceso a ordenes.');
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (actor.role !== 'SUPERADMIN') {
    clauses.push('o.assigned_to = ?');
    params.push(actor.userId);
  } else if (filters?.assignedTo) {
    clauses.push('o.assigned_to = ?');
    params.push(filters.assignedTo);
  }
  if (filters?.status) {
    clauses.push('o.status = ?');
    params.push(filters.status);
  }
  if (filters?.priority) {
    clauses.push('o.priority = ?');
    params.push(filters.priority);
  }
  if (filters?.clientId) {
    clauses.push('o.client_id = ?');
    params.push(filters.clientId);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const orderSql =
    "ORDER BY CASE WHEN o.status IN ('EMITIDA','LEIDA','EN_PROGRESO') THEN 0 ELSE 1 END, CASE o.priority WHEN 'CRITICA' THEN 0 WHEN 'URGENTE' THEN 1 ELSE 2 END, COALESCE(o.due_at, '9999-12-31') ASC, o.created_at DESC";
  return (
    db.prepare(`${ORDER_SELECT} ${where} ${orderSql}`).all(...params) as RawOrderJoined[]
  ).map(mapOrderRow);
}
