import {
  LICENSE_FEATURE_KEYS,
  LicenseStatusSnapshotSchema,
  type GraceReadOnlyState,
  type ILicenseManager,
  type LicenseActivationResult,
  type LicenseFeatureKey,
  type LicenseStatusSnapshot,
  type NodeLimitStatus,
  type PairingAllowanceResult,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { runImmediateTransaction } from '../db/connection';
import { buildPilotOpenFeaturesMap } from '../db/portal-seed';

export const PILOT_DEFAULT_MAX_PAIRED_DEVICES = 25;
export const PILOT_DEFAULT_MAX_ACTIVE_USERS = 25;

export interface PilotOpenProviderOptions {
  maxPairedDevices?: number;
  maxActiveUsers?: number;
}

interface LicenseStateRow {
  license_id: string | null;
  studio_ruc: string | null;
  issued_at: string | null;
  expires_at: string | null;
}

/**
 * Proveedor de licenciamiento PILOT_OPEN para Fases 1-3 (RN-03: 100 % capacidades habilitadas sin bloqueos).
 */
export class PilotOpenLicenseProvider implements ILicenseManager {
  private readonly maxPairedDevices: number;
  private readonly maxActiveUsers: number;

  constructor(
    private readonly db: Database.Database,
    options?: PilotOpenProviderOptions,
  ) {
    const maxDevices = options?.maxPairedDevices ?? PILOT_DEFAULT_MAX_PAIRED_DEVICES;
    const maxUsers = options?.maxActiveUsers ?? PILOT_DEFAULT_MAX_ACTIVE_USERS;
    if (!Number.isInteger(maxDevices) || maxDevices < 1) {
      throw new RangeError(`maxPairedDevices invalido: ${String(maxDevices)}`);
    }
    if (!Number.isInteger(maxUsers) || maxUsers < 1) {
      throw new RangeError(`maxActiveUsers invalido: ${String(maxUsers)}`);
    }
    this.maxPairedDevices = maxDevices;
    this.maxActiveUsers = maxUsers;
  }

  private readActiveStateRow(): LicenseStateRow | undefined {
    return this.db
      .prepare(
        "SELECT license_id, studio_ruc, issued_at, expires_at FROM license_state WHERE id = 'active'",
      )
      .get() as LicenseStateRow | undefined;
  }

  private ensureActivePilotRow(nowIso = new Date().toISOString()): LicenseStateRow {
    const existing = this.readActiveStateRow();
    if (existing) return existing;
    if (this.db.readonly) {
      return { license_id: null, studio_ruc: null, issued_at: null, expires_at: null };
    }

    const featuresJson = JSON.stringify(buildPilotOpenFeaturesMap());
    runImmediateTransaction(this.db, () => {
      this.db
        .prepare(
          `
          INSERT INTO license_state (
            id, mode, license_id, studio_ruc, issued_at, expires_at,
            features_json, signature_ed25519, last_verified_at, updated_at, sync_seq
          ) VALUES ('active', 'PILOT_OPEN', NULL, NULL, NULL, NULL, ?, NULL, ?, ?, 0)
          ON CONFLICT(id) DO NOTHING
        `,
        )
        .run(featuresJson, nowIso, nowIso);
    });

    const created = this.readActiveStateRow();
    if (!created) throw new Error('No se pudo inicializar el registro active en license_state.');
    return created;
  }

  /**
   * Actualiza la marca de verificacion y sincroniza el estado PILOT_OPEN en license_state.
   */
  public recordVerification(nowIso = new Date().toISOString()): LicenseStatusSnapshot {
    this.ensureActivePilotRow(nowIso);
    if (!this.db.readonly) {
      const featuresJson = JSON.stringify(buildPilotOpenFeaturesMap());
      runImmediateTransaction(this.db, () => {
        this.db
          .prepare(
            "UPDATE license_state SET mode = 'PILOT_OPEN', features_json = ?, last_verified_at = ?, updated_at = ? WHERE id = 'active'",
          )
          .run(featuresJson, nowIso, nowIso);
      });
    }
    return this.getStatus();
  }

  public getStatus(): LicenseStatusSnapshot {
    const row = this.ensureActivePilotRow();
    return LicenseStatusSnapshotSchema.parse({
      mode: 'PILOT_OPEN',
      lifecycleState: 'PILOT_OPEN',
      planTier: 'PILOT_OPEN',
      billingCycle: 'PILOT',
      licenseId: row.license_id,
      studioName: null,
      studioRuc: row.studio_ruc,
      issuedAt: row.issued_at,
      expiresAt: row.expires_at,
      daysRemaining: null,
      graceDaysRemaining: 0,
      clockTamperDetected: false,
      hardwareMismatchWarning: false,
      features: buildPilotOpenFeaturesMap(),
    });
  }

  public hasFeature(featureKey: LicenseFeatureKey): boolean {
    return LICENSE_FEATURE_KEYS.includes(featureKey);
  }

  public getNodeLimit(): NodeLimitStatus {
    return { maxPairedDevices: this.maxPairedDevices, maxActiveUsers: this.maxActiveUsers };
  }

  public canPairNewDevice(activeCount: number): PairingAllowanceResult {
    if (!Number.isInteger(activeCount) || activeCount < 0) {
      return {
        allowed: false,
        currentCount: activeCount,
        maxAllowed: this.maxPairedDevices,
        reason: 'Conteo de dispositivos activos invalido.',
      };
    }
    if (activeCount >= this.maxPairedDevices) {
      return {
        allowed: false,
        currentCount: activeCount,
        maxAllowed: this.maxPairedDevices,
        reason: `Techo operativo LAN de seguridad en piloto alcanzado (${this.maxPairedDevices}).`,
      };
    }
    return { allowed: true, currentCount: activeCount, maxAllowed: this.maxPairedDevices };
  }

  public isGraceOrReadOnly(): GraceReadOnlyState {
    return { isGrace: false, isReadOnly: false, graceDaysRemaining: 0 };
  }

  public async activateLicense(_licContentOrPath: string): Promise<LicenseActivationResult> {
    const status = this.recordVerification();
    return {
      success: false,
      status,
      message:
        'La compilacion activa opera en modo PILOT_OPEN (Fases 1-3); no requiere activacion comercial .lic.',
    };
  }

  public async startTrialIfEligible(): Promise<LicenseActivationResult> {
    const status = this.recordVerification();
    return {
      success: false,
      status,
      message:
        'La compilacion activa opera en modo PILOT_OPEN (Fases 1-3) con acceso completo sin periodo TRIAL.',
    };
  }
}
