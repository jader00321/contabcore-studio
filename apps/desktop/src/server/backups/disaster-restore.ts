import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import type { RestoreCcbakMode } from '@contabcore/shared';
import Database from 'better-sqlite3';
import {
  createElectronDpapiBackend,
  saveWrappedVmk,
  type DpapiBackend,
} from '../../main/security/dpapi-vmk-store';
import {
  AdminPasswordWrapError,
  unwrapVmkWithAdminPassword,
  writeAdminPasswordWrapPayload,
} from '../crypto/admin-password-wrap';
import {
  normalizeRecoveryKey,
  RecoveryKeyError,
  unwrapVmkWithRecoveryKey,
} from '../crypto/recovery-key';
import { wipeBuffer } from '../crypto/vault-cipher';
import { closeDatabaseCleanly, createHotSqliteBackup, openDatabase } from '../db/connection';
import {
  CCBAK_AUTH_TAG_BYTES,
  CCBAK_IV_BYTES,
  CcbakPackagerError,
  computeFileSha256Hex,
  deriveCcbakPayloadKey,
  deriveCcbakPayloadKeyV2,
  inspectCcbakHeader,
  verifyCcbakSha256,
  type InspectedCcbakFile,
} from './ccbak-packager';

export type DisasterRestoreErrorCode =
  | 'CCBAK_NOT_FOUND'
  | 'CCBAK_INTEGRITY_FAILED'
  | 'INVALID_RECOVERY_KEY'
  | 'INVALID_ADMIN_CREDENTIALS'
  | 'CCBAK_LEGACY_RECOVERY_KEY_ONLY'
  | 'CCBAK_CORRUPT_DATABASE'
  | 'DPAPI_UNAVAILABLE';

/** Error tipado del motor de restauracion ante desastres. */
export class DisasterRestoreError extends Error {
  constructor(
    public readonly code: DisasterRestoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DisasterRestoreError';
  }
}

export type RestoreCredentialsInput =
  | { mode?: 'RECOVERY_KEY'; recoveryKey: string }
  | { mode: 'ADMIN_PASSWORD'; adminUsername: string; adminPassword: string };

export interface RestoreFromCcbakBaseInput {
  ccbakPath: string;
  targetDbPath: string;
  targetVmkDpapiPath: string;
  dpapiBackend?: DpapiBackend;
  expectedSha256?: string;
  preRestoreBackupDir?: string;
  now?: Date;
}

export type LegacyRestoreFromCcbakInput = RestoreFromCcbakBaseInput & {
  recoveryKey: string;
};

export type RestoreFromCcbakInput = RestoreCredentialsInput & RestoreFromCcbakBaseInput;

export interface RestoreFromCcbakResult {
  restoredDbPath: string;
  restoredVmkDpapiPath: string;
  integrityOk: true;
  clientsCount: number;
  vaultEntriesCount: number;
  preRestoreBackupPath: string | null;
  schemaVersion: string;
  restoredFromCreatedAt: string;
  ccbakSha256: string;
  hasAdminPasswordWrap: boolean;
}

function readEncryptedParts(inspected: InspectedCcbakFile) {
  const fd = fs.openSync(inspected.filePath, 'r');
  try {
    const iv = Buffer.allocUnsafe(CCBAK_IV_BYTES);
    const authTag = Buffer.allocUnsafe(CCBAK_AUTH_TAG_BYTES);
    const ciphertext = Buffer.allocUnsafe(inspected.fileSizeBytes - inspected.ciphertextOffset);
    fs.readSync(fd, iv, 0, CCBAK_IV_BYTES, inspected.ivOffset);
    fs.readSync(fd, authTag, 0, CCBAK_AUTH_TAG_BYTES, inspected.authTagOffset);
    fs.readSync(fd, ciphertext, 0, ciphertext.length, inspected.ciphertextOffset);
    return { iv, authTag, ciphertext };
  } finally {
    fs.closeSync(fd);
  }
}

function unwrapCcbakVmkAndOuterKey(
  inspected: InspectedCcbakFile,
  credentials: RestoreCredentialsInput,
): { vmk: Buffer; outerKey: Buffer } {
  const mode: RestoreCcbakMode = credentials.mode ?? 'RECOVERY_KEY';
  const salt = Buffer.from(inspected.header.saltBase64, 'base64');

  if (mode === 'ADMIN_PASSWORD') {
    if (inspected.header.payloadKeyMode !== 'VMK_HKDF_V2' || !inspected.header.adminPasswordWrap) {
      throw new DisasterRestoreError(
        'CCBAK_LEGACY_RECOVERY_KEY_ONLY',
        'Este respaldo fue creado con una versión anterior y solo admite la Hoja de Resguardo de 16 códigos. Los respaldos nuevos ya permiten restaurar con Usuario y Contraseña Maestra',
      );
    }
    const adminCreds = credentials as { adminUsername: string; adminPassword: string };
    let vmk: Buffer;
    try {
      vmk = unwrapVmkWithAdminPassword(
        inspected.header.adminPasswordWrap,
        adminCreds.adminUsername,
        adminCreds.adminPassword,
      );
    } catch (err) {
      if (err instanceof AdminPasswordWrapError) {
        throw new DisasterRestoreError(
          'INVALID_ADMIN_CREDENTIALS',
          'Usuario o contraseña maestra incorrectos para este respaldo .ccbak.',
        );
      }
      throw err;
    }
    try {
      return { vmk, outerKey: deriveCcbakPayloadKeyV2(vmk, salt) };
    } catch (err) {
      wipeBuffer(vmk);
      throw err;
    }
  }

  const recoveryKey = (credentials as { recoveryKey: string }).recoveryKey;
  if (normalizeRecoveryKey(recoveryKey).length < 16) {
    throw new DisasterRestoreError('INVALID_RECOVERY_KEY', 'Recovery Key invalida o incompleta.');
  }
  let vmk: Buffer;
  try {
    vmk = unwrapVmkWithRecoveryKey(inspected.header.wrappedVmkRecovery, recoveryKey);
  } catch (err) {
    if (err instanceof RecoveryKeyError) {
      throw new DisasterRestoreError('INVALID_RECOVERY_KEY', 'Recovery Key incorrecta.');
    }
    throw err;
  }
  try {
    const outerKey =
      inspected.header.payloadKeyMode === 'VMK_HKDF_V2'
        ? deriveCcbakPayloadKeyV2(vmk, salt)
        : deriveCcbakPayloadKey(recoveryKey, salt, inspected.header.pbkdf2Iterations);
    return { vmk, outerKey };
  } catch (err) {
    wipeBuffer(vmk);
    throw err;
  }
}

function decryptAndExtractCcbakSqlite(
  inspected: InspectedCcbakFile,
  credentials: RestoreCredentialsInput,
): { sqliteBytes: Buffer; vmk: Buffer } {
  const { vmk, outerKey } = unwrapCcbakVmkAndOuterKey(inspected, credentials);
  let decompressed: Buffer | undefined;
  try {
    const { iv, authTag, ciphertext } = readEncryptedParts(inspected);
    let compressed: Buffer;
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', outerKey, iv, {
        authTagLength: CCBAK_AUTH_TAG_BYTES,
      });
      decipher.setAAD(inspected.aad);
      decipher.setAuthTag(authTag);
      compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch {
      throw new DisasterRestoreError('CCBAK_INTEGRITY_FAILED', 'Fallo integridad AES-256-GCM.');
    }
    try {
      decompressed = zlib.gunzipSync(compressed);
    } catch {
      throw new DisasterRestoreError('CCBAK_INTEGRITY_FAILED', 'Fallo descompresion gzip .ccbak.');
    }
    const metaLen = decompressed.length >= 4 ? decompressed.readUInt32BE(0) : 0;
    if (metaLen < 2 || 4 + metaLen >= decompressed.length) {
      throw new DisasterRestoreError(
        'CCBAK_INTEGRITY_FAILED',
        'Manifiesto interno .ccbak corrupto.',
      );
    }
    const sqliteBytes = Buffer.from(decompressed.subarray(4 + metaLen));
    const actualDbSha = crypto.createHash('sha256').update(sqliteBytes).digest('hex').toLowerCase();
    if (
      sqliteBytes.length !== inspected.header.dbBytes ||
      actualDbSha !== inspected.header.dbSha256
    ) {
      wipeBuffer(sqliteBytes);
      throw new DisasterRestoreError('CCBAK_INTEGRITY_FAILED', 'Checksum SQLite interno invalido.');
    }
    return { sqliteBytes, vmk };
  } catch (err) {
    wipeBuffer(vmk);
    throw err;
  } finally {
    wipeBuffer(outerKey);
    wipeBuffer(decompressed);
  }
}

function verifyExtractedSqlite(verifyDbPath: string): {
  clientsCount: number;
  vaultEntriesCount: number;
} {
  let db: Database.Database | null = null;
  try {
    db = new Database(verifyDbPath, { readonly: true, fileMustExist: true });
    const integrity = String(db.pragma('integrity_check', { simple: true })).toLowerCase();
    if (integrity !== 'ok') {
      throw new DisasterRestoreError(
        'CCBAK_CORRUPT_DATABASE',
        `integrity_check fallo: ${integrity}`,
      );
    }
    const clientsRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM clients WHERE is_deleted = 0')
      .get() as { cnt: number };
    const vaultRow = db.prepare('SELECT COUNT(*) AS cnt FROM vault_entries').get() as {
      cnt: number;
    };
    return { clientsCount: clientsRow.cnt, vaultEntriesCount: vaultRow.cnt };
  } catch (err) {
    if (err instanceof DisasterRestoreError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new DisasterRestoreError('CCBAK_CORRUPT_DATABASE', `SQLite invalida en .ccbak: ${msg}`);
  } finally {
    if (db?.open) db.close();
  }
}

async function createPreRestoreSnapshot(
  targetDbPath: string,
  backupDir: string,
  now: Date,
): Promise<string> {
  const dir = path.resolve(backupDir);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const destPath = path.join(dir, `pre-restore-${stamp}.sqlite`);
  let existingDb: Database.Database | null = null;
  try {
    existingDb = openDatabase(targetDbPath);
    await createHotSqliteBackup(existingDb, destPath);
    return destPath;
  } catch {
    const fallbackPath = path.join(dir, `pre-restore-raw-${stamp}.sqlite`);
    fs.copyFileSync(targetDbPath, fallbackPath);
    return fallbackPath;
  } finally {
    if (existingDb) closeDatabaseCleanly(existingDb);
  }
}

function cleanupSqliteSidecars(dbPath: string): void {
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${dbPath}${suffix}`;
    if (fs.existsSync(sidecar)) fs.rmSync(sidecar, { force: true });
  }
}

/** Restaura atomicamente SQLite y re-envuelve VMK con DPAPI del nuevo equipo (< 15 min, OBJ-06). */
export async function restoreFromCcbak(
  input: RestoreFromCcbakInput,
): Promise<RestoreFromCcbakResult>;
export async function restoreFromCcbak(
  input: LegacyRestoreFromCcbakInput,
): Promise<RestoreFromCcbakResult>;
export async function restoreFromCcbak(
  input: RestoreFromCcbakInput | LegacyRestoreFromCcbakInput,
): Promise<RestoreFromCcbakResult> {
  const resolvedCcbak = path.resolve(input.ccbakPath);
  const resolvedTargetDb = path.resolve(input.targetDbPath);
  const resolvedTargetDpapi = path.resolve(input.targetVmkDpapiPath);
  if (!fs.existsSync(resolvedCcbak)) {
    throw new DisasterRestoreError('CCBAK_NOT_FOUND', `Respaldo no encontrado: ${resolvedCcbak}`);
  }

  const dpapiBackend = input.dpapiBackend ?? createElectronDpapiBackend();
  if (!dpapiBackend.isEncryptionAvailable()) {
    throw new DisasterRestoreError('DPAPI_UNAVAILABLE', 'Windows DPAPI no disponible.');
  }
  if (
    input.expectedSha256 !== undefined &&
    !verifyCcbakSha256(resolvedCcbak, input.expectedSha256)
  ) {
    throw new DisasterRestoreError(
      'CCBAK_INTEGRITY_FAILED',
      'SHA-256 del paquete .ccbak no coincide.',
    );
  }

  let inspected: InspectedCcbakFile;
  try {
    inspected = inspectCcbakHeader(resolvedCcbak);
  } catch (err) {
    if (err instanceof CcbakPackagerError) {
      throw new DisasterRestoreError('CCBAK_INTEGRITY_FAILED', err.message);
    }
    throw err;
  }

  const ccbakSha256 = computeFileSha256Hex(resolvedCcbak);
  const { sqliteBytes, vmk } = decryptAndExtractCcbakSqlite(inspected, input);
  const tempVerifyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'contabcore-restore-'));
  const verifyDbPath = path.join(tempVerifyDir, 'verify.sqlite');
  let stageTargetPath: string | null = null;

  try {
    fs.writeFileSync(verifyDbPath, sqliteBytes);
    wipeBuffer(sqliteBytes);
    const counts = verifyExtractedSqlite(verifyDbPath);

    let preRestoreBackupPath: string | null = null;
    if (input.preRestoreBackupDir && fs.existsSync(resolvedTargetDb)) {
      preRestoreBackupPath = await createPreRestoreSnapshot(
        resolvedTargetDb,
        input.preRestoreBackupDir,
        input.now ?? new Date(),
      );
    }

    saveWrappedVmk(resolvedTargetDpapi, vmk, dpapiBackend);
    if (inspected.header.adminPasswordWrap) {
      writeAdminPasswordWrapPayload(
        path.dirname(resolvedTargetDpapi),
        inspected.header.adminPasswordWrap,
      );
    }
    fs.mkdirSync(path.dirname(resolvedTargetDb), { recursive: true });
    cleanupSqliteSidecars(resolvedTargetDb);
    stageTargetPath = `${resolvedTargetDb}.${crypto.randomUUID()}.tmp`;
    fs.copyFileSync(verifyDbPath, stageTargetPath);
    fs.renameSync(stageTargetPath, resolvedTargetDb);
    stageTargetPath = null;
    cleanupSqliteSidecars(resolvedTargetDb);

    return {
      restoredDbPath: resolvedTargetDb,
      restoredVmkDpapiPath: resolvedTargetDpapi,
      integrityOk: true,
      clientsCount: counts.clientsCount,
      vaultEntriesCount: counts.vaultEntriesCount,
      preRestoreBackupPath,
      schemaVersion: inspected.header.schemaVersion,
      restoredFromCreatedAt: inspected.header.createdAt,
      ccbakSha256,
      hasAdminPasswordWrap: Boolean(inspected.header.adminPasswordWrap),
    };
  } finally {
    wipeBuffer(sqliteBytes);
    wipeBuffer(vmk);
    if (stageTargetPath && fs.existsSync(stageTargetPath))
      fs.rmSync(stageTargetPath, { force: true });
    fs.rmSync(tempVerifyDir, { recursive: true, force: true });
  }
}
