import fs from 'node:fs';
import https from 'node:https';
import {
  computeRucCheckDigit,
  type SyncDeltaPayload,
  type SyncRevocationCheckResult,
  type SyncSnapshotPayload,
} from '@contabcore/shared';
import { io as createSocketClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { OfflineCacheStore } from '../../apps/desktop/src/main/offline/offline-cache-store';
import type { DpapiBackend } from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import { nextSyncSeq } from '../../apps/desktop/src/server/auth/auth-middleware';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import {
  closeDatabaseCleanly,
  openReadOnlyConnection,
} from '../../apps/desktop/src/server/db/connection';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const mkRuc = (p10: string) => `${p10}${computeRucCheckDigit(p10)}`;
const memoryDpapi: DpapiBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.concat([Buffer.from('SIMDP:'), Buffer.from(s, 'utf8')]),
  decryptString: (b) => b.subarray(6).toString('utf8'),
};

function apiJson<T = Record<string, unknown>>(
  agent: https.Agent,
  baseUrl: string,
  method: string,
  pathname: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; data: T }> {
  const p = body !== undefined ? JSON.stringify(body) : null;
  const h: Record<string, string> = {
    ...(p
      ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(p)) }
      : {}),
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
  return new Promise((resolve, reject) => {
    const req = https.request(`${baseUrl}${pathname}`, { method, agent, headers: h }, (res) => {
      const c: Buffer[] = [];
      res.on('data', (d: Buffer) => c.push(d));
      res.on('end', () => {
        const data = JSON.parse(Buffer.concat(c).toString('utf8') || '{}') as T;
        resolve({ status: res.statusCode ?? 0, data });
      });
    });
    req.on('error', reject);
    if (p) req.write(p);
    req.end();
  });
}

describe('F2-S2 Endpoints Sync unidireccional, delta y purga fisica por revocacion', () => {
  const handles: Array<{
    ws: TempWorkspaceHandle;
    server?: EmbeddedServerHandle;
    agent?: https.Agent;
    sockets: Socket[];
  }> = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      for (const s of h.sockets) s.disconnect();
      h.agent?.destroy();
      if (h.server) await h.server.stop();
      h.ws.cleanup();
    }
  });

  it('filtra snapshot/delta por rol, aplica revokedClientIds y purga cache fisico al revocar', async () => {
    const ws = createTempWorkspace('cc-f2s2-revpurge-');
    const dbPath = ws.resolvePath('data/sync.sqlite');
    const server = await createEmbeddedServer({
      dbPath,
      identityDir: ws.resolvePath('identity'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
    });
    const rec: (typeof handles)[number] = { ws, server, sockets: [] };
    handles.push(rec);
    const info = await server.start();
    const agent = createPinnedHttpsAgent({
      pinnedCertPem: info.certificatePem,
      pinnedCertSha256: info.pinnedCertSha256,
      serverIdentityPubPem: info.serverIdentityPubPem,
      allowedHosts: ['127.0.0.1'],
    });
    rec.agent = agent;
    const baseUrl = `https://127.0.0.1:${info.port}`;
    const call = <T = Record<string, unknown>>(m: string, p: string, b?: unknown, t?: string) =>
      apiJson<T>(agent, baseUrl, m, p, b, t);

    const srvKeys = generateEd25519Identity();
    const bootRes = await call('POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Piura Sync SAC',
      studioRuc: mkRuc('2010007097'),
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: { username: 'boss', fullName: 'Jefe', password: 'MasterPass#2026' },
      serverDevice: {
        deviceId: 'srv-main-sync',
        deviceName: 'PC',
        publicKeyEd25519: srvKeys.serverIdentityPubBase64,
      },
    });
    const bossToken = (bootRes.data.session as { token: string }).token;
    const code = (await call<{ code: string }>('POST', '/api/v1/pairing/code', {}, bossToken)).data
      .code;
    const pairBody = {
      deviceId: 'dev-remote-01',
      deviceName: 'Laptop',
      nodeRole: 'CLIENT_REMOTE',
      pairingCode: code,
      publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
    };
    expect((await call('POST', '/api/v1/pairing/complete', pairBody)).status).toBe(200);

    const roleSpecs = [
      ['rem_admin', 'TRUSTED_REMOTE_ADMIN', true, 'ASSIGNED', 'FULL_READONLY', 'dev-remote-01'],
      ['worker_ana', 'ACCOUNTANT_WORKER', false, 'NONE', 'DIRECTORY_ONLY', 'srv-main-sync'],
      ['tech_user', 'TECH_SUPPORT', false, 'NONE', 'DISABLED', 'srv-main-sync'],
    ] as const;
    const tokens: Record<string, string> = { SUPERADMIN: bossToken };
    const userIds: Record<string, string> = {};
    for (const [username, role, direct, secretScope, offlineCachePolicy, deviceId] of roleSpecs) {
      const userBody = {
        username,
        fullName: username,
        role,
        password: 'RolePass#2026!',
        canViewSecretsDirect: direct,
        secretScope,
        offlineCachePolicy,
        portfolioScope: role === 'ACCOUNTANT_WORKER' ? 'ASSIGNED_ONLY' : undefined,
      };
      userIds[role] = String((await call('POST', '/api/v1/users', userBody, bossToken)).data.id);
      const login = { username, password: 'RolePass#2026!', deviceId };
      tokens[role] = String((await call('POST', '/api/v1/auth/login', login)).data.token);
    }

    const mkCli = async (p10: string, razonSocial: string) => {
      const body = { ruc: mkRuc(p10), razonSocial, lifecycleStatus: 'ACTIVO', regimen: 'RMT' };
      return String((await call('POST', '/api/v1/clients', body, bossToken)).data.id);
    };
    const [clientA, clientB, clientC] = [
      await mkCli('2010000011', 'EMPRESA ASIGNADA A'),
      await mkCli('2010000012', 'EMPRESA AJENA B'),
      await mkCli('2010000013', 'EMPRESA NUEVA C'),
    ];
    for (const [cid, sec] of [
      [clientA, 'ClaveSolA#2026'],
      [clientB, 'ClaveSolB#2026'],
    ] as const) {
      const vb = {
        portalCode: 'SUNAT_SOL',
        label: 'SOL',
        usernamePlain: 'U',
        plaintextSecret: sec,
      };
      await call('POST', `/api/v1/vault/client/${cid}/entries`, vb, bossToken);
    }
    await call(
      'POST',
      `/api/v1/clients/${clientA}/notes`,
      { noteType: 'OPERATIONAL', content: 'Nota admin' },
      bossToken,
    );
    for (const role of ['TRUSTED_REMOTE_ADMIN', 'ACCOUNTANT_WORKER'] as const) {
      await call(
        'POST',
        '/api/v1/clients/assign',
        { clientIds: [clientA], userId: userIds[role] },
        bossToken,
      );
    }

    const snap = <T>(role: string) =>
      call<T>('GET', '/api/v1/sync/snapshot', undefined, tokens[role]);
    const bossSnap = await snap<SyncSnapshotPayload>('SUPERADMIN');
    expect(bossSnap.data.clients).toHaveLength(3);
    expect(bossSnap.data.vaultEntries).toHaveLength(2);
    const remSnap = await snap<SyncSnapshotPayload>('TRUSTED_REMOTE_ADMIN');
    expect(remSnap.data.clients.map((c) => c.id)).toEqual([clientA]);
    expect(remSnap.data.vaultEntries.map((v) => v.secretPlain)).toEqual(['ClaveSolA#2026']);
    const workerSnap = await snap<SyncSnapshotPayload>('ACCOUNTANT_WORKER');
    expect(workerSnap.data.clients.map((c) => c.id)).toEqual([clientA]);
    expect(workerSnap.data.vaultEntries).toHaveLength(0);
    expect(workerSnap.data.notes).toHaveLength(0);
    expect((await snap('TECH_SUPPORT')).status).toBe(403);

    const workerPath = ws.resolvePath('cache/worker.enc');
    const workerStore = new OfflineCacheStore({
      cacheFilePath: workerPath,
      dpapiBackend: memoryDpapi,
    });
    workerStore.saveSnapshot(workerSnap.data);

    const cursor = workerSnap.data.syncSeq;
    await call(
      'POST',
      '/api/v1/clients/assign',
      { clientIds: [clientC], userId: userIds.ACCOUNTANT_WORKER },
      bossToken,
    );
    const revSql =
      'UPDATE client_assignments SET is_active=0, revoked_at=?, sync_seq=? WHERE client_id=? AND user_id=?';
    server.db
      .prepare(revSql)
      .run(new Date().toISOString(), nextSyncSeq(server.db), clientA, userIds.ACCOUNTANT_WORKER);

    const deltaPath = `/api/v1/sync/delta?cursor=${cursor}`;
    const delta = await call<SyncDeltaPayload>(
      'GET',
      deltaPath,
      undefined,
      tokens.ACCOUNTANT_WORKER,
    );
    expect(delta.status).toBe(200);
    expect(delta.data.revokedClientIds).toContain(clientA);
    expect(delta.data.vaultEntries).toHaveLength(0);
    expect(workerStore.applyServerDelta(delta.data).clients.map((c) => c.id)).toEqual([clientC]);

    const remPath = ws.resolvePath('cache/remote.enc');
    const remStore = new OfflineCacheStore({
      cacheFilePath: remPath,
      dpapiBackend: memoryDpapi,
      pbkdf2Iterations: 10_000,
    });
    remStore.saveSnapshot(remSnap.data, { pinOrPassword: '3456' });
    expect(fs.existsSync(remPath)).toBe(true);

    const remSocket = await new Promise<Socket>((resolve, reject) => {
      const opts = {
        auth: { token: tokens.TRUSTED_REMOTE_ADMIN },
        agent: agent as unknown as boolean,
        reconnection: false,
      };
      const s = createSocketClient(baseUrl, { ...opts, transports: ['websocket', 'polling'] });
      s.once('connect', () => resolve(s));
      s.once('connect_error', reject);
    });
    rec.sockets.push(remSocket);
    const revEvtP = new Promise<{ event: string; deviceId: string }>((res) =>
      remSocket.once('sync:device_revoked', res),
    );

    expect(
      (await call('DELETE', '/api/v1/pairing/devices/dev-remote-01', undefined, bossToken)).status,
    ).toBe(200);
    expect(await revEvtP).toEqual({ event: 'sync:device_revoked', deviceId: 'dev-remote-01' });

    const chkRev = (r: string) =>
      call<SyncRevocationCheckResult>('GET', '/api/v1/sync/revocation-check', undefined, tokens[r]);
    const remRev = await chkRev('TRUSTED_REMOTE_ADMIN');
    expect(remRev.data).toMatchObject({ revoked: true, reason: 'DEVICE_REVOKED' });
    expect(remStore.reconcileOnReconnect(remRev.data)).toEqual({
      purged: true,
      reason: 'DEVICE_REVOKED',
    });
    expect(fs.existsSync(remPath)).toBe(false);

    const wId = userIds.ACCOUNTANT_WORKER;
    expect(
      (await call('PATCH', `/api/v1/users/${wId}`, { isActive: false }, bossToken)).status,
    ).toBe(200);
    const workerRev = await chkRev('ACCOUNTANT_WORKER');
    expect(workerRev.data.reason).toBe('USER_INACTIVE');
    expect(workerStore.reconcileOnReconnect(workerRev.data)).toEqual({
      purged: true,
      reason: 'USER_INACTIVE',
    });
    expect(fs.existsSync(workerPath)).toBe(false);

    for (const s of rec.sockets) s.disconnect();
    rec.sockets.length = 0;
    agent.destroy();
    await server.stop();

    const ro = openReadOnlyConnection(dbPath);
    try {
      expect(verifyAuditChain(ro).valid).toBe(true);
    } finally {
      closeDatabaseCleanly(ro);
    }
  });
});
