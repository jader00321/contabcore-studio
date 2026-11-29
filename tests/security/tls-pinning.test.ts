import crypto from 'node:crypto';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { HealthResponseSchema } from '@contabcore/shared';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createElectronCertificateVerifyProc,
  createPinnedHttpsAgent,
} from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import {
  generateEd25519Identity,
  generateSelfSignedEcdsaCert,
  verifyNetworkEndpointsSignature,
  type SignedNetworkEndpointsPayload,
} from '../../apps/desktop/src/server/crypto/tls-identity';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

async function httpsRequestJson(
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
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode ?? 0, data: text ? JSON.parse(text) : {} });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('F1-S3 TLS Certificate Pinning, MitM rejection y emparejamiento 6 digitos', () => {
  const handles: Array<{
    ws: TempWorkspaceHandle;
    server?: EmbeddedServerHandle;
    mitm?: https.Server;
    agents: https.Agent[];
  }> = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      for (const a of h.agents) a.destroy();
      if (h.mitm) {
        await new Promise<void>((res) => h.mitm?.close(() => res()));
      }
      if (h.server) await h.server.stop();
      h.ws.cleanup();
    }
  });

  it('levanta servidor HTTPS ECDSA P-256 validado, verifica endpoints Ed25519 y bloquea MitM', async () => {
    const ws = createTempWorkspace('cc-tls-pin-');
    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data/server.sqlite'),
      identityDir: ws.resolvePath('identity'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
    });
    const rec: (typeof handles)[number] = { ws, server, agents: [] };
    handles.push(rec);
    const info = await server.start();

    const x509 = new crypto.X509Certificate(info.certificatePem);
    expect(x509.subjectAltName).toContain('DNS:contabcore.local');
    expect(x509.subjectAltName).toContain('IP Address:127.0.0.1');

    const pinnedAgent = createPinnedHttpsAgent({
      pinnedCertPem: info.certificatePem,
      pinnedCertSha256: info.pinnedCertSha256,
      serverIdentityPubPem: info.serverIdentityPubPem,
      allowedHosts: ['127.0.0.1'],
    });
    rec.agents.push(pinnedAgent);
    const baseUrl = `https://127.0.0.1:${info.port}`;

    const health = await httpsRequestJson(pinnedAgent, baseUrl, 'GET', '/api/v1/health');
    expect(health.status).toBe(200);
    expect(HealthResponseSchema.parse(health.data).walMode).toBe('wal');

    const epRes = await httpsRequestJson(pinnedAgent, baseUrl, 'GET', '/api/v1/network/endpoints');
    expect(epRes.status).toBe(200);
    const endpoints = epRes.data as unknown as SignedNetworkEndpointsPayload;
    expect(verifyNetworkEndpointsSignature(endpoints, info.serverIdentityPubPem)).toBe(true);

    // Electron setCertificateVerifyProc helper acepta hoja fija y rechaza MitM o host no autorizado
    const verifyProc = createElectronCertificateVerifyProc({
      pinnedCertPem: info.certificatePem,
      pinnedCertSha256: info.pinnedCertSha256,
      serverIdentityPubPem: info.serverIdentityPubPem,
      signedEndpoints: endpoints,
    });
    const attacker = generateSelfSignedEcdsaCert({ sanIpAddresses: ['127.0.0.1'] });
    const verdicts: number[] = [];
    verifyProc({ hostname: '127.0.0.1', certificate: { data: info.certificatePem } }, (v) =>
      verdicts.push(v),
    );
    verifyProc({ hostname: '127.0.0.1', certificate: { data: attacker.tlsCertPem } }, (v) =>
      verdicts.push(v),
    );
    verifyProc(
      { hostname: 'rogue.example.local', certificate: { data: info.certificatePem } },
      (v) => verdicts.push(v),
    );
    expect(verdicts).toEqual([0, -2, -2]);

    // Segundo servidor HTTPS suplantador (MitM) con otro certificado es rechazado criptograficamente
    const mitmServer = https.createServer(
      { key: attacker.tlsKeyPem, cert: attacker.tlsCertPem },
      (_q, r) => {
        r.writeHead(200);
        r.end('{"hijacked":true}');
      },
    );
    rec.mitm = mitmServer;
    await new Promise<void>((res) => mitmServer.listen(0, '127.0.0.1', res));
    const mitmPort = (mitmServer.address() as AddressInfo).port;
    await expect(
      httpsRequestJson(pinnedAgent, `https://127.0.0.1:${mitmPort}`, 'GET', '/api/v1/health'),
    ).rejects.toThrow();
  });

  it('ejecuta emparejamiento 6 digitos de un solo uso, rechaza reuso y bloquea al 3er fallo', async () => {
    const ws = createTempWorkspace('cc-pairing-');
    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data/pairing.sqlite'),
      identityDir: ws.resolvePath('identity'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
    });
    const rec: (typeof handles)[number] = { ws, server, agents: [] };
    handles.push(rec);
    const info = await server.start();
    const agent = createPinnedHttpsAgent({
      pinnedCertPem: info.certificatePem,
      pinnedCertSha256: info.pinnedCertSha256,
      serverIdentityPubPem: info.serverIdentityPubPem,
      allowedHosts: ['127.0.0.1'],
    });
    rec.agents.push(agent);
    const baseUrl = `https://127.0.0.1:${info.port}`;

    const serverDevKeys = generateEd25519Identity();
    const boot = await httpsRequestJson(agent, baseUrl, 'POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Piloto Piura S.A.C.',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: { username: 'jefe_piura', fullName: 'Jefe Estudio', password: 'MasterPass#2026' },
      serverDevice: {
        deviceId: 'srv-main-001',
        deviceName: 'PC Principal',
        publicKeyEd25519: serverDevKeys.serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    const adminToken = (boot.data.session as { token: string }).token;

    // Emitir codigo 1: valido una sola vez
    const c1 = await httpsRequestJson(
      agent,
      baseUrl,
      'POST',
      '/api/v1/pairing/code',
      {},
      adminToken,
    );
    expect(c1.status).toBe(200);
    const code1 = String(c1.data.code);
    expect(code1).toMatch(/^\d{6}$/);

    const clientKeys = generateEd25519Identity();
    const pairBody = {
      pairingCode: code1,
      deviceId: 'laptop-jefe-01',
      deviceName: 'Laptop Jefe',
      nodeRole: 'CLIENT_HYBRID_BOSS',
      publicKeyEd25519: clientKeys.serverIdentityPubBase64,
    };
    const paired = await httpsRequestJson(
      agent,
      baseUrl,
      'POST',
      '/api/v1/pairing/complete',
      pairBody,
    );
    expect(paired.status).toBe(200);
    expect(paired.data.pinnedCertSha256).toBe(info.pinnedCertSha256);

    // Reuso del mismo codigo rechazado
    const reuse = await httpsRequestJson(
      agent,
      baseUrl,
      'POST',
      '/api/v1/pairing/complete',
      pairBody,
    );
    expect(reuse.status).toBe(403);

    // Codigo 2: tras 3 intentos fallidos el codigo queda bloqueado aunque luego se envie el correcto
    const c2 = await httpsRequestJson(
      agent,
      baseUrl,
      'POST',
      '/api/v1/pairing/code',
      {},
      adminToken,
    );
    const realCode2 = String(c2.data.code);
    const wrongCode = realCode2 === '000000' ? '999999' : '000000';
    for (let i = 1; i <= 3; i++) {
      const attempt = await httpsRequestJson(agent, baseUrl, 'POST', '/api/v1/pairing/complete', {
        ...pairBody,
        deviceId: 'attacker-pc-99',
        pairingCode: wrongCode,
      });
      expect(attempt.status).toBe(i === 3 ? 429 : 403);
    }
    const afterLock = await httpsRequestJson(agent, baseUrl, 'POST', '/api/v1/pairing/complete', {
      ...pairBody,
      deviceId: 'laptop-jefe-02',
      pairingCode: realCode2,
    });
    expect([403, 429]).toContain(afterLock.status);
  });
});
