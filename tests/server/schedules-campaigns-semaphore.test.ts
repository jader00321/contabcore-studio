import type { SemaphoreStatus } from '@contabcore/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import { getCurrentSyncSeq } from '../../apps/desktop/src/server/auth/auth-middleware';
import {
  closeDatabaseCleanly,
  openReadOnlyConnection,
} from '../../apps/desktop/src/server/db/connection';
import {
  computeDaysUntilDueLima,
  computeTaxSemaphoreStatus,
  SEMAPHORE_RISK_PRIORITY,
  sortBySemaphoreRisk,
  summarizeSemaphoreStatuses,
} from '../../apps/desktop/src/server/operations/semaphore-calculator';
import {
  bootOperationsServer,
  dlBody,
  mkSched,
  rucByDigit,
  type OperationsServerFixture,
} from './operations-test-harness';

describe('F3-S1 Cronogramas SUNAT, Semaforo 6 Estados (America/Lima) y Campanas', () => {
  const fixtures: OperationsServerFixture[] = [];

  afterEach(async () => {
    while (fixtures.length > 0) {
      const f = fixtures.pop()!;
      f.agent.destroy();
      await f.server.stop();
      f.ws.cleanup();
    }
  });

  it('calcula los 6 estados del semaforo en America/Lima con cruce de medianoche UTC vs PET y ordena por riesgo', () => {
    // 2026-11-16T03:30:00.000Z === 2026-11-15 22:30:00 PET (UTC-5)
    const limaNightUtc = new Date('2026-11-16T03:30:00.000Z');
    const evalPending = (dueDateIso: string | null) =>
      computeTaxSemaphoreStatus({ itemStatus: 'PENDIENTE', dueDateIso, nowUtc: limaNightUtc });

    expect(computeDaysUntilDueLima('2026-11-15', limaNightUtc)).toBe(0);
    expect(evalPending('2026-11-14')).toBe('VENCIDO');
    expect(evalPending('2026-11-15')).toBe('CRITICO_HOY');
    expect(evalPending('2026-11-16')).toBe('POR_VENCER');
    expect(evalPending('2026-11-17')).toBe('POR_VENCER');
    expect(evalPending('2026-11-18')).toBe('POR_VENCER');
    expect(evalPending('2026-11-19')).toBe('PENDIENTE_LEJANO');
    expect(evalPending(null)).toBe('PENDIENTE_LEJANO');
    const presented = computeTaxSemaphoreStatus({
      itemStatus: 'PRESENTADO',
      dueDateIso: '2026-11-10',
      nowUtc: limaNightUtc,
    });
    const noAplica = computeTaxSemaphoreStatus({
      itemStatus: 'NO_APLICA',
      dueDateIso: '2026-11-10',
      nowUtc: limaNightUtc,
    });
    expect(presented).toBe('PRESENTADO');
    expect(noAplica).toBe('NO_APLICA');

    const raw: Array<{ id: string; semaphoreStatus: SemaphoreStatus }> = [
      { id: 'na', semaphoreStatus: 'NO_APLICA' },
      { id: 'ok', semaphoreStatus: 'PRESENTADO' },
      { id: 'far', semaphoreStatus: 'PENDIENTE_LEJANO' },
      { id: 'near', semaphoreStatus: 'POR_VENCER' },
      { id: 'today', semaphoreStatus: 'CRITICO_HOY' },
      { id: 'late', semaphoreStatus: 'VENCIDO' },
    ];
    const sorted = sortBySemaphoreRisk(raw);
    expect(sorted.map((x) => x.semaphoreStatus)).toEqual([
      'VENCIDO',
      'CRITICO_HOY',
      'POR_VENCER',
      'PENDIENTE_LEJANO',
      'PRESENTADO',
      'NO_APLICA',
    ]);
    expect(SEMAPHORE_RISK_PRIORITY.VENCIDO).toBeLessThan(SEMAPHORE_RISK_PRIORITY.CRITICO_HOY);
    expect(summarizeSemaphoreStatuses(sorted.map((x) => x.semaphoreStatus))).toEqual({
      total: 6,
      presentado: 1,
      noAplica: 1,
      pendienteLejano: 1,
      porVencer: 1,
      criticoHoy: 1,
      vencido: 1,
      completionPercent: 20,
    });
  });

  it('gestiona cronogramas SUNAT (5 tipos), importacion CSV estricta y RBAC', async () => {
    const { req, tokens } = await bootOperationsServer(
      'cc-f3s1-sched-',
      new Date('2026-11-16T03:30:00.000Z'),
      fixtures,
    );

    const putBody = mkSched([
      ['2026-11', 'GENERAL', 0, '2026-11-15'],
      ['2026-11', 'BUENOS_CONTRIBUYENTES', 0, '2026-11-24'],
      ['2026-11', 'PLAME', 5, '2026-11-18'],
      ['2026-11', 'SIRE', 1, '2026-11-12'],
      ['2026-12', 'RENTA_ANUAL', 2, '2027-03-26'],
    ]);
    const putRes = await req('PUT', '/api/v1/schedules/2026', putBody, tokens.OPERATIONAL_ADMIN);
    expect(putRes.status).toBe(200);
    expect(putRes.data.upsertedCount).toBe(5);

    const csvOk = [
      'fiscal_year,period_ym,schedule_type,ultimo_digito,due_date',
      '2026,2026-11,GENERAL,1,2026-11-16',
      '2026,2026-11,GENERAL,2,2026-11-17',
      '2026,2026-11,GENERAL,5,2026-11-19',
    ].join('\n');
    const csvRes = await req('POST', '/api/v1/schedules/2026/import-csv', { csvText: csvOk });
    expect(csvRes.status).toBe(200);
    expect(csvRes.data.upsertedCount).toBe(3);

    const badCsv =
      'fiscal_year,period_ym,schedule_type,ultimo_digito,due_date\n2026,2026-02,GENERAL,3,2026-02-30';
    const badRes = await req('POST', '/api/v1/schedules/2026/import-csv', { csvText: badCsv });
    expect(badRes.status).toBe(400);
    expect(badRes.data.error).toBe('INVALID_SCHEDULES_CSV');

    const readWorker = await req(
      'GET',
      '/api/v1/schedules/2026',
      undefined,
      tokens.ACCOUNTANT_WORKER,
    );
    expect(readWorker.status).toBe(200);
    expect((readWorker.data.items as unknown[]).length).toBe(8);

    const deniedPutBody = mkSched([['2026-11', 'GENERAL', 9, '2026-11-25']]);
    for (const role of ['ACCOUNTANT_WORKER', 'TRUSTED_REMOTE_ADMIN', 'TECH_SUPPORT'] as const) {
      const rPut = await req('PUT', '/api/v1/schedules/2026', deniedPutBody, tokens[role]);
      const rCsv = await req(
        'POST',
        '/api/v1/schedules/2026/import-csv',
        { csvText: csvOk },
        tokens[role],
      );
      expect(rPut.status).toBe(403);
      expect(rCsv.status).toBe(403);
    }
    const rTechGet = await req('GET', '/api/v1/schedules/2026', undefined, tokens.TECH_SUPPORT);
    expect(rTechGet.status).toBe(403);
  });

  it('genera universo de campanas, valida client_downloads vs client_id, tablero 0-9 y audit_logs', async () => {
    const nowUtc = new Date('2026-11-16T03:30:00.000Z'); // 2026-11-15 22:30 PET
    const { dbPath, server, agent, req, tokens, userIds } = await bootOperationsServer(
      'cc-f3s1-camp-',
      nowUtc,
      fixtures,
    );

    const schedPayload = mkSched([
      ['2026-11', 'GENERAL', 0, '2026-11-15'],
      ['2026-11', 'GENERAL', 1, '2026-11-14'],
      ['2026-11', 'GENERAL', 2, '2026-11-17'],
      ['2026-11', 'GENERAL', 5, '2026-11-20'],
      ['2026-11', 'BUENOS_CONTRIBUYENTES', 5, '2026-11-26'],
      ['2026-11', 'PLAME', 5, '2026-11-18'],
    ]);
    await req('PUT', '/api/v1/schedules/2026', schedPayload);

    const mkClient = async (payload: Record<string, unknown>) => {
      const r = await req('POST', '/api/v1/clients', payload);
      expect(r.status).toBe(201);
      return String(r.data.id);
    };
    const idA = await mkClient({
      ruc: rucByDigit(0, 0),
      razonSocial: 'EMPRESA A RMT SIRE S.A.C.',
      lifecycleStatus: 'ACTIVO',
      regimen: 'RMT',
      plameMode: 'NO',
      sireAfecto: true,
    });
    const idB = await mkClient({
      ruc: rucByDigit(5, 0),
      razonSocial: 'EMPRESA B RG PLAME PRICO S.A.',
      lifecycleStatus: 'ACTIVO',
      regimen: 'RG',
      plameMode: 'PLAME_AFP',
      esPrico: true,
    });
    const idC = await mkClient({
      ruc: rucByDigit(1, 0),
      razonSocial: 'PERSONA C 4TA CAT',
      lifecycleStatus: 'ACTIVO',
      regimen: '4TA',
      plameMode: 'NO',
    });
    const idD = await mkClient({
      ruc: rucByDigit(2, 0),
      razonSocial: 'BODEGA D RUS',
      lifecycleStatus: 'ACTIVO',
      regimen: 'RUS',
      plameMode: 'NO',
    });
    const idE = await mkClient({
      ruc: rucByDigit(0, 1),
      razonSocial: 'SUSPENDIDA E S.A.C.',
      lifecycleStatus: 'SUSPENDIDO_TEMPORAL',
      regimen: 'RMT',
      plameMode: 'PLAME',
      sireAfecto: true,
    });

    await req('POST', '/api/v1/clients/assign', {
      clientIds: [idA],
      userId: userIds.ACCOUNTANT_WORKER,
    });

    for (const r of ['ACCOUNTANT_WORKER', 'TRUSTED_REMOTE_ADMIN', 'TECH_SUPPORT'] as const) {
      const d = await req(
        'POST',
        '/api/v1/campaigns',
        { name: 'X', campaignType: 'PDT_621_SIRE', periodYm: '2026-11' },
        tokens[r],
      );
      expect(d.status).toBe(403);
    }

    const prevPdt = await req(
      'GET',
      '/api/v1/campaigns/universe-preview?campaignType=PDT_621_SIRE',
      undefined,
      tokens.OPERATIONAL_ADMIN,
    );
    const prevPlame = await req(
      'GET',
      '/api/v1/campaigns/universe-preview?campaignType=PLAME_AFP_ONP',
    );
    const prevWorker = await req(
      'GET',
      '/api/v1/campaigns/universe-preview?campaignType=PDT_621_SIRE',
      undefined,
      tokens.ACCOUNTANT_WORKER,
    );
    const prevTech = await req(
      'GET',
      '/api/v1/campaigns/universe-preview?campaignType=PDT_621_SIRE',
      undefined,
      tokens.TECH_SUPPORT,
    );
    expect(prevPdt.status).toBe(200);
    expect(prevPdt.data).toEqual({
      campaignType: 'PDT_621_SIRE',
      eligibleCount: 2,
      totalActiveClients: 4,
    });
    expect(prevPlame.status).toBe(200);
    expect(prevPlame.data).toEqual({
      campaignType: 'PLAME_AFP_ONP',
      eligibleCount: 1,
      totalActiveClients: 4,
    });
    expect(prevWorker.status).toBe(403);
    expect(prevTech.status).toBe(403);

    const pdtRes = await req(
      'POST',
      '/api/v1/campaigns',
      { name: 'PDT 621 / SIRE Nov', campaignType: 'PDT_621_SIRE', periodYm: '2026-11' },
      tokens.OPERATIONAL_ADMIN,
    );
    expect(pdtRes.status).toBe(201);
    const pdtId = String((pdtRes.data.campaign as { id: string }).id);
    const pdtItems = pdtRes.data.items as Array<{
      id: string;
      clientId: string;
      dueDate: string;
      semaphoreStatus: string;
    }>;
    expect(pdtItems.map((i) => i.clientId).sort()).toEqual([idA, idB].sort());
    const itemA = pdtItems.find((i) => i.clientId === idA)!;
    const itemB = pdtItems.find((i) => i.clientId === idB)!;
    expect(itemA.dueDate).toBe('2026-11-15');
    expect(itemA.semaphoreStatus).toBe('CRITICO_HOY');
    expect(itemB.dueDate).toBe('2026-11-26');

    const plameRes = await req('POST', '/api/v1/campaigns', {
      name: 'PLAME Nov',
      campaignType: 'PLAME_AFP_ONP',
      periodYm: '2026-11',
    });
    expect(plameRes.status).toBe(201);
    const plameItems = plameRes.data.items as Array<{ clientId: string }>;
    expect(plameItems.map((i) => i.clientId)).toEqual([idB]);
    expect(plameItems.some((i) => [idC, idD, idE].includes(i.clientId))).toBe(false);

    const dlA = await req(
      'POST',
      '/api/v1/downloads/register',
      dlBody(idA, 'Constancia_A.pdf', 'a'),
      tokens.ACCOUNTANT_WORKER,
    );
    const dlB = await req(
      'POST',
      '/api/v1/downloads/register',
      dlBody(idB, 'Constancia_B.pdf', 'b'),
    );
    expect(dlA.status).toBe(201);
    expect(dlB.status).toBe(201);

    const linkA = `/api/v1/campaigns/${pdtId}/items/${itemA.id}/link-evidence`;
    const linkB = `/api/v1/campaigns/${pdtId}/items/${itemB.id}/link-evidence`;
    const mismatch = await req(
      'POST',
      linkA,
      { downloadId: dlB.data.id },
      tokens.ACCOUNTANT_WORKER,
    );
    expect(mismatch.status).toBe(400);
    expect(mismatch.data.error).toBe('EVIDENCE_CLIENT_MISMATCH');

    const otherCli = await req(
      'POST',
      linkB,
      { downloadId: dlB.data.id },
      tokens.ACCOUNTANT_WORKER,
    );
    expect(otherCli.status).toBe(403);

    const syncBefore = getCurrentSyncSeq(server.db);
    const okLink = await req(
      'POST',
      linkA,
      { downloadId: dlA.data.id, orderNumber: '492102', note: 'Puntual' },
      tokens.ACCOUNTANT_WORKER,
    );
    expect(okLink.status).toBe(200);
    expect(okLink.data.status).toBe('PRESENTADO');
    expect(okLink.data.semaphoreStatus).toBe('PRESENTADO');
    expect(Number(okLink.data.syncSeq)).toBeGreaterThan(syncBefore);

    const listWorker = await req('GET', '/api/v1/campaigns', undefined, tokens.ACCOUNTANT_WORKER);
    expect(listWorker.status).toBe(200);
    expect((listWorker.data.items as unknown[]).length).toBe(2);

    const wMatrix = await req(
      'GET',
      `/api/v1/campaigns/${pdtId}/items`,
      undefined,
      tokens.ACCOUNTANT_WORKER,
    );
    expect(wMatrix.status).toBe(200);
    expect((wMatrix.data.items as Array<{ clientId: string }>).map((x) => x.clientId)).toEqual([
      idA,
    ]);

    const statusB = `/api/v1/campaigns/${pdtId}/items/${itemB.id}/status`;
    const stDeny = await req('PATCH', statusB, { status: 'NO_APLICA' }, tokens.ACCOUNTANT_WORKER);
    const stNa = await req(
      'PATCH',
      statusB,
      { status: 'NO_APLICA', note: 'Exonerado' },
      tokens.OPERATIONAL_ADMIN,
    );
    const stOpen = await req('PATCH', statusB, { status: 'PENDIENTE' }, tokens.SUPERADMIN);
    expect(stDeny.status).toBe(403);
    expect(stNa.data.semaphoreStatus).toBe('NO_APLICA');
    expect(stOpen.data.semaphoreStatus).toBe('PENDIENTE_LEJANO');

    const board = await req('GET', '/api/v1/operations/board-0-9?periodYm=2026-11');
    expect(board.status).toBe(200);
    expect(board.data.summary).toEqual({
      total: 4,
      presentado: 1,
      noAplica: 0,
      pendienteLejano: 1,
      porVencer: 1,
      criticoHoy: 0,
      vencido: 1,
      completionPercent: 25,
    });
    const groups = board.data.groups as Array<{
      digit: number;
      officialDueDate: string | null;
      clients: Array<{ semaphoreStatus: string }>;
    }>;
    expect(groups).toHaveLength(10);
    expect(groups[0]!.officialDueDate).toBe('2026-11-15');
    expect(groups[0]!.clients[0]!.semaphoreStatus).toBe('PRESENTADO');
    expect(groups[1]!.clients[0]!.semaphoreStatus).toBe('VENCIDO');
    expect(groups[2]!.clients[0]!.semaphoreStatus).toBe('POR_VENCER');
    expect(groups[5]!.clients[0]!.semaphoreStatus).toBe('PENDIENTE_LEJANO');

    const bWorker = await req(
      'GET',
      '/api/v1/operations/board-0-9?periodYm=2026-11',
      undefined,
      tokens.ACCOUNTANT_WORKER,
    );
    const bTech = await req(
      'GET',
      '/api/v1/operations/board-0-9?periodYm=2026-11',
      undefined,
      tokens.TECH_SUPPORT,
    );
    expect(bWorker.status).toBe(200);
    expect((bWorker.data.summary as { total: number }).total).toBe(1);
    expect(bTech.status).toBe(403);

    const renta = await req('POST', '/api/v1/campaigns', {
      name: 'Renta 2026',
      campaignType: 'RENTA_ANUAL',
      periodYm: '2026-12',
    });
    const buzon = await req('POST', '/api/v1/campaigns', {
      name: 'Buzon Oct',
      campaignType: 'BUZON_SUNAT_SUNAFIL',
      periodYm: '2026-10',
    });
    const custom = await req('POST', '/api/v1/campaigns', {
      name: 'RUS Oct',
      campaignType: 'PERSONALIZADA',
      periodYm: '2026-10',
      targetFilter: { regimenes: ['RUS'] },
    });
    expect((renta.data.items as Array<{ clientId: string }>).map((x) => x.clientId).sort()).toEqual(
      [idA, idB, idC].sort(),
    );
    expect((buzon.data.items as Array<{ clientId: string }>).map((x) => x.clientId).sort()).toEqual(
      [idA, idB, idC, idD].sort(),
    );
    expect((custom.data.items as Array<{ clientId: string }>).map((x) => x.clientId)).toEqual([
      idD,
    ]);

    agent.destroy();
    await server.stop();
    const ro = openReadOnlyConnection(dbPath);
    try {
      expect(verifyAuditChain(ro).valid).toBe(true);
      const ev = ro
        .prepare("SELECT client_id FROM audit_logs WHERE event_type = 'CAMPAIGN_ITEM_PRESENTED'")
        .get() as { client_id: string } | undefined;
      expect(ev?.client_id).toBe(idA);
    } finally {
      closeDatabaseCleanly(ro);
    }
  });
});
