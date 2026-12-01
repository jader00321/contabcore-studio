import crypto from 'node:crypto';
import {
  LICENSE_FEATURE_KEYS,
  LicenseFeaturesMapSchema,
  SignedLicenseFileSchema,
  type LicenseFeatureKey,
  type NodeLimitStatus,
  type PlanTier,
  type SignedLicenseFile,
} from '@contabcore/shared';

export const LICENSE_SIGNATURE_DOMAIN_PREFIX = 'CONTABCORE-LIC-V1\n';

export const PLAN_DEFAULT_LIMITS: Record<PlanTier, NodeLimitStatus> = {
  PILOT_OPEN: { maxPairedDevices: 25, maxActiveUsers: 25 },
  TRIAL: { maxPairedDevices: 3, maxActiveUsers: 5 },
  INICIAL: { maxPairedDevices: 3, maxActiveUsers: 5 },
  ESTUDIO_PRO: { maxPairedDevices: 12, maxActiveUsers: 15 },
  CORPORATIVA: { maxPairedDevices: 35, maxActiveUsers: 40 },
  FUNDADOR: { maxPairedDevices: 25, maxActiveUsers: 25 },
};

const ALL_TRUE_FEATURES: Record<LicenseFeatureKey, boolean> = {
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

export const PLAN_DEFAULT_FEATURES: Record<PlanTier, Record<LicenseFeatureKey, boolean>> = {
  PILOT_OPEN: { ...ALL_TRUE_FEATURES },
  FUNDADOR: { ...ALL_TRUE_FEATURES },
  CORPORATIVA: { ...ALL_TRUE_FEATURES },
  ESTUDIO_PRO: {
    ...ALL_TRUE_FEATURES,
    executiveReports: false,
  },
  TRIAL: {
    ...ALL_TRUE_FEATURES,
    auditExport: false,
  },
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
};

function canonicalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJsonValue);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const record = value as Record<string, unknown>;
    for (const key of Object.keys(record).sort()) {
      const propVal = record[key];
      if (propVal !== undefined) {
        out[key] = canonicalizeJsonValue(propVal);
      }
    }
    return out;
  }
  return value;
}

/**
 * Serializa deterministicamente el payload de licencia ordenando claves lexicograficamente y omitiendo signatureEd25519.
 */
export function canonicalizeLicensePayload(payload: Record<string, unknown>): string {
  const { signatureEd25519: _ignoredSig, ...withoutSignature } = payload;
  return JSON.stringify(canonicalizeJsonValue(withoutSignature));
}

/**
 * Construye el buffer UTF-8 canónico con separador de dominio fijo CONTABCORE-LIC-V1\n para Ed25519.
 */
export function buildLicenseSigningBytes(payload: Record<string, unknown>): Buffer {
  const canonicalJson = canonicalizeLicensePayload(payload);
  return Buffer.from(`${LICENSE_SIGNATURE_DOMAIN_PREFIX}${canonicalJson}`, 'utf8');
}

/**
 * Firma una carga util de licencia .lic usando llave privada Ed25519 y valida con SignedLicenseFileSchema.
 */
export function signLicensePayload(
  payload: Omit<SignedLicenseFile, 'signatureEd25519'>,
  privateKeyPem: string | crypto.KeyObject,
): SignedLicenseFile {
  const signingBytes = buildLicenseSigningBytes(payload as unknown as Record<string, unknown>);
  const signatureEd25519 = crypto.sign(null, signingBytes, privateKeyPem).toString('base64');
  return SignedLicenseFileSchema.parse({
    ...payload,
    signatureEd25519,
  });
}

/**
 * Verifica criptograficamente la firma Ed25519 de un objeto SignedLicenseFile contra la llave publica SPKI.
 */
export function verifyLicenseSignature(
  license: SignedLicenseFile,
  publicKeySpkiPem: string | crypto.KeyObject,
): boolean {
  try {
    const sigBuf = Buffer.from(license.signatureEd25519, 'base64');
    if (sigBuf.length !== 64) {
      return false;
    }
    const signingBytes = buildLicenseSigningBytes(license as unknown as Record<string, unknown>);
    return crypto.verify(null, signingBytes, publicKeySpkiPem, sigBuf);
  } catch {
    return false;
  }
}

/**
 * Devuelve una copia validada de la matriz de feature flags por defecto del plan comercial.
 */
export function getDefaultFeaturesForPlan(planTier: PlanTier): Record<LicenseFeatureKey, boolean> {
  return LicenseFeaturesMapSchema.parse({ ...PLAN_DEFAULT_FEATURES[planTier] });
}

/**
 * Devuelve un mapa de feature flags completamente deshabilitado para estados vencidos o sin licencia.
 */
export function buildEmptyFeaturesMap(): Record<LicenseFeatureKey, boolean> {
  return LicenseFeaturesMapSchema.parse(
    Object.fromEntries(LICENSE_FEATURE_KEYS.map((key) => [key, false])),
  );
}

/**
 * Devuelve los limites por defecto de dispositivos y usuarios para el plan indicado.
 */
export function getDefaultNodeLimitsForPlan(planTier: PlanTier): NodeLimitStatus {
  const limits = PLAN_DEFAULT_LIMITS[planTier];
  return { maxPairedDevices: limits.maxPairedDevices, maxActiveUsers: limits.maxActiveUsers };
}
