import type { ClientLifecycleStatus, TempPassDuration } from '@contabcore/shared';
import type {
  AuthUserProfile,
  TempPassStatus,
  TempPassSummary,
} from '@contabcore/shared/contracts/api';
import type {
  BootstrapResponse,
  ContabCoreBridgeApi,
  PortalLaunchBlindRequest,
} from '@contabcore/shared/contracts/ipc';
import type {
  CommitImportReceipt,
  DryRunReport,
  ImportDryRunInput,
  ImportTemplateRecord,
  SaveImportTemplateInput,
  SelectAndInspectExcelResult,
} from '../features/importer/importer-ui-types';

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
  retryNetworkConnection: () => Promise<{
    transportMode: 'LOCAL_SERVER' | 'LAN' | 'TAILSCALE' | 'OFFLINE_READONLY' | 'OFFLINE';
    latencyMs: number | null;
  }>;
  triggerUpdateAndRestart: () => Promise<{ ok: boolean; message?: string }>;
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
  copySecretWithAutoWipe: (secretText: string) => Promise<void>;
  wipeClipboardIfSecret: () => Promise<boolean>;
  requestTempPass: (payload: {
    clientId: string;
    vaultEntryId: string;
    durationPreset: TempPassDuration;
    reason: string;
  }) => Promise<{ id: string; status: 'PENDIENTE' }>;
  listTempPasses: (filters?: {
    status?: TempPassStatus;
    clientId?: string;
  }) => Promise<TempPassSummary[]>;
  resolveTempPass: (payload: {
    passId: string;
    decision: 'APROBADO' | 'RECHAZADO';
    durationPreset?: TempPassDuration;
    decisionNote?: string;
  }) => Promise<TempPassSummary>;
  revokeTempPass: (payload: { passId: string; note?: string }) => Promise<TempPassSummary>;
  updateClientLifecycle: (payload: {
    clientId: string;
    newStatus: ClientLifecycleStatus;
    posibleRetorno: boolean;
    reason: string;
  }) => Promise<{ ok: boolean }>;
  openDownloadedFile: (fullPath: string) => Promise<void>;
  selectAndInspectExcel: (input?: {
    filePath?: string;
    fileName?: string;
    fileBase64?: string;
    convertWithLibreOffice?: boolean;
  }) => Promise<SelectAndInspectExcelResult>;
  runImportDryRun: (input: ImportDryRunInput) => Promise<DryRunReport>;
  commitImportBatch: (input: ImportDryRunInput) => Promise<CommitImportReceipt>;
  listImportTemplates: () => Promise<ImportTemplateRecord[]>;
  saveImportTemplate: (input: SaveImportTemplateInput) => Promise<ImportTemplateRecord>;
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

const ZERO_COUNTS = {
  commentsRescued: 0,
  spacesTrimmed: 0,
  formulasHandled: 0,
  rucErrorsFixed: 0,
  rowsWithoutRuc: 0,
};

const EMPTY_DRY_RUN_REPORT: DryRunReport = {
  canCommit: true,
  metrics: {
    ...ZERO_COUNTS,
    totalRowsRead: 0,
    dniSevenDigitAlerts: 0,
    newClientsCount: 0,
    updateClientsCount: 0,
    skippedCount: 0,
    duplicatesDetected: 0,
    duplicatesResolved: 0,
    unresolvedDuplicatesCount: 0,
    unresolvedRucsCount: 0,
  },
  duplicateGroups: [],
  pendingRucRows: [],
  warnings: [],
};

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
  let fallbackCopiedSecret = false;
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
    retryNetworkConnection: async () =>
      (await api()?.retryNetworkConnection?.()) ?? { transportMode: 'LAN', latencyMs: 2 },
    triggerUpdateAndRestart: async () =>
      (await api()?.triggerUpdateAndRestart?.()) ?? {
        ok: true,
        message: 'Instalacion LAN programada.',
      },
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
    reinjectPortalCredentials: async () => ({ ok: true, status: 'AUTHENTICATED' }),
    revealVaultSecret: async (payload) => ({
      vaultEntryId: payload.vaultEntryId,
      clientId: payload.clientId,
      usernamePlain: null,
      secretPlain: '',
    }),
    copySecretWithAutoWipe: async (secretText) => {
      const electronCopy = api()?.copySecretWithAutoWipe;
      if (electronCopy) {
        await electronCopy(secretText);
        return;
      }
      fallbackCopiedSecret = true;
      await navigator.clipboard?.writeText(secretText).catch(() => undefined);
    },
    wipeClipboardIfSecret: async () => {
      const electronWipe = api()?.wipeClipboardIfSecret;
      if (electronWipe) return electronWipe();
      const hadSecret = fallbackCopiedSecret;
      fallbackCopiedSecret = false;
      if (!hadSecret) return false;
      await navigator.clipboard?.writeText('').catch(() => undefined);
      return true;
    },
    requestTempPass: async () => ({ id: `pass-${Date.now()}`, status: 'PENDIENTE' }),
    listTempPasses: async () => [],
    resolveTempPass: async (payload) => {
      const nowIso = new Date().toISOString();
      return {
        id: payload.passId,
        workerUserId: '00000000-0000-4000-8000-000000000002',
        approverUserId: '00000000-0000-4000-8000-000000000001',
        clientId: '00000000-0000-4000-8000-000000000010',
        vaultEntryId: '00000000-0000-4000-8000-000000000020',
        reason: 'Autorizacion temporal',
        durationPreset: payload.durationPreset ?? '15_MIN',
        status: payload.decision,
        decisionNote: payload.decisionNote ?? null,
        requestedAt: nowIso,
        decidedAt: nowIso,
        expiresAt:
          payload.decision === 'APROBADO' ? new Date(Date.now() + 900_000).toISOString() : null,
        revokedAt: null,
        revokedBy: null,
        updatedAt: nowIso,
      };
    },
    revokeTempPass: async (payload) => {
      const nowIso = new Date().toISOString();
      return {
        id: payload.passId,
        workerUserId: '00000000-0000-4000-8000-000000000002',
        approverUserId: '00000000-0000-4000-8000-000000000001',
        clientId: '00000000-0000-4000-8000-000000000010',
        vaultEntryId: '00000000-0000-4000-8000-000000000020',
        reason: 'Autorizacion temporal',
        durationPreset: '15_MIN',
        status: 'REVOCADO',
        decisionNote: payload.note ?? null,
        requestedAt: nowIso,
        decidedAt: nowIso,
        expiresAt: nowIso,
        revokedAt: nowIso,
        revokedBy: '00000000-0000-4000-8000-000000000001',
        updatedAt: nowIso,
      };
    },
    updateClientLifecycle: async () => ({ ok: true }),
    openDownloadedFile: async () => undefined,
    selectAndInspectExcel: async (input) =>
      input?.fileName?.toLowerCase().endsWith('.xls')
        ? {
            status: 'LEGACY_XLS_DETECTED',
            legacy: {
              error: 'LEGACY_XLS_DETECTED',
              fileName: input.fileName,
              message:
                'Archivo binario .xls detectado. Convierte a .xlsx para preservar comentarios y colores.',
              conversionGuide: ['Abrir en Excel o Calc', 'Guardar como Libro de Excel (.xlsx)'],
              libreOfficeAvailable: true,
            },
          }
        : { status: 'CANCELLED' },
    runImportDryRun: async () => EMPTY_DRY_RUN_REPORT,
    commitImportBatch: async (input) => ({
      ...ZERO_COUNTS,
      batchId: `batch-${Date.now()}`,
      preImportBackupId: `bak-${Date.now()}`,
      preImportBackupPath: `backups/pre-import-${input.fileName}.sqlite`,
      createdCount: 0,
      updatedCount: 0,
      duplicatesResolved: Object.keys(input.duplicateDecisions ?? {}).length,
    }),
    listImportTemplates: async () => [],
    saveImportTemplate: async (input) => ({
      id: `tpl-${Date.now()}`,
      name: input.name,
      description: input.description ?? null,
      sheetRules: input.sheetRules,
      columnMappings: input.columnMappings,
      isDefault: Boolean(input.isDefault),
      createdBy: '00000000-0000-4000-8000-000000000001',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    ...overrides,
  };
}
