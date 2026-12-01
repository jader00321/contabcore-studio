import crypto from 'node:crypto';
import fs from 'node:fs';
import type { DpapiBackend } from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import { createDpapiLicenseAnchorsStore } from '../../apps/desktop/src/main/security/dpapi-license-anchors';
import { afterEach, describe, expect, it } from 'vitest';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { generateRecoveryKey } from '../../apps/desktop/src/server/crypto/recovery-key';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { closeDatabaseCleanly } from '../../apps/desktop/src/server/db/connection';
import { initializeServerDatabase } from '../../apps/desktop/src/server/db/migrator';
import { Ed25519OfflineLicenseProvider } from '../../apps/desktop/src/server/licensing/ed25519-offline-provider';
import {
  getDefaultFeaturesForPlan,
  signLicensePayload,
} from '../../apps/desktop/src/server/licensing/license-crypto';
import { PilotOpenLicenseProvider } from '../../apps/desktop/src/server/licensing/pilot-open-provider';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const encryptedTestDpapi: DpapiBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(Buffer.from(plain, 'utf8').toString('hex'), 'utf8'),
  decryptString: (cipher) => Buffer.from(cipher.toString('utf8'), 'hex').toString('utf8'),
};

async function injectApi(
  server: EmbeddedServerHandle,
  method: 'GET' | 'POST',
  url: string,
  payload?: unknown,
  token?: string,
) {
  const res = await server.app.inject({
    method,
    url,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: payload as Record<string, unknown> | undefined,
  });
  return {
    status: res.statusCode,
    data: (res.body ? JSON.parse(res.body) : {}) as Record<string, unknown>,
  };
}

async function reloginBoss(server: EmbeddedServerHandle): Promise<string> {
  const login = await injectApi(server, 'POST', '/api/v1/auth/login', {
    username: 'boss_grace',
    password: 'MasterPass#2026',
    deviceId: 'srv-grace-01',
  });
  expect(login.status).toBe(200);
  return String(login.data.token);
}

const createClientReq = (
  server: EmbeddedServerHandle,
  token: string,
  ruc: string | null,
  razonSocial: string,
) =>
  injectApi(
    server,
    'POST',
    '/api/v1/clients',
    {
      ruc,
      razonSocial,
      lifecycleStatus: ruc ? 'ACTIVO' : 'EN_TRAMITE',
      regimen: ruc ? 'RMT' : 'SIN_REGIMEN',
    },
    token,
  );

describe('F4-S1 Ciclo de vida TRIAL (anti-borrado DPAPI), gracia 7 dias y EXPIRED_READONLY etico', () => {
  const cleanups: Array<{
    ws: TempWorkspaceHandle;
    server?: EmbeddedServerHandle;
    dbs: Array<Awaited<ReturnType<typeof initializeServerDatabase>>['db']>;
  }> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const item = cleanups.pop()!;
      for (const db of item.dbs) if (db.open) closeDatabaseCleanly(db);
      if (item.server) await item.server.stop();
      item.ws.cleanup();
    }
  });

  it('confirma PilotOpenLicenseProvider abierto y bloquea segundo TRIAL tras borrar SQLite preservando trial_anchor.dpapi', async () => {
    const ws = createTempWorkspace('f4s1-trial-anchor-');
    const keysDir = ws.resolvePath('keys');
    const dbPath = ws.resolvePath('data', 'contabcore.sqlite');
    const { db: db1 } = await initializeServerDatabase({
      dbPath,
      nowIso: '2026-11-30T10:00:00.000Z',
    });
    const bag = { ws, dbs: [db1] };
    cleanups.push(bag);

    const pilot = new PilotOpenLicenseProvider(db1);
    expect(pilot.getStatus().mode).toBe('PILOT_OPEN');
    expect(pilot.hasFeature('googleDriveBackup')).toBe(true);
    expect(pilot.isGraceOrReadOnly().isReadOnly).toBe(false);

    const { publicKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const provider1 = new Ed25519OfflineLicenseProvider(db1, {
      vendorPublicKeySpkiPem: pubPem,
      dpapiAnchors: createDpapiLicenseAnchorsStore({ keysDir, dpapiBackend: encryptedTestDpapi }),
      nowProvider: () => new Date('2026-11-30T10:00:00.000Z'),
    });

    const trialRes = await provider1.startTrialIfEligible(15);
    expect(trialRes.success).toBe(true);
    expect(trialRes.status.lifecycleState).toBe('TRIAL');
    expect(trialRes.status.daysRemaining).toBe(15);

    const anchorRaw = fs.readFileSync(ws.resolvePath('keys', 'trial_anchor.dpapi'), 'utf8');
    expect(anchorRaw).not.toContain('trialStartedAt');
    expect(anchorRaw).not.toContain(trialRes.status.licenseId!);

    closeDatabaseCleanly(db1);
    for (const ext of ['', '-wal', '-shm']) {
      if (fs.existsSync(`${dbPath}${ext}`)) fs.rmSync(`${dbPath}${ext}`, { force: true });
    }

    const { db: db2 } = await initializeServerDatabase({
      dbPath,
      nowIso: '2026-12-01T10:00:00.000Z',
    });
    bag.dbs.push(db2);
    const provider2 = new Ed25519OfflineLicenseProvider(db2, {
      vendorPublicKeySpkiPem: pubPem,
      dpapiAnchors: createDpapiLicenseAnchorsStore({ keysDir, dpapiBackend: encryptedTestDpapi }),
      nowProvider: () => new Date('2026-12-01T10:00:00.000Z'),
    });
    const retry = await provider2.startTrialIfEligible(15);
    expect(retry.success).toBe(false);
    expect(retry.errorCode).toBe('TRIAL_ALREADY_USED');
  });

  it('transiciona ACTIVE -> EXPIRING_SOON -> GRACE 7d -> EXPIRED_READONLY preservando GET/.ccbak/reveal y restaurando al renovar', async () => {
    const ws = createTempWorkspace('f4s1-lifecycle-');
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    let nowIso = '2026-06-01T12:00:00.000Z';

    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data', 'contabcore.sqlite'),
      identityDir: ws.resolvePath('identity'),
      backupDir: ws.resolvePath('backups'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
      dpapiBackend: encryptedTestDpapi,
      backupRecoveryKey: generateRecoveryKey(),
      nowProvider: () => new Date(nowIso),
      licenseManagerFactory: (db) =>
        new Ed25519OfflineLicenseProvider(db, {
          vendorPublicKeySpkiPem: pubPem,
          keysDir: ws.resolvePath('keys'),
          dpapiBackend: encryptedTestDpapi,
          nowProvider: () => new Date(nowIso),
        }),
    });
    cleanups.push({ ws, server, dbs: [] });
    await server.start();

    const boot = await injectApi(server, 'POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Gracia Piura',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: { username: 'boss_grace', fullName: 'Jefe Gracia', password: 'MasterPass#2026' },
      serverDevice: {
        deviceId: 'srv-grace-01',
        deviceName: 'PC Principal',
        publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    let token = String((boot.data.session as { token: string }).token);

    const annualLic = signLicensePayload(
      {
        schemaVersion: 1,
        licenseId: crypto.randomUUID(),
        planTier: 'ESTUDIO_PRO',
        studioName: 'Estudio Gracia Piura',
        studioRuc: '20100070970',
        maxPairedDevices: 12,
        maxActiveUsers: 15,
        billingCycle: 'ANNUAL',
        issuedAt: '2026-01-01T00:00:00.000Z',
        expiresAt: '2027-01-01T00:00:00.000Z',
        graceDays: 7,
        serverHardwareBinding: { mode: 'OPTIONAL', allowDisasterRecoveryGraceHours: 168 },
        features: getDefaultFeaturesForPlan('ESTUDIO_PRO'),
      },
      privateKey,
    );
    const act1 = await injectApi(
      server,
      'POST',
      '/api/v1/license/activate',
      { licContentOrPath: JSON.stringify(annualLic) },
      token,
    );
    expect(act1.status).toBe(200);
    expect((act1.data.status as { lifecycleState: string }).lifecycleState).toBe('ACTIVE');

    const cli1 = await createClientReq(server, token, '20100070970', 'SOBERANIA SAC');
    expect(cli1.status).toBe(201);
    const clientId = String(cli1.data.id);
    const vaultRes = await injectApi(
      server,
      'POST',
      `/api/v1/vault/client/${clientId}/entries`,
      {
        portalCode: 'SUNAT_SOL',
        label: 'SOL Principal',
        usernamePlain: 'MODDATOS',
        plaintextSecret: 'SecretSol#2026',
      },
      token,
    );
    expect(vaultRes.status).toBe(201);
    const vaultId = String(vaultRes.data.id);

    nowIso = '2026-12-20T12:00:00.000Z';
    token = await reloginBoss(server);
    const soon = await injectApi(server, 'GET', '/api/v1/license/status', undefined, token);
    expect([soon.status, soon.data.lifecycleState, soon.data.daysRemaining]).toEqual([
      200,
      'EXPIRING_SOON',
      12,
    ]);

    nowIso = '2027-01-03T12:00:00.000Z';
    token = await reloginBoss(server);
    const grace = await injectApi(server, 'GET', '/api/v1/license/status', undefined, token);
    expect([
      grace.status,
      grace.data.mode,
      grace.data.lifecycleState,
      grace.data.graceDaysRemaining,
    ]).toEqual([200, 'COMMERCIAL_OFFLINE_GRACE', 'COMMERCIAL_OFFLINE_GRACE', 5]);
    expect((await createClientReq(server, token, '20600000013', 'EN GRACIA SAC')).status).toBe(201);

    nowIso = '2027-01-09T12:00:00.000Z';
    token = await reloginBoss(server);
    const expired = await injectApi(server, 'GET', '/api/v1/license/status', undefined, token);
    expect(expired.status).toBe(200);
    expect(expired.data.lifecycleState).toBe('EXPIRED_READONLY');
    expect(server.licenseManager.isGraceOrReadOnly()).toEqual({
      isGrace: false,
      isReadOnly: true,
      graceDaysRemaining: 0,
    });

    expect((await injectApi(server, 'GET', '/api/v1/clients', undefined, token)).status).toBe(200);
    expect((await injectApi(server, 'POST', '/api/v1/backups/local', {}, token)).status).toBe(201);
    const rev = await injectApi(
      server,
      'POST',
      `/api/v1/vault/client/${clientId}/reveal`,
      { vaultEntryId: vaultId },
      token,
    );
    expect([rev.status, rev.data.secretPlain]).toEqual([200, 'SecretSol#2026']);

    const blockedCli = await createClientReq(server, token, null, 'BLOQUEADO');
    expect([blockedCli.status, blockedCli.data.error]).toEqual([402, 'LICENSE_EXPIRED_READONLY']);
    const blockedCamp = await injectApi(
      server,
      'POST',
      '/api/v1/campaigns',
      { name: 'Campania Enero', campaignType: 'PDT_621_SIRE', periodYm: '2027-01' },
      token,
    );
    expect([blockedCamp.status, blockedCamp.data.error]).toEqual([402, 'LICENSE_EXPIRED_READONLY']);

    const renewedLic = signLicensePayload(
      {
        ...annualLic,
        licenseId: crypto.randomUUID(),
        issuedAt: '2027-01-09T00:00:00.000Z',
        expiresAt: '2028-01-09T23:59:59.000Z',
      },
      privateKey,
    );
    const renewRes = await injectApi(
      server,
      'POST',
      '/api/v1/license/activate',
      { licContentOrPath: JSON.stringify(renewedLic) },
      token,
    );
    expect(renewRes.status).toBe(200);
    expect((renewRes.data.status as { lifecycleState: string }).lifecycleState).toBe('ACTIVE');
    expect((await createClientReq(server, token, null, 'RENOVADO OK')).status).toBe(201);
  });
});
