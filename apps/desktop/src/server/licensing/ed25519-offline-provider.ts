import crypto from 'node:crypto';
import {
  SignedLicenseFileSchema,
  type GraceReadOnlyState,
  type ILicenseManager,
  type LicenseActivationErrorCode,
  type LicenseActivationResult,
  type LicenseFeatureKey,
  type LicenseStatusSnapshot,
  type NodeLimitStatus,
  type PairingAllowanceResult,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import {
  computeSoftHardwareFingerprint,
  createDpapiLicenseAnchorsStore,
  type LicenseAnchorsStore,
  type SoftHardwareMachineInfo,
} from '../../main/security/dpapi-license-anchors';
import type { DpapiBackend } from '../../main/security/dpapi-vmk-store';
import { getDefaultFeaturesForPlan, verifyLicenseSignature } from './license-crypto';
import {
  buildUnlicensedContext,
  CLOCK_ROLLBACK_TOLERANCE_MS,
  evaluateSignedLicenseState,
  evaluateTrialLicenseState,
  LICENSE_DAY_MS,
  maxTimestampMs,
  type EvaluatedLicenseContext,
} from './license-state-evaluator';
import {
  isTrialAnchorConsumed,
  parseLicenseInput,
  readLicenseStateRow,
  recordLicenseAuditEvent,
  syncMonotonicClockAnchors,
  updateLifecycleStateColumns,
  updateSoftBindColumns,
  upsertLicenseStateRow,
  type LicenseAuditActor,
  type LicenseStateDbRow,
} from './license-state-store';

export type { LicenseAuditActor };

export interface Ed25519OfflineProviderOptions {
  vendorPublicKeySpkiPem: string | crypto.KeyObject;
  nowProvider?: () => Date;
  dpapiAnchors?: LicenseAnchorsStore;
  keysDir?: string;
  dpapiBackend?: DpapiBackend;
  hardwareFingerprint?: string;
  machineInfoProvider?: () => SoftHardwareMachineInfo;
  defaultTrialDays?: 15 | 30;
}

/**
 * Proveedor comercial offline Ed25519 + TRIAL DPAPI + anti-reloj + gracia etica (DOC-06).
 */
export class Ed25519OfflineLicenseProvider implements ILicenseManager {
  private readonly nowProvider: () => Date;
  private readonly vendorPublicKeySpkiPem: string | crypto.KeyObject;
  private readonly dpapiAnchors: LicenseAnchorsStore | null;
  private readonly hardwareFingerprint: string;
  private readonly defaultTrialDays: 15 | 30;
  private readonly hwMismatchStartMem = new Map<string, number>();

  constructor(
    private readonly db: Database.Database,
    options: Ed25519OfflineProviderOptions,
  ) {
    this.vendorPublicKeySpkiPem = options.vendorPublicKeySpkiPem;
    this.nowProvider = options.nowProvider ?? (() => new Date());
    this.dpapiAnchors =
      options.dpapiAnchors ??
      (options.keysDir
        ? createDpapiLicenseAnchorsStore({
            keysDir: options.keysDir,
            dpapiBackend: options.dpapiBackend,
          })
        : null);
    this.hardwareFingerprint =
      options.hardwareFingerprint ??
      computeSoftHardwareFingerprint(options.machineInfoProvider?.());
    this.defaultTrialDays = options.defaultTrialDays ?? 15;
  }

  private syncClock(
    row: LicenseStateDbRow | undefined,
    nowMs: number,
    nowIso: string,
    allowPersist: boolean,
  ) {
    return syncMonotonicClockAnchors({
      db: this.db,
      dpapiAnchors: this.dpapiAnchors,
      row,
      nowMs,
      nowIso,
      toleranceMs: CLOCK_ROLLBACK_TOLERANCE_MS,
      allowPersist,
    });
  }

  private evaluateCurrentState(allowPersist = true): EvaluatedContextLike {
    const nowMs = this.nowProvider().getTime();
    const nowIso = new Date(nowMs).toISOString();
    const row = readLicenseStateRow(this.db);
    const { clockTamperDetected } = this.syncClock(row, nowMs, nowIso, allowPersist);

    if (row?.raw_license_payload_json) {
      try {
        const parsed = SignedLicenseFileSchema.safeParse(JSON.parse(row.raw_license_payload_json));
        if (parsed.success && verifyLicenseSignature(parsed.data, this.vendorPublicKeySpkiPem)) {
          const memKey = `${parsed.data.licenseId}|${this.hardwareFingerprint}`;
          const ev = evaluateSignedLicenseState({
            license: parsed.data,
            row,
            hardwareFingerprint: this.hardwareFingerprint,
            nowMs,
            clockTamperDetected,
            cachedSoftBindStartMs: this.hwMismatchStartMem.get(memKey),
          });
          if (ev.newSoftBindStartMs !== null) {
            this.hwMismatchStartMem.set(memKey, ev.newSoftBindStartMs);
            if (allowPersist) updateSoftBindColumns(this.db, this.hardwareFingerprint, nowIso);
          }
          if (allowPersist && ev.shouldSyncDbColumns) {
            updateLifecycleStateColumns(
              this.db,
              ev.status.mode,
              ev.status.lifecycleState,
              ev.nextGraceStartedAt,
              nowIso,
            );
          }
          return ev;
        }
      } catch {
        // Payload invalido en disco degrada a EXPIRED_READONLY
      }
    }

    if (row && (row.plan_tier === 'TRIAL' || row.trial_started_at !== null)) {
      const ev = evaluateTrialLicenseState({ row, nowMs, clockTamperDetected });
      if (allowPersist && ev.shouldSyncDbColumns) {
        updateLifecycleStateColumns(
          this.db,
          ev.status.mode,
          ev.status.lifecycleState,
          ev.nextGraceStartedAt,
          nowIso,
        );
      }
      return ev;
    }

    return buildUnlicensedContext(clockTamperDetected);
  }

  private failActivation(
    errorCode: LicenseActivationErrorCode,
    message: string,
    nowIso: string,
    actor?: LicenseAuditActor,
  ): LicenseActivationResult {
    recordLicenseAuditEvent(this.db, 'LICENSE_ACTIVATION_REJECTED', message, nowIso, actor, {
      errorCode,
    });
    return { success: false, status: this.evaluateCurrentState(false).status, errorCode, message };
  }

  public getStatus(): LicenseStatusSnapshot {
    return this.evaluateCurrentState(true).status;
  }

  public hasFeature(featureKey: LicenseFeatureKey): boolean {
    const ev = this.evaluateCurrentState(true);
    return (
      !ev.isReadOnly && !ev.status.clockTamperDetected && Boolean(ev.status.features[featureKey])
    );
  }

  public getNodeLimit(): NodeLimitStatus {
    return this.evaluateCurrentState(false).nodeLimits;
  }

  public canPairNewDevice(activeCount: number): PairingAllowanceResult {
    const ev = this.evaluateCurrentState(false);
    const maxAllowed = ev.nodeLimits.maxPairedDevices;
    if (!Number.isInteger(activeCount) || activeCount < 0) {
      return { allowed: false, currentCount: activeCount, maxAllowed, reason: 'Conteo invalido.' };
    }
    if (ev.status.clockTamperDetected) {
      return { allowed: false, currentCount: activeCount, maxAllowed, reason: 'Reloj manipulado.' };
    }
    if (ev.isReadOnly) {
      return {
        allowed: false,
        currentCount: activeCount,
        maxAllowed,
        reason: 'Licencia expirada.',
      };
    }
    if (activeCount >= maxAllowed) {
      return {
        allowed: false,
        currentCount: activeCount,
        maxAllowed,
        reason: `Limite comercial de nodos alcanzado (${activeCount}/${maxAllowed}).`,
      };
    }
    return { allowed: true, currentCount: activeCount, maxAllowed };
  }

  public isGraceOrReadOnly(): GraceReadOnlyState {
    const ev = this.evaluateCurrentState(true);
    return {
      isGrace: ev.isGrace,
      isReadOnly: ev.isReadOnly,
      graceDaysRemaining: ev.status.graceDaysRemaining,
    };
  }

  public async activateLicense(
    licContentOrPath: string,
    actor?: LicenseAuditActor,
  ): Promise<LicenseActivationResult> {
    const nowMs = this.nowProvider().getTime();
    const nowIso = new Date(nowMs).toISOString();
    const parsedInput = parseLicenseInput(licContentOrPath);
    if (!parsedInput.ok) {
      return this.failActivation('INVALID_FORMAT', parsedInput.message, nowIso, actor);
    }

    const { license, rawJson } = parsedInput;
    if (!verifyLicenseSignature(license, this.vendorPublicKeySpkiPem)) {
      return this.failActivation(
        'INVALID_SIGNATURE',
        'Firma Ed25519 invalida en .lic.',
        nowIso,
        actor,
      );
    }

    const row = readLicenseStateRow(this.db);
    const { maxAnchorMs, clockTamperDetected } = this.syncClock(row, nowMs, nowIso, false);
    if (clockTamperDetected || nowMs < Date.parse(license.issuedAt) - CLOCK_ROLLBACK_TOLERANCE_MS) {
      return this.failActivation('CLOCK_ROLLBACK', 'Retroceso de reloj detectado.', nowIso, actor);
    }
    if (
      license.expiresAt !== null &&
      nowMs >= Date.parse(license.expiresAt) + license.graceDays * LICENSE_DAY_MS
    ) {
      return this.failActivation(
        'ALREADY_EXPIRED',
        'La licencia .lic ya vencio mas alla de gracia.',
        nowIso,
        actor,
      );
    }

    const boundFp = license.serverHardwareBinding.machineFingerprintSha256?.toLowerCase();
    const hasHwMismatch =
      license.serverHardwareBinding.mode === 'SOFT_BIND' &&
      Boolean(boundFp) &&
      boundFp !== this.hardwareFingerprint.toLowerCase();
    const graceStartedAt = hasHwMismatch
      ? nowIso
      : license.expiresAt !== null && nowMs >= Date.parse(license.expiresAt)
        ? license.expiresAt
        : null;
    const monotonicIso = new Date(maxTimestampMs(nowMs, maxAnchorMs) ?? nowMs).toISOString();
    this.dpapiAnchors?.writeClockAnchor({ lastSeenMonotonicUtc: monotonicIso });

    const preview = evaluateSignedLicenseState({
      license,
      row: row ?? ({} as LicenseStateDbRow),
      hardwareFingerprint: this.hardwareFingerprint,
      nowMs,
      clockTamperDetected: false,
      cachedSoftBindStartMs: undefined,
    });
    upsertLicenseStateRow(this.db, {
      mode: preview.status.mode,
      licenseId: license.licenseId,
      studioRuc: license.studioRuc,
      issuedAt: license.issuedAt,
      expiresAt: license.expiresAt,
      featuresJson: JSON.stringify(license.features),
      signatureEd25519: license.signatureEd25519,
      nowIso,
      lifecycleState: preview.status.lifecycleState,
      planTier: license.planTier,
      billingCycle: license.billingCycle,
      graceDays: license.graceDays,
      graceStartedAt,
      monotonicIso,
      trialStartedAt: null,
      trialExpiresAt: null,
      hardwareFingerprint: this.hardwareFingerprint,
      rawJson,
    });
    if (hasHwMismatch)
      this.hwMismatchStartMem.set(`${license.licenseId}|${this.hardwareFingerprint}`, nowMs);
    recordLicenseAuditEvent(
      this.db,
      'LICENSE_ACTIVATED',
      `Licencia ${license.planTier} activada`,
      nowIso,
      actor,
      {
        licenseId: license.licenseId,
        planTier: license.planTier,
        hardwareMismatchWarning: hasHwMismatch,
      },
    );
    return {
      success: true,
      status: this.evaluateCurrentState(false).status,
      message: hasHwMismatch
        ? `Licencia activada con ventana de migracion (${license.serverHardwareBinding.allowDisasterRecoveryGraceHours} h).`
        : 'Licencia comercial verificada y activada exitosamente.',
    };
  }

  public async startTrialIfEligible(
    durationDays: 15 | 30 = this.defaultTrialDays,
    actor?: LicenseAuditActor,
  ): Promise<LicenseActivationResult> {
    const nowMs = this.nowProvider().getTime();
    const nowIso = new Date(nowMs).toISOString();
    const days = durationDays === 30 ? 30 : 15;
    const row = readLicenseStateRow(this.db);
    if (
      isTrialAnchorConsumed(this.dpapiAnchors) ||
      Boolean(row?.trial_started_at) ||
      row?.plan_tier === 'TRIAL' ||
      Boolean(row?.raw_license_payload_json)
    ) {
      return this.failActivation(
        'TRIAL_ALREADY_USED',
        'Periodo TRIAL ya consumido en este equipo.',
        nowIso,
        actor,
      );
    }
    const { maxAnchorMs, clockTamperDetected } = this.syncClock(row, nowMs, nowIso, false);
    if (clockTamperDetected) {
      return this.failActivation(
        'CLOCK_ROLLBACK',
        'Reloj manipulado impide iniciar TRIAL.',
        nowIso,
        actor,
      );
    }

    const installUuid = crypto.randomUUID();
    const trialExpiresAt = new Date(nowMs + days * LICENSE_DAY_MS).toISOString();
    const monotonicIso = new Date(maxTimestampMs(nowMs, maxAnchorMs) ?? nowMs).toISOString();
    if (this.dpapiAnchors) {
      this.dpapiAnchors.writeTrialAnchor({ installUuid, trialStartedAt: nowIso, trialExpiresAt });
      this.dpapiAnchors.writeClockAnchor({ lastSeenMonotonicUtc: monotonicIso });
    }
    upsertLicenseStateRow(this.db, {
      mode: 'COMMERCIAL_SIGNED',
      licenseId: installUuid,
      studioRuc: null,
      issuedAt: nowIso,
      expiresAt: trialExpiresAt,
      featuresJson: JSON.stringify(getDefaultFeaturesForPlan('TRIAL')),
      signatureEd25519: null,
      nowIso,
      lifecycleState: 'TRIAL',
      planTier: 'TRIAL',
      billingCycle: 'TRIAL',
      graceDays: 0,
      graceStartedAt: null,
      monotonicIso,
      trialStartedAt: nowIso,
      trialExpiresAt,
      hardwareFingerprint: this.hardwareFingerprint,
      rawJson: null,
    });
    recordLicenseAuditEvent(
      this.db,
      'LICENSE_TRIAL_STARTED',
      `TRIAL ${days} dias iniciado`,
      nowIso,
      actor,
      {
        installUuid,
        durationDays: days,
        trialExpiresAt,
      },
    );
    return {
      success: true,
      status: this.evaluateCurrentState(false).status,
      message: `Prueba gratuita TRIAL activada por ${days} dias.`,
    };
  }
}

type EvaluatedContextLike = EvaluatedLicenseContext;
