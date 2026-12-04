import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isValidRucMod11 } from '@contabcore/shared';
import Database from 'better-sqlite3';
import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { closeDatabaseCleanly, openDatabase } from '../../apps/desktop/src/server/db/connection';
import { runMigrations } from '../../apps/desktop/src/server/db/migrator';
import { Ed25519OfflineLicenseProvider } from '../../apps/desktop/src/server/licensing/ed25519-offline-provider';
import { PilotOpenLicenseProvider } from '../../apps/desktop/src/server/licensing/pilot-open-provider';
import {
  createLicenseProvider,
  LicenseProviderFactoryError,
  resolveLicenseMode,
} from '../../apps/desktop/src/server/licensing/provider-factory';
import { isBlockedProdInput } from '../../apps/desktop/src/main/windows/window-hardening';
import { resolveCommercialPublicKeyForBuild } from '../../scripts/build-release.mjs';
import { runDevSeed } from '../../scripts/seed-dev';
import {
  auditBakedLicenseInMainBundle,
  auditBuildOutputDirectory,
  auditPackagingConfig,
  REQUIRED_PACKAGING_EXCLUSIONS,
} from '../../scripts/verify-build-hygiene.mjs';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';
import { memDpapiBackend, runPilotToFundadorUpgradeFlow } from './package-hygiene-fixtures';

let workspace: TempWorkspaceHandle;
const openDbs: Database.Database[] = [];
const openServers: EmbeddedServerHandle[] = [];
const extraWorkspaces: TempWorkspaceHandle[] = [];

describe('F1-S9 & F4-S3 Higiene Dual, Provider Factory y Upgrade FUNDADOR', () => {
  beforeEach(() => {
    workspace = createTempWorkspace('contabcore-hygiene-');
  });

  afterEach(async () => {
    while (openServers.length > 0) await openServers.pop()!.stop();
    while (openDbs.length > 0) closeDatabaseCleanly(openDbs.pop()!);
    workspace.cleanup();
    while (extraWorkspaces.length > 0) extraWorkspaces.pop()!.cleanup();
  });

  it('valida electron-builder.yml real con exclusiones de seguridad y npmRebuild: false', () => {
    const ymlContent = fs.readFileSync(path.resolve(process.cwd(), 'electron-builder.yml'), 'utf8');
    const report = auditPackagingConfig(ymlContent);
    expect(report.passed).toBe(true);
    expect(report.missingExclusions).toHaveLength(0);
    expect(report.missingRebuildFalse).toBe(false);
    expect(ymlContent).toContain('signExecutable: false');
    expect(ymlContent).not.toContain('signAndEditExecutable: false');
    expect(ymlContent).toContain('icon: build/icon.ico');
    expect(ymlContent).toContain('installerIcon: build/icon.ico');
    expect(ymlContent).toContain('uninstallerIcon: build/icon.ico');
    for (const pat of REQUIRED_PACKAGING_EXCLUSIONS) expect(ymlContent).toContain(pat);

    const bad = auditPackagingConfig('appId: test\nnpmRebuild: true\nfiles:\n  - "out/**/*"\n');
    expect(bad.passed).toBe(false);
    expect(bad.missingRebuildFalse).toBe(true);
    expect(bad.missingExclusions.length).toBeGreaterThan(0);
  });

  it('aprueba arbol compilado limpio con 001+002+003 y rechaza residuos prohibidos', () => {
    workspace.writeFile('clean-out/main/index.js', 'console.log("ok");\n');
    workspace.writeFile('clean-out/main/migrations/001_init.sql', 'SELECT 1;\n');
    workspace.writeFile('clean-out/main/migrations/002_commercial_branding.sql', 'SELECT 2;\n');
    workspace.writeFile('clean-out/main/migrations/003_worker_portfolio_scope.sql', 'SELECT 3;\n');
    workspace.writeFile('clean-out/renderer/index.html', '<html></html>\n');
    const okRep = auditBuildOutputDirectory(workspace.resolvePath('clean-out'));
    expect(okRep.passed).toBe(true);
    expect(okRep.hasMigration001).toBe(true);
    expect(okRep.hasMigration002).toBe(true);
    expect(okRep.hasMigration003).toBe(true);

    workspace.writeFile('missing-sql/main/index.js', 'console.log("ok");\n');
    expect(auditBuildOutputDirectory(workspace.resolvePath('missing-sql')).passed).toBe(false);

    [
      'seed-dev.ts',
      'clientes.xlsx',
      'contabcore.sqlite',
      '.env',
      'vendor.key',
      'datos_prueba_anonimizados/x.txt',
    ].forEach((rel, idx) => {
      const base = `dirty-${idx}`;
      workspace.writeFile(`${base}/main/migrations/001_init.sql`, 'SELECT 1;\n');
      workspace.writeFile(`${base}/main/migrations/002_commercial_branding.sql`, 'SELECT 2;\n');
      workspace.writeFile(`${base}/main/migrations/003_worker_portfolio_scope.sql`, 'SELECT 3;\n');
      workspace.writeFile(`${base}/${rel}`, 'prohibido\n');
      expect(auditBuildOutputDirectory(workspace.resolvePath(base)).passed).toBe(false);
    });
  });

  it('ejecuta runDevSeed en os.tmpdir con 25 empresas, 5 roles, 0 secretos en claro y Excel 3 hojas', async () => {
    const dbPath = workspace.resolvePath('seed-out', 'dev-sandbox.sqlite');
    const summary = await runDevSeed({ outputDir: workspace.resolvePath('seed-out'), dbPath });
    expect(summary.clientsCount).toBe(25);
    expect(summary.usersCount).toBe(5);
    expect(summary.vaultEntriesCount).toBe(15);

    const db = new Database(dbPath, { readonly: true });
    try {
      const users = db.prepare('SELECT role FROM users').all() as Array<{ role: string }>;
      expect(users.map((u) => u.role).sort()).toEqual([
        'ACCOUNTANT_WORKER',
        'OPERATIONAL_ADMIN',
        'SUPERADMIN',
        'TECH_SUPPORT',
        'TRUSTED_REMOTE_ADMIN',
      ]);
      const clients = db.prepare('SELECT ruc, ultimo_digito FROM clients').all() as Array<{
        ruc: string | null;
        ultimo_digito: number | null;
      }>;
      expect(clients).toHaveLength(25);
      expect(clients.filter((c) => c.ruc !== null).every((c) => isValidRucMod11(c.ruc!))).toBe(
        true,
      );
      expect(new Set(clients.map((c) => c.ultimo_digito).filter((d) => d !== null)).size).toBe(10);
    } finally {
      db.close();
    }
    const raw = fs.readFileSync(dbPath).toString('latin1');
    for (const secret of summary.syntheticSecrets) expect(raw).not.toContain(secret);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(summary.excelPath);
    expect(wb.worksheets.map((s) => s.name)).toEqual(['CLAVE 26', 'EN TRAMITE', 'RTA 4TA']);
  });

  it('bloquea keygen, .enc.json, ledger, .pem, BEGIN PRIVATE KEY y exige SHA-256 real de 001+002+003', () => {
    const srcMig = path.resolve(process.cwd(), 'apps/desktop/src/server/db/migrations');
    const mkClean = (name: string) => {
      workspace.writeFile(`${name}/main/index.js`, 'console.log("safe");\n');
      workspace.writeFile(
        `${name}/migrations/001_init.sql`,
        fs.readFileSync(path.join(srcMig, '001_init.sql'), 'utf8'),
      );
      workspace.writeFile(
        `${name}/migrations/002_commercial_branding.sql`,
        fs.readFileSync(path.join(srcMig, '002_commercial_branding.sql'), 'utf8'),
      );
      workspace.writeFile(
        `${name}/migrations/003_worker_portfolio_scope.sql`,
        fs.readFileSync(path.join(srcMig, '003_worker_portfolio_scope.sql'), 'utf8'),
      );
      return workspace.resolvePath(name);
    };

    const okRep = auditBuildOutputDirectory(mkClean('valid-mig'), { sourceMigrationsDir: srcMig });
    expect(okRep.passed).toBe(true);
    expect(okRep.hasMigration003).toBe(true);
    expect(okRep.migrationsHashMatch).toBe(true);

    workspace.writeFile(
      'missing-002/migrations/001_init.sql',
      fs.readFileSync(path.join(srcMig, '001_init.sql'), 'utf8'),
    );
    expect(
      auditBuildOutputDirectory(workspace.resolvePath('missing-002'), {
        sourceMigrationsDir: srcMig,
      }).hasMigration002,
    ).toBe(false);

    workspace.writeFile(
      'missing-003/migrations/001_init.sql',
      fs.readFileSync(path.join(srcMig, '001_init.sql'), 'utf8'),
    );
    workspace.writeFile(
      'missing-003/migrations/002_commercial_branding.sql',
      fs.readFileSync(path.join(srcMig, '002_commercial_branding.sql'), 'utf8'),
    );
    const missing003Rep = auditBuildOutputDirectory(workspace.resolvePath('missing-003'), {
      sourceMigrationsDir: srcMig,
    });
    expect(missing003Rep.passed).toBe(false);
    expect(missing003Rep.hasMigration003).toBe(false);

    mkClean('bad-hash');
    workspace.writeFile('bad-hash/migrations/002_commercial_branding.sql', '-- altered\n');
    expect(
      auditBuildOutputDirectory(workspace.resolvePath('bad-hash'), { sourceMigrationsDir: srcMig })
        .migrationsHashMatch,
    ).toBe(false);

    for (const p of [
      'tools/license-keygen/index.ts',
      'keys/vendor-private.enc.json',
      'keys/issuer-ledger.jsonl',
      'vendor-public.pem',
    ]) {
      const dirName = `leak-${p.replaceAll('/', '_')}`;
      mkClean(dirName);
      workspace.writeFile(`${dirName}/${p}`, 'forbidden\n');
      expect(
        auditBuildOutputDirectory(workspace.resolvePath(dirName), { sourceMigrationsDir: srcMig })
          .passed,
      ).toBe(false);
    }
    for (const tok of [
      '-----BEGIN PRIVATE KEY-----',
      '-----BEGIN ENCRYPTED PRIVATE KEY-----',
      'tools/license-keygen',
      'seed-dev.ts',
    ]) {
      const dirName = `txt-${Buffer.from(tok).toString('hex').slice(0, 8)}`;
      mkClean(dirName);
      workspace.writeFile(`${dirName}/main/leak.js`, `const x = "${tok}";\n`);
      const r = auditBuildOutputDirectory(workspace.resolvePath(dirName), {
        sourceMigrationsDir: srcMig,
      });
      expect(r.passed).toBe(false);
      expect(r.contentLeakFiles.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('selecciona deterministicamente PILOT_OPEN vs COMMERCIAL_SIGNED y rechaza llaves privadas o modos invalidos', async () => {
    const db = openDatabase(workspace.resolvePath('factory.sqlite'));
    openDbs.push(db);
    await runMigrations(db);

    expect(resolveLicenseMode(undefined)).toBe('PILOT_OPEN');
    expect(createLicenseProvider({ db })).toBeInstanceOf(PilotOpenLicenseProvider);

    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

    expect(
      createLicenseProvider({
        db,
        licenseMode: 'COMMERCIAL_SIGNED',
        vendorPublicKeySpkiPem: pubPem,
        dpapiBackend: memDpapiBackend,
        keysDir: workspace.resolvePath('k'),
      }),
    ).toBeInstanceOf(Ed25519OfflineLicenseProvider);
    expect(() => resolveLicenseMode('OPEN_BACKDOOR')).toThrow(LicenseProviderFactoryError);
    expect(() => createLicenseProvider({ db, licenseMode: 'INVALID' })).toThrow(
      'INVALID_LICENSE_MODE',
    );
    expect(() => createLicenseProvider({ db, licenseMode: 'COMMERCIAL_SIGNED' })).toThrow(
      LicenseProviderFactoryError,
    );
    expect(() =>
      createLicenseProvider({
        db,
        licenseMode: 'COMMERCIAL_SIGNED',
        vendorPublicKeySpkiPem: privPem,
      }),
    ).toThrow(LicenseProviderFactoryError);
  });

  it('completa implantacion < 30 min y upgrade Piloto -> FUNDADOR conservando clientes, boveda y auditoria', async () => {
    const wsKeys = createTempWorkspace('f4s3-keys-');
    const wsLic = createTempWorkspace('f4s3-lic-');
    extraWorkspaces.push(wsKeys, wsLic);
    await runPilotToFundadorUpgradeFlow(workspace, wsKeys, wsLic, openServers);
  });

  it('bloquea *.dpapi en empaquetado, valida SPKI comercial efimero vs --strict-vendor-key y precedencia de modo horneado', async () => {
    const srcMig = path.resolve(process.cwd(), 'apps/desktop/src/server/db/migrations');
    expect(REQUIRED_PACKAGING_EXCLUSIONS).toContain('!**/*.dpapi');

    workspace.writeFile('dpapi-leak/main/index.js', 'console.log("safe");\n');
    workspace.writeFile(
      'dpapi-leak/migrations/001_init.sql',
      fs.readFileSync(path.join(srcMig, '001_init.sql'), 'utf8'),
    );
    workspace.writeFile(
      'dpapi-leak/migrations/002_commercial_branding.sql',
      fs.readFileSync(path.join(srcMig, '002_commercial_branding.sql'), 'utf8'),
    );
    workspace.writeFile(
      'dpapi-leak/migrations/003_worker_portfolio_scope.sql',
      fs.readFileSync(path.join(srcMig, '003_worker_portfolio_scope.sql'), 'utf8'),
    );
    workspace.writeFile('dpapi-leak/keys/recovery_key.dpapi', 'sealed-bytes');
    const dpapiReport = auditBuildOutputDirectory(workspace.resolvePath('dpapi-leak'), {
      sourceMigrationsDir: srcMig,
    });
    expect(dpapiReport.passed).toBe(false);
    expect(dpapiReport.forbiddenFiles.some((f) => f.file.endsWith('.dpapi'))).toBe(true);

    // Resolucion de SPKI comercial
    const ephemeral = resolveCommercialPublicKeyForBuild({}, { strictVendorKey: false });
    expect(ephemeral.ephemeral).toBe(true);
    expect(ephemeral.publicKeyPem).toContain('BEGIN PUBLIC KEY');
    expect(ephemeral.publicKeyPem).not.toContain('PRIVATE KEY');

    expect(() => resolveCommercialPublicKeyForBuild({}, { strictVendorKey: true })).toThrow(
      /MISSING_VENDOR_PUBLIC_KEY/,
    );

    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    expect(() =>
      resolveCommercialPublicKeyForBuild({ CONTABCORE_VENDOR_PUBLIC_KEY_PEM: privPem }),
    ).toThrow(/FORBIDDEN_PRIVATE_KEY_INPUT/);

    const pubPath = workspace.resolvePath('vendor_spki.pem');
    fs.writeFileSync(pubPath, pubPem, 'utf8');
    const fromFile = resolveCommercialPublicKeyForBuild({
      CONTABCORE_VENDOR_PUBLIC_KEY_PATH: pubPath,
    });
    expect(fromFile.ephemeral).toBe(false);
    expect(fromFile.publicKeyPem).toContain('BEGIN PUBLIC KEY');

    // Auditoria del bundle out/main/index.js
    expect(auditBakedLicenseInMainBundle(`const m="PILOT_OPEN";`, 'PILOT_OPEN').passed).toBe(true);
    expect(auditBakedLicenseInMainBundle(`const m="PILOT_OPEN";`, 'COMMERCIAL_SIGNED').passed).toBe(
      false,
    );
    expect(
      auditBakedLicenseInMainBundle(
        `const m="COMMERCIAL_SIGNED";const k=${JSON.stringify(pubPem)};`,
        'COMMERCIAL_SIGNED',
      ).passed,
    ).toBe(true);
    expect(
      auditBakedLicenseInMainBundle(
        `const m="COMMERCIAL_SIGNED";const k=${JSON.stringify(privPem)};`,
        'COMMERCIAL_SIGNED',
      ).passed,
    ).toBe(false);

    // Precedencia: parametro explicito > constante horneada > process.env > PILOT_OPEN
    const db = openDatabase(workspace.resolvePath('baked-precedence.sqlite'));
    openDbs.push(db);
    await runMigrations(db);
    const g = globalThis as Record<string, unknown>;
    const prevEnvMode = process.env.CONTABCORE_LICENSE_MODE;
    try {
      g.__CONTABCORE_LICENSE_MODE__ = 'COMMERCIAL_SIGNED';
      g.__CONTABCORE_VENDOR_PUBLIC_KEY_PEM__ = pubPem;
      process.env.CONTABCORE_LICENSE_MODE = 'PILOT_OPEN';

      expect(resolveLicenseMode()).toBe('COMMERCIAL_SIGNED');
      expect(resolveLicenseMode('PILOT_OPEN')).toBe('PILOT_OPEN');
      expect(
        createLicenseProvider({
          db,
          dpapiBackend: memDpapiBackend,
          keysDir: workspace.resolvePath('k-baked'),
        }),
      ).toBeInstanceOf(Ed25519OfflineLicenseProvider);
    } finally {
      delete g.__CONTABCORE_LICENSE_MODE__;
      delete g.__CONTABCORE_VENDOR_PUBLIC_KEY_PEM__;
      if (prevEnvMode === undefined) delete process.env.CONTABCORE_LICENSE_MODE;
      else process.env.CONTABCORE_LICENSE_MODE = prevEnvMode;
    }
  });

  it('valida activos de icono propio (>= 256x256 PNG + ICO) y bloqueo DevTools/recarga en produccion', () => {
    const svgPath = path.resolve(process.cwd(), 'build', 'icon.svg');
    const pngPath = path.resolve(process.cwd(), 'build', 'icon.png');
    const icoPath = path.resolve(process.cwd(), 'build', 'icon.ico');
    expect(fs.existsSync(svgPath)).toBe(true);
    expect(fs.existsSync(pngPath)).toBe(true);
    expect(fs.existsSync(icoPath)).toBe(true);

    const pngBuf = fs.readFileSync(pngPath);
    expect(pngBuf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
    expect(pngBuf.readUInt32BE(16)).toBe(256);
    expect(pngBuf.readUInt32BE(20)).toBe(256);

    const icoBuf = fs.readFileSync(icoPath);
    expect(icoBuf.readUInt16LE(0)).toBe(0);
    expect(icoBuf.readUInt16LE(2)).toBe(1);
    const frameCount = icoBuf.readUInt16LE(4);
    expect(frameCount).toBeGreaterThanOrEqual(5);
    const frameSizes = Array.from({ length: frameCount }, (_, idx) => {
      const rawWidth = icoBuf.readUInt8(6 + idx * 16);
      return rawWidth === 0 ? 256 : rawWidth;
    });
    expect(frameSizes).toContain(256);
    expect(frameSizes).toContain(32);

    // En produccion empaquetada bloquea DevTools y recarga, pero permite Ctrl+Shift+R operativo
    expect(isBlockedProdInput({ type: 'keyDown', key: 'F12' }, true)).toBe(true);
    expect(isBlockedProdInput({ type: 'keyDown', key: 'F5' }, true)).toBe(true);
    expect(
      isBlockedProdInput({ type: 'keyDown', key: 'I', control: true, shift: true }, true),
    ).toBe(true);
    expect(isBlockedProdInput({ type: 'keyDown', key: 'I', meta: true, alt: true }, true)).toBe(
      true,
    );
    expect(isBlockedProdInput({ type: 'keyDown', key: 'r', control: true }, true)).toBe(true);
    expect(
      isBlockedProdInput({ type: 'keyDown', key: 'R', control: true, shift: true }, true),
    ).toBe(false);
    expect(isBlockedProdInput({ type: 'keyDown', key: 'k', control: true }, true)).toBe(false);
    expect(isBlockedProdInput({ type: 'keyDown', key: 'F12' }, false)).toBe(false);
  });
});
