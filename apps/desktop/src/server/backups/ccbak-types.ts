import fs from 'node:fs';
import path from 'node:path';
import type { UserRole } from '@contabcore/shared';
import type { AdminPasswordWrapPayload } from '../crypto/admin-password-wrap';
import type { WrappedVmkRecoveryPayload } from '../crypto/recovery-key';

const CCBAK_FILE_RE = /^contabcore_(\d{8}_\d{6})_.*\.ccbak$/i;
const CCBAK_TIE_RE = /_(\d{3})\.ccbak$/i;

const compareCcbakNames = (a: string, b: string): number => {
  const tsA = CCBAK_FILE_RE.exec(a)?.[1] ?? '';
  const tsB = CCBAK_FILE_RE.exec(b)?.[1] ?? '';
  if (tsA !== tsB) return tsA.localeCompare(tsB);
  const tieA = Number(CCBAK_TIE_RE.exec(a)?.[1] ?? '0');
  const tieB = Number(CCBAK_TIE_RE.exec(b)?.[1] ?? '0');
  return tieA !== tieB ? tieA - tieB : a.localeCompare(b);
};

/** Lista cronologicamente los archivos .ccbak dentro de una carpeta de respaldo. */
export function listCcbakFilesChronological(backupDir: string): string[] {
  const resolved = path.resolve(backupDir);
  if (!fs.existsSync(resolved)) return [];
  return fs
    .readdirSync(resolved, { withFileTypes: true })
    .filter((e) => e.isFile() && CCBAK_FILE_RE.test(e.name))
    .map((e) => e.name)
    .sort(compareCcbakNames)
    .map((name) => path.join(resolved, name));
}

/** Obtiene la ruta absoluta del respaldo .ccbak valido mas reciente en el directorio. */
export function findLatestCcbakFile(backupDir: string): string | null {
  const files = listCcbakFilesChronological(backupDir);
  return files.length > 0 ? files[files.length - 1]! : null;
}

/** Ejecuta rotacion FIFO conservando exclusivamente las N copias locales mas recientes. */
export function pruneLocalCcbakBackups(backupDir: string, retentionLimit: number): string[] {
  const keep = Math.max(1, Math.trunc(retentionLimit));
  const files = listCcbakFilesChronological(backupDir);
  if (files.length <= keep) return [];
  return files.slice(0, files.length - keep).map((filePath) => {
    fs.rmSync(filePath, { force: true });
    return path.basename(filePath);
  });
}

export type CcbakPayloadKeyMode = 'RECOVERY_KEY_V1' | 'VMK_HKDF_V2';

export type BackupTriggerMode =
  'AUTO_SCHEDULED' | 'AUTO_USB_INSERT' | 'PRE_IMPORT' | 'PRE_RESTORE' | 'MANUAL_SUPERADMIN';

export type CcbakErrorCode =
  'INVALID_RECOVERY_KEY' | 'INVALID_VMK' | 'CCBAK_INTEGRITY_FAILED' | 'CCBAK_BACKUP_FAILED';

/** Error tipado del empaquetador y verificador .ccbak. */
export class CcbakPackagerError extends Error {
  constructor(
    public readonly code: CcbakErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'CcbakPackagerError';
  }
}

export interface CcbakHeaderMetadata {
  format: 'CCBAK1';
  formatVersion: 1;
  kdf: 'PBKDF2-HMAC-SHA256';
  payloadKeyMode?: CcbakPayloadKeyMode;
  pbkdf2Iterations: number;
  saltBase64: string;
  ivLength: 12;
  authTagLength: 16;
  schemaVersion: string;
  createdAt: string;
  studioRuc: string | null;
  originDeviceId: string;
  triggerMode: BackupTriggerMode;
  dbBytes: number;
  dbSha256: string;
  wrappedVmkRecovery: WrappedVmkRecoveryPayload;
  adminPasswordWrap?: AdminPasswordWrapPayload | null;
}

export interface InspectedCcbakFile {
  filePath: string;
  fileSizeBytes: number;
  header: CcbakHeaderMetadata;
  headerJsonBytes: Buffer;
  headerLength: number;
  aad: Buffer;
  ivOffset: number;
  authTagOffset: number;
  ciphertextOffset: number;
}

export interface CreateCcbakBackupOptions {
  triggerMode?: BackupTriggerMode;
  reason?: string;
  triggeredBy?: string | null;
  actorRole?: UserRole | null;
  originDeviceId?: string;
  now?: Date;
  retentionLimit?: number;
  pbkdf2Iterations?: number;
  recordHistory?: boolean;
  recordAudit?: boolean;
  keysDir?: string;
  adminPasswordWrap?: AdminPasswordWrapPayload | null;
  legacyPayloadMode?: CcbakPayloadKeyMode;
}

export interface CcbakBackupReceipt {
  backupId: string;
  fileName: string;
  filePath: string;
  sha256: string;
  sizeBytes: number;
  dbBytes: number;
  createdAt: string;
  schemaVersion: string;
  studioRuc: string | null;
  triggerMode: BackupTriggerMode;
  prunedCount: number;
  prunedFiles: string[];
}
