import path from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';
import Database from 'better-sqlite3';
import {
  BootstrapResponseSchema,
  IPC_CHANNELS,
  VaultCopySecretIpcRequestSchema,
  type BootstrapResponse,
} from '@contabcore/shared/contracts/ipc';
import { registerPortalIpcHandlers } from './ipc/portal-ipc';
import { ClipboardGuard } from './security/clipboard-guard';
import { BootCanaryManager } from './updater/lan-updater';
import { PortalViewManager, type ContentViewHostLike } from './windows/portal-view-manager';

const bootStartMs = Date.now();
const isSmokeMode = process.env.CONTABCORE_SMOKE_EXIT === '1';

function buildInitialBootstrap(): BootstrapResponse {
  return BootstrapResponseSchema.parse({
    isConfigured: false,
    nodeRole: 'UNCONFIGURED',
    serverState: 'STOPPED',
    serverPort: 4820,
    appVersion: app.getVersion(),
    transportMode: 'LOCAL_SERVER',
    license: {
      mode: 'PILOT_OPEN',
      lifecycleState: 'PILOT_OPEN',
      planTier: 'PILOT_OPEN',
      billingCycle: 'PILOT',
      licenseId: null,
      studioName: null,
      studioRuc: null,
      issuedAt: null,
      expiresAt: null,
      daysRemaining: null,
      graceDaysRemaining: 0,
      clockTamperDetected: false,
      hardwareMismatchWarning: false,
      features: {
        lanSync: true,
        remoteTailscale: true,
        tempAccessPasses: true,
        offlineCache: true,
        hierarchyWorkflow: true,
        googleDriveBackup: true,
        lanAutoUpdater: true,
        whiteLabelBranding: true,
        executiveReports: true,
        auditExport: true,
        portalHotUpdates: true,
      },
    },
    studioSettingsPublic: null,
  });
}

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

  const win = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1280,
    minHeight: 720,
    show: !isSmokeMode,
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

  if (isSmokeMode) {
    win.webContents.once('did-fail-load', (_evt, errorCode, errorDescription) => {
      console.error(`SMOKE_BOOT_FAILED=${errorCode}:${errorDescription}`);
      app.exit(1);
    });

    win.webContents.once('did-finish-load', () => {
      try {
        verifyBetterSqlite3ElectronAbi();
        const elapsedMs = Date.now() - bootStartMs;
        console.log(`SMOKE_BOOT_OK ELAPSED_MS=${elapsedMs}`);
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
  if (devRendererUrl) {
    void win.loadURL(devRendererUrl);
  } else {
    void win.loadFile(rendererHtml);
  }

  return win;
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock && !isSmokeMode) {
  app.quit();
} else {
  let mainWindow: BrowserWindow | null = null;

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  void app.whenReady().then(() => {
    const bootCanary = new BootCanaryManager({
      canaryFilePath: path.join(app.getPath('userData'), 'boot_canary.json'),
    });
    void bootCanary.recordStartupAttempt();
    const clipboardGuard = new ClipboardGuard();
    ipcMain.handle(IPC_CHANNELS.APP_GET_BOOTSTRAP, () => buildInitialBootstrap());
    ipcMain.handle(IPC_CHANNELS.UPDATE_TRIGGER_INSTALL, async () => {
      return { ok: true, message: 'Reinicio programado para aplicar actualizacion LAN.' };
    });
    ipcMain.handle(IPC_CHANNELS.VAULT_COPY_SECRET, (_evt, raw: unknown) => {
      const parsed = VaultCopySecretIpcRequestSchema.parse(raw);
      clipboardGuard.copySecretWithAutoWipe(parsed.secretText);
    });
    ipcMain.handle(IPC_CHANNELS.VAULT_WIPE_CLIPBOARD, () => clipboardGuard.wipeNowIfStillSecret());
    app.on('before-quit', () => {
      clipboardGuard.wipeNowIfStillSecret();
      clipboardGuard.dispose();
    });
    mainWindow = createMainWindow();
    const portalPreloadPath = path.join(app.getAppPath(), 'out', 'preload', 'preload-portal.js');
    const downloadsRoot = path.join(app.getPath('documents'), 'Carpeta_Estudio');
    const portalManager = new PortalViewManager({
      hostWindow: mainWindow as unknown as ContentViewHostLike,
      preloadPortalPath: portalPreloadPath,
      getDownloadsRootPath: () => downloadsRoot,
      onPushEvent: (payload) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_CHANNELS.EVENT_PUSH, payload);
        }
      },
    });
    registerPortalIpcHandlers({
      ipcMain,
      portalManager,
      getDownloadsRootPath: () => downloadsRoot,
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
