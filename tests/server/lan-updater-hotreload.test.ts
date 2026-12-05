import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import type { PortalsConfigManifest } from '@contabcore/shared';
import { io as createSocketClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import {
  BootCanaryManager,
  downloadAndVerifyLanUpdate,
  verifyFileSha512,
} from '../../apps/desktop/src/main/updater/lan-updater';
import { PortalHotReloadController } from '../../apps/desktop/src/main/windows/portal-hot-reload';
import {
  PortalViewManager,
  type PortalViewAdapter,
} from '../../apps/desktop/src/main/windows/portal-view-manager';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import {
  closeDatabaseCleanly,
  openDatabase,
  openReadOnlyConnection,
} from '../../apps/desktop/src/server/db/connection';
import { seedInitialCatalogs } from '../../apps/desktop/src/server/db/portal-seed';
import {
  DEFAULT_PORTALS_CONFIG_VERSION,
  signPortalsManifest,
  verifyPortalsConfigSignature,
} from '../../apps/desktop/src/server/portals/default-portals-config';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const sha512B64 = (buf: Buffer) => crypto.createHash('sha512').update(buf).digest('base64');
const mkYml = (v: string, f: string, s: string, sz: number) =>
  `version: ${v}\nfiles:\n  - url: ${f}\n    sha512: ${s}\n    size: ${sz}\npath: ${f}\nsha512: ${s}\n`;

async function req(
  agent: https.Agent,
  url: string,
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const payload = body !== undefined ? JSON.stringify(body) : null;
  const headers: Record<string, string> = payload
    ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)) }
    : {};
  if (token) headers.authorization = `Bearer ${token}`;
  return new Promise((resolve, reject) => {
    const r = https.request(`${url}${path}`, { method, agent, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode ?? 0, json: raw ? JSON.parse(raw) : {} });
      });
    });
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}

async function watchSocket<T>(
  baseUrl: string,
  agent: https.Agent,
  token: string,
  event: string,
  sockets: Socket[],
): Promise<{ wait: Promise<T> }> {
  const sock = await new Promise<Socket>((resolve, reject) => {
    const s = createSocketClient(baseUrl, {
      auth: { token },
      agent: agent as unknown as boolean,
      reconnection: false,
      transports: ['websocket', 'polling'],
    });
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
  sockets.push(sock);
  const wait = new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout ${event}`)), 1500);
    sock.once(event, (p: T) => {
      clearTimeout(t);
      resolve(p);
    });
  });
  return { wait };
}

describe('F2-S3 Servidor LAN /updates/, BootCanaryManager y Hot-Reload Ed25519', () => {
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

  async function bootServer() {
    const ws = createTempWorkspace('cc-f2s3-');
    const updatesDir = ws.resolvePath('updates');
    fs.mkdirSync(updatesDir, { recursive: true });
    const dbPath = ws.resolvePath('data/contabcore.sqlite');
    const server = await createEmbeddedServer({
      dbPath,
      identityDir: ws.resolvePath('identity'),
      updatesDir,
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
    const devKeys = generateEd25519Identity();
    const boot = await req(agent, baseUrl, 'POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Piura',
      studioRuc: null,
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: { username: 'boss_f2s3', fullName: 'Jefe', password: 'MasterPass#2026' },
      serverDevice: {
        deviceId: 'srv-main-f2s3',
        deviceName: 'PC',
        publicKeyEd25519: devKeys.serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    const adminToken = String((boot.json.session as { token: string }).token);
    const userPayload = {
      username: 'cpa_f2s3',
      fullName: 'CPA',
      role: 'OPERATIONAL_ADMIN',
      password: 'RolePass#2026!',
      canViewSecretsDirect: true,
      secretScope: 'GLOBAL',
      offlineCachePolicy: 'FULL_READONLY',
    };
    await req(agent, baseUrl, 'POST', '/api/v1/users', userPayload, adminToken);
    const login = await req(agent, baseUrl, 'POST', '/api/v1/auth/login', {
      username: 'cpa_f2s3',
      password: 'RolePass#2026!',
      deviceId: 'srv-main-f2s3',
    });
    const opToken = String(login.json.token);
    const call = (m: string, p: string, b?: unknown, t = adminToken) =>
      req(agent, baseUrl, m, p, b, t);
    const watch = <T>(ev: string) => watchSocket<T>(baseUrl, agent, opToken, ev, rec.sockets);
    return { ws, dbPath, server, info, agent, baseUrl, opToken, rec, call, watch };
  }

  it('sirve /updates/ seguro con SHA-512, rechaza traversal/corrupcion y difunde system:update_available', async () => {
    const { ws, server, agent, baseUrl, opToken, call, watch } = await bootServer();
    const file = 'ContabCore-Studio-Setup-0.2.0.exe';
    const bytes = Buffer.from('NSIS-MOCK-BINARY-PAYLOAD-0.2.0-VERIFIED', 'utf8');
    const validSha = sha512B64(bytes);
    fs.writeFileSync(ws.resolvePath('updates', file), bytes);
    fs.writeFileSync(
      ws.resolvePath('updates', 'latest.yml'),
      mkYml('0.2.0', file, sha512B64(Buffer.from('WRONG')), bytes.length),
    );

    expect((await call('POST', '/api/v1/updates/announce', {}, opToken)).status).toBe(403);
    const mismatch = await call('POST', '/api/v1/updates/announce', {});
    expect([mismatch.status, mismatch.json.error]).toEqual([400, 'UPDATE_INTEGRITY_MISMATCH']);

    fs.writeFileSync(
      ws.resolvePath('updates', 'latest.yml'),
      mkYml('0.2.0', file, validSha, bytes.length),
    );
    const watcher = await watch<{ event: string; version: string }>('system:update_available');
    const announced = await call('POST', '/api/v1/updates/announce', { releaseNotes: 'SIRE v0.2' });
    expect(announced.status).toBe(200);
    expect(await watcher.wait).toMatchObject({
      event: 'system:update_available',
      version: '0.2.0',
    });

    const okDl = await downloadAndVerifyLanUpdate({
      baseUrl,
      httpsAgent: agent,
      targetDir: ws.resolvePath('client-ok'),
      currentVersion: '0.1.0',
    });
    expect(okDl.status).toBe('DOWNLOADED');
    expect(await verifyFileSha512(okDl.installerPath!, validSha)).toBe(true);

    fs.writeFileSync(ws.resolvePath('updates', file), Buffer.from('TAMPERED-EXE'));
    const badDir = ws.resolvePath('client-bad');
    await expect(
      downloadAndVerifyLanUpdate({ baseUrl, httpsAgent: agent, targetDir: badDir }),
    ).rejects.toMatchObject({ code: 'UPDATE_SHA512_MISMATCH' });
    expect(fs.readdirSync(badDir)).toEqual([]);

    expect([400, 403]).toContain((await call('GET', '/updates/..%2F..%2Fsecrets.db')).status);
    expect([400, 403]).toContain((await call('GET', '/updates/secrets.sqlite')).status);
    expect((await call('GET', '/updates/ContabCore-0.9.9.exe')).status).toBe(404);
    expect(verifyAuditChain(server.db).valid).toBe(true);
  });

  it('BootCanaryManager dispara rollback tras 2 fallos en < 30 s y limpia estado al marcar sano', async () => {
    const ws = createTempWorkspace('cc-canary-');
    handles.push({ ws, sockets: [] });
    let clockMs = 10_000;
    const rollbackSpy = vi.fn();
    const prevPath = ws.resolvePath('rollback/ContabCore-0.1.0.exe');
    const canary = new BootCanaryManager({
      canaryFilePath: ws.resolvePath('boot_canary.json'),
      nowProvider: () => clockMs,
      onRollbackRequired: rollbackSpy,
    });

    const armed = canary.armUpdateCandidate({
      targetVersion: '0.2.0',
      previousVersion: '0.1.0',
      previousInstallerPath: prevPath,
    });
    expect(armed.status).toBe('PENDING_VERIFICATION');
    clockMs = 12_000;
    expect((await canary.recordStartupAttempt()).rollbackTriggered).toBe(false);
    clockMs = 20_000;
    expect((await canary.recordStartupAttempt()).canary?.consecutiveFailures).toBe(1);
    clockMs = 28_000;
    const third = await canary.recordStartupAttempt();
    expect(third.rollbackTriggered).toBe(true);
    expect(third.status).toBe('ROLLBACK_TRIGGERED');
    expect(rollbackSpy).toHaveBeenCalledWith(
      expect.objectContaining({ previousVersion: '0.1.0', previousInstallerPath: prevPath }),
    );

    canary.armUpdateCandidate({
      targetVersion: '0.2.1',
      previousVersion: '0.1.0',
      previousInstallerPath: prevPath,
    });
    clockMs = 50_000;
    await canary.recordStartupAttempt();
    const healthy = canary.markBootHealthy();
    expect(healthy?.status).toBe('HEALTHY');
    expect(healthy?.consecutiveFailures).toBe(0);
    expect((await canary.recordStartupAttempt()).rollbackTriggered).toBe(false);
  });

  it('valida hot-reload firmado Ed25519 en PUT /api/v1/portals/config sin cerrar WebContentsView activos', async () => {
    const { dbPath, server, info, opToken, rec, call, watch } = await bootServer();
    let closeCalls = 0;
    let loadCalls = 0;
    const noop = () => undefined;
    const mgr = new PortalViewManager({
      hostWindow: { contentView: { addChildView: noop, removeChildView: noop } },
      preloadPortalPath: 'preload-portal.js',
      getDownloadsRootPath: () => rec.ws.resolvePath('Carpeta_Estudio'),
      createPortalView: (): PortalViewAdapter => ({
        setBounds: noop,
        setVisible: noop,
        webContents: {
          loadURL: () => void (loadCalls += 1),
          downloadURL: noop,
          getURL: () => 'https://e-menu.sunat.gob.pe/',
          close: () => void (closeCalls += 1),
          session: { clearCache: noop, on: noop },
          setWindowOpenHandler: () => ({ action: 'allow' }),
          on: noop,
        },
      }),
    });
    const tabs: Array<
      [string, string, string, 'SUNAT_SOL_BUZON' | 'EXT_AFPNET', string, string[]]
    > = [
      [
        '11111111-1111-4111-8111-111111111111',
        '20100070970',
        'UNO',
        'SUNAT_SOL_BUZON',
        'https://api-seguridad.sunat.gob.pe/',
        ['api-seguridad.sunat.gob.pe'],
      ],
      [
        '22222222-2222-4222-8222-222222222222',
        '20100000018',
        'DOS',
        'EXT_AFPNET',
        'https://www.afpnet.com.pe/',
        ['www.afpnet.com.pe'],
      ],
    ];
    for (const [clientId, ruc, razonSocial, portalCode, url, allowedDomains] of tabs) {
      await mgr.openOrActivateTab({ clientId, ruc, razonSocial, portalCode, url, allowedDomains });
    }
    const loadBaseline = loadCalls;
    const initial = (await call('GET', '/api/v1/portals/config', undefined, opToken))
      .json as unknown as PortalsConfigManifest;
    const hot = new PortalHotReloadController({
      initialManifest: initial,
      trustedPublicKeyPem: info.serverIdentityPubPem,
      onManifestApplied: (m) => mgr.refreshPortalPolicies(m),
    });

    const signed = signPortalsManifest(server.tlsIdentity.serverIdentityPrivPem, {
      configVersion: '2026.12.01.1',
      portals: initial.portals.map((p) =>
        p.portalCode === 'SUNAT_SOL_BUZON'
          ? {
              ...p,
              loginSteps: [
                { action: 'FILL_FIELD', field: 'ruc', selectors: ['#txtRucV2'] },
                ...p.loginSteps.slice(1),
              ],
            }
          : p,
      ),
      issuedAt: new Date().toISOString(),
    });
    const tampered: PortalsConfigManifest = {
      ...signed,
      portals: signed.portals.map((p, i) =>
        i === 0 ? { ...p, launchUrl: 'https://evil-phish.example.com/' } : p,
      ),
    };

    expect((await call('PUT', '/api/v1/portals/config', signed, opToken)).status).toBe(403);
    const badPut = await call('PUT', '/api/v1/portals/config', tampered);
    expect([badPut.status, badPut.json.error]).toEqual([400, 'INVALID_PORTALS_SIGNATURE']);
    expect(() => hot.applyHotUpdate(tampered)).toThrow(/INVALID_PORTALS_SIGNATURE/);

    const watcher = await watch<{ event: string; configVersion: string }>('portals:config_updated');
    expect((await call('PUT', '/api/v1/portals/config', signed)).status).toBe(200);
    expect(await watcher.wait).toEqual({
      event: 'portals:config_updated',
      configVersion: '2026.12.01.1',
    });

    const refreshed = (await call('GET', '/api/v1/portals/config', undefined, opToken))
      .json as unknown as PortalsConfigManifest;
    expect(refreshed.configVersion).toBe('2026.12.01.1');
    expect(hot.applyHotUpdate(refreshed).applied).toBe(true);
    expect(hot.getPortalConfig('SUNAT_SOL_BUZON')?.loginSteps[0]?.selectors[0]).toBe('#txtRucV2');
    expect([closeCalls, loadCalls, mgr.getTabSnapshot().length]).toEqual([0, loadBaseline, 2]);

    const roDb = openReadOnlyConnection(dbPath);
    try {
      const row = roDb
        .prepare(
          "SELECT config_version, selectors_json FROM portal_definitions WHERE portal_code = 'SUNAT_SOL_BUZON'",
        )
        .get() as { config_version: string; selectors_json: string };
      expect(row.config_version).toBe('2026.12.01.1');
      expect(row.selectors_json).toContain('#txtRucV2');
      expect(verifyAuditChain(roDb).valid).toBe(true);
    } finally {
      closeDatabaseCleanly(roDb);
    }

    // Reiniciar servidor en el mismo SQLite y validar persistencia de portals.config.json (UAT-05B)
    await server.stop();
    const restarted = await createEmbeddedServer({
      dbPath,
      identityDir: rec.ws.resolvePath('identity'),
      updatesDir: rec.ws.resolvePath('updates'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
    });
    rec.server = restarted;
    const info2 = await restarted.start();
    const login2 = await req(
      rec.agent!,
      `https://127.0.0.1:${info2.port}`,
      'POST',
      '/api/v1/auth/login',
      { username: 'cpa_f2s3', password: 'RolePass#2026!', deviceId: 'srv-main-f2s3' },
    );
    expect(login2.status).toBe(200);
    const tok2 = String(login2.json.token);
    const persistedRes = await req(
      rec.agent!,
      `https://127.0.0.1:${info2.port}`,
      'GET',
      '/api/v1/portals/config',
      undefined,
      tok2,
    );
    expect(persistedRes.status).toBe(200);
    const persistedManifest = persistedRes.json as unknown as PortalsConfigManifest;
    expect(persistedManifest.configVersion).toBe('2026.12.01.1');
    expect(verifyPortalsConfigSignature(persistedManifest, info2.serverIdentityPubPem)).toBe(true);
    expect(
      persistedManifest.portals.find((p) => p.portalCode === 'SUNAT_SOL_BUZON')?.loginSteps[0]
        ?.selectors[0],
    ).toBe('#txtRucV2');

    // Simular fila legacy 2026.11.29.1 y verificar que seedInitialCatalogs actualiza solo legacy sin tocar 2026.12.01.1
    await restarted.stop();
    rec.server = undefined;
    const rwDb = openDatabase(dbPath);
    try {
      rwDb
        .prepare(
          "UPDATE portal_definitions SET launch_url = 'https://legacy.afpnet.example/', config_version = '2026.11.29.1' WHERE portal_code = 'EXT_AFPNET'",
        )
        .run();
      const seedRes = seedInitialCatalogs(rwDb);
      expect(seedRes.totalPortalsCount).toBe(18);
      const afpRow = rwDb
        .prepare(
          "SELECT launch_url, config_version FROM portal_definitions WHERE portal_code = 'EXT_AFPNET'",
        )
        .get() as { launch_url: string; config_version: string };
      expect(afpRow).toEqual({
        launch_url: 'https://www.afpnet.com.pe/',
        config_version: DEFAULT_PORTALS_CONFIG_VERSION,
      });
      const solRow = rwDb
        .prepare(
          "SELECT config_version, selectors_json FROM portal_definitions WHERE portal_code = 'SUNAT_SOL_BUZON'",
        )
        .get() as { config_version: string; selectors_json: string };
      expect(solRow.config_version).toBe('2026.12.01.1');
      expect(solRow.selectors_json).toContain('#txtRucV2');
    } finally {
      closeDatabaseCleanly(rwDb);
    }
  });
});
