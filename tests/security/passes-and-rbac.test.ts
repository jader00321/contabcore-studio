import https from 'node:https';
import { computeRucCheckDigit, type UserRole } from '@contabcore/shared';
import { io as createSocketClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import {
  closeDatabaseCleanly,
  openReadOnlyConnection,
} from '../../apps/desktop/src/server/db/connection';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const mkRuc = (p10: string) => `${p10}${computeRucCheckDigit(p10)}`;

function apiJson(
  agent: https.Agent,
  baseUrl: string,
  method: string,
  pathname: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const payload = body !== undefined ? JSON.stringify(body) : null;
  const headers: Record<string, string> = {};
  if (payload) {
    headers['content-type'] = 'application/json';
    headers['content-length'] = String(Buffer.byteLength(payload));
  }
  if (token) headers.authorization = `Bearer ${token}`;
  return new Promise((resolve, reject) => {
    const req = https.request(`${baseUrl}${pathname}`, { method, agent, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const txt = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode ?? 0, data: txt ? JSON.parse(txt) : {} });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function connectSocket(baseUrl: string, agent: https.Agent, token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const opts = { auth: { token }, agent: agent as unknown as boolean, reconnection: false };
    const s = createSocketClient(baseUrl, { ...opts, transports: ['websocket', 'polling'] });
    const t = setTimeout(() => reject(new Error('Timeout Socket.IO')), 3000);
    s.once('connect', () => {
      clearTimeout(t);
      resolve(s);
    });
    s.once('connect_error', (e) => {
      clearTimeout(t);
      reject(e);
    });
  });
}

function waitSocket<T>(socket: Socket, event: string, timeoutMs = 950): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout ${event}`)), timeoutMs);
    socket.once(event, (p: T) => {
      clearTimeout(t);
      resolve(p);
    });
  });
}

describe('F2-S1 Pases Temporales, Socket.IO en tiempo real y matriz RBAC', () => {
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

  it('valida ciclo completo de Pase Temporal, Socket.IO (< 1s), 403/400/409, TRUSTED_REMOTE_ADMIN y TECH_SUPPORT', async () => {
    const ws = createTempWorkspace('cc-f2s1-passes-');
    const dbPath = ws.resolvePath('data/passes.sqlite');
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
    const tokens: Record<string, string> = {};
    const userIds: Record<string, string> = {};
    const req = (m: string, p: string, b?: unknown, t = tokens.SUPERADMIN) =>
      apiJson(agent, baseUrl, m, p, b, t);

    const devKeys = generateEd25519Identity();
    const boot = await req('POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Piura Norte SAC',
      studioRuc: mkRuc('2010007097'),
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: { username: 'boss', fullName: 'Jefe', password: 'MasterPass#2026' },
      serverDevice: {
        deviceId: 'srv-main-f2s1',
        deviceName: 'PC Principal',
        publicKeyEd25519: devKeys.serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    tokens.SUPERADMIN = (boot.data.session as { token: string }).token;
    userIds.SUPERADMIN = String(boot.data.userId);

    const roles: Array<
      [
        string,
        UserRole,
        boolean,
        'NONE' | 'ASSIGNED' | 'SUPERVISED',
        'FULL_READONLY' | 'DIRECTORY_ONLY' | 'DISABLED',
      ]
    > = [
      ['cpa_admin', 'OPERATIONAL_ADMIN', true, 'SUPERVISED', 'FULL_READONLY'],
      ['rem_admin', 'TRUSTED_REMOTE_ADMIN', true, 'ASSIGNED', 'FULL_READONLY'],
      ['worker_ana', 'ACCOUNTANT_WORKER', false, 'NONE', 'DIRECTORY_ONLY'],
      ['tech_supp', 'TECH_SUPPORT', false, 'NONE', 'DISABLED'],
    ];
    for (const [username, role, canViewSecretsDirect, secretScope, offlineCachePolicy] of roles) {
      const u = { username, fullName: `User ${username}`, role, password: 'RolePass#2026!' };
      const c = await req('POST', '/api/v1/users', {
        ...u,
        canViewSecretsDirect,
        secretScope,
        offlineCachePolicy,
        portfolioScope: role === 'ACCOUNTANT_WORKER' ? 'ASSIGNED_ONLY' : undefined,
      });
      expect(c.status).toBe(201);
      userIds[role] = String(c.data.id);
      const lg = await req(
        'POST',
        '/api/v1/auth/login',
        { username, password: 'RolePass#2026!', deviceId: 'srv-main-f2s1' },
        undefined,
      );
      expect(lg.status).toBe(200);
      tokens[role] = String(lg.data.token);
    }

    const mkClient = async (p10: string, razonSocial: string, regimen: 'RMT' | 'RG') =>
      String(
        (
          await req('POST', '/api/v1/clients', {
            ruc: mkRuc(p10),
            razonSocial,
            lifecycleStatus: 'ACTIVO',
            regimen,
          })
        ).data.id,
      );
    const clientAId = await mkClient('2010000001', 'CLIENTE ASIGNADO SAC', 'RMT');
    const clientBId = await mkClient('2010000002', 'CLIENTE AJENO SRL', 'RG');

    const mkVault = async (cid: string, label: string, plaintextSecret: string) =>
      String(
        (
          await req('POST', `/api/v1/vault/client/${cid}/entries`, {
            portalCode: 'SUNAT_SOL',
            label,
            usernamePlain: 'USER',
            plaintextSecret,
          })
        ).data.id,
      );
    const vaultAId = await mkVault(clientAId, 'SOL A', 'ClaveSolAsignada#2026');
    const vaultBId = await mkVault(clientBId, 'SOL B', 'ClaveSolAjena#2026');

    await req('POST', '/api/v1/clients/assign', {
      clientIds: [clientAId],
      userId: userIds.ACCOUNTANT_WORKER,
      assignmentRole: 'PRIMARY_ACCOUNTANT',
    });
    await req('POST', '/api/v1/clients/assign', {
      clientIds: [clientAId],
      userId: userIds.TRUSTED_REMOTE_ADMIN,
      assignmentRole: 'TRUSTED_ADMIN_SCOPE',
    });

    const adminSocket = await connectSocket(baseUrl, agent, tokens.OPERATIONAL_ADMIN!);
    const workerSocket = await connectSocket(baseUrl, agent, tokens.ACCOUNTANT_WORKER!);
    rec.sockets.push(adminSocket, workerSocket);

    const reveal = (t: string | undefined, cid = clientAId, vaultEntryId = vaultAId) =>
      req('POST', `/api/v1/vault/client/${cid}/reveal`, { vaultEntryId }, t);
    const reqPass = (t: string | undefined, cid: string, vid: string, reason: string) =>
      req(
        'POST',
        '/api/v1/passes/request',
        { clientId: cid, vaultEntryId: vid, durationPreset: '15_MIN', reason },
        t,
      );

    // 1. Trabajador sin pase -> 403; empresa ajena -> 403; motivo < 5 chars -> 400
    expect((await reveal(tokens.ACCOUNTANT_WORKER)).status).toBe(403);
    expect(
      (await reqPass(tokens.ACCOUNTANT_WORKER, clientBId, vaultBId, 'Empresa ajena')).status,
    ).toBe(403);
    expect((await reqPass(tokens.ACCOUNTANT_WORKER, clientAId, vaultAId, 'abc')).status).toBe(400);

    // 2. Trabajador solicita pase sobre empresa asignada -> 201 + pass:requested en Admin
    const requestedP = waitSocket<Record<string, unknown>>(adminSocket, 'pass:requested');
    const createdPass = await reqPass(
      tokens.ACCOUNTANT_WORKER,
      clientAId,
      vaultAId,
      'Pago urgente SPOT',
    );
    expect(createdPass.status).toBe(201);
    expect(createdPass.data.status).toBe('PENDIENTE');
    const passId = String(createdPass.data.id);
    expect(await requestedP).toEqual({
      event: 'pass:requested',
      passId,
      workerUserId: userIds.ACCOUNTANT_WORKER,
      clientId: clientAId,
      durationPreset: '15_MIN',
    });

    // 3. Trabajador intenta auto-aprobarse -> 403
    const selfRes = await req(
      'PATCH',
      `/api/v1/passes/${passId}/resolve`,
      { decision: 'APROBADO', durationPreset: '15_MIN' },
      tokens.ACCOUNTANT_WORKER,
    );
    expect(selfRes.status).toBe(403);

    // 4. OPERATIONAL_ADMIN aprueba -> pass:resolved en worker, reveal 200 y 2da resolucion 409
    const resolvedP = waitSocket<Record<string, unknown>>(workerSocket, 'pass:resolved');
    const approveRes = await req(
      'PATCH',
      `/api/v1/passes/${passId}/resolve`,
      { decision: 'APROBADO', durationPreset: '15_MIN' },
      tokens.OPERATIONAL_ADMIN,
    );
    expect(approveRes.status).toBe(200);
    expect(approveRes.data.status).toBe('APROBADO');
    expect(await resolvedP).toEqual({
      event: 'pass:resolved',
      passId,
      status: 'APROBADO',
      expiresAt: approveRes.data.expiresAt,
    });

    const revealWithPass = await reveal(tokens.ACCOUNTANT_WORKER);
    expect(revealWithPass.status).toBe(200);
    expect(revealWithPass.data.secretPlain).toBe('ClaveSolAsignada#2026');
    expect(
      (
        await req(
          'PATCH',
          `/api/v1/passes/${passId}/resolve`,
          { decision: 'RECHAZADO' },
          tokens.SUPERADMIN,
        )
      ).status,
    ).toBe(409);

    // 5. OPERATIONAL_ADMIN revoca -> pass:revoked < 1s y siguiente reveal -> 403
    const revokedP = waitSocket<Record<string, unknown>>(workerSocket, 'pass:revoked', 950);
    const revokeRes = await req(
      'POST',
      `/api/v1/passes/${passId}/revoke`,
      { note: 'Listo' },
      tokens.OPERATIONAL_ADMIN,
    );
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.data.status).toBe('REVOCADO');
    expect(await revokedP).toEqual({ event: 'pass:revoked', passId, reason: 'MANUAL_REVOCATION' });
    expect((await reveal(tokens.ACCOUNTANT_WORKER)).status).toBe(403);

    // 6. TRUSTED_REMOTE_ADMIN: ASSIGNED vs GLOBAL y bloqueo total TECH_SUPPORT
    const remA = await reveal(tokens.TRUSTED_REMOTE_ADMIN);
    expect(remA.status).toBe(200);
    expect(remA.data.secretPlain).toBe('ClaveSolAsignada#2026');
    expect((await reveal(tokens.TRUSTED_REMOTE_ADMIN, clientBId, vaultBId)).status).toBe(403);

    expect(
      (
        await req('PATCH', `/api/v1/users/${userIds.TRUSTED_REMOTE_ADMIN}`, {
          secretScope: 'GLOBAL',
        })
      ).status,
    ).toBe(200);
    const remB = await reveal(tokens.TRUSTED_REMOTE_ADMIN, clientBId, vaultBId);
    expect(remB.status).toBe(200);
    expect(remB.data.secretPlain).toBe('ClaveSolAjena#2026');

    expect((await req('GET', '/api/v1/passes', undefined, tokens.TECH_SUPPORT)).status).toBe(403);
    expect(
      (await reqPass(tokens.TECH_SUPPORT, clientAId, vaultAId, 'Soporte bloqueado')).status,
    ).toBe(403);
    expect((await reveal(tokens.TECH_SUPPORT)).status).toBe(403);

    const workerList = await req('GET', '/api/v1/passes', undefined, tokens.ACCOUNTANT_WORKER);
    expect(workerList.status).toBe(200);
    expect(workerList.data.items).toHaveLength(1);

    for (const s of rec.sockets) s.disconnect();
    rec.sockets.length = 0;
    agent.destroy();
    await server.stop();

    const ro = openReadOnlyConnection(dbPath);
    try {
      const chain = verifyAuditChain(ro);
      expect(chain.valid).toBe(true);
      expect(chain.totalEntries).toBeGreaterThanOrEqual(8);
    } finally {
      closeDatabaseCleanly(ro);
    }
  });
});
