import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

export const VMK_BYTE_LENGTH = 32;
export const DEFAULT_HANDOFF_TIMEOUT_MS = 5000;

export type DpapiStoreErrorCode =
  | 'DPAPI_UNAVAILABLE'
  | 'INVALID_VMK'
  | 'VMK_CORRUPTED'
  | 'VMK_NOT_FOUND'
  | 'VMK_HANDOFF_TIMEOUT'
  | 'VMK_HANDOFF_ACK_INVALID';

export class DpapiStoreError extends Error {
  public readonly code: DpapiStoreErrorCode;
  constructor(code: DpapiStoreErrorCode, message: string) {
    super(message);
    this.name = 'DpapiStoreError';
    this.code = code;
  }
}

export interface DpapiBackend {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

export interface VmkTransferPort {
  postMessage(value: unknown): void;
  on(event: 'message', listener: (payload: unknown) => void): unknown;
  off?(event: 'message', listener: (payload: unknown) => void): unknown;
  removeListener?(event: 'message', listener: (payload: unknown) => void): unknown;
  start?: () => void;
  close?: () => void;
}

/**
 * Construye el adaptador DPAPI nativo usando electron.safeStorage de forma perezosa en Main Process.
 */
export function createElectronDpapiBackend(): DpapiBackend {
  let cached: DpapiBackend | null = null;
  const getSafeStorage = (): DpapiBackend => {
    if (cached) return cached;
    const loaded = createRequire(import.meta.url)('electron') as
      { safeStorage?: DpapiBackend } | string;
    if (typeof loaded === 'string' || !loaded?.safeStorage) {
      throw new DpapiStoreError(
        'DPAPI_UNAVAILABLE',
        'electron.safeStorage no disponible fuera del Main Process.',
      );
    }
    cached = loaded.safeStorage;
    return cached;
  };
  return {
    isEncryptionAvailable: () => getSafeStorage().isEncryptionAvailable(),
    encryptString: (plainText: string) => getSafeStorage().encryptString(plainText),
    decryptString: (encrypted: Buffer) => getSafeStorage().decryptString(encrypted),
  };
}

function assertValidVmk(vmk: Buffer): void {
  if (!Buffer.isBuffer(vmk) || vmk.length !== VMK_BYTE_LENGTH) {
    throw new DpapiStoreError(
      'INVALID_VMK',
      `La VMK debe ser un Buffer de ${VMK_BYTE_LENGTH} bytes.`,
    );
  }
}

function assertDpapiAvailable(backend: DpapiBackend): void {
  if (!backend.isEncryptionAvailable()) {
    throw new DpapiStoreError('DPAPI_UNAVAILABLE', 'El servicio Windows DPAPI no esta disponible.');
  }
}

/**
 * Genera una Vault Master Key criptografica de 256 bits (32 bytes).
 */
export function generateVmk(): Buffer {
  return crypto.randomBytes(VMK_BYTE_LENGTH);
}

/**
 * Envoltorio atomico de la VMK en disco (.tmp -> rename) usando Windows DPAPI.
 */
export function saveWrappedVmk(
  dpapiFilePath: string,
  vmk: Buffer,
  backend: DpapiBackend = createElectronDpapiBackend(),
): void {
  assertValidVmk(vmk);
  assertDpapiAvailable(backend);

  const resolvedPath = path.resolve(dpapiFilePath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  const tempPath = `${resolvedPath}.${crypto.randomUUID()}.tmp`;

  try {
    fs.writeFileSync(tempPath, backend.encryptString(vmk.toString('hex')));
    fs.renameSync(tempPath, resolvedPath);
  } catch (error) {
    if (fs.existsSync(tempPath)) fs.rmSync(tempPath, { force: true });
    throw error;
  }
}

/**
 * Desenvuelve y valida una VMK existente desde vmk.dpapi en disco.
 */
export function loadWrappedVmk(
  dpapiFilePath: string,
  backend: DpapiBackend = createElectronDpapiBackend(),
): Buffer {
  assertDpapiAvailable(backend);
  const resolvedPath = path.resolve(dpapiFilePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new DpapiStoreError('VMK_NOT_FOUND', `No existe archivo DPAPI en ${resolvedPath}`);
  }

  const decodedHex = backend.decryptString(fs.readFileSync(resolvedPath)).trim();
  if (!/^[a-f0-9]{64}$/i.test(decodedHex)) {
    throw new DpapiStoreError('VMK_CORRUPTED', 'El contenido de vmk.dpapi no representa 256 bits.');
  }
  const vmk = Buffer.from(decodedHex, 'hex');
  assertValidVmk(vmk);
  return vmk;
}

/**
 * Carga la VMK desde vmk.dpapi o genera y persiste una nueva si es el primer arranque.
 */
export function loadOrCreateVmk(
  dpapiFilePath: string,
  backend: DpapiBackend = createElectronDpapiBackend(),
): { vmk: Buffer; created: boolean } {
  const resolvedPath = path.resolve(dpapiFilePath);
  if (fs.existsSync(resolvedPath)) {
    return { vmk: loadWrappedVmk(resolvedPath, backend), created: false };
  }
  const vmk = generateVmk();
  try {
    saveWrappedVmk(resolvedPath, vmk, backend);
    return { vmk, created: true };
  } catch (error) {
    vmk.fill(0);
    throw error;
  }
}

/** Guarda de forma atomica una Recovery Key cifrada con DPAPI en disco (.tmp -> rename). */
export function saveWrappedRecoveryKey(
  dpapiFilePath: string,
  recoveryKey: string,
  backend: DpapiBackend = createElectronDpapiBackend(),
): void {
  const cleaned = recoveryKey.replace(/[\s-]+/g, '').trim();
  if (cleaned.length < 32) {
    throw new DpapiStoreError('INVALID_VMK', 'La Recovery Key no tiene entropia suficiente.');
  }
  assertDpapiAvailable(backend);
  const resolvedPath = path.resolve(dpapiFilePath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  const tempPath = `${resolvedPath}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tempPath, backend.encryptString(recoveryKey.trim()));
    fs.renameSync(tempPath, resolvedPath);
  } catch (error) {
    if (fs.existsSync(tempPath)) fs.rmSync(tempPath, { force: true });
    throw error;
  }
}

/** Lee y descifra una Recovery Key almacenada con DPAPI en userData/keys/recovery_key.dpapi. */
export function loadWrappedRecoveryKey(
  dpapiFilePath: string,
  backend: DpapiBackend = createElectronDpapiBackend(),
): string | null {
  const resolvedPath = path.resolve(dpapiFilePath);
  if (!fs.existsSync(resolvedPath)) return null;
  assertDpapiAvailable(backend);
  const plain = backend.decryptString(fs.readFileSync(resolvedPath)).trim();
  if (plain.replace(/[\s-]+/g, '').length < 32) {
    throw new DpapiStoreError('VMK_CORRUPTED', 'El contenido de recovery_key.dpapi esta corrupto.');
  }
  return plain;
}

function unwrapPortPayload(raw: unknown): unknown {
  if (typeof raw === 'object' && raw !== null && 'data' in raw && !('type' in raw)) {
    return (raw as { data: unknown }).data;
  }
  return raw;
}

/**
 * Transfiere una copia de la VMK por MessagePort privado, espera ACK y limpia el buffer origen a ceros.
 */
export async function transferVmkOverMessagePort(
  vmkBuffer: Buffer,
  port: VmkTransferPort,
  options?: { timeoutMs?: number; closePortOnFinish?: boolean },
): Promise<void> {
  assertValidVmk(vmkBuffer);
  const timeoutMs = options?.timeoutMs ?? DEFAULT_HANDOFF_TIMEOUT_MS;
  const closePortOnFinish = options?.closePortOnFinish ?? true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let listener: ((payload: unknown) => void) | undefined;

  try {
    await new Promise<void>((resolve, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new DpapiStoreError('VMK_HANDOFF_TIMEOUT', `Timeout esperando ACK (${timeoutMs} ms).`),
          ),
        timeoutMs,
      );
      listener = (rawPayload: unknown) => {
        const msg = unwrapPortPayload(rawPayload);
        if (
          typeof msg === 'object' &&
          msg !== null &&
          (msg as { type?: unknown }).type === 'bootstrap:ack'
        ) {
          resolve();
          return;
        }
        reject(
          new DpapiStoreError(
            'VMK_HANDOFF_ACK_INVALID',
            'Respuesta inesperada durante handoff de VMK.',
          ),
        );
      };
      port.on('message', listener);
      port.start?.();
      port.postMessage({ type: 'bootstrap:vmk', vmk: Uint8Array.from(vmkBuffer) });
    });
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (listener !== undefined) {
      if (typeof port.off === 'function') port.off('message', listener);
      else if (typeof port.removeListener === 'function') port.removeListener('message', listener);
    }
    if (closePortOnFinish) port.close?.();
    vmkBuffer.fill(0);
  }
}
