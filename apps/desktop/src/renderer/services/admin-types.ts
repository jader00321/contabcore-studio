import {
  OFFICIAL_PORTALS_CATALOG,
  type OfflineCachePolicy,
  type PortfolioScope,
  type SecretScope,
  type UserRole,
} from '@contabcore/shared';
import type { AuthUserProfile, StudioSettingsPublic } from '@contabcore/shared/contracts/api';
import type {
  BootstrapResponse,
  DetectedUsbDriveDto,
  RestoreCcbakMode,
} from '@contabcore/shared/contracts/ipc';
import type {
  LicenseActivationResult,
  LicenseStatusSnapshot,
} from '@contabcore/shared/contracts/license';
import type {
  PortableSchedulesBundle,
  PortableTemplatesBundle,
} from '@contabcore/shared/contracts/portability';
import type { PortalsConfigManifest } from '@contabcore/shared/contracts/portals';

export type { DetectedUsbDriveDto };

export type AdminNodeRole = BootstrapResponse['nodeRole'];

export interface ServerAdminStatusDto {
  serverState: 'RUNNING' | 'STOPPED' | 'ERROR';
  port: number;
  lanIp: string | null;
  tailscaleIp: string | null;
  connectedClientsCount: number;
}

export interface PairingCodeDto {
  code: string;
  expiresAt: string;
}

export interface PairedDeviceDto {
  id: string;
  deviceId: string;
  deviceName: string;
  nodeRole: 'SERVER_MAIN' | 'CLIENT_LAN' | 'CLIENT_REMOTE' | 'CLIENT_HYBRID_BOSS';
  isRevoked: boolean;
  lastSeenAt: string | null;
}

export interface AdminUserRecord extends AuthUserProfile {
  isActive: boolean;
  hasPin?: boolean;
  pinLocked?: boolean;
  pinLockedUntil?: string | null;
  pinFailedAttempts?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateAdminUserInput {
  username: string;
  fullName: string;
  role: UserRole;
  password: string;
  pin?: string | null;
  canViewSecretsDirect: boolean;
  secretScope: SecretScope;
  offlineCachePolicy: OfflineCachePolicy;
  portfolioScope?: PortfolioScope;
}

export interface UpdateAdminUserPolicyInput {
  id: string;
  fullName?: string;
  role?: UserRole;
  canViewSecretsDirect?: boolean;
  secretScope?: SecretScope;
  offlineCachePolicy?: OfflineCachePolicy;
  portfolioScope?: PortfolioScope;
  isActive?: boolean;
  password?: string;
  pin?: string | null;
  clearPin?: boolean;
}

export interface BackupHistoryEntryDto {
  id: string;
  targetType: 'LOCAL' | 'USB' | 'GOOGLE_DRIVE';
  fileName: string;
  destinationPathOrId: string;
  sizeBytes: number;
  sha256: string;
  status: string;
  triggerMode: string;
  createdAt: string;
}

export interface AuthorizedUsbDeviceDto {
  id: string;
  hardwareSerial: string;
  volumeSerial: string;
  label: string;
  isActive: boolean;
  isRevoked: boolean;
  lastSyncAt: string | null;
  lastSyncSha256: string | null;
  syncState?: 'CONNECTED' | 'SYNCING' | 'VERIFIED' | 'DISCONNECTED';
}

export interface DriveLinkStatusDto {
  linked: boolean;
  accountEmail: string | null;
  lastUploadAt: string | null;
}

export type AdminRestoreCcbakInput =
  | {
      mode?: 'RECOVERY_KEY';
      ccbakPath: string;
      recoveryKey: string;
      verifySha256: boolean;
    }
  | {
      mode: 'ADMIN_PASSWORD';
      ccbakPath: string;
      adminUsername: string;
      adminPassword: string;
      verifySha256: boolean;
    };

export interface RestoreCcbakResultDto {
  restored: boolean;
  message: string;
  verifiedSha256: string;
  usedMode?: RestoreCcbakMode;
  hasAdminPasswordWrap?: boolean;
}

export interface AnnounceLanUpdateInput {
  version: string;
  installerPath: string;
  sha512: string;
  releaseNotes?: string;
}

export interface AnnounceLanUpdateResultDto {
  ok: boolean;
  version: string;
  fileName: string;
}

export interface PublishPortalsResultDto {
  ok: boolean;
  configVersion: string;
  portalsCount: number;
}

export interface AdminBridgeApi {
  getServerStatus: () => Promise<ServerAdminStatusDto>;
  toggleServerState: (action: 'START' | 'STOP') => Promise<ServerAdminStatusDto>;
  generatePairingCode: () => Promise<PairingCodeDto>;
  listPairedDevices: () => Promise<PairedDeviceDto[]>;
  revokePairedDevice: (deviceId: string) => Promise<{ revoked: true; deviceId: string }>;
  listUsers: () => Promise<AdminUserRecord[]>;
  createUser: (input: CreateAdminUserInput) => Promise<AdminUserRecord>;
  updateUserPolicy: (input: UpdateAdminUserPolicyInput) => Promise<AdminUserRecord>;
  unlockUserPin: (userId: string) => Promise<{ unlocked: true; userId: string }>;
  getStudioSettings: () => Promise<{
    settings: StudioSettingsPublic;
    license: LicenseStatusSnapshot;
  }>;
  updateStudioSettings: (patch: Partial<StudioSettingsPublic>) => Promise<StudioSettingsPublic>;
  getLicenseStatus: () => Promise<LicenseStatusSnapshot>;
  activateLicense: (licContentOrPath: string) => Promise<LicenseActivationResult>;
  startTrial: (durationDays?: 15 | 30) => Promise<LicenseActivationResult>;
  exportTemplatesBundle: () => Promise<PortableTemplatesBundle>;
  importTemplatesBundle: (bundle: PortableTemplatesBundle) => Promise<{
    importedCount: number;
    updatedCount: number;
    createdCustomFieldsCount: number;
    templateNames: string[];
  }>;
  exportSchedulesBundle: (fiscalYear: number) => Promise<PortableSchedulesBundle>;
  importSchedulesBundle: (
    bundle: PortableSchedulesBundle,
  ) => Promise<{ fiscalYear: number; upsertedCount: number }>;
  createLocalBackup: (reason?: string) => Promise<BackupHistoryEntryDto>;
  listBackupHistory: () => Promise<BackupHistoryEntryDto[]>;
  listUsbDevices: () => Promise<AuthorizedUsbDeviceDto[]>;
  registerUsbDevice: (input: {
    hardwareSerial: string;
    volumeSerial: string;
    label: string;
  }) => Promise<AuthorizedUsbDeviceDto>;
  revokeUsbDevice: (id: string) => Promise<{ revoked: true; id: string }>;
  startDriveAuth: () => Promise<DriveLinkStatusDto>;
  getDriveStatus?: () => Promise<DriveLinkStatusDto>;
  uploadDriveBackup: () => Promise<{ fileId: string; fileName: string; uploadedAt: string }>;
  restoreFromCcbak: (input: AdminRestoreCcbakInput) => Promise<RestoreCcbakResultDto>;
  announceLanUpdate: (input: AnnounceLanUpdateInput) => Promise<AnnounceLanUpdateResultDto>;
  getPortalsConfig?: () => Promise<PortalsConfigManifest>;
  publishSignedPortalsConfig: (manifest: PortalsConfigManifest) => Promise<PublishPortalsResultDto>;
}

/** Construye respaldo offline determinístico con los 18 portales oficiales para pruebas/jsdom. */
export function buildFallbackPortalsManifest(): PortalsConfigManifest {
  return {
    schemaVersion: 1,
    configVersion: '2026.11.29.1',
    issuedAt: new Date().toISOString(),
    signatureEd25519: 'offline-fallback-signature',
    portals: OFFICIAL_PORTALS_CATALOG.map((p) => ({
      portalCode: p.portalCode,
      displayName: p.displayName,
      category: p.category,
      credentialKind: p.credentialKind,
      vaultCode: p.primaryVaultCode,
      alternativeVaultCode: p.alternativeVaultCode,
      launchUrl: 'https://www.sunat.gob.pe/',
      allowedDomains: ['sunat.gob.pe'],
      frameTarget: { mode: 'MAIN_FRAME', urlContains: ['sunat.gob.pe'] },
      authMode: p.requiresCredentials ? 'RUC_USER_PASS' : 'PUBLIC_RUC',
      loginSteps: [],
      captchaSelectors: [],
      errorSelectors: [],
      successIndicator: { urlContains: [], domSelectors: [] },
      postLoginNavigation: { menuClickSequence: [] },
    })),
  };
}

export const DEFAULT_ADMIN_SETTINGS: StudioSettingsPublic = {
  studioName: 'Estudio Contable Piloto Piura',
  studioRuc: '20100070970',
  commercialBrand: 'ContabCore Studio',
  logoPath: null,
  brandAccentHex: '#1E40AF',
  downloadsRootPath: 'C:\\Estudio_Archivos',
  shiftEndTimePet: '19:00',
  backupRetentionLocal: 14,
  offlineCacheTtlHours: 72,
  sqliteSyncMode: 'NORMAL',
  enTramiteAlertDays: 30,
};

export const DEFAULT_ADMIN_LICENSE: LicenseStatusSnapshot = {
  mode: 'PILOT_OPEN',
  lifecycleState: 'PILOT_OPEN',
  planTier: 'PILOT_OPEN',
  billingCycle: 'PILOT',
  licenseId: null,
  studioName: DEFAULT_ADMIN_SETTINGS.studioName,
  studioRuc: DEFAULT_ADMIN_SETTINGS.studioRuc,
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
  ) as LicenseStatusSnapshot['features'],
};
