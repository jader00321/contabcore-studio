import { randomBytes } from 'node:crypto';
import type Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import {
  decryptVaultSecret,
  readDecryptedVaultEntry,
  saveEncryptedVaultEntry,
  VaultCipherError,
} from '../../apps/desktop/src/server/crypto/vault-cipher';
import { closeDatabaseCleanly } from '../../apps/desktop/src/server/db/connection';
import { initializeServerDatabase } from '../../apps/desktop/src/server/db/migrator';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const NOW_ISO = '2026-11-29T13:05:00.000Z';

function expectAuthFailed(fn: () => unknown, forbiddenPlaintexts: string[] = []): void {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(VaultCipherError);
  const typed = caught as VaultCipherError;
  expect(typed.code).toBe('VAULT_DECRYPT_AUTH_FAILED');
  for (const plain of forbiddenPlaintexts) {
    expect(typed.message).not.toContain(plain);
  }
}

describe('F1-S2 anti-tampering AAD y bloqueo de trasplante entre clientes', () => {
  const handles: Array<{ ws: TempWorkspaceHandle; db: Database.Database | null }> = [];

  afterEach(() => {
    while (handles.length > 0) {
      const item = handles.pop()!;
      if (item.db && item.db.open) closeDatabaseCleanly(item.db);
      item.ws.cleanup();
    }
  });

  async function setupTwoClientsDb() {
    const ws = createTempWorkspace('cc-vault-aad-');
    const dbPath = ws.resolvePath('vault-aad.sqlite');
    const init = await initializeServerDatabase({ dbPath, nowIso: NOW_ISO });
    const db = init.db;
    handles.push({ ws, db });

    db.prepare(
      `INSERT INTO users (id, username, full_name, role, password_hash, can_view_secrets_direct, secret_scope, offline_cache_policy, created_at, updated_at)
       VALUES ('u-1', 'operador1', 'Operador Uno', 'SUPERADMIN', 'scrypt$init', 1, 'GLOBAL', 'DISABLED', ?, ?)`,
    ).run(NOW_ISO, NOW_ISO);

    db.prepare(
      `INSERT INTO clients (id, ruc, razon_social, lifecycle_status, posible_retorno, regimen, created_at, updated_at)
       VALUES
         ('c-a', '20100070970', 'CLIENTE ALFA S.A.C.', 'ACTIVO', 0, 'RMT', ?, ?),
         ('c-b', '20131312955', 'CLIENTE BETA S.A.C.', 'ACTIVO', 0, 'RG', ?, ?)`,
    ).run(NOW_ISO, NOW_ISO, NOW_ISO, NOW_ISO);

    return db;
  }

  it('aborta con VAULT_DECRYPT_AUTH_FAILED si se trasplanta el blob cifrado de Cliente A a Cliente B', async () => {
    const db = await setupTwoClientsDb();
    const vmk = randomBytes(32);
    const secretA = 'Secreto-Cliente-Alfa-111';
    const secretB = 'Secreto-Cliente-Beta-222';

    const rowA = saveEncryptedVaultEntry(db, vmk, {
      id: 've-a',
      clientId: 'c-a',
      portalCode: 'SUNAT_SOL',
      label: 'SOL Alfa',
      usernamePlain: 'USERA',
      plaintextSecret: secretA,
      updatedBy: 'u-1',
      nowIso: NOW_ISO,
    });
    saveEncryptedVaultEntry(db, vmk, {
      id: 've-b',
      clientId: 'c-b',
      portalCode: 'SUNAT_SOL',
      label: 'SOL Beta',
      usernamePlain: 'USERB',
      plaintextSecret: secretB,
      updatedBy: 'u-1',
      nowIso: NOW_ISO,
    });

    // Ataque de sustitucion en BD: trasplantar ciphertext/iv/authTag de A hacia la fila de B
    db.prepare(
      `UPDATE vault_entries
       SET secret_ciphertext = ?, secret_iv = ?, secret_auth_tag = ?, key_version = ?
       WHERE id = 've-b'`,
    ).run(rowA.secret_ciphertext, rowA.secret_iv, rowA.secret_auth_tag, rowA.key_version);

    expectAuthFailed(() => readDecryptedVaultEntry(db, vmk, 've-b'), [secretA, secretB]);
  });

  it('rechaza alteracion de AAD (portalCode, vaultEntryId, keyVersion) y bit-flips en ciphertext/iv/tag', async () => {
    const db = await setupTwoClientsDb();
    const vmk = randomBytes(32);
    const secretA = 'ClaveSol#AAD#Strict2026';

    const rowA = saveEncryptedVaultEntry(db, vmk, {
      id: 've-a',
      clientId: 'c-a',
      portalCode: 'SUNAT_SOL',
      label: 'SOL Alfa',
      usernamePlain: 'USERA',
      plaintextSecret: secretA,
      updatedBy: 'u-1',
      nowIso: NOW_ISO,
    });

    const basePayload = {
      secretCiphertext: Buffer.from(rowA.secret_ciphertext),
      secretIv: Buffer.from(rowA.secret_iv),
      secretAuthTag: Buffer.from(rowA.secret_auth_tag),
      keyVersion: rowA.key_version,
    };

    // Alterar cualquiera de los componentes del AAD canonico debe invalidar el tag GCM
    expectAuthFailed(
      () =>
        decryptVaultSecret(vmk, basePayload, {
          clientId: 'c-b',
          portalCode: 'SUNAT_SOL',
          vaultEntryId: 've-a',
          keyVersion: 1,
        }),
      [secretA],
    );
    expectAuthFailed(
      () =>
        decryptVaultSecret(vmk, basePayload, {
          clientId: 'c-a',
          portalCode: 'AFPNET',
          vaultEntryId: 've-a',
          keyVersion: 1,
        }),
      [secretA],
    );
    expectAuthFailed(
      () =>
        decryptVaultSecret(vmk, basePayload, {
          clientId: 'c-a',
          portalCode: 'SUNAT_SOL',
          vaultEntryId: 've-b',
          keyVersion: 1,
        }),
      [secretA],
    );
    expectAuthFailed(
      () =>
        decryptVaultSecret(vmk, basePayload, {
          clientId: 'c-a',
          portalCode: 'SUNAT_SOL',
          vaultEntryId: 've-a',
          keyVersion: 2,
        }),
      [secretA],
    );

    // Bit-flip de 1 bit en ciphertext, IV y AuthTag
    const ctFlip = Buffer.from(basePayload.secretCiphertext);
    ctFlip[0] = (ctFlip[0] ?? 0) ^ 0x01;
    expectAuthFailed(
      () =>
        decryptVaultSecret(
          vmk,
          { ...basePayload, secretCiphertext: ctFlip },
          { clientId: 'c-a', portalCode: 'SUNAT_SOL', vaultEntryId: 've-a', keyVersion: 1 },
        ),
      [secretA],
    );

    const ivFlip = Buffer.from(basePayload.secretIv);
    ivFlip[0] = (ivFlip[0] ?? 0) ^ 0x01;
    expectAuthFailed(
      () =>
        decryptVaultSecret(
          vmk,
          { ...basePayload, secretIv: ivFlip },
          { clientId: 'c-a', portalCode: 'SUNAT_SOL', vaultEntryId: 've-a', keyVersion: 1 },
        ),
      [secretA],
    );

    const tagFlip = Buffer.from(basePayload.secretAuthTag);
    tagFlip[0] = (tagFlip[0] ?? 0) ^ 0x01;
    expectAuthFailed(
      () =>
        decryptVaultSecret(
          vmk,
          { ...basePayload, secretAuthTag: tagFlip },
          { clientId: 'c-a', portalCode: 'SUNAT_SOL', vaultEntryId: 've-a', keyVersion: 1 },
        ),
      [secretA],
    );
  });
});
