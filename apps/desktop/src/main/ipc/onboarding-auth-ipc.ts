import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import {
  AnyBackupRestoreIpcRequestSchema,
  AuthLoginIpcRequestSchema,
  AuthUnlockPinIpcRequestSchema,
  BootstrapResponseSchema,
  ClientPairingIpcRequestSchema,
  IPC_CHANNELS,
  NetworkDiscoverAndPairRequestSchema,
  SelectDirectoryIpcRequestSchema,
  ServerBootstrapIpcRequestSchema,
  type BootstrapResponse,
  type SelectDirectoryIpcResult,
} from '@contabcore/shared/contracts/ipc';
import {
  RecoverSuperadminRequestSchema,
  type RecoverSuperadminResponse,
} from '@contabcore/shared/contracts/auth-recovery';
import { DisasterRestoreError } from '../../server/backups/disaster-restore';
import type { NodeConfigStore, PersistedNodeConfig } from '../runtime/node-config-store';
import type { ServerRuntimeHost } from '../runtime/server-lifecycle';
import { createElectronDpapiBackend, type DpapiBackend } from '../security/dpapi-vmk-store';
import type { MainApiProxyService } from './api-proxy-ipc';
import {
  executeCcbakRestoreFlow,
  executeClientPairingFlow,
  executeServerOnboardingFlow,
} from './onboarding-flows';
import { probeServerHealthConnection } from './network-probe';

export interface OnboardingAuthIpcDeps {
  ipcMain: Pick<IpcMain, 'handle'>;
  appVersion: string;
  nodeConfigStore: NodeConfigStore;
  serverRuntimeHost: ServerRuntimeHost;
  apiProxy: MainApiProxyService;
  dpapiBackend?: DpapiBackend;
  clientIdentityDir?: string;
  selectDirectoryDialog?: (opts?: {
    title?: string;
    defaultPath?: string;
  }) => Promise<SelectDirectoryIpcResult>;
}

function parseLanHostFromEndpoint(endpoint: string | null): string | null {
  if (!endpoint) return null;
  try {
    const host = new URL(endpoint).hostname;
    return host && host !== '127.0.0.1' && host !== '0.0.0.0' ? host : null;
  } catch {
    return null;
  }
}

async function defaultOpenDirectoryDialog(opts?: {
  title?: string;
  defaultPath?: string;
}): Promise<SelectDirectoryIpcResult> {
  const { BrowserWindow, dialog } = await import('electron');
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  const dialogOptions = {
    title: opts?.title ?? 'Seleccionar carpeta de trabajo',
    ...(opts?.defaultPath ? { defaultPath: opts.defaultPath } : {}),
    properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[],
  };
  const res = win
    ? await dialog.showOpenDialog(win, dialogOptions)
    : await dialog.showOpenDialog(dialogOptions);
  if (res.canceled || res.filePaths.length === 0) {
    return { canceled: true, directoryPath: null };
  }
  return { canceled: false, directoryPath: res.filePaths[0] ?? null };
}

/** Construye BootstrapResponse real combinando node-config.json, estado de Fastify y sesion RAM. */
export function buildRuntimeBootstrapResponse(deps: OnboardingAuthIpcDeps): BootstrapResponse {
  const cfg = deps.nodeConfigStore.load();
  const srv = deps.serverRuntimeHost.getState();
  const isServerMain = cfg.nodeRole === 'SERVER_MAIN';
  const serverState: BootstrapResponse['serverState'] = !cfg.isConfigured
    ? 'STOPPED'
    : isServerMain
      ? srv.serverState
      : deps.apiProxy.getTarget()
        ? 'RUNNING'
        : 'STOPPED';
  const studioPublic =
    deps.serverRuntimeHost.readStudioPublicSnapshot() ?? cfg.studioSettingsPublic;
  const liveLanIp = isServerMain
    ? (srv.handle?.getLiveNetworkStatus().lanIp ?? parseLanHostFromEndpoint(cfg.lanEndpoint))
    : parseLanHostFromEndpoint(cfg.lanEndpoint);
  const transportMode: BootstrapResponse['transportMode'] =
    cfg.nodeRole === 'CLIENT_REMOTE'
      ? 'TAILSCALE'
      : cfg.nodeRole === 'CLIENT_LAN' || cfg.nodeRole === 'CLIENT_HYBRID_BOSS'
        ? 'LAN'
        : 'LOCAL_SERVER';

  return BootstrapResponseSchema.parse({
    isConfigured: cfg.isConfigured,
    requiresLogin: cfg.isConfigured && !deps.apiProxy.hasSession(),
    nodeRole: cfg.nodeRole,
    serverState,
    serverError: isServerMain ? srv.serverError : null,
    serverPort: isServerMain ? srv.port : cfg.serverPort,
    lanIp: liveLanIp,
    downloadsRootPath: cfg.downloadsRootPath,
    connectedClientsCount: deps.serverRuntimeHost.getConnectedClientsCount(),
    appVersion: deps.appVersion,
    transportMode,
    license: deps.serverRuntimeHost.getLicenseSnapshot(),
    studioSettingsPublic: studioPublic,
  });
}

export function pointProxyToConfig(apiProxy: MainApiProxyService, cfg: PersistedNodeConfig): void {
  if (!cfg.pinnedCertSha256 || !cfg.tlsCertPem || !cfg.serverIdentityPubPem) return;
  const targetHost = cfg.nodeRole === 'SERVER_MAIN' ? '127.0.0.1' : cfg.serverHost;
  apiProxy.setTarget({
    baseUrl: `https://${targetHost}:${cfg.serverPort}`,
    pinnedCertPem: cfg.tlsCertPem,
    pinnedCertSha256: cfg.pinnedCertSha256,
    serverIdentityPubPem: cfg.serverIdentityPubPem,
    allowedHosts: [targetHost, '127.0.0.1'],
  });
}

/** Registra IPCs de Bootstrap inicial, Pairing TLS TOFU, Autenticacion y ciclo de servidor. */
export function registerOnboardingAuthIpcHandlers(deps: OnboardingAuthIpcDeps): void {
  const { ipcMain, nodeConfigStore, serverRuntimeHost, apiProxy } = deps;
  const dpapi = deps.dpapiBackend ?? createElectronDpapiBackend();

  ipcMain.handle(
    IPC_CHANNELS.ONBOARDING_COMPLETE_SERVER,
    async (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const request = ServerBootstrapIpcRequestSchema.parse(raw);
      const { adminUser, recoveryKey } = await executeServerOnboardingFlow({
        request,
        nodeConfigStore,
        serverRuntimeHost,
        apiProxy,
        dpapi,
      });
      return { bootstrap: buildRuntimeBootstrapResponse(deps), adminUser, recoveryKey };
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.ONBOARDING_COMPLETE_CLIENT,
    async (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const request = ClientPairingIpcRequestSchema.parse(raw);
      const { pinnedCertSha256 } = await executeClientPairingFlow({
        request,
        nodeConfigStore,
        serverRuntimeHost,
        apiProxy,
        dpapi,
        clientIdentityDir: deps.clientIdentityDir,
      });
      return { pinnedCertSha256, bootstrap: buildRuntimeBootstrapResponse(deps) };
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.NETWORK_DISCOVER_AND_PAIR,
    async (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const req = NetworkDiscoverAndPairRequestSchema.parse(raw);
      if (req.mode === 'DISCOVER_MDNS') return [];
      throw new Error('Utilice onboarding:complete-client para completar el handshake TLS.');
    },
  );

  ipcMain.handle(IPC_CHANNELS.AUTH_LOGIN, async (_evt: IpcMainInvokeEvent, raw: unknown) => {
    const input = AuthLoginIpcRequestSchema.parse(raw);
    const cfg = nodeConfigStore.load();
    if (!apiProxy.getTarget()) pointProxyToConfig(apiProxy, cfg);
    const res = await apiProxy.request<{
      token?: string;
      user?: AuthUserProfile;
      message?: string;
      error?: string;
    }>({
      method: 'POST',
      path: '/api/v1/auth/login',
      omitSessionToken: true,
      body: {
        username: input.username,
        ...(input.password !== undefined ? { password: input.password } : {}),
        ...(input.pin !== undefined ? { pin: input.pin } : {}),
        deviceId: cfg.deviceId,
      },
    });
    if (!res.ok || !res.data.token || !res.data.user) {
      throw new Error(res.data.message ?? res.data.error ?? 'Credenciales invalidas.');
    }
    apiProxy.setSession(res.data.token, res.data.user);
    return { user: res.data.user, bootstrap: buildRuntimeBootstrapResponse(deps) };
  });

  ipcMain.handle(IPC_CHANNELS.AUTH_LOGOUT, async () => {
    if (apiProxy.hasSession()) {
      await apiProxy
        .request({ method: 'POST', path: '/api/v1/auth/logout', body: {} })
        .catch(() => undefined);
    }
    apiProxy.clearSession();
    return { loggedOut: true };
  });

  ipcMain.handle(IPC_CHANNELS.AUTH_UNLOCK_PIN, async (_evt: IpcMainInvokeEvent, raw: unknown) => {
    const input = AuthUnlockPinIpcRequestSchema.parse(raw);
    const res = await apiProxy.request<{ ok?: boolean }>({
      method: 'POST',
      path: '/api/v1/auth/verify-unlock',
      body: input,
    });
    return { ok: res.ok && Boolean(res.data.ok) };
  });

  ipcMain.handle(
    IPC_CHANNELS.AUTH_RECOVER_SUPERADMIN,
    async (_evt: IpcMainInvokeEvent, raw: unknown) => {
      const cfg = nodeConfigStore.load();
      if (!cfg.isConfigured || cfg.nodeRole !== 'SERVER_MAIN') {
        throw new Error('RECOVERY_NOT_ALLOWED_REMOTE');
      }
      const input = RecoverSuperadminRequestSchema.parse(raw);
      if (!apiProxy.getTarget()) pointProxyToConfig(apiProxy, cfg);
      const res = await apiProxy.request<
        RecoverSuperadminResponse | { error?: string; message?: string }
      >({
        method: 'POST',
        path: '/api/v1/auth/recover-superadmin',
        omitSessionToken: true,
        body: input,
      });
      if (!res.ok) {
        const errData = res.data as { error?: string; message?: string };
        throw new Error(errData.error ?? errData.message ?? 'INVALID_RECOVERY_KEY');
      }
      return res.data as RecoverSuperadminResponse;
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.NETWORK_TEST_CONNECTION,
    async (_evt: IpcMainInvokeEvent, raw: unknown) => probeServerHealthConnection(raw),
  );

  ipcMain.handle(IPC_CHANNELS.SERVER_TOGGLE_STATE, async (_evt: IpcMainInvokeEvent, action) => {
    const cfg = nodeConfigStore.load();
    const out = await serverRuntimeHost.toggle(
      action === 'STOP' ? 'STOP' : 'START',
      cfg.serverPort,
    );
    if (out.ok && out.startInfo) apiProxy.setLocalServerTarget(out.startInfo);
    return { serverState: out.serverState, port: out.port, serverError: out.serverError };
  });

  ipcMain.handle(IPC_CHANNELS.SERVER_RETRY_START, async () => {
    const cfg = nodeConfigStore.load();
    const out = await serverRuntimeHost.start({ port: cfg.serverPort });
    if (out.ok && out.startInfo) apiProxy.setLocalServerTarget(out.startInfo);
    return buildRuntimeBootstrapResponse(deps);
  });

  ipcMain.handle(IPC_CHANNELS.NETWORK_RETRY_CONNECTION, async () => {
    const cfg = nodeConfigStore.load();
    if (!apiProxy.getTarget()) pointProxyToConfig(apiProxy, cfg);
    const t0 = Date.now();
    try {
      const res = await apiProxy.request({
        method: 'GET',
        path: '/api/v1/health',
        omitSessionToken: true,
      });
      if (!res.ok) return { transportMode: 'OFFLINE_READONLY' as const, latencyMs: null };
      const mode: BootstrapResponse['transportMode'] =
        cfg.nodeRole === 'CLIENT_REMOTE'
          ? 'TAILSCALE'
          : cfg.nodeRole === 'SERVER_MAIN'
            ? 'LOCAL_SERVER'
            : 'LAN';
      return { transportMode: mode, latencyMs: Math.max(0, Date.now() - t0) };
    } catch {
      return { transportMode: 'OFFLINE_READONLY' as const, latencyMs: null };
    }
  });

  ipcMain.handle(IPC_CHANNELS.BACKUP_RESTORE_CCBAK, async (_evt, raw: unknown) => {
    const parsed = AnyBackupRestoreIpcRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        message: 'Indique el archivo .ccbak y las credenciales de restauración válidas.',
      };
    }
    const normalized =
      'mode' in parsed.data ? parsed.data : { mode: 'RECOVERY_KEY' as const, ...parsed.data };
    try {
      return await executeCcbakRestoreFlow({
        ...normalized,
        nodeConfigStore,
        serverRuntimeHost,
        apiProxy,
        dpapi,
      });
    } catch (err) {
      if (err instanceof DisasterRestoreError) {
        return {
          ok: false,
          error: err.code,
          message: err.message,
        };
      }
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'No se pudo restaurar el archivo .ccbak.',
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_SELECT_DIRECTORY, async (_evt, raw: unknown) => {
    const parsed = SelectDirectoryIpcRequestSchema.parse(raw);
    const picker = deps.selectDirectoryDialog ?? defaultOpenDirectoryDialog;
    return picker(parsed);
  });
}
