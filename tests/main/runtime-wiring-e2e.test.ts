import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  IPC_CHANNELS,
  type ApiProxyResponse,
  type BootstrapResponse,
} from '@contabcore/shared/contracts/ipc';
import { registerLocalExcelIpcHandlers } from '../../apps/desktop/src/main/importer/local-excel-ipc';
import {
  MainApiProxyService,
  registerApiProxyIpcHandlers,
} from '../../apps/desktop/src/main/ipc/api-proxy-ipc';
import {
  buildRuntimeBootstrapResponse,
  pointProxyToConfig,
  registerOnboardingAuthIpcHandlers,
} from '../../apps/desktop/src/main/ipc/onboarding-auth-ipc';
import { createNodeConfigStore } from '../../apps/desktop/src/main/runtime/node-config-store';
import { ServerRuntimeHost } from '../../apps/desktop/src/main/runtime/server-lifecycle';
import type { DpapiBackend } from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import {
  createCcbakBackup,
  inspectCcbakHeader,
} from '../../apps/desktop/src/server/backups/ccbak-packager';
import { readVmkAdminPasswordWrapFile } from '../../apps/desktop/src/server/crypto/admin-password-wrap';
import { verifyRecoveryKeyLastFour } from '../../apps/desktop/src/server/crypto/recovery-key';
import { readVmkRecoveryWrapFile } from '../../apps/desktop/src/server/crypto/recovery-wrap-store';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const memoryDpapi: DpapiBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) =>
    Buffer.from(`dpapi-enc:${Buffer.from(plain, 'utf8').toString('base64')}`, 'utf8'),
  decryptString: (cipher) => {
    const raw = cipher.toString('utf8');
    if (!raw.startsWith('dpapi-enc:')) throw new Error('DPAPI_DECRYPT_FAILED');
    return Buffer.from(raw.slice('dpapi-enc:'.length), 'base64').toString('utf8');
  },
};

function createMockIpcHarness() {
  const handlers = new Map<string, (evt: IpcMainInvokeEvent, ...args: unknown[]) => unknown>();
  const ipcMain: Pick<IpcMain, 'handle'> = {
    handle: (channel, listener) => {
      handlers.set(channel, listener as (evt: IpcMainInvokeEvent, ...args: unknown[]) => unknown);
    },
  };
  const invoke = async <T = unknown>(channel: string, payload?: unknown): Promise<T> => {
    const fn = handlers.get(channel);
    if (!fn) throw new Error(`Canal IPC no registrado: ${channel}`);
    return (await fn({} as IpcMainInvokeEvent, payload)) as T;
  };
  return { ipcMain, invoke };
}

async function buildSampleWorkbookBase64(): Promise<string> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('PRINCIPAL');
  ws.addRow(['RUC', 'RAZON SOCIAL', 'REGIMEN', 'ESTADO']);
  ws.addRow(['20601234565', 'IMPORTACIONES SOL DEL NORTE S.A.C.', 'RMT', 'ACTIVO']);
  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr).toString('base64');
}

describe('UAT-01A Runtime Wiring E2E: ServerRuntimeHost, Proxy TLS, Excel IPC, Restart & EADDRINUSE', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  function wireRuntimeStack(ws: TempWorkspaceHandle, fixedPort = 0) {
    const userDataDir = ws.resolvePath('userData');
    const downloadsDefault = ws.resolvePath('Documentos', 'Carpeta_Estudio');
    const nodeConfigStore = createNodeConfigStore(userDataDir, downloadsDefault);
    const serverRuntimeHost = new ServerRuntimeHost({
      userDataDir,
      appVersion: '0.1.0-e2e',
      defaultPort: fixedPort,
      host: '127.0.0.1',
      dpapiBackend: memoryDpapi,
      enableMdns: false,
      enableUsbWatcher: false,
    });
    const apiProxy = new MainApiProxyService();
    const { ipcMain, invoke } = createMockIpcHarness();
    const deps = {
      ipcMain,
      appVersion: '0.1.0-e2e',
      nodeConfigStore,
      serverRuntimeHost,
      apiProxy,
      dpapiBackend: memoryDpapi,
      selectDirectoryDialog: async (opts?: { title?: string; defaultPath?: string }) => ({
        canceled: false,
        directoryPath: opts?.defaultPath ?? ws.resolvePath('Estudio_Archivos_Seleccionados'),
      }),
    };
    ipcMain.handle(IPC_CHANNELS.APP_GET_BOOTSTRAP, () => buildRuntimeBootstrapResponse(deps));
    registerApiProxyIpcHandlers(ipcMain, apiProxy);
    registerOnboardingAuthIpcHandlers(deps);
    registerLocalExcelIpcHandlers(ipcMain, {
      openExcelDialog: async () => null,
      inspectWorkbookViaApi: async (payload) => {
        const res = await apiProxy.request<{ message?: string; error?: string }>({
          method: 'POST',
          path: '/api/v1/importer/inspect',
          body: payload,
        });
        if (!res.ok) throw new Error(res.data.message ?? res.data.error ?? `HTTP ${res.status}`);
        return res.data;
      },
    });
    cleanups.push(async () => {
      apiProxy.dispose();
      await serverRuntimeHost.stop();
    });
    return { userDataDir, nodeConfigStore, serverRuntimeHost, apiProxy, invoke };
  }

  it('persiste Onboarding PC Principal, Recovery Key DPAPI, tech, Marca Blanca, Excel IPC y compuerta Login al reiniciar', async () => {
    const ws = createTempWorkspace('cc-uat01a-e2e-');
    cleanups.push(() => ws.cleanup());

    const stack1 = wireRuntimeStack(ws, 0);
    const bootBefore = await stack1.invoke<BootstrapResponse>(IPC_CHANNELS.APP_GET_BOOTSTRAP);
    expect(bootBefore.isConfigured).toBe(false);
    expect(bootBefore.requiresLogin).toBe(false);
    expect(bootBefore.nodeRole).toBe('UNCONFIGURED');

    const pickedDir = await stack1.invoke<{ canceled: boolean; directoryPath: string | null }>(
      IPC_CHANNELS.SYSTEM_SELECT_DIRECTORY,
      { title: 'Carpeta de pruebas', defaultPath: ws.resolvePath('Carpeta_Elegida') },
    );
    expect(pickedDir).toEqual({
      canceled: false,
      directoryPath: ws.resolvePath('Carpeta_Elegida'),
    });

    const downloadsDir = ws.resolvePath('Estudio_Archivos');
    const onboarded = await stack1.invoke<{
      bootstrap: BootstrapResponse;
      adminUser: { id: string; username: string; role: string };
      recoveryKey: string;
    }>(IPC_CHANNELS.ONBOARDING_COMPLETE_SERVER, {
      studioName: 'Estudio Contable Piura Demo S.A.C.',
      studioRuc: '20601234565',
      commercialBrand: 'Piura Contadores Demo',
      brandAccentHex: '#047857',
      downloadsRootPath: downloadsDir,
      fullName: 'Contador Principal',
      username: 'admin_demo',
      password: 'MasterPass#2026',
      pin: '482012',
      techSupportPassword: 'TechKey#2026!',
    });

    expect(onboarded.bootstrap.isConfigured).toBe(true);
    expect(onboarded.bootstrap.requiresLogin).toBe(false);
    expect(onboarded.bootstrap.nodeRole).toBe('SERVER_MAIN');
    expect(onboarded.bootstrap.serverState).toBe('RUNNING');
    expect(onboarded.bootstrap.downloadsRootPath).toBe(downloadsDir);
    expect(onboarded.bootstrap.studioSettingsPublic?.studioRuc).toBe('20601234565');
    expect(onboarded.bootstrap.studioSettingsPublic?.brandAccentHex).toBe('#047857');
    expect(onboarded.bootstrap.lanIp !== undefined).toBe(true);
    expect(verifyRecoveryKeyLastFour(onboarded.recoveryKey, onboarded.recoveryKey.slice(-4))).toBe(
      true,
    );
    expect(onboarded.recoveryKey).toMatch(/^[0-9A-F]{8}(-[0-9A-F]{8}){7}$/);

    const rkDpapiPath = path.join(stack1.userDataDir, 'keys', 'recovery_key.dpapi');
    expect(fs.existsSync(rkDpapiPath)).toBe(true);
    expect(fs.readFileSync(rkDpapiPath, 'utf8')).not.toContain(onboarded.recoveryKey);
    const cfgRaw = fs.readFileSync(stack1.nodeConfigStore.getConfigPath(), 'utf8');
    expect(cfgRaw).not.toContain(onboarded.recoveryKey);
    expect(cfgRaw).not.toContain('MasterPass#2026');

    const usersRes = await stack1.invoke<
      ApiProxyResponse<{
        items: Array<{ id: string; username: string; role: string; pinLocked?: boolean }>;
      }>
    >(IPC_CHANNELS.API_REQUEST, { method: 'GET', path: '/api/v1/users' });
    expect(usersRes.ok).toBe(true);
    expect(usersRes.data.items.map((u) => `${u.username}:${u.role}`).sort()).toEqual([
      'admin_demo:SUPERADMIN',
      'tech:TECH_SUPPORT',
    ]);

    const statusRes = await stack1.invoke<
      ApiProxyResponse<{
        serverState: string;
        connectedClientsCount: number;
        pairedDevicesCount?: number;
      }>
    >(IPC_CHANNELS.API_REQUEST, { method: 'GET', path: '/api/v1/server/status' });
    expect(statusRes.ok).toBe(true);
    expect(statusRes.data.serverState).toBe('RUNNING');
    expect(statusRes.data.connectedClientsCount).toBe(0);
    expect(statusRes.data.pairedDevicesCount).toBe(1);

    const devicesRes = await stack1.invoke<
      ApiProxyResponse<{ items: Array<{ nodeRole: string; isRevoked: boolean }> }>
    >(IPC_CHANNELS.API_REQUEST, { method: 'GET', path: '/api/v1/pairing/devices' });
    expect(devicesRes.ok).toBe(true);
    expect(devicesRes.data.items).toHaveLength(1);
    expect(devicesRes.data.items[0]?.nodeRole).toBe('SERVER_MAIN');

    const sqliteRes = await stack1.invoke<
      ApiProxyResponse<{ schemaVersion: string; journalMode: string; dbLocalPath: string }>
    >(IPC_CHANNELS.API_REQUEST, { method: 'GET', path: '/api/v1/diagnostics/sqlite/status' });
    expect(sqliteRes.ok).toBe(true);
    expect(sqliteRes.data.schemaVersion).toBe('003');
    expect(sqliteRes.data.journalMode).toBe('wal');

    const auditRes = await stack1.invoke<
      ApiProxyResponse<{ total: number; items: Array<{ eventType: string }> }>
    >(IPC_CHANNELS.API_REQUEST, { method: 'GET', path: '/api/v1/audit/logs' });
    expect(auditRes.ok).toBe(true);
    expect(auditRes.data.total).toBeGreaterThanOrEqual(2);
    expect(auditRes.data.items.some((e) => e.eventType === 'STUDIO_BOOTSTRAPPED')).toBe(true);

    // Importador Excel via proxy TLS + .xls OLE2
    const xlsxB64 = await buildSampleWorkbookBase64();
    const inspected = await stack1.invoke<{
      status: string;
      fileBase64?: string;
      inspection?: { sheetCount: number };
    }>(IPC_CHANNELS.IMPORTER_SELECT_AND_INSPECT, {
      fileName: 'cartera_sintetica_dev.xlsx',
      fileBase64: xlsxB64,
    });
    expect(inspected.status).toBe('INSPECTED');
    expect(inspected.fileBase64).toBe(xlsxB64);
    expect(inspected.inspection?.sheetCount).toBe(1);

    const legacyOle = Buffer.from([
      0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00,
    ]).toString('base64');
    const legacyRes = await stack1.invoke<{ status: string }>(
      IPC_CHANNELS.IMPORTER_SELECT_AND_INSPECT,
      {
        fileName: 'viejo.xls',
        fileBase64: legacyOle,
      },
    );
    expect(legacyRes.status).toBe('LEGACY_XLS_DETECTED');

    // PIN lockout -> unlock-pin
    for (let i = 0; i < 5; i++) {
      const fail = await stack1.invoke<{ ok: boolean }>(IPC_CHANNELS.AUTH_UNLOCK_PIN, {
        secretOrPin: '999999',
        asMasterPassword: false,
      });
      expect(fail.ok).toBe(false);
    }
    const adminId = onboarded.adminUser.id;
    const unlockAdmin = await stack1.invoke<ApiProxyResponse<{ unlocked: boolean }>>(
      IPC_CHANNELS.API_REQUEST,
      { method: 'POST', path: `/api/v1/users/${adminId}/unlock-pin`, body: {} },
    );
    expect(unlockAdmin.ok).toBe(true);
    expect(unlockAdmin.data.unlocked).toBe(true);
    const unlockOk = await stack1.invoke<{ ok: boolean }>(IPC_CHANNELS.AUTH_UNLOCK_PIN, {
      secretOrPin: '482012',
      asMasterPassword: false,
    });
    expect(unlockOk.ok).toBe(true);

    // Simular cierre limpio y reapertura del binario (.exe)
    await stack1.serverRuntimeHost.stop();
    stack1.apiProxy.dispose();

    const stack2 = wireRuntimeStack(ws, 0);
    const cfg2 = stack2.nodeConfigStore.load();
    expect(cfg2.isConfigured).toBe(true);
    const restartOut = await stack2.serverRuntimeHost.start({ port: 0, host: '127.0.0.1' });
    expect(restartOut.ok).toBe(true);
    if (restartOut.startInfo) stack2.apiProxy.setLocalServerTarget(restartOut.startInfo);

    const bootAfterRestart = await stack2.invoke<BootstrapResponse>(IPC_CHANNELS.APP_GET_BOOTSTRAP);
    expect(bootAfterRestart.isConfigured).toBe(true);
    expect(bootAfterRestart.requiresLogin).toBe(true);
    expect(bootAfterRestart.studioSettingsPublic?.brandAccentHex).toBe('#047857');

    await expect(
      stack2.invoke(IPC_CHANNELS.AUTH_LOGIN, { username: 'tech', pin: '1234' }),
    ).rejects.toThrow(/PIN rápido configurado/i);
    await expect(
      stack2.invoke(IPC_CHANNELS.AUTH_LOGIN, { username: 'admin_demo', pin: '0000' }),
    ).rejects.toThrow(/INVALID_CREDENTIALS/);

    const pinLoginRes = await stack2.invoke<Record<string, unknown>>(IPC_CHANNELS.AUTH_LOGIN, {
      username: '  ADMIN_DEMO  ',
      pin: '482012',
    });
    expect((pinLoginRes.bootstrap as BootstrapResponse).requiresLogin).toBe(false);
    await stack2.invoke(IPC_CHANNELS.AUTH_LOGOUT);

    const loginRes = await stack2.invoke<Record<string, unknown>>(IPC_CHANNELS.AUTH_LOGIN, {
      username: 'admin_demo',
      password: 'MasterPass#2026',
    });
    expect(loginRes.token).toBeUndefined();
    const bootAuthed = loginRes.bootstrap as BootstrapResponse;
    expect(bootAuthed.requiresLogin).toBe(false);

    // Sin token expuesto tras login, endpoints autenticados funcionan desde Main Proxy
    const settingsAfterLogin = await stack2.invoke<
      ApiProxyResponse<{ commercialBrand: string; brandAccentHex: string }>
    >(IPC_CHANNELS.API_REQUEST, { method: 'GET', path: '/api/v1/studio/settings' });
    expect(settingsAfterLogin.ok).toBe(true);
    expect(settingsAfterLogin.data.commercialBrand).toBe('Piura Contadores Demo');
    expect(settingsAfterLogin.data.brandAccentHex).toBe('#047857');

    // pointProxyToConfig cubre reconexion con config guardada
    pointProxyToConfig(stack2.apiProxy, { ...cfg2, serverPort: restartOut.port });
  });

  it('captura EADDRINUSE sin abortar el proceso y permite reintento 1-clic al liberarse el puerto', async () => {
    const ws = createTempWorkspace('cc-uat01a-eaddr-');
    cleanups.push(() => ws.cleanup());

    const blocker = net.createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', () => resolve()));
    const addr = blocker.address() as net.AddressInfo;
    const busyPort = addr.port;
    let blockerClosed = false;
    cleanups.push(async () => {
      if (!blockerClosed) {
        await new Promise<void>((resolve) => blocker.close(() => resolve()));
      }
    });

    const stack = wireRuntimeStack(ws, busyPort);
    const errOut = await stack.serverRuntimeHost.start({ port: busyPort, host: '127.0.0.1' });
    expect(errOut.ok).toBe(false);
    expect(errOut.serverState).toBe('ERROR');
    expect(errOut.serverError).toContain('EADDRINUSE');

    stack.nodeConfigStore.save({
      ...stack.nodeConfigStore.load(),
      isConfigured: true,
      nodeRole: 'SERVER_MAIN',
      serverPort: busyPort,
    });
    const bootErr = await stack.invoke<BootstrapResponse>(IPC_CHANNELS.APP_GET_BOOTSTRAP);
    expect(bootErr.serverState).toBe('ERROR');
    expect(bootErr.serverError).toContain('EADDRINUSE');

    await new Promise<void>((resolve) => blocker.close(() => resolve()));
    blockerClosed = true;

    const bootRetried = await stack.invoke<BootstrapResponse>(IPC_CHANNELS.SERVER_RETRY_START);
    expect(bootRetried.serverState).toBe('RUNNING');
    expect(bootRetried.serverError).toBeNull();
  });

  it('UAT-11A IPC BACKUP_RESTORE_CCBAK restaura por ADMIN_PASSWORD en PC nueva regenerando Recovery Key 256-bit y rechaza legacy', async () => {
    const wsOrigin = createTempWorkspace('cc-uat11a-ipc-src-');
    const wsTarget = createTempWorkspace('cc-uat11a-ipc-dst-');
    cleanups.push(
      () => wsOrigin.cleanup(),
      () => wsTarget.cleanup(),
    );

    const src = wireRuntimeStack(wsOrigin, 0);
    const onboarded = await src.invoke<{ recoveryKey: string }>(
      IPC_CHANNELS.ONBOARDING_COMPLETE_SERVER,
      {
        studioName: 'Estudio IPC Dual SAC',
        studioRuc: '20601234565',
        commercialBrand: 'Dual Brand',
        brandAccentHex: '#047857',
        downloadsRootPath: wsOrigin.resolvePath('dl'),
        fullName: 'Jefe IPC',
        username: 'jefe_ipc',
        password: 'MasterIpc#2026',
        pin: '135790',
      },
    );
    expect(
      readVmkAdminPasswordWrapFile(path.join(src.userDataDir, 'keys'))?.usernameNormalized,
    ).toBe('jefe_ipc');

    const cli = await src.invoke<ApiProxyResponse<{ id: string }>>(IPC_CHANNELS.API_REQUEST, {
      method: 'POST',
      path: '/api/v1/clients',
      body: {
        ruc: '20601234565',
        razonSocial: 'CLIENTE IPC DUAL SAC',
        lifecycleStatus: 'ACTIVO',
        regimen: 'RG',
      },
    });
    expect(cli.ok).toBe(true);

    const bak = await src.invoke<ApiProxyResponse<{ filePath: string }>>(IPC_CHANNELS.API_REQUEST, {
      method: 'POST',
      path: '/api/v1/backups/local',
      body: {},
    });
    expect(bak.ok).toBe(true);

    const h = src.serverRuntimeHost.getState().handle!;
    const legacyBak = await createCcbakBackup(
      h.db,
      Buffer.alloc(32, 7),
      onboarded.recoveryKey,
      wsOrigin.resolvePath('legacy-baks'),
      {
        legacyPayloadMode: 'RECOVERY_KEY_V1',
        recordHistory: false,
        recordAudit: false,
        pbkdf2Iterations: 1000,
      },
    );
    await src.serverRuntimeHost.stop();

    const dst = wireRuntimeStack(wsTarget, 0);
    expect(fs.existsSync(path.join(dst.userDataDir, 'keys', 'recovery_key.dpapi'))).toBe(false);

    const legErr = await dst.invoke<{ ok: boolean; error?: string; message: string }>(
      IPC_CHANNELS.BACKUP_RESTORE_CCBAK,
      {
        mode: 'ADMIN_PASSWORD',
        filePath: legacyBak.filePath,
        adminUsername: 'jefe_ipc',
        adminPassword: 'MasterIpc#2026',
      },
    );
    expect(legErr.ok).toBe(false);
    expect(legErr.error).toBe('CCBAK_LEGACY_RECOVERY_KEY_ONLY');

    const okRes = await dst.invoke<{ ok: boolean; generatedRecoveryKey?: string; message: string }>(
      IPC_CHANNELS.BACKUP_RESTORE_CCBAK,
      {
        mode: 'ADMIN_PASSWORD',
        filePath: bak.data.filePath,
        adminUsername: ' JEFE_IPC ',
        adminPassword: 'MasterIpc#2026',
      },
    );
    expect(okRes.ok).toBe(true);
    expect(okRes.generatedRecoveryKey).toMatch(/^[0-9A-F]{8}(-[0-9A-F]{8}){7}$/);
    const dstKeysDir = path.join(dst.userDataDir, 'keys');
    expect(fs.existsSync(path.join(dstKeysDir, 'recovery_key.dpapi'))).toBe(true);
    expect(readVmkRecoveryWrapFile(dstKeysDir)).not.toBeNull();
    expect(readVmkAdminPasswordWrapFile(dstKeysDir)?.usernameNormalized).toBe('jefe_ipc');

    await dst.invoke(IPC_CHANNELS.AUTH_LOGIN, { username: 'jefe_ipc', password: 'MasterIpc#2026' });
    const clients = await dst.invoke<ApiProxyResponse<{ items: Array<{ razon_social: string }> }>>(
      IPC_CHANNELS.API_REQUEST,
      { method: 'GET', path: '/api/v1/clients' },
    );
    expect(clients.data.items.some((c) => c.razon_social === 'CLIENTE IPC DUAL SAC')).toBe(true);

    // Nuevo respaldo automatico en la PC restaurada usa la nueva generatedRecoveryKey y conserva adminPasswordWrap
    const nextBak = await dst.invoke<ApiProxyResponse<{ filePath: string }>>(
      IPC_CHANNELS.API_REQUEST,
      {
        method: 'POST',
        path: '/api/v1/backups/local',
        body: {},
      },
    );
    expect(nextBak.ok).toBe(true);
    const nextHdr = inspectCcbakHeader(nextBak.data.filePath).header;
    expect(nextHdr.payloadKeyMode).toBe('VMK_HKDF_V2');
    expect(nextHdr.adminPasswordWrap?.usernameNormalized).toBe('jefe_ipc');
  }, 15_000);
});
