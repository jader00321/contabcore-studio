import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { afterEach, describe, expect, it } from 'vitest';
import type { NetworkTestConnectionResult } from '@contabcore/shared';
import {
  IPC_CHANNELS,
  type ApiProxyResponse,
  type BootstrapResponse,
} from '@contabcore/shared/contracts/ipc';
import { computeRucCheckDigit } from '@contabcore/shared/tax/ruc-validator';
import {
  MainApiProxyService,
  registerApiProxyIpcHandlers,
} from '../../apps/desktop/src/main/ipc/api-proxy-ipc';
import {
  buildRuntimeBootstrapResponse,
  registerOnboardingAuthIpcHandlers,
} from '../../apps/desktop/src/main/ipc/onboarding-auth-ipc';
import { createNodeConfigStore } from '../../apps/desktop/src/main/runtime/node-config-store';
import { ServerRuntimeHost } from '../../apps/desktop/src/main/runtime/server-lifecycle';
import type { DpapiBackend } from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const memoryDpapi: DpapiBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (p) => Buffer.from(`dpapi-enc:${Buffer.from(p, 'utf8').toString('base64')}`),
  decryptString: (c) => {
    const raw = c.toString('utf8');
    if (!raw.startsWith('dpapi-enc:')) throw new Error('DPAPI_DECRYPT_FAILED');
    return Buffer.from(raw.slice(10), 'base64').toString('utf8');
  },
};

function createIpcHarness() {
  const handlers = new Map<string, (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown>();
  const ipcMain: Pick<IpcMain, 'handle'> = {
    handle: (ch, fn) =>
      void handlers.set(ch, fn as (e: IpcMainInvokeEvent, ...a: unknown[]) => unknown),
  };
  const invoke = async <T = unknown>(ch: string, payload?: unknown): Promise<T> => {
    const fn = handlers.get(ch);
    if (!fn) throw new Error(`Canal IPC no registrado: ${ch}`);
    return (await fn({} as IpcMainInvokeEvent, payload)) as T;
  };
  return { ipcMain, invoke };
}

const mkRuc = (p10: string) => `${p10}${computeRucCheckDigit(p10)}`;

describe('UAT-10B Network E2E Real PC Cliente <-> PC Principal (TOFU, cartera por defecto y Zero-Trust)', () => {
  const cleanups: Array<() => Promise<void> | void> = [];
  afterEach(async () => {
    while (cleanups.length > 0) await cleanups.pop()!();
  });

  function wireNode(ws: TempWorkspaceHandle, clientIdentityDir?: string) {
    const userDataDir = ws.resolvePath('userData');
    const nodeConfigStore = createNodeConfigStore(userDataDir, ws.resolvePath('Descargas'));
    const serverRuntimeHost = new ServerRuntimeHost({
      userDataDir,
      appVersion: '0.1.0-net-e2e',
      defaultPort: 0,
      host: '127.0.0.1',
      dpapiBackend: memoryDpapi,
      enableMdns: false,
      enableUsbWatcher: false,
    });
    const apiProxy = new MainApiProxyService();
    const { ipcMain, invoke } = createIpcHarness();
    const deps = {
      ipcMain,
      appVersion: '0.1.0-net-e2e',
      nodeConfigStore,
      serverRuntimeHost,
      apiProxy,
      dpapiBackend: memoryDpapi,
      clientIdentityDir,
      selectDirectoryDialog: async () => ({
        canceled: false,
        directoryPath: ws.resolvePath('Estudio_Archivos'),
      }),
    };
    ipcMain.handle(IPC_CHANNELS.APP_GET_BOOTSTRAP, () => buildRuntimeBootstrapResponse(deps));
    registerApiProxyIpcHandlers(ipcMain, apiProxy);
    registerOnboardingAuthIpcHandlers(deps);
    cleanups.push(async () => {
      apiProxy.dispose();
      await serverRuntimeHost.stop();
    });
    const api = <T = Record<string, unknown>>(method: string, path: string, body?: unknown) =>
      invoke<ApiProxyResponse<T>>(IPC_CHANNELS.API_REQUEST, { method, path, body });
    return { invoke, api };
  }

  it('vincula PC Cliente via sonda HTTPS + pairing 6 digitos y verifica cartera ALL_CLIENTS vs ASSIGNED_ONLY', async () => {
    const wsServer = createTempWorkspace('cc-uat10b-srv-');
    const wsClient = createTempWorkspace('cc-uat10b-cli-');
    cleanups.push(() => wsClient.cleanup());
    cleanups.push(() => wsServer.cleanup());

    const srv = wireNode(wsServer);
    const cli = wireNode(wsClient, wsClient.resolvePath('clientIdentity'));

    const boot = await srv.invoke<{ bootstrap: BootstrapResponse }>(
      IPC_CHANNELS.ONBOARDING_COMPLETE_SERVER,
      {
        studioName: 'Estudio Piura Red Real',
        studioRuc: '20100070970',
        commercialBrand: 'Piura Red Real',
        brandAccentHex: '#1E40AF',
        downloadsRootPath: wsServer.resolvePath('Carpeta_Estudio'),
        fullName: 'Jefe Red Principal',
        username: 'jefe_red',
        password: 'MasterPass#2026',
        pin: '246810',
      },
    );
    const serverPort = boot.bootstrap.serverPort;
    expect(boot.bootstrap.nodeRole).toBe('SERVER_MAIN');
    expect(serverPort).toBeGreaterThan(0);

    await srv.invoke(IPC_CHANNELS.AUTH_LOGIN, {
      username: 'jefe_red',
      password: 'MasterPass#2026',
    });

    const empA = (
      await srv.api<{ id: string }>('POST', '/api/v1/clients', {
        ruc: mkRuc('2060100001'),
        razonSocial: 'EMPRESA RED ALFA S.A.C.',
        lifecycleStatus: 'ACTIVO',
        regimen: 'RMT',
      })
    ).data.id;
    const empB = (
      await srv.api<{ id: string }>('POST', '/api/v1/clients', {
        ruc: mkRuc('2060100002'),
        razonSocial: 'EMPRESA RED BETA S.A.C.',
        lifecycleStatus: 'ACTIVO',
        regimen: 'RG',
      })
    ).data.id;

    const vBRes = await srv.api<{ id: string }>('POST', `/api/v1/vault/client/${empB}/entries`, {
      portalCode: 'SUNAT_SOL',
      label: 'SOL Beta',
      usernamePlain: 'USRBETA',
      plaintextSecret: 'ClaveSecretaBeta#2026',
    });
    expect(vBRes.status).toBe(201);
    const vaultBId = vBRes.data.id;

    await srv.api('POST', `/api/v1/clients/${empB}/notes`, {
      noteType: 'OPERATIONAL',
      content: 'Nota interna confidencial Beta',
    });

    const workerCreate = await srv.api<{ id: string; portfolioScope: string }>(
      'POST',
      '/api/v1/users',
      {
        username: 'ana_red',
        fullName: 'Ana Red Cartera',
        role: 'ACCOUNTANT_WORKER',
        password: 'WorkerPass#2026',
        canViewSecretsDirect: false,
        secretScope: 'NONE',
        offlineCachePolicy: 'DIRECTORY_ONLY',
      },
    );
    expect(workerCreate.status).toBe(201);
    expect(workerCreate.data.portfolioScope).toBe('ALL_CLIENTS');
    const workerId = workerCreate.data.id;

    const pairingCode = (await srv.api<{ code: string }>('POST', '/api/v1/pairing/code', {})).data
      .code;
    expect(pairingCode).toMatch(/^\d{6}$/);

    // Sonda en vivo + TOFU pairing desde PC Cliente real
    const probe = await cli.invoke<NetworkTestConnectionResult>(
      IPC_CHANNELS.NETWORK_TEST_CONNECTION,
      {
        host: '127.0.0.1',
        port: serverPort,
      },
    );
    expect(probe).toMatchObject({ reachable: true, status: 'RUNNING' });
    expect(probe.latencyMs).not.toBeNull();

    const paired = await cli.invoke<{ pinnedCertSha256: string; bootstrap: BootstrapResponse }>(
      IPC_CHANNELS.ONBOARDING_COMPLETE_CLIENT,
      { nodeRole: 'CLIENT_LAN', host: '127.0.0.1', port: serverPort, pairingCode },
    );
    expect(paired.pinnedCertSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(paired.bootstrap.nodeRole).toBe('CLIENT_LAN');
    expect(paired.bootstrap.requiresLogin).toBe(true);

    const loginCli = await cli.invoke<{
      user: { portfolioScope?: string; canViewSecretsDirect: boolean };
      bootstrap: BootstrapResponse;
    }>(IPC_CHANNELS.AUTH_LOGIN, { username: 'ana_red', password: 'WorkerPass#2026' });
    expect(loginCli.user.portfolioScope).toBe('ALL_CLIENTS');
    expect(loginCli.user.canViewSecretsDirect).toBe(false);
    expect(loginCli.bootstrap.transportMode).toBe('LAN');

    // Con 0 asignaciones y alcance por defecto ALL_CLIENTS: ve ambas empresas y puede pedir pase
    expect((await cli.api<{ total: number }>('GET', '/api/v1/clients')).data.total).toBe(2);
    const passReq = await cli.api<{ status: string }>('POST', '/api/v1/passes/request', {
      clientId: empB,
      vaultEntryId: vaultBId,
      durationPreset: '15_MIN',
      reason: 'Declaracion PDT desde PC Cliente',
    });
    expect(passReq.status).toBe(201);
    expect(passReq.data.status).toBe('PENDIENTE');

    // Zero-Trust RN-03 / RN-13 / recuperacion remota bloqueada
    expect(
      (await cli.api('POST', `/api/v1/vault/client/${empB}/reveal`, { vaultEntryId: vaultBId }))
        .status,
    ).toBe(403);
    const syncAll = await cli.api<{
      clients: unknown[];
      notes: unknown[];
      vaultEntries: unknown[];
    }>('GET', '/api/v1/sync/snapshot');
    expect(syncAll.data.clients).toHaveLength(2);
    expect(syncAll.data.notes).toHaveLength(0);
    expect(syncAll.data.vaultEntries).toHaveLength(0);

    await expect(
      cli.invoke(IPC_CHANNELS.AUTH_RECOVER_SUPERADMIN, {
        recoveryKey: '0'.repeat(64),
        newPassword: 'HackPass#2026',
      }),
    ).rejects.toThrow(/RECOVERY_NOT_ALLOWED_REMOTE/);

    // Jefe restringe trabajador a ASSIGNED_ONLY y luego asigna solo Emp A
    const patchRes = await srv.api<{ portfolioScope: string }>(
      'PATCH',
      `/api/v1/users/${workerId}`,
      {
        portfolioScope: 'ASSIGNED_ONLY',
      },
    );
    expect(patchRes.status).toBe(200);
    expect(patchRes.data.portfolioScope).toBe('ASSIGNED_ONLY');

    expect((await cli.api<{ total: number }>('GET', '/api/v1/clients')).data.total).toBe(0);
    expect((await cli.api('GET', `/api/v1/clients/${empB}`)).status).toBe(403);

    await srv.api('POST', '/api/v1/clients/assign', { clientIds: [empA], userId: workerId });
    const assignedList = await cli.api<{ total: number; items: Array<{ id: string }> }>(
      'GET',
      '/api/v1/clients',
    );
    expect(assignedList.data.total).toBe(1);
    expect(assignedList.data.items[0]?.id).toBe(empA);
    expect((await cli.api('GET', `/api/v1/clients/${empB}`)).status).toBe(403);
  });
});
