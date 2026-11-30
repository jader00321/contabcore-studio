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
];

const FORBIDDEN_PATH_TOKENS = ['seed-dev', 'datos_prueba_anonimizados', 'license-keygen'];
const FORBIDDEN_EXTENSIONS = new Set([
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
]);

/**
 * Audita electron-builder.yml asegurando exclusiones de seguridad y npmRebuild: false.
 * @param {string} yamlContent
 */
export function auditPackagingConfig(yamlContent) {
  const cleanLines = yamlContent
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter((line) => line.length > 0);
  const normalized = cleanLines.join('\n').replace(/['"]/g, '');

  const missingExclusions = REQUIRED_PACKAGING_EXCLUSIONS.filter(
    (pattern) => !cleanLines.some((line) => line.replace(/['"]/g, '').includes(pattern)),
  );
  const missingRebuildFalse = !/^\s*npmRebuild\s*:\s*false\s*$/m.test(normalized);
  /** @type {string[]} */
  const errors = [];
  if (missingExclusions.length > 0) {
    errors.push(`Exclusiones faltantes en electron-builder.yml: ${missingExclusions.join(', ')}`);
  }
  if (missingRebuildFalse) {
    errors.push('Falta npmRebuild: false en electron-builder.yml para preservar ABI precompilado.');
  }
  return {
    passed: errors.length === 0,
    missingExclusions,
    missingRebuildFalse,
    errors,
  };
}

/**
 * Recolecta archivos dentro de un directorio de compilacion de forma recursiva.
 * @param {string} rootDir
 * @param {string} currentDir
 * @param {string[]} acc
 */
function walkBuildFiles(rootDir, currentDir, acc) {
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const abs = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkBuildFiles(rootDir, abs, acc);
    } else if (entry.isFile()) {
      acc.push(path.relative(rootDir, abs).replaceAll('\\', '/'));
    }
  }
}

/**
 * Evalua si una ruta relativa dentro de build o win-unpacked esta prohibida por higiene.
 * @param {string} relPath
 * @returns {string | null}
 */
function matchForbiddenReason(relPath) {
  const lower = relPath.toLowerCase();
  for (const token of FORBIDDEN_PATH_TOKENS) {
    if (lower.includes(token)) return `token prohibido "${token}"`;
  }
  const baseName = path.basename(lower);
  if (baseName === '.env' || baseName.startsWith('.env.')) {
    return 'archivo .env prohibido';
  }
  const ext = path.extname(lower);
  if (FORBIDDEN_EXTENSIONS.has(ext) || /\.sqlite(-wal|-shm)?$/i.test(baseName)) {
    return `extension prohibida "${ext || baseName}"`;
  }
  return null;
}

/**
 * Audita un directorio compilado o empaquetado verificando cero residuos y presencia de 001_init.sql.
 * @param {string} dirPath
 */
export function auditBuildOutputDirectory(dirPath) {
  const resolved = path.resolve(dirPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    return {
      passed: false,
      scannedFiles: 0,
      forbiddenFiles: [],
      hasMigration001: false,
      errors: [`Directorio inexistente: ${resolved}`],
    };
  }

  /** @type {string[]} */
  const files = [];
  walkBuildFiles(resolved, resolved, files);
  /** @type {Array<{ file: string; reason: string }>} */
  const forbiddenFiles = [];
  let hasMigration001 = false;

  for (const relPath of files) {
    if (path.basename(relPath) === '001_init.sql') {
      hasMigration001 = true;
    }
    const reason = matchForbiddenReason(relPath);
    if (reason) forbiddenFiles.push({ file: relPath, reason });
  }

  /** @type {string[]} */
  const errors = [];
  if (forbiddenFiles.length > 0) {
    errors.push(
      `Archivos prohibidos detectados: ${forbiddenFiles.map((f) => `${f.file} (${f.reason})`).join('; ')}`,
    );
  }
  if (!hasMigration001) {
    errors.push(`Falta 001_init.sql dentro de ${resolved}`);
  }

  return {
    passed: errors.length === 0,
    scannedFiles: files.length,
    forbiddenFiles,
    hasMigration001,
    errors,
  };
}

function runCli() {
  const rootDir = process.cwd();
  const requireUnpacked = process.argv.includes('--require-unpacked');
  const ymlPath = path.join(rootDir, 'electron-builder.yml');
  const outDir = path.join(rootDir, 'apps', 'desktop', 'out');
  const unpackedDir = path.join(rootDir, 'release', 'win-unpacked');

  if (!fs.existsSync(ymlPath)) {
    console.error('HYGIENE_CONFIG_OK=False');
    console.error('HYGIENE_ERROR=No existe electron-builder.yml');
    console.log('HYGIENE_RESULT=FAIL');
    return 1;
  }

  const cfg = auditPackagingConfig(fs.readFileSync(ymlPath, 'utf8'));
  const targets = [outDir];
  if (requireUnpacked || fs.existsSync(unpackedDir)) {
    targets.push(unpackedDir);
  }

  const dirReports = targets.map((t) => ({ dir: t, report: auditBuildOutputDirectory(t) }));
  const totalForbidden = dirReports.reduce((sum, r) => sum + r.report.forbiddenFiles.length, 0);
  const allHaveMigration = dirReports.every((r) => r.report.hasMigration001);
  const allDirsPassed = dirReports.every((r) => r.report.passed);
  const overallPassed = cfg.passed && allDirsPassed;

  console.log(`HYGIENE_CONFIG_OK=${cfg.passed ? 'True' : 'False'}`);
  console.log(`FORBIDDEN_BUILD_FILES=${totalForbidden}`);
  console.log(`MIGRATION_001_PACKAGED=${allHaveMigration ? 'True' : 'False'}`);
  console.log(`HYGIENE_SCANNED_DIRS=${targets.length}`);
  console.log(`HYGIENE_RESULT=${overallPassed ? 'PASS' : 'FAIL'}`);

  for (const err of cfg.errors) console.error(`[CONFIG] ${err}`);
  for (const item of dirReports) {
    for (const err of item.report.errors) console.error(`[${item.dir}] ${err}`);
  }
  return overallPassed ? 0 : 1;
}

const isDirect =
  typeof process.argv[1] === 'string' &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirect) {
  process.exitCode = runCli();
}
