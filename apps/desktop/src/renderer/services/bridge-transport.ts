export type BridgeHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface BridgeTransportOptions {
  baseUrl?: string;
  getAccessToken?: () => string | null;
}

export interface BridgeRequestOptions {
  overrideToken?: string | null;
  query?: object;
}

export interface BridgeTransport {
  readonly isElectronRuntime: boolean;
  readonly hasBaseUrl: boolean;
  readonly isLiveMode: boolean;
  buildQuery: (params?: object) => string;
  request: <T>(
    method: BridgeHttpMethod,
    path: string,
    body?: unknown,
    opts?: BridgeRequestOptions,
  ) => Promise<T>;
}

interface ServerErrorPayload {
  message?: string;
  error?: string;
  details?: unknown;
}

/** Error HTTP/IPC propagado desde Fastify o el proxy TLS del Main Process sin silencio mock. */
export class BridgeTransportError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'BridgeTransportError';
  }
}

/** Detecta ejecucion real bajo Electron BrowserWindow con preload `window.contabCore.apiRequest`. */
export const hasElectronRuntime = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.contabCore === 'object' &&
  window.contabCore !== null &&
  typeof window.contabCore.apiRequest === 'function';

/** Construye cadena de consulta URL omitiendo parametros vacios o indefinidos. */
export function buildBridgeQuery(params?: object): string {
  if (!params) return '';
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

function throwFromPayload(data: unknown, status: number): never {
  const err = (typeof data === 'object' && data !== null ? data : {}) as ServerErrorPayload;
  throw new BridgeTransportError(
    err.message ?? err.error ?? `HTTP ${status}`,
    status,
    err.error,
    err.details,
  );
}

/**
 * Capa de transporte unica del Renderer: en Electron real usa `window.contabCore.apiRequest`;
 * en pruebas con `baseUrl` usa `fetch(baseUrl)`. Conserva `overrideToken` para TECH_SUPPORT.
 */
export function createBridgeTransport(options?: BridgeTransportOptions): BridgeTransport {
  const cleanBase = options?.baseUrl?.replace(/\/$/, '');
  const getToken = options?.getAccessToken;

  const request = async <T>(
    method: BridgeHttpMethod,
    path: string,
    body?: unknown,
    opts?: BridgeRequestOptions,
  ): Promise<T> => {
    const qs = opts?.query ? buildBridgeQuery(opts.query) : '';
    const fullPath = !qs ? path : path.includes('?') ? `${path}&${qs.slice(1)}` : `${path}${qs}`;
    const apiReq = typeof window !== 'undefined' ? window.contabCore?.apiRequest : undefined;
    if (apiReq) {
      const res = await apiReq<T>({
        method,
        path: fullPath,
        ...(body !== undefined ? { body } : {}),
        ...(opts?.overrideToken ? { overrideToken: opts.overrideToken } : {}),
      });
      if (!res.ok) throwFromPayload(res.data, res.status);
      return res.data;
    }
    if (cleanBase) {
      const headers: Record<string, string> = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const token = opts?.overrideToken ?? getToken?.() ?? null;
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${cleanBase}${fullPath}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const data = (await res.json().catch(() => ({}))) as unknown;
      if (!res.ok) throwFromPayload(data, res.status);
      return data as T;
    }
    throw new BridgeTransportError(
      'Transporte HTTP/IPC no disponible fuera de Electron sin baseUrl.',
      503,
      'NO_LIVE_TRANSPORT',
    );
  };

  return {
    get isElectronRuntime() {
      return hasElectronRuntime();
    },
    hasBaseUrl: Boolean(cleanBase),
    get isLiveMode() {
      return hasElectronRuntime() || Boolean(cleanBase);
    },
    buildQuery: buildBridgeQuery,
    request,
  };
}
