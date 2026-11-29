import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { runImmediateTransaction } from '../db/connection';

export const SCRYPT_N = 32768;
export const SCRYPT_R = 8;
export const SCRYPT_P = 1;
export const SCRYPT_KEYLEN = 64;
export const SCRYPT_SALT_BYTES = 16;
export const SCRYPT_MAXMEM_BYTES = 128 * 1024 * 1024;
export const PIN_MAX_FAILED_ATTEMPTS = 5;
export const PIN_LOCK_DURATION_MINUTES = 15;

const PIN_PATTERN = /^\d{4,6}$/;

export type PinAttemptStatus = 'UNLOCKED' | 'INVALID_PIN' | 'LOCKED' | 'NO_PIN_CONFIGURED';

export interface PinAttemptEvaluationInput {
  currentFailedAttempts: number;
  pinLockedUntil: string | null;
  isPinValid: boolean;
  nowUtc?: Date;
  lockMinutes?: number;
}

export interface PinAttemptDecision {
  status: PinAttemptStatus;
  allowed: boolean;
  failedAttempts: number;
  pinLockedUntil: string | null;
}

const mkDecision = (
  status: PinAttemptStatus,
  allowed: boolean,
  failedAttempts: number,
  pinLockedUntil: string | null,
): PinAttemptDecision => ({ status, allowed, failedAttempts, pinLockedUntil });

function scryptAsync(
  secret: string,
  salt: Buffer,
  keylen: number,
  options: crypto.ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(secret, salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

async function hashSecretWithScrypt(plainSecret: string): Promise<string> {
  const salt = crypto.randomBytes(SCRYPT_SALT_BYTES);
  const derived = await scryptAsync(plainSecret, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM_BYTES,
  });
  try {
    return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${derived.toString('base64')}`;
  } finally {
    derived.fill(0);
  }
}

async function verifySecretAgainstScrypt(
  plainSecret: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const salt = Buffer.from(parts[4] ?? '', 'base64');
  const expected = Buffer.from(parts[5] ?? '', 'base64');
  const validParams =
    Number.isInteger(N) &&
    N >= 1024 &&
    Number.isInteger(r) &&
    r >= 1 &&
    Number.isInteger(p) &&
    p >= 1;
  if (!validParams || salt.length === 0 || expected.length === 0) return false;

  const derived = await scryptAsync(plainSecret, salt, expected.length, {
    N,
    r,
    p,
    maxmem: Math.max(SCRYPT_MAXMEM_BYTES, 128 * N * r * 2),
  });
  try {
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } finally {
    derived.fill(0);
  }
}

/** Valida que el PIN rapido contenga unicamente entre 4 y 6 digitos numericos. */
export function isValidPinFormat(pin: string): boolean {
  return PIN_PATTERN.test(pin);
}

/** Genera hash scrypt (N=32768, r=8, p=1, keylen=64) con maxmem explicito para contraseñas. */
export async function hashPassword(plainPassword: string): Promise<string> {
  if (typeof plainPassword !== 'string' || plainPassword.length === 0)
    throw new Error('Contraseña vacia.');
  return hashSecretWithScrypt(plainPassword);
}

/** Verifica una contraseña contra su hash scrypt en tiempo constante. */
export async function verifyPassword(plainPassword: string, storedHash: string): Promise<boolean> {
  if (typeof plainPassword !== 'string' || plainPassword.length === 0 || !storedHash) return false;
  return verifySecretAgainstScrypt(plainPassword, storedHash);
}

/** Genera hash scrypt para PIN rapido de 4 a 6 digitos. */
export async function hashPin(pin: string): Promise<string> {
  if (!isValidPinFormat(pin)) throw new Error('El PIN rapido debe tener entre 4 y 6 digitos.');
  return hashSecretWithScrypt(pin);
}

/** Verifica un PIN rapido de 4 a 6 digitos contra su hash scrypt en tiempo constante. */
export async function verifyPin(pin: string, storedPinHash: string): Promise<boolean> {
  if (!isValidPinFormat(pin) || !storedPinHash) return false;
  return verifySecretAgainstScrypt(pin, storedPinHash);
}

/** Evalua la politica pura de bloqueo al 5.o fallo consecutivo de PIN (DOC-03 §4.3). */
export function evaluatePinAttemptState(input: PinAttemptEvaluationInput): PinAttemptDecision {
  const nowMs = (input.nowUtc ?? new Date()).getTime();
  const lockMinutes = input.lockMinutes ?? PIN_LOCK_DURATION_MINUTES;
  if (input.pinLockedUntil !== null && Date.parse(input.pinLockedUntil) > nowMs) {
    return mkDecision('LOCKED', false, input.currentFailedAttempts, input.pinLockedUntil);
  }
  if (input.isPinValid) return mkDecision('UNLOCKED', true, 0, null);

  const nextAttempts = input.currentFailedAttempts + 1;
  if (nextAttempts >= PIN_MAX_FAILED_ATTEMPTS) {
    return mkDecision(
      'LOCKED',
      false,
      nextAttempts,
      new Date(nowMs + lockMinutes * 60_000).toISOString(),
    );
  }
  return mkDecision('INVALID_PIN', false, nextAttempts, null);
}

/**
 * Verifica el PIN rapido de un usuario en SQLite actualizando pin_failed_attempts y pin_locked_until.
 */
export async function verifyUserPinWithLockout(
  db: Database.Database,
  userId: string,
  pin: string,
  nowUtc = new Date(),
): Promise<PinAttemptDecision> {
  const row = db
    .prepare('SELECT pin_hash, pin_failed_attempts, pin_locked_until FROM users WHERE id = ?')
    .get(userId) as
    | { pin_hash: string | null; pin_failed_attempts: number; pin_locked_until: string | null }
    | undefined;

  if (!row || !row.pin_hash) return mkDecision('NO_PIN_CONFIGURED', false, 0, null);
  if (row.pin_locked_until !== null && Date.parse(row.pin_locked_until) > nowUtc.getTime()) {
    return mkDecision('LOCKED', false, row.pin_failed_attempts, row.pin_locked_until);
  }

  const isPinValid = await verifyPin(pin, row.pin_hash);
  const decision = evaluatePinAttemptState({
    currentFailedAttempts: row.pin_failed_attempts,
    pinLockedUntil: row.pin_locked_until,
    isPinValid,
    nowUtc,
  });

  runImmediateTransaction(db, () => {
    db.prepare(
      'UPDATE users SET pin_failed_attempts = ?, pin_locked_until = ?, updated_at = ? WHERE id = ?',
    ).run(decision.failedAttempts, decision.pinLockedUntil, nowUtc.toISOString(), userId);
  });
  return decision;
}

/**
 * Restablece el contador de fallos y desbloquea el PIN tras autenticacion por contraseña completa.
 */
export function resetUserPinLockout(
  db: Database.Database,
  userId: string,
  nowIso = new Date().toISOString(),
): void {
  runImmediateTransaction(db, () => {
    db.prepare(
      'UPDATE users SET pin_failed_attempts = 0, pin_locked_until = NULL, updated_at = ? WHERE id = ?',
    ).run(nowIso, userId);
  });
}
