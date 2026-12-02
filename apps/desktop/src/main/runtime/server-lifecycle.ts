import path from 'node:path';
import type { BootstrapResponse, LicenseStatusSnapshot } from '@contabcore/shared';
import {
  createEmbeddedServer,
  type EmbeddedServerHandle,
  type EmbeddedServerStartResult,
} from '../../server';
import {
  resolveLicenseMode,
  type LicenseProviderMode,
} from '../../server/licensing/provider-factory';
import { wipeBuffer } from '../../server/crypto/vault-cipher';
import {
  createElectronDpapiBackend,
  loadOrCreateVmk,
  type DpapiBackend,
} from '../security/dpapi-vmk-store';
import { AuthorizedUsbWatcher } from '../usb/authorized-usb-watcher';

export interface ServerRuntimeHostOptions {
  userDataDir: string;
  appVersion: string;
  defaultPort?: number;
  host?: string;
  dpapiBackend?: DpapiBackend;
  enableMdns?: boolean;
  enableUsbWatcher?: boolean;
  migrationsDir?: string;
  lanHostOverride?: string | null;
  tailscaleHostOverride?: string | null;
  createServerImpl?: typeof createEmbeddedServer;
}

export interface ServerStartOutcome {
  ok: boolean;
  serverState: 'RUNNING' | 'STOPPED' | 'ERROR';
  port: number;
  serverError: string | null;
  startInfo: EmbeddedServerStartResult | null;
}

/** Construye snapshot inicial de licencia coherente antes de inicializar SQLite en disco. */
export function buildDefaultLicenseSnapshot(mode: LicenseProviderMode): LicenseStatusSnapshot {
  const isPilot = mode === 'PILOT_OPEN';
  const featureValue = isPilot;
  return {
    mode,
    lifecycleState: isPilot ? 'PILOT_OPEN' : 'EXPIRED_READONLY',
    planTier: isPilot ? 'PILOT_OPEN' : 'INICIAL',
    billingCycle: isPilot ? 'PILOT' : 'ANNUAL',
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
      lanSync: featureValue,
      remoteTailscale: featureValue,
      tempAccessPasses: featureValue,
      offlineCache: featureValue,
      hierarchyWorkflow: featureValue,
      googleDriveBackup: featureValue,
      lanAutoUpdater: featureValue,
      whiteLabelBranding: featureValue,
      executiveReports: featureValue,
      auditExport: featureValue,
      portalHotUpdates: featureValue,
    },
  };
}

function formatServerBindError(err: unknown, port: number): string {
  const code = (err as NodeJS.ErrnoException | undefined)?.code;
  const msg = err instanceof Error ? err.message : String(err);
  if (code === 'EADDRINUSE' || /EADDRINUSE/i.test(msg)) {
    return `EADDRINUSE: El puerto ${port} ya se encuentra ocupado por otro proceso.`;
  }
  return msg;
}

/** Aloja createEmbeddedServer en Main Process preservando DPAPI sincrono, EADDRINUSE seguro y cierre WAL. */
export class ServerRuntimeHost {
  private readonly userDataDir: string;
  private readonly dpapiBackend: DpapiBackend;
  private readonly createServerFn: typeof createEmbeddedServer;
  private readonly enableUsbWatcher: boolean;
  private serverState: 'STOPPED' | 'STARTING' | 'RUNNING' | 'ERROR' = 'STOPPED';
  private serverError: string | null = null;
  private currentPort: number;
  private handle: EmbeddedServerHandle | null = null;
  private startInfo: EmbeddedServerStartResult | null = null;
  private startingPromise: Promise<ServerStartOutcome> | null = null;
  private usbWatcher: AuthorizedUsbWatcher | null = null;

  constructor(private readonly options: ServerRuntimeHostOptions) {
    this.userDataDir = path.resolve(options.userDataDir);
    this.currentPort = options.defaultPort ?? 4820;
    this.dpapiBackend = options.dpapiBackend ?? createElectronDpapiBackend();
    this.createServerFn = options.createServerImpl ?? createEmbeddedServer;
    this.enableUsbWatcher =
      options.enableUsbWatcher ??
      (process.env.CONTABCORE_SMOKE_EXIT !== '1' && process.env.VITEST !== 'true');
  }

  getPaths() {
    return {
      dbPath: path.join(this.userDataDir, 'data', 'contabcore.sqlite'),
      identityDir: path.join(this.userDataDir, 'identity'),
      keysDir: path.join(this.userDataDir, 'keys'),
      vmkPath: path.join(this.userDataDir, 'keys', 'vmk.dpapi'),
      backupDir: path.join(this.userDataDir, 'backups'),
      updatesDir: path.join(this.userDataDir, 'updates'),
    };
  }

  getState() {
    return {
      serverState: this.serverState,
      serverError: this.serverError,
      port: this.currentPort,
      handle: this.handle,
      startInfo: this.startInfo,
    };
  }

  async start(opts?: {
    port?: number;
    host?: string;
    backupRecoveryKey?: string;
  }): Promise<ServerStartOutcome> {
    if (this.startingPromise) {
      return this.startingPromise;
    }
    if (this.handle && this.serverState === 'RUNNING') {
      return {
        ok: true,
        serverState: 'RUNNING',
        port: this.currentPort,
        serverError: null,
        startInfo: this.startInfo,
      };
    }

    const targetPort = opts?.port ?? this.currentPort;
    const targetHost = opts?.host ?? this.options.host ?? '0.0.0.0';
    this.serverState = 'STARTING';
    this.serverError = null;
    this.currentPort = targetPort;

    this.startingPromise = (async (): Promise<ServerStartOutcome> => {
      const paths = this.getPaths();
      let localHandle: EmbeddedServerHandle | null = null;
      const { vmk } = loadOrCreateVmk(paths.vmkPath, this.dpapiBackend);
      try {
        localHandle = await this.createServerFn({
          dbPath: paths.dbPath,
          identityDir: paths.identityDir,
          keysDir: paths.keysDir,
          backupDir: paths.backupDir,
          updatesDir: paths.updatesDir,
          migrationsDir: this.options.migrationsDir,
          host: targetHost,
          port: targetPort,
          vmk,
          appVersion: this.options.appVersion,
          dpapiBackend: this.dpapiBackend,
          backupRecoveryKey: opts?.backupRecoveryKey,
          enableMdns: this.options.enableMdns ?? true,
          lanHostOverride: this.options.lanHostOverride,
          tailscaleHostOverride: this.options.tailscaleHostOverride,
        });
        const info = await localHandle.start();
        this.handle = localHandle;
        this.startInfo = info;
        this.currentPort = info.port;
        this.serverState = 'RUNNING';
        this.serverError = null;
        if (this.enableUsbWatcher && process.env.CONTABCORE_SMOKE_EXIT !== '1') {
          this.stopUsbWatcher();
          this.usbWatcher = new AuthorizedUsbWatcher({
            db: localHandle.db,
            backupDir: paths.backupDir,
            socketHub: localHandle.socketHub,
          });
          this.usbWatcher.start();
        }
        return {
          ok: true,
          serverState: 'RUNNING',
          port: info.port,
          serverError: null,
          startInfo: info,
        };
      } catch (err) {
        this.stopUsbWatcher();
        if (localHandle) {
          await localHandle.stop().catch(() => undefined);
        }
        this.handle = null;
        this.startInfo = null;
        this.serverState = 'ERROR';
        this.serverError = formatServerBindError(err, targetPort);
        return {
          ok: false,
          serverState: 'ERROR',
          port: targetPort,
          serverError: this.serverError,
          startInfo: null,
        };
      } finally {
        wipeBuffer(vmk);
        this.startingPromise = null;
      }
    })();

    return this.startingPromise;
  }

  /** Detiene y libera deterministicamente el watcher USB si esta activo. */
  stopUsbWatcher(): void {
    if (this.usbWatcher) {
      this.usbWatcher.dispose();
      this.usbWatcher = null;
    }
  }

  async stop(): Promise<ServerStartOutcome> {
    if (this.startingPromise) {
      await this.startingPromise.catch(() => undefined);
    }
    this.stopUsbWatcher();
    const existing = this.handle;
    this.handle = null;
    this.startInfo = null;
    if (existing) {
      await existing.stop();
    }
    this.serverState = 'STOPPED';
    this.serverError = null;
    return {
      ok: true,
      serverState: 'STOPPED',
      port: this.currentPort,
      serverError: null,
      startInfo: null,
    };
  }

  async toggle(action: 'START' | 'STOP', port?: number): Promise<ServerStartOutcome> {
    return action === 'START' ? this.start({ port: port ?? this.currentPort }) : this.stop();
  }

  readStudioPublicSnapshot(): BootstrapResponse['studioSettingsPublic'] {
    if (!this.handle) return null;
    const row = this.handle.db
      .prepare(
        "SELECT studio_name, studio_ruc, commercial_brand, logo_path, brand_accent_hex FROM studio_settings WHERE id = 'default'",
      )
      .get() as
      | {
          studio_name: string;
          studio_ruc: string | null;
          commercial_brand: string;
          logo_path: string | null;
          brand_accent_hex: string | null;
        }
      | undefined;
    if (!row) return null;
    return {
      studioName: row.studio_name,
      studioRuc: row.studio_ruc,
      commercialBrand: row.commercial_brand,
      logoPath: row.logo_path,
      brandAccentHex:
        typeof row.brand_accent_hex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(row.brand_accent_hex)
          ? row.brand_accent_hex
          : '#1E40AF',
    };
  }

  getLicenseSnapshot(): LicenseStatusSnapshot {
    if (this.handle) {
      return this.handle.licenseManager.getStatus();
    }
    return buildDefaultLicenseSnapshot(resolveLicenseMode());
  }

  getConnectedClientsCount(): number {
    return this.handle ? this.handle.socketHub.getConnectedDevicesCount() : 0;
  }
}
