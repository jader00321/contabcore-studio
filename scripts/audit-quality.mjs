import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SCANNED_ROOT_DIRS = ['docs_maestros', 'scripts', 'tools', 'tests', 'packages', 'apps'];

const SCANNED_ROOT_FILES = [
  '.gitignore',
  '.gitattributes',
  'package.json',
  'tsconfig.base.json',
  'tsconfig.json',
  'vitest.config.ts',
  'eslint.config.mjs',
  '.prettierrc.json',
  'dependency-cruiser.cjs',
  'electron-builder.yml',
];

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'release',
  'out',
  '.vite',
  'coverage',
  'datos_prueba_anonimizados',
]);

const IGNORED_FILES = new Set(['package-lock.json']);

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.ico',
  '.icns',
  '.exe',
  '.node',
  '.woff',
  '.woff2',
  '.ttf',
  '.pdf',
  '.zip',
]);

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs']);
const RENDERER_EMOJI_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);

const COORDINATOR_LIMIT = 550;
const SUBMODULE_LIMIT = 600;

const PLACEHOLDER_TERMS = [
  ['TO', 'DO'].join(''),
  ['TB', 'D'].join(''),
  ['FIX', 'ME'].join(''),
  ['por ', 'def', 'inir'].join(''),
];

const PLACEHOLDER_REGEX = new RegExp(`\\b(${PLACEHOLDER_TERMS.join('|')})\\b`, 'i');
const EMOJI_REGEX = /[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]/;
const COORDINATOR_PATTERN =
  /(^|\/)([^/]*Coordinator\.(ts|tsx|js|mjs|cjs)|index\.(ts|tsx|js|mjs|cjs)|[^/]+\.routes\.(ts|js|mjs))$/i;

/**
 * @typedef {object} AuditViolation
 * @property {string} file
 * @property {string} detail
 */

/**
 * @typedef {object} AuditReport
 * @property {number} filesScanned
 * @property {AuditViolation[]} bomViolations
 * @property {AuditViolation[]} crlfViolations
 * @property {AuditViolation[]} overLimitFiles
 * @property {AuditViolation[]} placeholderViolations
 * @property {AuditViolation[]} emojiViolations
 * @property {boolean} passed
 */

/**
 * Determina si una ruta relativa corresponde a un coordinador u orquestador principal.
 * @param {string} relPath
 * @returns {boolean}
 */
export function isCoordinatorFile(relPath) {
  return COORDINATOR_PATTERN.test(relPath.replaceAll('\\', '/'));
}

/**
 * Cuenta las lineas logicas de un texto sin inflar por salto final de archivo.
 * @param {string} text
 * @returns {number}
 */
export function countLogicalLines(text) {
  if (text.length === 0) {
    return 0;
  }
  const normalized = text.endsWith('\n') ? text.slice(0, -1) : text;
  if (normalized.length === 0) {
    return 1;
  }
  return normalized.split('\n').length;
}

/**
 * Recolecta archivos candidatos dentro de un directorio ignorando carpetas excluidas.
 * @param {string} rootDir
 * @param {string} dirPath
 * @param {string[]} acc
 */
function walkDirectory(rootDir, dirPath, acc) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) {
        walkDirectory(rootDir, path.join(dirPath, entry.name), acc);
      }
      continue;
    }
    if (!entry.isFile() || IGNORED_FILES.has(entry.name)) {
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (BINARY_EXTENSIONS.has(ext)) {
      continue;
    }
    const fullPath = path.join(dirPath, entry.name);
    const relPath = path.relative(rootDir, fullPath).replaceAll('\\', '/');
    acc.push(relPath);
  }
}

/**
 * Determina si el archivo requiere control estricto anti-emojis crudos.
 * @param {string} relPath
 * @param {string} ext
 * @returns {boolean}
 */
function requiresEmojiAudit(relPath, ext) {
  if (relPath.startsWith('docs_maestros/') && ext === '.md') {
    return true;
  }
  if (relPath.startsWith('apps/desktop/src/renderer/') && RENDERER_EMOJI_EXTENSIONS.has(ext)) {
    return true;
  }
  return false;
}

/**
 * Ejecuta la auditoria completa de calidad, higiene y seguridad UI sobre un directorio raiz.
 * @param {string} rootDir
 * @returns {AuditReport}
 */
export function auditDirectory(rootDir) {
  /** @type {string[]} */
  const candidateFiles = [];

  for (const dirName of SCANNED_ROOT_DIRS) {
    const absDir = path.join(rootDir, dirName);
    if (fs.existsSync(absDir) && fs.statSync(absDir).isDirectory()) {
      walkDirectory(rootDir, absDir, candidateFiles);
    }
  }

  for (const fileName of SCANNED_ROOT_FILES) {
    const absFile = path.join(rootDir, fileName);
    if (fs.existsSync(absFile) && fs.statSync(absFile).isFile()) {
      candidateFiles.push(fileName);
    }
  }

  candidateFiles.sort();

  /** @type {AuditViolation[]} */
  const bomViolations = [];
  /** @type {AuditViolation[]} */
  const crlfViolations = [];
  /** @type {AuditViolation[]} */
  const overLimitFiles = [];
  /** @type {AuditViolation[]} */
  const placeholderViolations = [];
  /** @type {AuditViolation[]} */
  const emojiViolations = [];

  for (const relPath of candidateFiles) {
    const absPath = path.join(rootDir, relPath);
    const rawBuffer = fs.readFileSync(absPath);
    const ext = path.extname(relPath).toLowerCase();

    const hasBom =
      rawBuffer.length >= 3 &&
      rawBuffer[0] === 0xef &&
      rawBuffer[1] === 0xbb &&
      rawBuffer[2] === 0xbf;
    if (hasBom) {
      bomViolations.push({ file: relPath, detail: 'UTF-8 BOM detectado' });
    }

    const text = rawBuffer.toString('utf8');

    if (ext !== '.ps1' && text.includes('\r\n')) {
      crlfViolations.push({ file: relPath, detail: 'Saltos de linea CRLF detectados' });
    }

    if (CODE_EXTENSIONS.has(ext)) {
      const lineCount = countLogicalLines(text);
      const maxAllowed = isCoordinatorFile(relPath) ? COORDINATOR_LIMIT : SUBMODULE_LIMIT;
      if (lineCount > maxAllowed) {
        overLimitFiles.push({
          file: relPath,
          detail: `${lineCount} lineas excede limite ${maxAllowed}`,
        });
      }
    }

    const placeholderMatch = PLACEHOLDER_REGEX.exec(text);
    if (placeholderMatch) {
      placeholderViolations.push({
        file: relPath,
        detail: `Marcador prohibido detectado: ${placeholderMatch[0]}`,
      });
    }

    if (requiresEmojiAudit(relPath, ext) && EMOJI_REGEX.test(text)) {
      emojiViolations.push({ file: relPath, detail: 'Emoji crudo detectado' });
    }
  }

  const passed =
    bomViolations.length === 0 &&
    crlfViolations.length === 0 &&
    overLimitFiles.length === 0 &&
    placeholderViolations.length === 0 &&
    emojiViolations.length === 0;

  return {
    filesScanned: candidateFiles.length,
    bomViolations,
    crlfViolations,
    overLimitFiles,
    placeholderViolations,
    emojiViolations,
    passed,
  };
}

/**
 * Imprime un resumen de auditoria legible para verificacion automatizada.
 * @param {AuditReport} report
 */
function printReport(report) {
  console.log(`FILES_SCANNED=${report.filesScanned}`);
  console.log(`BOM_VIOLATIONS=${report.bomViolations.length}`);
  console.log(`CRLF_VIOLATIONS=${report.crlfViolations.length}`);
  console.log(`OVER_LIMIT_FILES=${report.overLimitFiles.length}`);
  console.log(`PLACEHOLDER_VIOLATIONS=${report.placeholderViolations.length}`);
  console.log(`EMOJI_VIOLATIONS=${report.emojiViolations.length}`);
  console.log(`AUDIT_RESULT=${report.passed ? 'PASS' : 'FAIL'}`);

  const allGroups = [
    ['BOM', report.bomViolations],
    ['CRLF', report.crlfViolations],
    ['OVER_LIMIT', report.overLimitFiles],
    ['PLACEHOLDER', report.placeholderViolations],
    ['EMOJI', report.emojiViolations],
  ];

  for (const [label, list] of allGroups) {
    if (Array.isArray(list)) {
      for (const item of list) {
        console.error(`[${label}] ${item.file}: ${item.detail}`);
      }
    }
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  const report = auditDirectory(process.cwd());
  printReport(report);
  process.exitCode = report.passed ? 0 : 1;
}
