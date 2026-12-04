import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { UserRole } from '@contabcore/shared';
import { wipeBuffer } from './vault-cipher';

export const ADMIN_PASSWORD_WRAP_FILENAME = 'vmk_admin_password_wrap.json';
const [ITER, SALT_BYTES, IV_BYTES, TAG_BYTES, VMK_BYTES] = [600_000, 32, 12, 16, 32] as const;
export { ITER as ADMIN_WRAP_PBKDF2_ITERATIONS };
const AAD = Buffer.from('contabcore-admin-vmk-wrap-v1', 'utf8');

export type AdminWrapErrCode = 'INVALID_VMK' | 'INVALID_ADMIN_CREDENTIALS' | 'UNWRAP_FAILED';

export class AdminPasswordWrapError extends Error {
  readonly code: AdminWrapErrCode;
  constructor(code: AdminWrapErrCode, msg: string) {
    super(msg);
    this.name = 'AdminPasswordWrapError';
    this.code = code;
  }
}

export interface AdminPasswordWrapPayload {
  version: 1;
  kdf: 'PBKDF2-HMAC-SHA512';
  iterations: number;
  usernameNormalized: string;
  salt: string;
  iv: string;
  authTag: string;
  ciphertext: string;
  updatedAt: string;
}

type Wrap = AdminPasswordWrapPayload;
const b64 = (s: string) => Buffer.from(s, 'base64');

/** Normaliza el usuario (trim y minúsculas) para derivación KEK determinista. */
export const normalizeUsername = (u: string): string => (u || '').trim().toLowerCase();

function deriveKek(normUser: string, pass: string, salt: Buffer, iterations: number): Buffer {
  const input = Buffer.from(`${normUser}\0${pass}`, 'utf8');
  try {
    return crypto.pbkdf2Sync(input, salt, iterations, VMK_BYTES, 'sha512');
  } finally {
    wipeBuffer(input);
  }
}

/** Valida estructuralmente el sobre cifrado vmk_admin_password_wrap.json. */
export function isValidAdminPasswordWrapPayload(raw: unknown): raw is AdminPasswordWrapPayload {
  if (!raw || typeof raw !== 'object') return false;
  const w = raw as Record<string, unknown>;
  const okIter = Number.isInteger(w.iterations) && Number(w.iterations) >= 600_000;
  if (w.version !== 1 || w.kdf !== 'PBKDF2-HMAC-SHA512' || !okIter) return false;
  if (typeof w.usernameNormalized !== 'string' || w.usernameNormalized.length < 3) return false;
  const lens = [SALT_BYTES, IV_BYTES, TAG_BYTES, VMK_BYTES] as const;
  return (['salt', 'iv', 'authTag', 'ciphertext'] as const).every(
    (k, i) => typeof w[k] === 'string' && b64(w[k] as string).length === lens[i],
  );
}

/** Envuelve la VMK con PBKDF2-HMAC-SHA512 (600k iter, sal 32B) y AES-256-GCM. */
export function wrapVmkWithAdminPassword(
  v: Buffer,
  u: string,
  p: string,
  updatedAt = new Date().toISOString(),
): Wrap {
  if (!Buffer.isBuffer(v) || v.length !== VMK_BYTES)
    throw new AdminPasswordWrapError('INVALID_VMK', 'VMK debe ser 32 bytes.');
  const usernameNormalized = normalizeUsername(u);
  if (usernameNormalized.length < 3 || !p)
    throw new AdminPasswordWrapError('INVALID_ADMIN_CREDENTIALS', 'Credenciales inválidas.');
  const [salt, iv] = [crypto.randomBytes(SALT_BYTES), crypto.randomBytes(IV_BYTES)];
  const kek = deriveKek(usernameNormalized, p, salt, ITER);
  try {
    const c = crypto.createCipheriv('aes-256-gcm', kek, iv, { authTagLength: TAG_BYTES });
    c.setAAD(AAD);
    const ciphertext = Buffer.concat([c.update(v), c.final()]).toString('base64');
    return {
      version: 1,
      kdf: 'PBKDF2-HMAC-SHA512',
      iterations: ITER,
      usernameNormalized,
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      authTag: c.getAuthTag().toString('base64'),
      ciphertext,
      updatedAt,
    };
  } finally {
    wipeBuffer(kek);
  }
}

/** Desenvuelve la VMK validando usuario normalizado y contraseña maestra del SUPERADMIN. */
export function unwrapVmkWithAdminPassword(p: Wrap, user: string, pass: string): Buffer {
  const norm = normalizeUsername(user);
  if (
    !isValidAdminPasswordWrapPayload(p) ||
    norm.length < 3 ||
    !pass ||
    norm !== p.usernameNormalized
  )
    throw new AdminPasswordWrapError('INVALID_ADMIN_CREDENTIALS', 'Credenciales incorrectos.');
  const kek = deriveKek(norm, pass, b64(p.salt), p.iterations);
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', kek, b64(p.iv), { authTagLength: TAG_BYTES });
    d.setAAD(AAD);
    d.setAuthTag(b64(p.authTag));
    const vmk = Buffer.concat([d.update(b64(p.ciphertext)), d.final()]);
    if (vmk.length !== VMK_BYTES) {
      wipeBuffer(vmk);
      throw new Error('LEN');
    }
    return vmk;
  } catch (err) {
    if (err instanceof AdminPasswordWrapError) throw err;
    throw new AdminPasswordWrapError('UNWRAP_FAILED', 'Usuario o clave incorrectos.');
  } finally {
    wipeBuffer(kek);
  }
}

/** Persiste atómicamente keys/vmk_admin_password_wrap.json en disco. */
export function writeAdminPasswordWrapPayload(dir: string, wrap: AdminPasswordWrapPayload): void {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, ADMIN_PASSWORD_WRAP_FILENAME);
  const tmp = `${target}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(wrap, null, 2), 'utf8');
    fs.renameSync(tmp, target);
  } finally {
    if (fs.existsSync(tmp)) fs.rmSync(tmp, { force: true });
  }
}

/** Envuelve la VMK con clave maestra y persiste vmk_admin_password_wrap.json. */
export const saveVmkAdminPasswordWrapFile = (
  d: string,
  v: Buffer,
  u: string,
  p: string,
  ts?: string,
) => {
  const w = wrapVmkWithAdminPassword(v, u, p, ts);
  writeAdminPasswordWrapPayload(d, w);
  return w;
};

/** Lee y valida keys/vmk_admin_password_wrap.json si existe en disco. */
export function readVmkAdminPasswordWrapFile(dir: string): AdminPasswordWrapPayload | null {
  const p = path.join(dir, ADMIN_PASSWORD_WRAP_FILENAME);
  if (!fs.existsSync(p)) return null;
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(p, 'utf8'));
    return isValidAdminPasswordWrapPayload(raw) ? raw : null;
  } catch {
    return null;
  }
}

/** Crea oportunistamente vmk_admin_password_wrap.json al entrar SUPERADMIN con clave (nunca PIN). */
export function ensureAdminPasswordWrapOnLogin(i: {
  keysDir?: string;
  vmk: Buffer;
  role: UserRole;
  isPinMode: boolean;
  username: string;
  password?: string;
  nowIso?: string;
}): boolean {
  if (i.isPinMode || i.role !== 'SUPERADMIN' || !i.keysDir || !i.password) return false;
  if (readVmkAdminPasswordWrapFile(i.keysDir)) return false;
  saveVmkAdminPasswordWrapFile(i.keysDir, i.vmk, i.username, i.password, i.nowIso);
  return true;
}
