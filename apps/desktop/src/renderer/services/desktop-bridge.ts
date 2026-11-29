import type { ClientLifecycleStatus, TempPassDuration } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type {
  BootstrapResponse,
  ContabCoreBridgeApi,
  PortalLaunchBlindRequest,
} from '@contabcore/shared/contracts/ipc';

export interface ServerBootstrapInput {
  studioName: string;
  studioRuc: string | null;
  commercialBrand: string;
  brandAccentHex: string;
  downloadsRootPath: string;
  fullName: string;
  username: string;
  password: string;
  pin: string;
  techSupportPassword?: string;
}

export interface ServerBootstrapResult {
  bootstrap: BootstrapResponse;
  adminUser: AuthUserProfile;
  recoveryKey: string;
}

export interface DiscoveredServerEntry {
  serverName: string;
  host: string;
  port: number;
  transportHint: 'LAN' | 'TAILSCALE';
  latencyMs: number;
}

export interface ClientPairingSubmitInput {
  host: string;
  port: number;
  pairingCode: string;
  nodeRole: 'CLIENT_LAN' | 'CLIENT_REMOTE' | 'CLIENT_HYBRID_BOSS';
}

export interface ClientPairingSubmitResult {
  pinnedCertSha256: string;
  bootstrap: BootstrapResponse;
  user?: AuthUserProfile;
}

export interface LaunchBlindPortalResult {
  viewId: string;
  partitionId: string;
  status: 'AUTHENTICATED' | 'ALREADY_AUTHENTICATED' | 'CAPTCHA_REQUIRED' | 'CREDENTIALS_REJECTED';
  softLimitWarning: boolean;
  hibernatedViewIds: string[];
  inlinePdfUrl?: string | null;
}

export interface ReinjectPortalResult {
  ok: boolean;
  status: 'AUTHENTICATED' | 'CAPTCHA_REQUIRED' | 'CREDENTIALS_REJECTED';
}

export interface RevealVaultSecretResult {
  vaultEntryId: string;
  clientId: string;
  usernamePlain: string | null;
  secretPlain: string;
}

export interface DesktopBridge extends ContabCoreBridgeApi {
  bootstrapServerStudio: (input: ServerBootstrapInput) => Promise<ServerBootstrapResult>;
  discoverMdnsServers: () => Promise<DiscoveredServerEntry[]>;
  completeClientPairing: (input: ClientPairingSubmitInput) => Promise<ClientPairingSubmitResult>;
  toggleServerState: (
    action: 'START' | 'STOP',
  ) => Promise<{ serverState: 'RUNNING' | 'STOPPED'; port: number }>;
  verifyPinUnlock: (secretOrPin: string, asMasterPassword: boolean) => Promise<{ ok: boolean }>;
  restoreFromBackupFile: (
    filePath: string,
    recoveryKey: string,
  ) => Promise<{ ok: boolean; message: string }>;
  launchBlindPortal: (
    payload: PortalLaunchBlindRequest & { ruc?: string | null },
  ) => Promise<LaunchBlindPortalResult>;
  reinjectPortalCredentials: (viewId: string) => Promise<ReinjectPortalResult>;
  revealVaultSecret: (payload: {
    clientId: string;
    vaultEntryId: string;
    copyToClipboard?: boolean;
  }) => Promise<RevealVaultSecretResult>;
  requestTempPass: (payload: {
    clientId: string;
    vaultEntryId: string;
    durationPreset: TempPassDuration;
    reason: string;
  }) => Promise<{ id: string; status: 'PENDIENTE' }>;
  updateClientLifecycle: (payload: {
    clientId: string;
    newStatus: ClientLifecycleStatus;
    posibleRetorno: boolean;
    reason: string;
  }) => Promise<{ ok: boolean }>;
  openDownloadedFile: (fullPath: string) => Promise<void>;
}

const makeBootstrap = (patch?: Partial<BootstrapResponse>): BootstrapResponse => ({
  isConfigured: false,
  nodeRole: 'UNCONFIGURED',
  serverState: 'STOPPED',
  serverPort: 4820,
  appVersion: '0.1.0',
  transportMode: 'LOCAL_SERVER',
  studioSettingsPublic: null,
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
    features: Object.fromEntries(
      'lanSync,remoteTailscale,tempAccessPasses,offlineCache,hierarchyWorkflow,googleDriveBackup,lanAutoUpdater,whiteLabelBranding,executiveReports,auditExport,portalHotUpdates'
        .split(',')
        .map((k) => [k, true]),
    ) as BootstrapResponse['license']['features'],
  },
  ...patch,
});

function genKey(): string {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const blk = (g: number) =>
    [0, 1, 2, 3].map((c) => a[(g * 7 + c * 11 + Date.now()) % a.length] ?? 'A').join('');
  return Array.from({ length: 8 }, (_, g) => blk(g)).join('-');
}

/** Construye un adaptador tipado sobre window.contabCore seguro para Electron y jsdom. */
export function createDesktopBridge(overrides?: Partial<DesktopBridge>): DesktopBridge {
  const api = (): ContabCoreBridgeApi | undefined =>
    typeof window !== 'undefined' ? window.contabCore : undefined;
  return {
    getBootstrap: async () => (await api()?.getBootstrap()) ?? makeBootstrap(),
    resizePortalBounds: async (p) => void (await api()?.resizePortalBounds(p)),
    setPortalOverlayState: async (p) => void (await api()?.setPortalOverlayState(p)),
    switchPortalTab: async (p) => (await api()?.switchPortalTab(p)) ?? false,
    closePortalView: async (id) => (await api()?.closePortalView(id)) ?? false,
    openClientFolder: async (p) => (await api()?.openClientFolder(p)) ?? '',
    archiveInlinePdf: async (p) => (await api()?.archiveInlinePdf(p)) ?? '',
    onEventPush: (cb) => api()?.onEventPush(cb) ?? (() => undefined),
    bootstrapServerStudio: async (i) => ({
      bootstrap: makeBootstrap({
        isConfigured: true,
        nodeRole: 'SERVER_MAIN',
        serverState: 'RUNNING',
        studioSettingsPublic: {
          studioName: i.studioName,
          commercialBrand: i.commercialBrand || i.studioName,
          logoPath: null,
          brandAccentHex: i.brandAccentHex,
        },
      }),
      adminUser: {
        id: '00000000-0000-4000-8000-000000000001',
        username: i.username,
        fullName: i.fullName,
        role: 'SUPERADMIN',
        canViewSecretsDirect: true,
        secretScope: 'GLOBAL',
        offlineCachePolicy: 'FULL_READONLY',
      },
      recoveryKey: genKey(),
    }),
    discoverMdnsServers: async () => [],
    completeClientPairing: async (i) => ({
      pinnedCertSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      bootstrap: makeBootstrap({
        isConfigured: true,
        nodeRole: i.nodeRole,
        serverState: 'RUNNING',
        serverPort: i.port,
        transportMode: i.nodeRole === 'CLIENT_REMOTE' ? 'TAILSCALE' : 'LAN',
      }),
    }),
    toggleServerState: async (act) => ({
      serverState: act === 'START' ? 'RUNNING' : 'STOPPED',
      port: 4820,
    }),
    verifyPinUnlock: async (v, m) => ({
      ok: m ? v.trim().length >= 6 : /^\d{4,6}$/.test(v.trim()),
    }),
    restoreFromBackupFile: async (p) => {
      const ok = p.trim().endsWith('.ccbak');
      return { ok, message: ok ? 'Respaldo validado.' : 'Seleccione archivo .ccbak valido.' };
    },
    launchBlindPortal: async (payload) => ({
      viewId: `view-${payload.clientId}-${payload.portalCode}`,
      partitionId: payload.ruc
        ? `persist:ruc_${payload.ruc}`
        : `persist:client_${payload.clientId}`,
      status: 'AUTHENTICATED',
      softLimitWarning: false,
      hibernatedViewIds: [],
      inlinePdfUrl: null,
    }),
    reinjectPortalCredentials: async () => ({
      ok: true,
      status: 'AUTHENTICATED',
    }),
    revealVaultSecret: async (payload) => ({
      vaultEntryId: payload.vaultEntryId,
      clientId: payload.clientId,
      usernamePlain: null,
      secretPlain: '',
    }),
    requestTempPass: async () => ({
      id: `pass-${Date.now()}`,
      status: 'PENDIENTE',
    }),
    updateClientLifecycle: async () => ({ ok: true }),
    openDownloadedFile: async () => undefined,
    ...overrides,
  };
}
