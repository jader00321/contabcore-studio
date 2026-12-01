import type { CampaignDto, SunatScheduleDto, UpsertSunatScheduleEntry } from '@contabcore/shared';
import {
  EMPTY_SEMAPHORE_SUMMARY,
  mapDownloadRow,
  OperationsBridgeError,
  parseCsvSchedulesFallback,
  type OperationsBridgeApi,
  type OperationsBridgeOptions,
  type SaveSchedulesResultDto,
} from './operations-types';

export * from './operations-types';

const toQs = (params: Record<string, string | number | undefined>): string => {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
};

async function reqJson<T>(
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH',
  token: string | null,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = (await res.json().catch(() => ({}))) as {
    message?: string;
    error?: string;
    details?: unknown;
  };
  if (!res.ok) {
    throw new OperationsBridgeError(
      data.message ?? data.error ?? `HTTP ${res.status}`,
      data.error,
      data.details,
    );
  }
  return data as T;
}

/** Construye adaptador HTTP/mock modular de Campanas, Cronogramas SUNAT y Presencia (Pantalla 5). */
export function createOperationsBridge(
  overrides?: Partial<OperationsBridgeApi>,
  options?: OperationsBridgeOptions,
): OperationsBridgeApi {
  const base = options?.baseUrl?.replace(/\/$/, '');
  const tok = () => options?.getAccessToken?.() ?? null;
  let localSchedules: SunatScheduleDto[] = [];

  const upsertLocal = (fy: number, entries: UpsertSunatScheduleEntry[]): SaveSchedulesResultDto => {
    const now = new Date().toISOString();
    const map = new Map(
      localSchedules.map((s) => [`${s.periodYm}:${s.scheduleType}:${s.ultimoDigito}`, s]),
    );
    const items = entries.map((e, idx) => {
      const dto: SunatScheduleDto = {
        id: `sched-${fy}-${e.periodYm}-${e.scheduleType}-${e.ultimoDigito}`,
        fiscalYear: fy,
        periodYm: e.periodYm,
        scheduleType: e.scheduleType,
        ultimoDigito: e.ultimoDigito,
        dueDate: e.dueDate,
        updatedBy: null,
        updatedAt: now,
        syncSeq: idx + 1,
      };
      map.set(`${dto.periodYm}:${dto.scheduleType}:${dto.ultimoDigito}`, dto);
      return dto;
    });
    localSchedules = Array.from(map.values());
    return { fiscalYear: fy, upsertedCount: items.length, items };
  };

  const defaults: OperationsBridgeApi = {
    listCampaigns: async (filters = {}) =>
      base
        ? ((
            await reqJson<{ items: CampaignDto[] }>(
              `${base}/api/v1/campaigns${toQs(filters)}`,
              'GET',
              tok(),
            )
          ).items ?? [])
        : [],
    createCampaign: async (input) => {
      if (base) return reqJson(`${base}/api/v1/campaigns`, 'POST', tok(), input);
      const now = new Date().toISOString();
      const campaign: CampaignDto = {
        id: `camp-${Date.now()}`,
        name: input.name,
        campaignType: input.campaignType,
        periodYm: input.periodYm,
        status: 'ACTIVA',
        targetFilter: input.targetFilter ?? {},
        createdBy: 'local',
        createdAt: now,
        updatedAt: now,
        syncSeq: 1,
        summary: EMPTY_SEMAPHORE_SUMMARY,
      };
      return { campaign, items: [], summary: EMPTY_SEMAPHORE_SUMMARY };
    },
    getCampaignItems: async (id, filters = {}) => {
      if (!base) throw new OperationsBridgeError('Campana no disponible sin conexion.');
      return reqJson(
        `${base}/api/v1/campaigns/${encodeURIComponent(id)}/items${toQs(filters)}`,
        'GET',
        tok(),
      );
    },
    linkCampaignEvidence: async ({ campaignId, itemId, ...body }) => {
      if (!base) throw new OperationsBridgeError('Vincular constancia requiere conexion.');
      const url = `${base}/api/v1/campaigns/${encodeURIComponent(campaignId)}/items/${encodeURIComponent(itemId)}/link-evidence`;
      return reqJson(url, 'POST', tok(), body);
    },
    updateCampaignItemStatus: async ({ campaignId, itemId, ...body }) => {
      if (!base) throw new OperationsBridgeError('Actualizar estado requiere conexion.');
      const url = `${base}/api/v1/campaigns/${encodeURIComponent(campaignId)}/items/${encodeURIComponent(itemId)}/status`;
      return reqJson(url, 'PATCH', tok(), body);
    },
    listClientDownloads: async (clientId, filters = {}) => {
      if (!base) return [];
      const url = `${base}/api/v1/downloads/client/${encodeURIComponent(clientId)}${toQs(filters)}`;
      const res = await reqJson<{ items: Record<string, unknown>[] }>(url, 'GET', tok());
      return (res.items ?? []).map(mapDownloadRow);
    },
    getSchedulesByYear: async (fy, filters = {}) =>
      base
        ? ((
            await reqJson<{ items: SunatScheduleDto[] }>(
              `${base}/api/v1/schedules/${fy}${toQs(filters)}`,
              'GET',
              tok(),
            )
          ).items ?? [])
        : localSchedules.filter(
            (s) =>
              s.fiscalYear === fy &&
              (!filters.scheduleType || s.scheduleType === filters.scheduleType) &&
              (!filters.periodYm || s.periodYm === filters.periodYm),
          ),
    saveSchedulesBulk: async (fy, entries) =>
      base
        ? reqJson(`${base}/api/v1/schedules/${fy}`, 'PUT', tok(), { entries })
        : upsertLocal(fy, entries),
    importSchedulesCsv: async (fy, csvText) =>
      base
        ? reqJson(`${base}/api/v1/schedules/${fy}/import-csv`, 'POST', tok(), { csvText })
        : upsertLocal(fy, parseCsvSchedulesFallback(csvText, fy)),
    getActivePresence: async (filters = {}) =>
      base
        ? reqJson(`${base}/api/v1/presence/active${toQs(filters)}`, 'GET', tok())
        : { items: [] },
  };
  return { ...defaults, ...overrides };
}
