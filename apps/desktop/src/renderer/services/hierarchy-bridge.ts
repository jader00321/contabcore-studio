import type { DirectOrderDto, FindingDetailDto } from '@contabcore/shared';
import type { TempPassSummary } from '@contabcore/shared/contracts/api';
import {
  BridgeTransportError,
  createBridgeTransport,
  type BridgeHttpMethod,
} from './bridge-transport';
import {
  EMPTY_EXECUTIVE_REPORT,
  HierarchyBridgeError,
  type HierarchyBridgeApi,
  type HierarchyBridgeOptions,
  type HierarchyUserSummaryDto,
} from './hierarchy-types';
import { mapDownloadRow } from './operations-types';

export * from './hierarchy-types';

const enc = (v: string) => encodeURIComponent(v);

/** Construye adaptador IPC/HTTP modular de Pases Temporales, Hallazgos y Ordenes (Pantalla 6). */
export function createHierarchyBridge(
  overrides?: Partial<HierarchyBridgeApi>,
  options?: HierarchyBridgeOptions,
): HierarchyBridgeApi {
  const transport = createBridgeTransport(options);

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
        throw new HierarchyBridgeError(err.message, err.status, err.code, err.details);
      }
      throw err;
    }
  };

  const needLive = (action: string): never => {
    throw new HierarchyBridgeError(`${action} requiere conexión activa al servidor.`);
  };

  const defaults: HierarchyBridgeApi = {
    listTempPasses: async (f = {}) =>
      transport.isLiveMode
        ? ((await send<{ items: TempPassSummary[] }>('GET', '/api/v1/passes', undefined, f))
            .items ?? [])
        : [],
    resolveTempPass: async ({ passId, ...body }) =>
      transport.isLiveMode
        ? send('PATCH', `/api/v1/passes/${enc(passId)}/resolve`, body)
        : needLive('Resolver pase temporal'),
    revokeTempPass: async (passId, note) =>
      transport.isLiveMode
        ? send('POST', `/api/v1/passes/${enc(passId)}/revoke`, note ? { note } : {})
        : needLive('Revocar pase temporal'),
    listFindings: async (f = {}) =>
      transport.isLiveMode
        ? ((await send<{ items: FindingDetailDto[] }>('GET', '/api/v1/findings', undefined, f))
            .items ?? [])
        : [],
    createFinding: async (input) =>
      transport.isLiveMode ? send('POST', '/api/v1/findings', input) : needLive('Crear hallazgo'),
    addFindingComment: async (id, input) =>
      transport.isLiveMode
        ? send('POST', `/api/v1/findings/${enc(id)}/comments`, input)
        : needLive('Comentar hallazgo'),
    triageFinding: async (id, input) =>
      transport.isLiveMode
        ? send('PATCH', `/api/v1/findings/${enc(id)}/triage`, input)
        : needLive('Gestionar triaje'),
    escalateFindingToBoss: async (id, escalationNote) =>
      transport.isLiveMode
        ? send('POST', `/api/v1/findings/${enc(id)}/escalate`, { escalationNote })
        : needLive('Escalar hallazgo'),
    decideEscalatedFinding: async (id, input) =>
      transport.isLiveMode
        ? send('POST', `/api/v1/findings/${enc(id)}/decide`, input)
        : needLive('Decidir hallazgo'),
    listDirectOrders: async (f = {}) =>
      transport.isLiveMode
        ? ((await send<{ items: DirectOrderDto[] }>('GET', '/api/v1/orders', undefined, f)).items ??
          [])
        : [],
    issueDirectOrder: async (input) =>
      transport.isLiveMode ? send('POST', '/api/v1/orders', input) : needLive('Emitir orden'),
    acknowledgeDirectOrder: async (id, inProgress = false) =>
      transport.isLiveMode
        ? send('POST', `/api/v1/orders/${enc(id)}/ack`, { inProgress })
        : needLive('Acusar lectura'),
    completeDirectOrder: async (id, input) =>
      transport.isLiveMode
        ? send('POST', `/api/v1/orders/${enc(id)}/complete`, input)
        : needLive('Completar orden'),
    assignClientsBulk: async ({ userId, clientIds, assignmentRole = 'PRIMARY_ACCOUNTANT' }) =>
      transport.isLiveMode
        ? send('POST', '/api/v1/clients/assign', { userId, clientIds, assignmentRole })
        : { assignedCount: clientIds.length, userId, assignmentRole },
    getExecutiveReport: async (periodYm) =>
      transport.isLiveMode
        ? send('GET', '/api/v1/reports/executive', undefined, periodYm ? { periodYm } : undefined)
        : EMPTY_EXECUTIVE_REPORT,
    listClientDownloads: async (clientId, f = {}) => {
      if (!transport.isLiveMode) return [];
      const res = await send<{ items: Record<string, unknown>[] }>(
        'GET',
        `/api/v1/downloads/client/${enc(clientId)}`,
        undefined,
        f,
      );
      return (res.items ?? []).map(mapDownloadRow);
    },
    listTeamUsers: async () =>
      transport.isLiveMode
        ? ((await send<{ items: HierarchyUserSummaryDto[] }>('GET', '/api/v1/users')).items ?? [])
        : [],
  };

  return { ...defaults, ...overrides };
}
