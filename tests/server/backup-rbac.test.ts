import https from 'node:https';
import type { UserRole } from '@contabcore/shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { DpapiBackend } from '../../apps/desktop/src/main/security/dpapi-vmk-store';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import { inspectCcbakHeader } from '../../apps/desktop/src/server/backups/ccbak-packager';
import { generateRecoveryKey } from '../../apps/desktop/src/server/crypto/recovery-key';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const memoryDpapi: DpapiBackend = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from(`dpapi:${plain}`, 'utf8'),
  decryptString: (cipher) => cipher.toString('utf8').replace(/^dpapi:/, ''),
};

async function apiReq(
  agent: https.Agent,
  baseUrl: string,
  method: string,
  pathname: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const payload = body !== undefined ? JSON.stringify(body) : null;
  const headers: Record<string, string> = payload
    ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)) }
    : {};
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

const mockDriveFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.includes('oauth2.googleapis.com/token'))
    return new Response(
      JSON.stringify({ access_token: 'ya29.rbac', refresh_token: '1//rbac', expires_in: 3600 }),
    );
  if (url.includes('drive/v3/files') && init?.method === 'GET')
    return new Response(
      JSON.stringify({ files: [{ id: 'folder-rbac', name: 'ContabCore_Backups' }] }),
    );
  if (url.includes('uploadType=resumable'))
    return new Response('', { status: 200, headers: { location: 'https://upload.mock/s1' } });
  return url === 'https://upload.mock/s1'
    ? new Response(JSON.stringify({ id: 'drive-rbac-file' }))
    : new Response('', { status: 404 });
};

describe('F2-S4 RBAC Backups y Exclusividad PC Principal RN-14', () => {
  const handles: Array<{
    ws: TempWorkspaceHandle;
    server?: EmbeddedServerHandle;
    agent?: https.Agent;
  }> = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      h.agent?.destroy();
      if (h.server) await h.server.stop();
      h.ws.cleanup();
    }
  });

  async function bootServer() {
    const ws = createTempWorkspace('cc-f2s4-rbac-');
    const recoveryKey = generateRecoveryKey();
    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data/contabcore.sqlite'),
      identityDir: ws.resolvePath('identity'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
      dpapiBackend: memoryDpapi,
      backupRecoveryKey: recoveryKey,
      driveFetchImpl: mockDriveFetch,
    });
    const info = await server.start();
    const agent = createPinnedHttpsAgent({
      pinnedCertPem: info.certificatePem,
      pinnedCertSha256: info.pinnedCertSha256,
      serverIdentityPubPem: info.serverIdentityPubPem,
      allowedHosts: ['127.0.0.1'],
    });
    handles.push({ ws, server, agent });
    const baseUrl = `https://127.0.0.1:${info.port}`;
    const call = (m: string, p: string, b?: unknown, t?: string) =>
      apiReq(agent, baseUrl, m, p, b, t);

    const boot = await call('POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Piura RBAC',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: { username: 'boss_rbac', fullName: 'Jefe Estudio', password: 'MasterPass#2026' },
      serverDevice: {
        deviceId: 'srv-main-rbac',
        deviceName: 'PC Principal',
        publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    const bossToken = String((boot.data.session as { token: string }).token);

    for (const [id, role] of [
      ['client-lan-01', 'CLIENT_LAN'],
      ['client-rem-01', 'CLIENT_REMOTE'],
    ] as const) {
      const code = await call('POST', '/api/v1/pairing/code', {}, bossToken);
      const comp = await call('POST', '/api/v1/pairing/complete', {
        pairingCode: code.data.code,
        deviceId: id,
        deviceName: id,
        nodeRole: role,
        publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
      });
      expect(comp.status).toBe(200);
    }

    const specs = [
      ['op_admin', 'OPERATIONAL_ADMIN', true, 'SUPERVISED', 'FULL_READONLY'],
      ['rem_admin', 'TRUSTED_REMOTE_ADMIN', true, 'ASSIGNED', 'FULL_READONLY'],
      ['worker_1', 'ACCOUNTANT_WORKER', false, 'NONE', 'DIRECTORY_ONLY'],
      ['tech_1', 'TECH_SUPPORT', false, 'NONE', 'DISABLED'],
    ] as const satisfies ReadonlyArray<[string, UserRole, boolean, string, string]>;
    for (const [u, r, v, s, o] of specs) {
      const res = await call(
        'POST',
        '/api/v1/users',
        {
          username: u,
          fullName: u,
          role: r,
          password: 'RolePass#2026!',
          canViewSecretsDirect: v,
          secretScope: s,
          offlineCachePolicy: o,
        },
        bossToken,
      );
      expect(res.status).toBe(201);
    }
    const login = async (u: string, d: string) =>
      String(
        (
          await call('POST', '/api/v1/auth/login', {
            username: u,
            password: 'RolePass#2026!',
            deviceId: d,
          })
        ).data.token,
      );

    return {
      server,
      call,
      recoveryKey,
      tokens: {
        SUPERADMIN: bossToken,
        OP_MAIN: await login('op_admin', 'srv-main-rbac'),
        OP_LAN: await login('op_admin', 'client-lan-01'),
        OP_REMOTE: await login('op_admin', 'client-rem-01'),
        TRUSTED_REMOTE: await login('rem_admin', 'client-rem-01'),
        WORKER: await login('worker_1', 'client-lan-01'),
        TECH_SUPPORT: await login('tech_1', 'srv-main-rbac'),
      },
    };
  }

  it('aplica RN-14 (403 LOCAL_BACKUP_PC_MAIN_ONLY en clientes) y matriz RBAC completa en Triple Respaldo', async () => {
    const { server, call, recoveryKey, tokens } = await bootServer();

    for (const tok of [tokens.OP_LAN, tokens.OP_REMOTE]) {
      const blocked = await call('POST', '/api/v1/backups/local', {}, tok);
      expect(blocked.status).toBe(403);
      expect(blocked.data.error).toBe('LOCAL_BACKUP_PC_MAIN_ONLY');
    }
    const blkRow = server.db
      .prepare("SELECT COUNT(*) AS cnt FROM audit_logs WHERE event_type = 'BACKUP_LOCAL_BLOCKED'")
      .get() as { cnt: number };
    expect(blkRow.cnt).toBe(2);
    const apRes = await call(
      'POST',
      '/api/v1/backups/local',
      { superadminApprovalToken: tokens.SUPERADMIN },
      tokens.OP_LAN,
    );
    expect(apRes.status).toBe(201);

    const allowedMain = await call(
      'POST',
      '/api/v1/backups/local',
      { recoveryKey },
      tokens.OP_MAIN,
    );
    expect(allowedMain.status).toBe(201);
    const ccbakPath = String(allowedMain.data.filePath);
    expect(inspectCcbakHeader(ccbakPath).header.format).toBe('CCBAK1');

    const usbCreated = await call(
      'POST',
      '/api/v1/backups/usb-devices',
      { hardwareSerial: 'HW-BOSS-99', volumeSerial: 'VOL-BOSS-99', label: 'USB Oficina' },
      tokens.SUPERADMIN,
    );
    expect(usbCreated.status).toBe(201);
    const usbId = String(usbCreated.data.id);

    const forbiddenLower: Array<[string, string, unknown?]> = [
      ['POST', '/api/v1/backups/local', {}],
      ['GET', '/api/v1/backups/history'],
      ['GET', '/api/v1/backups/usb-devices'],
      [
        'POST',
        '/api/v1/backups/usb-devices',
        { hardwareSerial: 'HW-1', volumeSerial: 'VOL-1', label: 'USB' },
      ],
      ['DELETE', `/api/v1/backups/usb-devices/${usbId}`],
      ['POST', '/api/v1/backups/drive/auth-url', {}],
      ['POST', '/api/v1/backups/drive/callback', { code: 'x' }],
      ['POST', '/api/v1/backups/drive/upload', {}],
      ['POST', '/api/v1/backups/restore', { ccbakPath, recoveryKey }],
    ];
    for (const tok of [tokens.WORKER, tokens.TRUSTED_REMOTE, tokens.TECH_SUPPORT]) {
      for (const [m, p, b] of forbiddenLower) expect((await call(m, p, b, tok)).status).toBe(403);
    }

    const forbiddenOp: Array<[string, string, unknown?, string?]> = [
      [
        'POST',
        '/api/v1/backups/usb-devices',
        { hardwareSerial: 'HW-OP', volumeSerial: 'VOL-OP', label: 'USB' },
      ],
      ['DELETE', `/api/v1/backups/usb-devices/${usbId}`],
      ['POST', '/api/v1/backups/drive/auth-url', {}],
      ['POST', '/api/v1/backups/drive/callback', { code: 'x' }],
      ['POST', '/api/v1/backups/drive/upload', {}, tokens.OP_LAN],
      ['POST', '/api/v1/backups/restore', { ccbakPath, recoveryKey }],
    ];
    for (const [m, p, b, tok] of forbiddenOp)
      expect((await call(m, p, b, tok ?? tokens.OP_MAIN)).status).toBe(403);

    expect(
      (await call('GET', '/api/v1/backups/usb-devices', undefined, tokens.OP_MAIN)).status,
    ).toBe(200);
    expect((await call('GET', '/api/v1/backups/history', undefined, tokens.OP_MAIN)).status).toBe(
      200,
    );

    const drvBefore = await call('GET', '/api/v1/backups/drive/status', undefined, tokens.OP_MAIN);
    expect(drvBefore.status).toBe(200);
    expect(drvBefore.data).toEqual({ linked: false, accountEmail: null, lastUploadAt: null });

    const authUrl = await call('POST', '/api/v1/backups/drive/auth-url', {}, tokens.SUPERADMIN);
    expect(authUrl.status).toBe(200);
    expect(
      (
        await call(
          'POST',
          '/api/v1/backups/drive/callback',
          { code: 'pkce-code', state: authUrl.data.state },
          tokens.SUPERADMIN,
        )
      ).status,
    ).toBe(200);
    const drvLinked = await call(
      'GET',
      '/api/v1/backups/drive/status',
      undefined,
      tokens.SUPERADMIN,
    );
    expect(drvLinked.status).toBe(200);
    expect(drvLinked.data.linked).toBe(true);
    expect(
      (await call('POST', '/api/v1/backups/drive/upload', { ccbakPath }, tokens.OP_MAIN)).status,
    ).toBe(200);
    const drvUploaded = await call(
      'GET',
      '/api/v1/backups/drive/status',
      undefined,
      tokens.SUPERADMIN,
    );
    expect(drvUploaded.data.linked).toBe(true);
    expect(typeof drvUploaded.data.lastUploadAt).toBe('string');
    const restoreRes = await call(
      'POST',
      '/api/v1/backups/restore',
      { ccbakPath, recoveryKey },
      tokens.SUPERADMIN,
    );
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.data.integrityOk).toBe(true);
    expect(
      (await call('DELETE', `/api/v1/backups/usb-devices/${usbId}`, undefined, tokens.SUPERADMIN))
        .status,
    ).toBe(200);
    expect(verifyAuditChain(server.db).valid).toBe(true);
  });
});
