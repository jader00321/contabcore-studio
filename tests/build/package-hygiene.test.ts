import fs from 'node:fs';
import path from 'node:path';
import { isValidRucMod11 } from '@contabcore/shared';
import Database from 'better-sqlite3';
import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runDevSeed } from '../../scripts/seed-dev';
import {
  auditBuildOutputDirectory,
  auditPackagingConfig,
  REQUIRED_PACKAGING_EXCLUSIONS,
} from '../../scripts/verify-build-hygiene.mjs';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

let workspace: TempWorkspaceHandle;

describe('F1-S9 Higiene de empaquetado dist:pilot y aislamiento de seed:dev', () => {
  beforeEach(() => {
    workspace = createTempWorkspace('contabcore-f1s9-');
  });

  afterEach(() => {
    workspace.cleanup();
  });

  it('valida electron-builder.yml real con exclusiones de seguridad y npmRebuild: false', () => {
    const ymlPath = path.resolve(process.cwd(), 'electron-builder.yml');
    const ymlContent = fs.readFileSync(ymlPath, 'utf8');
    const report = auditPackagingConfig(ymlContent);

    expect(report.passed).toBe(true);
    expect(report.missingExclusions).toHaveLength(0);
    expect(report.missingRebuildFalse).toBe(false);
    expect(ymlContent).toContain('signAndEditExecutable: false');
    for (const reqPattern of REQUIRED_PACKAGING_EXCLUSIONS) {
      expect(ymlContent).toContain(reqPattern);
    }

    const insecure = auditPackagingConfig(
      'appId: test\nnpmRebuild: true\nfiles:\n  - "out/**/*"\n',
    );
    expect(insecure.passed).toBe(false);
    expect(insecure.missingRebuildFalse).toBe(true);
    expect(insecure.missingExclusions.length).toBeGreaterThan(0);
  });

  it('aprueba arbol compilado limpio con 001_init.sql y rechaza 100% de residuos prohibidos', () => {
    const cleanDir = workspace.resolvePath('clean-out');
    workspace.writeFile('clean-out/main/index.js', 'console.log("ok");\n');
    workspace.writeFile('clean-out/main/migrations/001_init.sql', 'SELECT 1;\n');
    workspace.writeFile('clean-out/renderer/index.html', '<html></html>\n');

    const cleanReport = auditBuildOutputDirectory(cleanDir);
    expect(cleanReport.passed).toBe(true);
    expect(cleanReport.forbiddenFiles).toHaveLength(0);
    expect(cleanReport.hasMigration001).toBe(true);

    const noMigrationDir = workspace.resolvePath('missing-sql');
    workspace.writeFile('missing-sql/main/index.js', 'console.log("ok");\n');
    const noSqlReport = auditBuildOutputDirectory(noMigrationDir);
    expect(noSqlReport.passed).toBe(false);
    expect(noSqlReport.hasMigration001).toBe(false);

    const contaminatedSamples = [
      'seed-dev.ts',
      'clientes.xlsx',
      'contabcore.sqlite',
      '.env',
      'vendor.key',
      'datos_prueba_anonimizados/x.txt',
    ];
    contaminatedSamples.forEach((rel, idx) => {
      const base = `dirty-${idx}`;
      workspace.writeFile(`${base}/main/migrations/001_init.sql`, 'SELECT 1;\n');
      workspace.writeFile(`${base}/${rel}`, 'dato prohibido\n');
      const dirtyReport = auditBuildOutputDirectory(workspace.resolvePath(base));
      expect(dirtyReport.passed).toBe(false);
      expect(dirtyReport.forbiddenFiles.length).toBeGreaterThanOrEqual(1);
    });
  });

  it('ejecuta runDevSeed en os.tmpdir con 25 empresas validas, 5 roles, 0 secretos en claro y Excel 3 hojas', async () => {
    const outputDir = workspace.resolvePath('seed-out');
    const dbPath = workspace.resolvePath('seed-out', 'dev-sandbox.sqlite');
    const summary = await runDevSeed({ outputDir, dbPath });

    expect(summary.clientsCount).toBe(25);
    expect(summary.usersCount).toBe(5);
    expect(summary.vaultEntriesCount).toBe(15);
    expect(fs.existsSync(dbPath)).toBe(true);
    expect(fs.existsSync(summary.excelPath)).toBe(true);

    const db = new Database(dbPath, { readonly: true });
    try {
      const users = db.prepare('SELECT role FROM users').all() as Array<{ role: string }>;
      expect(new Set(users.map((u) => u.role))).toEqual(
        new Set([
          'SUPERADMIN',
          'OPERATIONAL_ADMIN',
          'TRUSTED_REMOTE_ADMIN',
          'ACCOUNTANT_WORKER',
          'TECH_SUPPORT',
        ]),
      );

      const clients = db
        .prepare(
          'SELECT ruc, ultimo_digito, lifecycle_status, posible_retorno, regimen FROM clients',
        )
        .all() as Array<{
        ruc: string | null;
        ultimo_digito: number | null;
        lifecycle_status: string;
        posible_retorno: number;
        regimen: string;
      }>;
      expect(clients).toHaveLength(25);
      const rucs = clients.filter((c) => c.ruc !== null).map((c) => c.ruc!);
      expect(rucs.every((r) => isValidRucMod11(r))).toBe(true);
      expect(clients.some((c) => c.lifecycle_status === 'EN_TRAMITE' && c.ruc === null)).toBe(true);
      expect(
        clients.some(
          (c) => c.lifecycle_status === 'SUSPENDIDO_TEMPORAL' && c.posible_retorno === 1,
        ),
      ).toBe(true);
      expect(clients.some((c) => c.lifecycle_status === 'BAJA_DEFINITIVA')).toBe(true);

      const digits = new Set(clients.map((c) => c.ultimo_digito).filter((d) => d !== null));
      expect(digits.size).toBe(10);
      expect(new Set(clients.map((c) => c.regimen))).toEqual(
        new Set(['RMT', 'RE', 'RG', 'RUS', '4TA']),
      );
    } finally {
      db.close();
    }

    const sqliteRaw = fs.readFileSync(dbPath).toString('latin1');
    for (const secret of summary.syntheticSecrets) {
      expect(sqliteRaw).not.toContain(secret);
    }

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(summary.excelPath);
    expect(wb.worksheets.map((s) => s.name)).toEqual(['CLAVE 26', 'EN TRAMITE', 'RTA 4TA']);
    const rtaSheet = wb.getWorksheet('RTA 4TA')!;
    expect(String(rtaSheet.getRow(2).getCell(3).value)).toBe('AFP NET');
    expect(String(rtaSheet.getRow(3).getCell(3).value)).toBe('USUARIO');
  });
});
