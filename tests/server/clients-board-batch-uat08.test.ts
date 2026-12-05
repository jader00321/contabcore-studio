import https from 'node:https';
import { performance } from 'node:perf_hooks';
import {
  computeRucCheckDigit,
  formatAuditEventLabel,
  getEventTypesForAuditCategory,
  type UserRole,
} from '@contabcore/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { runImmediateTransaction } from '../../apps/desktop/src/server/db/connection';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const mkRuc = (seed: number) =>
  `${2010000000 + seed}${computeRucCheckDigit(String(2010000000 + seed))}`;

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

describe('UAT-08A API Cartera Enriquecida, Asignar RUC, Batch Acciones y RBAC', () => {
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

  async function bootStudio(prefix: string) {
    const ws = createTempWorkspace(prefix);
    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data/contabcore.sqlite'),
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
    const devKeys = generateEd25519Identity();
    const boot = await apiJson(agent, baseUrl, 'POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio UAT08 S.A.C.',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: {
        username: 'boss',
        fullName: 'Jefe Estudio',
        password: 'BossPass#2026',
        pin: '246810',
      },
      serverDevice: {
        deviceId: 'srv-uat08',
        deviceName: 'PC Principal',
        publicKeyEd25519: devKeys.serverIdentityPubBase64,
      },
    });
    const tokens: Record<string, string> = {
      SUPERADMIN: (boot.data.session as { token: string }).token,
    };
    const userIds: Record<string, string> = { SUPERADMIN: String(boot.data.userId) };
    const req = (m: string, p: string, b?: unknown, t = tokens.SUPERADMIN) =>
      apiJson(agent, baseUrl, m, p, b, t);

    for (const [u, r, s, o] of [
      ['op_admin', 'OPERATIONAL_ADMIN', 'SUPERVISED', 'FULL_READONLY'],
      ['worker_a', 'ACCOUNTANT_WORKER', 'NONE', 'DIRECTORY_ONLY'],
    ] as Array<[string, UserRole, 'SUPERVISED' | 'NONE', 'FULL_READONLY' | 'DIRECTORY_ONLY']>) {
      const cr = await req('POST', '/api/v1/users', {
        username: u,
        fullName: `Nombre ${u}`,
        role: r,
        password: 'RolePass#2026!',
        canViewSecretsDirect: r === 'OPERATIONAL_ADMIN',
        secretScope: s,
        offlineCachePolicy: o,
      });
      userIds[r] = String(cr.data.id);
      const lg = await req('POST', '/api/v1/auth/login', {
        username: u,
        password: 'RolePass#2026!',
        deviceId: 'srv-uat08',
      });
      tokens[r] = String(lg.data.token);
    }
    return { server, req, tokens, userIds };
  }

  it('enriquece GET /clients con salud SOL (4TA+SUNAT_DNI), etiquetas, responsable y ejecuta batch + Asignar RUC', async () => {
    const { server, req, tokens, userIds } = await bootStudio('cc-uat08a-api-');

    // Permiso GET /api/v1/users para OPERATIONAL_ADMIN y bloqueo para worker
    expect((await req('GET', '/api/v1/users', undefined, tokens.OPERATIONAL_ADMIN)).status).toBe(
      200,
    );
    expect((await req('GET', '/api/v1/users', undefined, tokens.ACCOUNTANT_WORKER)).status).toBe(
      403,
    );

    const cSol = await req('POST', '/api/v1/clients', {
      ruc: mkRuc(11),
      razonSocial: 'SOL ACTIVO SAC',
      lifecycleStatus: 'ACTIVO',
      regimen: 'RMT',
    });
    const c4ta = await req('POST', '/api/v1/clients', {
      ruc: mkRuc(12),
      razonSocial: 'PEREZ JUAN 4TA',
      lifecycleStatus: 'ACTIVO',
      regimen: '4TA',
    });
    const cTram = await req('POST', '/api/v1/clients', {
      ruc: null,
      razonSocial: 'NUEVA EN TRAMITE EIRL',
      lifecycleStatus: 'EN_TRAMITE',
      regimen: 'RG',
    });
    const cSolId = String(cSol.data.id);
    const c4taId = String(c4ta.data.id);
    const cTramId = String(cTram.data.id);

    const vSol = await req('POST', `/api/v1/vault/client/${cSolId}/entries`, {
      portalCode: 'SUNAT_SOL',
      label: 'SOL',
      usernamePlain: 'USER1',
      plaintextSecret: 'Sec#1',
    });
    await req('PATCH', `/api/v1/vault/entries/${String(vSol.data.id)}/health`, {
      healthStatus: 'RECHAZADA',
      reason: 'Clave vencida',
    });
    await req('POST', `/api/v1/vault/client/${c4taId}/entries`, {
      portalCode: 'SUNAT_DNI',
      label: 'Clave DNI',
      usernamePlain: '40123456',
      plaintextSecret: 'Sec4ta#1',
    });

    // Asignacion masiva con replacePrimary
    const a1 = await req('POST', '/api/v1/clients/assign', {
      clientIds: [cSolId, c4taId],
      userId: userIds.ACCOUNTANT_WORKER,
    });
    expect(a1.status).toBe(200);
    const a2 = await req('POST', '/api/v1/clients/assign', {
      clientIds: [cSolId],
      userId: userIds.OPERATIONAL_ADMIN,
      replacePrimary: true,
    });
    expect(a2.status).toBe(200);

    // Batch tags + GET /api/v1/tags
    const bt = await req(
      'POST',
      '/api/v1/clients/batch-tags',
      { clientIds: [cSolId, c4taId], tagName: 'OMNILIFE' },
      tokens.OPERATIONAL_ADMIN,
    );
    expect(bt.status).toBe(200);
    const tagsRes = await req('GET', '/api/v1/tags', undefined, tokens.ACCOUNTANT_WORKER);
    expect(tagsRes.status).toBe(200);
    expect((tagsRes.data.items as Array<{ name: string }>).map((t) => t.name)).toContain(
      'OMNILIFE',
    );

    const list = await req('GET', '/api/v1/clients?limit=50');
    const items = list.data.items as Array<Record<string, unknown>>;
    const rSol = items.find((i) => i.id === cSolId)!;
    const r4ta = items.find((i) => i.id === c4taId)!;
    const rTram = items.find((i) => i.id === cTramId)!;
    expect(rSol.tags).toEqual(['OMNILIFE']);
    expect(rSol.assigned_user_id).toBe(userIds.OPERATIONAL_ADMIN);
    expect(rSol.has_sunat_sol).toBe(true);
    expect(rSol.sunat_sol_health).toBe('RECHAZADA');
    expect(r4ta.has_sunat_sol).toBe(true);
    expect(r4ta.sunat_sol_health).toBe('SIN_VERIFICAR');
    expect(rTram.has_sunat_sol).toBe(false);
    expect(rTram.days_in_tramite).toBe(0);

    // Batch lifecycle: bloquea ACTIVO si alguno no tiene RUC
    const badActive = await req('POST', '/api/v1/clients/batch-lifecycle', {
      clientIds: [cTramId],
      newStatus: 'ACTIVO',
      posibleRetorno: false,
      reason: 'Intento sin RUC',
    });
    expect([badActive.status, badActive.data.error]).toEqual([400, 'RUC_REQUIRED_FOR_ACTIVE']);

    // OPERATIONAL_ADMIN puede suspender pero no dar baja definitiva
    const opSusp = await req(
      'POST',
      '/api/v1/clients/batch-lifecycle',
      {
        clientIds: [cSolId],
        newStatus: 'SUSPENDIDO_TEMPORAL',
        posibleRetorno: true,
        reason: 'Suspensión solicitada',
      },
      tokens.OPERATIONAL_ADMIN,
    );
    expect(opSusp.status).toBe(200);
    const opBaja = await req(
      'POST',
      '/api/v1/clients/batch-lifecycle',
      { clientIds: [c4taId], newStatus: 'BAJA_DEFINITIVA', posibleRetorno: false, reason: 'Cese' },
      tokens.OPERATIONAL_ADMIN,
    );
    expect(opBaja.status).toBe(403);
    const bossBaja = await req('POST', '/api/v1/clients/batch-lifecycle', {
      clientIds: [c4taId],
      newStatus: 'BAJA_DEFINITIVA',
      posibleRetorno: false,
      reason: 'Baja definitiva aprobada',
    });
    expect(bossBaja.status).toBe(200);

    // Asignar RUC a EN_TRAMITE -> ACTIVO + 409 en RUC duplicado
    const dupRuc = await req('PATCH', `/api/v1/clients/${cTramId}`, {
      ruc: mkRuc(11),
      activateFromTramite: true,
    });
    expect(dupRuc.status).toBe(409);
    const assigned = await req('PATCH', `/api/v1/clients/${cTramId}`, {
      ruc: mkRuc(99),
      activateFromTramite: true,
    });
    expect(assigned.status).toBe(200);
    expect(assigned.data.ruc).toBe(mkRuc(99));
    expect(assigned.data.lifecycle_status).toBe('ACTIVO');

    // Catalogo de auditoria incluye los 3 nuevos eventos con etiquetas en español
    const cliEvents = getEventTypesForAuditCategory('CLIENTS');
    expect(cliEvents).toContain('CLIENT_RUC_ASSIGNED');
    expect(cliEvents).toContain('CLIENT_BATCH_LIFECYCLE_CHANGED');
    expect(cliEvents).toContain('CLIENT_BATCH_TAG_ADDED');
    expect(formatAuditEventLabel('CLIENT_RUC_ASSIGNED')).toContain('RUC');
    expect(formatAuditEventLabel('CLIENT_BATCH_LIFECYCLE_CHANGED')).toContain('masivo');
    expect(formatAuditEventLabel('CLIENT_BATCH_TAG_ADDED')).toContain('Etiqueta');

    const auditCount = server.db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM audit_logs WHERE event_type IN ('CLIENT_RUC_ASSIGNED','CLIENT_BATCH_LIFECYCLE_CHANGED','CLIENT_BATCH_TAG_ADDED')",
      )
      .get() as { cnt: number };
    expect(auditCount.cnt).toBe(4);
  });

  it('mantiene GET /clients < 50 ms sobre 2,000 empresas con enriquecimiento activo', async () => {
    const { server, req } = await bootStudio('cc-uat08a-bench-');
    const nowIso = new Date().toISOString();
    runImmediateTransaction(server.db, () => {
      const stmt = server.db.prepare(
        "INSERT INTO clients (id, ruc, razon_social, lifecycle_status, posible_retorno, regimen, source_sheet, is_deleted, created_at, updated_at, sync_seq) VALUES (?, ?, ?, 'ACTIVO', 0, 'RMT', 'MANUAL', 0, ?, ?, 0)",
      );
      for (let i = 1; i <= 2000; i++) {
        stmt.run(`cli-${i}`, mkRuc(200 + i), `EMPRESA BENCH ${i} S.A.C.`, nowIso, nowIso);
      }
    });
    await req('GET', '/api/v1/clients?search=BENCH%2010&lifecycleStatus=ACTIVO');
    const t0 = performance.now();
    const res = await req(
      'GET',
      '/api/v1/clients?search=BENCH%201999&lifecycleStatus=ACTIVO&regimen=RMT',
    );
    const elapsedMs = performance.now() - t0;
    expect(res.status).toBe(200);
    expect(elapsedMs).toBeLessThan(50);
  });

  it('persiste campos tributarios ampliados en PATCH /clients/:id y retorna custom_field_defs LEFT JOIN con options_json', async () => {
    const { req } = await bootStudio('cc-uat08b-patch-');
    const created = await req('POST', '/api/v1/clients', {
      ruc: mkRuc(55),
      razonSocial: 'COMERCIAL ESTUDIO SQL SAC',
      lifecycleStatus: 'ACTIVO',
      regimen: 'RMT',
    });
    expect(created.status).toBe(201);
    const clientId = String(created.data.id);

    const defRes = await req('POST', '/api/v1/custom-fields', {
      fieldKey: 'riesgo_tributario',
      label: 'Nivel de Riesgo',
      fieldType: 'SELECT',
      optionsJson: '["Bajo","Medio","Alto"]',
      displayOrder: 1,
    });
    expect(defRes.status).toBe(201);

    const patched = await req('PATCH', `/api/v1/clients/${clientId}`, {
      regimen: 'RG',
      plameMode: 'PLAME_AFP',
      esPrico: true,
      sireAfecto: true,
      sireAfectoDesde: '2025-01-01',
      acreditacionMypeFecha: '2024-08-20',
      pdt710Estado: 'PRESENTADO',
      rentaAnualMonto: 45800.25,
      beneficiarioFinal: true,
      fraccionamientoInfo: 'Art. 36 vigente',
      cuentasBancarias: 'BN 00-101-777',
      dniTitular: '41234567',
      fechaInicio: '2020-02-15',
    });
    expect(patched.status).toBe(200);

    const det = await req('GET', `/api/v1/clients/${clientId}`);
    expect(det.status).toBe(200);
    const cli = det.data.client as Record<string, unknown>;
    expect(cli.regimen).toBe('RG');
    expect(cli.plame_mode).toBe('PLAME_AFP');
    expect(cli.pdt_710_estado).toBe('PRESENTADO');
    expect(cli.renta_anual_monto).toBe(45800.25);
    expect(cli.acreditacion_mype_fecha).toBe('2024-08-20');
    expect(cli.beneficiario_final).toBe(1);
    expect(cli.fraccionamiento_info).toBe('Art. 36 vigente');
    expect(cli.cuentas_bancarias).toBe('BN 00-101-777');
    expect(cli.fecha_inicio).toBe('2020-02-15');
    const customVals = det.data.customValues as Array<Record<string, unknown>>;
    expect(customVals).toHaveLength(1);
    expect(customVals[0]!.field_key).toBe('riesgo_tributario');
    expect(customVals[0]!.options_json).toBe('["Bajo","Medio","Alto"]');
    expect(customVals[0]!.value_text).toBeNull();
  });

  it('UAT-12B: edita razonSocial, nombreComercial, assignedUserId y tagIds en PATCH /clients/:id con RBAC estricto', async () => {
    const { req, tokens, userIds } = await bootStudio('cc-uat12b-patch-');
    const workerId = userIds.ACCOUNTANT_WORKER!;

    const created = await req('POST', '/api/v1/clients', {
      ruc: mkRuc(88),
      razonSocial: 'ORIGINAL S.A.C.',
      lifecycleStatus: 'ACTIVO',
      regimen: 'RMT',
    });
    const clientId = String(created.data.id);

    const tagRes = await req('POST', '/api/v1/tags', { name: 'VIP SUNAT', colorHex: '#0F766E' });
    expect(tagRes.status).toBe(201);
    const tagId = String(tagRes.data.id);

    const forbidden = await req(
      'PATCH',
      `/api/v1/clients/${clientId}`,
      { assignedUserId: workerId },
      tokens.ACCOUNTANT_WORKER,
    );
    expect(forbidden.status).toBe(403);

    const okPatch = await req('PATCH', `/api/v1/clients/${clientId}`, {
      razonSocial: 'RENOMBRADA ESTUDIO S.A.C.',
      nombreComercial: 'Comercial Renombrada',
      assignedUserId: workerId,
      tagIds: [tagId],
    });
    expect(okPatch.status).toBe(200);
    expect(okPatch.data.razon_social).toBe('RENOMBRADA ESTUDIO S.A.C.');
    expect(okPatch.data.nombre_comercial).toBe('Comercial Renombrada');
    expect(okPatch.data.assigned_user_id).toBe(workerId);
    expect(okPatch.data.assigned_user_name).toBe('Nombre worker_a');

    const det = await req('GET', `/api/v1/clients/${clientId}`);
    expect(det.status).toBe(200);
    const cli = det.data.client as Record<string, unknown>;
    expect(cli.assigned_user_id).toBe(workerId);
    expect(cli.assigned_user_name).toBe('Nombre worker_a');
    expect((det.data.tags as Array<{ name: string }>).map((t) => t.name)).toEqual(['VIP SUNAT']);
  });
});
