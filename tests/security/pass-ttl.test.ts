import https from 'node:https';
import {
  calculateTempPassExpiresAtUtc,
  computeRucCheckDigit,
  type TempPassDuration,
} from '@contabcore/shared';
import { io as createSocketClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClipboardGuard } from '../../apps/desktop/src/main/security/clipboard-guard';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import {
  queryAuditEvents,
  verifyAuditChain,
} from '../../apps/desktop/src/server/audit/audit-service';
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

describe('F2-S1 Calculo TTL America/Lima, expiracion automatica servidor y ClipboardGuard 30s', () => {
  const handles: Array<{
    ws: TempWorkspaceHandle;
    server?: EmbeddedServerHandle;
    agent?: https.Agent;
    sockets: Socket[];
  }> = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (handles.length > 0) {
      const h = handles.pop()!;
      for (const s of h.sockets) s.disconnect();
      h.agent?.destroy();
      if (h.server) await h.server.stop();
      h.ws.cleanup();
    }
  });

  async function bootScenario(
    prefix: string,
    opts?: {
      nowProvider?: () => Date;
      tempPassDurationOverridesMs?: Partial<Record<TempPassDuration, number>>;
    },
  ) {
    const ws = createTempWorkspace(prefix);
    const dbPath = ws.resolvePath('data/ttl.sqlite');
    const server = await createEmbeddedServer({
      dbPath,
      identityDir: ws.resolvePath('identity'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
      ...opts,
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
    const call = (m: string, p: string, b?: unknown, t?: string) =>
      apiJson(agent, baseUrl, m, p, b, t);
    const devKeys = generateEd25519Identity();
    const serverDevice = {
      deviceId: 'srv-ttl-main',
      deviceName: 'PC',
      publicKeyEd25519: devKeys.serverIdentityPubBase64,
    };
    const bootRes = await call('POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio TTL SAC',
      studioRuc: mkRuc('2010007097'),
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: { username: 'boss', fullName: 'Jefe', password: 'MasterPass#2026' },
      serverDevice,
    });
    const adminToken = (bootRes.data.session as { token: string }).token;
    const uRes = await call(
      'POST',
      '/api/v1/users',
      {
        username: 'worker_ttl',
        fullName: 'Trabajador',
        role: 'ACCOUNTANT_WORKER',
        password: 'RolePass#2026!',
        canViewSecretsDirect: false,
        secretScope: 'NONE',
        offlineCachePolicy: 'DIRECTORY_ONLY',
      },
      adminToken,
    );
    const loginRes = await call('POST', '/api/v1/auth/login', {
      username: 'worker_ttl',
      password: 'RolePass#2026!',
      deviceId: 'srv-ttl-main',
    });
    const workerToken = String(loginRes.data.token);
    const cli = await call(
      'POST',
      '/api/v1/clients',
      {
        ruc: mkRuc('2010000005'),
        razonSocial: 'LIMA SAC',
        lifecycleStatus: 'ACTIVO',
        regimen: 'RMT',
      },
      adminToken,
    );
    const clientId = String(cli.data.id);
    const vRes = await call(
      'POST',
      `/api/v1/vault/client/${clientId}/entries`,
      {
        portalCode: 'SUNAT_SOL',
        label: 'SOL',
        usernamePlain: 'LIMAUSER',
        plaintextSecret: 'LimaSecret#2026',
      },
      adminToken,
    );
    const vaultEntryId = String(vRes.data.id);
    await call(
      'POST',
      '/api/v1/clients/assign',
      { clientIds: [clientId], userId: String(uRes.data.id) },
      adminToken,
    );
    return {
      rec,
      dbPath,
      server,
      agent,
      baseUrl,
      workerToken,
      reqPass: (durationPreset: TempPassDuration, reason: string) =>
        call(
          'POST',
          '/api/v1/passes/request',
          { clientId, vaultEntryId, durationPreset, reason },
          workerToken,
        ),
      approvePass: (id: string, durationPreset: TempPassDuration) =>
        call(
          'PATCH',
          `/api/v1/passes/${id}/resolve`,
          { decision: 'APROBADO', durationPreset },
          adminToken,
        ),
      reveal: () =>
        call('POST', `/api/v1/vault/client/${clientId}/reveal`, { vaultEntryId }, workerToken),
    };
  }

  it('calcula 15_MIN, 30_MIN, 2_HOURS y END_OF_SHIFT (19:00 PET diurno y topes nocturnos) en servidor', async () => {
    let fakeNow = new Date('2026-11-30T20:00:00.000Z');
    const ctx = await bootScenario('cc-f2s1-lima-', { nowProvider: () => fakeNow });

    const cases: Array<[string, TempPassDuration, string]> = [
      ['2026-11-30T20:00:00.000Z', '15_MIN', '2026-11-30T20:15:00.000Z'],
      ['2026-11-30T20:00:00.000Z', '30_MIN', '2026-11-30T20:30:00.000Z'],
      ['2026-11-30T20:00:00.000Z', '2_HOURS', '2026-11-30T22:00:00.000Z'],
      ['2026-11-30T20:00:00.000Z', 'END_OF_SHIFT', '2026-12-01T00:00:00.000Z'], // 15:00 -> 19:00 PET
      ['2026-12-01T01:30:00.000Z', 'END_OF_SHIFT', '2026-12-01T03:30:00.000Z'], // 20:30 -> 22:30 PET (+2h)
      ['2026-12-01T04:10:00.000Z', 'END_OF_SHIFT', '2026-12-01T04:59:00.000Z'], // 23:10 -> 23:59 PET
    ];

    for (const [atIso, preset, expectedUtc] of cases) {
      fakeNow = new Date(atIso);
      expect(calculateTempPassExpiresAtUtc(fakeNow, preset, '19:00')).toBe(expectedUtc);
      const reqRes = await ctx.reqPass(preset, `Prueba ${preset}`);
      expect(reqRes.status).toBe(201);
      const resRes = await ctx.approvePass(String(reqRes.data.id), preset);
      expect(resRes.status).toBe(200);
      expect(resRes.data.expiresAt).toBe(expectedUtc);
    }
  });

  it('expira pase automaticamente en servidor (< 1s), emite pass:revoked, bloquea reveal 403 y audita PASS_EXPIRED', async () => {
    const ctx = await bootScenario('cc-f2s1-autoexp-', {
      tempPassDurationOverridesMs: { '15_MIN': 180 },
    });
    const workerSocket = await new Promise<Socket>((resolve, reject) => {
      const opts = {
        auth: { token: ctx.workerToken },
        agent: ctx.agent as unknown as boolean,
        reconnection: false,
      };
      const s = createSocketClient(ctx.baseUrl, { ...opts, transports: ['websocket', 'polling'] });
      s.once('connect', () => resolve(s));
      s.once('connect_error', reject);
    });
    ctx.rec.sockets.push(workerSocket);

    const passId = String((await ctx.reqPass('15_MIN', 'TTL corto de prueba')).data.id);
    const expiredP = new Promise<{ event: string; passId: string; reason: string }>(
      (resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Timeout pass:revoked EXPIRED')), 950);
        workerSocket.once(
          'pass:revoked',
          (p: { event: string; passId: string; reason: string }) => {
            clearTimeout(t);
            resolve(p);
          },
        );
      },
    );

    expect((await ctx.approvePass(passId, '15_MIN')).status).toBe(200);
    const revealOk = await ctx.reveal();
    expect(revealOk.status).toBe(200);
    expect(revealOk.data.secretPlain).toBe('LimaSecret#2026');

    expect(await expiredP).toEqual({ event: 'pass:revoked', passId, reason: 'EXPIRED' });
    expect((await ctx.reveal()).status).toBe(403);

    const row = ctx.server.db
      .prepare('SELECT status FROM temp_access_passes WHERE id = ?')
      .get(passId) as { status: string };
    expect(row.status).toBe('EXPIRADO');
    const expAudit = queryAuditEvents(ctx.server.db, {
      eventType: 'PASS_EXPIRED',
      entityType: 'temp_access_passes',
    });
    expect(expAudit.some((e) => e.entity_id === passId)).toBe(true);

    for (const s of ctx.rec.sockets) s.disconnect();
    ctx.rec.sockets.length = 0;
    ctx.agent.destroy();
    await ctx.server.stop();

    const ro = openReadOnlyConnection(ctx.dbPath);
    try {
      expect(verifyAuditChain(ro).valid).toBe(true);
    } finally {
      closeDatabaseCleanly(ro);
    }
  });

  it('ClipboardGuard autolimpia a 30,000 ms, respeta texto distinto y limpia inmediato con wipeNowIfStillSecret', () => {
    vi.useFakeTimers();
    let clipboardText = '';
    const guard = new ClipboardGuard({
      adapter: {
        readText: () => clipboardText,
        writeText: (txt) => {
          clipboardText = txt;
        },
        clear: () => {
          clipboardText = '';
        },
      },
    });

    guard.copySecretWithAutoWipe('ClaveSolUltraSecreta#2026');
    expect(clipboardText).toBe('ClaveSolUltraSecreta#2026');
    expect(JSON.stringify(guard)).not.toContain('ClaveSolUltraSecreta#2026');
    vi.advanceTimersByTime(29_999);
    expect(clipboardText).toBe('ClaveSolUltraSecreta#2026');
    vi.advanceTimersByTime(1);
    expect(clipboardText).toBe('');

    guard.copySecretWithAutoWipe('ClaveAfp#2026');
    vi.advanceTimersByTime(10_000);
    clipboardText = '20600000013';
    vi.advanceTimersByTime(20_000);
    expect(clipboardText).toBe('20600000013');

    guard.copySecretWithAutoWipe('ClavePinLock#2026');
    expect(guard.wipeNowIfStillSecret()).toBe(true);
    expect(clipboardText).toBe('');

    guard.copySecretWithAutoWipe('OtraClave#2026');
    clipboardText = 'TextoNormalUsuario';
    expect(guard.wipeNowIfStillSecret()).toBe(false);
    expect(clipboardText).toBe('TextoNormalUsuario');
    guard.dispose();
  });
});
