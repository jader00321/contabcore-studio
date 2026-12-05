import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCanonicalDownloadPath,
  buildClientFolderName,
  getLimaDateParts,
  isPathStrictlyInsideRoot,
  resolveCollisionFileName,
} from '@contabcore/shared';

export interface DownloadOrganizerParams {
  rootPath: string;
  ruc: string | null;
  razonSocial: string;
  fileName: string;
  dateUtc?: Date;
  existingFileNames?: Iterable<string>;
}

export interface PreparedDownloadTarget {
  folderClient: string;
  yearFolder: string;
  monthFolder: string;
  periodYm: string;
  fileName: string;
  relativePath: string;
  fullPath: string;
  tempPartPath: string;
}

export interface DownloadContextMeta {
  clientId: string;
  ruc: string | null;
  razonSocial: string;
  portalCode: string;
  rootPath: string;
}

export type SessionDownloadEvent =
  | {
      type: 'COMPLETED';
      context: DownloadContextMeta;
      target: PreparedDownloadTarget;
      sha256: string;
      fileSizeBytes: number;
    }
  | {
      type: 'ABORTED';
      context: DownloadContextMeta;
      target: PreparedDownloadTarget;
      state: string;
    }
  | {
      type: 'SECURITY_BLOCKED';
      context: DownloadContextMeta;
      suggestedFileName: string;
      reason: string;
    };

export interface DownloadItemLike {
  getFilename: () => string;
  setSavePath: (savePath: string) => void;
  cancel: () => void;
  once: (event: 'done', listener: (_event: unknown, state: string) => void) => void;
}

export interface ElectronSessionDownloadLike {
  on: (
    event: 'will-download',
    listener: (_event: unknown, item: DownloadItemLike, webContents: unknown) => void,
  ) => void;
}

export class DownloadSecurityError extends Error {
  readonly code: 'PATH_TRAVERSAL_BLOCKED' | 'INVALID_PDF_URL';
  constructor(code: DownloadSecurityError['code'], message: string) {
    super(message);
    this.name = 'DownloadSecurityError';
    this.code = code;
  }
}

const attachedSessions = new WeakSet<object>();

/** Resuelve la ruta raiz canonica <Carpeta_Estudio>\<RUC> - <RAZON SOCIAL> validando anti-traversal. */
export function resolveClientEvidenceRootDir(params: {
  rootPath: string;
  ruc: string | null | undefined;
  razonSocial: string;
}): string {
  const folderName = buildClientFolderName(params.ruc, params.razonSocial);
  const cleanRoot = params.rootPath.replace(/[\\/]+$/, '');
  const clientDir = path.join(cleanRoot, folderName);
  if (!isPathStrictlyInsideRoot(params.rootPath, clientDir)) {
    throw new DownloadSecurityError(
      'PATH_TRAVERSAL_BLOCKED',
      'Ruta de carpeta cliente bloqueada fuera de Carpeta_Estudio.',
    );
  }
  return clientDir;
}

function collectRelativeFilesAndEmptyDirs(
  baseDir: string,
  relPrefix = '',
): { files: string[]; dirsPostOrder: string[] } {
  const files: string[] = [];
  const dirsPostOrder: string[] = [];
  const current = relPrefix ? path.join(baseDir, relPrefix) : baseDir;
  for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
    const rel = relPrefix ? path.join(relPrefix, entry.name) : entry.name;
    if (entry.isDirectory()) {
      const sub = collectRelativeFilesAndEmptyDirs(baseDir, rel);
      files.push(...sub.files);
      dirsPostOrder.push(...sub.dirsPostOrder, path.join(baseDir, rel));
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  return { files, dirsPostOrder };
}

/** Limpia o migra de forma segura una carpeta huerfana SIN_RUC - CLIENTE_<id8> cuando el cliente tiene RUC. */
export function cleanupOrMigrateLegacyClientFolder(params: {
  rootPath: string;
  clientId: string;
  targetDir: string;
  ruc: string | null | undefined;
}): { removedLegacyDir: boolean; migratedFiles: number } {
  const cleanRuc = typeof params.ruc === 'string' ? params.ruc.trim() : '';
  if (!cleanRuc) {
    return { removedLegacyDir: false, migratedFiles: 0 };
  }
  const legacyFolder = buildClientFolderName(null, `CLIENTE_${params.clientId.slice(0, 8)}`);
  const cleanRoot = params.rootPath.replace(/[\\/]+$/, '');
  const legacyDir = path.join(cleanRoot, legacyFolder);
  if (
    legacyDir.toLowerCase() === params.targetDir.toLowerCase() ||
    !isPathStrictlyInsideRoot(params.rootPath, legacyDir) ||
    !isPathStrictlyInsideRoot(params.rootPath, params.targetDir) ||
    !fs.existsSync(legacyDir) ||
    !fs.statSync(legacyDir).isDirectory()
  ) {
    return { removedLegacyDir: false, migratedFiles: 0 };
  }

  const { files, dirsPostOrder } = collectRelativeFilesAndEmptyDirs(legacyDir);
  if (files.length === 0) {
    fs.rmSync(legacyDir, { recursive: true, force: true });
    return { removedLegacyDir: true, migratedFiles: 0 };
  }

  let migratedFiles = 0;
  for (const relFile of files) {
    const src = path.join(legacyDir, relFile);
    const dst = path.join(params.targetDir, relFile);
    if (!isPathStrictlyInsideRoot(params.targetDir, dst) || fs.existsSync(dst)) continue;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    try {
      fs.renameSync(src, dst);
    } catch {
      fs.copyFileSync(src, dst);
      fs.rmSync(src, { force: true });
    }
    migratedFiles += 1;
  }

  for (const dirPath of dirsPostOrder) {
    if (fs.existsSync(dirPath) && fs.readdirSync(dirPath).length === 0) {
      fs.rmdirSync(dirPath);
    }
  }
  const remaining = collectRelativeFilesAndEmptyDirs(legacyDir).files.length;
  if (remaining === 0) {
    fs.rmSync(legacyDir, { recursive: true, force: true });
    return { removedLegacyDir: true, migratedFiles };
  }
  return { removedLegacyDir: false, migratedFiles };
}

/** Valida que no exista path traversal, resuelve carpeta canonica America/Lima, colisiones y ruta .ccpart. */
export function prepareAtomicDownloadTarget(
  params: DownloadOrganizerParams,
): PreparedDownloadTarget {
  const rawName = params.fileName;
  if (
    typeof rawName !== 'string' ||
    rawName.trim().length === 0 ||
    rawName.includes('\0') ||
    rawName.includes('..') ||
    rawName.includes('/') ||
    rawName.includes('\\')
  ) {
    throw new DownloadSecurityError(
      'PATH_TRAVERSAL_BLOCKED',
      `Nombre de descarga rechazado por riesgo de path-traversal: ${String(rawName)}`,
    );
  }

  const now = params.dateUtc ?? new Date();
  const initial = buildCanonicalDownloadPath({
    rootPath: params.rootPath,
    ruc: params.ruc,
    razonSocial: params.razonSocial,
    fileName: rawName,
    dateUtc: now,
  });

  if (!isPathStrictlyInsideRoot(params.rootPath, initial.fullPath)) {
    throw new DownloadSecurityError(
      'PATH_TRAVERSAL_BLOCKED',
      'Ruta canonica generada escapa del directorio autorizado del estudio.',
    );
  }

  const targetDir = path.dirname(initial.fullPath);
  fs.mkdirSync(targetDir, { recursive: true });

  const diskEntries = fs.existsSync(targetDir) ? fs.readdirSync(targetDir) : [];
  const mergedNames = new Set<string>(diskEntries);
  if (params.existingFileNames) {
    for (const extra of params.existingFileNames) mergedNames.add(extra);
  }

  const resolvedName = resolveCollisionFileName(initial.sanitizedFileName, mergedNames);
  const canonical =
    resolvedName === initial.sanitizedFileName
      ? initial
      : buildCanonicalDownloadPath({
          rootPath: params.rootPath,
          ruc: params.ruc,
          razonSocial: params.razonSocial,
          fileName: resolvedName,
          dateUtc: now,
        });

  if (!isPathStrictlyInsideRoot(params.rootPath, canonical.fullPath)) {
    throw new DownloadSecurityError(
      'PATH_TRAVERSAL_BLOCKED',
      'Ruta tras resolucion de colision escapa del directorio autorizado.',
    );
  }

  const partFileName = `.${canonical.sanitizedFileName}.${crypto.randomUUID().slice(0, 8)}.ccpart`;
  const tempPartPath = path.join(path.dirname(canonical.fullPath), partFileName);
  if (!isPathStrictlyInsideRoot(params.rootPath, tempPartPath)) {
    throw new DownloadSecurityError(
      'PATH_TRAVERSAL_BLOCKED',
      'Ruta temporal .ccpart escapa del directorio autorizado.',
    );
  }

  const lima = getLimaDateParts(now);
  return {
    folderClient: canonical.folderClient,
    yearFolder: canonical.yearFolder,
    monthFolder: canonical.monthFolder,
    periodYm: lima.periodYm,
    fileName: canonical.sanitizedFileName,
    relativePath: canonical.relativePath,
    fullPath: canonical.fullPath,
    tempPartPath,
  };
}

/** Renombra atomicamente el temporal .ccpart hacia su nombre canonico final y calcula SHA-256 y bytes. */
export function finalizeAtomicDownload(
  tempPartPath: string,
  finalPath: string,
): { sha256: string; fileSizeBytes: number } {
  if (!fs.existsSync(tempPartPath)) {
    throw new Error(`Archivo temporal inexistente para finalizar descarga: ${tempPartPath}`);
  }
  fs.mkdirSync(path.dirname(finalPath), { recursive: true });
  fs.renameSync(tempPartPath, finalPath);
  const bytes = fs.readFileSync(finalPath);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  return { sha256, fileSizeBytes: bytes.length };
}

/** Elimina de forma idempotente cualquier archivo temporal .ccpart de descargas canceladas o fallidas. */
export function cleanupAbortedDownload(tempPartPath: string): boolean {
  if (!tempPartPath || !fs.existsSync(tempPartPath)) {
    return false;
  }
  fs.rmSync(tempPartPath, { force: true });
  return true;
}

/** Engancha exactamente una vez el interceptor will-download sobre una particion Electron aislada. */
export function attachSessionDownloadOrganizer(
  sessionObj: ElectronSessionDownloadLike,
  contextResolver: (webContents: unknown) => DownloadContextMeta | null,
  onEvent: (event: SessionDownloadEvent) => void | Promise<void>,
): boolean {
  if (attachedSessions.has(sessionObj)) {
    return false;
  }
  attachedSessions.add(sessionObj);

  sessionObj.on('will-download', (_evt, item, webContents) => {
    const context = contextResolver(webContents);
    if (!context) {
      item.cancel();
      return;
    }

    const suggested = item.getFilename();
    let target: PreparedDownloadTarget;
    try {
      target = prepareAtomicDownloadTarget({
        rootPath: context.rootPath,
        ruc: context.ruc,
        razonSocial: context.razonSocial,
        fileName: suggested,
      });
    } catch (err) {
      item.cancel();
      void onEvent({
        type: 'SECURITY_BLOCKED',
        context,
        suggestedFileName: suggested,
        reason: err instanceof Error ? err.message : 'Descarga bloqueada por seguridad.',
      });
      return;
    }

    item.setSavePath(target.tempPartPath);
    item.once('done', (_doneEvt, state) => {
      if (state === 'completed') {
        const finalized = finalizeAtomicDownload(target.tempPartPath, target.fullPath);
        void onEvent({
          type: 'COMPLETED',
          context,
          target,
          sha256: finalized.sha256,
          fileSizeBytes: finalized.fileSizeBytes,
        });
      } else {
        cleanupAbortedDownload(target.tempPartPath);
        void onEvent({ type: 'ABORTED', context, target, state });
      }
    });
  });

  return true;
}

/** Activa la descarga controlada de un visor PDF inline dentro del mismo pipeline will-download. */
export function archiveInlinePdf(
  webContents: { downloadURL: (url: string) => void; getURL?: () => string },
  explicitPdfUrl?: string,
): string {
  const targetUrl = (explicitPdfUrl ?? webContents.getURL?.() ?? '').trim();
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    throw new DownloadSecurityError('INVALID_PDF_URL', 'URL de PDF inline invalida.');
  }
  const okProto =
    parsed.protocol === 'https:' ||
    parsed.protocol === 'blob:' ||
    (parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'));
  if (!okProto) {
    throw new DownloadSecurityError('INVALID_PDF_URL', 'Protocolo no permitido para archivar PDF.');
  }
  webContents.downloadURL(targetUrl);
  return targetUrl;
}
