import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const REQUIRED_PACKAGING_EXCLUSIONS = [
  '!scripts/**',
  '!datos_prueba_anonimizados/**',
  '!tools/**',
  '!**/*.xlsx',
  '!**/*.xls',
  '!**/*.sqlite*',
  '!**/*.db',
  '!**/*.env*',
  '!**/*.key',
  '!**/*.pem',
  '!**/*.lic',
  '!**/*.ccbak',
  '!**/*.enc.json',
  '!**/*.dpapi',
  '!**/issuer-ledger.jsonl',
];

const FORBIDDEN_PATH_TOKENS = ['seed-dev', 'datos_prueba_anonimizados', 'license-keygen'];
const FORBIDDEN_CONTENT_TOKENS = [
  'BEGIN PRIVATE KEY',
  'BEGIN ENCRYPTED PRIVATE KEY',
  'tools/license-keygen',
  'seed-dev.ts',
];
const TEXT_SCAN_EXTS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.html',
  '.css',
  '.sql',
  '.txt',
  '.yml',
  '.yaml',
  '.md',
]);
const FORBIDDEN_EXTS = new Set([
  '.xlsx',
  '.xls',
  '.xlsm',
  '.sqlite',
  '.sqlite-wal',
  '.sqlite-shm',
  '.db',
  '.key',
  '.pem',
  '.lic',
  '.ccbak',
  '.dpapi',
]);

const sha256Hex = (/** @type {string} */ absPath) =>
  crypto.createHash('sha256').update(fs.readFileSync(absPath)).digest('hex');

/** Audita electron-builder.yml asegurando exclusiones de seguridad y npmRebuild: false. */
export function auditPackagingConfig(/** @type {string} */ yamlContent) {
  const cleanLines = yamlContent
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter((line) => line.length > 0);
  const normalized = cleanLines.join('\n').replace(/['"]/g, '');
  const missingExclusions = REQUIRED_PACKAGING_EXCLUSIONS.filter(
    (p) => !cleanLines.some((line) => line.replace(/['"]/g, '').includes(p)),
  );
  const missingRebuildFalse = !/^\s*npmRebuild\s*:\s*false\s*$/m.test(normalized);
  /** @type {string[]} */
  const errors = [];
  if (missingExclusions.length > 0)
    errors.push(`Exclusiones faltantes: ${missingExclusions.join(', ')}`);
  if (missingRebuildFalse) errors.push('Falta npmRebuild: false en electron-builder.yml.');
  return { passed: errors.length === 0, missingExclusions, missingRebuildFalse, errors };
}

function walkBuildFiles(
  /** @type {string} */ rootDir,
  /** @type {string} */ currentDir,
  /** @type {string[]} */ acc,
) {
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const abs = path.join(currentDir, entry.name);
    if (entry.isDirectory()) walkBuildFiles(rootDir, abs, acc);
    else if (entry.isFile()) acc.push(path.relative(rootDir, abs).replaceAll('\\', '/'));
  }
}

function matchForbiddenReason(/** @type {string} */ relPath) {
  const lower = relPath.toLowerCase();
  for (const token of FORBIDDEN_PATH_TOKENS) {
    if (lower.includes(token)) return `token prohibido "${token}"`;
  }
  const baseName = path.basename(lower);
  if (baseName === '.env' || baseName.startsWith('.env.')) return 'archivo .env prohibido';
  if (baseName === 'issuer-ledger.jsonl') return 'ledger comercial prohibido';
  if (baseName.endsWith('.enc.json')) return 'llave cifrada .enc.json prohibida';
  const ext = path.extname(lower);
  if (FORBIDDEN_EXTS.has(ext) || /\.sqlite(-wal|-shm)?$/i.test(baseName)) {
    return `extension prohibida "${ext || baseName}"`;
  }
  return null;
}

/** Audita un directorio compilado o desempaquetado verificando cero residuos, cero fugas y migraciones 001+002+003. */
export function auditBuildOutputDirectory(
  /** @type {string} */ dirPath,
  /** @type {{ sourceMigrationsDir?: string }} */ options = {},
) {
  const resolved = path.resolve(dirPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    return {
      passed: false,
      scannedFiles: 0,
      forbiddenFiles: [],
      contentLeakFiles: [],
      hasMigration001: false,
      hasMigration002: false,
      hasMigration003: false,
      migrationsHashMatch: false,
      errors: [`Directorio inexistente: ${resolved}`],
    };
  }

  /** @type {string[]} */
  const files = [];
  walkBuildFiles(resolved, resolved, files);
  /** @type {Array<{ file: string; reason: string }>} */
  const forbiddenFiles = [];
  /** @type {Array<{ file: string; token: string }>} */
  const contentLeakFiles = [];
  let mig001Path = null;
  let mig002Path = null;
  let mig003Path = null;

  for (const relPath of files) {
    const baseName = path.basename(relPath);
    const absPath = path.join(resolved, relPath);
    if (baseName === '001_init.sql') mig001Path = absPath;
    if (baseName === '002_commercial_branding.sql') mig002Path = absPath;
    if (baseName === '003_worker_portfolio_scope.sql') mig003Path = absPath;
    const reason = matchForbiddenReason(relPath);
    if (reason) forbiddenFiles.push({ file: relPath, reason });
    if (TEXT_SCAN_EXTS.has(path.extname(relPath).toLowerCase())) {
      const content = fs.readFileSync(absPath, 'utf8');
      for (const secretToken of FORBIDDEN_CONTENT_TOKENS) {
        if (content.includes(secretToken))
          contentLeakFiles.push({ file: relPath, token: secretToken });
      }
    }
  }

  const hasMigration001 = mig001Path !== null;
  const hasMigration002 = mig002Path !== null;
  const hasMigration003 = mig003Path !== null;
  let migrationsHashMatch = hasMigration001 && hasMigration002 && hasMigration003;
  /** @type {string[]} */
  const errors = [];
  if (forbiddenFiles.length > 0)
    errors.push(
      `Archivos prohibidos: ${forbiddenFiles.map((f) => `${f.file} (${f.reason})`).join('; ')}`,
    );
  if (contentLeakFiles.length > 0)
    errors.push(
      `Fugas de contenido: ${contentLeakFiles.map((l) => `${l.file} (${l.token})`).join('; ')}`,
    );
  if (!hasMigration001) errors.push(`Falta 001_init.sql dentro de ${resolved}`);
  if (!hasMigration002) errors.push(`Falta 002_commercial_branding.sql dentro de ${resolved}`);
  if (!hasMigration003) errors.push(`Falta 003_worker_portfolio_scope.sql dentro de ${resolved}`);

  if (options.sourceMigrationsDir && mig001Path && mig002Path && mig003Path) {
    const src001 = path.join(options.sourceMigrationsDir, '001_init.sql');
    const src002 = path.join(options.sourceMigrationsDir, '002_commercial_branding.sql');
    const src003 = path.join(options.sourceMigrationsDir, '003_worker_portfolio_scope.sql');
    migrationsHashMatch =
      fs.existsSync(src001) &&
      sha256Hex(src001) === sha256Hex(mig001Path) &&
      fs.existsSync(src002) &&
      sha256Hex(src002) === sha256Hex(mig002Path) &&
      fs.existsSync(src003) &&
      sha256Hex(src003) === sha256Hex(mig003Path);
    if (!migrationsHashMatch)
      errors.push(`SHA-256 de migraciones en ${resolved} no coincide con origen.`);
  }

  return {
    passed: errors.length === 0,
    scannedFiles: files.length,
    forbiddenFiles,
    contentLeakFiles,
    hasMigration001,
    hasMigration002,
    hasMigration003,
    migrationsHashMatch,
    errors,
  };
}

function resolveCliArg(
  /** @type {string[]} */ argv,
  /** @type {string} */ flag,
  /** @type {string} */ fb,
) {
  const idx = argv.indexOf(flag);
  const nextArg = idx >= 0 ? argv[idx + 1] : undefined;
  if (nextArg) return nextArg;
  const eq = argv.find((a) => a.startsWith(`${flag}=`));
  return eq ? eq.slice(flag.length + 1) : fb;
}

/**
 * Audita que out/main/index.js haya horneado el modo de licencia esperado sin filtrar llaves privadas.
 * @param {string} mainBundleText
 * @param {'PILOT_OPEN' | 'COMMERCIAL_SIGNED'} expectedMode
 */
export function auditBakedLicenseInMainBundle(mainBundleText, expectedMode) {
  /** @type {string[]} */
  const errors = [];
  if (/BEGIN PRIVATE KEY|BEGIN ENCRYPTED PRIVATE KEY/i.test(mainBundleText)) {
    errors.push('Contaminacion critica: llave privada detectada en out/main/index.js.');
  }
  if (expectedMode === 'COMMERCIAL_SIGNED') {
    if (!mainBundleText.includes('COMMERCIAL_SIGNED')) {
      errors.push('Falta horneado de COMMERCIAL_SIGNED en out/main/index.js.');
    }
    if (!mainBundleText.includes('BEGIN PUBLIC KEY')) {
      errors.push('Falta SPKI publico Ed25519 horneado en out/main/index.js.');
    }
  } else if (!mainBundleText.includes('PILOT_OPEN')) {
    errors.push('Falta horneado de PILOT_OPEN en out/main/index.js.');
  }
  return { passed: errors.length === 0, errors };
}

function runCli() {
  const rootDir = process.cwd();
  const requireUnpacked = process.argv.includes('--require-unpacked');
  const ymlPath = path.join(rootDir, 'electron-builder.yml');
  const outDir = path.join(rootDir, 'apps', 'desktop', 'out');
  const unpackedDir = path.resolve(
    resolveCliArg(process.argv, '--unpacked-dir', path.join(rootDir, 'release', 'win-unpacked')),
  );
  const expectedModeRaw = resolveCliArg(process.argv, '--expected-license-mode', '');
  const srcMigDir = path.join(rootDir, 'apps', 'desktop', 'src', 'server', 'db', 'migrations');

  if (!fs.existsSync(ymlPath)) {
    console.error('HYGIENE_CONFIG_OK=False');
    console.log('HYGIENE_RESULT=FAIL');
    return 1;
  }

  const cfg = auditPackagingConfig(fs.readFileSync(ymlPath, 'utf8'));
  const targets = [outDir];
  if (requireUnpacked || fs.existsSync(unpackedDir)) targets.push(unpackedDir);
  const reports = targets.map((t) => ({
    dir: t,
    report: auditBuildOutputDirectory(t, { sourceMigrationsDir: srcMigDir }),
  }));

  /** @type {{ passed: boolean; errors: string[] }} */
  let bakedAudit = { passed: true, errors: [] };
  if (expectedModeRaw === 'PILOT_OPEN' || expectedModeRaw === 'COMMERCIAL_SIGNED') {
    const mainBundlePath = path.join(outDir, 'main', 'index.js');
    if (!fs.existsSync(mainBundlePath)) {
      bakedAudit = { passed: false, errors: [`Falta bundle compilado ${mainBundlePath}`] };
    } else {
      bakedAudit = auditBakedLicenseInMainBundle(
        fs.readFileSync(mainBundlePath, 'utf8'),
        expectedModeRaw,
      );
    }
  } else if (expectedModeRaw !== '') {
    bakedAudit = {
      passed: false,
      errors: [`Modo esperado invalido: ${expectedModeRaw}`],
    };
  }

  const totalForbidden = reports.reduce((s, r) => s + r.report.forbiddenFiles.length, 0);
  const totalLeaks = reports.reduce((s, r) => s + r.report.contentLeakFiles.length, 0);
  const allMig001 = reports.every((r) => r.report.hasMigration001);
  const allMig002 = reports.every((r) => r.report.hasMigration002);
  const allMig003 = reports.every((r) => r.report.hasMigration003);
  const allHashMatch = reports.every((r) => r.report.migrationsHashMatch);
  const overallPassed = cfg.passed && reports.every((r) => r.report.passed) && bakedAudit.passed;

  console.log(`HYGIENE_CONFIG_OK=${cfg.passed ? 'True' : 'False'}`);
  console.log(`FORBIDDEN_BUILD_FILES=${totalForbidden}`);
  console.log(`CONTENT_LEAK_FILES=${totalLeaks}`);
  console.log(`MIGRATION_001_PACKAGED=${allMig001 ? 'True' : 'False'}`);
  console.log(`MIGRATION_002_PACKAGED=${allMig002 ? 'True' : 'False'}`);
  console.log(`MIGRATION_003_PACKAGED=${allMig003 ? 'True' : 'False'}`);
  console.log(`MIGRATIONS_HASH_MATCH=${allHashMatch ? 'True' : 'False'}`);
  if (expectedModeRaw) {
    console.log(`BAKED_LICENSE_AUDIT=${bakedAudit.passed ? 'True' : 'False'}`);
  }
  console.log(`HYGIENE_SCANNED_DIRS=${targets.length}`);
  console.log(`HYGIENE_RESULT=${overallPassed ? 'PASS' : 'FAIL'}`);

  for (const err of cfg.errors) console.error(`[CONFIG] ${err}`);
  for (const err of bakedAudit.errors) console.error(`[BAKED_MODE] ${err}`);
  for (const item of reports)
    for (const err of item.report.errors) console.error(`[${item.dir}] ${err}`);
  return overallPassed ? 0 : 1;
}

if (
  typeof process.argv[1] === 'string' &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
) {
  process.exitCode = runCli();
}
