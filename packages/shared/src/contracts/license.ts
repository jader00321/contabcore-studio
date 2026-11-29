import { z } from 'zod';
import { isValidRucMod11 } from '../tax/ruc-validator';

export const PLAN_TIERS = [
  'PILOT_OPEN',
  'TRIAL',
  'INICIAL',
  'ESTUDIO_PRO',
  'CORPORATIVA',
  'FUNDADOR',
] as const;
export const PlanTierSchema = z.enum(PLAN_TIERS);
export type PlanTier = z.infer<typeof PlanTierSchema>;

export const BILLING_CYCLES = ['PILOT', 'TRIAL', 'MONTHLY', 'ANNUAL', 'PERPETUAL'] as const;
export const BillingCycleSchema = z.enum(BILLING_CYCLES);
export type BillingCycle = z.infer<typeof BillingCycleSchema>;

export const LICENSE_MODES = [
  'PILOT_OPEN',
  'COMMERCIAL_SIGNED',
  'COMMERCIAL_OFFLINE_GRACE',
] as const;
export const LicenseModeSchema = z.enum(LICENSE_MODES);
export type LicenseMode = z.infer<typeof LicenseModeSchema>;

export const LICENSE_LIFECYCLE_STATES = [
  'PILOT_OPEN',
  'TRIAL',
  'ACTIVE',
  'EXPIRING_SOON',
  'COMMERCIAL_OFFLINE_GRACE',
  'EXPIRED_READONLY',
] as const;
export const LicenseLifecycleStateSchema = z.enum(LICENSE_LIFECYCLE_STATES);
export type LicenseLifecycleState = z.infer<typeof LicenseLifecycleStateSchema>;

export const LICENSE_FEATURE_KEYS = [
  'lanSync',
  'remoteTailscale',
  'tempAccessPasses',
  'offlineCache',
  'hierarchyWorkflow',
  'googleDriveBackup',
  'lanAutoUpdater',
  'whiteLabelBranding',
  'executiveReports',
  'auditExport',
  'portalHotUpdates',
] as const;
export const LicenseFeatureKeySchema = z.enum(LICENSE_FEATURE_KEYS);
export type LicenseFeatureKey = z.infer<typeof LicenseFeatureKeySchema>;

export const LicenseFeaturesMapSchema = z.object({
  lanSync: z.boolean(),
  remoteTailscale: z.boolean(),
  tempAccessPasses: z.boolean(),
  offlineCache: z.boolean(),
  hierarchyWorkflow: z.boolean(),
  googleDriveBackup: z.boolean(),
  lanAutoUpdater: z.boolean(),
  whiteLabelBranding: z.boolean(),
  executiveReports: z.boolean(),
  auditExport: z.boolean(),
  portalHotUpdates: z.boolean(),
});

export const ServerHardwareBindingSchema = z.object({
  mode: z.enum(['OPTIONAL', 'SOFT_BIND']),
  machineFingerprintSha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .optional(),
  allowDisasterRecoveryGraceHours: z.number().int().min(24).max(720),
});

export const SignedLicenseFileSchema = z.object({
  schemaVersion: z.literal(1),
  licenseId: z.string().uuid(),
  planTier: PlanTierSchema,
  studioName: z.string().trim().min(1),
  studioRuc: z.string().refine((val) => isValidRucMod11(val), 'RUC invalido por Modulo 11 SUNAT'),
  maxPairedDevices: z.number().int().min(1).max(500),
  maxActiveUsers: z.number().int().min(1).max(500),
  billingCycle: BillingCycleSchema,
  issuedAt: z.string().datetime({ offset: true }),
  expiresAt: z.string().datetime({ offset: true }).nullable(),
  graceDays: z.number().int().min(0).max(30),
  serverHardwareBinding: ServerHardwareBindingSchema,
  features: LicenseFeaturesMapSchema,
  signatureEd25519: z.string().min(32),
});
export type SignedLicenseFile = z.infer<typeof SignedLicenseFileSchema>;

export const LicenseStatusSnapshotSchema = z.object({
  mode: LicenseModeSchema,
  lifecycleState: LicenseLifecycleStateSchema,
  planTier: PlanTierSchema,
  billingCycle: BillingCycleSchema,
  licenseId: z.string().nullable(),
  studioName: z.string().nullable(),
  studioRuc: z.string().nullable(),
  issuedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  daysRemaining: z.number().int().nullable(),
  graceDaysRemaining: z.number().int().min(0),
  clockTamperDetected: z.boolean(),
  hardwareMismatchWarning: z.boolean(),
  features: LicenseFeaturesMapSchema,
});
export type LicenseStatusSnapshot = z.infer<typeof LicenseStatusSnapshotSchema>;

export interface NodeLimitStatus {
  maxPairedDevices: number;
  maxActiveUsers: number;
}

export interface PairingAllowanceResult {
  allowed: boolean;
  currentCount: number;
  maxAllowed: number;
  reason?: string;
}

export type LicenseActivationErrorCode =
  | 'INVALID_FORMAT'
  | 'INVALID_SIGNATURE'
  | 'CLOCK_ROLLBACK'
  | 'ALREADY_EXPIRED'
  | 'TRIAL_ALREADY_USED';

export interface LicenseActivationResult {
  success: boolean;
  status: LicenseStatusSnapshot;
  errorCode?: LicenseActivationErrorCode;
  message: string;
}

export interface GraceReadOnlyState {
  isGrace: boolean;
  isReadOnly: boolean;
  graceDaysRemaining: number;
}

export interface ILicenseManager {
  getStatus(): LicenseStatusSnapshot;
  hasFeature(featureKey: LicenseFeatureKey): boolean;
  getNodeLimit(): NodeLimitStatus;
  canPairNewDevice(activeCount: number): PairingAllowanceResult;
  activateLicense(licContentOrPath: string): Promise<LicenseActivationResult>;
  startTrialIfEligible(): Promise<LicenseActivationResult>;
  isGraceOrReadOnly(): GraceReadOnlyState;
}
