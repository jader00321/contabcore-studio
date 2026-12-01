import type { DirectOrderDto, FindingDetailDto } from '@contabcore/shared';
import type { TempPassSummary } from '@contabcore/shared/contracts/api';
import {
  EMPTY_EXECUTIVE_REPORT,
  HierarchyBridgeError,
  type HierarchyBridgeApi,
  type HierarchyBridgeOptions,
  type HierarchyUserSummaryDto,
} from './hierarchy-types';
import { mapDownloadRow } from './operations-types';

export * from './hierarchy-types';

const toQs = (params: object): string => {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
};

async function reqJson<T>(
  url: string,
  method: 'GET' | 'POST' | 'PATCH',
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
    throw new HierarchyBridgeError(
      data.message ?? data.error ?? `HTTP ${res.status}`,
      res.status,
      data.error,
      data.details,
    );
  }
  return data as T;
}

const enc = (v: string) => encodeURIComponent(v);

/** Construye adaptador HTTP/mock modular de Pases Temporales, Hallazgos y Ordenes (Pantalla 6). */
export function createHierarchyBridge(
  overrides?: Partial<HierarchyBridgeApi>,
  options?: HierarchyBridgeOptions,
): HierarchyBridgeApi {
  const base = options?.baseUrl?.replace(/\/$/, '');
  const tok = () => options?.getAccessToken?.() ?? null;
  const needBase = (action: string): never => {
    throw new HierarchyBridgeError(`${action} requiere conexion activa al servidor.`);
  };

  const defaults: HierarchyBridgeApi = {
    listTempPasses: async (f = {}) =>
      base
        ? ((
            await reqJson<{ items: TempPassSummary[] }>(
              `${base}/api/v1/passes${toQs(f)}`,
              'GET',
              tok(),
            )
          ).items ?? [])
        : [],
    resolveTempPass: async ({ passId, ...body }) =>
      base
        ? reqJson(`${base}/api/v1/passes/${enc(passId)}/resolve`, 'PATCH', tok(), body)
        : needBase('Resolver pase temporal'),
    revokeTempPass: async (passId, note) =>
      base
        ? reqJson(`${base}/api/v1/passes/${enc(passId)}/revoke`, 'POST', tok(), {
            ...(note ? { note } : {}),
          })
        : needBase('Revocar pase temporal'),
    listFindings: async (f = {}) =>
      base
        ? ((
            await reqJson<{ items: FindingDetailDto[] }>(
              `${base}/api/v1/findings${toQs(f)}`,
              'GET',
              tok(),
            )
          ).items ?? [])
        : [],
    createFinding: async (input) =>
      base ? reqJson(`${base}/api/v1/findings`, 'POST', tok(), input) : needBase('Crear hallazgo'),
    addFindingComment: async (id, input) =>
      base
        ? reqJson(`${base}/api/v1/findings/${enc(id)}/comments`, 'POST', tok(), input)
        : needBase('Comentar hallazgo'),
    triageFinding: async (id, input) =>
      base
        ? reqJson(`${base}/api/v1/findings/${enc(id)}/triage`, 'PATCH', tok(), input)
        : needBase('Gestionar triaje'),
    escalateFindingToBoss: async (id, escalationNote) =>
      base
        ? reqJson(`${base}/api/v1/findings/${enc(id)}/escalate`, 'POST', tok(), { escalationNote })
        : needBase('Escalar hallazgo'),
    decideEscalatedFinding: async (id, input) =>
      base
        ? reqJson(`${base}/api/v1/findings/${enc(id)}/decide`, 'POST', tok(), input)
        : needBase('Decidir hallazgo'),
    listDirectOrders: async (f = {}) =>
      base
        ? ((
            await reqJson<{ items: DirectOrderDto[] }>(
              `${base}/api/v1/orders${toQs(f)}`,
              'GET',
              tok(),
            )
          ).items ?? [])
        : [],
    issueDirectOrder: async (input) =>
      base ? reqJson(`${base}/api/v1/orders`, 'POST', tok(), input) : needBase('Emitir orden'),
    acknowledgeDirectOrder: async (id, inProgress = false) =>
      base
        ? reqJson(`${base}/api/v1/orders/${enc(id)}/ack`, 'POST', tok(), { inProgress })
        : needBase('Acusar lectura'),
    completeDirectOrder: async (id, input) =>
      base
        ? reqJson(`${base}/api/v1/orders/${enc(id)}/complete`, 'POST', tok(), input)
        : needBase('Completar orden'),
    assignClientsBulk: async ({ userId, clientIds, assignmentRole = 'PRIMARY_ACCOUNTANT' }) =>
      base
        ? reqJson(`${base}/api/v1/clients/assign`, 'POST', tok(), {
            userId,
            clientIds,
            assignmentRole,
          })
        : { assignedCount: clientIds.length, userId, assignmentRole },
    getExecutiveReport: async (periodYm) =>
      base
        ? reqJson(`${base}/api/v1/reports/executive${toQs({ periodYm })}`, 'GET', tok())
        : EMPTY_EXECUTIVE_REPORT,
    listClientDownloads: async (clientId, f = {}) => {
      if (!base) return [];
      const res = await reqJson<{ items: Record<string, unknown>[] }>(
        `${base}/api/v1/downloads/client/${enc(clientId)}${toQs(f)}`,
        'GET',
        tok(),
      );
      return (res.items ?? []).map(mapDownloadRow);
    },
    listTeamUsers: async () =>
      base
        ? ((
            await reqJson<{ items: HierarchyUserSummaryDto[] }>(
              `${base}/api/v1/users`,
              'GET',
              tok(),
            )
          ).items ?? [])
        : [],
  };
  return { ...defaults, ...overrides };
}
