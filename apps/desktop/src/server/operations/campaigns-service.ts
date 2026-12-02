import crypto from 'node:crypto';
import {
  CreateCampaignRequestSchema,
  LinkCampaignEvidenceRequestSchema,
  sanitizeInvisibleSpaces,
  UpdateCampaignItemStatusSchema,
  type CampaignDto,
  type CampaignItemDto,
  type CampaignItemsQuery,
  type CampaignItemStatus,
  type CampaignStatus,
  type CampaignType,
  type CreateCampaignRequest,
  type LinkCampaignEvidenceRequest,
  type SemaphoreSummaryDto,
  type UpdateCampaignItemStatusRequest,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { appendAuditEvent } from '../audit/audit-service';
import { canAccessClient, nextSyncSeq, type AuthenticatedActor } from '../auth/auth-middleware';
import { runImmediateTransaction } from '../db/connection';
import {
  buildUniverseQuery,
  fetchItemsForActor,
  fetchSingleItemDto,
  isOperationalAdmin,
  loadPrimaryAccountantMap,
  mapCampaignDto,
  previewCampaignUniverseCounts,
  type CampaignUniversePreviewRow,
  type RawCampaignRow,
} from './campaign-queries';
import { sortBySemaphoreRisk, summarizeSemaphoreStatuses } from './semaphore-calculator';
import {
  loadPeriodSchedulesMap,
  OperationsServiceError,
  resolveScheduleDueDate,
} from './sunat-schedules-repo';

export { getDailyBoard09Summary } from './board-09-service';
export { OperationsServiceError } from './sunat-schedules-repo';

function assertNotTechSupport(actor: AuthenticatedActor): void {
  if (actor.role === 'TECH_SUPPORT') {
    throw new OperationsServiceError(
      403,
      'FORBIDDEN_ROLE',
      'Rol TECH_SUPPORT sin acceso operativo.',
    );
  }
}

/** Crea una campana y genera su universo de clientes activos con vencimientos de sunat_schedules. */
export function createCampaignWithUniverse(
  db: Database.Database,
  actor: AuthenticatedActor,
  rawInput: CreateCampaignRequest,
  nowUtc: Date = new Date(),
): { campaign: CampaignDto; items: CampaignItemDto[]; summary: SemaphoreSummaryDto } {
  if (!isOperationalAdmin(actor))
    throw new OperationsServiceError(403, 'FORBIDDEN_ROLE', 'Rol no autorizado.');
  const parsed = CreateCampaignRequestSchema.safeParse(rawInput);
  if (!parsed.success)
    throw new OperationsServiceError(400, 'VALIDATION_ERROR', 'Datos invalidos.', parsed.error);

  const input = parsed.data;
  const { whereSql, params } = buildUniverseQuery(input.campaignType, input.targetFilter);
  const eligible = db
    .prepare(`SELECT c.id, c.ultimo_digito, c.es_prico FROM clients c WHERE ${whereSql}`)
    .all(...params) as Array<{ id: string; ultimo_digito: number | null; es_prico: number }>;
  const scheduleMap = loadPeriodSchedulesMap(db, input.periodYm);
  const assignMap = loadPrimaryAccountantMap(db);
  const campaignId = crypto.randomUUID();
  const nowIso = nowUtc.toISOString();

  runImmediateTransaction(db, () => {
    db.prepare(
      "INSERT INTO campaigns (id, name, campaign_type, period_ym, status, target_filter_json, created_by, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, 'ACTIVA', ?, ?, ?, ?, ?)",
    ).run(
      campaignId,
      input.name,
      input.campaignType,
      input.periodYm,
      JSON.stringify(input.targetFilter ?? {}),
      actor.userId,
      nowIso,
      nowIso,
      nextSyncSeq(db),
    );
    const ins = db.prepare(
      "INSERT INTO campaign_items (id, campaign_id, client_id, assigned_user_id, due_date, status, download_id, orden_numero, note, completed_by, completed_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, 'PENDIENTE', NULL, NULL, NULL, NULL, NULL, ?, ?)",
    );
    for (const cli of eligible) {
      const due = resolveScheduleDueDate(
        scheduleMap,
        cli.ultimo_digito,
        cli.es_prico === 1,
        input.campaignType,
        input.scheduleType,
      );
      ins.run(
        crypto.randomUUID(),
        campaignId,
        cli.id,
        assignMap.get(cli.id) ?? null,
        due,
        nowIso,
        nextSyncSeq(db),
      );
    }
  });

  appendAuditEvent(db, {
    eventType: 'CAMPAIGN_CREATED',
    actorUserId: actor.userId,
    actorRole: actor.role,
    deviceId: actor.deviceId,
    entityType: 'campaigns',
    entityId: campaignId,
    summary: `Campana ${input.campaignType} (${input.periodYm}) creada con ${eligible.length} clientes`,
    metadata: {
      campaignType: input.campaignType,
      periodYm: input.periodYm,
      universeCount: eligible.length,
    },
    createdAt: nowIso,
  });

  return getCampaignMatrix(db, actor, campaignId, undefined, nowUtc);
}

/** Lista las campanas registradas con resumen de semaforo acotado al alcance del usuario (RN-05). */
export function listCampaigns(
  db: Database.Database,
  actor: AuthenticatedActor,
  filters?: { periodYm?: string; campaignType?: CampaignType; status?: CampaignStatus },
  nowUtc: Date = new Date(),
): CampaignDto[] {
  assertNotTechSupport(actor);
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters?.periodYm) {
    clauses.push('period_ym = ?');
    params.push(filters.periodYm);
  }
  if (filters?.campaignType) {
    clauses.push('campaign_type = ?');
    params.push(filters.campaignType);
  }
  if (filters?.status) {
    clauses.push('status = ?');
    params.push(filters.status);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM campaigns ${where} ORDER BY period_ym DESC, created_at DESC`)
    .all(...params) as RawCampaignRow[];
  return rows.map((row) =>
    mapCampaignDto(
      row,
      summarizeSemaphoreStatuses(
        fetchItemsForActor(db, actor, row.id, nowUtc).map((i) => i.semaphoreStatus),
      ),
    ),
  );
}

/** Devuelve la matriz Cliente x Obligacion con semaforo en vivo ordenada por riesgo y filtrada por rol. */
export function getCampaignMatrix(
  db: Database.Database,
  actor: AuthenticatedActor,
  campaignId: string,
  filters?: CampaignItemsQuery,
  nowUtc: Date = new Date(),
): { campaign: CampaignDto; summary: SemaphoreSummaryDto; items: CampaignItemDto[] } {
  assertNotTechSupport(actor);
  const row = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId) as
    RawCampaignRow | undefined;
  if (!row) throw new OperationsServiceError(404, 'CAMPAIGN_NOT_FOUND', 'Campana no encontrada.');

  const allItems = fetchItemsForActor(db, actor, campaignId, nowUtc);
  const summary = summarizeSemaphoreStatuses(allItems.map((i) => i.semaphoreStatus));
  const search = filters?.search ? sanitizeInvisibleSpaces(filters.search).toLowerCase() : '';
  const filtered = allItems.filter((item) => {
    if (filters?.semaphoreStatus && item.semaphoreStatus !== filters.semaphoreStatus) return false;
    if (filters?.ultimoDigito !== undefined && item.ultimoDigito !== filters.ultimoDigito)
      return false;
    if (filters?.assignedUserId && item.assignedUserId !== filters.assignedUserId) return false;
    if (
      search &&
      !item.razonSocial.toLowerCase().includes(search) &&
      !(item.ruc ?? '').includes(search)
    )
      return false;
    return true;
  });

  return { campaign: mapCampaignDto(row, summary), summary, items: sortBySemaphoreRisk(filtered) };
}

/** Vincula constancia client_downloads (mismo client_id) y transiciona el item a PRESENTADO. */
export function linkEvidenceAndPresent(
  db: Database.Database,
  actor: AuthenticatedActor,
  input: { campaignId: string; itemId: string } & LinkCampaignEvidenceRequest,
  nowUtc: Date = new Date(),
): CampaignItemDto {
  assertNotTechSupport(actor);
  const parsed = LinkCampaignEvidenceRequestSchema.safeParse({
    downloadId: input.downloadId,
    orderNumber: input.orderNumber,
    note: input.note,
  });
  if (!parsed.success)
    throw new OperationsServiceError(400, 'VALIDATION_ERROR', 'Datos invalidos.', parsed.error);

  const campaign = db
    .prepare('SELECT id, status FROM campaigns WHERE id = ?')
    .get(input.campaignId) as { id: string; status: CampaignStatus } | undefined;
  if (!campaign) throw new OperationsServiceError(404, 'CAMPAIGN_NOT_FOUND', 'Campana no existe.');
  if (campaign.status !== 'ACTIVA')
    throw new OperationsServiceError(409, 'CAMPAIGN_NOT_ACTIVE', 'La campana no esta activa.');

  const item = db
    .prepare('SELECT id, client_id FROM campaign_items WHERE id = ? AND campaign_id = ?')
    .get(input.itemId, input.campaignId) as { id: string; client_id: string } | undefined;
  if (!item) throw new OperationsServiceError(404, 'CAMPAIGN_ITEM_NOT_FOUND', 'Item no existe.');
  if (!canAccessClient(db, actor, item.client_id))
    throw new OperationsServiceError(403, 'FORBIDDEN_CLIENT_SCOPE', 'Empresa fuera de cartera.');

  const d = parsed.data;
  if (d.downloadId) {
    const dl = db
      .prepare('SELECT id, client_id FROM client_downloads WHERE id = ?')
      .get(d.downloadId) as { id: string; client_id: string } | undefined;
    if (!dl) throw new OperationsServiceError(404, 'DOWNLOAD_NOT_FOUND', 'Descarga no existe.');
    if (dl.client_id !== item.client_id)
      throw new OperationsServiceError(
        400,
        'EVIDENCE_CLIENT_MISMATCH',
        'La constancia pertenece a otro contribuyente.',
      );
  }

  const nowIso = nowUtc.toISOString();
  runImmediateTransaction(db, () => {
    db.prepare(
      "UPDATE campaign_items SET status = 'PRESENTADO', download_id = ?, orden_numero = ?, note = ?, completed_by = ?, completed_at = ?, updated_at = ?, sync_seq = ? WHERE id = ? AND campaign_id = ?",
    ).run(
      d.downloadId ?? null,
      d.orderNumber ?? null,
      d.note ?? null,
      actor.userId,
      nowIso,
      nowIso,
      nextSyncSeq(db),
      input.itemId,
      input.campaignId,
    );
  });

  appendAuditEvent(db, {
    eventType: 'CAMPAIGN_ITEM_PRESENTED',
    actorUserId: actor.userId,
    actorRole: actor.role,
    deviceId: actor.deviceId,
    clientId: item.client_id,
    entityType: 'campaign_items',
    entityId: input.itemId,
    summary: 'Obligacion marcada como PRESENTADO con trazabilidad de evidencia',
    metadata: {
      campaignId: input.campaignId,
      downloadId: d.downloadId ?? null,
      ordenNumero: d.orderNumber ?? null,
      note: d.note ?? null,
    },
    createdAt: nowIso,
  });
  return fetchSingleItemDto(db, input.itemId, nowUtc);
}

/** Permite a SUPERADMIN/OPERATIONAL_ADMIN marcar NO_APLICA o reabrir un item a PENDIENTE. */
export function updateCampaignItemStatus(
  db: Database.Database,
  actor: AuthenticatedActor,
  input: { campaignId: string; itemId: string } & UpdateCampaignItemStatusRequest,
  nowUtc: Date = new Date(),
): CampaignItemDto {
  if (!isOperationalAdmin(actor))
    throw new OperationsServiceError(403, 'FORBIDDEN_ROLE', 'Rol no autorizado.');
  const parsed = UpdateCampaignItemStatusSchema.safeParse({
    status: input.status,
    note: input.note,
  });
  if (!parsed.success)
    throw new OperationsServiceError(400, 'VALIDATION_ERROR', 'Estado invalido.', parsed.error);

  const item = db
    .prepare(
      'SELECT id, client_id, status, note FROM campaign_items WHERE id = ? AND campaign_id = ?',
    )
    .get(input.itemId, input.campaignId) as
    { id: string; client_id: string; status: CampaignItemStatus; note: string | null } | undefined;
  if (!item) throw new OperationsServiceError(404, 'CAMPAIGN_ITEM_NOT_FOUND', 'Item no existe.');

  const nowIso = nowUtc.toISOString();
  const nextNote = parsed.data.note !== undefined ? parsed.data.note : item.note;
  runImmediateTransaction(db, () => {
    db.prepare(
      'UPDATE campaign_items SET status = ?, download_id = NULL, orden_numero = NULL, note = ?, completed_by = NULL, completed_at = NULL, updated_at = ?, sync_seq = ? WHERE id = ? AND campaign_id = ?',
    ).run(
      parsed.data.status,
      nextNote ?? null,
      nowIso,
      nextSyncSeq(db),
      input.itemId,
      input.campaignId,
    );
  });

  appendAuditEvent(db, {
    eventType: 'CAMPAIGN_ITEM_STATUS_UPDATED',
    actorUserId: actor.userId,
    actorRole: actor.role,
    deviceId: actor.deviceId,
    clientId: item.client_id,
    entityType: 'campaign_items',
    entityId: input.itemId,
    summary: `Estado campana actualizado: ${item.status} -> ${parsed.data.status}`,
    metadata: {
      campaignId: input.campaignId,
      previousStatus: item.status,
      newStatus: parsed.data.status,
      note: nextNote ?? null,
    },
    createdAt: nowIso,
  });
  return fetchSingleItemDto(db, input.itemId, nowUtc);
}

/** Devuelve conteo de empresas activas elegibles vs total activo para vista previa UI. */
export function getCampaignUniversePreview(
  db: Database.Database,
  actor: AuthenticatedActor,
  campaignType: CampaignType,
): CampaignUniversePreviewRow {
  assertNotTechSupport(actor);
  if (!isOperationalAdmin(actor)) {
    throw new OperationsServiceError(
      403,
      'FORBIDDEN_ROLE',
      'Solo Jefes pueden consultar universo.',
    );
  }
  return previewCampaignUniverseCounts(db, campaignType);
}
