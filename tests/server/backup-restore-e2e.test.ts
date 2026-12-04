import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  loadWrappedVmk,
  type DpapiBackend,
} from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import {
  AuthorizedUsbWatcher,
  type RemovableUsbVolume,
} from '../../apps/desktop/src/main/usb/authorized-usb-watcher';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import {
  createCcbakBackup,
  inspectCcbakHeader,
  listCcbakFilesChronological,
  verifyCcbakSha256,
} from '../../apps/desktop/src/server/backups/ccbak-packager';
import {
  DisasterRestoreError,
  restoreFromCcbak,
} from '../../apps/desktop/src/server/backups/disaster-restore';
import {
  enforceDriveRetention,
  GoogleDriveBackupClient,
  GOOGLE_DRIVE_SCOPE,
} from '../../apps/desktop/src/server/backups/google-drive-client';
import {
  readVmkAdminPasswordWrapFile,
  saveVmkAdminPasswordWrapFile,
} from '../../apps/desktop/src/server/crypto/admin-password-wrap';
import { generateRecoveryKey } from '../../apps/desktop/src/server/crypto/recovery-key';
import {
  readDecryptedVaultEntry,
  saveEncryptedVaultEntry,
  wipeBuffer,
} from '../../apps/desktop/src/server/crypto/vault-cipher';
import { closeDatabaseCleanly, openDatabase } from '../../apps/desktop/src/server/db/connection';
import { initializeServerDatabase } from '../../apps/desktop/src/server/db/migrator';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const NOW_ISO = '2026-11-30T14:00:00.000Z';
const SOL_SECRET = 'ClaveSolSecreta_2026!';

const createTaggedDpapi = (tag: string): DpapiBackend => ({
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(`${tag}:${plain}`, 'utf8'),
  decryptString: (cipher) => {
    const txt = cipher.toString('utf8');
    if (!txt.startsWith(`${tag}:`)) throw new Error(`DPAPI mismatch for ${tag}`);
    return txt.slice(tag.length + 1);
  },
});

function seedFixture(db: Awaited<ReturnType<typeof initializeServerDatabase>>['db'], vmk: Buffer) {
  db.prepare(
    "INSERT INTO studio_settings (id, studio_name, studio_ruc, downloads_root_path, updated_at) VALUES ('default', 'Estudio Piura', '20100070970', 'C:\\\\Estudio', ?)",
  ).run(NOW_ISO);
  db.prepare(
    "INSERT INTO users (id, username, full_name, role, password_hash, can_view_secrets_direct, secret_scope, offline_cache_policy, created_at, updated_at) VALUES ('u-boss', 'boss', 'Jefe Piura', 'SUPERADMIN', 'scrypt$demo', 1, 'GLOBAL', 'FULL_READONLY', ?, ?)",
  ).run(NOW_ISO, NOW_ISO);
  db.prepare(
    "INSERT INTO clients (id, ruc, razon_social, lifecycle_status, posible_retorno, regimen, created_at, updated_at) VALUES ('c-001', '20100070970', 'EMPRESA PILOTO S.A.C.', 'ACTIVO', 0, 'RMT', ?, ?)",
  ).run(NOW_ISO, NOW_ISO);
  saveEncryptedVaultEntry(db, vmk, {
    id: 've-001',
    clientId: 'c-001',
    portalCode: 'SUNAT_SOL',
    label: 'SOL Principal',
    usernamePlain: 'USERMOD',
    plaintextSecret: SOL_SECRET,
    updatedBy: 'u-boss',
    nowIso: NOW_ISO,
  });
}

function buildMockDriveFetch(uploadedSizes: number[]): typeof fetch {
  return async (input, init) => {
    const url = String(input);
    if (url.includes('oauth2.googleapis.com/token'))
      return new Response(
        JSON.stringify({
          access_token: 'ya29.MockAccessSecretToken',
          refresh_token: '1//MockRefreshSecretToken',
          expires_in: 3600,
          scope: GOOGLE_DRIVE_SCOPE,
        }),
      );
    if (url.includes('drive/v3/files') && init?.method === 'GET')
      return new Response(JSON.stringify({ files: [] }));
    if (url.endsWith('drive/v3/files') && init?.method === 'POST')
      return new Response(JSON.stringify({ id: 'folder-cc-01' }));
    if (url.includes('uploadType=resumable'))
      return new Response('', {
        status: 200,
        headers: { location: 'https://upload.drive.mock/session/abc123' },
      });
    if (url === 'https://upload.drive.mock/session/abc123' && init?.method === 'PUT') {
      uploadedSizes.push((init.body as Uint8Array).byteLength);
      return new Response(JSON.stringify({ id: 'drive-file-999' }));
    }
    return new Response('', { status: 404 });
  };
}

describe('F2-S4 Triple Respaldo .ccbak (Local, USB Autorizada, Drive PKCE) y Restauracion OBJ-06', () => {
  const handles: Array<{
    ws: TempWorkspaceHandle;
    dbs: Array<Awaited<ReturnType<typeof initializeServerDatabase>>['db']>;
  }> = [];

  afterEach(() => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      for (const db of h.dbs) if (db.open) closeDatabaseCleanly(db);
      h.ws.cleanup();
    }
  });

  async function initTestEnv(prefix: string) {
    const ws = createTempWorkspace(prefix);
    const init = await initializeServerDatabase({
      dbPath: ws.resolvePath('origin/contabcore.sqlite'),
      nowIso: NOW_ISO,
    });
    const vmk = crypto.randomBytes(32);
    seedFixture(init.db, vmk);
    const rec = { ws, dbs: [init.db] };
    handles.push(rec);
    return { ws, db: init.db, vmk, rec };
  }

  it('empaqueta .ccbak sin texto plano, valida cabecera/SHA-256 y poda retencion a 14 copias', async () => {
    const { ws, db, vmk } = await initTestEnv('cc-f2s4-pack-');
    const recoveryKey = generateRecoveryKey();
    const backupDir = ws.resolvePath('backups');

    const first = await createCcbakBackup(db, vmk, recoveryKey, backupDir, {
      reason: 'manual',
      triggeredBy: 'u-boss',
      actorRole: 'SUPERADMIN',
      now: new Date('2026-11-30T10:00:00.000Z'),
    });
    const inspected = inspectCcbakHeader(first.filePath);
    expect(inspected.header.format).toBe('CCBAK1');
    expect(inspected.header.pbkdf2Iterations).toBe(600_000);
    expect(inspected.header.studioRuc).toBe('20100070970');
    expect(verifyCcbakSha256(first.filePath, first.sha256)).toBe(true);

    const rawCcbak = fs.readFileSync(first.filePath);
    expect(rawCcbak.includes(Buffer.from(SOL_SECRET, 'utf8'))).toBe(false);
    expect(rawCcbak.includes(vmk)).toBe(false);

    for (let i = 1; i <= 15; i++) {
      await createCcbakBackup(db, vmk, recoveryKey, backupDir, {
        reason: 'daily',
        pbkdf2Iterations: 1000,
        now: new Date(Date.UTC(2026, 10, 30, 10, i, 0)),
      });
    }
    const remaining = listCcbakFilesChronological(backupDir);
    expect(remaining).toHaveLength(14);
    expect(remaining.some((p) => p === first.filePath)).toBe(false);
  });

  it('rechaza llave erronea / 1 byte alterado y restaura en PC nueva descifrando boveda y audit_logs', async () => {
    const { ws, db, vmk, rec } = await initTestEnv('cc-f2s4-restore-');
    const recoveryKey = generateRecoveryKey();
    const ccbak = await createCcbakBackup(db, vmk, recoveryKey, ws.resolvePath('backups'), {
      triggeredBy: 'u-boss',
      actorRole: 'SUPERADMIN',
      now: new Date(NOW_ISO),
    });
    const targetDbPath = ws.resolvePath('new-pc/data/contabcore.sqlite');
    const targetVmkDpapiPath = ws.resolvePath('new-pc/keys/vmk.dpapi');
    const dpapiBackend = createTaggedDpapi('new-pc-hw');

    const restoreOpts = (over?: Partial<Parameters<typeof restoreFromCcbak>[0]>) => ({
      ccbakPath: ccbak.filePath,
      recoveryKey,
      targetDbPath,
      targetVmkDpapiPath,
      dpapiBackend,
      ...over,
    });

    await expect(
      restoreFromCcbak(restoreOpts({ recoveryKey: generateRecoveryKey() })),
    ).rejects.toMatchObject({
      name: 'DisasterRestoreError',
      code: 'INVALID_RECOVERY_KEY',
    });
    expect(fs.existsSync(targetDbPath)).toBe(false);

    const tamperedPath = ws.resolvePath('backups/tampered.ccbak');
    const tamperedBytes = fs.readFileSync(ccbak.filePath);
    tamperedBytes[tamperedBytes.length - 5] = (tamperedBytes[tamperedBytes.length - 5] ?? 0) ^ 0xff;
    fs.writeFileSync(tamperedPath, tamperedBytes);

    await expect(restoreFromCcbak(restoreOpts({ ccbakPath: tamperedPath }))).rejects.toMatchObject({
      name: 'DisasterRestoreError',
      code: 'CCBAK_INTEGRITY_FAILED',
    });
    await expect(
      restoreFromCcbak(restoreOpts({ expectedSha256: 'f'.repeat(64) })),
    ).rejects.toBeInstanceOf(DisasterRestoreError);

    const restored = await restoreFromCcbak(restoreOpts({ expectedSha256: ccbak.sha256 }));
    expect(restored.integrityOk).toBe(true);
    expect(restored.clientsCount).toBe(1);
    expect(restored.vaultEntriesCount).toBe(1);

    const second = await restoreFromCcbak(
      restoreOpts({ preRestoreBackupDir: ws.resolvePath('pre-restore') }),
    );
    expect(fs.existsSync(second.preRestoreBackupPath!)).toBe(true);

    const restoredDb = openDatabase(targetDbPath);
    rec.dbs.push(restoredDb);
    expect(String(restoredDb.pragma('integrity_check', { simple: true })).toLowerCase()).toBe('ok');
    expect(verifyAuditChain(restoredDb).valid).toBe(true);

    const unwrappedVmk = loadWrappedVmk(targetVmkDpapiPath, dpapiBackend);
    try {
      const dec = readDecryptedVaultEntry(restoredDb, unwrappedVmk, 've-001');
      expect(dec.secretBuffer.toString('utf8')).toBe(SOL_SECRET);
      wipeBuffer(dec.secretBuffer);
    } finally {
      wipeBuffer(unwrappedVmk);
    }
  });

  it('sincroniza USB autorizada con SHA-256, ignora desconocidas/revocadas y limpia corruptas', async () => {
    const { ws, db, vmk } = await initTestEnv('cc-f2s4-usb-');
    const backupDir = ws.resolvePath('backups');
    const ccbak = await createCcbakBackup(db, vmk, generateRecoveryKey(), backupDir, {
      pbkdf2Iterations: 1000,
    });

    const usbAuthId = crypto.randomUUID();
    const ins =
      'INSERT INTO authorized_usb_devices (id, hardware_serial, volume_serial, label, authorized_by, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';
    db.prepare(ins).run(
      usbAuthId,
      'HW-AUTH-001',
      'VOL-A1B2',
      'USB Jefe',
      'u-boss',
      1,
      NOW_ISO,
      NOW_ISO,
    );
    db.prepare(ins).run(
      crypto.randomUUID(),
      'HW-REV-002',
      'VOL-R9Z9',
      'USB Perdida',
      'u-boss',
      0,
      NOW_ISO,
      NOW_ISO,
    );

    const [unknownDir, revokedDir, authDir, corruptDir] = [
      'usb-unknown',
      'usb-revoked',
      'usb-auth',
      'usb-corrupt',
    ].map((n) => ws.resolvePath(n));
    for (const d of [unknownDir!, revokedDir!, authDir!, corruptDir!])
      fs.mkdirSync(d, { recursive: true });

    const volumes: RemovableUsbVolume[] = [
      { mountPath: unknownDir!, hardwareSerial: 'HW-STRANGER', volumeSerial: 'VOL-0000' },
      { mountPath: revokedDir!, hardwareSerial: 'HW-REV-002', volumeSerial: 'VOL-R9Z9' },
      { mountPath: authDir!, hardwareSerial: 'HW-AUTH-001', volumeSerial: 'VOL-A1B2' },
    ];
    const events: string[] = [];
    const socketHubMock = {
      emitUsbSyncStarted: (p: { usbDeviceId: string }) => events.push(`hub:start:${p.usbDeviceId}`),
      emitUsbSyncCompleted: (p: { sha256: string }) => events.push(`hub:done:${p.sha256}`),
      emitUsbSyncFailed: (p: { usbDeviceId: string }) => events.push(`hub:fail:${p.usbDeviceId}`),
    };
    const watcher = new AuthorizedUsbWatcher({
      db,
      backupDir,
      socketHub: socketHubMock,
      volumeProvider: { listMountedRemovableVolumes: async () => volumes },
      onSyncStarted: (p) => events.push(`started:${p.usbDeviceId}`),
      onSyncCompleted: (p) => events.push(`completed:${p.sha256}`),
    });

    const outcomes = await watcher.pollOnce();
    expect(outcomes.map((o) => (o.synced ? 'SYNCED' : o.reason))).toEqual([
      'UNAUTHORIZED_USB',
      'REVOKED_USB',
      'SYNCED',
    ]);
    expect(fs.readdirSync(unknownDir!)).toHaveLength(0);
    expect(fs.readdirSync(revokedDir!)).toHaveLength(0);
    expect(
      verifyCcbakSha256(path.join(authDir!, 'ContabCore_Backups', ccbak.fileName), ccbak.sha256),
    ).toBe(true);
    expect(events).toEqual([
      `started:${usbAuthId}`,
      `hub:start:${usbAuthId}`,
      `completed:${ccbak.sha256}`,
      `hub:done:${ccbak.sha256}`,
    ]);

    expect(
      db
        .prepare(
          "SELECT target_type, status, trigger_mode, sha256 FROM backup_history WHERE target_type = 'USB'",
        )
        .get(),
    ).toEqual({
      target_type: 'USB',
      status: 'VERIFICADO',
      trigger_mode: 'AUTO_USB_INSERT',
      sha256: ccbak.sha256,
    });

    const failWatcher = new AuthorizedUsbWatcher({
      db,
      backupDir,
      socketHub: socketHubMock,
      writeCopyFn: (src, tmp) => {
        const b = fs.readFileSync(src);
        b[b.length - 1] = (b[b.length - 1] ?? 0) ^ 0xff;
        fs.writeFileSync(tmp, b);
      },
    });
    const failOutcome = await failWatcher.handleVolumeMounted({
      mountPath: corruptDir!,
      hardwareSerial: 'HW-AUTH-001',
      volumeSerial: 'VOL-A1B2',
    });
    expect(failOutcome.synced).toBe(false);
    expect(fs.existsSync(path.join(corruptDir!, 'ContabCore_Backups', ccbak.fileName))).toBe(false);
    expect(events).toContain(`hub:fail:${usbAuthId}`);
    watcher.dispose();
  });

  it('vincula Google Drive OAuth PKCE S256 sin tokens en claro, sube resumible y retiene 14d + 4s', async () => {
    const { ws, db, vmk } = await initTestEnv('cc-f2s4-drive-');
    const ccbak = await createCcbakBackup(
      db,
      vmk,
      generateRecoveryKey(),
      ws.resolvePath('backups'),
      {
        pbkdf2Iterations: 1000,
      },
    );
    const tokenStorePath = ws.resolvePath('keys/drive-tokens.enc.json');
    const uploadedSizes: number[] = [];
    const drive = new GoogleDriveBackupClient({
      db,
      vmk,
      tokenStorePath,
      fetchImpl: buildMockDriveFetch(uploadedSizes),
    });
    const auth = drive.createAuthorizationUrl({ redirectPort: 48950 });
    expect(auth.authUrl).toContain('code_challenge_method=S256');
    expect(auth.authUrl).toContain(encodeURIComponent(GOOGLE_DRIVE_SCOPE));
    expect(auth.authUrl).toContain(encodeURIComponent('http://127.0.0.1:48950/callback'));

    await drive.exchangeAuthorizationCode({ code: 'auth-code-01', state: auth.state });
    const tokenRaw = fs.readFileSync(tokenStorePath, 'utf8');
    expect(tokenRaw).not.toContain('ya29.MockAccessSecretToken');
    expect(tokenRaw).not.toContain('1//MockRefreshSecretToken');

    const up = await drive.uploadCcbakResumable(ccbak.filePath, {
      triggeredBy: 'u-boss',
      actorRole: 'SUPERADMIN',
    });
    expect(up.driveFileId).toBe('drive-file-999');
    expect(uploadedSizes).toEqual([ccbak.sizeBytes]);
    const hRow = db
      .prepare(
        'SELECT target_type, destination_path_or_id, sha256 FROM backup_history WHERE id = ?',
      )
      .get(up.historyId);
    expect(hRow).toEqual({
      target_type: 'GOOGLE_DRIVE',
      destination_path_or_id: 'drive-file-999',
      sha256: ccbak.sha256,
    });

    const dailyFiles = Array.from({ length: 45 }, (_, idx) => ({
      id: `f-${idx + 1}`,
      name: `backup-${idx + 1}.ccbak`,
      createdTime: new Date(Date.UTC(2026, 9, 1 + idx, 18, 0, 0)).toISOString(),
    }));
    const plan = enforceDriveRetention(dailyFiles, { dailyKeep: 14, weeklyKeep: 4 });
    expect(plan.keep).toHaveLength(18);
    expect(plan.deleteIds).toHaveLength(27);
  });

  it('UAT-11A dual key-wrapping .ccbak: restaura por ADMIN_PASSWORD y RECOVERY_KEY y rechaza PIN/legacy', async () => {
    const { ws, db, vmk, rec } = await initTestEnv('cc-uat11a-dual-');
    const keysDir = ws.resolvePath('keys');
    const backupDir = ws.resolvePath('backups');
    const recoveryKey = generateRecoveryKey();

    saveVmkAdminPasswordWrapFile(keysDir, vmk, '  Boss_Piura ', 'MasterPass#2026', NOW_ISO);
    const savedWrap = readVmkAdminPasswordWrapFile(keysDir);
    expect(savedWrap).toMatchObject({
      version: 1,
      kdf: 'PBKDF2-HMAC-SHA512',
      iterations: 600_000,
      usernameNormalized: 'boss_piura',
    });
    expect(
      fs.readFileSync(path.join(keysDir, 'vmk_admin_password_wrap.json'), 'utf8'),
    ).not.toContain('MasterPass#2026');

    const dualCcbak = await createCcbakBackup(db, vmk, recoveryKey, backupDir, {
      keysDir,
      now: new Date(NOW_ISO),
    });
    const legacyCcbak = await createCcbakBackup(db, vmk, recoveryKey, backupDir, {
      keysDir,
      legacyPayloadMode: 'RECOVERY_KEY_V1',
      now: new Date('2026-11-30T14:01:00.000Z'),
    });

    const dualHeader = inspectCcbakHeader(dualCcbak.filePath).header;
    expect(dualHeader.payloadKeyMode).toBe('VMK_HKDF_V2');
    expect(dualHeader.adminPasswordWrap?.usernameNormalized).toBe('boss_piura');
    expect(
      fs.readFileSync(dualCcbak.filePath).includes(Buffer.from('MasterPass#2026', 'utf8')),
    ).toBe(false);

    const legacyHeader = inspectCcbakHeader(legacyCcbak.filePath).header;
    expect(legacyHeader.payloadKeyMode).toBeUndefined();
    expect(legacyHeader.adminPasswordWrap).toBeUndefined();

    const dpapiBackend = createTaggedDpapi('uat11a-pc');
    const restoreAdminTarget = ws.resolvePath('pc-admin/data/contabcore.sqlite');
    const restoreAdminVmkPath = ws.resolvePath('pc-admin/keys/vmk.dpapi');

    await expect(
      restoreFromCcbak({
        ccbakPath: legacyCcbak.filePath,
        mode: 'ADMIN_PASSWORD',
        adminUsername: 'boss_piura',
        adminPassword: 'MasterPass#2026',
        targetDbPath: restoreAdminTarget,
        targetVmkDpapiPath: restoreAdminVmkPath,
        dpapiBackend,
      }),
    ).rejects.toMatchObject({
      name: 'DisasterRestoreError',
      code: 'CCBAK_LEGACY_RECOVERY_KEY_ONLY',
    });

    await expect(
      restoreFromCcbak({
        ccbakPath: dualCcbak.filePath,
        mode: 'ADMIN_PASSWORD',
        adminUsername: 'boss_piura',
        adminPassword: '1234',
        targetDbPath: restoreAdminTarget,
        targetVmkDpapiPath: restoreAdminVmkPath,
        dpapiBackend,
      }),
    ).rejects.toMatchObject({ name: 'DisasterRestoreError', code: 'INVALID_ADMIN_CREDENTIALS' });

    const adminRes = await restoreFromCcbak({
      ccbakPath: dualCcbak.filePath,
      mode: 'ADMIN_PASSWORD',
      adminUsername: ' BOSS_PIURA ',
      adminPassword: 'MasterPass#2026',
      targetDbPath: restoreAdminTarget,
      targetVmkDpapiPath: restoreAdminVmkPath,
      dpapiBackend,
    });
    expect(adminRes.integrityOk).toBe(true);
    expect(adminRes.hasAdminPasswordWrap).toBe(true);
    expect(readVmkAdminPasswordWrapFile(ws.resolvePath('pc-admin/keys'))?.usernameNormalized).toBe(
      'boss_piura',
    );

    const dbAdmin = openDatabase(restoreAdminTarget);
    rec.dbs.push(dbAdmin);
    const vmkAdmin = loadWrappedVmk(restoreAdminVmkPath, dpapiBackend);
    try {
      const dec = readDecryptedVaultEntry(dbAdmin, vmkAdmin, 've-001');
      expect(dec.secretBuffer.toString('utf8')).toBe(SOL_SECRET);
      wipeBuffer(dec.secretBuffer);
    } finally {
      wipeBuffer(vmkAdmin);
    }

    const legRes = await restoreFromCcbak({
      ccbakPath: legacyCcbak.filePath,
      recoveryKey,
      targetDbPath: ws.resolvePath('pc-leg/data/contabcore.sqlite'),
      targetVmkDpapiPath: ws.resolvePath('pc-leg/keys/vmk.dpapi'),
      dpapiBackend,
    });
    expect(legRes.integrityOk).toBe(true);
    expect(legRes.hasAdminPasswordWrap).toBe(false);
  }, 15_000);
});
