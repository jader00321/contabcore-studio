import { sanitizeInvisibleSpaces } from '../tax/ruc-validator';
import { getLimaDateParts } from './lima-date-currency';

const WINDOWS_RESERVED_NAME_REGEX = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i;
const ILLEGAL_WINDOWS_PUNCTUATION = new Set(['\\', '/', ':', '*', '?', '"', '<', '>', '|']);

function replaceIllegalWindowsChars(value: string, replacement: string): string {
  let out = '';
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code <= 0x1f || ILLEGAL_WINDOWS_PUNCTUATION.has(ch)) {
      out += replacement;
    } else {
      out += ch;
    }
  }
  return out;
}

const MAX_CLIENT_FOLDER_LENGTH = 80;
const MAX_WINDOWS_SAFE_PATH_LENGTH = 240;

export interface CanonicalDownloadPathParams {
  rootPath: string;
  ruc: string | null;
  razonSocial: string;
  fileName: string;
  dateUtc?: Date;
}

export interface CanonicalDownloadPathResult {
  folderClient: string;
  yearFolder: string;
  monthFolder: string;
  sanitizedFileName: string;
  relativePath: string;
  fullPath: string;
}

function stripTrailingDotsAndSpaces(value: string): string {
  return value.trim().replace(/[ .]+$/, '');
}

function splitFileNameExtension(fileName: string): { base: string; ext: string } {
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex > 0 && dotIndex < fileName.length - 1 && fileName.length - dotIndex <= 16) {
    return {
      base: fileName.slice(0, dotIndex),
      ext: fileName.slice(dotIndex),
    };
  }
  return { base: fileName, ext: '' };
}

function truncateFileNamePreservingExtension(fileName: string, maxLength: number): string {
  if (fileName.length <= maxLength) {
    return fileName;
  }
  const { base, ext } = splitFileNameExtension(fileName);
  const availableBaseLen = maxLength - ext.length;
  if (availableBaseLen < 1) {
    throw new Error('La ruta excede el limite seguro para conservar la extension del archivo.');
  }
  const truncatedBase = stripTrailingDotsAndSpaces(base.slice(0, availableBaseLen)) || 'archivo';
  return `${truncatedBase}${ext}`;
}

/**
 * Sanitiza un segmento de carpeta o archivo para NTFS en Windows.
 */
export function sanitizeWindowsSegment(raw: string, maxLength = 80): string {
  if (maxLength < 1) {
    throw new RangeError('maxLength debe ser mayor o igual a 1.');
  }

  const trimmedRaw = sanitizeInvisibleSpaces(raw);
  if (trimmedRaw === '.' || trimmedRaw === '..') {
    throw new Error('Segmento de ruta invalido por riesgo de path-traversal.');
  }

  let cleaned = replaceIllegalWindowsChars(trimmedRaw, '_').replace(/\s+/g, ' ');
  cleaned = stripTrailingDotsAndSpaces(cleaned);

  if (cleaned === '.' || cleaned === '..') {
    throw new Error('Segmento de ruta invalido por riesgo de path-traversal.');
  }

  if (cleaned.length === 0) {
    cleaned = 'SIN_NOMBRE';
  }

  if (WINDOWS_RESERVED_NAME_REGEX.test(cleaned)) {
    cleaned = `_${cleaned}`;
  }

  if (cleaned.length > maxLength) {
    cleaned = stripTrailingDotsAndSpaces(cleaned.slice(0, maxLength)) || 'SIN_NOMBRE';
  }

  return cleaned;
}

function sanitizeDownloadFileName(rawFileName: string): string {
  const trimmed = sanitizeInvisibleSpaces(rawFileName);
  if (trimmed === '.' || trimmed === '..' || trimmed.includes('/') || trimmed.includes('\\')) {
    throw new Error('Nombre de archivo invalido por riesgo de path-traversal.');
  }
  const { base, ext } = splitFileNameExtension(trimmed);
  const cleanExt = replaceIllegalWindowsChars(ext, '').trim();
  const cleanBase = sanitizeWindowsSegment(base || 'documento', 120);
  const combined = `${cleanBase}${cleanExt}`;
  return WINDOWS_RESERVED_NAME_REGEX.test(combined) ? `_${combined}` : combined;
}

function normalizeWindowsRoot(rawRoot: string): string {
  const cleaned = sanitizeInvisibleSpaces(rawRoot).replace(/\//g, '\\');
  if (cleaned.includes('\0') || cleaned.length === 0) {
    throw new Error('Ruta raiz invalida.');
  }
  const withoutTrailing = cleaned.replace(/\\+$/, '');
  if (/^[A-Za-z]:$/.test(withoutTrailing)) {
    return `${withoutTrailing}\\`;
  }
  return withoutTrailing;
}

function tokenizeNormalizedWindowsPath(inputPath: string): { prefix: string; segments: string[] } {
  const clean = sanitizeInvisibleSpaces(inputPath);
  if (clean.includes('\0')) {
    return { prefix: '__INVALID__', segments: [] };
  }
  const unified = clean.replace(/\//g, '\\');

  let prefix = '';
  let rest = unified;

  if (/^\\\\[^\\]+\\[^\\]+/.test(unified)) {
    const uncMatch = /^(\\\\[^\\]+\\[^\\]+)(.*)$/.exec(unified);
    if (uncMatch) {
      prefix = (uncMatch[1] ?? '').toLowerCase();
      rest = uncMatch[2] ?? '';
    }
  } else if (/^[A-Za-z]:\\?/.test(unified)) {
    prefix = `${unified.slice(0, 2).toLowerCase()}\\`;
    rest = unified.slice(2).replace(/^\\+/, '');
  } else if (unified.startsWith('\\')) {
    prefix = '\\';
    rest = unified.replace(/^\\+/, '');
  }

  const stack: string[] = [];
  for (const part of rest.split('\\')) {
    if (part === '' || part === '.') {
      continue;
    }
    if (part === '..') {
      if (stack.length === 0) {
        return { prefix: '__ESCAPED__', segments: [] };
      }
      stack.pop();
      continue;
    }
    stack.push(part);
  }

  return { prefix, segments: stack };
}

/** Construye el nombre canonico de carpeta cliente "<RUC> - <RAZON SOCIAL>" o "SIN_RUC - <RAZON SOCIAL>". */
export function buildClientFolderName(
  ruc: string | null | undefined,
  razonSocial: string,
  maxTotalLength = MAX_CLIENT_FOLDER_LENGTH,
): string {
  const cleanRuc = typeof ruc === 'string' ? sanitizeInvisibleSpaces(ruc).trim() : '';
  const rucPrefix = cleanRuc.length > 0 ? sanitizeWindowsSegment(cleanRuc, 11) : 'SIN_RUC';
  const separator = ' - ';
  const maxRazonLen = Math.max(1, maxTotalLength - rucPrefix.length - separator.length);
  const cleanRazon = sanitizeWindowsSegment(razonSocial, maxRazonLen);
  return `${rucPrefix}${separator}${cleanRazon}`;
}

/**
 * Construye la ruta canonica deterministica Carpeta_Estudio\[RUC] - [RAZON SOCIAL]\[AÑO]\[MM-Mes]\[archivo].
 */
export function buildCanonicalDownloadPath(
  params: CanonicalDownloadPathParams,
): CanonicalDownloadPathResult {
  const rootNormalized = normalizeWindowsRoot(params.rootPath);
  const rootJoinBase = rootNormalized.endsWith('\\') ? rootNormalized.slice(0, -1) : rootNormalized;
  const lima = getLimaDateParts(params.dateUtc ?? new Date());

  const cleanRuc = typeof params.ruc === 'string' ? sanitizeInvisibleSpaces(params.ruc).trim() : '';
  const rucPrefix = cleanRuc.length > 0 ? sanitizeWindowsSegment(cleanRuc, 11) : 'SIN_RUC';
  const separator = ' - ';
  let folderClient = buildClientFolderName(params.ruc, params.razonSocial);
  let cleanRazon = folderClient.slice(rucPrefix.length + separator.length);

  const yearFolder = String(lima.year);
  const monthFolder = lima.monthFolder;
  let sanitizedFileName = sanitizeDownloadFileName(params.fileName);

  const staticOverhead = rootJoinBase.length + 1 + yearFolder.length + 1 + monthFolder.length + 2;

  if (
    staticOverhead + folderClient.length + sanitizedFileName.length >
    MAX_WINDOWS_SAFE_PATH_LENGTH
  ) {
    const budget = MAX_WINDOWS_SAFE_PATH_LENGTH - staticOverhead;
    if (budget < rucPrefix.length + separator.length + 8) {
      throw new Error('La ruta raiz excede el margen seguro de Windows (240 caracteres).');
    }

    const minClientLen = rucPrefix.length + separator.length + 8;
    const minFileNameLen = Math.min(sanitizedFileName.length, 16);
    const desiredClientLen = Math.max(
      minClientLen,
      Math.min(folderClient.length, budget - minFileNameLen),
    );
    const trimmedRazonMax = Math.max(1, desiredClientLen - rucPrefix.length - separator.length);
    cleanRazon = sanitizeWindowsSegment(cleanRazon, trimmedRazonMax);
    folderClient = `${rucPrefix}${separator}${cleanRazon}`;

    const remainingForFile = budget - folderClient.length;
    sanitizedFileName = truncateFileNamePreservingExtension(sanitizedFileName, remainingForFile);
  }

  const relativePath = `${folderClient}\\${yearFolder}\\${monthFolder}\\${sanitizedFileName}`;
  const fullPath = `${rootJoinBase}\\${relativePath}`;

  if (!isPathStrictlyInsideRoot(rootNormalized, fullPath)) {
    throw new Error('La ruta generada escapa de la raiz autorizada.');
  }

  return {
    folderClient,
    yearFolder,
    monthFolder,
    sanitizedFileName,
    relativePath,
    fullPath,
  };
}

/**
 * Verifica de forma pura que candidatePath resida estrictamente dentro de rootPath (anti path-traversal).
 */
export function isPathStrictlyInsideRoot(rootPath: string, candidatePath: string): boolean {
  const rootTokens = tokenizeNormalizedWindowsPath(rootPath);
  const candTokens = tokenizeNormalizedWindowsPath(candidatePath);

  if (
    rootTokens.prefix === '__ESCAPED__' ||
    candTokens.prefix === '__ESCAPED__' ||
    rootTokens.prefix === '__INVALID__' ||
    candTokens.prefix === '__INVALID__'
  ) {
    return false;
  }
  if (rootTokens.prefix !== candTokens.prefix) {
    return false;
  }
  if (candTokens.segments.length <= rootTokens.segments.length) {
    return false;
  }

  for (let index = 0; index < rootTokens.segments.length; index++) {
    const rootSeg = (rootTokens.segments[index] ?? '').toLowerCase();
    const candSeg = (candTokens.segments[index] ?? '').toLowerCase();
    if (rootSeg !== candSeg) {
      return false;
    }
  }

  return true;
}

/**
 * Resuelve colisiones de archivos generando sufijos incrementales 'archivo (2).pdf' insensible a mayusculas.
 */
export function resolveCollisionFileName(
  desiredFileName: string,
  existingNames: Iterable<string>,
): string {
  const cleanDesired = sanitizeDownloadFileName(desiredFileName);
  const existingLower = new Set<string>();
  for (const name of existingNames) {
    existingLower.add(name.toLowerCase());
  }

  if (!existingLower.has(cleanDesired.toLowerCase())) {
    return cleanDesired;
  }

  const { base, ext } = splitFileNameExtension(cleanDesired);
  let counter = 2;
  while (counter < 100_000) {
    const candidate = `${base} (${counter})${ext}`;
    if (!existingLower.has(candidate.toLowerCase())) {
      return candidate;
    }
    counter += 1;
  }

  throw new Error('Limite maximo de resolucion de colisiones alcanzado.');
}
