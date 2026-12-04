import type https from 'node:https';
import { computeRucCheckDigit } from '@contabcore/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';
import { apiJson } from './operations-test-harness';

const mkRuc = (p10: string) => `${p10}${computeRucCheckDigit(p10)}`;

describe('UAT-10B Worker Portfolio Scope RBAC (ALL_CLIENTS default vs ASSIGNED_ONLY + Zero-Trust)', () => {
  const handles: Array<{
    ws: TempWorkspaceHandle;
    server: EmbeddedServerHandle;
    agent: https.Agent;
  }> = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop()!;
      h.agent.destroy();
      await h.server.stop();
      h.ws.cleanup();
    }
  });

  async function bootFixture(prefix: string) {
    const ws = createTempWorkspace(prefix);
    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data/contabcore.sqlite'),
      identityDir: ws.resolvePath('identity'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
      nowProvider: () => new Date('2026-11-10T15:00:00.000Z'),
    });
    const info = await server.start();
    const agent = createPinnedHttpsAgent({
      pinnedCertPem: info.certificatePem,
      pinnedCertSha256: info.pinnedCertSha256,
      serverIdentityPubPem: info.serverIdentityPubPem,
      allowedHosts: ['127.0.0.1'],
    });
    const baseUrl = `https://127.0.0.1:${info.port}`;
    handles.push({ ws, server, agent });

    const req = (m: string, p: string, b?: unknown, t?: string) =>
      apiJson(agent, baseUrl, m, p, b, t);
    const boot = await req('POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Alcance Cartera S.A.C.',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('Descargas'),
      admin: { username: 'jefe', fullName: 'Jefe Estudio', password: 'MasterPass#2026' },
      serverDevice: {
        deviceId: 'srv-main',
        deviceName: 'PC Principal',
        publicKeyEd25519: generateEd25519Identity().serverIdentityPubBase64,
      },
    });
    const bossToken = String((boot.data.session as { token: string }).token);
    const rBoss = (m: string, p: string, b?: unknown) => req(m, p, b, bossToken);

    const schedRows = Array.from({ length: 10 }, (_, d) => ({
      periodYm: '2026-11',
      scheduleType: 'GENERAL',
      ultimoDigito: d,
      dueDate: `2026-11-${String(14 + d).padStart(2, '0')}`,
    }));
    await rBoss('PUT', '/api/v1/schedules/2026', { entries: schedRows });

    const mkCli = async (p10: string, razonSocial: string, regimen: 'RMT' | 'RG') =>
      String(
        (
          await rBoss('POST', '/api/v1/clients', {
            ruc: mkRuc(p10),
            razonSocial,
            lifecycleStatus: 'ACTIVO',
            regimen,
            sireAfecto: true,
          })
        ).data.id,
      );
    const empA = await mkCli('2010000011', 'COMERCIAL ALFA S.A.C.', 'RMT');
    const empB = await mkCli('2010000012', 'SERVICIOS BETA S.A.C.', 'RG');

    const vaultB = String(
      (
        await rBoss('POST', `/api/v1/vault/client/${empB}/entries`, {
          portalCode: 'SUNAT_SOL',
          label: 'SOL Beta',
          usernamePlain: 'USERB',
          plaintextSecret: 'ClaveSolBeta#2026',
        })
      ).data.id,
    );
    await rBoss('POST', `/api/v1/clients/${empB}/notes`, {
      noteType: 'OPERATIONAL',
      content: 'Nota operativa reservada Beta',
    });
    const campRes = await rBoss('POST', '/api/v1/campaigns', {
      name: 'PDT 621 Noviembre',
      campaignType: 'PDT_621_SIRE',
      periodYm: '2026-11',
    });
    const campaignId = String((campRes.data.campaign as { id: string }).id);

    const opRes = await rBoss('POST', '/api/v1/users', {
      username: 'cpa_admin',
      fullName: 'Contador Principal',
      role: 'OPERATIONAL_ADMIN',
      password: 'RolePass#2026',
      canViewSecretsDirect: true,
      secretScope: 'SUPERVISED',
      offlineCachePolicy: 'FULL_READONLY',
      portfolioScope: 'ASSIGNED_ONLY',
    });
    expect(opRes.status).toBe(201);
    expect(opRes.data.portfolioScope).toBe('ALL_CLIENTS');

    const wRes = await rBoss('POST', '/api/v1/users', {
      username: 'worker_default',
      fullName: 'Trabajador Default',
      role: 'ACCOUNTANT_WORKER',
      password: 'WorkerPass#2026',
      canViewSecretsDirect: false,
      secretScope: 'NONE',
      offlineCachePolicy: 'DIRECTORY_ONLY',
    });
    expect(wRes.status).toBe(201);
    expect(wRes.data.portfolioScope).toBe('ALL_CLIENTS');
    const workerId = String(wRes.data.id);

    const loginRes = await req('POST', '/api/v1/auth/login', {
      username: 'worker_default',
      password: 'WorkerPass#2026',
      deviceId: 'srv-main',
    });
    expect(loginRes.status).toBe(200);
    expect((loginRes.data.user as { portfolioScope: string }).portfolioScope).toBe('ALL_CLIENTS');
    const workerToken = String(loginRes.data.token);
    const rWorker = (m: string, p: string, b?: unknown) => req(m, p, b, workerToken);
    const boardCount = async () => {
      const b = await rWorker('GET', '/api/v1/operations/board-0-9?periodYm=2026-11');
      expect(b.status).toBe(200);
      return (b.data.groups as Array<{ clients: unknown[] }>).reduce(
        (n, g) => n + g.clients.length,
        0,
      );
    };
    return { server, workerId, empA, empB, vaultB, campaignId, rBoss, rWorker, boardCount };
  }

  it('da acceso operativo completo por defecto ALL_CLIENTS manteniendo RN-03 y RN-13 intactos', async () => {
    const { empB, vaultB, campaignId, rBoss, rWorker, boardCount } =
      await bootFixture('cc-uat10b-all-');

    expect((await rWorker('GET', '/api/v1/clients')).data.total).toBe(2);
    expect(await boardCount()).toBe(2);
    expect((await rWorker('GET', `/api/v1/campaigns/${campaignId}/items`)).data.items).toHaveLength(
      2,
    );

    const finding = await rWorker('POST', '/api/v1/findings', {
      clientId: empB,
      category: 'MULTA_TRIBUTARIA',
      severity: 'ALTA',
      title: 'Hallazgo sin asignacion previa',
      description: 'Detectado revisando buzon general del estudio.',
    });
    expect(finding.status).toBe(201);
    expect(((await rWorker('GET', '/api/v1/findings')).data.items as unknown[]).length).toBe(1);

    // Zero-Trust RN-13: solo directorio basico offline sin notas ni secretos
    const syncSnap = await rWorker('GET', '/api/v1/sync/snapshot');
    expect(syncSnap.status).toBe(200);
    expect(syncSnap.data.clients as unknown[]).toHaveLength(2);
    expect(syncSnap.data.notes as unknown[]).toHaveLength(0);
    expect(syncSnap.data.vaultEntries as unknown[]).toHaveLength(0);

    // Zero-Trust RN-03: revelacion directa bloqueada (403); Pase Temporal obligatorio
    expect(
      (await rWorker('POST', `/api/v1/vault/client/${empB}/reveal`, { vaultEntryId: vaultB }))
        .status,
    ).toBe(403);

    const passReq = await rWorker('POST', '/api/v1/passes/request', {
      clientId: empB,
      vaultEntryId: vaultB,
      durationPreset: '15_MIN',
      reason: 'Revision de clave tras pase en cartera general',
    });
    expect(passReq.status).toBe(201);
    const approve = await rBoss('PATCH', `/api/v1/passes/${String(passReq.data.id)}/resolve`, {
      decision: 'APROBADO',
      durationPreset: '15_MIN',
    });
    expect(approve.status).toBe(200);

    const revealApproved = await rWorker('POST', `/api/v1/vault/client/${empB}/reveal`, {
      vaultEntryId: vaultB,
    });
    expect(revealApproved.status).toBe(200);
    expect(revealApproved.data.secretPlain).toBe('ClaveSolBeta#2026');
  });

  it('permite restringir a ASSIGNED_ONLY (0 y N asignadas), audita el cambio y reabre ALL_CLIENTS', async () => {
    const { server, workerId, empA, empB, vaultB, campaignId, rBoss, rWorker, boardCount } =
      await bootFixture('cc-uat10b-assigned-');

    const toRestricted = await rBoss('PATCH', `/api/v1/users/${workerId}`, {
      portfolioScope: 'ASSIGNED_ONLY',
    });
    expect(toRestricted.status).toBe(200);
    expect(toRestricted.data.portfolioScope).toBe('ASSIGNED_ONLY');

    const audit = server.db
      .prepare(
        "SELECT metadata_json FROM audit_logs WHERE event_type='USER_UPDATED' AND entity_id=?",
      )
      .get(workerId) as { metadata_json: string };
    expect(JSON.parse(audit.metadata_json)).toMatchObject({
      previousPortfolioScope: 'ALL_CLIENTS',
      newPortfolioScope: 'ASSIGNED_ONLY',
    });

    // ASSIGNED_ONLY con 0 asignaciones: 0 visibles y bloqueos 403 en detalle/hallazgos/pase
    expect((await rWorker('GET', '/api/v1/clients')).data.total).toBe(0);
    expect(await boardCount()).toBe(0);
    expect((await rWorker('GET', `/api/v1/campaigns/${campaignId}/items`)).data.items).toHaveLength(
      0,
    );
    expect((await rWorker('GET', `/api/v1/clients/${empB}`)).status).toBe(403);
    expect(
      (
        await rWorker('POST', '/api/v1/passes/request', {
          clientId: empB,
          vaultEntryId: vaultB,
          durationPreset: '15_MIN',
          reason: 'Intento sin cartera asignada',
        })
      ).status,
    ).toBe(403);

    // Asignar unicamente Emp A
    await rBoss('POST', '/api/v1/clients/assign', { clientIds: [empA], userId: workerId });
    expect((await rWorker('GET', '/api/v1/clients')).data.total).toBe(1);
    expect((await rWorker('GET', `/api/v1/clients/${empA}`)).status).toBe(200);
    expect((await rWorker('GET', `/api/v1/clients/${empB}`)).status).toBe(403);
    expect((await rWorker('GET', `/api/v1/campaigns/${campaignId}/items`)).data.items).toHaveLength(
      1,
    );
    expect((await rWorker('GET', '/api/v1/sync/snapshot')).data.clients as unknown[]).toHaveLength(
      1,
    );

    // Reabrir a ALL_CLIENTS sin perder Zero-Trust
    const reopen = await rBoss('PATCH', `/api/v1/users/${workerId}`, {
      portfolioScope: 'ALL_CLIENTS',
    });
    expect(reopen.status).toBe(200);
    expect((await rWorker('GET', '/api/v1/clients')).data.total).toBe(2);
    expect(
      (await rWorker('POST', `/api/v1/vault/client/${empB}/reveal`, { vaultEntryId: vaultB }))
        .status,
    ).toBe(403);
  });
});
