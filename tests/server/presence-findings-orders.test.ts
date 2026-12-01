import { afterEach, describe, expect, it } from 'vitest';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import {
  closeDatabaseCleanly,
  openReadOnlyConnection,
} from '../../apps/desktop/src/server/db/connection';
import {
  bootHierarchyServer,
  seedHierarchyClientsAndDownloads,
  waitSocket,
  type HierarchyServerFixture,
} from './hierarchy-test-harness';

describe('F3-S2 Presencia Anti-Colision, Triaje de Hallazgos, Ordenes Directas y Reporte Ejecutivo', () => {
  const fixtures: HierarchyServerFixture[] = [];

  afterEach(async () => {
    while (fixtures.length > 0) {
      const f = fixtures.pop()!;
      for (const s of f.sockets) s.disconnect();
      f.agent.destroy();
      await f.server.stop();
      f.ws.cleanup();
    }
  });

  it('detecta colision de presencia en vivo por Socket.IO y limpia al desconectar socket', async () => {
    const f = await bootHierarchyServer(
      'cc-f3s2-pres-',
      new Date('2026-11-30T15:00:00.000Z'),
      fixtures,
    );
    const { idA } = await seedHierarchyClientsAndDownloads(f);
    const sockA = await f.connectAs('ACCOUNTANT_WORKER');
    const sockB = await f.connectAs('OPERATIONAL_ADMIN');

    const pJoinA = waitSocket<{ clientId: string; userId: string }>(sockB, 'presence:join');
    await new Promise<void>((resolve) => {
      sockA.emit('presence:join', { clientId: idA, portalCode: 'SUNAT_NP_SIRE' }, () => resolve());
    });
    expect((await pJoinA).userId).toBe(f.userIds.ACCOUNTANT_WORKER);

    const active1 = await f.req(
      'GET',
      `/api/v1/presence/active?clientId=${idA}`,
      undefined,
      f.tokens.ACCOUNTANT_WORKER,
    );
    expect(active1.status).toBe(200);
    expect((active1.data.items as Array<{ userId: string }>).map((x) => x.userId)).toEqual([
      f.userIds.ACCOUNTANT_WORKER,
    ]);
    expect(
      (await f.req('GET', '/api/v1/presence/active', undefined, f.tokens.TECH_SUPPORT)).status,
    ).toBe(403);

    const warnA = waitSocket<{ clientId: string; portalCode: string; activeUserFullName: string }>(
      sockA,
      'presence:collision_warn',
    );
    const warnB = waitSocket<{ clientId: string; portalCode: string; activeUserFullName: string }>(
      sockB,
      'presence:collision_warn',
    );
    sockB.emit('presence:join', { clientId: idA, portalCode: 'SUNAT_NP_SIRE' });

    const [evtA, evtB] = await Promise.all([warnA, warnB]);
    expect([evtA.clientId, evtA.portalCode, evtA.activeUserFullName]).toEqual([
      idA,
      'SUNAT_NP_SIRE',
      'Contador Principal',
    ]);
    expect([evtB.clientId, evtB.portalCode, evtB.activeUserFullName]).toEqual([
      idA,
      'SUNAT_NP_SIRE',
      'Ana Trabajadora',
    ]);

    const leaveEvt = waitSocket<{ clientId: string; userId: string }>(sockB, 'presence:leave');
    sockA.disconnect();
    const left = await leaveEvt;
    expect([left.clientId, left.userId]).toEqual([idA, f.userIds.ACCOUNTANT_WORKER]);

    const active2 = await f.req('GET', `/api/v1/presence/active?clientId=${idA}`);
    expect((active2.data.items as Array<{ userId: string }>).map((x) => x.userId)).toEqual([
      f.userIds.OPERATIONAL_ADMIN,
    ]);
  });

  it('aplica jerarquia Trabajador -> Contador Principal -> Jefe en hallazgos y bloquea salto directo RN-16', async () => {
    const f = await bootHierarchyServer(
      'cc-f3s2-find-',
      new Date('2026-11-30T15:00:00.000Z'),
      fixtures,
    );
    const { idA, idB } = await seedHierarchyClientsAndDownloads(f);
    const sockOp = await f.connectAs('OPERATIONAL_ADMIN');
    const sockBoss = await f.connectAs('SUPERADMIN');

    const outOfScope = await f.req(
      'POST',
      '/api/v1/findings',
      {
        clientId: idB,
        category: 'MULTA_TRIBUTARIA',
        severity: 'ALTA',
        title: 'Ajeno',
        description: 'Empresa fuera de cartera',
      },
      f.tokens.ACCOUNTANT_WORKER,
    );
    expect(outOfScope.status).toBe(403);

    const createdWait = waitSocket<{ findingId: string; severity: string }>(
      sockOp,
      'finding:created',
    );
    const f1 = await f.req(
      'POST',
      '/api/v1/findings',
      {
        clientId: idA,
        category: 'MULTA_TRIBUTARIA',
        severity: 'ALTA',
        title: 'Resolucion de Multa SUNAT',
        description: 'Multa S/ 4,950 detectada en Buzon SOL.',
      },
      f.tokens.ACCOUNTANT_WORKER,
    );
    expect(f1.status).toBe(201);
    const f1Id = String(f1.data.id);
    expect((await createdWait).findingId).toBe(f1Id);

    const directJump = await f.req(
      'POST',
      `/api/v1/findings/${f1Id}/escalate`,
      {
        escalationNote: 'Intento de saltar al Contador Principal',
      },
      f.tokens.ACCOUNTANT_WORKER,
    );
    expect([directJump.status, directJump.data.error]).toEqual([
      403,
      'DIRECT_BOSS_ESCALATION_FORBIDDEN',
    ]);

    const f2 = await f.req(
      'POST',
      '/api/v1/findings',
      {
        clientId: idA,
        category: 'CLAVE_INVALIDA',
        severity: 'MEDIA',
        title: 'Clave AFPnet observada',
        description: 'Solicita actualizacion operativa.',
      },
      f.tokens.ACCOUNTANT_WORKER,
    );
    const f2Id = String(f2.data.id);
    const clarify = await f.req(
      'PATCH',
      `/api/v1/findings/${f2Id}/triage`,
      { action: 'REQUEST_CLARIFICATION', comment: 'Confirmar usuario.' },
      f.tokens.OPERATIONAL_ADMIN,
    );
    expect([clarify.status, clarify.data.status]).toEqual([200, 'EN_TRIAJE_CONTADOR']);
    expect(
      (
        await f.req(
          'POST',
          `/api/v1/findings/${f2Id}/comments`,
          { body: 'Confirmado.', visibilityScope: 'INTERNAL' },
          f.tokens.ACCOUNTANT_WORKER,
        )
      ).status,
    ).toBe(201);
    const localTriage = await f.req(
      'PATCH',
      `/api/v1/findings/${f2Id}/triage`,
      {
        action: 'RESOLVE',
        resolutionSummary: 'Clave verificada y actualizada por CPA.',
      },
      f.tokens.OPERATIONAL_ADMIN,
    );
    expect([localTriage.status, localTriage.data.status]).toEqual([200, 'RESUELTO']);

    const escWait = waitSocket<{ findingId: string; escalatedByUserId: string }>(
      sockBoss,
      'finding:escalated',
    );
    const escRes = await f.req(
      'POST',
      `/api/v1/findings/${f1Id}/escalate`,
      {
        escalationNote: 'Requiere autorizacion gerencial para acogerse a gradualidad 95%.',
      },
      f.tokens.OPERATIONAL_ADMIN,
    );
    expect([escRes.status, escRes.data.status]).toEqual([200, 'ESCALADO_JEFE']);
    expect((await escWait).findingId).toBe(f1Id);

    const bossList = await f.req('GET', '/api/v1/findings');
    expect((bossList.data.items as Array<{ id: string }>).map((x) => x.id)).toEqual([f1Id]);

    const workerView = await f.req(
      'GET',
      '/api/v1/findings',
      undefined,
      f.tokens.ACCOUNTANT_WORKER,
    );
    const wFinding1 = (
      workerView.data.items as Array<{ id: string; comments: Array<{ visibilityScope: string }> }>
    ).find((x) => x.id === f1Id)!;
    expect(wFinding1.comments.some((c) => c.visibilityScope === 'BOSS_ESCALATION_NOTE')).toBe(
      false,
    );

    const decRes = await f.req('POST', `/api/v1/findings/${f1Id}/decide`, {
      resolutionSummary: 'Aprobado pago con rebaja 95% de gradualidad.',
      finalStatus: 'CERRADO',
    });
    expect([decRes.status, decRes.data.status]).toEqual([200, 'CERRADO']);
    expect((await f.req('GET', '/api/v1/findings', undefined, f.tokens.TECH_SUPPORT)).status).toBe(
      403,
    );
  });

  it('emite ordenes directas exclusivas del Jefe, exige evidencia valida y genera reporte ejecutivo con alertas EN_TRAMITE', async () => {
    const nowUtc = new Date('2026-11-30T15:00:00.000Z');
    const f = await bootHierarchyServer('cc-f3s2-ord-', nowUtc, fixtures);
    const { idA, dlAId, dlBId } = await seedHierarchyClientsAndDownloads(f);
    const sockWorker = await f.connectAs('ACCOUNTANT_WORKER');
    const sockBoss = await f.connectAs('SUPERADMIN');

    for (const r of ['OPERATIONAL_ADMIN', 'ACCOUNTANT_WORKER', 'TECH_SUPPORT'] as const) {
      const denied = await f.req(
        'POST',
        '/api/v1/orders',
        {
          assignedTo: f.userIds.ACCOUNTANT_WORKER,
          clientId: idA,
          title: 'No permitido',
          instructions: 'Solo Jefe emite ordenes directas.',
          priority: 'URGENTE',
        },
        f.tokens[r],
      );
      expect(denied.status).toBe(403);
    }

    const issuedWait = waitSocket<{ orderId: string; priority: string }>(
      sockWorker,
      'order:issued',
    );
    const ordRes = await f.req('POST', '/api/v1/orders', {
      assignedTo: f.userIds.ACCOUNTANT_WORKER,
      clientId: idA,
      title: 'Subsanar requerimiento SUNAT',
      instructions: 'Descargar constancia de subsanacion y adjuntar al cierre.',
      priority: 'CRITICA',
      dueAt: '2026-12-02',
    });
    expect(ordRes.status).toBe(201);
    const ordId = String(ordRes.data.id);
    expect((await issuedWait).orderId).toBe(ordId);

    const ackOther = await f.req(
      'POST',
      `/api/v1/orders/${ordId}/ack`,
      {},
      f.tokens.OPERATIONAL_ADMIN,
    );
    const compOther = await f.req(
      'POST',
      `/api/v1/orders/${ordId}/complete`,
      { completionNote: 'Tercero no autorizado' },
      f.tokens.OPERATIONAL_ADMIN,
    );
    expect([ackOther.status, compOther.status]).toEqual([403, 403]);

    const noEv = await f.req(
      'POST',
      `/api/v1/orders/${ordId}/complete`,
      {},
      f.tokens.ACCOUNTANT_WORKER,
    );
    const badEv = await f.req(
      'POST',
      `/api/v1/orders/${ordId}/complete`,
      { downloadId: dlBId },
      f.tokens.ACCOUNTANT_WORKER,
    );
    expect([noEv.status, badEv.status, badEv.data.error]).toEqual([
      400,
      400,
      'EVIDENCE_CLIENT_MISMATCH',
    ]);

    const ackRes = await f.req(
      'POST',
      `/api/v1/orders/${ordId}/ack`,
      {},
      f.tokens.ACCOUNTANT_WORKER,
    );
    expect([ackRes.status, ackRes.data.status]).toEqual([200, 'LEIDA']);

    const updWait = waitSocket<{ orderId: string; status: string }>(sockBoss, 'order:updated');
    const compOk = await f.req(
      'POST',
      `/api/v1/orders/${ordId}/complete`,
      {
        downloadId: dlAId,
        completionNote: 'Subsanacion presentada y archivada.',
      },
      f.tokens.ACCOUNTANT_WORKER,
    );
    expect([compOk.status, compOk.data.status, compOk.data.evidenceDownloadId]).toEqual([
      200,
      'COMPLETADA',
      dlAId,
    ]);
    expect((await updWait).status).toBe('COMPLETADA');

    // Alertas EN_TRAMITE > umbral (30d): 45d debe alertar, 10d no
    const oldTram = await f.req('POST', '/api/v1/clients', {
      ruc: null,
      razonSocial: 'TRAMITE ANTIGUO 45D E.I.R.L.',
      lifecycleStatus: 'EN_TRAMITE',
      regimen: 'SIN_REGIMEN',
    });
    const newTram = await f.req('POST', '/api/v1/clients', {
      ruc: null,
      razonSocial: 'TRAMITE RECIENTE 10D S.A.C.',
      lifecycleStatus: 'EN_TRAMITE',
      regimen: 'SIN_REGIMEN',
    });
    const d45 = new Date(nowUtc.getTime() - 45 * 86_400_000).toISOString();
    const d10 = new Date(nowUtc.getTime() - 10 * 86_400_000).toISOString();
    f.server.db.prepare('UPDATE clients SET created_at = ? WHERE id = ?').run(d45, oldTram.data.id);
    f.server.db.prepare('UPDATE clients SET created_at = ? WHERE id = ?').run(d10, newTram.data.id);

    await f.req('POST', '/api/v1/campaigns', {
      name: 'Camp Nov',
      campaignType: 'PDT_621_SIRE',
      periodYm: '2026-11',
    });

    const repBoss = await f.req('GET', '/api/v1/reports/executive?periodYm=2026-11');
    expect(repBoss.status).toBe(200);
    const alerts = repBoss.data.enTramiteAlerts as Array<{ clientId: string; ageDays: number }>;
    expect(alerts.map((a) => a.clientId)).toEqual([oldTram.data.id]);
    expect(alerts[0]!.ageDays).toBe(45);
    expect((repBoss.data.byDigit as unknown[]).length).toBe(10);
    expect((repBoss.data.byWorker as unknown[]).length).toBeGreaterThanOrEqual(1);
    expect(
      (await f.req('GET', '/api/v1/reports/executive', undefined, f.tokens.ACCOUNTANT_WORKER))
        .status,
    ).toBe(403);
    expect(
      (await f.req('GET', '/api/v1/reports/executive', undefined, f.tokens.TRUSTED_REMOTE_ADMIN))
        .status,
    ).toBe(403);
    expect(
      (await f.req('GET', '/api/v1/orders', undefined, f.tokens.ACCOUNTANT_WORKER)).status,
    ).toBe(200);
    expect((await f.req('GET', '/api/v1/orders', undefined, f.tokens.TECH_SUPPORT)).status).toBe(
      403,
    );

    for (const s of f.sockets) s.disconnect();
    f.agent.destroy();
    await f.server.stop();
    const ro = openReadOnlyConnection(f.dbPath);
    try {
      expect(verifyAuditChain(ro).valid).toBe(true);
    } finally {
      closeDatabaseCleanly(ro);
    }
  });
});
