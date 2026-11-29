import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { MessageChannel } from 'node:worker_threads';
import type Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DpapiStoreError,
  loadOrCreateVmk,
  loadWrappedVmk,
  saveWrappedVmk,
  transferVmkOverMessagePort,
  type DpapiBackend,
} from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import {
  hashPassword,
  hashPin,
  isValidPinFormat,
  PIN_MAX_FAILED_ATTEMPTS,
  resetUserPinLockout,
  verifyPassword,
  verifyPin,
  verifyUserPinWithLockout,
} from '../../apps/desktop/src/server/crypto/password-hasher';
import {
  generateRecoveryKey,
  normalizeRecoveryKey,
  RECOVERY_PBKDF2_ITERATIONS,
  RecoveryKeyError,
  unwrapVmkWithRecoveryKey,
  verifyRecoveryKeyLastFour,
  wrapVmkWithRecoveryKey,
} from '../../apps/desktop/src/server/crypto/recovery-key';
import {
  rotateVaultEntryKeyVersion,
  readDecryptedVaultEntry,
  saveEncryptedVaultEntry,
  VaultCipherError,
  wipeBuffer,
} from '../../apps/desktop/src/server/crypto/vault-cipher';
import { closeDatabaseCleanly, openDatabase } from '../../apps/desktop/src/server/db/connection';
import { initializeServerDatabase } from '../../apps/desktop/src/server/db/migrator';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const NOW_ISO = '2026-11-29T13:00:00.000Z';

function createMemoryDpapiBackend(available = true): DpapiBackend {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (plainText: string) => Buffer.from(`dpapi:${plainText}`, 'utf8'),
    decryptString: (cipherBytes: Buffer) => {
      const text = cipherBytes.toString('utf8');
      if (!text.startsWith('dpapi:')) throw new Error('corrupted dpapi envelope');
      return text.slice('dpapi:'.length);
    },
  };
}

function seedFixtureUserAndClient(db: Database.Database): void {
  db.prepare(
    `INSERT INTO users (id, username, full_name, role, password_hash, can_view_secrets_direct, secret_scope, offline_cache_policy, created_at, updated_at)
     VALUES ('u-1', 'admin1', 'Admin Uno', 'SUPERADMIN', 'scrypt$init', 1, 'GLOBAL', 'DISABLED', ?, ?)`,
  ).run(NOW_ISO, NOW_ISO);
  db.prepare(
    `INSERT INTO clients (id, ruc, razon_social, lifecycle_status, posible_retorno, regimen, created_at, updated_at)
     VALUES ('c-1', '20100070970', 'EMPRESA UNO S.A.C.', 'ACTIVO', 0, 'RMT', ?, ?)`,
  ).run(NOW_ISO, NOW_ISO);
}

describe('F1-S2 vault crypto, DPAPI handoff, scrypt PIN lockout & recovery key', () => {
  const handles: Array<{ ws: TempWorkspaceHandle; db: Database.Database | null }> = [];

  afterEach(() => {
    while (handles.length > 0) {
      const item = handles.pop()!;
      if (item.db && item.db.open) closeDatabaseCleanly(item.db);
      item.ws.cleanup();
    }
  });

  async function setupMigratedDb(prefix: string) {
    const ws = createTempWorkspace(prefix);
    const dbPath = ws.resolvePath('contabcore.sqlite');
    const init = await initializeServerDatabase({ dbPath, nowIso: NOW_ISO });
    seedFixtureUserAndClient(init.db);
    const record = { ws, db: init.db as Database.Database | null };
    handles.push(record);
    return { ws, dbPath, record };
  }

  it('cifra en SQLite sin texto plano en disco/WAL y rota version de DEK (v1 -> v2)', async () => {
    const { dbPath, record } = await setupMigratedDb('cc-vault-disk-');
    const db = record.db!;
    const vmk = randomBytes(32);
    const secretPlain = 'ClaveSol$UltraSecreta#2026';

    const saved = saveEncryptedVaultEntry(db, vmk, {
      id: 've-1',
      clientId: 'c-1',
      portalCode: 'SUNAT_SOL',
      label: 'SOL Principal',
      usernamePlain: 'MODDATOS',
      plaintextSecret: secretPlain,
      updatedBy: 'u-1',
      nowIso: NOW_ISO,
    });
    expect(saved.key_version).toBe(1);
    expect(saved.secret_iv.length).toBe(12);
    expect(saved.secret_auth_tag.length).toBe(16);

    const readV1 = readDecryptedVaultEntry(db, vmk, 've-1');
    expect(readV1.secretBuffer.toString('utf8')).toBe(secretPlain);
    wipeBuffer(readV1.secretBuffer);
    expect(readV1.secretBuffer.every((b) => b === 0)).toBe(true);

    // Checkpoint y cierre para escanear bytes fisicos de SQLite sin falso negativo en cache/WAL
    closeDatabaseCleanly(db);
    record.db = null;
    const rawDisk = fs.readFileSync(dbPath);
    expect(rawDisk.includes(Buffer.from(secretPlain, 'utf8'))).toBe(false);

    const reopened = openDatabase(dbPath);
    record.db = reopened;
    const rotated = rotateVaultEntryKeyVersion(reopened, vmk, 've-1', 2, {
      updatedBy: 'u-1',
      nowIso: NOW_ISO,
    });
    expect(rotated.key_version).toBe(2);
    expect(Buffer.compare(rotated.secret_iv, saved.secret_iv)).not.toBe(0);
    expect(Buffer.compare(rotated.secret_ciphertext, saved.secret_ciphertext)).not.toBe(0);

    const readV2 = readDecryptedVaultEntry(reopened, vmk, 've-1');
    expect(readV2.secretBuffer.toString('utf8')).toBe(secretPlain);
    wipeBuffer(readV2.secretBuffer);

    const wrongVmk = randomBytes(32);
    expect(() => readDecryptedVaultEntry(reopened, wrongVmk, 've-1')).toThrow(VaultCipherError);
    try {
      readDecryptedVaultEntry(reopened, wrongVmk, 've-1');
    } catch (err) {
      expect((err as VaultCipherError).code).toBe('VAULT_DECRYPT_AUTH_FAILED');
    }
  });

  it('valida hashing scrypt para contrasena/PIN y bloqueo progresivo al 5o fallo consecutivo', async () => {
    const { record } = await setupMigratedDb('cc-pin-lockout-');
    const db = record.db!;

    const h1 = await hashPassword('ContabCore#2026!');
    const h2 = await hashPassword('ContabCore#2026!');
    expect(h1).not.toBe(h2);
    expect(await verifyPassword('ContabCore#2026!', h1)).toBe(true);
    expect(await verifyPassword('Incorrecta#2026', h1)).toBe(false);
    expect(await verifyPassword('ContabCore#2026!', 'formato-roto')).toBe(false);

    expect(isValidPinFormat('1234')).toBe(true);
    expect(isValidPinFormat('123456')).toBe(true);
    expect(isValidPinFormat('123')).toBe(false);
    expect(isValidPinFormat('12a4')).toBe(false);

    const pinHash = await hashPin('849201');
    expect(await verifyPin('849201', pinHash)).toBe(true);
    db.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').run(pinHash, 'u-1');

    const t0 = new Date('2026-11-29T14:00:00.000Z');
    for (let i = 1; i < PIN_MAX_FAILED_ATTEMPTS; i++) {
      const res = await verifyUserPinWithLockout(db, 'u-1', '000000', t0);
      expect(res.status).toBe('INVALID_PIN');
      expect(res.failedAttempts).toBe(i);
      expect(res.pinLockedUntil).toBeNull();
    }

    const fifth = await verifyUserPinWithLockout(db, 'u-1', '000000', t0);
    expect(fifth.status).toBe('LOCKED');
    expect(fifth.failedAttempts).toBe(5);
    expect(fifth.pinLockedUntil).not.toBeNull();

    // Incluso el PIN correcto debe rechazarse mientras dure la ventana de bloqueo
    const duringLock = await verifyUserPinWithLockout(
      db,
      'u-1',
      '849201',
      new Date('2026-11-29T14:05:00.000Z'),
    );
    expect(duringLock.status).toBe('LOCKED');

    // Al vencer la ventana de bloqueo o resetear manualmente, vuelve a desbloquear y limpia intentos
    const afterExpiry = await verifyUserPinWithLockout(
      db,
      'u-1',
      '849201',
      new Date('2026-11-29T14:20:00.000Z'),
    );
    expect(afterExpiry.status).toBe('UNLOCKED');
    expect(afterExpiry.failedAttempts).toBe(0);

    resetUserPinLockout(db, 'u-1', NOW_ISO);
    const row = db
      .prepare('SELECT pin_failed_attempts, pin_locked_until FROM users WHERE id = ?')
      .get('u-1') as {
      pin_failed_attempts: number;
      pin_locked_until: string | null;
    };
    expect(row.pin_failed_attempts).toBe(0);
    expect(row.pin_locked_until).toBeNull();
  });

  it('genera Recovery Key 256-bit, valida ultimos 4 digitos y envuelve/desenvuelve VMK (PBKDF2 600k)', () => {
    const recoveryKey = generateRecoveryKey();
    expect(recoveryKey).toMatch(/^([0-9A-F]{8}-){7}[0-9A-F]{8}$/);
    const compact = normalizeRecoveryKey(recoveryKey.toLowerCase().replaceAll('-', ' '));
    expect(compact).toHaveLength(64);
    expect(verifyRecoveryKeyLastFour(recoveryKey, recoveryKey.slice(-4).toLowerCase())).toBe(true);
    expect(verifyRecoveryKeyLastFour(recoveryKey, 'ZZZZ')).toBe(false);

    const vmk = randomBytes(32);
    const wrapped = wrapVmkWithRecoveryKey(vmk, recoveryKey);
    expect(wrapped.iterations).toBe(RECOVERY_PBKDF2_ITERATIONS);
    expect(Buffer.from(wrapped.saltBase64, 'base64').length).toBe(16);
    expect(Buffer.from(wrapped.ivBase64, 'base64').length).toBe(12);
    expect(Buffer.from(wrapped.authTagBase64, 'base64').length).toBe(16);

    const unwrapped = unwrapVmkWithRecoveryKey(wrapped, recoveryKey.toLowerCase());
    expect(Buffer.compare(unwrapped, vmk)).toBe(0);
    wipeBuffer(unwrapped);

    const wrongKey = generateRecoveryKey();
    expect(() => unwrapVmkWithRecoveryKey(wrapped, wrongKey)).toThrow(RecoveryKeyError);
    try {
      unwrapVmkWithRecoveryKey(wrapped, wrongKey);
    } catch (err) {
      expect((err as RecoveryKeyError).code).toBe('RECOVERY_KEY_UNWRAP_FAILED');
    }
  });

  it('persiste VMK en archivo DPAPI, ejecuta handoff por MessagePort y destruye copia emisora en RAM', async () => {
    const ws = createTempWorkspace('cc-dpapi-port-');
    handles.push({ ws, db: null });
    const dpapiPath = ws.resolvePath('security/vmk.dpapi');
    const backend = createMemoryDpapiBackend(true);

    const first = loadOrCreateVmk(dpapiPath, backend);
    expect(first.created).toBe(true);
    expect(first.vmk.length).toBe(32);

    const second = loadOrCreateVmk(dpapiPath, backend);
    expect(second.created).toBe(false);
    expect(Buffer.compare(second.vmk, first.vmk)).toBe(0);

    const customVmk = randomBytes(32);
    saveWrappedVmk(dpapiPath, customVmk, backend);
    const loadedCustom = loadWrappedVmk(dpapiPath, backend);
    expect(Buffer.compare(loadedCustom, customVmk)).toBe(0);
    expect(fs.existsSync(`${dpapiPath}.tmp`)).toBe(false);

    expect(() => loadWrappedVmk(dpapiPath, createMemoryDpapiBackend(false))).toThrow(
      DpapiStoreError,
    );

    const { port1, port2 } = new MessageChannel();
    const receivedFrames: Uint8Array[] = [];
    port2.on('message', (msg: { type: string; vmk?: Uint8Array }) => {
      if (msg.type === 'bootstrap:vmk' && msg.vmk) {
        receivedFrames.push(Uint8Array.from(msg.vmk));
        port2.postMessage({ type: 'bootstrap:ack' });
      }
    });

    const senderCopy = Buffer.from(customVmk);
    await transferVmkOverMessagePort(senderCopy, port1, {
      closePortOnFinish: true,
      timeoutMs: 2000,
    });
    port2.close();

    expect(receivedFrames).toHaveLength(1);
    expect(Buffer.compare(Buffer.from(receivedFrames[0]!), customVmk)).toBe(0);
    // La copia en RAM del emisor debe quedar estrictamente sobrescrita con ceros
    expect(senderCopy.every((b) => b === 0)).toBe(true);
  });
});
