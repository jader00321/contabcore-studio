import { z } from 'zod';
import {
  OFFLINE_CACHE_POLICIES,
  PORTFOLIO_SCOPES,
  SECRET_SCOPES,
  TEMP_PASS_DURATIONS,
  USER_ROLES,
  type OfflineCachePolicy,
  type UserRole,
} from '../security/roles-matrix';
import {
  CLIENT_LIFECYCLE_STATUSES,
  PLAME_MODES,
  TAX_REGIMES,
  VAULT_PORTAL_CODES,
  type ClientLifecycleStatus,
  type TaxRegime,
} from '../tax/constants';
import { isValidRucMod11 } from '../tax/ruc-validator';

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('contabcore-server'),
  version: z.string().min(1),
  serverTimeUtc: z.string().datetime({ offset: true }),
  walMode: z.literal('wal'),
});

export const NetworkEndpointsResponseSchema = z.object({
  lanEndpoint: z.string().url().nullable(),
  tailscaleEndpoint: z.string().url().nullable(),
  issuedAt: z.string().datetime({ offset: true }),
  signatureEd25519: z.string().min(16),
});

export const PairingCodeResponseSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
  expiresAt: z.string().datetime({ offset: true }),
});

export const PairingCompleteRequestSchema = z.object({
  pairingCode: z.string().regex(/^\d{6}$/),
  deviceId: z.string().min(8),
  deviceName: z.string().trim().min(2),
  nodeRole: z.enum(['CLIENT_LAN', 'CLIENT_REMOTE', 'CLIENT_HYBRID_BOSS']),
  publicKeyEd25519: z.string().min(16),
});

export const AuthLoginRequestSchema = z.object({
  username: z.string().trim().min(3),
  password: z.string().min(6),
  deviceId: z.string().min(8),
});

export const AuthVerifyUnlockRequestSchema = z.object({
  secretOrPin: z.string().min(1),
  asMasterPassword: z.boolean().default(false),
});
export type AuthVerifyUnlockRequest = z.infer<typeof AuthVerifyUnlockRequestSchema>;

export const ServerStatusResponseSchema = z.object({
  serverState: z.enum(['RUNNING', 'STOPPED', 'ERROR']),
  port: z.number().int().min(1024).max(65535),
  lanIp: z.string().nullable(),
  tailscaleIp: z.string().nullable(),
  connectedClientsCount: z.number().int().min(0),
  pairedDevicesCount: z.number().int().min(0).optional(),
});
export type ServerStatusResponse = z.infer<typeof ServerStatusResponseSchema>;

export const PairedDeviceSummarySchema = z.object({
  id: z.string().uuid(),
  deviceId: z.string().min(1),
  deviceName: z.string().min(1),
  nodeRole: z.enum(['SERVER_MAIN', 'CLIENT_LAN', 'CLIENT_REMOTE', 'CLIENT_HYBRID_BOSS']),
  isRevoked: z.boolean(),
  lastSeenAt: z.string().nullable(),
  appVersion: z.string().nullable().optional(),
});
export type PairedDeviceSummary = z.infer<typeof PairedDeviceSummarySchema>;

export const BootstrapStudioRequestSchema = z.object({
  studioName: z.string().trim().min(1),
  studioRuc: z
    .string()
    .refine((val) => isValidRucMod11(val), 'RUC invalido por Modulo 11')
    .nullable()
    .optional(),
  commercialBrand: z.string().trim().min(1).optional(),
  brandAccentHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
  downloadsRootPath: z.string().trim().min(3),
  admin: z.object({
    username: z.string().trim().min(3),
    fullName: z.string().trim().min(2),
    password: z.string().min(8),
    pin: z
      .string()
      .regex(/^\d{4,6}$/)
      .optional(),
  }),
  techSupportPassword: z.string().min(6).optional(),
  serverDevice: z.object({
    deviceId: z.string().min(8),
    deviceName: z.string().trim().min(2),
    publicKeyEd25519: z.string().min(16),
  }),
});
export type BootstrapStudioRequest = z.infer<typeof BootstrapStudioRequestSchema>;

export const PortfolioScopeSchema = z.enum(PORTFOLIO_SCOPES);

export const AuthUserProfileSchema = z.object({
  id: z.string().uuid(),
  username: z.string().min(3),
  fullName: z.string().min(2),
  role: z.enum(USER_ROLES),
  canViewSecretsDirect: z.boolean(),
  secretScope: z.enum(SECRET_SCOPES),
  offlineCachePolicy: z.enum(OFFLINE_CACHE_POLICIES),
  portfolioScope: PortfolioScopeSchema.optional(),
});
export type AuthUserProfile = z.infer<typeof AuthUserProfileSchema>;

export const CreateUserRequestSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'El nombre de usuario requiere al menos 3 caracteres.')
    .max(64, 'El nombre de usuario no puede superar 64 caracteres.')
    .regex(/^\S+$/, 'El nombre de usuario no puede contener espacios.'),
  fullName: z
    .string()
    .trim()
    .min(2, 'El nombre completo requiere al menos 2 caracteres.')
    .max(120, 'El nombre completo no puede superar 120 caracteres.'),
  role: z.enum(USER_ROLES),
  password: z
    .string()
    .min(8, 'La contraseña inicial debe tener al menos 8 caracteres.')
    .max(128, 'La contraseña no puede superar 128 caracteres.'),
  pin: z
    .string()
    .regex(/^\d{4,6}$/, 'El PIN rápido debe tener entre 4 y 6 dígitos numéricos.')
    .nullable()
    .optional(),
  canViewSecretsDirect: z.boolean(),
  secretScope: z.enum(SECRET_SCOPES),
  offlineCachePolicy: z.enum(OFFLINE_CACHE_POLICIES),
  portfolioScope: PortfolioScopeSchema.optional(),
});
export type CreateUserRequest = z.infer<typeof CreateUserRequestSchema>;

export const UpdateUserRequestSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'El nombre completo requiere al menos 2 caracteres.')
    .max(120, 'El nombre completo no puede superar 120 caracteres.')
    .optional(),
  role: z.enum(USER_ROLES).optional(),
  canViewSecretsDirect: z.boolean().optional(),
  secretScope: z.enum(SECRET_SCOPES).optional(),
  offlineCachePolicy: z.enum(OFFLINE_CACHE_POLICIES).optional(),
  portfolioScope: PortfolioScopeSchema.optional(),
  isActive: z.boolean().optional(),
  password: z
    .string()
    .min(8, 'La nueva contraseña debe tener al menos 8 caracteres.')
    .max(128, 'La contraseña no puede superar 128 caracteres.')
    .optional(),
  pin: z
    .string()
    .regex(/^\d{4,6}$/, 'El PIN rápido debe tener entre 4 y 6 dígitos numéricos.')
    .nullable()
    .optional(),
  clearPin: z.boolean().optional(),
});
export type UpdateUserRequest = z.infer<typeof UpdateUserRequestSchema>;

export const AdminUserDtoSchema = AuthUserProfileSchema.extend({
  isActive: z.boolean(),
  hasPin: z.boolean(),
  pinLocked: z.boolean(),
  pinLockedUntil: z.string().nullable(),
  pinFailedAttempts: z.number().int().min(0),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AdminUserDto = z.infer<typeof AdminUserDtoSchema>;

export const StudioSettingsPublicSchema = z.object({
  studioName: z.string().trim().min(1),
  studioRuc: z
    .string()
    .refine((val) => isValidRucMod11(val), 'RUC de estudio invalido por Modulo 11')
    .nullable(),
  commercialBrand: z.string().trim().min(1),
  logoPath: z.string().nullable(),
  brandAccentHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  downloadsRootPath: z.string().trim().min(3),
  shiftEndTimePet: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  backupRetentionLocal: z.number().int().min(3).max(365),
  offlineCacheTtlHours: z.number().int().min(1).max(168),
  sqliteSyncMode: z.enum(['NORMAL', 'FULL']),
  enTramiteAlertDays: z.number().int().min(1).max(365),
});
export type StudioSettingsPublic = z.infer<typeof StudioSettingsPublicSchema>;

export const UpdateStudioSettingsRequestSchema = StudioSettingsPublicSchema.partial();

export const CreateClientRequestSchema = z
  .object({
    ruc: z
      .string()
      .refine((val) => isValidRucMod11(val), 'RUC invalido por Modulo 11 SUNAT')
      .nullable(),
    razonSocial: z.string().trim().min(1),
    nombreComercial: z.string().trim().nullable().optional(),
    dniTitular: z
      .string()
      .regex(/^\d{8}$/)
      .nullable()
      .optional(),
    lifecycleStatus: z.enum(CLIENT_LIFECYCLE_STATUSES),
    posibleRetorno: z.boolean().default(false),
    regimen: z.enum(TAX_REGIMES),
    plameMode: z.enum(PLAME_MODES).default('NO'),
    sireAfecto: z.boolean().default(false),
    esPrico: z.boolean().default(false),
    direccion: z.string().nullable().optional(),
    telefono: z.string().nullable().optional(),
  })
  .refine((data) => !data.posibleRetorno || data.lifecycleStatus === 'SUSPENDIDO_TEMPORAL', {
    message:
      'posibleRetorno solo puede estar activo cuando lifecycleStatus es SUSPENDIDO_TEMPORAL.',
    path: ['posibleRetorno'],
  });
export type CreateClientRequest = z.infer<typeof CreateClientRequestSchema>;

export const UpdateClientLifecycleRequestSchema = z
  .object({
    newStatus: z.enum(CLIENT_LIFECYCLE_STATUSES),
    posibleRetorno: z.boolean().default(false),
    reason: z.string().trim().min(3),
  })
  .refine((data) => !data.posibleRetorno || data.newStatus === 'SUSPENDIDO_TEMPORAL', {
    message: 'posibleRetorno exige estado SUSPENDIDO_TEMPORAL.',
    path: ['posibleRetorno'],
  });

export const BatchClientLifecycleRequestSchema = z
  .object({
    clientIds: z.array(z.string().uuid()).min(1).max(500),
    newStatus: z.enum(CLIENT_LIFECYCLE_STATUSES),
    posibleRetorno: z.boolean().default(false),
    reason: z.string().trim().min(3),
  })
  .refine((data) => !data.posibleRetorno || data.newStatus === 'SUSPENDIDO_TEMPORAL', {
    message: 'posibleRetorno exige estado SUSPENDIDO_TEMPORAL.',
    path: ['posibleRetorno'],
  });
export type BatchClientLifecycleRequest = z.infer<typeof BatchClientLifecycleRequestSchema>;

export const BatchClientTagsRequestSchema = z.object({
  clientIds: z.array(z.string().uuid()).min(1).max(500),
  tagName: z.string().trim().min(1).max(60),
  colorHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
});
export type BatchClientTagsRequest = z.infer<typeof BatchClientTagsRequestSchema>;

export interface ClientTagDto {
  id: string;
  name: string;
  colorHex: string;
  description?: string | null;
}

export const VaultEntrySummarySchema = z.object({
  id: z.string().uuid(),
  clientId: z.string().uuid(),
  portalCode: z.enum(VAULT_PORTAL_CODES),
  label: z.string().min(1),
  usernameMasked: z.string().nullable(),
  healthStatus: z.enum(['OK', 'RECHAZADA', 'SIN_VERIFICAR']),
  lastLoginAt: z.string().datetime({ offset: true }).nullable(),
});

export const TEMP_PASS_STATUSES = [
  'PENDIENTE',
  'APROBADO',
  'RECHAZADO',
  'EXPIRADO',
  'REVOCADO',
] as const;
export type TempPassStatus = (typeof TEMP_PASS_STATUSES)[number];

export const RequestTempPassRequestSchema = z.object({
  clientId: z.string().uuid(),
  vaultEntryId: z.string().uuid(),
  durationPreset: z.enum(TEMP_PASS_DURATIONS),
  reason: z.string().trim().min(5),
});
export type RequestTempPassRequest = z.infer<typeof RequestTempPassRequestSchema>;

export const ResolveTempPassRequestSchema = z
  .object({
    decision: z.enum(['APROBADO', 'RECHAZADO', 'APPROVE', 'REJECT']).optional(),
    status: z.enum(['APROBADO', 'RECHAZADO']).optional(),
    durationPreset: z.enum(TEMP_PASS_DURATIONS).optional(),
    decisionNote: z.string().trim().max(500).nullable().optional(),
  })
  .refine((v) => v.decision !== undefined || v.status !== undefined, {
    message: 'Debe indicar decision (APROBADO o RECHAZADO).',
  })
  .transform((v) => {
    const raw = v.decision ?? v.status!;
    const decision: 'APROBADO' | 'RECHAZADO' =
      raw === 'APPROVE' || raw === 'APROBADO' ? 'APROBADO' : 'RECHAZADO';
    return {
      decision,
      durationPreset: v.durationPreset,
      decisionNote: v.decisionNote ?? null,
    };
  });

export const RevokeTempPassRequestSchema = z.object({
  note: z.string().trim().max(500).optional(),
  reason: z.string().trim().max(500).optional(),
});

export interface TempPassSummary {
  id: string;
  workerUserId: string;
  workerFullName?: string;
  approverUserId: string | null;
  clientId: string;
  clientRuc?: string | null;
  clientRazonSocial?: string;
  vaultEntryId: string;
  vaultPortalCode?: string;
  vaultLabel?: string;
  reason: string;
  durationPreset: (typeof TEMP_PASS_DURATIONS)[number];
  status: TempPassStatus;
  decisionNote: string | null;
  requestedAt: string;
  decidedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
  updatedAt: string;
}

export const VaultRevealRequestSchema = z.object({
  vaultEntryId: z.string().uuid(),
});

export const RegisterDownloadRequestSchema = z.object({
  clientId: z.string().uuid(),
  portalCode: z.string().min(2),
  periodYm: z.string().regex(/^\d{4}-\d{2}$/),
  fileName: z.string().min(1),
  relativePath: z.string().min(1),
  fullPath: z.string().min(3),
  fileSizeBytes: z.number().int().min(0),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
});

export const AuthorizedUsbCreateSchema = z.object({
  hardwareSerial: z.string().trim().min(2),
  volumeSerial: z.string().trim().min(2),
  label: z.string().trim().min(1),
});

export const BackupTriggerRequestSchema = z.object({
  targetType: z.enum(['LOCAL', 'USB', 'GOOGLE_DRIVE']),
  usbDeviceId: z.string().uuid().optional(),
});

export const SQLITE_DIAGNOSTIC_COMMANDS = [
  'quick_check',
  'integrity_check',
  'wal_checkpoint_truncate',
  'vacuum',
] as const;
export type SqliteDiagnosticCommandName = (typeof SQLITE_DIAGNOSTIC_COMMANDS)[number];

export const SqliteDiagnosticCommandSchema = z
  .object({
    command: z.enum(SQLITE_DIAGNOSTIC_COMMANDS),
  })
  .strict();
export type SqliteDiagnosticCommand = z.infer<typeof SqliteDiagnosticCommandSchema>;

export interface AuditLogEntryDto {
  seq: number;
  id: string;
  eventType: string;
  actorUserId: string | null;
  actorRole: string | null;
  deviceId: string | null;
  clientId: string | null;
  entityType: string;
  entityId: string | null;
  summary: string;
  metadataJson: string;
  prevHash: string;
  entryHash: string;
  createdAt: string;
}

export interface AuditLogsListResponse {
  total: number;
  limit: number;
  offset: number;
  items: AuditLogEntryDto[];
}

export interface AuditChainVerifyResultDto {
  valid: boolean;
  totalEntries: number;
  brokenAtSeq: number | null;
  reason: string | null;
  verifiedAt: string;
}

export interface SqliteDiagnosticsStatusDto {
  journalMode: string;
  dbSizeBytes: number;
  walSizeBytes: number;
  schemaVersion: string;
  dbLocalPath: string;
  readOnlyUri: string;
  vaultEncryptionNote: string;
}

export interface SqliteDiagnosticRunResultDto {
  command: SqliteDiagnosticCommandName;
  ok: boolean;
  durationMs: number;
  executedAt: string;
  summary: string;
  details: string;
  preMaintenanceBackupPath?: string;
  backupTriggerReason?: 'PRE_MAINTENANCE';
}

export interface SanitizedLogsExportDto {
  fileName: string;
  sanitizedContent: string;
  redactedItemsCount: number;
  exportedAt: string;
}

export const SYNC_REVOCATION_REASONS = [
  'USER_INACTIVE',
  'DEVICE_REVOKED',
  'SESSION_REVOKED',
  'POLICY_DISABLED',
] as const;
export type SyncRevocationReason = (typeof SYNC_REVOCATION_REASONS)[number];

export interface SyncClientRecord {
  id: string;
  ruc: string | null;
  ultimoDigito: number | null;
  razonSocial: string;
  nombreComercial?: string | null;
  dniTitular?: string | null;
  lifecycleStatus: ClientLifecycleStatus;
  posibleRetorno: boolean;
  regimen: TaxRegime;
  plameMode: string;
  sireAfecto: boolean;
  esPrico: boolean;
  telefono: string | null;
  direccion?: string | null;
  fechaInicio?: string | null;
  cuentasBancarias?: string | null;
  isDeleted: boolean;
  syncSeq: number;
  updatedAt: string;
}

export interface SyncClientNoteRecord {
  id: string;
  clientId: string;
  noteType: 'EXCEL_COMMENT' | 'OPERATIONAL' | 'LIFECYCLE' | 'TAX_ALERT';
  originSheet: string | null;
  originCell: string | null;
  content: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  syncSeq: number;
}

export interface SyncVaultEntryRecord {
  id: string;
  clientId: string;
  portalCode: string;
  label: string;
  usernamePlain: string | null;
  secretPlain: string;
  healthStatus: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR';
  lastLoginAt: string | null;
  updatedAt: string;
  syncSeq: number;
}

export interface SyncSnapshotPayload {
  syncSeq: number;
  issuedAt: string;
  ttlHours: number;
  cachePolicy: OfflineCachePolicy;
  userId: string;
  role: UserRole;
  deviceId: string;
  clients: SyncClientRecord[];
  notes: SyncClientNoteRecord[];
  vaultEntries: SyncVaultEntryRecord[];
}

export interface SyncDeltaPayload {
  cursor: number;
  latestSyncSeq: number;
  issuedAt: string;
  cachePolicy: OfflineCachePolicy;
  clients: SyncClientRecord[];
  notes: SyncClientNoteRecord[];
  vaultEntries: SyncVaultEntryRecord[];
  revokedClientIds: string[];
}

export interface SyncRevocationCheckResult {
  revoked: boolean;
  reason?: SyncRevocationReason;
  currentPolicy: OfflineCachePolicy;
  serverTimeUtc: string;
}
