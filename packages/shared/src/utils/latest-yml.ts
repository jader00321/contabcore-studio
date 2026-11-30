export interface ParsedLatestYmlManifest {
  version: string;
  path: string;
  sha512: string;
  size?: number;
  releaseDate?: string;
}

export class LatestYmlParseError extends Error {
  readonly code = 'INVALID_LATEST_YML' as const;

  constructor(message: string) {
    super(message);
    this.name = 'LatestYmlParseError';
  }
}

function stripYamlQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

const VALID_EXE_FILENAME_RE = /^[A-Za-z0-9._-]+\.exe$/i;
const VALID_SHA512_BASE64_RE = /^[A-Za-z0-9+/]{86}==$/;

/** Verifica que un nombre de instalador .exe en latest.yml sea seguro (sin traversal ni rutas). */
export function isSafeUpdateInstallerFilename(fileName: string): boolean {
  if (!fileName || fileName.length > 180) return false;
  if (fileName.startsWith('.')) return false;
  if (
    fileName.includes('..') ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    fileName.includes('\0')
  ) {
    return false;
  }
  return VALID_EXE_FILENAME_RE.test(fileName);
}

/** Parsea y valida un manifiesto latest.yml generado por electron-builder sin dependencias externas. */
export function parseLatestYml(yamlText: string): ParsedLatestYmlManifest {
  if (typeof yamlText !== 'string' || yamlText.trim().length === 0) {
    throw new LatestYmlParseError('Manifiesto latest.yml vacio.');
  }

  let version = '';
  let filePath = '';
  let sha512 = '';
  let fileBlockUrl = '';
  let fileBlockSha512 = '';
  let size: number | undefined;
  let releaseDate: string | undefined;

  for (const rawLine of yamlText.split(/\r?\n/)) {
    const clean = rawLine.trim();
    if (!clean || clean.startsWith('#')) continue;

    const match = clean.match(/^(?:-\s*)?([A-Za-z0-9_]+)\s*:\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    const value = stripYamlQuotes(match[2] ?? '');

    if (key === 'version' && !rawLine.startsWith(' ')) {
      version = value;
    } else if (key === 'path' && !rawLine.startsWith(' ')) {
      filePath = value;
    } else if (key === 'sha512' && !rawLine.startsWith(' ')) {
      sha512 = value;
    } else if (key === 'releaseDate' && !rawLine.startsWith(' ') && value) {
      releaseDate = value;
    } else if (key === 'url' && !fileBlockUrl) {
      fileBlockUrl = value;
    } else if (key === 'sha512' && rawLine.startsWith(' ') && !fileBlockSha512) {
      fileBlockSha512 = value;
    } else if (key === 'size' && size === undefined) {
      const parsedSize = Number(value);
      if (Number.isInteger(parsedSize) && parsedSize >= 0) {
        size = parsedSize;
      }
    }
  }

  const resolvedPath = filePath || fileBlockUrl;
  const resolvedSha = sha512 || fileBlockSha512;

  if (!version) {
    throw new LatestYmlParseError('latest.yml no especifica version valida.');
  }
  if (!isSafeUpdateInstallerFilename(resolvedPath)) {
    throw new LatestYmlParseError(`Nombre de binario invalido en latest.yml: ${resolvedPath}`);
  }
  if (!VALID_SHA512_BASE64_RE.test(resolvedSha)) {
    throw new LatestYmlParseError('Suma SHA-512 base64 invalida en latest.yml.');
  }

  return {
    version,
    path: resolvedPath,
    sha512: resolvedSha,
    ...(size !== undefined ? { size } : {}),
    ...(releaseDate !== undefined ? { releaseDate } : {}),
  };
}
