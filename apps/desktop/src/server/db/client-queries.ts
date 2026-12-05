import crypto from 'node:crypto';
import {
  CLIENT_LIFECYCLE_STATUSES,
  PLAME_MODES,
  sanitizeInvisibleSpaces,
  TAX_REGIMES,
  isValidRucMod11,
  type ClientLifecycleStatus,
  type VaultPortalCode,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { appendAuditEvent } from '../audit/audit-service';
import {
  isPortfolioScopedActor,
  nextSyncSeq,
  type AuthenticatedActor,
  type ServerRuntimeContext,
} from '../auth/auth-middleware';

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
  sireAfectoDesde: optStr,
  acreditacionMypeFecha: optStr,
  pdt710Estado: z.enum(['NO_APLICA', 'PENDIENTE', 'PRESENTADO', 'EXONERADO']).optional(),
  rentaAnualMonto: z.number().finite().min(0).max(1_000_000_000).nullable().optional(),
  beneficiarioFinal: z.boolean().optional(),
  fraccionamientoInfo: optStr,
  esPrico: z.boolean().optional(),
  direccion: optStr,
  telefono: optStr,
  fechaInicio: optStr,
  cuentasBancarias: optStr,
  activateFromTramite: z.boolean().optional(),
  assignedUserId: z.string().uuid().nullable().optional(),
  tagIds: z.array(z.string().uuid()).optional(),
});

export const AssignClientsSchema = z.object({
  clientIds: z.array(z.string().uuid()).min(1),
  userId: z.string().uuid(),
  assignmentRole: z
    .enum(['PRIMARY_ACCOUNTANT', 'TRUSTED_ADMIN_SCOPE', 'BACKUP_SUPPORT'])
    .default('PRIMARY_ACCOUNTANT'),
  replacePrimary: z.boolean().default(false),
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
    'UPDATE clients SET ruc=?, razon_social=?, nombre_comercial=?, dni_titular=?, regimen=?, plame_mode=?, sire_afecto=?, sire_afecto_desde=?, acreditacion_mype_fecha=?, pdt_710_estado=?, renta_anual_monto=?, beneficiario_final=?, fraccionamiento_info=?, es_prico=?, direccion=?, telefono=?, fecha_inicio=?, cuentas_bancarias=?, updated_at=?, sync_seq=? WHERE id=?',
  INSERT_HISTORY:
    'INSERT INTO client_lifecycle_history (id, client_id, previous_status, new_status, posible_retorno_snapshot, reason, changed_by, changed_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  TAGS_BY_CLIENT:
    'SELECT t.* FROM client_tags t JOIN client_tag_links tl ON tl.tag_id=t.id WHERE tl.client_id=? ORDER BY t.name',
  CUSTOM_VALS_BY_CLIENT:
    'SELECT d.id AS field_def_id, d.field_key, d.label, d.field_type, d.options_json, d.is_required, v.value_text FROM custom_field_defs d LEFT JOIN client_custom_values v ON v.field_def_id=d.id AND v.client_id=? WHERE d.is_active=1 ORDER BY d.display_order ASC, d.label ASC',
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
  entityType?: string,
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
    entityType:
      entityType ?? (eventType === 'PORTFOLIO_ASSIGNED' ? 'client_assignments' : 'clients'),
  });
}

type VaultHealth = 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR';

const aggregateVaultHealth = (statuses: readonly VaultHealth[]): VaultHealth | null => {
  if (statuses.length === 0) return null;
  if (statuses.includes('RECHAZADA')) return 'RECHAZADA';
  if (statuses.includes('OK')) return 'OK';
  return 'SIN_VERIFICAR';
};

/** Enriquece la pagina retornada de GET /api/v1/clients con etiquetas, responsable y salud SOL. */
export function enrichClientListRows(
  db: Database.Database,
  actorUserId: string,
  rows: ReadonlyArray<Record<string, unknown>>,
  nowMs: number,
): Record<string, unknown>[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => String(r.id));
  const ph = ids.map(() => '?').join(',');

  const tagRows = db
    .prepare(
      `SELECT tl.client_id, t.name FROM client_tag_links tl JOIN client_tags t ON t.id = tl.tag_id WHERE tl.client_id IN (${ph}) ORDER BY t.name COLLATE NOCASE ASC`,
    )
    .all(...ids) as Array<{ client_id: string; name: string }>;
  const tagsByClient = new Map<string, string[]>();
  for (const t of tagRows) {
    const arr = tagsByClient.get(t.client_id);
    if (arr) arr.push(t.name);
    else tagsByClient.set(t.client_id, [t.name]);
  }

  const assignRows = db
    .prepare(
      `SELECT ca.client_id, ca.user_id, ca.assignment_role, u.full_name FROM client_assignments ca JOIN users u ON u.id = ca.user_id WHERE ca.client_id IN (${ph}) AND ca.is_active = 1 ORDER BY CASE ca.assignment_role WHEN 'PRIMARY_ACCOUNTANT' THEN 0 WHEN 'TRUSTED_ADMIN_SCOPE' THEN 1 ELSE 2 END, ca.assigned_at DESC`,
    )
    .all(...ids) as Array<{
    client_id: string;
    user_id: string;
    assignment_role: string;
    full_name: string;
  }>;
  const assignByClient = new Map<
    string,
    { primaryId: string; primaryName: string; users: Set<string> }
  >();
  for (const a of assignRows) {
    const prev = assignByClient.get(a.client_id);
    if (!prev) {
      assignByClient.set(a.client_id, {
        primaryId: a.user_id,
        primaryName: a.full_name,
        users: new Set([a.user_id]),
      });
    } else {
      prev.users.add(a.user_id);
    }
  }

  const vaultRows = db
    .prepare(
      `SELECT client_id, portal_code, health_status FROM vault_entries WHERE client_id IN (${ph})`,
    )
    .all(...ids) as Array<{
    client_id: string;
    portal_code: VaultPortalCode;
    health_status: VaultHealth;
  }>;
  const vaultByClient = new Map<
    string,
    Array<{ portalCode: VaultPortalCode; healthStatus: VaultHealth }>
  >();
  for (const v of vaultRows) {
    const arr = vaultByClient.get(v.client_id);
    const item = { portalCode: v.portal_code, healthStatus: v.health_status };
    if (arr) arr.push(item);
    else vaultByClient.set(v.client_id, [item]);
  }

  return rows.map((row) => {
    const id = String(row.id);
    const assign = assignByClient.get(id);
    const entries = vaultByClient.get(id) ?? [];
    const availableCodes = Array.from(new Set(entries.map((e) => e.portalCode)));
    const allowDni = row.regimen === '4TA';
    const solEntries = entries.filter(
      (e) => e.portalCode === 'SUNAT_SOL' || (allowDni && e.portalCode === 'SUNAT_DNI'),
    );
    const sunatSolHealth = aggregateVaultHealth(solEntries.map((e) => e.healthStatus));
    const vaultHealth = aggregateVaultHealth(entries.map((e) => e.healthStatus));
    const createdMs = typeof row.created_at === 'string' ? Date.parse(row.created_at) : Number.NaN;
    const daysInTramite =
      row.lifecycle_status === 'EN_TRAMITE' && Number.isFinite(createdMs)
        ? Math.max(0, Math.floor((nowMs - createdMs) / 86_400_000))
        : null;

    return {
      ...row,
      tags: tagsByClient.get(id) ?? [],
      assigned_user_id: assign?.primaryId ?? null,
      assigned_user_name: assign?.primaryName ?? null,
      is_assigned_to_current_user: Boolean(assign?.users.has(actorUserId)),
      available_vault_codes: availableCodes,
      has_sunat_sol: solEntries.length > 0,
      sunat_sol_health: sunatSolHealth,
      vault_health_status: vaultHealth,
      days_in_tramite: daysInTramite,
    };
  });
}

/** Aplica PATCH de contribuyente y activacion opcional desde EN_TRAMITE dentro de transaccion. */
export function applyClientPatchTx(
  db: Database.Database,
  actorUserId: string,
  id: string,
  ex: Record<string, unknown>,
  d: z.infer<typeof PatchClientSchema>,
  nextRuc: string | null,
  shouldActivate: boolean,
  nowIso: string,
): void {
  const pick = <T>(v: T | undefined, fb: unknown) => (v !== undefined ? v : fb);
  const norm = (v: string | null | undefined): string | null | undefined =>
    v === undefined ? undefined : v === null ? null : v.trim() || null;
  db.prepare(CLIENT_SQL.UPDATE).run(
    nextRuc,
    d.razonSocial ?? ex.razon_social,
    pick(norm(d.nombreComercial), ex.nombre_comercial),
    pick(norm(d.dniTitular), ex.dni_titular),
    d.regimen ?? ex.regimen,
    d.plameMode ?? ex.plame_mode,
    d.sireAfecto !== undefined ? (d.sireAfecto ? 1 : 0) : ex.sire_afecto,
    pick(norm(d.sireAfectoDesde), ex.sire_afecto_desde),
    pick(norm(d.acreditacionMypeFecha), ex.acreditacion_mype_fecha),
    d.pdt710Estado ?? ex.pdt_710_estado,
    d.rentaAnualMonto !== undefined ? d.rentaAnualMonto : ex.renta_anual_monto,
    d.beneficiarioFinal !== undefined ? (d.beneficiarioFinal ? 1 : 0) : ex.beneficiario_final,
    pick(norm(d.fraccionamientoInfo), ex.fraccionamiento_info),
    d.esPrico !== undefined ? (d.esPrico ? 1 : 0) : ex.es_prico,
    pick(norm(d.direccion), ex.direccion),
    pick(norm(d.telefono), ex.telefono),
    pick(norm(d.fechaInicio), ex.fecha_inicio),
    pick(norm(d.cuentasBancarias), ex.cuentas_bancarias),
    nowIso,
    nextSyncSeq(db),
    id,
  );
  if (shouldActivate) {
    db.prepare(
      "UPDATE clients SET lifecycle_status='ACTIVO', posible_retorno=0, updated_at=?, sync_seq=? WHERE id=?",
    ).run(nowIso, nextSyncSeq(db), id);
    db.prepare(CLIENT_SQL.INSERT_HISTORY).run(
      crypto.randomUUID(),
      id,
      ex.lifecycle_status,
      'ACTIVO',
      0,
      'Asignación de RUC definitivo SUNAT',
      actorUserId,
      nowIso,
      nextSyncSeq(db),
    );
  }
  if (d.assignedUserId !== undefined) {
    if (d.assignedUserId === null) {
      db.prepare(
        "UPDATE client_assignments SET is_active=0, revoked_at=?, sync_seq=? WHERE client_id=? AND assignment_role='PRIMARY_ACCOUNTANT' AND is_active=1",
      ).run(nowIso, nextSyncSeq(db), id);
    } else {
      executeClientsAssign(
        db,
        actorUserId,
        {
          clientIds: [id],
          userId: d.assignedUserId,
          assignmentRole: 'PRIMARY_ACCOUNTANT',
          replacePrimary: true,
        },
        nowIso,
      );
    }
  }
  if (d.tagIds !== undefined) {
    db.prepare('DELETE FROM client_tag_links WHERE client_id = ?').run(id);
    const insTag = db.prepare(
      'INSERT OR IGNORE INTO client_tag_links (client_id, tag_id, assigned_at, assigned_by) SELECT ?, id, ?, ? FROM client_tags WHERE id = ?',
    );
    for (const tagId of Array.from(new Set(d.tagIds))) {
      insTag.run(id, nowIso, actorUserId, tagId);
    }
  }
}

/** Ejecuta asignacion masiva con reemplazo opcional del Contador Responsable previo. */
export function executeClientsAssign(
  db: Database.Database,
  actorUserId: string,
  d: {
    clientIds: string[];
    userId: string;
    assignmentRole: 'PRIMARY_ACCOUNTANT' | 'TRUSTED_ADMIN_SCOPE' | 'BACKUP_SUPPORT';
    replacePrimary?: boolean;
  },
  nowIso: string,
): number {
  const chk =
    'SELECT id FROM client_assignments WHERE client_id=? AND user_id=? AND assignment_role=? AND is_active=1';
  const ins =
    'INSERT INTO client_assignments (id, client_id, user_id, assignment_role, assigned_by, is_active, assigned_at, revoked_at, sync_seq) VALUES (?, ?, ?, ?, ?, 1, ?, NULL, ?)';
  const revPrev =
    'UPDATE client_assignments SET is_active=0, revoked_at=?, sync_seq=? WHERE client_id=? AND assignment_role=? AND user_id!=? AND is_active=1';
  for (const cid of d.clientIds) {
    if (d.replacePrimary && d.assignmentRole === 'PRIMARY_ACCOUNTANT') {
      db.prepare(revPrev).run(nowIso, nextSyncSeq(db), cid, 'PRIMARY_ACCOUNTANT', d.userId);
    }
    if (!db.prepare(chk).get(cid, d.userId, d.assignmentRole)) {
      db.prepare(ins).run(
        crypto.randomUUID(),
        cid,
        d.userId,
        d.assignmentRole,
        actorUserId,
        nowIso,
        nextSyncSeq(db),
      );
    }
  }
  return d.clientIds.length;
}

/** Ejecuta actualizacion masiva de estado en clients e historial dentro de la transaccion activa. */
export function executeBatchLifecycle(
  db: Database.Database,
  actorUserId: string,
  targets: ReadonlyArray<{ id: string; lifecycle_status: ClientLifecycleStatus }>,
  newStatus: (typeof CLIENT_LIFECYCLE_STATUSES)[number],
  posibleRetorno: boolean,
  reason: string,
  nowIso: string,
): void {
  const ret = newStatus === 'SUSPENDIDO_TEMPORAL' && posibleRetorno ? 1 : 0;
  const upd = db.prepare(
    'UPDATE clients SET lifecycle_status=?, posible_retorno=?, updated_at=?, sync_seq=? WHERE id=?',
  );
  const hist = db.prepare(CLIENT_SQL.INSERT_HISTORY);
  for (const row of targets) {
    upd.run(newStatus, ret, nowIso, nextSyncSeq(db), row.id);
    hist.run(
      crypto.randomUUID(),
      row.id,
      row.lifecycle_status,
      newStatus,
      ret,
      reason,
      actorUserId,
      nowIso,
      nextSyncSeq(db),
    );
  }
}

/** Crea o reutiliza etiqueta y la vincula masivamente sin eliminar etiquetas existentes. */
export function executeBatchTags(
  db: Database.Database,
  actorUserId: string,
  clientIds: readonly string[],
  rawTagName: string,
  colorHex: string | undefined,
  nowIso: string,
): { id: string; name: string; colorHex: string } {
  const cleanName = rawTagName.trim();
  const existing = db
    .prepare('SELECT id, name, color_hex FROM client_tags WHERE LOWER(name) = LOWER(?)')
    .get(cleanName) as { id: string; name: string; color_hex: string } | undefined;
  const tagId = existing?.id ?? crypto.randomUUID();
  const tagName = existing?.name ?? cleanName;
  const resolvedColor = existing?.color_hex ?? colorHex ?? '#1E40AF';
  if (!existing) {
    db.prepare(
      'INSERT INTO client_tags (id, name, color_hex, description, created_at, updated_at, sync_seq) VALUES (?, ?, ?, NULL, ?, ?, ?)',
    ).run(tagId, tagName, resolvedColor, nowIso, nowIso, nextSyncSeq(db));
  }
  const linkStmt = db.prepare(
    'INSERT OR IGNORE INTO client_tag_links (client_id, tag_id, assigned_at, assigned_by) VALUES (?, ?, ?, ?)',
  );
  for (const cid of clientIds) {
    linkStmt.run(cid, tagId, nowIso, actorUserId);
  }
  return { id: tagId, name: tagName, colorHex: resolvedColor };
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
  if (isPortfolioScopedActor(actor)) {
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
