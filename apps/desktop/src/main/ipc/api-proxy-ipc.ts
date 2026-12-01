import https from 'node:https';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import {
  ApiRequestIpcPayloadSchema,
  IPC_CHANNELS,
  type ApiProxyResponse,
} from '@contabcore/shared/contracts/ipc';
import { createPinnedHttpsAgent } from '../security/tls-pinning-agent';

export interface PinnedProxyTarget {
  baseUrl: string;
  pinnedCertPem: string;
  pinnedCertSha256: string;
  serverIdentityPubPem: string;
  allowedHosts: readonly string[];
  signedEndpoints?: {
    lanEndpoint: string | null;
    tailscaleEndpoint: string | null;
    issuedAt: string;
    signatureEd25519: string;
  };
}

/** Proxy HTTPS pineado en Main Process que mantiene el Bearer de sesion fuera del Renderer DOM. */
export class MainApiProxyService {
  private target: PinnedProxyTarget | null = null;
  private agent: https.Agent | null = null;
  private sessionToken: string | null = null;
  private currentUser: AuthUserProfile | null = null;

  setTarget(nextTarget: PinnedProxyTarget | null): void {
    this.agent?.destroy();
    this.agent = null;
    this.target = nextTarget;
    if (nextTarget) {
      const targetHost = new URL(nextTarget.baseUrl).hostname;
      this.agent = createPinnedHttpsAgent({
        pinnedCertPem: nextTarget.pinnedCertPem,
        pinnedCertSha256: nextTarget.pinnedCertSha256,
        serverIdentityPubPem: nextTarget.serverIdentityPubPem,
        signedEndpoints: nextTarget.signedEndpoints,
        allowedHosts: [...new Set([targetHost, ...nextTarget.allowedHosts])],
        keepAlive: true,
      });
    }
  }

  /** Apunta el proxy TLS al servidor HTTPS embebido local con pinning estricto sobre 127.0.0.1. */
  setLocalServerTarget(info: {
    port: number;
    certificatePem: string;
    pinnedCertSha256: string;
    serverIdentityPubPem: string;
  }): void {
    this.setTarget({
      baseUrl: `https://127.0.0.1:${info.port}`,
      pinnedCertPem: info.certificatePem,
      pinnedCertSha256: info.pinnedCertSha256,
      serverIdentityPubPem: info.serverIdentityPubPem,
      allowedHosts: ['127.0.0.1'],
    });
  }

  getTarget(): PinnedProxyTarget | null {
    return this.target;
  }

  setSession(token: string | null, user: AuthUserProfile | null): void {
    this.sessionToken = token;
    this.currentUser = user;
  }

  clearSession(): void {
    this.sessionToken = null;
    this.currentUser = null;
  }

  hasSession(): boolean {
    return this.sessionToken !== null && this.currentUser !== null;
  }

  getCurrentUser(): AuthUserProfile | null {
    return this.currentUser;
  }

  dispose(): void {
    this.clearSession();
    this.agent?.destroy();
    this.agent = null;
    this.target = null;
  }

  async request<T = unknown>(input: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    path: string;
    body?: unknown;
    overrideToken?: string | null;
    omitSessionToken?: boolean;
  }): Promise<ApiProxyResponse<T>> {
    if (!this.target || !this.agent) {
      return {
        ok: false,
        status: 503,
        data: {
          error: 'SERVER_UNAVAILABLE',
          message: 'Servidor local o remoto no disponible.',
        } as T,
      };
    }

    const base = this.target.baseUrl.replace(/\/+$/, '');
    const reqPath = input.path.startsWith('/') ? input.path : `/${input.path}`;
    const url = `${base}${reqPath}`;
    const token = input.overrideToken
      ? input.overrideToken
      : input.omitSessionToken
        ? null
        : this.sessionToken;
    const payloadStr = input.body !== undefined ? JSON.stringify(input.body) : null;
    const headers: Record<string, string | number> = {};
    if (payloadStr !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payloadStr, 'utf8');
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    return new Promise((resolve, reject) => {
      const req = https.request(
        url,
        {
          method: input.method,
          agent: this.agent ?? undefined,
          headers,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer | string) => {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          });
          res.once('end', () => {
            const text = Buffer.concat(chunks).toString('utf8').trim();
            let parsed: unknown = {};
            if (text.length > 0) {
              try {
                parsed = JSON.parse(text);
              } catch {
                parsed = { raw: text };
              }
            }
            const status = res.statusCode ?? 500;
            resolve({
              ok: status >= 200 && status < 300,
              status,
              data: parsed as T,
            });
          });
        },
      );
      req.once('error', (err) => reject(err));
      if (payloadStr !== null) {
        req.write(payloadStr);
      }
      req.end();
    });
  }
}

/** Registra el canal proxy api:request sobre TLS Pinning estricto sin filtrar el Bearer de sesion. */
export function registerApiProxyIpcHandlers(
  ipcMain: Pick<IpcMain, 'handle'>,
  proxy: MainApiProxyService,
): void {
  ipcMain.handle(IPC_CHANNELS.API_REQUEST, async (_evt: IpcMainInvokeEvent, raw: unknown) => {
    const parsed = ApiRequestIpcPayloadSchema.parse(raw);
    const res = await proxy.request({
      method: parsed.method,
      path: parsed.path,
      body: parsed.body,
      overrideToken: parsed.overrideToken,
    });
    if (
      parsed.path === '/api/v1/auth/login' &&
      res.ok &&
      typeof res.data === 'object' &&
      res.data !== null
    ) {
      const loginData = res.data as {
        token?: string;
        accessToken?: string;
        user?: AuthUserProfile;
      };
      const isTechElevation = loginData.user?.role === 'TECH_SUPPORT';
      if (!isTechElevation && loginData.token) {
        return {
          ...res,
          data: { ...loginData, token: undefined, accessToken: undefined },
        };
      }
    }
    return res;
  });
}
