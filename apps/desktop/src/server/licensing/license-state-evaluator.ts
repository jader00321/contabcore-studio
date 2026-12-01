import {
  LicenseStatusSnapshotSchema,
  type LicenseLifecycleState,
  type LicenseMode,
  type LicenseStatusSnapshot,
  type NodeLimitStatus,
  type SignedLicenseFile,
} from '@contabcore/shared';
import {
  buildEmptyFeaturesMap,
  getDefaultFeaturesForPlan,
  PLAN_DEFAULT_LIMITS,
} from './license-crypto';
import type { LicenseStateDbRow } from './license-state-store';

export const LICENSE_DAY_MS = 24 * 60 * 60 * 1000;
export const LICENSE_HOUR_MS = 60 * 60 * 1000;
export const CLOCK_ROLLBACK_TOLERANCE_MS = 5 * 60 * 1000;
const EXPIRING_SOON_DAYS = 15;

export interface EvaluatedLicenseContext {
  status: LicenseStatusSnapshot;
  nodeLimits: NodeLimitStatus;
  isGrace: boolean;
  isReadOnly: boolean;
  shouldSyncDbColumns: boolean;
  nextGraceStartedAt: string | null;
  newSoftBindStartMs: number | null;
}

export const toTimestampMs = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
};

export const maxTimestampMs = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : a >= b ? a : b;

/** Evalua la ventana de tolerancia de 168 h para SOFT_BIND tras migracion/restauracion en otro hardware. */
export function evaluateSoftBindHardware(params: {
  license: SignedLicenseFile;
  row: LicenseStateDbRow;
  hardwareFingerprint: string;
  nowMs: number;
  cachedStartMs: number | undefined;
}): {
  hardwareMismatchWarning: boolean;
  hwGraceExceeded: boolean;
  newSoftBindStartMs: number | null;
} {
  const { mode, machineFingerprintSha256, allowDisasterRecoveryGraceHours } =
    params.license.serverHardwareBinding;
  const boundFp = machineFingerprintSha256?.toLowerCase();
  if (mode !== 'SOFT_BIND' || !boundFp || boundFp === params.hardwareFingerprint.toLowerCase()) {
    return { hardwareMismatchWarning: false, hwGraceExceeded: false, newSoftBindStartMs: null };
  }

  const dbGraceMs = toTimestampMs(params.row.grace_started_at);
  let startMs: number;
  let newSoftBindStartMs: number | null = null;
  if (params.row.server_hardware_fingerprint === params.hardwareFingerprint && dbGraceMs !== null) {
    startMs = dbGraceMs;
  } else if (params.cachedStartMs !== undefined) {
    startMs = params.cachedStartMs;
  } else {
    startMs = params.nowMs;
    newSoftBindStartMs = params.nowMs;
  }

  return {
    hardwareMismatchWarning: true,
    hwGraceExceeded: (params.nowMs - startMs) / LICENSE_HOUR_MS >= allowDisasterRecoveryGraceHours,
    newSoftBindStartMs,
  };
}

/** Evalua determinísticamente la maquina de estados de una licencia comercial firmada Ed25519. */
export function evaluateSignedLicenseState(params: {
  license: SignedLicenseFile;
  row: LicenseStateDbRow;
  hardwareFingerprint: string;
  nowMs: number;
  clockTamperDetected: boolean;
  cachedSoftBindStartMs: number | undefined;
}): EvaluatedLicenseContext {
  const { license: lic, row, nowMs, clockTamperDetected } = params;
  const hw = evaluateSoftBindHardware({
    license: lic,
    row,
    hardwareFingerprint: params.hardwareFingerprint,
    nowMs,
    cachedStartMs: params.cachedSoftBindStartMs,
  });

  let mode: LicenseMode = 'COMMERCIAL_SIGNED';
  let lifecycleState: LicenseLifecycleState = 'ACTIVE';
  let daysRemaining: number | null = null;
  let graceDaysRemaining = 0;

  if (hw.hwGraceExceeded) {
    lifecycleState = 'EXPIRED_READONLY';
    daysRemaining = 0;
  } else if (lic.expiresAt !== null) {
    const expMs = Date.parse(lic.expiresAt);
    if (nowMs < expMs) {
      daysRemaining = Math.ceil((expMs - nowMs) / LICENSE_DAY_MS);
      lifecycleState = daysRemaining <= EXPIRING_SOON_DAYS ? 'EXPIRING_SOON' : 'ACTIVE';
    } else {
      daysRemaining = 0;
      const graceEndMs = expMs + lic.graceDays * LICENSE_DAY_MS;
      if (nowMs < graceEndMs) {
        graceDaysRemaining = Math.max(1, Math.ceil((graceEndMs - nowMs) / LICENSE_DAY_MS));
        mode = 'COMMERCIAL_OFFLINE_GRACE';
        lifecycleState = 'COMMERCIAL_OFFLINE_GRACE';
      } else {
        lifecycleState = 'EXPIRED_READONLY';
      }
    }
  }

  const isReadOnly = lifecycleState === 'EXPIRED_READONLY';
  const nextGraceStartedAt =
    lifecycleState === 'COMMERCIAL_OFFLINE_GRACE' && !hw.hardwareMismatchWarning
      ? lic.expiresAt
      : row.grace_started_at;

  return {
    status: LicenseStatusSnapshotSchema.parse({
      mode,
      lifecycleState,
      planTier: lic.planTier,
      billingCycle: lic.billingCycle,
      licenseId: lic.licenseId,
      studioName: lic.studioName,
      studioRuc: lic.studioRuc,
      issuedAt: lic.issuedAt,
      expiresAt: lic.expiresAt,
      daysRemaining,
      graceDaysRemaining,
      clockTamperDetected,
      hardwareMismatchWarning: hw.hardwareMismatchWarning,
      features: isReadOnly || clockTamperDetected ? buildEmptyFeaturesMap() : { ...lic.features },
    }),
    nodeLimits: { maxPairedDevices: lic.maxPairedDevices, maxActiveUsers: lic.maxActiveUsers },
    isGrace: lifecycleState === 'COMMERCIAL_OFFLINE_GRACE',
    isReadOnly,
    shouldSyncDbColumns: row.mode !== mode || row.commercial_lifecycle_state !== lifecycleState,
    nextGraceStartedAt,
    newSoftBindStartMs: hw.newSoftBindStartMs,
  };
}

/** Evalua el ciclo de vida determinístico de una licencia TRIAL (15 o 30 dias). */
export function evaluateTrialLicenseState(params: {
  row: LicenseStateDbRow;
  nowMs: number;
  clockTamperDetected: boolean;
}): EvaluatedLicenseContext {
  const { row, nowMs, clockTamperDetected } = params;
  const trialEnd = row.trial_expires_at ?? row.expires_at;
  const trialEndMs = toTimestampMs(trialEnd) ?? 0;
  const active = nowMs < trialEndMs;
  const lifecycleState: LicenseLifecycleState = active ? 'TRIAL' : 'EXPIRED_READONLY';
  const isReadOnly = !active;

  return {
    status: LicenseStatusSnapshotSchema.parse({
      mode: 'COMMERCIAL_SIGNED',
      lifecycleState,
      planTier: 'TRIAL',
      billingCycle: 'TRIAL',
      licenseId: row.license_id,
      studioName: null,
      studioRuc: null,
      issuedAt: row.trial_started_at ?? row.issued_at,
      expiresAt: trialEnd,
      daysRemaining: active ? Math.ceil((trialEndMs - nowMs) / LICENSE_DAY_MS) : 0,
      graceDaysRemaining: 0,
      clockTamperDetected,
      hardwareMismatchWarning: false,
      features:
        isReadOnly || clockTamperDetected
          ? buildEmptyFeaturesMap()
          : getDefaultFeaturesForPlan('TRIAL'),
    }),
    nodeLimits: { ...PLAN_DEFAULT_LIMITS.TRIAL },
    isGrace: false,
    isReadOnly,
    shouldSyncDbColumns: row.commercial_lifecycle_state !== lifecycleState,
    nextGraceStartedAt: row.grace_started_at,
    newSoftBindStartMs: null,
  };
}

/** Construye el estado inicial sin licencia comercial ni TRIAL activado (solo lectura etica). */
export function buildUnlicensedContext(clockTamperDetected: boolean): EvaluatedLicenseContext {
  return {
    status: LicenseStatusSnapshotSchema.parse({
      mode: 'COMMERCIAL_SIGNED',
      lifecycleState: 'EXPIRED_READONLY',
      planTier: 'TRIAL',
      billingCycle: 'TRIAL',
      licenseId: null,
      studioName: null,
      studioRuc: null,
      issuedAt: null,
      expiresAt: null,
      daysRemaining: 0,
      graceDaysRemaining: 0,
      clockTamperDetected,
      hardwareMismatchWarning: false,
      features: buildEmptyFeaturesMap(),
    }),
    nodeLimits: { maxPairedDevices: 0, maxActiveUsers: 0 },
    isGrace: false,
    isReadOnly: true,
    shouldSyncDbColumns: false,
    nextGraceStartedAt: null,
    newSoftBindStartMs: null,
  };
}
