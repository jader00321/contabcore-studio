import type {
  ClientLifecycleStatus,
  PlameMode,
  TaxRegime,
  TempPassDuration,
  VaultPortalCode,
} from '@contabcore/shared';
import type { AuthUserProfile, TempPassSummary } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';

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
  razonSocial?: string;
  nombreComercial?: string | null;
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
  assignedUserId?: string | null;
  tagIds?: string[];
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

export interface DiscoveredMdnsServerDto {
  serverName: string;
  host: string;
  port: number;
  transportHint: 'LAN' | 'TAILSCALE';
  latencyMs: number;
}

export interface LaunchBlindPortalResultDto {
  viewId: string;
  partitionId: string;
  status: 'AUTHENTICATED' | 'ALREADY_AUTHENTICATED' | 'CAPTCHA_REQUIRED' | 'CREDENTIALS_REJECTED';
  softLimitWarning: boolean;
  hibernatedViewIds: string[];
  inlinePdfUrl?: string | null;
}

export interface SaveVaultEntryInput {
  clientId: string;
  portalCode: VaultPortalCode;
  label: string;
  usernamePlain: string | null;
  plaintextSecret: string;
}

export interface UpdateVaultEntryInput {
  clientId: string;
  entryId: string;
  portalCode: VaultPortalCode;
  label: string;
  usernamePlain: string | null;
  plaintextSecret?: string;
}

export interface RequestTempPassInput {
  clientId: string;
  vaultEntryId: string;
  durationPreset: TempPassDuration;
  reason: string;
}

export interface ResolveTempPassInput {
  passId: string;
  decision: 'APROBADO' | 'RECHAZADO';
  durationPreset?: TempPassDuration;
  decisionNote?: string;
}

export interface BatchLifecycleInput {
  clientIds: string[];
  newStatus: ClientLifecycleStatus;
  posibleRetorno: boolean;
  reason: string;
}

export interface BatchLifecycleResult {
  updatedCount: number;
  newStatus: ClientLifecycleStatus;
  posibleRetorno: boolean;
  updatedClientIds: string[];
}
