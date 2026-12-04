import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type Database from 'better-sqlite3';
import {
  isValidAdminPasswordWrapPayload,
  readVmkAdminPasswordWrapFile,
} from '../crypto/admin-password-wrap';
import { normalizeRecoveryKey, wrapVmkWithRecoveryKey } from '../crypto/recovery-key';
import { wipeBuffer } from '../crypto/vault-cipher';
import { createHotSqliteBackup } from '../db/connection';
import { recordBackupHistoryAndAudit } from './backup-history-repo';
import {
  CcbakPackagerError,
  pruneLocalCcbakBackups,
  type BackupTriggerMode,
  type CcbakBackupReceipt,
  type CcbakHeaderMetadata,
  type CreateCcbakBackupOptions,
  type InspectedCcbakFile,
} from './ccbak-types';

export * from './ccbak-types';

export const CCBAK_MAGIC = 'CCBAK1';
export const CCBAK_MAGIC_BUF = Buffer.from(CCBAK_MAGIC, 'ascii');
export const CCBAK_DEFAULT_PBKDF2_ITERATIONS = 600_000;
export const CCBAK_SALT_BYTES = 16;
export const CCBAK_IV_BYTES = 12;
export const CCBAK_AUTH_TAG_BYTES = 16;
export const CCBAK_HEADER_SHA_BYTES = 32;
export const DEFAULT_LOCAL_BACKUP_RETENTION = 14;
const CCBAK_PAYLOAD_HKDF_INFO = Buffer.from('contabcore-ccbak-payload-v2', 'utf8');
const MAX_HEADER_BYTES = 1_048_576;

/** Calcula SHA-256 en streaming por bloques de 64 KiB sobre un archivo en disco. */
export function computeFileSha256Hex(filePath: string): string {
  const fd = fs.openSync(path.resolve(filePath), 'r');
  const hash = crypto.createHash('sha256');
  const chunk = Buffer.allocUnsafe(65_536);
  try {
    let n = fs.readSync(fd, chunk, 0, chunk.length, null);
    while (n > 0) {
      hash.update(chunk.subarray(0, n));
      n = fs.readSync(fd, chunk, 0, chunk.length, null);
    }
    return hash.digest('hex').toLowerCase();
  } finally {
    fs.closeSync(fd);
  }
}

/** Compara en tiempo constante el SHA-256 real de un .ccbak contra el valor esperado. */
export function verifyCcbakSha256(filePath: string, expectedSha256: string): boolean {
  const expected = expectedSha256.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expected) || !fs.existsSync(filePath)) return false;
  const actual = computeFileSha256Hex(filePath);
  return crypto.timingSafeEqual(Buffer.from(actual, 'utf8'), Buffer.from(expected, 'utf8'));
}

/** Deriva la llave AES-256 del contenedor .ccbak con PBKDF2-HMAC-SHA256. */
export function deriveCcbakPayloadKey(
  recoveryKey: string,
  salt: Buffer,
  iterations = CCBAK_DEFAULT_PBKDF2_ITERATIONS,
): Buffer {
  const normalized = normalizeRecoveryKey(recoveryKey);
  if (normalized.length < 16) {
    throw new CcbakPackagerError('INVALID_RECOVERY_KEY', 'Recovery Key invalida o incompleta.');
  }
  return crypto.pbkdf2Sync(normalized, salt, iterations, 32, 'sha256');
}

/** Deriva la llave AES-256 del contenedor .ccbak (v2) mediante HKDF-SHA256 sobre la VMK. */
export function deriveCcbakPayloadKeyV2(vmk: Buffer, salt: Buffer): Buffer {
  if (!Buffer.isBuffer(vmk) || vmk.length !== 32) {
    throw new CcbakPackagerError('INVALID_VMK', 'La VMK debe tener exactamente 32 bytes.');
  }
  return Buffer.from(crypto.hkdfSync('sha256', vmk, salt, CCBAK_PAYLOAD_HKDF_INFO, 32));
}

function assertValidHeader(raw: unknown): CcbakHeaderMetadata {
  const h = raw as Partial<CcbakHeaderMetadata> | null;
  const modeOk =
    h?.payloadKeyMode === undefined ||
    h.payloadKeyMode === 'RECOVERY_KEY_V1' ||
    h.payloadKeyMode === 'VMK_HKDF_V2';
  const adminWrapOk =
    h?.adminPasswordWrap === undefined ||
    h.adminPasswordWrap === null ||
    isValidAdminPasswordWrapPayload(h.adminPasswordWrap);
  const ok =
    h?.format === 'CCBAK1' &&
    h.formatVersion === 1 &&
    h.kdf === 'PBKDF2-HMAC-SHA256' &&
    modeOk &&
    adminWrapOk &&
    Number.isInteger(h.pbkdf2Iterations) &&
    (h.pbkdf2Iterations ?? 0) >= 1000 &&
    typeof h.saltBase64 === 'string' &&
    Buffer.from(h.saltBase64, 'base64').length === CCBAK_SALT_BYTES &&
    h.ivLength === CCBAK_IV_BYTES &&
    h.authTagLength === CCBAK_AUTH_TAG_BYTES &&
    typeof h.schemaVersion === 'string' &&
    typeof h.createdAt === 'string' &&
    typeof h.originDeviceId === 'string' &&
    Number.isInteger(h.dbBytes) &&
    (h.dbBytes ?? 0) > 0 &&
    typeof h.dbSha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(h.dbSha256) &&
    Boolean(h.wrappedVmkRecovery);
  if (!ok) throw new CcbakPackagerError('CCBAK_INTEGRITY_FAILED', 'Cabecera CCBAK1 invalida.');
  return h as CcbakHeaderMetadata;
}

/** Valida la firma magica CCBAK1, el SHA-256 de cabecera y los desplazamientos del contenedor. */
export function inspectCcbakHeader(filePath: string): InspectedCcbakFile {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new CcbakPackagerError('CCBAK_INTEGRITY_FAILED', `No encontrado: ${resolved}`);
  }
  const fileSizeBytes = fs.statSync(resolved).size;
  const fixedMin = 10 + CCBAK_HEADER_SHA_BYTES + CCBAK_IV_BYTES + CCBAK_AUTH_TAG_BYTES;
  if (fileSizeBytes <= fixedMin + 2) {
    throw new CcbakPackagerError('CCBAK_INTEGRITY_FAILED', 'Archivo .ccbak truncado.');
  }
  const fd = fs.openSync(resolved, 'r');
  try {
    const prefix = Buffer.allocUnsafe(10);
    fs.readSync(fd, prefix, 0, 10, 0);
    if (!prefix.subarray(0, 6).equals(CCBAK_MAGIC_BUF)) {
      throw new CcbakPackagerError('CCBAK_INTEGRITY_FAILED', 'Firma magica CCBAK1 invalida.');
    }
    const headerLength = prefix.readUInt32BE(6);
    if (
      headerLength < 2 ||
      headerLength > MAX_HEADER_BYTES ||
      fixedMin + headerLength >= fileSizeBytes
    ) {
      throw new CcbakPackagerError('CCBAK_INTEGRITY_FAILED', 'Longitud de cabecera invalida.');
    }
    const buf = Buffer.allocUnsafe(headerLength + CCBAK_HEADER_SHA_BYTES);
    fs.readSync(fd, buf, 0, buf.length, 10);
    const headerJsonBytes = buf.subarray(0, headerLength);
    const computedHash = crypto.createHash('sha256').update(headerJsonBytes).digest();
    if (!crypto.timingSafeEqual(buf.subarray(headerLength), computedHash)) {
      throw new CcbakPackagerError('CCBAK_INTEGRITY_FAILED', 'Checksum de cabecera alterado.');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(headerJsonBytes.toString('utf8'));
    } catch {
      throw new CcbakPackagerError('CCBAK_INTEGRITY_FAILED', 'JSON de cabecera corrupto.');
    }
    const header = assertValidHeader(parsed);
    const ivOffset = 10 + headerLength + CCBAK_HEADER_SHA_BYTES;
    const authTagOffset = ivOffset + CCBAK_IV_BYTES;
    return {
      filePath: resolved,
      fileSizeBytes,
      header,
      headerJsonBytes,
      headerLength,
      aad: Buffer.concat([prefix, headerJsonBytes]),
      ivOffset,
      authTagOffset,
      ciphertextOffset: authTagOffset + CCBAK_AUTH_TAG_BYTES,
    };
  } finally {
    fs.closeSync(fd);
  }
}

function buildUniqueCcbakPath(backupDir: string, now: Date, rawReason: string): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}_${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}`;
  const reason =
    rawReason
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'manual';
  const base = `contabcore_${stamp}_${reason}`;
  let candidate = path.join(backupDir, `${base}.ccbak`);
  for (let seq = 2; fs.existsSync(candidate); seq++) {
    candidate = path.join(backupDir, `${base}_${String(seq).padStart(3, '0')}.ccbak`);
  }
  return candidate;
}

/** Genera respaldo en caliente SQLite + gzip + AES-256-GCM (.ccbak), registra historial y rota copias. */
export async function createCcbakBackup(
  db: Database.Database,
  vmk: Buffer,
  recoveryKey: string,
  backupDir: string,
  options?: CreateCcbakBackupOptions,
): Promise<CcbakBackupReceipt> {
  if (!Buffer.isBuffer(vmk) || vmk.length !== 32) {
    throw new CcbakPackagerError('INVALID_VMK', 'La VMK debe tener exactamente 32 bytes.');
  }
  if (normalizeRecoveryKey(recoveryKey).length < 16) {
    throw new CcbakPackagerError('INVALID_RECOVERY_KEY', 'Recovery Key invalida.');
  }
  const pbkdf2Iterations = options?.pbkdf2Iterations ?? CCBAK_DEFAULT_PBKDF2_ITERATIONS;
  if (!Number.isInteger(pbkdf2Iterations) || pbkdf2Iterations < 1000) {
    throw new CcbakPackagerError('CCBAK_BACKUP_FAILED', 'pbkdf2Iterations invalido.');
  }

  const now = options?.now ?? new Date();
  const nowIso = now.toISOString();
  const triggerMode: BackupTriggerMode = options?.triggerMode ?? 'MANUAL_SUPERADMIN';
  const originDeviceId = options?.originDeviceId ?? 'SERVER_MAIN';
  const resolvedDir = path.resolve(backupDir);
  fs.mkdirSync(resolvedDir, { recursive: true });

  const studio = db.prepare("SELECT * FROM studio_settings WHERE id = 'default'").get() as
    { studio_ruc?: string | null; backup_retention_local?: number } | undefined;
  const mig = db
    .prepare('SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1')
    .get() as { version: string } | undefined;
  const studioRuc = studio?.studio_ruc ?? null;
  const retentionLimit =
    options?.retentionLimit ?? studio?.backup_retention_local ?? DEFAULT_LOCAL_BACKUP_RETENTION;
  const schemaVersion = mig?.version ?? '001';

  const tempSqlitePath = path.join(resolvedDir, `.tmp-hot-${crypto.randomUUID()}.sqlite`);
  const targetPath = buildUniqueCcbakPath(resolvedDir, now, options?.reason ?? triggerMode);
  const tempCcbakPath = `${targetPath}.${crypto.randomUUID()}.tmp`;
  let snapshotBuffer: Buffer | undefined;
  let rawContainer: Buffer | undefined;
  let outerKey: Buffer | undefined;

  try {
    await createHotSqliteBackup(db, tempSqlitePath);
    snapshotBuffer = fs.readFileSync(tempSqlitePath);
    const dbBytes = snapshotBuffer.length;
    const dbSha256 = crypto.createHash('sha256').update(snapshotBuffer).digest('hex').toLowerCase();
    const innerMeta = Buffer.from(
      JSON.stringify({
        schemaVersion,
        createdAt: nowIso,
        studioRuc,
        originDeviceId,
        triggerMode,
        dbBytes,
        dbSha256,
        studioSettingsSnapshot: studio ?? null,
      }),
      'utf8',
    );
    const innerLen = Buffer.allocUnsafe(4);
    innerLen.writeUInt32BE(innerMeta.length, 0);
    rawContainer = Buffer.concat([innerLen, innerMeta, snapshotBuffer]);
    const compressed = zlib.gzipSync(rawContainer);

    const salt = crypto.randomBytes(CCBAK_SALT_BYTES);
    const iv = crypto.randomBytes(CCBAK_IV_BYTES);
    const payloadKeyMode = options?.legacyPayloadMode ?? 'VMK_HKDF_V2';
    const inferredKeysDir = options?.keysDir ?? path.join(path.dirname(resolvedDir), 'keys');
    const adminPasswordWrap =
      payloadKeyMode === 'VMK_HKDF_V2'
        ? options?.adminPasswordWrap !== undefined
          ? options.adminPasswordWrap
          : readVmkAdminPasswordWrapFile(inferredKeysDir)
        : null;
    const headerMeta: CcbakHeaderMetadata = {
      format: 'CCBAK1',
      formatVersion: 1,
      kdf: 'PBKDF2-HMAC-SHA256',
      ...(payloadKeyMode === 'VMK_HKDF_V2' ? { payloadKeyMode } : {}),
      pbkdf2Iterations,
      saltBase64: salt.toString('base64'),
      ivLength: 12,
      authTagLength: 16,
      schemaVersion,
      createdAt: nowIso,
      studioRuc,
      originDeviceId,
      triggerMode,
      dbBytes,
      dbSha256,
      wrappedVmkRecovery: wrapVmkWithRecoveryKey(vmk, recoveryKey),
      ...(adminPasswordWrap ? { adminPasswordWrap } : {}),
    };
    const headerJsonBytes = Buffer.from(JSON.stringify(headerMeta), 'utf8');
    const headerLenBuf = Buffer.allocUnsafe(4);
    headerLenBuf.writeUInt32BE(headerJsonBytes.length, 0);
    const headerHashBuf = crypto.createHash('sha256').update(headerJsonBytes).digest();
    const aad = Buffer.concat([CCBAK_MAGIC_BUF, headerLenBuf, headerJsonBytes]);

    outerKey =
      payloadKeyMode === 'VMK_HKDF_V2'
        ? deriveCcbakPayloadKeyV2(vmk, salt)
        : deriveCcbakPayloadKey(recoveryKey, salt, pbkdf2Iterations);
    const cipher = crypto.createCipheriv('aes-256-gcm', outerKey, iv, {
      authTagLength: CCBAK_AUTH_TAG_BYTES,
    });
    cipher.setAAD(aad);
    const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);

    fs.writeFileSync(
      tempCcbakPath,
      Buffer.concat([aad, headerHashBuf, iv, cipher.getAuthTag(), ciphertext]),
    );
    fs.renameSync(tempCcbakPath, targetPath);

    const sha256 = computeFileSha256Hex(targetPath);
    const sizeBytes = fs.statSync(targetPath).size;
    const fileName = path.basename(targetPath);
    const backupId =
      options?.recordHistory === false
        ? crypto.randomUUID()
        : recordBackupHistoryAndAudit(
            db,
            {
              targetType: 'LOCAL',
              fileName,
              destinationPathOrId: targetPath,
              sizeBytes,
              sha256,
              status: 'EXITOSO',
              triggerMode,
              triggeredBy: options?.triggeredBy,
              actorRole: options?.actorRole,
              originDeviceId,
              eventType: 'BACKUP_LOCAL_CREATED',
              summary: `Respaldo local cifrado .ccbak creado: ${fileName}`,
              metadata: { destination: 'LOCAL_PC_MAIN', triggerMode, fileName, sha256, sizeBytes },
              createdAt: nowIso,
            },
            { recordAudit: options?.recordAudit },
          );
    const prunedFiles = pruneLocalCcbakBackups(resolvedDir, retentionLimit);
    return {
      backupId,
      fileName,
      filePath: targetPath,
      sha256,
      sizeBytes,
      dbBytes,
      createdAt: nowIso,
      schemaVersion,
      studioRuc,
      triggerMode,
      prunedCount: prunedFiles.length,
      prunedFiles,
    };
  } catch (err) {
    if (fs.existsSync(tempCcbakPath)) fs.rmSync(tempCcbakPath, { force: true });
    throw err;
  } finally {
    wipeBuffer(snapshotBuffer);
    wipeBuffer(rawContainer);
    wipeBuffer(outerKey);
    if (fs.existsSync(tempSqlitePath)) fs.rmSync(tempSqlitePath, { force: true });
  }
}
