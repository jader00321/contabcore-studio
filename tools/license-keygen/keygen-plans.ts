import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  LicenseFeaturesMapSchema,
  SignedLicenseFileSchema,
  type BillingCycle,
  type LicenseFeatureKey,
  type NodeLimitStatus,
  type PlanTier,
  type SignedLicenseFile,
} from '@contabcore/shared';

export const KEYGEN_DOMAIN_PREFIX = 'CONTABCORE-LIC-V1\n';
export const VENDOR_KEY_AAD = Buffer.from('CONTABCORE-VENDOR-ED25519-V1', 'utf8');
export const SCRYPT_PARAMS = {
  N: 32768,
  r: 8,
  p: 1,
  keyLen: 32,
  maxmem: 128 * 1024 * 1024,
} as const;

export type CommercialPlanTier = Exclude<PlanTier, 'PILOT_OPEN'>;

const PLAN_LIMITS: Record<CommercialPlanTier, NodeLimitStatus> = {
  TRIAL: { maxPairedDevices: 3, maxActiveUsers: 5 },
  INICIAL: { maxPairedDevices: 3, maxActiveUsers: 5 },
  ESTUDIO_PRO: { maxPairedDevices: 12, maxActiveUsers: 15 },
  CORPORATIVA: { maxPairedDevices: 35, maxActiveUsers: 40 },
  FUNDADOR: { maxPairedDevices: 25, maxActiveUsers: 25 },
};

const ALL_TRUE = {
  lanSync: true,
  remoteTailscale: true,
  tempAccessPasses: true,
  offlineCache: true,
  hierarchyWorkflow: true,
  googleDriveBackup: true,
  lanAutoUpdater: true,
  whiteLabelBranding: true,
  executiveReports: true,
  auditExport: true,
  portalHotUpdates: true,
};

const PLAN_FEATURES: Record<CommercialPlanTier, Record<LicenseFeatureKey, boolean>> = {
  TRIAL: { ...ALL_TRUE, auditExport: false },
  INICIAL: {
    lanSync: true,
    remoteTailscale: false,
    tempAccessPasses: false,
    offlineCache: false,
    hierarchyWorkflow: false,
    googleDriveBackup: false,
    lanAutoUpdater: true,
    whiteLabelBranding: false,
    executiveReports: false,
    auditExport: false,
    portalHotUpdates: true,
  },
  ESTUDIO_PRO: { ...ALL_TRUE, executiveReports: false },
  CORPORATIVA: { ...ALL_TRUE },
  FUNDADOR: { ...ALL_TRUE },
};

export class KeygenError extends Error {
  constructor(
    public readonly code:
      | 'WEAK_PASSPHRASE'
      | 'KEYPAIR_EXISTS'
      | 'INVALID_KEYFILE'
      | 'INVALID_PASSPHRASE'
      | 'INVALID_INPUT',
    message: string,
  ) {
    super(message);
    this.name = 'KeygenError';
  }
}

export interface EncryptedVendorKeyEnvelope {
  schemaVersion: 1;
  algorithm: 'ed25519';
  kdf: 'scrypt';
  kdfParams: { N: 32768; r: 8; p: 1; keyLen: 32 };
  saltBase64: string;
  cipher: 'aes-256-gcm';
  ivBase64: string;
  authTagBase64: string;
  ciphertextBase64: string;
  createdAt: string;
}

export interface GenerateVendorKeypairInput {
  outputDir: string;
  passphrase: string;
  overwrite?: boolean;
  nowUtc?: Date;
}

export interface IssueSignedLicenseInput {
  encryptedKeyPath: string;
  passphrase: string;
  outputDir: string;
  planTier: CommercialPlanTier;
  studioName: string;
  studioRuc: string;
  billingCycle?: BillingCycle;
  maxPairedDevices?: number;
  maxActiveUsers?: number;
  issuedAt?: string;
  expiresAt?: string | null;
  graceDays?: number;
  hardwareBindingMode?: 'OPTIONAL' | 'SOFT_BIND';
  machineFingerprintSha256?: string;
  allowDisasterRecoveryGraceHours?: number;
  features?: Partial<Record<LicenseFeatureKey, boolean>>;
  licenseId?: string;
  ledgerPath?: string;
  licenseFilePath?: string;
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  if (value !== null && typeof value === 'object') {
    const src = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(src).sort()) {
      if (src[k] !== undefined) sorted[k] = canonicalizeValue(src[k]);
    }
    return sorted;
  }
  return value;
}

/** Serializa deterministicamente un objeto .lic excluyendo signatureEd25519 para Ed25519. */
export function buildLicenseSigningBytes(payload: Record<string, unknown>): Buffer {
  const { signatureEd25519: _sig, ...unsigned } = payload;
  return Buffer.from(
    `${KEYGEN_DOMAIN_PREFIX}${JSON.stringify(canonicalizeValue(unsigned))}`,
    'utf8',
  );
}

/** Construye payload sin firma de licencia aplicando catalogo de planes y fechas por defecto. */
export function buildUnsignedLicensePayload(
  input: IssueSignedLicenseInput,
): Omit<SignedLicenseFile, 'signatureEd25519'> {
  const billingCycle: BillingCycle =
    input.billingCycle ??
    (input.planTier === 'FUNDADOR' ? 'PERPETUAL' : input.planTier === 'TRIAL' ? 'TRIAL' : 'ANNUAL');
  const issuedAt = input.issuedAt ?? new Date().toISOString();
  const defaultDays = billingCycle === 'MONTHLY' ? 30 : billingCycle === 'TRIAL' ? 15 : 365;
  const expiresAt =
    billingCycle === 'PERPETUAL'
      ? null
      : (input.expiresAt ??
        new Date(Date.parse(issuedAt) + defaultDays * 86_400_000).toISOString());
  const defaults = PLAN_LIMITS[input.planTier];
  return {
    schemaVersion: 1,
    licenseId: input.licenseId ?? crypto.randomUUID(),
    planTier: input.planTier,
    studioName: input.studioName.trim(),
    studioRuc: input.studioRuc.trim(),
    maxPairedDevices: input.maxPairedDevices ?? defaults.maxPairedDevices,
    maxActiveUsers: input.maxActiveUsers ?? defaults.maxActiveUsers,
    billingCycle,
    issuedAt,
    expiresAt,
    graceDays:
      input.graceDays ?? (billingCycle === 'PERPETUAL' || billingCycle === 'TRIAL' ? 0 : 7),
    serverHardwareBinding: {
      mode: input.hardwareBindingMode ?? 'OPTIONAL',
      ...(input.machineFingerprintSha256
        ? { machineFingerprintSha256: input.machineFingerprintSha256 }
        : {}),
      allowDisasterRecoveryGraceHours: input.allowDisasterRecoveryGraceHours ?? 168,
    },
    features: LicenseFeaturesMapSchema.parse({
      ...PLAN_FEATURES[input.planTier],
      ...input.features,
    }),
  };
}

/** Valida esquema y firma Ed25519 de un .lic contra clave publica SPKI PEM. */
export function verifySignedLicenseFile(input: {
  licensePathOrContent: string;
  publicKeyPathOrPem: string;
}): {
  valid: boolean;
  license?: SignedLicenseFile;
  errorCode?: 'INVALID_FORMAT' | 'INVALID_SIGNATURE';
  message: string;
} {
  try {
    const licRaw = fs.existsSync(input.licensePathOrContent)
      ? fs.readFileSync(input.licensePathOrContent, 'utf8')
      : input.licensePathOrContent;
    const parsed = SignedLicenseFileSchema.safeParse(JSON.parse(licRaw));
    if (!parsed.success)
      return { valid: false, errorCode: 'INVALID_FORMAT', message: 'Esquema .lic invalido.' };
    const pubPem = fs.existsSync(input.publicKeyPathOrPem)
      ? fs.readFileSync(input.publicKeyPathOrPem, 'utf8')
      : input.publicKeyPathOrPem;
    const sigBuf = Buffer.from(parsed.data.signatureEd25519, 'base64');
    const ok =
      sigBuf.length === 64 &&
      crypto.verify(
        null,
        buildLicenseSigningBytes(parsed.data as unknown as Record<string, unknown>),
        pubPem,
        sigBuf,
      );
    return ok
      ? { valid: true, license: parsed.data, message: 'Firma Ed25519 verificada.' }
      : { valid: false, errorCode: 'INVALID_SIGNATURE', message: 'Firma Ed25519 invalida.' };
  } catch {
    return { valid: false, errorCode: 'INVALID_FORMAT', message: 'Archivo o PEM ilegible.' };
  }
}
