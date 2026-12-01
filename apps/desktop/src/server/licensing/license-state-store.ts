import fs from 'node:fs';
import {
  SignedLicenseFileSchema,
  type BillingCycle,
  type LicenseLifecycleState,
  type LicenseMode,
  type PlanTier,
  type SignedLicenseFile,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import type { LicenseAnchorsStore } from '../../main/security/dpapi-license-anchors';
import { DpapiStoreError } from '../../main/security/dpapi-vmk-store';
import { appendAuditEvent } from '../audit/audit-service';
import { nextSyncSeq } from '../auth/auth-middleware';
import { runImmediateTransaction } from '../db/connection';

export interface LicenseAuditActor {
  userId?: string | null;
  role?: string | null;
  deviceId?: string | null;
}

export interface LicenseStateDbRow {
  mode: LicenseMode;
  license_id: string | null;
  issued_at: string | null;
  expires_at: string | null;
  last_seen_monotonic_utc: string | null;
  commercial_lifecycle_state: LicenseLifecycleState;
  plan_tier: PlanTier;
  grace_started_at: string | null;
  trial_started_at: string | null;
  trial_expires_at: string | null;
  server_hardware_fingerprint: string | null;
  raw_license_payload_json: string | null;
}

export interface UpsertLicenseStateParams {
  mode: LicenseMode;
  licenseId: string;
  studioRuc: string | null;
  issuedAt: string;
  expiresAt: string | null;
  featuresJson: string;
  signatureEd25519: string | null;
  nowIso: string;
  lifecycleState: LicenseLifecycleState;
  planTier: PlanTier;
  billingCycle: BillingCycle;
  graceDays: number;
  graceStartedAt: string | null;
  monotonicIso: string;
  trialStartedAt: string | null;
  trialExpiresAt: string | null;
  hardwareFingerprint: string;
  rawJson: string | null;
}

const UPSERT_LICENSE_SQL = `
  INSERT INTO license_state (
    id, mode, license_id, studio_ruc, issued_at, expires_at, features_json,
    signature_ed25519, last_verified_at, updated_at, sync_seq,
    commercial_lifecycle_state, plan_tier, billing_cycle, grace_days,
    grace_started_at, last_seen_monotonic_utc, trial_started_at,
    trial_expires_at, server_hardware_fingerprint, raw_license_payload_json
  ) VALUES ('active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    mode=excluded.mode, license_id=excluded.license_id, studio_ruc=excluded.studio_ruc,
    issued_at=excluded.issued_at, expires_at=excluded.expires_at,
    features_json=excluded.features_json, signature_ed25519=excluded.signature_ed25519,
    last_verified_at=excluded.last_verified_at, updated_at=excluded.updated_at,
    sync_seq=excluded.sync_seq, commercial_lifecycle_state=excluded.commercial_lifecycle_state,
    plan_tier=excluded.plan_tier, billing_cycle=excluded.billing_cycle,
    grace_days=excluded.grace_days, grace_started_at=excluded.grace_started_at,
    last_seen_monotonic_utc=excluded.last_seen_monotonic_utc,
    trial_started_at=COALESCE(license_state.trial_started_at, excluded.trial_started_at),
    trial_expires_at=COALESCE(license_state.trial_expires_at, excluded.trial_expires_at),
    server_hardware_fingerprint=excluded.server_hardware_fingerprint,
    raw_license_payload_json=excluded.raw_license_payload_json`;

/** Parsea una ruta de archivo .lic o contenido JSON y valida su estructura SignedLicenseFileSchema. */
export function parseLicenseInput(
  licContentOrPath: string,
): { ok: true; license: SignedLicenseFile; rawJson: string } | { ok: false; message: string } {
  const trimmed = licContentOrPath.trim();
  if (!trimmed) return { ok: false, message: 'Contenido o ruta de licencia .lic vacio.' };

  let rawText: string;
  if (trimmed.startsWith('{')) {
    rawText = trimmed;
  } else if (!trimmed.includes('\n') && !trimmed.includes('\r') && trimmed.length <= 512) {
    if (!fs.existsSync(trimmed) || !fs.statSync(trimmed).isFile()) {
      return { ok: false, message: `Archivo de licencia .lic no encontrado: ${trimmed}` };
    }
    rawText = fs.readFileSync(trimmed, 'utf8');
  } else {
    return { ok: false, message: 'Formato de licencia .lic invalido.' };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return { ok: false, message: 'El archivo .lic no contiene JSON valido.' };
  }
  const schemaRes = SignedLicenseFileSchema.safeParse(parsedJson);
  if (!schemaRes.success) {
    return { ok: false, message: 'El archivo .lic no cumple el esquema SignedLicenseFileSchema.' };
  }
  return { ok: true, license: schemaRes.data, rawJson: JSON.stringify(schemaRes.data) };
}

export function readLicenseStateRow(db: Database.Database): LicenseStateDbRow | undefined {
  return db.prepare("SELECT * FROM license_state WHERE id = 'active'").get() as
    LicenseStateDbRow | undefined;
}

export function upsertLicenseStateRow(
  db: Database.Database,
  params: UpsertLicenseStateParams,
): void {
  runImmediateTransaction(db, () => {
    const seq = nextSyncSeq(db);
    db.prepare(UPSERT_LICENSE_SQL).run(
      params.mode,
      params.licenseId,
      params.studioRuc,
      params.issuedAt,
      params.expiresAt,
      params.featuresJson,
      params.signatureEd25519,
      params.nowIso,
      params.nowIso,
      seq,
      params.lifecycleState,
      params.planTier,
      params.billingCycle,
      params.graceDays,
      params.graceStartedAt,
      params.monotonicIso,
      params.trialStartedAt,
      params.trialExpiresAt,
      params.hardwareFingerprint,
      params.rawJson,
    );
  });
}

export function updateMonotonicClockColumn(db: Database.Database, nextIso: string): void {
  if (db.readonly) return;
  runImmediateTransaction(db, () => {
    db.prepare("UPDATE license_state SET last_seen_monotonic_utc = ? WHERE id = 'active'").run(
      nextIso,
    );
  });
}

export function updateSoftBindColumns(
  db: Database.Database,
  hardwareFingerprint: string,
  nowIso: string,
): void {
  if (db.readonly) return;
  runImmediateTransaction(db, () => {
    db.prepare(
      "UPDATE license_state SET server_hardware_fingerprint = ?, grace_started_at = ? WHERE id = 'active'",
    ).run(hardwareFingerprint, nowIso);
  });
}

export function updateLifecycleStateColumns(
  db: Database.Database,
  mode: LicenseMode,
  lifecycleState: LicenseLifecycleState,
  graceStartedAt: string | null,
  nowIso: string,
): void {
  if (db.readonly) return;
  runImmediateTransaction(db, () => {
    db.prepare(
      "UPDATE license_state SET mode=?, commercial_lifecycle_state=?, grace_started_at=?, last_verified_at=?, updated_at=? WHERE id='active'",
    ).run(mode, lifecycleState, graceStartedAt, nowIso, nowIso);
  });
}

export function recordLicenseAuditEvent(
  db: Database.Database,
  eventType: string,
  summary: string,
  nowIso: string,
  actor?: LicenseAuditActor,
  metadata?: Record<string, unknown>,
): void {
  if (db.readonly) return;
  appendAuditEvent(db, {
    eventType,
    actorUserId: actor?.userId ?? null,
    actorRole: actor?.role ?? null,
    deviceId: actor?.deviceId ?? null,
    entityType: 'license_state',
    entityId: 'active',
    summary,
    metadata,
    createdAt: nowIso,
  });
}

const toMs = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
};

const maxMs = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : a >= b ? a : b;

export function isTrialAnchorConsumed(dpapiAnchors: LicenseAnchorsStore | null): boolean {
  if (!dpapiAnchors) return false;
  try {
    return dpapiAnchors.readTrialAnchor() !== null;
  } catch (err) {
    return err instanceof DpapiStoreError && err.code === 'VMK_CORRUPTED';
  }
}

export function syncMonotonicClockAnchors(params: {
  db: Database.Database;
  dpapiAnchors: LicenseAnchorsStore | null;
  row: LicenseStateDbRow | undefined;
  nowMs: number;
  nowIso: string;
  toleranceMs: number;
  allowPersist: boolean;
}): { maxAnchorMs: number | null; clockTamperDetected: boolean } {
  const { db, dpapiAnchors, row, nowMs, nowIso, toleranceMs, allowPersist } = params;
  const dbAnchorMs = toMs(row?.last_seen_monotonic_utc);
  let dpapiAnchorMs: number | null = null;
  let dpapiCorrupted = false;
  if (dpapiAnchors) {
    try {
      dpapiAnchorMs = toMs(dpapiAnchors.readClockAnchor()?.lastSeenMonotonicUtc);
    } catch (err) {
      dpapiCorrupted = err instanceof DpapiStoreError && err.code === 'VMK_CORRUPTED';
    }
  }
  const maxAnchorMs = maxMs(dbAnchorMs, dpapiAnchorMs);
  const clockTamperDetected =
    dpapiCorrupted || (maxAnchorMs !== null && nowMs < maxAnchorMs - toleranceMs);

  if (!clockTamperDetected && allowPersist) {
    const nextMs = maxMs(nowMs, maxAnchorMs) ?? nowMs;
    const nextIso = nextMs === nowMs ? nowIso : new Date(nextMs).toISOString();
    if (dpapiAnchors && (dpapiAnchorMs === null || nextMs > dpapiAnchorMs)) {
      dpapiAnchors.writeClockAnchor({ lastSeenMonotonicUtc: nextIso });
    }
    if (row && (dbAnchorMs === null || nextMs > dbAnchorMs)) {
      updateMonotonicClockColumn(db, nextIso);
    }
  }
  return { maxAnchorMs, clockTamperDetected };
}
