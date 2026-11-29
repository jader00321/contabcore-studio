import crypto from 'node:crypto';
import type { VaultPortalCode } from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { runImmediateTransaction } from '../db/connection';

export const VAULT_CIPHER_ALGORITHM = 'aes-256-gcm';
export const VAULT_KEY_BYTES = 32;
export const VAULT_IV_BYTES = 12;
export const VAULT_AUTH_TAG_BYTES = 16;

export type VaultCipherErrorCode =
  | 'INVALID_VMK'
  | 'INVALID_KEY_VERSION'
  | 'INVALID_VAULT_CONTEXT'
  | 'VAULT_DECRYPT_AUTH_FAILED'
  | 'VAULT_ENTRY_NOT_FOUND';

export class VaultCipherError extends Error {
  constructor(
    public readonly code: VaultCipherErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'VaultCipherError';
  }
}

export interface VaultAadContext {
  clientId: string;
  portalCode: VaultPortalCode | string;
  vaultEntryId: string;
  keyVersion: number;
}

export interface EncryptedVaultPayload {
  secretCiphertext: Buffer;
  secretIv: Buffer;
  secretAuthTag: Buffer;
  keyVersion: number;
}

export interface SaveVaultEntryInput {
  id: string;
  clientId: string;
  portalCode: VaultPortalCode;
  label: string;
  usernamePlain: string | null;
  plaintextSecret: string | Buffer;
  keyVersion?: number;
  healthStatus?: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR';
  updatedBy?: string | null;
  nowIso?: string;
}

export interface VaultEntryMetadataRow {
  id: string;
  client_id: string;
  portal_code: VaultPortalCode;
  label: string;
  username_plain: string | null;
  secret_ciphertext: Buffer;
  secret_iv: Buffer;
  secret_auth_tag: Buffer;
  key_version: number;
  health_status: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR';
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
  sync_seq: number;
}

function assertKeyVersion(keyVersion: number): void {
  if (!Number.isInteger(keyVersion) || keyVersion < 1) {
    throw new VaultCipherError('INVALID_KEY_VERSION', 'keyVersion debe ser >= 1.');
  }
}

/** Sobrescribe a ceros el contenido en RAM de un Buffer sensible. */
export function wipeBuffer(buffer: Buffer | null | undefined): void {
  if (Buffer.isBuffer(buffer)) buffer.fill(0);
}

/** Construye el AAD criptografico canonico: clientId|portalCode|vaultEntryId|v<keyVersion>. */
export function buildVaultAad(ctx: VaultAadContext): Buffer {
  if (!ctx.clientId.trim() || !String(ctx.portalCode).trim() || !ctx.vaultEntryId.trim()) {
    throw new VaultCipherError('INVALID_VAULT_CONTEXT', 'Contexto AAD incompleto.');
  }
  assertKeyVersion(ctx.keyVersion);
  return Buffer.from(`${ctx.clientId}|${ctx.portalCode}|${ctx.vaultEntryId}|v${ctx.keyVersion}`);
}

/** Deriva la DEK versionada mediante HKDF-SHA256 sobre la VMK. */
export function deriveVaultDek(vmk: Buffer, keyVersion: number): Buffer {
  if (!Buffer.isBuffer(vmk) || vmk.length !== VAULT_KEY_BYTES) {
    throw new VaultCipherError('INVALID_VMK', `La VMK debe ser de ${VAULT_KEY_BYTES} bytes.`);
  }
  assertKeyVersion(keyVersion);
  const info = Buffer.from(`contabcore-vault-v${keyVersion}`, 'utf8');
  return Buffer.from(crypto.hkdfSync('sha256', vmk, Buffer.alloc(0), info, VAULT_KEY_BYTES));
}

function withDekAndAad<T>(
  vmk: Buffer,
  ctx: VaultAadContext,
  fn: (dek: Buffer, aad: Buffer) => T,
): T {
  const dek = deriveVaultDek(vmk, ctx.keyVersion);
  try {
    return fn(dek, buildVaultAad(ctx));
  } finally {
    wipeBuffer(dek);
  }
}

/** Cifra un secreto con AES-256-GCM (IV 96-bit, AuthTag 128-bit) y AAD ligado a empresa/portal/fila. */
export function encryptVaultSecret(
  vmk: Buffer,
  plaintextSecret: string | Buffer,
  context: VaultAadContext,
): EncryptedVaultPayload {
  const secretIv = crypto.randomBytes(VAULT_IV_BYTES);
  const owned = typeof plaintextSecret === 'string' ? Buffer.from(plaintextSecret, 'utf8') : null;
  try {
    return withDekAndAad(vmk, context, (dek, aad) => {
      const cipher = crypto.createCipheriv(VAULT_CIPHER_ALGORITHM, dek, secretIv, {
        authTagLength: VAULT_AUTH_TAG_BYTES,
      });
      cipher.setAAD(aad);
      const ct = Buffer.concat([cipher.update(owned ?? plaintextSecret), cipher.final()]);
      return {
        secretCiphertext: ct,
        secretIv,
        secretAuthTag: cipher.getAuthTag(),
        keyVersion: context.keyVersion,
      };
    });
  } finally {
    wipeBuffer(owned);
  }
}

function throwAuthFailed(): never {
  throw new VaultCipherError('VAULT_DECRYPT_AUTH_FAILED', 'VAULT_DECRYPT_AUTH_FAILED');
}

const isBuf = (v: unknown, len?: number): v is Buffer =>
  Buffer.isBuffer(v) && (len === undefined || v.length === len);

/** Descifra un secreto de boveda validando integridad GCM y AAD; aborta sin filtrar texto ante alteracion. */
export function decryptVaultSecret(
  vmk: Buffer,
  encrypted: EncryptedVaultPayload,
  context: VaultAadContext,
): Buffer {
  const { secretIv: iv, secretAuthTag: tag, secretCiphertext: ct } = encrypted;
  if (!isBuf(iv, VAULT_IV_BYTES) || !isBuf(tag, VAULT_AUTH_TAG_BYTES) || !isBuf(ct)) {
    throwAuthFailed();
  }
  return withDekAndAad(vmk, context, (dek, aad) => {
    try {
      const d = crypto.createDecipheriv(VAULT_CIPHER_ALGORITHM, dek, iv, {
        authTagLength: VAULT_AUTH_TAG_BYTES,
      });
      d.setAAD(aad);
      d.setAuthTag(tag);
      return Buffer.concat([d.update(ct), d.final()]);
    } catch {
      throwAuthFailed();
    }
  });
}

/** Re-cifra un blob de boveda bajo una nueva version de llave limpiando la copia intermedia en RAM. */
export function reencryptVaultEntry(
  vmk: Buffer,
  encrypted: EncryptedVaultPayload,
  currentContext: VaultAadContext,
  targetKeyVersion: number,
): EncryptedVaultPayload {
  const plainBuf = decryptVaultSecret(vmk, encrypted, currentContext);
  try {
    return encryptVaultSecret(vmk, plainBuf, { ...currentContext, keyVersion: targetKeyVersion });
  } finally {
    wipeBuffer(plainBuf);
  }
}

const UPSERT_VAULT_SQL =
  'INSERT INTO vault_entries (id, client_id, portal_code, label, username_plain, secret_ciphertext, secret_iv, secret_auth_tag, key_version, health_status, created_at, updated_at, updated_by, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0) ON CONFLICT(id) DO UPDATE SET label=excluded.label, username_plain=excluded.username_plain, secret_ciphertext=excluded.secret_ciphertext, secret_iv=excluded.secret_iv, secret_auth_tag=excluded.secret_auth_tag, key_version=excluded.key_version, health_status=excluded.health_status, updated_at=excluded.updated_at, updated_by=excluded.updated_by';
const ROTATE_VAULT_SQL =
  'UPDATE vault_entries SET secret_ciphertext=?, secret_iv=?, secret_auth_tag=?, key_version=?, updated_at=?, updated_by=? WHERE id=?';

const cipherArgs = (p: EncryptedVaultPayload) =>
  [p.secretCiphertext, p.secretIv, p.secretAuthTag, p.keyVersion] as const;

function getEntryWithParts(db: Database.Database, vaultEntryId: string) {
  const row = db.prepare('SELECT * FROM vault_entries WHERE id = ?').get(vaultEntryId);
  const entry = row as VaultEntryMetadataRow | undefined;
  if (!entry) throw new VaultCipherError('VAULT_ENTRY_NOT_FOUND', `Inexistente: ${vaultEntryId}`);
  const { secret_ciphertext, secret_iv, secret_auth_tag, key_version } = entry;
  const encrypted: EncryptedVaultPayload = {
    secretCiphertext: secret_ciphertext,
    secretIv: secret_iv,
    secretAuthTag: secret_auth_tag,
    keyVersion: key_version,
  };
  const context: VaultAadContext = {
    clientId: entry.client_id,
    portalCode: entry.portal_code,
    vaultEntryId: entry.id,
    keyVersion: key_version,
  };
  return { entry, encrypted, context };
}

/** Cifra y persiste de forma atomica una credencial en vault_entries (cero secretos en claro en SQLite). */
export function saveEncryptedVaultEntry(
  db: Database.Database,
  vmk: Buffer,
  input: SaveVaultEntryInput,
): VaultEntryMetadataRow {
  const { id, clientId, portalCode, label, usernamePlain } = input;
  const keyVersion = input.keyVersion ?? 1;
  const nowIso = input.nowIso ?? new Date().toISOString();
  const ctx: VaultAadContext = { clientId, portalCode, vaultEntryId: id, keyVersion };
  const enc = encryptVaultSecret(vmk, input.plaintextSecret, ctx);
  const head = [id, clientId, portalCode, label, usernamePlain, ...cipherArgs(enc)];
  const health = input.healthStatus ?? 'SIN_VERIFICAR';
  return runImmediateTransaction(db, () => {
    db.prepare(UPSERT_VAULT_SQL).run(...head, health, nowIso, nowIso, input.updatedBy ?? null);
    return getEntryWithParts(db, id).entry;
  });
}

/** Lee una fila de vault_entries y retorna su secreto descifrado en Buffer verificando su AAD. */
export function readDecryptedVaultEntry(db: Database.Database, vmk: Buffer, vaultEntryId: string) {
  const { entry, encrypted, context } = getEntryWithParts(db, vaultEntryId);
  return { entry, secretBuffer: decryptVaultSecret(vmk, encrypted, context) };
}

/** Rota la version de DEK de una credencial en vault_entries dentro de una transaccion IMMEDIATE. */
export function rotateVaultEntryKeyVersion(
  db: Database.Database,
  vmk: Buffer,
  vaultEntryId: string,
  targetKeyVersion: number,
  options?: { updatedBy?: string | null; nowIso?: string },
): VaultEntryMetadataRow {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  return runImmediateTransaction(db, () => {
    const { entry, encrypted, context } = getEntryWithParts(db, vaultEntryId);
    const rotated = reencryptVaultEntry(vmk, encrypted, context, targetKeyVersion);
    const by = options?.updatedBy ?? entry.updated_by;
    db.prepare(ROTATE_VAULT_SQL).run(...cipherArgs(rotated), nowIso, by, vaultEntryId);
    return getEntryWithParts(db, vaultEntryId).entry;
  });
}
