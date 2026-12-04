import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import {
  LICENSE_FEATURE_KEYS,
  OFFICIAL_PORTALS_CATALOG,
  PortalDefinitionConfigSchema,
} from '@contabcore/shared';
import { afterEach, describe, expect, it } from 'vitest';
import {
  closeDatabaseCleanly,
  openDatabase,
  runImmediateTransaction,
} from '../../apps/desktop/src/server/db/connection';
import {
  MigrationError,
  initializeServerDatabase,
  resolveMigrationsDir,
  runMigrations,
} from '../../apps/desktop/src/server/db/migrator';
import {
  PORTAL_SEED_CONFIG_VERSION,
  seedInitialCatalogs,
} from '../../apps/desktop/src/server/db/portal-seed';
import { PilotOpenLicenseProvider } from '../../apps/desktop/src/server/licensing/pilot-open-provider';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const NOW_ISO = '2026-11-29T12:00:00.000Z';

function insertClient(
  db: Database.Database,
  id: string,
  ruc: string | null,
  razonSocial: string,
  lifecycleStatus: string,
  posibleRetorno = 0,
  regimen = 'RMT',
): void {
  db.prepare(
    `
    INSERT INTO clients (
      id, ruc, razon_social, lifecycle_status, posible_retorno, regimen, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(id, ruc, razonSocial, lifecycleStatus, posibleRetorno, regimen, NOW_ISO, NOW_ISO);
}

function insertUser(
  db: Database.Database,
  id: string,
  username: string,
  role: string,
  canViewSecretsDirect: number,
  secretScope: string,
  offlineCachePolicy: string,
): void {
  db.prepare(
    `
    INSERT INTO users (
      id, username, full_name, role, password_hash,
      can_view_secrets_direct, secret_scope, offline_cache_policy, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'scrypt:hash', ?, ?, ?, ?, ?)
  `,
  ).run(
    id,
    username,
    `Usuario ${username}`,
    role,
    canViewSecretsDirect,
    secretScope,
    offlineCachePolicy,
    NOW_ISO,
    NOW_ISO,
  );
}

describe('001_init.sql constraints, migrator, 18 portals seed and PilotOpenLicenseProvider', () => {
  const workspaces: TempWorkspaceHandle[] = [];
  const openDbs: Database.Database[] = [];

  afterEach(() => {
    while (openDbs.length > 0) {
      const db = openDbs.pop();
      if (db) closeDatabaseCleanly(db);
    }
    while (workspaces.length > 0) workspaces.pop()?.cleanup();
  });

  async function setupInitializedDb(prefix = 'f1s1-schema-') {
    const ws = createTempWorkspace(prefix);
    workspaces.push(ws);
    const dbPath = ws.resolvePath('data', 'contabcore.sqlite');
    const result = await initializeServerDatabase({ dbPath, nowIso: NOW_ISO });
    openDbs.push(result.db);
    return { ws, dbPath, ...result };
  }

  it('crea exactamente 29 tablas de usuario, 2 triggers e integrity_check ok', async () => {
    const { db, appliedMigrations, seededPortalsCount, totalPortalsCount } =
      await setupInitializedDb();
    expect(appliedMigrations).toHaveLength(3);
    expect(appliedMigrations.map((m) => m.version)).toEqual(['001', '002', '003']);
    for (const mig of appliedMigrations) {
      expect(mig.checksumSha256).toMatch(/^[a-f0-9]{64}$/);
    }
    const persistedMigs = db
      .prepare('SELECT version, checksum_sha256 FROM schema_migrations ORDER BY version ASC')
      .all() as Array<{ version: string; checksum_sha256: string }>;
    expect(persistedMigs).toEqual(
      appliedMigrations.map((m) => ({ version: m.version, checksum_sha256: m.checksumSha256 })),
    );
    expect(seededPortalsCount).toBe(18);
    expect(totalPortalsCount).toBe(18);

    const userTables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all() as { name: string }[];
    expect(userTables).toHaveLength(29);

    const triggers = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name")
      .all() as { name: string }[];
    expect(triggers.map((t) => t.name)).toEqual([
      'trg_audit_logs_prevent_delete',
      'trg_audit_logs_prevent_update',
    ]);
    expect(String(db.pragma('journal_mode', { simple: true })).toLowerCase()).toBe('wal');
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
  });

  it('mantiene idempotencia en migraciones/semilla y cero clientes o usuarios ficticios (RN-02)', async () => {
    const { db } = await setupInitializedDb('f1s1-idempotent-');
    const secondMigration = await runMigrations(db);
    expect(secondMigration.appliedMigrations).toEqual([]);
    expect(secondMigration.totalAppliedCount).toBe(3);

    const secondSeed = seedInitialCatalogs(db, { nowIso: NOW_ISO });
    expect(secondSeed).toEqual({
      insertedPortalsCount: 0,
      totalPortalsCount: 18,
      licenseInitialized: false,
    });

    expect(
      (db.prepare('SELECT COUNT(*) AS c FROM portal_definitions').get() as { c: number }).c,
    ).toBe(18);
    expect((db.prepare('SELECT COUNT(*) AS c FROM clients').get() as { c: number }).c).toBe(0);
    expect((db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c).toBe(0);
    expect(db.prepare("SELECT id, mode FROM license_state WHERE id = 'active'").get()).toEqual({
      id: 'active',
      mode: 'PILOT_OPEN',
    });
  });

  it('detecta manipulacion de checksum SHA-256 y crea respaldo PRE_MIGRATION al aplicar nueva migracion', async () => {
    const ws = createTempWorkspace('f1s1-checksum-');
    workspaces.push(ws);
    const customDir = ws.resolvePath('migrations');
    const backupDir = ws.resolvePath('backups');
    fs.mkdirSync(customDir, { recursive: true });

    const tempInitPath = path.join(customDir, '001_init.sql');
    fs.copyFileSync(path.join(resolveMigrationsDir(), '001_init.sql'), tempInitPath);

    const db = openDatabase(ws.resolvePath('data', 'contabcore.sqlite'));
    openDbs.push(db);

    const firstRun = await runMigrations(db, { migrationsDir: customDir, backupDir });
    expect(firstRun.appliedMigrations).toHaveLength(1);
    expect(firstRun.preMigrationBackupPath).toBeNull();

    fs.writeFileSync(
      path.join(customDir, '002_probe_index.sql'),
      'CREATE INDEX IF NOT EXISTS idx_clients_source_sheet ON clients(source_sheet);\n',
      'utf8',
    );
    const secondRun = await runMigrations(db, { migrationsDir: customDir, backupDir });
    expect(secondRun.appliedMigrations.map((m) => m.version)).toEqual(['002']);
    expect(secondRun.preMigrationBackupPath).not.toBeNull();
    expect(fs.existsSync(secondRun.preMigrationBackupPath ?? '')).toBe(true);

    fs.appendFileSync(tempInitPath, '\n-- tampered\n', 'utf8');
    await expect(runMigrations(db, { migrationsDir: customDir, backupDir })).rejects.toThrowError(
      MigrationError,
    );
    await expect(runMigrations(db, { migrationsDir: customDir, backupDir })).rejects.toThrow(
      /MIGRATION_CHECKSUM_MISMATCH/,
    );
  });

  it('aplica CHECK Modulo 11, ultimo_digito STORED, unicidad parcial RUC y posible_retorno en clients', async () => {
    const { db } = await setupInitializedDb('f1s1-clients-');

    insertClient(db, 'cli-001', '20600000013', 'Comercial Piura Norte SAC', 'ACTIVO');
    expect(db.prepare("SELECT ruc, ultimo_digito FROM clients WHERE id = 'cli-001'").get()).toEqual(
      {
        ruc: '20600000013',
        ultimo_digito: 3,
      },
    );
    expect(() =>
      db.prepare("UPDATE clients SET ultimo_digito = 9 WHERE id = 'cli-001'").run(),
    ).toThrow(/cannot UPDATE generated column|generated column/i);

    expect(() =>
      insertClient(db, 'cli-bad', '20600000014', 'RUC Invalido SAC', 'ACTIVO', 0, 'RG'),
    ).toThrow(/CHECK constraint failed/i);
    expect(() => insertClient(db, 'cli-dup', '20600000013', 'Duplicada SAC', 'ACTIVO')).toThrow(
      /UNIQUE constraint failed/i,
    );

    insertClient(db, 'cli-tram-1', null, 'En Tramite Uno EIRL', 'EN_TRAMITE', 0, 'RUS');
    insertClient(db, 'cli-tram-2', null, 'En Tramite Dos EIRL', 'EN_TRAMITE', 0, 'RE');
    expect(
      (db.prepare('SELECT COUNT(*) AS c FROM clients WHERE ruc IS NULL').get() as { c: number }).c,
    ).toBe(2);

    insertClient(
      db,
      'cli-susp',
      '20100070970',
      'Servicios Temporales SRL',
      'SUSPENDIDO_TEMPORAL',
      1,
    );
    expect(() => insertClient(db, 'cli-act-ret', null, 'Activo Retorno', 'ACTIVO', 1)).toThrow(
      /CHECK constraint failed/i,
    );
    expect(() =>
      insertClient(db, 'cli-baja-ret', null, 'Baja Retorno', 'BAJA_DEFINITIVA', 1, 'SIN_REGIMEN'),
    ).toThrow(/CHECK constraint failed/i);
  });

  it('impone politicas de seguridad por rol en users y triggers append-only en audit_logs', async () => {
    const { db } = await setupInitializedDb('f1s1-users-audit-');

    insertUser(db, 'usr-ok', 'worker1', 'ACCOUNTANT_WORKER', 0, 'NONE', 'DIRECTORY_ONLY');
    expect(() =>
      insertUser(db, 'usr-w1', 'worker_b1', 'ACCOUNTANT_WORKER', 1, 'ASSIGNED', 'DIRECTORY_ONLY'),
    ).toThrow(/CHECK constraint failed/i);
    expect(() =>
      insertUser(db, 'usr-w2', 'worker_b2', 'ACCOUNTANT_WORKER', 0, 'NONE', 'FULL_READONLY'),
    ).toThrow(/CHECK constraint failed/i);
    expect(() =>
      insertUser(db, 'usr-t1', 'tech_b1', 'TECH_SUPPORT', 0, 'NONE', 'DIRECTORY_ONLY'),
    ).toThrow(/CHECK constraint failed/i);
    expect(() =>
      insertUser(db, 'usr-t2', 'tech_b2', 'TECH_SUPPORT', 0, 'ASSIGNED', 'DISABLED'),
    ).toThrow(/CHECK constraint failed/i);

    runImmediateTransaction(db, () => {
      db.prepare(
        `
        INSERT INTO audit_logs (
          id, event_type, actor_user_id, actor_role, entity_type, entity_id,
          summary, metadata_json, prev_hash, entry_hash, created_at
        ) VALUES ('aud-001', 'SYSTEM_INIT', 'usr-ok', 'ACCOUNTANT_WORKER', 'system', 'init', 'Asiento inicial', '{}', ?, ?, ?)
      `,
      ).run('0'.repeat(64), 'a'.repeat(64), NOW_ISO);
    });

    expect(() =>
      db.prepare("UPDATE audit_logs SET summary = 'alterado' WHERE id = 'aud-001'").run(),
    ).toThrow(/AUDIT_LOGS_APPEND_ONLY_UPDATE_FORBIDDEN/);
    expect(() => db.prepare("DELETE FROM audit_logs WHERE id = 'aud-001'").run()).toThrow(
      /AUDIT_LOGS_APPEND_ONLY_DELETE_FORBIDDEN/,
    );
  });

  it('valida los 18 portales semilla contra OFFICIAL_PORTALS_CATALOG y opera PilotOpenLicenseProvider', async () => {
    const { db } = await setupInitializedDb('f1s1-portals-lic-');
    interface PortalRow {
      portal_code: string;
      display_name: string;
      category: string;
      launch_url: string;
      requires_credentials: number;
      credential_kind: string;
      selectors_json: string;
      config_version: string;
      sort_order: number;
    }

    const rows = db
      .prepare('SELECT * FROM portal_definitions ORDER BY sort_order ASC')
      .all() as PortalRow[];
    expect(rows).toHaveLength(18);

    for (let idx = 0; idx < OFFICIAL_PORTALS_CATALOG.length; idx++) {
      const cat = OFFICIAL_PORTALS_CATALOG[idx]!;
      const row = rows[idx]!;
      expect(row.portal_code).toBe(cat.portalCode);
      expect(row.display_name).toBe(cat.displayName);
      expect(row.category).toBe(cat.category);
      expect(row.credential_kind).toBe(cat.credentialKind);
      expect(row.requires_credentials).toBe(cat.requiresCredentials ? 1 : 0);
      expect(row.sort_order).toBe(cat.sortOrder);
      expect(row.config_version).toBe(PORTAL_SEED_CONFIG_VERSION);

      const validation = PortalDefinitionConfigSchema.safeParse({
        portalCode: row.portal_code,
        displayName: row.display_name,
        category: row.category,
        credentialKind: row.credential_kind,
        vaultCode: cat.primaryVaultCode,
        alternativeVaultCode: cat.alternativeVaultCode,
        launchUrl: row.launch_url,
        ...(JSON.parse(row.selectors_json) as Record<string, unknown>),
      });
      expect(validation.success).toBe(true);
    }

    const provider = new PilotOpenLicenseProvider(db);
    const status = provider.getStatus();
    expect(status.mode).toBe('PILOT_OPEN');
    expect(status.lifecycleState).toBe('PILOT_OPEN');
    expect(status.planTier).toBe('PILOT_OPEN');
    expect(status.billingCycle).toBe('PILOT');
    expect(status.clockTamperDetected).toBe(false);
    expect(status.hardwareMismatchWarning).toBe(false);

    for (const key of LICENSE_FEATURE_KEYS) {
      expect(status.features[key]).toBe(true);
      expect(provider.hasFeature(key)).toBe(true);
    }
    expect(provider.getNodeLimit()).toEqual({ maxPairedDevices: 25, maxActiveUsers: 25 });
    expect(provider.canPairNewDevice(5)).toEqual({
      allowed: true,
      currentCount: 5,
      maxAllowed: 25,
    });
    expect(provider.canPairNewDevice(25).allowed).toBe(false);
    expect(provider.isGraceOrReadOnly()).toEqual({
      isGrace: false,
      isReadOnly: false,
      graceDaysRemaining: 0,
    });

    const actResult = await provider.activateLicense('dummy.lic');
    expect(actResult.success).toBe(false);
    expect(actResult.status.mode).toBe('PILOT_OPEN');
    expect(actResult.message).toContain('PILOT_OPEN');

    const trialResult = await provider.startTrialIfEligible();
    expect(trialResult.success).toBe(false);
    expect(trialResult.status.mode).toBe('PILOT_OPEN');
    expect(trialResult.message).toContain('PILOT_OPEN');
  });
});
