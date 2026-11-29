import crypto from 'node:crypto';
import { wipeBuffer } from './vault-cipher';

export const RECOVERY_KEY_ENTROPY_BYTES = 32;
export const RECOVERY_PBKDF2_ITERATIONS = 600_000;
export const RECOVERY_SALT_BYTES = 16;
export const RECOVERY_IV_BYTES = 12;
export const RECOVERY_AUTH_TAG_BYTES = 16;
export const RECOVERY_WRAP_VERSION = 1;

const RECOVERY_WRAP_AAD = Buffer.from('contabcore-vmk-recovery-v1', 'utf8');

export type RecoveryKeyErrorCode =
  'INVALID_RECOVERY_KEY' | 'INVALID_VMK' | 'INVALID_WRAPPED_PAYLOAD' | 'RECOVERY_KEY_UNWRAP_FAILED';

export class RecoveryKeyError extends Error {
  public readonly code: RecoveryKeyErrorCode;

  constructor(code: RecoveryKeyErrorCode, message: string) {
    super(message);
    this.name = 'RecoveryKeyError';
    this.code = code;
  }
}

export interface WrappedVmkRecoveryPayload {
  version: 1;
  kdf: 'PBKDF2-HMAC-SHA256';
  iterations: 600000;
  saltBase64: string;
  ivBase64: string;
  authTagBase64: string;
  ciphertextBase64: string;
}

/**
 * Normaliza una Recovery Key eliminando guiones y espacios y convirtiendo a mayusculas.
 */
export function normalizeRecoveryKey(rawKey: string): string {
  if (typeof rawKey !== 'string') {
    return '';
  }
  return rawKey.replace(/[\s-]+/g, '').toUpperCase();
}

/**
 * Genera una Recovery Key de 256 bits (32 bytes) formateada en 8 bloques hexadecimales legibles.
 */
export function generateRecoveryKey(): string {
  const entropy = crypto.randomBytes(RECOVERY_KEY_ENTROPY_BYTES);
  try {
    const hex = entropy.toString('hex').toUpperCase();
    const blocks: string[] = [];
    for (let offset = 0; offset < hex.length; offset += 8) {
      blocks.push(hex.slice(offset, offset + 8));
    }
    return blocks.join('-');
  } finally {
    wipeBuffer(entropy);
  }
}

/**
 * Verifica los ultimos 4 caracteres de la Recovery Key para la ceremonia de Onboarding (DOC-05 §4.1).
 */
export function verifyRecoveryKeyLastFour(recoveryKey: string, inputLast4: string): boolean {
  const normalizedKey = normalizeRecoveryKey(recoveryKey);
  const normalizedInput = normalizeRecoveryKey(inputLast4);
  if (normalizedKey.length < 4 || normalizedInput.length !== 4) {
    return false;
  }

  const expectedLast4 = Buffer.from(normalizedKey.slice(-4), 'utf8');
  const providedLast4 = Buffer.from(normalizedInput, 'utf8');
  if (expectedLast4.length !== providedLast4.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedLast4, providedLast4);
}

function deriveRecoveryWrappingKey(normalizedKey: string, salt: Buffer): Buffer {
  return crypto.pbkdf2Sync(
    normalizedKey,
    salt,
    RECOVERY_PBKDF2_ITERATIONS,
    RECOVERY_KEY_ENTROPY_BYTES,
    'sha256',
  );
}

/**
 * Envuelve la VMK usando la Recovery Key con PBKDF2-HMAC-SHA256 (600,000 iter) + AES-256-GCM.
 */
export function wrapVmkWithRecoveryKey(
  vmk: Buffer,
  recoveryKey: string,
): WrappedVmkRecoveryPayload {
  if (!Buffer.isBuffer(vmk) || vmk.length !== RECOVERY_KEY_ENTROPY_BYTES) {
    throw new RecoveryKeyError(
      'INVALID_VMK',
      `La VMK debe ser un Buffer de ${RECOVERY_KEY_ENTROPY_BYTES} bytes.`,
    );
  }

  const normalizedKey = normalizeRecoveryKey(recoveryKey);
  if (normalizedKey.length < 16) {
    throw new RecoveryKeyError(
      'INVALID_RECOVERY_KEY',
      'La Recovery Key no cumple la longitud minima requerida.',
    );
  }

  const salt = crypto.randomBytes(RECOVERY_SALT_BYTES);
  const iv = crypto.randomBytes(RECOVERY_IV_BYTES);
  const wrappingKey = deriveRecoveryWrappingKey(normalizedKey, salt);

  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', wrappingKey, iv, {
      authTagLength: RECOVERY_AUTH_TAG_BYTES,
    });
    cipher.setAAD(RECOVERY_WRAP_AAD);
    const ciphertext = Buffer.concat([cipher.update(vmk), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return {
      version: RECOVERY_WRAP_VERSION,
      kdf: 'PBKDF2-HMAC-SHA256',
      iterations: RECOVERY_PBKDF2_ITERATIONS,
      saltBase64: salt.toString('base64'),
      ivBase64: iv.toString('base64'),
      authTagBase64: authTag.toString('base64'),
      ciphertextBase64: ciphertext.toString('base64'),
    };
  } finally {
    wipeBuffer(wrappingKey);
  }
}

/**
 * Desenvuelve la VMK desde wrapped_vmk_recovery verificando integridad GCM con la Recovery Key.
 */
export function unwrapVmkWithRecoveryKey(
  payload: WrappedVmkRecoveryPayload,
  recoveryKey: string,
): Buffer {
  if (
    !payload ||
    payload.version !== RECOVERY_WRAP_VERSION ||
    payload.kdf !== 'PBKDF2-HMAC-SHA256' ||
    payload.iterations < RECOVERY_PBKDF2_ITERATIONS
  ) {
    throw new RecoveryKeyError(
      'INVALID_WRAPPED_PAYLOAD',
      'Formato o parametros KDF de wrapped_vmk_recovery no validos.',
    );
  }

  const normalizedKey = normalizeRecoveryKey(recoveryKey);
  if (normalizedKey.length < 16) {
    throw new RecoveryKeyError('INVALID_RECOVERY_KEY', 'Recovery Key invalida o incompleta.');
  }

  const salt = Buffer.from(payload.saltBase64, 'base64');
  const iv = Buffer.from(payload.ivBase64, 'base64');
  const authTag = Buffer.from(payload.authTagBase64, 'base64');
  const ciphertext = Buffer.from(payload.ciphertextBase64, 'base64');

  if (
    salt.length !== RECOVERY_SALT_BYTES ||
    iv.length !== RECOVERY_IV_BYTES ||
    authTag.length !== RECOVERY_AUTH_TAG_BYTES ||
    ciphertext.length !== RECOVERY_KEY_ENTROPY_BYTES
  ) {
    throw new RecoveryKeyError(
      'INVALID_WRAPPED_PAYLOAD',
      'Dimensiones criptograficas invalidas en wrapped_vmk_recovery.',
    );
  }

  const wrappingKey = deriveRecoveryWrappingKey(normalizedKey, salt);
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', wrappingKey, iv, {
      authTagLength: RECOVERY_AUTH_TAG_BYTES,
    });
    decipher.setAAD(RECOVERY_WRAP_AAD);
    decipher.setAuthTag(authTag);
    const vmk = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    if (vmk.length !== RECOVERY_KEY_ENTROPY_BYTES) {
      wipeBuffer(vmk);
      throw new RecoveryKeyError(
        'RECOVERY_KEY_UNWRAP_FAILED',
        'RECOVERY_KEY_UNWRAP_FAILED: tamaño inesperado de VMK.',
      );
    }
    return vmk;
  } catch (error) {
    if (error instanceof RecoveryKeyError) {
      throw error;
    }
    throw new RecoveryKeyError(
      'RECOVERY_KEY_UNWRAP_FAILED',
      'RECOVERY_KEY_UNWRAP_FAILED: Recovery Key incorrecta o paquete alterado.',
    );
  } finally {
    wipeBuffer(wrappingKey);
  }
}
