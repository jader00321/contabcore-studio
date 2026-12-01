import crypto from 'node:crypto';
import type { DpapiBackend } from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import { afterEach, describe, expect, it } from 'vitest';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { generateRecoveryKey } from '../../apps/desktop/src/server/crypto/recovery-key';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { Ed25519OfflineLicenseProvider } from '../../apps/desktop/src/server/licensing/ed25519-offline-provider';
import {
  getDefaultFeaturesForPlan,
  signLicensePayload,
} from '../../apps/desktop/src/server/licensing/license-crypto';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const DEV_ID = 'srv-uat04-01';
const memDpapi: DpapiBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (p) => Buffer.from(Buffer.from(p, 'utf8').toString('hex'), 'utf8'),
  decryptString: (c) => Buffer.from(c.toString('utf8'), 'hex').toString('utf8'),
};

async function api(
  s: EmbeddedServerHandle,
  method: 'GET' | 'POST' | 'PATCH',
  url: string,
  payload?: unknown,
  token?: string,
) {
  const res = await s.app.inject({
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

const login = (
  s: EmbeddedServerHandle,
  username: string,
  cred: { password?: string; pin?: string },
) => api(s, 'POST', '/api/v1/auth/login', { username, ...cred, deviceId: DEV_ID });
const mkWorker = (username: string, pin?: string) => ({
  username,
  fullName: `Nombre ${username}`,
  role: 'ACCOUNTANT_WORKER',
  password: 'WorkerPass#2026',
  ...(pin ? { pin } : {}),
  canViewSecretsDirect: false,
  secretScope: 'NONE',
  offlineCachePolicy: 'DIRECTORY_ONLY',
});
const patchUser = (s: EmbeddedServerHandle, id: string, body: unknown, token: string) =>
  api(s, 'PATCH', `/api/v1/users/${id}`, body, token);

describe('UAT-04A API Usuarios RBAC: creacion, edicion, credenciales, guardias y licencia', () => {
  const handles: Array<{ ws: TempWorkspaceHandle; server?: EmbeddedServerHandle }> = [];
  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      if (h.server) await h.server.stop();
      h.ws.cleanup();
    }
  });

  async function bootStudio(opts?: { withLic?: boolean; nowRef?: () => Date }) {
    const ws = createTempWorkspace('cc-uat04a-users-');
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data/contabcore.sqlite'),
      identityDir: ws.resolvePath('identity'),
      backupDir: ws.resolvePath('backups'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
      dpapiBackend: memDpapi,
      backupRecoveryKey: generateRecoveryKey(),
      ...(opts?.nowRef ? { nowProvider: opts.nowRef } : {}),
      ...(opts?.withLic
        ? {
            licenseManagerFactory: (db) =>
              new Ed25519OfflineLicenseProvider(db, {
                vendorPublicKeySpkiPem: pubPem,
                keysDir: ws.resolvePath('keys'),
                dpapiBackend: memDpapi,
                nowProvider: opts.nowRef ?? (() => new Date()),
              }),
          }
        : {}),
    });
    await server.start();
    handles.push({ ws, server });
    const boot = await api(server, 'POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Piura UAT04',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: {
        username: 'boss_main',
        fullName: 'Jefe Principal',
        password: 'BossPass#2026',
        pin: '112233',
      },
      serverDevice: {
        deviceId: DEV_ID,
        deviceName: 'PC Principal',
        publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    return {
      server,
      privateKey,
      bossId: String(boot.data.userId),
      bossToken: String((boot.data.session as { token: string }).token),
    };
  }

  it('soporta alta con/sin PIN, unicidad sin distinguir mayusculas y combinacion valida/invalida', async () => {
    const { server, bossToken } = await bootStudio();
    const withPin = await api(
      server,
      'POST',
      '/api/v1/users',
      mkWorker('Ana_Cont', '4829'),
      bossToken,
    );
    expect([withPin.status, withPin.data.hasPin, withPin.data.pinLocked]).toEqual([
      201,
      true,
      false,
    ]);
    expect([withPin.data.passwordHash, withPin.data.pinHash]).toEqual([undefined, undefined]);

    const dupCase = await api(server, 'POST', '/api/v1/users', mkWorker('ana_cont'), bossToken);
    expect([dupCase.status, dupCase.data.error]).toEqual([409, 'USERNAME_EXISTS']);

    const remoteNoDirect = await api(
      server,
      'POST',
      '/api/v1/users',
      {
        ...mkWorker('remoto_lectura'),
        role: 'TRUSTED_REMOTE_ADMIN',
        offlineCachePolicy: 'FULL_READONLY',
      },
      bossToken,
    );
    expect([remoteNoDirect.status, remoteNoDirect.data.hasPin]).toEqual([201, false]);

    for (const badReq of [
      {
        ...mkWorker('bad_sup'),
        role: 'SUPERADMIN',
        canViewSecretsDirect: true,
        offlineCachePolicy: 'FULL_READONLY',
      },
      {
        ...mkWorker('bad_rem'),
        role: 'TRUSTED_REMOTE_ADMIN',
        canViewSecretsDirect: true,
        secretScope: 'SUPERVISED',
        offlineCachePolicy: 'FULL_READONLY',
      },
    ]) {
      const bad = await api(server, 'POST', '/api/v1/users', badReq, bossToken);
      expect([bad.status, bad.data.error]).toEqual([400, 'INVALID_ROLE_POLICY']);
    }

    const listRes = await api(server, 'GET', '/api/v1/users', undefined, bossToken);
    expect(listRes.status).toBe(200);
    expect(listRes.data.items as unknown[]).toHaveLength(3);
    expect(JSON.stringify(listRes.data.items)).not.toContain('scrypt$');
  });

  it('edita perfil, restablece clave/PIN, quita PIN, desbloquea PIN, revoca sesion y audita sin secretos', async () => {
    const { server, bossToken } = await bootStudio();
    const userId = String(
      (await api(server, 'POST', '/api/v1/users', mkWorker('carlos_p', '1357'), bossToken)).data.id,
    );
    const oldToken = String(
      (await login(server, 'carlos_p', { password: 'WorkerPass#2026' })).data.token,
    );

    for (let i = 0; i < 4; i++)
      expect((await login(server, 'carlos_p', { pin: '9999' })).status).toBe(401);
    expect((await login(server, 'carlos_p', { pin: '9999' })).data.error).toBe('PIN_LOCKED');

    const patched = await patchUser(
      server,
      userId,
      {
        fullName: 'Carlos Perez Quispe',
        role: 'OPERATIONAL_ADMIN',
        canViewSecretsDirect: true,
        secretScope: 'SUPERVISED',
        offlineCachePolicy: 'FULL_READONLY',
        password: 'NewPass#2026!',
        pin: '246810',
      },
      bossToken,
    );
    expect([
      patched.status,
      patched.data.fullName,
      patched.data.hasPin,
      patched.data.pinLocked,
    ]).toEqual([200, 'Carlos Perez Quispe', true, false]);
    expect((await api(server, 'GET', '/api/v1/clients', undefined, oldToken)).status).toBe(401);

    const opToken = String(
      (await login(server, 'carlos_p', { password: 'NewPass#2026!' })).data.token,
    );
    expect((await login(server, 'carlos_p', { pin: '246810' })).status).toBe(200);

    const wrkId = String(
      (await api(server, 'POST', '/api/v1/users', mkWorker('aux_wrk', '4321'), bossToken)).data.id,
    );
    for (let i = 0; i < 5; i++) await login(server, 'aux_wrk', { pin: '0000' });
    expect(await api(server, 'POST', `/api/v1/users/${wrkId}/unlock-pin`, {}, opToken)).toEqual({
      status: 200,
      data: { unlocked: true, userId: wrkId },
    });
    expect((await login(server, 'aux_wrk', { pin: '4321' })).status).toBe(200);

    expect((await patchUser(server, userId, { clearPin: true }, bossToken)).data.hasPin).toBe(
      false,
    );
    expect((await login(server, 'carlos_p', { pin: '246810' })).status).toBe(401);

    expect((await patchUser(server, userId, { isActive: false }, bossToken)).data.isActive).toBe(
      false,
    );
    expect((await api(server, 'GET', '/api/v1/clients', undefined, opToken)).status).toBe(401);
    const revCheck = await api(server, 'GET', '/api/v1/sync/revocation-check', undefined, opToken);
    expect([revCheck.status, revCheck.data.revoked, revCheck.data.reason]).toEqual([
      200,
      true,
      'USER_INACTIVE',
    ]);

    const auditRows = server.db
      .prepare('SELECT event_type, summary, metadata_json FROM audit_logs')
      .all() as Array<{ event_type: string }>;
    const dump = JSON.stringify(auditRows);
    expect(auditRows.map((r) => r.event_type)).toEqual(
      expect.arrayContaining(['USER_CREATED', 'USER_UPDATED', 'USER_PIN_UNLOCKED']),
    );
    for (const secret of ['NewPass#2026!', '246810', 'scrypt$']) expect(dump).not.toContain(secret);
  });

  it('protege ultimo SUPERADMIN, impide auto-bloqueo/degradacion y aplica RBAC y licencia EXPIRED_READONLY', async () => {
    let curTime = new Date('2026-06-01T12:00:00.000Z');
    const { server, privateKey, bossId, bossToken } = await bootStudio({
      withLic: true,
      nowRef: () => curTime,
    });
    const lic = signLicensePayload(
      {
        schemaVersion: 1,
        licenseId: crypto.randomUUID(),
        planTier: 'ESTUDIO_PRO',
        studioName: 'Estudio Piura UAT04',
        studioRuc: '20100070970',
        maxPairedDevices: 12,
        maxActiveUsers: 15,
        billingCycle: 'ANNUAL',
        issuedAt: '2026-01-01T00:00:00.000Z',
        expiresAt: '2026-06-10T23:59:59.000Z',
        graceDays: 3,
        serverHardwareBinding: { mode: 'OPTIONAL', allowDisasterRecoveryGraceHours: 168 },
        features: getDefaultFeaturesForPlan('ESTUDIO_PRO'),
      },
      privateKey,
    );
    const actRes = await api(
      server,
      'POST',
      '/api/v1/license/activate',
      { licContentOrPath: JSON.stringify(lic) },
      bossToken,
    );
    expect(actRes.status).toBe(200);

    const lastDeact = await patchUser(server, bossId, { isActive: false }, bossToken);
    const lastRole = await patchUser(server, bossId, { role: 'OPERATIONAL_ADMIN' }, bossToken);
    expect([lastDeact.data.error, lastRole.data.error]).toEqual([
      'LAST_SUPERADMIN_PROTECTED',
      'LAST_SUPERADMIN_PROTECTED',
    ]);

    const boss2Payload = {
      username: 'boss_dos',
      fullName: 'Socio Dos',
      role: 'SUPERADMIN',
      password: 'BossTwoPass#2026',
      canViewSecretsDirect: true,
      secretScope: 'GLOBAL',
      offlineCachePolicy: 'FULL_READONLY',
    };
    const boss2Id = String(
      (await api(server, 'POST', '/api/v1/users', boss2Payload, bossToken)).data.id,
    );

    const selfDeact = await patchUser(server, bossId, { isActive: false }, bossToken);
    const selfRole = await patchUser(server, bossId, { role: 'OPERATIONAL_ADMIN' }, bossToken);
    expect([selfDeact.data.error, selfRole.data.error]).toEqual([
      'SELF_DEACTIVATION_FORBIDDEN',
      'SELF_ROLE_DOWNGRADE_FORBIDDEN',
    ]);
    expect(
      (await patchUser(server, boss2Id, { role: 'OPERATIONAL_ADMIN' }, bossToken)).data.role,
    ).toBe('OPERATIONAL_ADMIN');

    const opToken = String(
      (await login(server, 'boss_dos', { password: 'BossTwoPass#2026' })).data.token,
    );
    expect((await api(server, 'POST', '/api/v1/users', mkWorker('denied_u'), opToken)).status).toBe(
      403,
    );
    expect((await patchUser(server, boss2Id, { fullName: 'X' }, opToken)).status).toBe(403);

    curTime = new Date('2026-06-20T12:00:00.000Z');
    const expToken = String(
      (await login(server, 'boss_main', { password: 'BossPass#2026' })).data.token,
    );
    const blockedPost = await api(server, 'POST', '/api/v1/users', mkWorker('exp_user'), expToken);
    const blockedPatch = await patchUser(server, boss2Id, { fullName: 'Bloqueado' }, expToken);
    expect([blockedPost.status, blockedPost.data.error]).toEqual([402, 'LICENSE_EXPIRED_READONLY']);
    expect([blockedPatch.status, blockedPatch.data.error]).toEqual([
      402,
      'LICENSE_EXPIRED_READONLY',
    ]);
    expect(
      (await api(server, 'POST', `/api/v1/users/${boss2Id}/unlock-pin`, {}, expToken)).status,
    ).toBe(200);
  });
});
