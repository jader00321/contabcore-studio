import type {
  ClientLifecycleStatus,
  PlameMode,
  TaxRegime,
  TempPassDuration,
  VaultPortalCode,
} from '@contabcore/shared';
import type {
  AuthUserProfile,
  ClientTagDto,
  CreateClientRequest,
  TempPassStatus,
  TempPassSummary,
} from '@contabcore/shared/contracts/api';
import type {
  NetworkTestConnectionRequest,
  NetworkTestConnectionResult,
  RecoverSuperadminRequest,
  RecoverSuperadminResponse,
} from '@contabcore/shared/contracts/auth-recovery';
import type {
  ApiProxyResponse,
  BackupRestoreIpcRequest,
  BackupRestoreIpcResult,
  BootstrapResponse,
  ContabCoreBridgeApi,
  DetectedUsbDriveDto,
  PortalLaunchBlindRequest,
  ReadImagePreviewIpcRequest,
  ReadImagePreviewIpcResult,
  SelectDirectoryIpcRequest,
  SelectDirectoryIpcResult,
  SelectFileIpcRequest,
  SelectFileIpcResult,
  StageLanUpdateArtifactRequest,
  StageLanUpdateArtifactResult,
} from '@contabcore/shared/contracts/ipc';
import type { LicenseStatusSnapshot } from '@contabcore/shared/contracts/license';
import type {
  CommitImportReceipt,
  DryRunReport,
  HeaderOverrideSpec,
  ImportDryRunInput,
  ImportTemplateRecord,
  SaveImportTemplateInput,
  SelectAndInspectExcelResult,
  WorkbookInspectionResult,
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

export interface RevealVaultSecretResult {
  vaultEntryId: string;
  clientId: string;
  portalCode?: string;
  usernamePlain: string | null;
  secretPlain: string;
}

const FALLBACK_FEATURES = Object.fromEntries(
  'lanSync,remoteTailscale,tempAccessPasses,offlineCache,hierarchyWorkflow,googleDriveBackup,lanAutoUpdater,whiteLabelBranding,executiveReports,auditExport,portalHotUpdates'
    .split(',')
    .map((k) => [k, true]),
) as BootstrapResponse['license']['features'];

const FALLBACK_LICENSE: LicenseStatusSnapshot = {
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
  features: FALLBACK_FEATURES,
};

const ZERO_COUNTS = {
  commentsRescued: 0,
  spacesTrimmed: 0,
  formulasHandled: 0,
  rucErrorsFixed: 0,
  rowsWithoutRuc: 0,
};

/** Stub exclusivo `jsdom` (sin `window.contabCore`) para inicializar pruebas UI previas. */
export const buildFallbackBootstrap = (patch?: Partial<BootstrapResponse>): BootstrapResponse => ({
  isConfigured: false,
  nodeRole: 'UNCONFIGURED',
  serverState: 'STOPPED',
  serverPort: 4820,
  appVersion: '0.1.0',
  transportMode: 'LOCAL_SERVER',
  requiresLogin: false,
  connectedClientsCount: 0,
  license: FALLBACK_LICENSE,
  studioSettingsPublic: null,
  ...patch,
});

export const buildFallbackServerOnboarding = (i: ServerBootstrapInput): ServerBootstrapResult => ({
  bootstrap: buildFallbackBootstrap({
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
  recoveryKey: 'JSDM-TEST-256B-KEY0-ONLY-FOR0-UNIT-0001',
});

export const buildFallbackClientPairing = (
  i: ClientPairingSubmitInput,
): ClientPairingSubmitResult => ({
  pinnedCertSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  bootstrap: buildFallbackBootstrap({
    isConfigured: true,
    nodeRole: i.nodeRole,
    serverState: 'RUNNING',
    serverPort: i.port,
    transportMode: i.nodeRole === 'CLIENT_REMOTE' ? 'TAILSCALE' : 'LAN',
  }),
});

export const buildFallbackLogin = (input: { username: string }) => ({
  user: {
    id: '00000000-0000-4000-8000-000000000001',
    username: input.username.trim(),
    fullName: input.username.trim(),
    role: 'SUPERADMIN' as const,
    canViewSecretsDirect: true,
    secretScope: 'GLOBAL' as const,
    offlineCachePolicy: 'FULL_READONLY' as const,
  },
  bootstrap: buildFallbackBootstrap({
    isConfigured: true,
    nodeRole: 'SERVER_MAIN',
    serverState: 'RUNNING',
  }),
});

export const buildFallbackExcelInspect = (input?: {
  fileName?: string;
}): SelectAndInspectExcelResult =>
  input?.fileName?.toLowerCase().endsWith('.xls')
    ? {
        status: 'LEGACY_XLS_DETECTED',
        legacy: {
          error: 'LEGACY_XLS_DETECTED',
          fileName: input.fileName,
          message: 'Archivo binario .xls detectado. Convierte a .xlsx.',
          conversionGuide: ['Abrir en Excel o Calc', 'Guardar como .xlsx'],
          libreOfficeAvailable: true,
        },
      }
    : { status: 'CANCELLED' };

export const buildFallbackReInspectExcel = (fileName: string): WorkbookInspectionResult => ({
  fileName,
  fileSha256: 'offline-fallback',
  format: 'XLSX',
  sheetCount: 0,
  sheets: [],
});

export const buildFallbackImportDryRun = (): DryRunReport => ({
  canCommit: true,
  duplicateGroups: [],
  pendingRucRows: [],
  warnings: [],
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
});

export const buildFallbackImportCommit = (i: ImportDryRunInput): CommitImportReceipt => ({
  ...ZERO_COUNTS,
  batchId: `batch-${Date.now()}`,
  preImportBackupId: `bak-${Date.now()}`,
  preImportBackupPath: `backups/pre-import-${i.fileName}.sqlite`,
  createdCount: 0,
  updatedCount: 0,
  duplicatesResolved: Object.keys(i.duplicateDecisions ?? {}).length,
});

export const buildFallbackSaveTemplate = (i: SaveImportTemplateInput): ImportTemplateRecord => {
  const now = new Date().toISOString();
  return {
    id: `tpl-${Date.now()}`,
    name: i.name,
    description: i.description ?? null,
    sheetRules: i.sheetRules,
    columnMappings: i.columnMappings,
    isDefault: Boolean(i.isDefault),
    createdBy: '00000000-0000-4000-8000-000000000001',
    createdAt: now,
    updatedAt: now,
  };
};

export const buildFallbackReveal = (p: {
  clientId: string;
  vaultEntryId: string;
}): RevealVaultSecretResult => ({
  vaultEntryId: p.vaultEntryId,
  clientId: p.clientId,
  usernamePlain: null,
  secretPlain: '',
});

export function buildFallbackRecoverSuperadmin(
  p: RecoverSuperadminRequest,
): RecoverSuperadminResponse {
  if (p.mode === 'VERIFY') {
    return {
      ok: true,
      mode: 'VERIFY',
      verified: true,
      superadminUsername: 'admin',
      superadminFullName: 'Administrador Principal',
    };
  }
  return { ok: true, mode: 'RESET', recovered: true, username: 'admin' };
}

export function buildFallbackTestConnection(
  p: NetworkTestConnectionRequest,
): NetworkTestConnectionResult {
  const host = p.host.trim();
  const port = Number(p.port) || 4820;
  if (!host || /[\s/\\?#@]/.test(host) || /^https?:/i.test(host)) {
    return {
      reachable: false,
      status: 'INVALID_INPUT',
      latencyMs: null,
      message: 'Ingrese una dirección IP o nombre de equipo válido.',
    };
  }
  return {
    reachable: true,
    status: 'RUNNING',
    latencyMs: 3,
    message: `PC Principal respondió correctamente en el puerto ${port} (3 ms).`,
  };
}

export function buildFallbackTempPass(
  passId: string,
  status: 'APROBADO' | 'RECHAZADO' | 'REVOCADO',
  opts?: { durationPreset?: TempPassSummary['durationPreset']; note?: string },
): TempPassSummary {
  const now = new Date().toISOString();
  return {
    id: passId,
    workerUserId: '00000000-0000-4000-8000-000000000002',
    approverUserId: '00000000-0000-4000-8000-000000000001',
    clientId: '00000000-0000-4000-8000-000000000010',
    vaultEntryId: '00000000-0000-4000-8000-000000000020',
    reason: 'Autorización temporal',
    durationPreset: opts?.durationPreset ?? '15_MIN',
    status,
    decisionNote: opts?.note ?? null,
    requestedAt: now,
    decidedAt: now,
    updatedAt: now,
    expiresAt:
      status === 'APROBADO'
        ? new Date(Date.now() + 900_000).toISOString()
        : status === 'REVOCADO'
          ? now
          : null,
    revokedAt: status === 'REVOCADO' ? now : null,
    revokedBy: status === 'REVOCADO' ? '00000000-0000-4000-8000-000000000001' : null,
  };
}

export const buildFallbackCreatedClient = (input: CreateClientRequest): Record<string, unknown> => {
  const cleanRuc = input.ruc ? input.ruc.trim() : null;
  const nowIso = new Date().toISOString();
  return {
    id:
      typeof globalThis.crypto?.randomUUID === 'function'
        ? globalThis.crypto.randomUUID()
        : `cli-${Date.now()}`,
    ruc: cleanRuc,
    ultimo_digito: cleanRuc && /^\d{11}$/.test(cleanRuc) ? Number(cleanRuc[10]) : null,
    razon_social: input.razonSocial.trim(),
    nombre_comercial: input.nombreComercial ?? null,
    dni_titular: input.dniTitular ?? null,
    lifecycle_status: input.lifecycleStatus,
    posible_retorno: input.posibleRetorno ? 1 : 0,
    regimen: input.regimen,
    plame_mode: input.plameMode ?? 'NO',
    sire_afecto: input.sireAfecto ? 1 : 0,
    es_prico: input.esPrico ? 1 : 0,
    direccion: input.direccion ?? null,
    telefono: input.telefono ?? null,
    created_at: nowIso,
    updated_at: nowIso,
  };
};

export const buildFallbackRestoreCcbak = (
  payload: BackupRestoreIpcRequest,
): BackupRestoreIpcResult => {
  const validPath = payload.filePath.trim().endsWith('.ccbak');
  return {
    ok: validPath,
    message: validPath ? 'Respaldo validado.' : 'Archivo .ccbak inválido.',
    ...(validPath && payload.mode === 'ADMIN_PASSWORD'
      ? {
          generatedRecoveryKey:
            'A1B2-C3D4-E5F6-7890-1234-5678-9ABC-DEF0-0F1E-2D3C-4B5A-6978-8796-A5B4-C3D2-E1F0',
        }
      : {}),
  };
};

/** Contrato compartido de DesktopBridge re-exportado por `desktop-bridge.ts`. */
export interface DesktopBridgeContract extends ContabCoreBridgeApi {
  bootstrapServerStudio: (i: ServerBootstrapInput) => Promise<ServerBootstrapResult>;
  discoverMdnsServers: () => Promise<
    Array<{
      serverName: string;
      host: string;
      port: number;
      transportHint: 'LAN' | 'TAILSCALE';
      latencyMs: number;
    }>
  >;
  completeClientPairing: (i: ClientPairingSubmitInput) => Promise<ClientPairingSubmitResult>;
  loginWithCredentials: (i: {
    username: string;
    password?: string;
    pin?: string;
  }) => Promise<{ user: AuthUserProfile; bootstrap: BootstrapResponse }>;
  logoutSession: () => Promise<{ loggedOut: boolean }>;
  toggleServerState: (
    a: 'START' | 'STOP',
  ) => Promise<{ serverState: 'RUNNING' | 'STOPPED' | 'ERROR'; port: number }>;
  retryServerStart: () => Promise<BootstrapResponse>;
  retryNetworkConnection: () => Promise<{
    transportMode: 'LOCAL_SERVER' | 'LAN' | 'TAILSCALE' | 'OFFLINE_READONLY' | 'OFFLINE';
    latencyMs: number | null;
  }>;
  triggerUpdateAndRestart: () => Promise<{ ok: boolean; message?: string }>;
  verifyPinUnlock: (v: string, asMaster: boolean) => Promise<{ ok: boolean }>;
  recoverSuperadmin: (p: RecoverSuperadminRequest) => Promise<RecoverSuperadminResponse>;
  testServerConnection: (p: NetworkTestConnectionRequest) => Promise<NetworkTestConnectionResult>;
  restoreFromBackupFile: (p: string, k: string) => Promise<BackupRestoreIpcResult>;
  restoreCcbak: (payload: BackupRestoreIpcRequest) => Promise<BackupRestoreIpcResult>;
  launchBlindPortal: (p: PortalLaunchBlindRequest & { ruc?: string | null }) => Promise<{
    viewId: string;
    partitionId: string;
    status: 'AUTHENTICATED' | 'ALREADY_AUTHENTICATED' | 'CAPTCHA_REQUIRED' | 'CREDENTIALS_REJECTED';
    softLimitWarning: boolean;
    hibernatedViewIds: string[];
    inlinePdfUrl?: string | null;
  }>;
  reinjectPortalCredentials: (viewId: string) => Promise<{
    ok: boolean;
    status: 'AUTHENTICATED' | 'CAPTCHA_REQUIRED' | 'CREDENTIALS_REJECTED';
  }>;
  copySecretWithAutoWipe: (secretText: string) => Promise<void>;
  wipeClipboardIfSecret: () => Promise<boolean>;
  revealVaultSecret: (p: {
    clientId: string;
    vaultEntryId: string;
    copyToClipboard?: boolean;
  }) => Promise<RevealVaultSecretResult>;
  saveVaultEntry: (p: {
    clientId: string;
    portalCode: VaultPortalCode;
    label: string;
    usernamePlain: string | null;
    plaintextSecret: string;
  }) => Promise<VaultEntryDto>;
  updateVaultEntry: (p: {
    clientId: string;
    entryId: string;
    portalCode: VaultPortalCode;
    label: string;
    usernamePlain: string | null;
    plaintextSecret?: string;
  }) => Promise<VaultEntryDto>;
  rehabilitateVaultEntry: (p: { vaultEntryId: string; reason?: string }) => Promise<{
    vaultEntryId: string;
    clientId: string;
    healthStatus: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR';
  }>;
  deleteVaultEntry: (p: {
    clientId: string;
    entryId: string;
  }) => Promise<{ ok: boolean; deletedId: string; clientId: string }>;
  requestTempPass: (p: {
    clientId: string;
    vaultEntryId: string;
    durationPreset: TempPassDuration;
    reason: string;
  }) => Promise<{ id: string; status: 'PENDIENTE' }>;
  listTempPasses: (f?: {
    status?: TempPassStatus;
    clientId?: string;
  }) => Promise<TempPassSummary[]>;
  resolveTempPass: (p: {
    passId: string;
    decision: 'APROBADO' | 'RECHAZADO';
    durationPreset?: TempPassDuration;
    decisionNote?: string;
  }) => Promise<TempPassSummary>;
  revokeTempPass: (p: { passId: string; note?: string }) => Promise<TempPassSummary>;
  updateClientLifecycle: (p: {
    clientId: string;
    newStatus: ClientLifecycleStatus;
    posibleRetorno: boolean;
    reason: string;
  }) => Promise<{ ok: boolean }>;
  openDownloadedFile: (fullPath: string) => Promise<void>;
  selectAndInspectExcel: (i?: {
    filePath?: string;
    fileName?: string;
    fileBase64?: string;
    convertWithLibreOffice?: boolean;
  }) => Promise<SelectAndInspectExcelResult>;
  reInspectExcel: (i: {
    fileName: string;
    fileBase64: string;
    headerOverrides: Record<string, HeaderOverrideSpec>;
  }) => Promise<WorkbookInspectionResult>;
  selectDirectory: (payload?: SelectDirectoryIpcRequest) => Promise<SelectDirectoryIpcResult>;
  selectFile: (payload?: SelectFileIpcRequest) => Promise<SelectFileIpcResult>;
  readImagePreview: (payload: ReadImagePreviewIpcRequest) => Promise<ReadImagePreviewIpcResult>;
  listUsbDrives: () => Promise<DetectedUsbDriveDto[]>;
  stageLanUpdateArtifact: (
    payload: StageLanUpdateArtifactRequest,
  ) => Promise<StageLanUpdateArtifactResult>;
  createClient: (input: CreateClientRequest) => Promise<Record<string, unknown>>;
  runImportDryRun: (i: ImportDryRunInput) => Promise<DryRunReport>;
  commitImportBatch: (i: ImportDryRunInput) => Promise<CommitImportReceipt>;
  listImportTemplates: () => Promise<ImportTemplateRecord[]>;
  saveImportTemplate: (i: SaveImportTemplateInput) => Promise<ImportTemplateRecord>;
  loadClientsRaw: () => Promise<{ items: Record<string, unknown>[]; total: number }>;
  listTags?: () => Promise<ClientTagDto[]>;
  listAssignableUsers?: () => Promise<
    Array<{ id: string; fullName: string; role: string; isActive: boolean }>
  >;
  assignClientRuc?: (p: {
    clientId: string;
    ruc: string;
    activateFromTramite?: boolean;
  }) => Promise<Record<string, unknown>>;
  assignClientsBatch?: (p: {
    clientIds: string[];
    userId: string;
    replacePrimary?: boolean;
  }) => Promise<{ assignedCount: number; userId: string }>;
  updateClientsLifecycleBatch?: (p: {
    clientIds: string[];
    newStatus: ClientLifecycleStatus;
    posibleRetorno: boolean;
    reason: string;
  }) => Promise<{
    updatedCount: number;
    newStatus: ClientLifecycleStatus;
    posibleRetorno: boolean;
    updatedClientIds: string[];
  }>;
  addTagToClientsBatch?: (p: {
    clientIds: string[];
    tagName: string;
  }) => Promise<{ tag: ClientTagDto; taggedCount: number; clientIds: string[] }>;
  loadClientDetailRaw: (clientId: string) => Promise<ClientDetailPayloadDto | null>;
  updateClientSummary: (
    id: string,
    patch: UpdateClientSummaryPatch,
  ) => Promise<Record<string, unknown> | null>;
  addClientNote: (
    id: string,
    i: { content: string; noteType: 'OPERATIONAL' | 'TAX_ALERT' },
  ) => Promise<Record<string, unknown> | null>;
  updateClientCustomValue: (id: string, fid: string, val: string | null) => Promise<void>;
  apiRequest: <T = unknown>(
    p: Parameters<NonNullable<ContabCoreBridgeApi['apiRequest']>>[0],
  ) => Promise<ApiProxyResponse<T>>;
}

export interface VaultEntryDto {
  id: string;
  clientId: string;
  portalCode: VaultPortalCode;
  label: string;
  usernameMasked: string | null;
  usernamePlain?: string | null;
  healthStatus: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR';
  lastLoginAt: string | null;
}

export interface UpdateClientSummaryPatch {
  regimen?: TaxRegime;
  plameMode?: PlameMode;
  esPrico?: boolean;
  sireAfecto?: boolean;
  sireAfectoDesde?: string | null;
  acreditacionMypeFecha?: string | null;
  pdt710Estado?: 'NO_APLICA' | 'PENDIENTE' | 'PRESENTADO' | 'EXONERADO';
  rentaAnualMonto?: number | null;
  beneficiarioFinal?: boolean;
  fraccionamientoInfo?: string | null;
  dniTitular?: string | null;
  fechaInicio?: string | null;
  telefono?: string | null;
  direccion?: string | null;
  cuentasBancarias?: string | null;
}

export interface ClientDetailPayloadDto {
  client: Record<string, unknown>;
  notes: Record<string, unknown>[];
  tags: Record<string, unknown>[];
  customValues: Record<string, unknown>[];
  lifecycleHistory: Record<string, unknown>[];
  vaultEntries: Record<string, unknown>[];
  downloads: Record<string, unknown>[];
  passes: TempPassSummary[];
}
