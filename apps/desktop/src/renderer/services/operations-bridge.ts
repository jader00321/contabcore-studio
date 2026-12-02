import type { CampaignDto, SunatScheduleDto, UpsertSunatScheduleEntry } from '@contabcore/shared';
import {
  BridgeTransportError,
  createBridgeTransport,
  type BridgeHttpMethod,
} from './bridge-transport';
import {
  EMPTY_SEMAPHORE_SUMMARY,
  mapDownloadRow,
  OperationsBridgeError,
  parseCsvSchedulesFallback,
  type CampaignUniversePreviewDto,
  type OperationsBridgeApi,
  type OperationsBridgeOptions,
  type SaveSchedulesResultDto,
} from './operations-types';

export * from './operations-types';

const enc = (v: string) => encodeURIComponent(v);

/** Construye adaptador IPC/HTTP modular de Campanas, Cronogramas SUNAT y Presencia. */
export function createOperationsBridge(
  overrides?: Partial<OperationsBridgeApi>,
  options?: OperationsBridgeOptions,
): OperationsBridgeApi {
  const transport = createBridgeTransport(options);
  let localSchedules: SunatScheduleDto[] = [];

  const send = async <T>(
    method: BridgeHttpMethod,
    path: string,
    body?: unknown,
    query?: object,
  ): Promise<T> => {
    try {
      return await transport.request<T>(method, path, body, query ? { query } : undefined);
    } catch (err) {
      if (err instanceof BridgeTransportError) {
        throw new OperationsBridgeError(err.message, err.code, err.details);
      }
      throw err;
    }
  };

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
      transport.isLiveMode
        ? ((await send<{ items: CampaignDto[] }>('GET', '/api/v1/campaigns', undefined, filters))
            .items ?? [])
        : [],
    getCampaignUniversePreview: async (campaignType) =>
      transport.isLiveMode
        ? send<CampaignUniversePreviewDto>('GET', '/api/v1/campaigns/universe-preview', undefined, {
            campaignType,
          })
        : { campaignType, eligibleCount: 0, totalActiveClients: 0 },
    createCampaign: async (input) => {
      if (transport.isLiveMode) return send('POST', '/api/v1/campaigns', input);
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
      if (!transport.isLiveMode) {
        throw new OperationsBridgeError('Campaña no disponible sin conexión.');
      }
      return send('GET', `/api/v1/campaigns/${enc(id)}/items`, undefined, filters);
    },
    linkCampaignEvidence: async ({ campaignId, itemId, ...body }) => {
      if (!transport.isLiveMode) {
        throw new OperationsBridgeError('Vincular constancia requiere conexión.');
      }
      return send(
        'POST',
        `/api/v1/campaigns/${enc(campaignId)}/items/${enc(itemId)}/link-evidence`,
        body,
      );
    },
    updateCampaignItemStatus: async ({ campaignId, itemId, ...body }) => {
      if (!transport.isLiveMode) {
        throw new OperationsBridgeError('Actualizar estado requiere conexión.');
      }
      return send(
        'PATCH',
        `/api/v1/campaigns/${enc(campaignId)}/items/${enc(itemId)}/status`,
        body,
      );
    },
    listClientDownloads: async (clientId, filters = {}) => {
      if (!transport.isLiveMode) return [];
      const res = await send<{ items: Record<string, unknown>[] }>(
        'GET',
        `/api/v1/downloads/client/${enc(clientId)}`,
        undefined,
        filters,
      );
      return (res.items ?? []).map(mapDownloadRow);
    },
    getSchedulesByYear: async (fy, filters = {}) =>
      transport.isLiveMode
        ? ((
            await send<{ items: SunatScheduleDto[] }>(
              'GET',
              `/api/v1/schedules/${fy}`,
              undefined,
              filters,
            )
          ).items ?? [])
        : localSchedules.filter(
            (s) =>
              s.fiscalYear === fy &&
              (!filters.scheduleType || s.scheduleType === filters.scheduleType) &&
              (!filters.periodYm || s.periodYm === filters.periodYm),
          ),
    saveSchedulesBulk: async (fy, entries) =>
      transport.isLiveMode
        ? send('PUT', `/api/v1/schedules/${fy}`, { entries })
        : upsertLocal(fy, entries),
    importSchedulesCsv: async (fy, csvText) =>
      transport.isLiveMode
        ? send('POST', `/api/v1/schedules/${fy}/import-csv`, { csvText })
        : upsertLocal(fy, parseCsvSchedulesFallback(csvText, fy)),
    getActivePresence: async (filters = {}) =>
      transport.isLiveMode
        ? send('GET', '/api/v1/presence/active', undefined, filters)
        : { items: [] },
  };

  return { ...defaults, ...overrides };
}
