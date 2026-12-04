import https from 'node:https';
import { performance } from 'node:perf_hooks';
import { computeRucCheckDigit, type UserRole } from '@contabcore/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import {
  closeDatabaseCleanly,
  openReadOnlyConnection,
  runImmediateTransaction,
} from '../../apps/desktop/src/server/db/connection';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

async function apiJson(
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

const makeValidRuc = (seed: number): string => {
  const prefix = String(2010000000 + seed);
  return `${prefix}${computeRucCheckDigit(prefix)}`;
};

describe('F1-S3 API REST RBAC Zero-Trust, ciclo de vida RUC y benchmark 2,000 empresas', () => {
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

  async function bootServerAndAllRoles(prefix: string) {
    const ws = createTempWorkspace(prefix);
    const dbPath = ws.resolvePath('data/contabcore.sqlite');
    const server = await createEmbeddedServer({
      dbPath,
      identityDir: ws.resolvePath('identity'),
      port: 0,
      host: '127.0.0.1',
      enableMdns: false,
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
    const tokens: Record<string, string> = {};
    const userIds: Record<string, string> = {};
    const req = (m: string, p: string, b?: unknown, t = tokens.SUPERADMIN) =>
      apiJson(agent, baseUrl, m, p, b, t);

    const devKeys = generateEd25519Identity();
    const boot = await apiJson(agent, baseUrl, 'POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Contable Piura Real S.A.C.',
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
        deviceName: 'PC Principal Piura',
        publicKeyEd25519: devKeys.serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    tokens.SUPERADMIN = (boot.data.session as { token: string }).token;
    userIds.SUPERADMIN = String(boot.data.userId);

    const specs: Array<{
      u: string;
      r: UserRole;
      v: boolean;
      s: 'NONE' | 'ASSIGNED' | 'SUPERVISED' | 'GLOBAL';
      o: 'FULL_READONLY' | 'DIRECTORY_ONLY' | 'DISABLED';
    }> = [
      { u: 'op_admin', r: 'OPERATIONAL_ADMIN', v: true, s: 'SUPERVISED', o: 'FULL_READONLY' },
      { u: 'remote_admin', r: 'TRUSTED_REMOTE_ADMIN', v: true, s: 'ASSIGNED', o: 'FULL_READONLY' },
      { u: 'worker_uno', r: 'ACCOUNTANT_WORKER', v: false, s: 'NONE', o: 'DIRECTORY_ONLY' },
      { u: 'tech_soporte', r: 'TECH_SUPPORT', v: false, s: 'NONE', o: 'DISABLED' },
    ];
    for (const sp of specs) {
      const res = await req('POST', '/api/v1/users', {
        username: sp.u,
        fullName: `Nombre ${sp.u}`,
        role: sp.r,
        password: 'RolePass#2026!',
        canViewSecretsDirect: sp.v,
        secretScope: sp.s,
        offlineCachePolicy: sp.o,
        portfolioScope: sp.r === 'ACCOUNTANT_WORKER' ? 'ASSIGNED_ONLY' : undefined,
      });
      expect(res.status).toBe(201);
      userIds[sp.r] = String(res.data.id);
      const lg = await apiJson(agent, baseUrl, 'POST', '/api/v1/auth/login', {
        username: sp.u,
        password: 'RolePass#2026!',
        deviceId: 'server-pc-main',
      });
      expect(lg.status).toBe(200);
      tokens[sp.r] = String(lg.data.token);
    }
    return { dbPath, server, agent, req, tokens, userIds };
  }

  it('valida Modulo 11, EN_TRAMITE sin RUC, posible_retorno, notas/tags/campos dinamicos y RBAC estricto', async () => {
    const { req, tokens, userIds } = await bootServerAndAllRoles('cc-rbac-api-');

    const settings = await req('GET', '/api/v1/studio/settings');
    expect(settings.status).toBe(200);
    expect(settings.data.studioRuc).toBe('20100070970');
    const lic = await req('GET', '/api/v1/license/status');
    expect(lic.status).toBe(200);
    expect(lic.data.mode).toBe('PILOT_OPEN');

    const pinLogin = await req(
      'POST',
      '/api/v1/auth/login',
      {
        username: 'superadmin',
        pin: '246810',
        deviceId: 'server-pc-main',
      },
      undefined,
    );
    expect(pinLogin.status).toBe(200);

    const badRole = await req('POST', '/api/v1/users', {
      username: 'worker_bad',
      fullName: 'Mal Config',
      role: 'ACCOUNTANT_WORKER',
      password: 'BadRolePass#2026',
      canViewSecretsDirect: true,
      secretScope: 'NONE',
      offlineCachePolicy: 'DIRECTORY_ONLY',
    });
    expect(badRole.status).toBe(400);

    const badRuc = await req('POST', '/api/v1/clients', {
      ruc: '20100070971',
      razonSocial: 'RUC MALO',
      lifecycleStatus: 'ACTIVO',
      regimen: 'RMT',
    });
    expect(badRuc.status).toBe(400);

    const alfa = await req(
      'POST',
      '/api/v1/clients',
      {
        ruc: ' 20100070970 ',
        razonSocial: 'ALFA COMERCIAL S.A.C.',
        lifecycleStatus: 'ACTIVO',
        regimen: 'RMT',
      },
      tokens.OPERATIONAL_ADMIN,
    );
    expect(alfa.status).toBe(201);
    expect(alfa.data.ultimo_digito).toBe(0);
    const alfaId = String(alfa.data.id);

    const dup = await req('POST', '/api/v1/clients', {
      ruc: '20100070970',
      razonSocial: 'DUPLICADO',
      lifecycleStatus: 'ACTIVO',
      regimen: 'RMT',
    });
    expect(dup.status).toBe(409);

    const t1 = await req(
      'POST',
      '/api/v1/clients',
      {
        ruc: null,
        razonSocial: 'TRAMITE 1',
        lifecycleStatus: 'EN_TRAMITE',
        regimen: 'SIN_REGIMEN',
      },
      tokens.OPERATIONAL_ADMIN,
    );
    const t2 = await req(
      'POST',
      '/api/v1/clients',
      {
        ruc: null,
        razonSocial: 'TRAMITE 2',
        lifecycleStatus: 'EN_TRAMITE',
        regimen: 'SIN_REGIMEN',
      },
      tokens.OPERATIONAL_ADMIN,
    );
    expect([t1.status, t2.status]).toEqual([201, 201]);

    const beta = await req('POST', '/api/v1/clients', {
      ruc: '20131312955',
      razonSocial: 'BETA INDUSTRIAL S.A.',
      lifecycleStatus: 'ACTIVO',
      regimen: 'RG',
    });
    expect(beta.status).toBe(201);
    const betaId = String(beta.data.id);

    const susp = await req('PATCH', `/api/v1/clients/${betaId}/lifecycle`, {
      newStatus: 'SUSPENDIDO_TEMPORAL',
      posibleRetorno: true,
      reason: 'Suspension temporal por viaje',
    });
    expect(susp.status).toBe(200);
    expect(susp.data.posible_retorno).toBe(1);
    expect((await req('GET', '/api/v1/clients?posibleRetorno=1')).data.total).toBe(1);

    // Notas, etiquetas y campos dinamicos en Ficha 360
    expect(
      (
        await req('POST', `/api/v1/clients/${betaId}/notes`, {
          noteType: 'LIFECYCLE',
          content: 'Seguimiento Q4',
        })
      ).status,
    ).toBe(201);
    const tag = await req('POST', '/api/v1/tags', { name: 'PRIORIDAD_ALTA' });
    expect(
      (await req('PUT', `/api/v1/clients/${betaId}/tags`, { tagIds: [tag.data.id] })).status,
    ).toBe(200);
    const cf = await req('POST', '/api/v1/custom-fields', {
      fieldKey: 'sector_economico',
      label: 'Sector',
      fieldType: 'TEXT',
    });
    expect(
      (
        await req('PUT', `/api/v1/clients/${betaId}/custom-values`, {
          fieldDefId: cf.data.id,
          valueText: 'Construccion',
        })
      ).status,
    ).toBe(200);
    const detail = await req('GET', `/api/v1/clients/${betaId}`);
    expect((detail.data.lifecycleHistory as unknown[]).length).toBeGreaterThanOrEqual(2);
    expect(detail.data.tags as unknown[]).toHaveLength(1);
    expect(detail.data.customValues as unknown[]).toHaveLength(1);

    // Credenciales cifradas y asignacion exclusiva de Alfa al trabajador/remoto
    const vAlfa = await req(
      'POST',
      `/api/v1/vault/client/${alfaId}/entries`,
      {
        portalCode: 'SUNAT_SOL',
        label: 'SOL Alfa',
        usernamePlain: 'MODDATOS',
        plaintextSecret: 'SolAlfa#Secret2026',
      },
      tokens.OPERATIONAL_ADMIN,
    );
    const vBeta = await req('POST', `/api/v1/vault/client/${betaId}/entries`, {
      portalCode: 'SUNAT_SOL',
      label: 'SOL Beta',
      usernamePlain: 'BETASOL',
      plaintextSecret: 'SolBeta#Secret2026',
    });
    const vAlfaId = String(vAlfa.data.id);
    const vBetaId = String(vBeta.data.id);

    await req('POST', '/api/v1/clients/assign', {
      clientIds: [alfaId],
      userId: userIds.ACCOUNTANT_WORKER,
    });
    await req('POST', '/api/v1/clients/assign', {
      clientIds: [alfaId],
      userId: userIds.TRUSTED_REMOTE_ADMIN,
      assignmentRole: 'TRUSTED_ADMIN_SCOPE',
    });

    const wList = await req('GET', '/api/v1/clients', undefined, tokens.ACCOUNTANT_WORKER);
    expect(wList.data.total).toBe(1);
    expect(
      (await req('GET', `/api/v1/clients/${betaId}`, undefined, tokens.ACCOUNTANT_WORKER)).status,
    ).toBe(403);

    const wVault = await req(
      'GET',
      `/api/v1/vault/client/${alfaId}/entries`,
      undefined,
      tokens.ACCOUNTANT_WORKER,
    );
    expect(wVault.status).toBe(200);
    expect(JSON.stringify(wVault.data)).not.toContain('SolAlfa#Secret2026');
    expect(JSON.stringify(wVault.data)).not.toContain('secret_ciphertext');
    expect(
      (
        await req(
          'POST',
          `/api/v1/vault/client/${alfaId}/reveal`,
          { vaultEntryId: vAlfaId },
          tokens.ACCOUNTANT_WORKER,
        )
      ).status,
    ).toBe(403);

    expect((await req('GET', '/api/v1/clients', undefined, tokens.TECH_SUPPORT)).status).toBe(403);
    expect(
      (await req('GET', `/api/v1/vault/client/${alfaId}/entries`, undefined, tokens.TECH_SUPPORT))
        .status,
    ).toBe(403);
    expect(
      (
        await req(
          'POST',
          `/api/v1/vault/client/${alfaId}/reveal`,
          { vaultEntryId: vAlfaId },
          tokens.TECH_SUPPORT,
        )
      ).status,
    ).toBe(403);

    const remOk = await req(
      'POST',
      `/api/v1/vault/client/${alfaId}/reveal`,
      { vaultEntryId: vAlfaId },
      tokens.TRUSTED_REMOTE_ADMIN,
    );
    expect(remOk.status).toBe(200);
    expect(remOk.data.secretPlain).toBe('SolAlfa#Secret2026');
    expect(
      (
        await req(
          'POST',
          `/api/v1/vault/client/${betaId}/reveal`,
          { vaultEntryId: vBetaId },
          tokens.TRUSTED_REMOTE_ADMIN,
        )
      ).status,
    ).toBe(403);

    const supOk = await req('POST', `/api/v1/vault/client/${betaId}/reveal`, {
      vaultEntryId: vBetaId,
    });
    expect(supOk.status).toBe(200);
    expect(supOk.data.secretPlain).toBe('SolBeta#Secret2026');
  });

  it('responde consulta multicriterio en < 50 ms sobre 2,000 empresas y verifica cadena de auditoria tras shutdown', async () => {
    const { dbPath, server, agent, req } = await bootServerAndAllRoles('cc-bench-2k-');

    const nowIso = new Date().toISOString();
    runImmediateTransaction(server.db, () => {
      const stmt = server.db.prepare(
        "INSERT INTO clients (id, ruc, razon_social, lifecycle_status, posible_retorno, regimen, source_sheet, is_deleted, created_at, updated_at, sync_seq) VALUES (?, ?, ?, 'ACTIVO', 0, 'RMT', 'MANUAL', 0, ?, ?, 0)",
      );
      for (let i = 1; i <= 2000; i++) {
        stmt.run(`cli-${i}`, makeValidRuc(i), `CONSTRUCTORA BENCHMARK ${i} S.A.C.`, nowIso, nowIso);
      }
    });

    await req('GET', '/api/v1/clients?search=BENCHMARK%2010&lifecycleStatus=ACTIVO');
    const t0 = performance.now();
    const res = await req(
      'GET',
      '/api/v1/clients?search=BENCHMARK%201995&lifecycleStatus=ACTIVO&regimen=RMT',
    );
    const elapsedMs = performance.now() - t0;

    expect(res.status).toBe(200);
    expect(
      (res.data.items as Array<{ razon_social: string }>).some(
        (c) => c.razon_social === 'CONSTRUCTORA BENCHMARK 1995 S.A.C.',
      ),
    ).toBe(true);
    expect(elapsedMs).toBeLessThan(50);

    agent.destroy();
    await server.stop();
    const ro = openReadOnlyConnection(dbPath);
    try {
      const auditCheck = verifyAuditChain(ro);
      expect(auditCheck.valid).toBe(true);
      expect(auditCheck.totalEntries).toBeGreaterThanOrEqual(6);
    } finally {
      closeDatabaseCleanly(ro);
    }
  });

  it('protege portal_code/client_id en PUT Boveda, exige Admin al rehabilitar RECHAZADA y bloquea DELETE 409 con pases o audita 200 (UAT-06B)', async () => {
    const { server, req, tokens, userIds } = await bootServerAndAllRoles('cc-uat06b-vault-');

    const alfa = await req(
      'POST',
      '/api/v1/clients',
      {
        ruc: '20100070970',
        razonSocial: 'ALFA BOVEDA SAC',
        lifecycleStatus: 'ACTIVO',
        regimen: 'RMT',
      },
      tokens.OPERATIONAL_ADMIN,
    );
    const beta = await req('POST', '/api/v1/clients', {
      ruc: '20131312955',
      razonSocial: 'BETA BOVEDA SAC',
      lifecycleStatus: 'ACTIVO',
      regimen: 'RG',
    });
    const alfaId = String(alfa.data.id);
    const betaId = String(beta.data.id);

    await req('POST', '/api/v1/clients/assign', {
      clientIds: [alfaId],
      userId: userIds.ACCOUNTANT_WORKER,
    });
    await req('POST', '/api/v1/clients/assign', {
      clientIds: [alfaId],
      userId: userIds.TRUSTED_REMOTE_ADMIN,
      assignmentRole: 'TRUSTED_ADMIN_SCOPE',
    });

    const e1 = await req(
      'POST',
      `/api/v1/vault/client/${alfaId}/entries`,
      {
        portalCode: 'SUNAT_SOL',
        label: 'SOL Principal',
        usernamePlain: 'MODSOL1',
        plaintextSecret: 'InitSol#1',
      },
      tokens.OPERATIONAL_ADMIN,
    );
    expect(e1.status).toBe(201);
    const e1Id = String(e1.data.id);

    const e2 = await req(
      'POST',
      `/api/v1/vault/client/${alfaId}/entries`,
      {
        portalCode: 'ONP',
        label: 'ONP Demo',
        usernamePlain: 'ONPUSER',
        plaintextSecret: 'OnpKey#1',
      },
      tokens.OPERATIONAL_ADMIN,
    );
    expect(e2.status).toBe(201);
    const e2Id = String(e2.data.id);

    expect(
      (
        await req(
          'PATCH',
          `/api/v1/vault/entries/${e1Id}/health`,
          { healthStatus: 'RECHAZADA', reason: 'Clave expirada' },
          tokens.OPERATIONAL_ADMIN,
        )
      ).status,
    ).toBe(200);

    for (const roleToken of [tokens.ACCOUNTANT_WORKER, tokens.TRUSTED_REMOTE_ADMIN]) {
      const denied = await req(
        'PATCH',
        `/api/v1/vault/entries/${e1Id}/health`,
        { healthStatus: 'SIN_VERIFICAR' },
        roleToken,
      );
      expect([denied.status, denied.data.error]).toEqual([403, 'FORBIDDEN_ROLE']);
    }

    const crossClient = await req(
      'PUT',
      `/api/v1/vault/client/${betaId}/entries/${e1Id}`,
      { portalCode: 'SUNAT_SOL', label: 'Hack', plaintextSecret: 'Evil#99' },
      tokens.SUPERADMIN,
    );
    expect([crossClient.status, crossClient.data.error]).toEqual([404, 'VAULT_ENTRY_NOT_FOUND']);

    const putOk = await req(
      'PUT',
      `/api/v1/vault/client/${alfaId}/entries/${e1Id}`,
      {
        portalCode: 'AFPNET',
        label: 'SOL Renovada',
        usernamePlain: 'MODSOL2',
        plaintextSecret: 'UpdatedSol#2',
      },
      tokens.OPERATIONAL_ADMIN,
    );
    expect(putOk.status).toBe(200);
    expect(putOk.data.portalCode).toBe('SUNAT_SOL');
    expect(putOk.data.healthStatus).toBe('SIN_VERIFICAR');

    const revealed = await req('POST', `/api/v1/vault/client/${alfaId}/reveal`, {
      vaultEntryId: e1Id,
    });
    expect([revealed.status, revealed.data.secretPlain]).toEqual([200, 'UpdatedSol#2']);

    const passReq = await req(
      'POST',
      '/api/v1/passes/request',
      { clientId: alfaId, vaultEntryId: e1Id, durationPreset: '15_MIN', reason: 'Revisar PDT 621' },
      tokens.ACCOUNTANT_WORKER,
    );
    expect(passReq.status).toBe(201);

    const delBlocked = await req(
      'DELETE',
      `/api/v1/vault/client/${alfaId}/entries/${e1Id}`,
      undefined,
      tokens.SUPERADMIN,
    );
    expect([delBlocked.status, delBlocked.data.error]).toEqual([
      409,
      'VAULT_ENTRY_IN_USE_BY_PASSES',
    ]);

    expect(
      (
        await req(
          'DELETE',
          `/api/v1/vault/client/${alfaId}/entries/${e2Id}`,
          undefined,
          tokens.ACCOUNTANT_WORKER,
        )
      ).status,
    ).toBe(403);

    const delOk = await req(
      'DELETE',
      `/api/v1/vault/client/${alfaId}/entries/${e2Id}`,
      undefined,
      tokens.OPERATIONAL_ADMIN,
    );
    expect([delOk.status, delOk.data.ok]).toEqual([200, true]);
    const deletedEvt = server.db
      .prepare(
        "SELECT COUNT(*) AS total FROM audit_logs WHERE event_type = 'VAULT_ENTRY_DELETED' AND entity_id = ?",
      )
      .get(e2Id) as { total: number };
    expect(deletedEvt.total).toBe(1);
  });
});
