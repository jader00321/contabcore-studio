import fs from 'node:fs';
import path from 'node:path';
import {
  isSafeUpdateInstallerFilename,
  parseLatestYml,
  type SelectFileIpcResult,
  type StageLanUpdateArtifactRequest,
  type StageLanUpdateArtifactResult,
} from '@contabcore/shared';
import { isPathStrictlyInsideRoot } from '@contabcore/shared/utils/path-sanitizer';
import { computeFileSha512Base64, verifyFileSha512 } from '../../server/crypto/file-digest';

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_UTF8_TEXT_BYTES = 5 * 1024 * 1024;
export const MAX_LATEST_YML_BYTES = 1024 * 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);

export function normalizeComparablePath(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** Limpia etiquetas y atributos activos en SVG antes de codificarlo en Data URL. */
export function sanitizeSvgContent(rawSvg: string): string {
  return rawSvg
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<foreignObject\b[^>]*\/>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:javascript|vbscript|data:text\/html)\s*:/gi, 'blocked:');
}

export function readValidatedImageDataUrl(
  rawFilePath: string,
  maxBytes = MAX_IMAGE_BYTES,
): { ok: boolean; dataUrl: string | null; sizeBytes?: number; error?: string } {
  const resolved = path.resolve(rawFilePath);
  if (!fs.existsSync(resolved)) {
    return { ok: false, dataUrl: null, error: 'El archivo de imagen ya no existe en disco.' };
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    return { ok: false, dataUrl: null, error: 'La ruta indicada no corresponde a un archivo.' };
  }
  if (stat.size <= 0 || stat.size > maxBytes) {
    return {
      ok: false,
      dataUrl: null,
      sizeBytes: stat.size,
      error: `El logo supera el limite maximo (${Math.round(maxBytes / (1024 * 1024))} MiB).`,
    };
  }
  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_IMAGE_EXTS.has(ext)) {
    return { ok: false, dataUrl: null, error: 'Formato de logo no permitido.' };
  }
  const rawBuf = fs.readFileSync(resolved);
  if (ext === '.svg') {
    const rawText = rawBuf.toString('utf8');
    if (!/<svg\b/i.test(rawText)) {
      return { ok: false, dataUrl: null, error: 'El archivo SVG no tiene raiz <svg> valida.' };
    }
    const cleanB64 = Buffer.from(sanitizeSvgContent(rawText), 'utf8').toString('base64');
    return { ok: true, sizeBytes: stat.size, dataUrl: `data:image/svg+xml;base64,${cleanB64}` };
  }
  let mime: string | null = null;
  if (ext === '.png' && rawBuf.length >= 8 && rawBuf.subarray(0, 8).equals(PNG_MAGIC)) {
    mime = 'image/png';
  } else if (
    (ext === '.jpg' || ext === '.jpeg') &&
    rawBuf.length >= 3 &&
    rawBuf[0] === 0xff &&
    rawBuf[1] === 0xd8 &&
    rawBuf[2] === 0xff
  ) {
    mime = 'image/jpeg';
  } else if (
    ext === '.webp' &&
    rawBuf.length >= 12 &&
    rawBuf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    rawBuf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    mime = 'image/webp';
  }
  if (!mime) {
    return {
      ok: false,
      dataUrl: null,
      sizeBytes: stat.size,
      error: 'La cabecera binaria no coincide con la extension de imagen declarada.',
    };
  }
  return {
    ok: true,
    sizeBytes: stat.size,
    dataUrl: `data:${mime};base64,${rawBuf.toString('base64')}`,
  };
}

function inferVersionFromInstallerName(fileName: string): string | undefined {
  const match = fileName.match(/(?:^|[-_v])(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)(?=\.exe$)/i);
  return match?.[1];
}

export async function inspectUpdateArtifact(
  resolved: string,
  sizeBytes: number,
): Promise<SelectFileIpcResult> {
  const fileName = path.basename(resolved);
  const ext = path.extname(resolved).toLowerCase();
  if (ext === '.yml' || ext === '.yaml' || fileName.toLowerCase() === 'latest.yml') {
    if (sizeBytes > MAX_LATEST_YML_BYTES) {
      return {
        canceled: false,
        filePath: resolved,
        fileName,
        sizeBytes,
        error: 'latest.yml excede limite.',
      };
    }
    const manifest = parseLatestYml(fs.readFileSync(resolved, 'utf8'));
    const parentDir = path.dirname(resolved);
    const candidateExe = path.resolve(parentDir, manifest.path);
    if (!isPathStrictlyInsideRoot(parentDir, candidateExe) || !fs.existsSync(candidateExe)) {
      return {
        canceled: false,
        filePath: resolved,
        fileName,
        error: `No se encontro el instalador hermano '${manifest.path}' junto a latest.yml.`,
      };
    }
    const exeStat = fs.statSync(candidateExe);
    if (!exeStat.isFile() || !(await verifyFileSha512(candidateExe, manifest.sha512))) {
      return {
        canceled: false,
        filePath: resolved,
        fileName,
        error: 'El hash SHA-512 real del instalador hermano difiere de latest.yml.',
      };
    }
    return {
      canceled: false,
      filePath: resolved,
      fileName,
      sizeBytes: exeStat.size,
      sha512Base64: manifest.sha512,
      detectedVersion: manifest.version,
      installerFileName: manifest.path,
      resolvedInstallerPath: candidateExe,
    };
  }
  if (!isSafeUpdateInstallerFilename(fileName)) {
    return {
      canceled: false,
      filePath: resolved,
      fileName,
      sizeBytes,
      error: 'Nombre de archivo .exe no valido para distribucion LAN.',
    };
  }
  const sha512Base64 = await computeFileSha512Base64(resolved);
  let detectedVersion = inferVersionFromInstallerName(fileName);
  const siblingYml = path.resolve(path.dirname(resolved), 'latest.yml');
  if (fs.existsSync(siblingYml) && fs.statSync(siblingYml).size <= MAX_LATEST_YML_BYTES) {
    try {
      const siblingManifest = parseLatestYml(fs.readFileSync(siblingYml, 'utf8'));
      if (siblingManifest.path === fileName) detectedVersion = siblingManifest.version;
    } catch {
      // Silencioso: latest.yml hermano opcional para inferir version.
    }
  }
  return {
    canceled: false,
    filePath: resolved,
    fileName,
    sizeBytes,
    sha512Base64,
    detectedVersion,
    installerFileName: fileName,
    resolvedInstallerPath: resolved,
  };
}

/** Copia .exe y escribe latest.yml atomicamente en updatesDir verificando SHA-512 real. */
export async function stageLanUpdateFilesAtomic(
  parsed: StageLanUpdateArtifactRequest,
  updatesDir: string,
): Promise<StageLanUpdateArtifactResult> {
  const sourcePath = path.resolve(parsed.sourcePath);
  const fileName = path.basename(sourcePath);
  if (!isSafeUpdateInstallerFilename(fileName)) {
    return { ok: false, error: 'El nombre del instalador .exe no cumple seguridad LAN.' };
  }
  if (!fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isFile()) {
    return { ok: false, error: 'El instalador origen no existe en disco.' };
  }
  if (!(await verifyFileSha512(sourcePath, parsed.sha512))) {
    return { ok: false, error: 'El hash SHA-512 real no coincide con el declarado.' };
  }
  const updatesRoot = path.resolve(updatesDir);
  fs.mkdirSync(updatesRoot, { recursive: true });
  const targetExe = path.resolve(updatesRoot, fileName);
  const targetYml = path.resolve(updatesRoot, 'latest.yml');
  if (
    !isPathStrictlyInsideRoot(updatesRoot, targetExe) ||
    !isPathStrictlyInsideRoot(updatesRoot, targetYml)
  ) {
    return { ok: false, error: 'La ruta destino de updatesDir es invalida.' };
  }
  if (normalizeComparablePath(sourcePath) !== normalizeComparablePath(targetExe)) {
    const tmpExe = `${targetExe}.tmp-${process.pid}-${Date.now()}`;
    await fs.promises.copyFile(sourcePath, tmpExe);
    if (!(await verifyFileSha512(tmpExe, parsed.sha512))) {
      fs.rmSync(tmpExe, { force: true });
      return { ok: false, error: 'Fallo verificacion SHA-512 durante staging atomico.' };
    }
    fs.renameSync(tmpExe, targetExe);
  }
  const sizeBytes = fs.statSync(targetExe).size;
  const ymlText = [
    `version: ${parsed.version}`,
    'files:',
    `  - url: ${fileName}`,
    `    sha512: ${parsed.sha512}`,
    `    size: ${sizeBytes}`,
    `path: ${fileName}`,
    `sha512: ${parsed.sha512}`,
    `releaseDate: '${new Date().toISOString()}'`,
    '',
  ].join('\n');
  parseLatestYml(ymlText);
  const tmpYml = `${targetYml}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpYml, ymlText, 'utf8');
  fs.renameSync(tmpYml, targetYml);
  return {
    ok: true,
    version: parsed.version,
    fileName,
    sha512: parsed.sha512,
    stagedInstallerPath: targetExe,
    stagedManifestPath: targetYml,
  };
}
