import {
  PLAME_MODES,
  sanitizeInvisibleSpaces,
  TAX_REGIMES,
  isValidRucMod11,
} from '@contabcore/shared';
import { z } from 'zod';
import { appendAuditEvent } from '../audit/audit-service';
import type { AuthenticatedActor, ServerRuntimeContext } from '../auth/auth-middleware';

const optStr = z.string().nullable().optional();

export const PatchClientSchema = z.object({
  ruc: z.string().refine(isValidRucMod11, 'RUC invalido por Modulo 11').nullable().optional(),
  razonSocial: z.string().trim().min(1).optional(),
  nombreComercial: z.string().trim().nullable().optional(),
  dniTitular: z
    .string()
    .regex(/^\d{8}$/)
    .nullable()
    .optional(),
  regimen: z.enum(TAX_REGIMES).optional(),
  plameMode: z.enum(PLAME_MODES).optional(),
  sireAfecto: z.boolean().optional(),
  esPrico: z.boolean().optional(),
  direccion: optStr,
  telefono: optStr,
});

export const AssignClientsSchema = z.object({
  clientIds: z.array(z.string().uuid()).min(1),
  userId: z.string().uuid(),
  assignmentRole: z
    .enum(['PRIMARY_ACCOUNTANT', 'TRUSTED_ADMIN_SCOPE', 'BACKUP_SUPPORT'])
    .default('PRIMARY_ACCOUNTANT'),
});

export const ClientNoteSchema = z.object({
  noteType: z
    .enum(['EXCEL_COMMENT', 'OPERATIONAL', 'LIFECYCLE', 'TAX_ALERT'])
    .default('OPERATIONAL'),
  content: z.string().trim().min(1),
  originSheet: optStr,
  originCell: optStr,
});

export const ClientTagSchema = z.object({
  name: z.string().trim().min(1),
  colorHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default('#1E40AF'),
  description: optStr,
});

export const CustomFieldDefSchema = z.object({
  fieldKey: z.string().regex(/^[a-z][a-z0-9_]*$/),
  label: z.string().trim().min(1),
  fieldType: z.enum(['TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'SELECT']),
  optionsJson: optStr,
  isRequired: z.boolean().default(false),
  displayOrder: z.number().int().default(0),
});

export type ClientListQuery = Record<string, string | undefined>;

export const CLIENT_SQL = {
  INSERT:
    "INSERT INTO clients (id, ruc, razon_social, nombre_comercial, dni_titular, lifecycle_status, posible_retorno, regimen, plame_mode, sire_afecto, es_prico, direccion, telefono, source_sheet, is_deleted, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MANUAL', 0, ?, ?, ?)",
  UPDATE:
    'UPDATE clients SET ruc=?, razon_social=?, nombre_comercial=?, dni_titular=?, regimen=?, plame_mode=?, sire_afecto=?, es_prico=?, direccion=?, telefono=?, updated_at=?, sync_seq=? WHERE id=?',
  INSERT_HISTORY:
    'INSERT INTO client_lifecycle_history (id, client_id, previous_status, new_status, posible_retorno_snapshot, reason, changed_by, changed_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  TAGS_BY_CLIENT:
    'SELECT t.* FROM client_tags t JOIN client_tag_links tl ON tl.tag_id=t.id WHERE tl.client_id=? ORDER BY t.name',
  CUSTOM_VALS_BY_CLIENT:
    'SELECT d.id AS field_def_id, d.field_key, d.label, d.field_type, v.value_text FROM client_custom_values v JOIN custom_field_defs d ON d.id=v.field_def_id WHERE v.client_id=?',
} as const;

export function sanitizeBodyRuc(body: unknown): Record<string, unknown> {
  const raw = { ...((body ?? {}) as Record<string, unknown>) };
  if (typeof raw.ruc === 'string') raw.ruc = sanitizeInvisibleSpaces(raw.ruc);
  return raw;
}

export function logClientAudit(
  ctx: ServerRuntimeContext,
  actor: AuthenticatedActor,
  eventType: string,
  entityId: string,
  summary: string,
  createdAt: string,
  clientId?: string,
  metadata?: Record<string, unknown>,
): void {
  appendAuditEvent(ctx.db, {
    eventType,
    actorUserId: actor.userId,
    actorRole: actor.role,
    deviceId: actor.deviceId,
    clientId: clientId ?? null,
    entityId,
    summary,
    metadata,
    createdAt,
    entityType: eventType === 'PORTFOLIO_ASSIGNED' ? 'client_assignments' : 'clients',
  });
}

export function buildClientWhereFilters(
  actor: AuthenticatedActor,
  q: ClientListQuery,
): { where: string; params: unknown[] } | { err: string } {
  const w: string[] = ['c.is_deleted = 0'];
  const p: unknown[] = [];
  const add = (val: string | undefined, sql: string) => {
    if (val) {
      w.push(sql);
      p.push(val);
    }
  };
  const scoped =
    actor.role === 'ACCOUNTANT_WORKER' ||
    (actor.role === 'TRUSTED_REMOTE_ADMIN' && actor.secretScope !== 'GLOBAL');
  if (scoped) {
    add(
      actor.userId,
      'EXISTS (SELECT 1 FROM client_assignments ca WHERE ca.client_id=c.id AND ca.user_id=? AND ca.is_active=1)',
    );
  }
  add(q.lifecycleStatus, 'c.lifecycle_status = ?');
  add(q.regimen, 'c.regimen = ?');
  add(
    q.tagId,
    'EXISTS (SELECT 1 FROM client_tag_links tl WHERE tl.client_id=c.id AND tl.tag_id=?)',
  );
  add(
    q.assignedUserId,
    'EXISTS (SELECT 1 FROM client_assignments cu WHERE cu.client_id=c.id AND cu.user_id=? AND cu.is_active=1)',
  );
  if (q.ultimoDigito !== undefined && q.ultimoDigito !== '') {
    const d = Number(q.ultimoDigito);
    if (!Number.isInteger(d) || d < 0 || d > 9) return { err: 'INVALID_DIGIT' };
    w.push('c.ultimo_digito = ?');
    p.push(d);
  }
  if (q.posibleRetorno === '1' || q.posibleRetorno === 'true') {
    w.push("c.lifecycle_status = 'SUSPENDIDO_TEMPORAL' AND c.posible_retorno = 1");
  }
  if (q.search && q.search.trim().length > 0) {
    const t = `%${sanitizeInvisibleSpaces(q.search)}%`;
    w.push(
      "(COALESCE(c.ruc,'') LIKE ? OR c.razon_social LIKE ? OR COALESCE(c.nombre_comercial,'') LIKE ? OR COALESCE(c.dni_titular,'') LIKE ? OR COALESCE(c.telefono,'') LIKE ?)",
    );
    p.push(t, t, t, t, t);
  }
  return { where: w.join(' AND '), params: p };
}
