import type {
  CampaignDto,
  CampaignItemDto,
  CampaignItemStatus,
  CampaignStatus,
  CampaignTargetFilter,
  CampaignType,
  PlameMode,
  SemaphoreSummaryDto,
  TaxRegime,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import type { AuthenticatedActor } from '../auth/auth-middleware';
import { computeDaysUntilDueLima, computeTaxSemaphoreStatus } from './semaphore-calculator';

export interface RawCampaignRow {
  id: string;
  name: string;
  campaign_type: CampaignType;
  period_ym: string;
  status: CampaignStatus;
  target_filter_json: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  sync_seq: number;
}

export interface RawCampaignItemJoined {
  id: string;
  campaign_id: string;
  client_id: string;
  ruc: string | null;
  ultimo_digito: number | null;
  razon_social: string;
  regimen: TaxRegime;
  plame_mode: PlameMode;
  sire_afecto: number;
  es_prico: number;
  assigned_user_id: string | null;
  due_date: string | null;
  status: CampaignItemStatus;
  download_id: string | null;
  download_file_name: string | null;
  download_relative_path: string | null;
  orden_numero: string | null;
  note: string | null;
  completed_by: string | null;
  completed_at: string | null;
  updated_at: string;
  sync_seq: number;
}

export const ITEM_JOIN_SELECT =
  'SELECT ci.*, c.ruc, c.ultimo_digito, c.razon_social, c.regimen, c.plame_mode, c.sire_afecto, c.es_prico, cd.file_name AS download_file_name, cd.relative_path AS download_relative_path FROM campaign_items ci JOIN clients c ON c.id = ci.client_id LEFT JOIN client_downloads cd ON cd.id = ci.download_id';

export const isPortfolioScoped = (a: AuthenticatedActor): boolean =>
  a.role === 'ACCOUNTANT_WORKER' ||
  (a.role === 'TRUSTED_REMOTE_ADMIN' && a.secretScope !== 'GLOBAL');

export const isOperationalAdmin = (a: AuthenticatedActor): boolean =>
  a.role === 'SUPERADMIN' || a.role === 'OPERATIONAL_ADMIN';

function parseFilterJson(raw: string): CampaignTargetFilter {
  try {
    return (JSON.parse(raw) as CampaignTargetFilter) ?? {};
  } catch {
    return {};
  }
}

export function mapCampaignDto(row: RawCampaignRow, summary: SemaphoreSummaryDto): CampaignDto {
  return {
    id: row.id,
    name: row.name,
    campaignType: row.campaign_type,
    periodYm: row.period_ym,
    status: row.status,
    targetFilter: parseFilterJson(row.target_filter_json),
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    syncSeq: row.sync_seq,
    summary,
  };
}

export function buildUniverseQuery(campaignType: CampaignType, filter?: CampaignTargetFilter) {
  const clauses = ["c.lifecycle_status = 'ACTIVO'", 'c.is_deleted = 0'];
  const params: unknown[] = [];
  if (campaignType === 'PDT_621_SIRE')
    clauses.push("(c.regimen IN ('RMT', 'RE', 'RG') OR c.sire_afecto = 1)");
  else if (campaignType === 'PLAME_AFP_ONP') clauses.push("c.plame_mode != 'NO'");
  else if (campaignType === 'RENTA_ANUAL') {
    clauses.push(
      "((c.regimen IN ('RMT', 'RG', '4TA') AND c.pdt_710_estado != 'EXONERADO') OR c.pdt_710_estado IN ('PENDIENTE', 'PRESENTADO'))",
    );
  } else if (campaignType === 'BENEFICIARIO_FINAL' && !filter?.clientIds?.length) {
    clauses.push('c.beneficiario_final = 1');
  }
  if (filter?.regimenes?.length) {
    clauses.push(`c.regimen IN (${filter.regimenes.map(() => '?').join(', ')})`);
    params.push(...filter.regimenes);
  }
  if (filter?.tagIds?.length) {
    const ph = filter.tagIds.map(() => '?').join(', ');
    clauses.push(
      `EXISTS (SELECT 1 FROM client_tag_links tl WHERE tl.client_id = c.id AND tl.tag_id IN (${ph}))`,
    );
    params.push(...filter.tagIds);
  }
  if (filter?.clientIds?.length) {
    clauses.push(`c.id IN (${filter.clientIds.map(() => '?').join(', ')})`);
    params.push(...filter.clientIds);
  }
  return { whereSql: clauses.join(' AND '), params };
}

export interface CampaignUniversePreviewRow {
  campaignType: CampaignType;
  eligibleCount: number;
  totalActiveClients: number;
}

/** Calcula de forma segura cuantas empresas activas cumplen el universo de un tipo de campana. */
export function previewCampaignUniverseCounts(
  db: Database.Database,
  campaignType: CampaignType,
): CampaignUniversePreviewRow {
  const { whereSql, params } = buildUniverseQuery(campaignType);
  const eligibleRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM clients c WHERE ${whereSql}`)
    .get(...params) as { cnt: number };
  const totalRow = db
    .prepare(
      "SELECT COUNT(*) AS cnt FROM clients c WHERE c.lifecycle_status = 'ACTIVO' AND c.is_deleted = 0",
    )
    .get() as { cnt: number };
  return {
    campaignType,
    eligibleCount: Number(eligibleRow?.cnt ?? 0),
    totalActiveClients: Number(totalRow?.cnt ?? 0),
  };
}

export function loadPrimaryAccountantMap(db: Database.Database): Map<string, string> {
  const sql =
    "SELECT client_id, user_id FROM client_assignments WHERE is_active = 1 ORDER BY CASE assignment_role WHEN 'PRIMARY_ACCOUNTANT' THEN 0 ELSE 1 END, assigned_at ASC";
  const rows = db.prepare(sql).all() as Array<{ client_id: string; user_id: string }>;
  const map = new Map<string, string>();
  for (const r of rows) if (!map.has(r.client_id)) map.set(r.client_id, r.user_id);
  return map;
}

export function mapCampaignItemRow(row: RawCampaignItemJoined, nowUtc: Date): CampaignItemDto {
  return {
    id: row.id,
    campaignId: row.campaign_id,
    clientId: row.client_id,
    ruc: row.ruc,
    ultimoDigito: row.ultimo_digito,
    razonSocial: row.razon_social,
    regimen: row.regimen,
    plameMode: row.plame_mode,
    sireAfecto: row.sire_afecto === 1,
    esPrico: row.es_prico === 1,
    assignedUserId: row.assigned_user_id,
    dueDate: row.due_date,
    daysUntilDue: computeDaysUntilDueLima(row.due_date, nowUtc),
    status: row.status,
    semaphoreStatus: computeTaxSemaphoreStatus({
      itemStatus: row.status,
      dueDateIso: row.due_date,
      nowUtc,
    }),
    downloadId: row.download_id,
    downloadFileName: row.download_file_name,
    downloadRelativePath: row.download_relative_path,
    ordenNumero: row.orden_numero,
    note: row.note,
    completedBy: row.completed_by,
    completedAt: row.completed_at,
    updatedAt: row.updated_at,
    syncSeq: row.sync_seq,
  };
}

export const fetchSingleItemDto = (
  db: Database.Database,
  itemId: string,
  nowUtc: Date,
): CampaignItemDto =>
  mapCampaignItemRow(
    db.prepare(`${ITEM_JOIN_SELECT} WHERE ci.id = ?`).get(itemId) as RawCampaignItemJoined,
    nowUtc,
  );

export function fetchItemsForActor(
  db: Database.Database,
  actor: AuthenticatedActor,
  campaignId: string,
  nowUtc: Date,
): CampaignItemDto[] {
  const clauses = ['ci.campaign_id = ?', 'c.is_deleted = 0'];
  const params: unknown[] = [campaignId];
  if (isPortfolioScoped(actor)) {
    clauses.push(
      'EXISTS (SELECT 1 FROM client_assignments ca WHERE ca.client_id = ci.client_id AND ca.user_id = ? AND ca.is_active = 1)',
    );
    params.push(actor.userId);
  }
  const rows = db
    .prepare(`${ITEM_JOIN_SELECT} WHERE ${clauses.join(' AND ')}`)
    .all(...params) as RawCampaignItemJoined[];
  return rows.map((r) => mapCampaignItemRow(r, nowUtc));
}
