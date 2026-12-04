import { z } from 'zod';
import type {
  NetworkTestConnectionRequest,
  NetworkTestConnectionResult,
  RecoverSuperadminRequest,
  RecoverSuperadminResponse,
} from './auth-recovery';
import { OFFICIAL_PORTALS_CATALOG } from '../tax/constants';
import { LicenseStatusSnapshotSchema } from './license';

export const IPC_CHANNELS = {
  APP_GET_BOOTSTRAP: 'app:get-bootstrap',
  API_REQUEST: 'api:request',
  ONBOARDING_COMPLETE_SERVER: 'onboarding:complete-server',
  ONBOARDING_COMPLETE_CLIENT: 'onboarding:complete-client',
  SERVER_TOGGLE_STATE: 'server:toggle-state',
  SERVER_RETRY_START: 'server:retry-start',
  NETWORK_DISCOVER_AND_PAIR: 'network:discover-and-pair',
  NETWORK_RETRY_CONNECTION: 'network:retry-connection',
  NETWORK_TEST_CONNECTION: 'network:test-connection',
  AUTH_LOGIN: 'auth:login',
  AUTH_LOGOUT: 'auth:logout',
  AUTH_UNLOCK_PIN: 'auth:unlock-pin',
  AUTH_RECOVER_SUPERADMIN: 'auth:recover-superadmin',
  PORTAL_LAUNCH_BLIND: 'portal:launch-blind',
  PORTAL_CLOSE_VIEW: 'portal:close-view',
  PORTAL_RESIZE_BOUNDS: 'portal:resize-bounds',
  PORTAL_SET_OVERLAY_STATE: 'portal:set-overlay-state',
  PORTAL_SET_WORKSPACE_VISIBLE: 'portal:set-workspace-visible',
  PORTAL_NAVIGATE_ACTION: 'portal:navigate-action',
  PORTAL_REINJECT_CREDENTIALS: 'portal:reinject-credentials',
  PORTAL_ARCHIVE_INLINE_PDF: 'portal:archive-inline-pdf',
  PORTAL_OPEN_CLIENT_FOLDER: 'portal:open-client-folder',
  PORTAL_SWITCH_TAB: 'portal:switch-tab',
  VAULT_REVEAL_SECRET: 'vault:reveal-secret',
  VAULT_COPY_SECRET: 'vault:copy-secret',
  VAULT_WIPE_CLIPBOARD: 'vault:wipe-clipboard',
  DOWNLOADS_CONFIGURE_ROOT: 'downloads:configure-root',
  SYSTEM_SELECT_DIRECTORY: 'system:select-directory',
  SYSTEM_SELECT_FILE: 'system:select-file',
  SYSTEM_READ_IMAGE_PREVIEW: 'system:read-image-preview',
  SYSTEM_LIST_USB_DRIVES: 'system:list-usb-drives',
  UPDATES_STAGE_LAN_ARTIFACT: 'updates:stage-lan-artifact',
  IMPORTER_PARSE_XLSX: 'importer:parse-xlsx',
  IMPORTER_SELECT_AND_INSPECT: 'importer:select-and-inspect',
  BACKUP_MANAGE: 'backup:manage',
  BACKUP_RESTORE_CCBAK: 'backup:restore-ccbak',
  SQLITE_DIAGNOSTIC: 'sqlite:diagnostic',
  UPDATE_TRIGGER_INSTALL: 'update:trigger-install',
  EVENT_PUSH: 'event:push',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

const officialPortalCodes = OFFICIAL_PORTALS_CATALOG.map((item) => item.portalCode) as [
  (typeof OFFICIAL_PORTALS_CATALOG)[number]['portalCode'],
  ...(typeof OFFICIAL_PORTALS_CATALOG)[number]['portalCode'][],
];

export const BootstrapResponseSchema = z.object({
  isConfigured: z.boolean(),
  requiresLogin: z.boolean().optional(),
  nodeRole: z.enum([
    'UNCONFIGURED',
    'SERVER_MAIN',
    'CLIENT_LAN',
    'CLIENT_REMOTE',
    'CLIENT_HYBRID_BOSS',
  ]),
  serverState: z.enum(['STOPPED', 'STARTING', 'RUNNING', 'ERROR']),
  serverError: z.string().nullable().optional(),
  serverPort: z.number().int().min(1024).max(65535),
  lanIp: z.string().nullable().optional(),
  downloadsRootPath: z.string().nullable().optional(),
  connectedClientsCount: z.number().int().min(0).optional(),
  appVersion: z.string().min(1),
  transportMode: z.enum(['LOCAL_SERVER', 'LAN', 'TAILSCALE', 'OFFLINE_READONLY']),
  license: LicenseStatusSnapshotSchema,
  studioSettingsPublic: z
    .object({
      studioName: z.string(),
      studioRuc: z.string().nullable().optional(),
      commercialBrand: z.string(),
      logoPath: z.string().nullable(),
      brandAccentHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    })
    .nullable(),
});
export type BootstrapResponse = z.infer<typeof BootstrapResponseSchema>;

export const PortalLaunchBlindRequestSchema = z.object({
  viewId: z.string().min(1).optional(),
  clientId: z.string().uuid(),
  portalCode: z.enum(officialPortalCodes),
  dualChoice: z.enum(['RNP_OSCE', 'SENCICO']).optional(),
  ruc: z.string().nullable().optional(),
  preferAlternative: z.boolean().optional(),
});
export type PortalLaunchBlindRequest = z.infer<typeof PortalLaunchBlindRequestSchema>;

export const PortalReinjectIpcRequestSchema = z.object({
  viewId: z.string().min(1),
  forceReinject: z.boolean().optional(),
  reason: z.string().trim().min(3).max(240).optional(),
});
export type PortalReinjectIpcRequest = z.infer<typeof PortalReinjectIpcRequestSchema>;

export const ApiRequestIpcPayloadSchema = z.object({
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  path: z.string().regex(/^\/api\/v1\//),
  body: z.unknown().optional(),
  overrideToken: z.string().min(1).nullable().optional(),
});
export type ApiRequestIpcPayload = z.infer<typeof ApiRequestIpcPayloadSchema>;

export interface ApiProxyResponse<T = unknown> {
  ok: boolean;
  status: number;
  data: T;
}

export const ServerBootstrapIpcRequestSchema = z.object({
  studioName: z.string().trim().min(1),
  studioRuc: z.string().trim().nullable(),
  commercialBrand: z.string().trim().min(1),
  brandAccentHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  downloadsRootPath: z.string().trim().min(3),
  fullName: z.string().trim().min(2),
  username: z.string().trim().min(3),
  password: z.string().min(8),
  pin: z.string().regex(/^\d{4,6}$/),
  techSupportPassword: z.string().min(6).optional(),
});
export type ServerBootstrapIpcRequest = z.infer<typeof ServerBootstrapIpcRequestSchema>;

export const ClientPairingIpcRequestSchema = z.object({
  host: z.string().trim().min(3),
  port: z.number().int().min(1024).max(65535),
  pairingCode: z.string().regex(/^\d{6}$/),
  nodeRole: z.enum(['CLIENT_LAN', 'CLIENT_REMOTE', 'CLIENT_HYBRID_BOSS']),
});
export type ClientPairingIpcRequest = z.infer<typeof ClientPairingIpcRequestSchema>;

export const AuthLoginIpcRequestSchema = z.object({
  username: z.string().trim().min(3),
  password: z.string().min(1).optional(),
  pin: z
    .string()
    .regex(/^\d{4,6}$/)
    .optional(),
});
export type AuthLoginIpcRequest = z.infer<typeof AuthLoginIpcRequestSchema>;

export const AuthUnlockPinIpcRequestSchema = z.object({
  secretOrPin: z.string().min(1),
  asMasterPassword: z.boolean().default(false),
});
export type AuthUnlockPinIpcRequest = z.infer<typeof AuthUnlockPinIpcRequestSchema>;

export const ImporterSelectInspectIpcRequestSchema = z
  .object({
    filePath: z.string().min(1).optional(),
    fileName: z.string().min(1).optional(),
    fileBase64: z.string().min(4).optional(),
    convertWithLibreOffice: z.boolean().optional(),
  })
  .optional();
export type ImporterSelectInspectIpcRequest = z.infer<typeof ImporterSelectInspectIpcRequestSchema>;

export const SelectDirectoryIpcRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    defaultPath: z.string().trim().min(1).optional(),
  })
  .optional();
export type SelectDirectoryIpcRequest = z.infer<typeof SelectDirectoryIpcRequestSchema>;

export interface SelectDirectoryIpcResult {
  canceled: boolean;
  directoryPath: string | null;
}

export const SelectFileFilterSchema = z.object({
  name: z.string().trim().min(1).max(60),
  extensions: z.array(z.string().trim().min(1).max(16)).min(1).max(16),
});

export const SelectFileModeSchema = z.enum([
  'PATH_ONLY',
  'IMAGE_DATA_URL',
  'UTF8_TEXT',
  'UPDATE_ARTIFACT',
]);
export type SelectFileMode = z.infer<typeof SelectFileModeSchema>;

export const SelectFileIpcRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    defaultPath: z.string().trim().min(1).optional(),
    filters: z.array(SelectFileFilterSchema).min(1).max(8).optional(),
    mode: SelectFileModeSchema.optional(),
    maxBytes: z
      .number()
      .int()
      .positive()
      .max(20 * 1024 * 1024)
      .optional(),
  })
  .optional();
export type SelectFileIpcRequest = z.infer<typeof SelectFileIpcRequestSchema>;

export interface SelectFileIpcResult {
  canceled: boolean;
  filePath: string | null;
  fileName: string | null;
  sizeBytes?: number;
  dataUrl?: string;
  textContent?: string;
  sha512Base64?: string;
  detectedVersion?: string;
  installerFileName?: string;
  resolvedInstallerPath?: string;
  error?: string;
}

export const ReadImagePreviewIpcRequestSchema = z.object({
  filePath: z.string().trim().min(1).max(520),
});
export type ReadImagePreviewIpcRequest = z.infer<typeof ReadImagePreviewIpcRequestSchema>;

export interface ReadImagePreviewIpcResult {
  ok: boolean;
  dataUrl: string | null;
  error?: string;
}

export interface DetectedUsbDriveDto {
  mountPath: string;
  hardwareSerial: string;
  volumeSerial: string;
  hasHardwareSerial: boolean;
  volumeLabel: string;
  freeSpaceBytes: number | null;
  suggestedLabel: string;
}

export const StageLanUpdateArtifactRequestSchema = z.object({
  version: z.string().trim().min(1).max(40),
  sourcePath: z.string().trim().min(1).max(520),
  sha512: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9+/]{86}==$/),
  releaseNotes: z.string().trim().max(2000).optional(),
});
export type StageLanUpdateArtifactRequest = z.infer<typeof StageLanUpdateArtifactRequestSchema>;

export interface StageLanUpdateArtifactResult {
  ok: boolean;
  version?: string;
  fileName?: string;
  sha512?: string;
  stagedInstallerPath?: string;
  stagedManifestPath?: string;
  error?: string;
}

export const PortalResizeBoundsRequestSchema = z.object({
  viewId: z.string().min(1),
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  width: z.number().int().min(0),
  height: z.number().int().min(0),
});
export type PortalResizeBoundsRequest = z.infer<typeof PortalResizeBoundsRequestSchema>;

export const PortalSetOverlayStateRequestSchema = z.object({
  occluded: z.boolean(),
  reason: z.string().min(1).optional(),
});
export type PortalSetOverlayStateRequest = z.infer<typeof PortalSetOverlayStateRequestSchema>;

export const PortalSetWorkspaceVisibleRequestSchema = z.object({
  visible: z.boolean(),
});
export type PortalSetWorkspaceVisibleRequest = z.infer<
  typeof PortalSetWorkspaceVisibleRequestSchema
>;

export const PortalNavigateActionRequestSchema = z.object({
  viewId: z.string().min(1),
  action: z.enum(['BACK', 'FORWARD', 'RELOAD', 'OPEN_EXTERNAL', 'NAVIGATE_HTTPS']),
  targetUrl: z.string().url().optional(),
});
export type PortalNavigateActionRequest = z.infer<typeof PortalNavigateActionRequestSchema>;

export interface PortalNavigationStateDto {
  viewId: string;
  canGoBack: boolean;
  canGoForward: boolean;
  isLoading: boolean;
  currentHost: string | null;
  pageTitle: string | null;
}

export const PortalViewActionRequestSchema = z.object({
  viewId: z.string().min(1),
});

export const PortalArchiveInlinePdfRequestSchema = z.object({
  viewId: z.string().min(1),
  pdfUrl: z.string().url().optional(),
});
export type PortalArchiveInlinePdfRequest = z.infer<typeof PortalArchiveInlinePdfRequestSchema>;

export const PortalOpenClientFolderRequestSchema = z.object({
  clientId: z.string().uuid(),
});
export type PortalOpenClientFolderRequest = z.infer<typeof PortalOpenClientFolderRequestSchema>;

export const PortalSwitchTabRequestSchema = z.object({
  target: z.union([z.number().int().min(1).max(9), z.string().min(1)]),
});
export type PortalSwitchTabRequest = z.infer<typeof PortalSwitchTabRequestSchema>;

export const VaultRevealIpcRequestSchema = z.object({
  clientId: z.string().uuid(),
  vaultEntryId: z.string().uuid(),
  copyToClipboard: z.boolean().default(false),
});

export const VaultCopySecretIpcRequestSchema = z.object({
  secretText: z.string().min(1),
});

export const NetworkDiscoverAndPairRequestSchema = z.object({
  mode: z.enum(['DISCOVER_MDNS', 'PAIR_WITH_CODE']),
  host: z.string().trim().min(3).optional(),
  port: z.number().int().min(1024).max(65535).optional(),
  pairingCode: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
  nodeRole: z.enum(['CLIENT_LAN', 'CLIENT_REMOTE', 'CLIENT_HYBRID_BOSS']).optional(),
});

export const IpcEventPushPayloadSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('shortcut:triggered'),
    shortcut: z.enum([
      'OMNI_SEARCH',
      'PIN_LOCK',
      'REINJECT_CREDENTIALS',
      'TOGGLE_SIDEBAR',
      'CLOSE_OVERLAY',
      'SWITCH_TAB_1',
      'SWITCH_TAB_2',
      'SWITCH_TAB_3',
      'SWITCH_TAB_4',
      'SWITCH_TAB_5',
      'SWITCH_TAB_6',
      'SWITCH_TAB_7',
      'SWITCH_TAB_8',
      'SWITCH_TAB_LAST',
    ]),
  }),
  z.object({
    type: z.literal('portal:captcha-detected'),
    viewId: z.string().min(1),
    clientId: z.string().uuid(),
  }),
  z.object({
    type: z.literal('portal:inline-pdf-detected'),
    viewId: z.string().min(1),
    available: z.boolean(),
  }),
  z.object({
    type: z.literal('portal:navigation-state'),
    viewId: z.string().min(1),
    canGoBack: z.boolean(),
    canGoForward: z.boolean(),
    isLoading: z.boolean(),
    currentHost: z.string().nullable(),
    pageTitle: z.string().nullable(),
  }),
  z.object({
    type: z.literal('portal:download-completed'),
    clientId: z.string().uuid(),
    relativePath: z.string().min(1),
    fileName: z.string().min(1),
  }),
  z.object({
    type: z.literal('transport:changed'),
    transportMode: z.enum(['LOCAL_SERVER', 'LAN', 'TAILSCALE', 'OFFLINE_READONLY', 'OFFLINE']),
    latencyMs: z.number().int().min(0).nullable().optional(),
  }),
  z.object({
    type: z.literal('system:update-available'),
    version: z.string().min(1),
    releaseNotes: z.string().optional(),
  }),
  z.object({
    type: z.literal('portals:config-updated'),
    configVersion: z.string().min(3),
  }),
]);
export type IpcEventPushPayload = z.infer<typeof IpcEventPushPayloadSchema>;

export type RestoreCcbakMode = 'RECOVERY_KEY' | 'ADMIN_PASSWORD';

export const BackupRestoreIpcRequestSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('RECOVERY_KEY'),
    filePath: z.string().trim().min(1),
    recoveryKey: z.string().trim().min(1),
  }),
  z.object({
    mode: z.literal('ADMIN_PASSWORD'),
    filePath: z.string().trim().min(1),
    adminUsername: z.string().trim().min(1),
    adminPassword: z.string().min(1),
  }),
]);
export type BackupRestoreIpcRequest = z.infer<typeof BackupRestoreIpcRequestSchema>;

export const LegacyBackupRestoreIpcRequestSchema = z.object({
  filePath: z.string().trim().min(1),
  recoveryKey: z.string().trim().min(1),
});

export const AnyBackupRestoreIpcRequestSchema = z.union([
  BackupRestoreIpcRequestSchema,
  LegacyBackupRestoreIpcRequestSchema,
]);

export interface BackupRestoreIpcResult {
  ok: boolean;
  message: string;
  error?: string;
  generatedRecoveryKey?: string;
}

export interface ContabCoreBridgeApi {
  getBootstrap: () => Promise<BootstrapResponse>;
  apiRequest?: <T = unknown>(payload: ApiRequestIpcPayload) => Promise<ApiProxyResponse<T>>;
  completeServerOnboarding?: (payload: ServerBootstrapIpcRequest) => Promise<unknown>;
  completeClientOnboarding?: (payload: ClientPairingIpcRequest) => Promise<unknown>;
  discoverNetworkServers?: () => Promise<unknown[]>;
  login?: (payload: AuthLoginIpcRequest) => Promise<unknown>;
  logout?: () => Promise<{ loggedOut: boolean }>;
  unlockPin?: (payload: AuthUnlockPinIpcRequest) => Promise<{ ok: boolean }>;
  recoverSuperadmin?: (payload: RecoverSuperadminRequest) => Promise<RecoverSuperadminResponse>;
  testServerConnection?: (
    payload: NetworkTestConnectionRequest,
  ) => Promise<NetworkTestConnectionResult>;
  toggleServerState?: (action: 'START' | 'STOP') => Promise<{
    serverState: 'RUNNING' | 'STOPPED' | 'ERROR';
    port: number;
    serverError?: string | null;
  }>;
  retryServerStart?: () => Promise<BootstrapResponse>;
  launchBlindPortal?: (payload: PortalLaunchBlindRequest) => Promise<unknown>;
  reinjectPortalCredentials?: (
    viewId: string,
    opts?: { forceReinject?: boolean; reason?: string },
  ) => Promise<unknown>;
  selectAndInspectExcel?: (payload?: ImporterSelectInspectIpcRequest) => Promise<unknown>;
  selectDirectory?: (payload?: SelectDirectoryIpcRequest) => Promise<SelectDirectoryIpcResult>;
  selectFile?: (payload?: SelectFileIpcRequest) => Promise<SelectFileIpcResult>;
  readImagePreview?: (payload: ReadImagePreviewIpcRequest) => Promise<ReadImagePreviewIpcResult>;
  listUsbDrives?: () => Promise<DetectedUsbDriveDto[]>;
  stageLanUpdateArtifact?: (
    payload: StageLanUpdateArtifactRequest,
  ) => Promise<StageLanUpdateArtifactResult>;
  restoreFromBackupFile?: (
    filePath: string,
    recoveryKey: string,
  ) => Promise<BackupRestoreIpcResult>;
  restoreCcbak?: (payload: BackupRestoreIpcRequest) => Promise<BackupRestoreIpcResult>;
  resizePortalBounds: (payload: PortalResizeBoundsRequest) => Promise<void>;
  setPortalOverlayState: (payload: PortalSetOverlayStateRequest) => Promise<void>;
  setPortalWorkspaceVisible?: (payload: PortalSetWorkspaceVisibleRequest) => Promise<void>;
  navigatePortalAction?: (
    payload: PortalNavigateActionRequest,
  ) => Promise<PortalNavigationStateDto>;
  switchPortalTab: (payload: PortalSwitchTabRequest) => Promise<boolean>;
  closePortalView: (viewId: string) => Promise<boolean>;
  openClientFolder: (payload: PortalOpenClientFolderRequest) => Promise<string>;
  archiveInlinePdf: (payload: PortalArchiveInlinePdfRequest) => Promise<string>;
  copySecretWithAutoWipe?: (secretText: string) => Promise<void>;
  wipeClipboardIfSecret?: () => Promise<boolean>;
  retryNetworkConnection?: () => Promise<{
    transportMode: 'LOCAL_SERVER' | 'LAN' | 'TAILSCALE' | 'OFFLINE_READONLY' | 'OFFLINE';
    latencyMs: number | null;
  }>;
  triggerUpdateAndRestart?: () => Promise<{ ok: boolean; message?: string }>;
  onEventPush: (listener: (event: IpcEventPushPayload) => void) => () => void;
}
