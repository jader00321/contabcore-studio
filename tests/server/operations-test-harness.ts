import https from 'node:https';
import { computeRucCheckDigit, type SunatScheduleType, type UserRole } from '@contabcore/shared';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

export interface OperationsServerFixture {
  ws: TempWorkspaceHandle;
  dbPath: string;
  server: EmbeddedServerHandle;
  agent: https.Agent;
  req: (
    method: string,
    pathname: string,
    body?: unknown,
    token?: string,
  ) => Promise<{ status: number; data: Record<string, unknown> }>;
  tokens: Record<UserRole, string>;
  userIds: Record<UserRole, string>;
}

export function apiJson(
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
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode ?? 0, data: text ? JSON.parse(text) : {} });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

export function rucByDigit(target: number, offset = 0): string {
  for (let i = 1, found = 0; i < 1000; i++) {
    const p10 = String(2010000000 + i);
    const dig = computeRucCheckDigit(p10);
    if (dig === target && found++ === offset) return `${p10}${dig}`;
  }
  throw new Error(`No RUC for digit ${target}`);
}

export const mkSched = (rows: Array<[string, SunatScheduleType, number, string]>) => ({
  entries: rows.map(([periodYm, scheduleType, ultimoDigito, dueDate]) => ({
    periodYm,
    scheduleType,
    ultimoDigito,
    dueDate,
  })),
});

export const dlBody = (clientId: string, fileName: string, sha: string) => ({
  clientId,
  portalCode: 'SUNAT_NP_DECLARA_FACIL',
  periodYm: '2026-11',
  fileName,
  relativePath: `2026/11-Noviembre/${fileName}`,
  fullPath: `C:/Est/${clientId}/${fileName}`,
  fileSizeBytes: 1200,
  sha256: sha.repeat(64),
});

export async function bootOperationsServer(
  prefix: string,
  nowUtc: Date,
  registry: OperationsServerFixture[],
): Promise<OperationsServerFixture> {
  const ws = createTempWorkspace(prefix);
  const dbPath = ws.resolvePath('data/operations.sqlite');
  const server = await createEmbeddedServer({
    dbPath,
    identityDir: ws.resolvePath('identity'),
    port: 0,
    host: '127.0.0.1',
    enableMdns: false,
    nowProvider: () => nowUtc,
  });
  const info = await server.start();
  const agent = createPinnedHttpsAgent({
    pinnedCertPem: info.certificatePem,
    pinnedCertSha256: info.pinnedCertSha256,
    serverIdentityPubPem: info.serverIdentityPubPem,
    allowedHosts: ['127.0.0.1'],
  });
  const baseUrl = `https://127.0.0.1:${info.port}`;
  const tokens = {} as Record<UserRole, string>;
  const userIds = {} as Record<UserRole, string>;
  const req = (m: string, p: string, b?: unknown, t = tokens.SUPERADMIN) =>
    apiJson(agent, baseUrl, m, p, b, t);

  const fixture: OperationsServerFixture = { ws, dbPath, server, agent, req, tokens, userIds };
  registry.push(fixture);

  const devKeys = generateEd25519Identity();
  const boot = await req('POST', '/api/v1/studio/bootstrap', {
    studioName: 'Estudio Contable Piura Norte S.A.C.',
    studioRuc: '20100070970',
    downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
    admin: {
      username: 'superadmin',
      fullName: 'Jefe Estudio',
      password: 'SuperPass#2026',
      pin: '246810',
    },
    serverDevice: {
      deviceId: 'server-pc-main',
      deviceName: 'PC Principal',
      publicKeyEd25519: devKeys.serverIdentityPubBase64,
    },
  });
  if (boot.status !== 201) throw new Error(`Bootstrap failed: ${boot.status}`);
  tokens.SUPERADMIN = String((boot.data.session as { token: string }).token);
  userIds.SUPERADMIN = String(boot.data.userId);

  const roleSpecs: Array<[string, UserRole, boolean, string, string]> = [
    ['op_admin', 'OPERATIONAL_ADMIN', true, 'SUPERVISED', 'FULL_READONLY'],
    ['rem_admin', 'TRUSTED_REMOTE_ADMIN', true, 'ASSIGNED', 'FULL_READONLY'],
    ['worker_uno', 'ACCOUNTANT_WORKER', false, 'NONE', 'DIRECTORY_ONLY'],
    ['tech_sop', 'TECH_SUPPORT', false, 'NONE', 'DISABLED'],
  ];
  for (const [u, r, v, s, o] of roleSpecs) {
    const cr = await req('POST', '/api/v1/users', {
      username: u,
      fullName: `U ${u}`,
      role: r,
      password: 'RolePass#2026!',
      canViewSecretsDirect: v,
      secretScope: s,
      offlineCachePolicy: o,
      portfolioScope: r === 'ACCOUNTANT_WORKER' ? 'ASSIGNED_ONLY' : undefined,
    });
    if (cr.status !== 201) throw new Error(`Create user ${u} failed: ${cr.status}`);
    userIds[r] = String(cr.data.id);
    const lg = await req(
      'POST',
      '/api/v1/auth/login',
      { username: u, password: 'RolePass#2026!', deviceId: 'server-pc-main' },
      undefined,
    );
    if (lg.status !== 200) throw new Error(`Login ${u} failed: ${lg.status}`);
    tokens[r] = String(lg.data.token);
  }
  return fixture;
}
