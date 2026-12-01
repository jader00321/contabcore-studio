import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { computeSoftHardwareFingerprint } from '../../apps/desktop/src/main/security/dpapi-license-anchors';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import { closeDatabaseCleanly, openDatabase } from '../../apps/desktop/src/server/db/connection';
import {
  initializeServerDatabase,
  resolveMigrationsDir,
  runMigrations,
} from '../../apps/desktop/src/server/db/migrator';
import { Ed25519OfflineLicenseProvider } from '../../apps/desktop/src/server/licensing/ed25519-offline-provider';
import {
  getDefaultFeaturesForPlan,
  signLicensePayload,
} from '../../apps/desktop/src/server/licensing/license-crypto';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const NOW_ISO = '2026-11-30T12:00:00.000Z';

function buildSignedLic(
  privKey: crypto.KeyObject,
  overrides?: Partial<Parameters<typeof signLicensePayload>[0]>,
) {
  return signLicensePayload(
    {
      schemaVersion: 1,
      licenseId: crypto.randomUUID(),
      planTier: 'ESTUDIO_PRO',
      studioName: 'Estudio Contable Noroeste SAC',
      studioRuc: '20600000013',
      maxPairedDevices: 12,
      maxActiveUsers: 15,
      billingCycle: 'ANNUAL',
      issuedAt: '2026-11-28T15:00:00.000Z',
      expiresAt: '2027-11-28T23:59:59.000Z',
      graceDays: 7,
      serverHardwareBinding: {
        mode: 'OPTIONAL',
        allowDisasterRecoveryGraceHours: 168,
      },
      features: getDefaultFeaturesForPlan('ESTUDIO_PRO'),
      ...overrides,
    },
    privKey,
  );
}

function reorderObjectDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reorderObjectDeep);
  if (value !== null && typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(rec).reverse()) {
      out[k] = reorderObjectDeep(rec[k]);
    }
    return out;
  }
  return value;
}

describe('F4-S1 Criptografia Ed25519, migracion 002 y vinculacion SOFT_BIND 168h', () => {
  const workspaces: TempWorkspaceHandle[] = [];
  const openDbs: Database.Database[] = [];

  afterEach(() => {
    while (openDbs.length > 0) {
      const db = openDbs.pop();
      if (db) closeDatabaseCleanly(db);
    }
    while (workspaces.length > 0) workspaces.pop()?.cleanup();
  });

  it('ejecuta 002_commercial_branding.sql tras 001_init.sql con respaldo PRE_MIGRATION previo', async () => {
    const ws = createTempWorkspace('f4s1-mig002-');
    workspaces.push(ws);
    const customDir = ws.resolvePath('migrations');
    const backupDir = ws.resolvePath('backups');
    fs.mkdirSync(customDir, { recursive: true });
    const realMigrationsDir = resolveMigrationsDir();
    fs.copyFileSync(
      path.join(realMigrationsDir, '001_init.sql'),
      path.join(customDir, '001_init.sql'),
    );

    const db = openDatabase(ws.resolvePath('data', 'contabcore.sqlite'));
    openDbs.push(db);

    const run1 = await runMigrations(db, { migrationsDir: customDir, backupDir, nowIso: NOW_ISO });
    expect(run1.appliedMigrations.map((m) => m.version)).toEqual(['001']);
    expect(run1.preMigrationBackupPath).toBeNull();

    fs.copyFileSync(
      path.join(realMigrationsDir, '002_commercial_branding.sql'),
      path.join(customDir, '002_commercial_branding.sql'),
    );
    const run2 = await runMigrations(db, { migrationsDir: customDir, backupDir, nowIso: NOW_ISO });
    expect(run2.appliedMigrations.map((m) => m.version)).toEqual(['002']);
    expect(run2.preMigrationBackupPath).not.toBeNull();
    expect(fs.existsSync(run2.preMigrationBackupPath!)).toBe(true);
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');

    const studioCols = (
      db.prepare('PRAGMA table_info(studio_settings)').all() as Array<{ name: string }>
    ).map((c) => c.name);
    expect(studioCols).toContain('brand_accent_hex');
    const licCols = (
      db.prepare('PRAGMA table_info(license_state)').all() as Array<{ name: string }>
    ).map((c) => c.name);
    for (const col of [
      'commercial_lifecycle_state',
      'plan_tier',
      'billing_cycle',
      'grace_days',
      'grace_started_at',
      'last_seen_monotonic_utc',
      'trial_started_at',
      'trial_expires_at',
      'server_hardware_fingerprint',
      'raw_license_payload_json',
    ]) {
      expect(licCols).toContain(col);
    }
  });

  it('valida firma Ed25519 invariante a formato JSON y rechaza manipulacion de 1 bit', async () => {
    const ws = createTempWorkspace('f4s1-ed25519-');
    workspaces.push(ws);
    const { db } = await initializeServerDatabase({
      dbPath: ws.resolvePath('data', 'contabcore.sqlite'),
      nowIso: NOW_ISO,
    });
    openDbs.push(db);

    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const provider = new Ed25519OfflineLicenseProvider(db, {
      vendorPublicKeySpkiPem: pubPem,
      nowProvider: () => new Date(NOW_ISO),
    });

    const signed = buildSignedLic(privateKey);
    const reorderedLicText = `${JSON.stringify(reorderObjectDeep(signed), null, 4)}\n  \n`;
    const licPath = ws.writeFile('licenses/estudio.lic', reorderedLicText);

    const okRes = await provider.activateLicense(licPath);
    expect(okRes.success).toBe(true);
    expect(okRes.status.mode).toBe('COMMERCIAL_SIGNED');
    expect(okRes.status.lifecycleState).toBe('ACTIVE');
    expect(okRes.status.planTier).toBe('ESTUDIO_PRO');
    expect(provider.getNodeLimit()).toEqual({ maxPairedDevices: 12, maxActiveUsers: 15 });

    const mutations = [
      { ...signed, maxPairedDevices: 25 },
      { ...signed, expiresAt: '2030-11-28T23:59:59.000Z' },
      { ...signed, planTier: 'CORPORATIVA' as const },
      { ...signed, features: { ...signed.features, executiveReports: true } },
    ];
    for (const tampered of mutations) {
      const res = await provider.activateLicense(JSON.stringify(tampered));
      expect(res.success).toBe(false);
      expect(res.errorCode).toBe('INVALID_SIGNATURE');
    }

    const rejectedLogs = db
      .prepare(
        "SELECT COUNT(*) AS c FROM audit_logs WHERE event_type = 'LICENSE_ACTIVATION_REJECTED'",
      )
      .get() as { c: number };
    expect(rejectedLogs.c).toBe(4);
    expect(verifyAuditChain(db).valid).toBe(true);
  });

  it('permite operacion durante 168 h con hardwareMismatchWarning bajo SOFT_BIND y mantiene FUNDADOR perpetuo', async () => {
    const ws = createTempWorkspace('f4s1-softbind-');
    workspaces.push(ws);
    const { db } = await initializeServerDatabase({
      dbPath: ws.resolvePath('data', 'contabcore.sqlite'),
      nowIso: NOW_ISO,
    });
    openDbs.push(db);

    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const fpOrig = computeSoftHardwareFingerprint({
      machineGuid: 'PC-PIURA-01',
      motherboardSerial: 'MB-001',
    });
    const fpDisaster = computeSoftHardwareFingerprint({
      machineGuid: 'PC-PIURA-REEMPLAZO',
      motherboardSerial: 'MB-999',
    });

    let nowMs = Date.parse(NOW_ISO);
    const provider = new Ed25519OfflineLicenseProvider(db, {
      vendorPublicKeySpkiPem: pubPem,
      hardwareFingerprint: fpDisaster,
      nowProvider: () => new Date(nowMs),
    });

    const softBindLic = buildSignedLic(privateKey, {
      serverHardwareBinding: {
        mode: 'SOFT_BIND',
        machineFingerprintSha256: fpOrig,
        allowDisasterRecoveryGraceHours: 168,
      },
    });
    const act = await provider.activateLicense(JSON.stringify(softBindLic));
    expect(act.success).toBe(true);
    expect(act.status.hardwareMismatchWarning).toBe(true);
    expect(act.status.lifecycleState).toBe('ACTIVE');

    nowMs += 167 * 3_600_000;
    const withinWindow = provider.getStatus();
    expect(withinWindow.hardwareMismatchWarning).toBe(true);
    expect(withinWindow.lifecycleState).toBe('ACTIVE');
    expect(provider.isGraceOrReadOnly().isReadOnly).toBe(false);
    expect(provider.hasFeature('lanSync')).toBe(true);

    nowMs += 2 * 3_600_000;
    const afterWindow = provider.getStatus();
    expect(afterWindow.hardwareMismatchWarning).toBe(true);
    expect(afterWindow.lifecycleState).toBe('EXPIRED_READONLY');
    expect(provider.isGraceOrReadOnly().isReadOnly).toBe(true);

    const founderLic = buildSignedLic(privateKey, {
      planTier: 'FUNDADOR',
      billingCycle: 'PERPETUAL',
      expiresAt: null,
      maxPairedDevices: 25,
      maxActiveUsers: 25,
      features: getDefaultFeaturesForPlan('FUNDADOR'),
    });
    const founderAct = await provider.activateLicense(JSON.stringify(founderLic));
    expect(founderAct.success).toBe(true);
    nowMs += 1000 * 24 * 3_600_000;
    const perpetualStatus = provider.getStatus();
    expect(perpetualStatus.lifecycleState).toBe('ACTIVE');
    expect(perpetualStatus.daysRemaining).toBeNull();
  });
});
