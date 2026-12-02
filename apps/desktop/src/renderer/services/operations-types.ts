import {
  isValidIsoCalendarDate,
  isValidPeriodYm,
  SUNAT_SCHEDULE_TYPES,
  type ActivePresenceSessionDto,
  type CampaignDto,
  type CampaignItemDto,
  type CampaignItemsQuery,
  type CampaignStatus,
  type CampaignType,
  type CollisionCheckResponse,
  type CreateCampaignRequest,
  type LinkCampaignEvidenceRequest,
  type SemaphoreSummaryDto,
  type SunatScheduleDto,
  type SunatScheduleType,
  type UpdateCampaignItemStatusRequest,
  type UpsertSunatScheduleEntry,
} from '@contabcore/shared';

export interface ClientDownloadListItemDto {
  id: string;
  clientId: string;
  portalCode: string;
  periodYm: string;
  fileName: string;
  relativePath: string;
  fullPath: string;
  fileSizeBytes: number;
  sha256: string;
  downloadedBy: string;
  downloadedAt: string;
}

export interface SaveSchedulesResultDto {
  fiscalYear: number;
  upsertedCount: number;
  items: SunatScheduleDto[];
}

export interface ActivePresenceResultDto {
  items: ActivePresenceSessionDto[];
  collision?: CollisionCheckResponse;
}

export interface CampaignUniversePreviewDto {
  campaignType: CampaignType;
  eligibleCount: number;
  totalActiveClients: number;
}

export interface OperationsBridgeApi {
  listCampaigns: (filters?: {
    periodYm?: string;
    campaignType?: CampaignType;
    status?: CampaignStatus;
  }) => Promise<CampaignDto[]>;
  getCampaignUniversePreview?: (campaignType: CampaignType) => Promise<CampaignUniversePreviewDto>;
  createCampaign: (input: CreateCampaignRequest) => Promise<{
    campaign: CampaignDto;
    items: CampaignItemDto[];
    summary: SemaphoreSummaryDto;
  }>;
  getCampaignItems: (
    campaignId: string,
    filters?: CampaignItemsQuery,
  ) => Promise<{ campaign: CampaignDto; summary: SemaphoreSummaryDto; items: CampaignItemDto[] }>;
  linkCampaignEvidence: (
    input: { campaignId: string; itemId: string } & LinkCampaignEvidenceRequest,
  ) => Promise<CampaignItemDto>;
  updateCampaignItemStatus: (
    input: { campaignId: string; itemId: string } & UpdateCampaignItemStatusRequest,
  ) => Promise<CampaignItemDto>;
  listClientDownloads: (
    clientId: string,
    filters?: { periodYm?: string; portalCode?: string },
  ) => Promise<ClientDownloadListItemDto[]>;
  getSchedulesByYear: (
    fiscalYear: number,
    filters?: { scheduleType?: SunatScheduleType; periodYm?: string },
  ) => Promise<SunatScheduleDto[]>;
  saveSchedulesBulk: (
    fiscalYear: number,
    entries: UpsertSunatScheduleEntry[],
  ) => Promise<SaveSchedulesResultDto>;
  importSchedulesCsv: (fiscalYear: number, csvText: string) => Promise<SaveSchedulesResultDto>;
  getActivePresence: (filters?: {
    clientId?: string;
    portalCode?: string;
  }) => Promise<ActivePresenceResultDto>;
}

export interface OperationsBridgeOptions {
  baseUrl?: string;
  getAccessToken?: () => string | null;
}

export class OperationsBridgeError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'OperationsBridgeError';
  }
}

export const EMPTY_SEMAPHORE_SUMMARY: SemaphoreSummaryDto = {
  total: 0,
  presentado: 0,
  noAplica: 0,
  pendienteLejano: 0,
  porVencer: 0,
  criticoHoy: 0,
  vencido: 0,
  completionPercent: 0,
};

export function mapDownloadRow(raw: Record<string, unknown>): ClientDownloadListItemDto {
  return {
    id: String(raw.id ?? ''),
    clientId: String(raw.clientId ?? raw.client_id ?? ''),
    portalCode: String(raw.portalCode ?? raw.portal_code ?? ''),
    periodYm: String(raw.periodYm ?? raw.period_ym ?? ''),
    fileName: String(raw.fileName ?? raw.file_name ?? ''),
    relativePath: String(raw.relativePath ?? raw.relative_path ?? ''),
    fullPath: String(raw.fullPath ?? raw.full_path ?? ''),
    fileSizeBytes: Number(raw.fileSizeBytes ?? raw.file_size_bytes ?? 0),
    sha256: String(raw.sha256 ?? ''),
    downloadedBy: String(raw.downloadedBy ?? raw.downloaded_by ?? ''),
    downloadedAt: String(raw.downloadedAt ?? raw.downloaded_at ?? ''),
  };
}

export function parseCsvSchedulesFallback(
  csvText: string,
  expectedYear: number,
): UpsertSunatScheduleEntry[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const start = lines[0]?.toLowerCase().startsWith('fiscal_year') ? 1 : 0;
  const out: UpsertSunatScheduleEntry[] = [];
  for (let i = start; i < lines.length; i++) {
    const cols = lines[i]!.split(/[;,]/).map((c) => c.trim());
    const [fyRaw, periodYm = '', st = '', digRaw = '', dueDate = ''] = cols;
    const fy = Number(fyRaw);
    const dig = Number(digRaw);
    const okType = SUNAT_SCHEDULE_TYPES.includes(st as SunatScheduleType);
    if (
      cols.length !== 5 ||
      fy !== expectedYear ||
      !isValidPeriodYm(periodYm) ||
      !okType ||
      !/^[0-9]$/.test(digRaw) ||
      !isValidIsoCalendarDate(dueDate)
    ) {
      throw new OperationsBridgeError(`Fila CSV inválida en línea ${i + 1}`, 'CSV_PARSE_ERROR');
    }
    out.push({
      fiscalYear: fy,
      periodYm,
      scheduleType: st as SunatScheduleType,
      ultimoDigito: dig,
      dueDate,
    });
  }
  if (out.length === 0) throw new OperationsBridgeError('CSV vacío.', 'EMPTY_CSV');
  return out;
}
