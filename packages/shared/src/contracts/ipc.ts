import { z } from 'zod';
import { OFFICIAL_PORTALS_CATALOG } from '../tax/constants';
import { LicenseStatusSnapshotSchema } from './license';

export const IPC_CHANNELS = {
  APP_GET_BOOTSTRAP: 'app:get-bootstrap',
  SERVER_TOGGLE_STATE: 'server:toggle-state',
  NETWORK_DISCOVER_AND_PAIR: 'network:discover-and-pair',
  NETWORK_RETRY_CONNECTION: 'network:retry-connection',
  AUTH_LOGIN: 'auth:login',
  AUTH_LOGOUT: 'auth:logout',
  PORTAL_LAUNCH_BLIND: 'portal:launch-blind',
  PORTAL_CLOSE_VIEW: 'portal:close-view',
  PORTAL_RESIZE_BOUNDS: 'portal:resize-bounds',
  PORTAL_SET_OVERLAY_STATE: 'portal:set-overlay-state',
  PORTAL_REINJECT_CREDENTIALS: 'portal:reinject-credentials',
  PORTAL_ARCHIVE_INLINE_PDF: 'portal:archive-inline-pdf',
  PORTAL_OPEN_CLIENT_FOLDER: 'portal:open-client-folder',
  PORTAL_SWITCH_TAB: 'portal:switch-tab',
  VAULT_REVEAL_SECRET: 'vault:reveal-secret',
  VAULT_COPY_SECRET: 'vault:copy-secret',
  VAULT_WIPE_CLIPBOARD: 'vault:wipe-clipboard',
  DOWNLOADS_CONFIGURE_ROOT: 'downloads:configure-root',
  IMPORTER_PARSE_XLSX: 'importer:parse-xlsx',
  BACKUP_MANAGE: 'backup:manage',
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
  nodeRole: z.enum([
    'UNCONFIGURED',
    'SERVER_MAIN',
    'CLIENT_LAN',
    'CLIENT_REMOTE',
    'CLIENT_HYBRID_BOSS',
  ]),
  serverState: z.enum(['STOPPED', 'STARTING', 'RUNNING', 'ERROR']),
  serverPort: z.number().int().min(1024).max(65535),
  appVersion: z.string().min(1),
  transportMode: z.enum(['LOCAL_SERVER', 'LAN', 'TAILSCALE', 'OFFLINE_READONLY']),
  license: LicenseStatusSnapshotSchema,
  studioSettingsPublic: z
    .object({
      studioName: z.string(),
      commercialBrand: z.string(),
      logoPath: z.string().nullable(),
      brandAccentHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    })
    .nullable(),
});
export type BootstrapResponse = z.infer<typeof BootstrapResponseSchema>;

export const PortalLaunchBlindRequestSchema = z.object({
  clientId: z.string().uuid(),
  portalCode: z.enum(officialPortalCodes),
  dualChoice: z.enum(['RNP_OSCE', 'SENCICO']).optional(),
});
export type PortalLaunchBlindRequest = z.infer<typeof PortalLaunchBlindRequestSchema>;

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

export interface ContabCoreBridgeApi {
  getBootstrap: () => Promise<BootstrapResponse>;
  resizePortalBounds: (payload: PortalResizeBoundsRequest) => Promise<void>;
  setPortalOverlayState: (payload: PortalSetOverlayStateRequest) => Promise<void>;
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
