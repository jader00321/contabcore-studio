import https from 'node:https';
import { computeRucCheckDigit, type UserRole } from '@contabcore/shared';
import { io as createSocketClient, type Socket } from 'socket.io-client';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

export interface HierarchyServerFixture {
  ws: TempWorkspaceHandle;
  dbPath: string;
  baseUrl: string;
  server: EmbeddedServerHandle;
  agent: https.Agent;
  sockets: Socket[];
  req: (
    method: string,
    pathname: string,
    body?: unknown,
    token?: string,
  ) => Promise<{ status: number; data: Record<string, unknown> }>;
  tokens: Record<UserRole, string>;
  userIds: Record<UserRole, string>;
  connectAs: (role: UserRole) => Promise<Socket>;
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
        const txt = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode ?? 0, data: txt ? JSON.parse(txt) : {} });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

export function waitSocket<T>(socket: Socket, event: string, timeoutMs = 1500): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

export function makeValidRuc(seed: number): string {
  const prefix = String(2010000000 + seed);
  return `${prefix}${computeRucCheckDigit(prefix)}`;
}

export async function bootHierarchyServer(
  prefix: string,
  nowUtc: Date,
  registry: HierarchyServerFixture[],
): Promise<HierarchyServerFixture> {
  const ws = createTempWorkspace(prefix);
  const dbPath = ws.resolvePath('data/hierarchy.sqlite');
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
  const sockets: Socket[] = [];
  const req = (m: string, p: string, b?: unknown, t = tokens.SUPERADMIN) =>
    apiJson(agent, baseUrl, m, p, b, t);

  const connectAs = (role: UserRole): Promise<Socket> =>
    new Promise((resolve, reject) => {
      const opts = {
        auth: { token: tokens[role] },
        agent: agent as unknown as boolean,
        reconnection: false,
      };
      const sock = createSocketClient(baseUrl, { ...opts, transports: ['websocket', 'polling'] });
      const timer = setTimeout(() => reject(new Error(`Socket timeout for ${role}`)), 3000);
      sock.once('connect', () => {
        clearTimeout(timer);
        sockets.push(sock);
        resolve(sock);
      });
      sock.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

  const fixture: HierarchyServerFixture = {
    ws,
    dbPath,
    baseUrl,
    server,
    agent,
    sockets,
    req,
    tokens,
    userIds,
    connectAs,
  };
  registry.push(fixture);

  const devKeys = generateEd25519Identity();
  const boot = await req('POST', '/api/v1/studio/bootstrap', {
    studioName: 'Estudio Contable Piura Norte S.A.C.',
    studioRuc: '20100070970',
    downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
    admin: {
      username: 'superadmin',
      fullName: 'Jefe Gerente',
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

  const roleSpecs: Array<[string, string, UserRole, boolean, string, string]> = [
    ['op_admin', 'Contador Principal', 'OPERATIONAL_ADMIN', true, 'SUPERVISED', 'FULL_READONLY'],
    ['rem_admin', 'Admin Remoto', 'TRUSTED_REMOTE_ADMIN', true, 'ASSIGNED', 'FULL_READONLY'],
    ['worker_uno', 'Ana Trabajadora', 'ACCOUNTANT_WORKER', false, 'NONE', 'DIRECTORY_ONLY'],
    ['tech_sop', 'Soporte Tecnico', 'TECH_SUPPORT', false, 'NONE', 'DISABLED'],
  ];
  for (const [u, full, r, v, s, o] of roleSpecs) {
    const cr = await req('POST', '/api/v1/users', {
      username: u,
      fullName: full,
      role: r,
      password: 'RolePass#2026!',
      canViewSecretsDirect: v,
      secretScope: s,
      offlineCachePolicy: o,
      portfolioScope: r === 'ACCOUNTANT_WORKER' ? 'ASSIGNED_ONLY' : undefined,
    });
    if (cr.status !== 201) throw new Error(`User ${u} failed: ${cr.status}`);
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

export async function seedHierarchyClientsAndDownloads(f: HierarchyServerFixture) {
  const cA = await f.req('POST', '/api/v1/clients', {
    ruc: makeValidRuc(11),
    razonSocial: 'AGROPIURA EXPORT S.A.C.',
    lifecycleStatus: 'ACTIVO',
    regimen: 'RMT',
    sireAfecto: true,
  });
  const cB = await f.req('POST', '/api/v1/clients', {
    ruc: makeValidRuc(22),
    razonSocial: 'TRANSPORTES GRAU E.I.R.L.',
    lifecycleStatus: 'ACTIVO',
    regimen: 'RG',
  });
  if (cA.status !== 201 || cB.status !== 201) throw new Error('Seed clients failed');
  const idA = String(cA.data.id);
  const idB = String(cB.data.id);
  await f.req('POST', '/api/v1/clients/assign', {
    clientIds: [idA],
    userId: f.userIds.ACCOUNTANT_WORKER,
  });

  const dlA = await f.req(
    'POST',
    '/api/v1/downloads/register',
    {
      clientId: idA,
      portalCode: 'SUNAT_NP_SIRE',
      periodYm: '2026-11',
      fileName: 'Constancia_A.pdf',
      relativePath: '2026/11-Noviembre/Constancia_A.pdf',
      fullPath: 'C:/Estudio/A/Constancia_A.pdf',
      fileSizeBytes: 2048,
      sha256: 'a'.repeat(64),
    },
    f.tokens.ACCOUNTANT_WORKER,
  );
  const dlB = await f.req('POST', '/api/v1/downloads/register', {
    clientId: idB,
    portalCode: 'SUNAT_NP_SIRE',
    periodYm: '2026-11',
    fileName: 'Constancia_B.pdf',
    relativePath: '2026/11-Noviembre/Constancia_B.pdf',
    fullPath: 'C:/Estudio/B/Constancia_B.pdf',
    fileSizeBytes: 1024,
    sha256: 'b'.repeat(64),
  });
  if (dlA.status !== 201 || dlB.status !== 201) throw new Error('Seed downloads failed');
  return { idA, idB, dlAId: String(dlA.data.id), dlBId: String(dlB.data.id) };
}
