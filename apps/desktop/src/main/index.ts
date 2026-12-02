import path from 'node:path';
import {
  BootstrapResponseSchema,
  IPC_CHANNELS,
  VaultCopySecretIpcRequestSchema,
} from '@contabcore/shared/contracts/ipc';
import { app, BrowserWindow, ipcMain } from 'electron';
import Database from 'better-sqlite3';
import { resolveLicenseMode } from '../server/licensing/provider-factory';
import { registerLocalExcelIpcHandlers } from './importer/local-excel-ipc';
import { MainApiProxyService, registerApiProxyIpcHandlers } from './ipc/api-proxy-ipc';
import {
  buildRuntimeBootstrapResponse,
  pointProxyToConfig,
  registerOnboardingAuthIpcHandlers,
} from './ipc/onboarding-auth-ipc';
import { buildPortalProxyCallbacks, registerPortalIpcHandlers } from './ipc/portal-ipc';
import { registerSystemFilesUsbIpcHandlers } from './ipc/system-files-usb-ipc';
import { createNodeConfigStore } from './runtime/node-config-store';
import { buildDefaultLicenseSnapshot, ServerRuntimeHost } from './runtime/server-lifecycle';
import { ClipboardGuard } from './security/clipboard-guard';
import { BootCanaryManager } from './updater/lan-updater';
import { PortalViewManager, type ContentViewHostLike } from './windows/portal-view-manager';
import { applyMainWindowHardening, resolveMainWindowIcon } from './windows/window-hardening';

const bootStartMs = Date.now();
const isSmokeMode = process.env.CONTABCORE_SMOKE_EXIT === '1';

function verifyBetterSqlite3ElectronAbi(): void {
  const db = new Database(':memory:');
  try {
    const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    if (!row || row.ok !== 1) {
      throw new Error('SELECT 1 en better-sqlite3 no devolvio resultado esperado.');
    }
    console.log('SQLITE_ELECTRON_ABI=OK');
  } finally {
    db.close();
  }
}

function createMainWindow(): BrowserWindow {
  const appRoot = app.getAppPath();
  const preloadPath = path.join(appRoot, 'out', 'preload', 'preload-app.js');
  const rendererHtml = path.join(appRoot, 'out', 'renderer', 'index.html');

  const icon = resolveMainWindowIcon(appRoot);
  const win = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1280,
    minHeight: 720,
    show: !isSmokeMode,
    autoHideMenuBar: true,
    ...(icon ? { icon } : {}),
    title: 'ContabCore Studio',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: !app.isPackaged && !isSmokeMode,
    },
  });

  applyMainWindowHardening(win, {
    isPackaged: app.isPackaged,
    isSmokeMode,
  });

  if (isSmokeMode) {
    win.webContents.once('did-fail-load', (_evt, errorCode, errorDescription) => {
      console.error(`SMOKE_BOOT_FAILED=${errorCode}:${errorDescription}`);
      app.exit(1);
    });
    win.webContents.once('did-finish-load', () => {
      try {
        verifyBetterSqlite3ElectronAbi();
        console.log(`LICENSE_MODE_ACTIVE=${resolveLicenseMode()}`);
        console.log(`SMOKE_BOOT_OK ELAPSED_MS=${Date.now() - bootStartMs}`);
        app.exit(0);
      } catch (err) {
        console.error(
          `SQLITE_ELECTRON_ABI=ERROR ${err instanceof Error ? err.message : String(err)}`,
        );
        app.exit(1);
      }
    });
  }

  const devRendererUrl = process.env.ELECTRON_RENDERER_URL;
  void (devRendererUrl ? win.loadURL(devRendererUrl) : win.loadFile(rendererHtml));
  return win;
}

const hasSingleInstanceLock = isSmokeMode ? true : app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  let mainWindow: BrowserWindow | null = null;

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  void app.whenReady().then(async () => {
    if (isSmokeMode) {
      ipcMain.handle(IPC_CHANNELS.APP_GET_BOOTSTRAP, () =>
        BootstrapResponseSchema.parse({
          isConfigured: false,
          nodeRole: 'UNCONFIGURED',
          serverState: 'STOPPED',
          serverPort: 4820,
          appVersion: app.getVersion(),
          transportMode: 'LOCAL_SERVER',
          license: buildDefaultLicenseSnapshot(resolveLicenseMode()),
          studioSettingsPublic: null,
        }),
      );
      mainWindow = createMainWindow();
      return;
    }

    const userDataDir = app.getPath('userData');
    const appVersion = app.getVersion();
    const defaultDownloadsRoot = path.join(app.getPath('documents'), 'Carpeta_Estudio');
    const bootCanary = new BootCanaryManager({
      canaryFilePath: path.join(userDataDir, 'boot_canary.json'),
    });
    void bootCanary.recordStartupAttempt();

    const nodeConfigStore = createNodeConfigStore(userDataDir, defaultDownloadsRoot);
    const initialCfg = nodeConfigStore.load();
    const serverRuntimeHost = new ServerRuntimeHost({
      userDataDir,
      appVersion,
      defaultPort: initialCfg.serverPort,
      enableUsbWatcher: !isSmokeMode,
    });
    const apiProxy = new MainApiProxyService();
    const clipboardGuard = new ClipboardGuard();

    if (initialCfg.isConfigured && initialCfg.nodeRole === 'SERVER_MAIN') {
      const outcome = await serverRuntimeHost.start({
        port: initialCfg.serverPort,
        host: '0.0.0.0',
      });
      if (outcome.ok && outcome.startInfo) {
        apiProxy.setLocalServerTarget(outcome.startInfo);
      }
    } else if (initialCfg.isConfigured) {
      pointProxyToConfig(apiProxy, initialCfg);
    }

    const runtimeDeps = {
      ipcMain,
      appVersion,
      nodeConfigStore,
      serverRuntimeHost,
      apiProxy,
    };

    ipcMain.handle(IPC_CHANNELS.APP_GET_BOOTSTRAP, () =>
      buildRuntimeBootstrapResponse(runtimeDeps),
    );
    ipcMain.handle(IPC_CHANNELS.UPDATE_TRIGGER_INSTALL, async () => ({
      ok: true,
      message: 'Reinicio programado para aplicar actualizacion LAN.',
    }));
    ipcMain.handle(IPC_CHANNELS.VAULT_COPY_SECRET, (_evt, raw: unknown) => {
      const parsed = VaultCopySecretIpcRequestSchema.parse(raw);
      clipboardGuard.copySecretWithAutoWipe(parsed.secretText);
    });
    ipcMain.handle(IPC_CHANNELS.VAULT_WIPE_CLIPBOARD, () => clipboardGuard.wipeNowIfStillSecret());

    registerApiProxyIpcHandlers(ipcMain, apiProxy);
    registerOnboardingAuthIpcHandlers(runtimeDeps);
    registerSystemFilesUsbIpcHandlers({
      ipcMain,
      getNodeRole: () => nodeConfigStore.load().nodeRole,
      getUpdatesDir: () => serverRuntimeHost.getPaths().updatesDir,
      getAuthorizedLogoPath: () =>
        serverRuntimeHost.readStudioPublicSnapshot()?.logoPath ??
        nodeConfigStore.load().studioSettingsPublic?.logoPath ??
        null,
    });
    registerLocalExcelIpcHandlers(ipcMain, {
      inspectWorkbookViaApi: async (payload) => {
        const res = await apiProxy.request<{ message?: string; error?: string }>({
          method: 'POST',
          path: '/api/v1/importer/inspect',
          body: payload,
        });
        if (!res.ok) {
          throw new Error(res.data.message ?? res.data.error ?? `HTTP ${res.status}`);
        }
        return res.data;
      },
    });

    mainWindow = createMainWindow();
    const portalPreloadPath = path.join(app.getAppPath(), 'out', 'preload', 'preload-portal.js');
    const portalManager = new PortalViewManager({
      hostWindow: mainWindow as unknown as ContentViewHostLike,
      preloadPortalPath: portalPreloadPath,
      getDownloadsRootPath: () => nodeConfigStore.load().downloadsRootPath,
      onPushEvent: (payload) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_CHANNELS.EVENT_PUSH, payload);
        }
      },
    });

    registerPortalIpcHandlers({
      ipcMain,
      portalManager,
      getDownloadsRootPath: () => nodeConfigStore.load().downloadsRootPath,
      ...buildPortalProxyCallbacks({
        requestApi: (req) => apiProxy.request(req),
        getServerIdentityPubPem: () =>
          serverRuntimeHost.getState().handle?.tlsIdentity.serverIdentityPubPem ??
          nodeConfigStore.load().serverIdentityPubPem,
        onCaptchaDetected: ({ viewId, clientId }) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send(IPC_CHANNELS.EVENT_PUSH, {
              type: 'portal:captcha-detected',
              viewId,
              clientId,
            });
          }
        },
      }),
    });

    let isQuitting = false;
    let disposedSync = false;
    const safeDisposeSyncResources = () => {
      if (disposedSync) return;
      disposedSync = true;
      try {
        serverRuntimeHost.stopUsbWatcher();
      } catch {
        // Ignore USB watcher stop errors during quit
      }
      try {
        clipboardGuard.wipeNowIfStillSecret();
      } catch {
        // Ignore clipboard wipe errors during quit
      }
      try {
        clipboardGuard.dispose();
      } catch {
        // Ignore clipboard guard dispose errors during quit
      }
      try {
        portalManager.disposeAll();
      } catch {
        // Ignore Object has been destroyed during host teardown
      }
      try {
        apiProxy.dispose();
      } catch {
        // Ignore proxy dispose errors during quit
      }
    };

    mainWindow.on('close', () => {
      try {
        portalManager.disposeAll();
      } catch {
        // Ignore teardown errors when host window closes
      }
    });
    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    app.on('before-quit', (event) => {
      safeDisposeSyncResources();
      if (!isQuitting && serverRuntimeHost.getState().handle) {
        event.preventDefault();
        isQuitting = true;
        void serverRuntimeHost.stop().finally(() => {
          app.quit();
        });
      }
    });

    mainWindow.webContents.once('did-finish-load', () => {
      bootCanary.markBootHealthy();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
