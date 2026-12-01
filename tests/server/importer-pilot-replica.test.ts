import https from 'node:https';
import { performance } from 'node:perf_hooks';
import { computeRucCheckDigit, type UserRole } from '@contabcore/shared';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import { generateEd25519Identity } from '../../apps/desktop/src/server/crypto/tls-identity';
import { inspectExcelWorkbook } from '../../apps/desktop/src/server/importer/excel-inspector';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const validRuc = (seed: number) =>
  `${2010000000 + seed}${computeRucCheckDigit(String(2010000000 + seed))}`;

async function apiJson(
  agent: https.Agent,
  baseUrl: string,
  method: string,
  pathname: string,
  body?: unknown,
  token?: string,
) {
  const payload = body !== undefined ? JSON.stringify(body) : null;
  const headers: Record<string, string> = {};
  if (payload) {
    headers['content-type'] = 'application/json';
    headers['content-length'] = String(Buffer.byteLength(payload));
  }
  if (token) headers.authorization = `Bearer ${token}`;
  return new Promise<{ status: number; data: Record<string, unknown> }>((resolve, reject) => {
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

async function buildPilotReplicaWorkbookBuffer(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const wsP = wb.addWorksheet('PRINCIPAL');
  wsP.addRow(
    'RUC|ULTIMO DIGITO|RAZON SOCIAL|REGIMEN|SUNAT SOL||AFP NET||DNI TITULAR|TELEFONO|OBSERVACIONES'.split(
      '|',
    ),
  );
  wsP.addRow('||||USUARIO|CLAVE|USUARIO|CLAVE|||'.split('|'));
  wsP.mergeCells('A1:A2');
  wsP.mergeCells('E1:F1');
  wsP.mergeCells('G1:H1');

  let commentCount = 0;
  let rucCounter = 100;
  const paint = (row: ExcelJS.Row, argb: string) =>
    row.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
    });
  const note = (cell: ExcelJS.Cell, text: string, rich: boolean) => {
    commentCount++;
    cell.note = rich ? { texts: [{ text: 'Nota Rich: ' }, { text }] } : text;
  };
  const dupRucs: string[] = [];

  for (let d = 0; d < 10; d++) {
    wsP.addRow([String(d)]);
    paint(wsP.addRow(['SEPARADOR', '', '', '', '', '', '', '', '', '', '']), 'FFFF0000');
    for (let i = 0; i < 35; i++) {
      const idx = d * 35 + i;
      const ruc = validRuc(rucCounter++);
      if (dupRucs.length < 20) dupRucs.push(ruc);
      const digit = idx < 5 ? (Number(ruc.slice(-1)) + 1) % 10 : Number(ruc.slice(-1));
      const solU = idx < 4 ? `\u00A0USR_SOL_${idx}\u200B ` : `USR_SOL_${idx}`;
      const solP =
        idx >= 4 && idx < 7
          ? ` Secreto_\t${idx}\uFEFF `
          : idx === 10
            ? { formula: 'X99+1', result: { error: '#REF!' as const } }
            : `ClaveSol_${idx}`;
      const tel =
        idx >= 20 && idx < 38
          ? { formula: '"999888" & "777"', result: '999888777' }
          : idx >= 38 && idx < 42
            ? { formula: 'A1/0', result: { error: '#VALUE!' as const } }
            : idx === 42
              ? { formula: 'NOEXISTE()', result: { error: '#NAME?' as const } }
              : `987650${String(idx).padStart(3, '0')}`;
      const obs =
        idx === 0
          ? 'PRICO, FRACC 123-2025, SIRE AFECTO DESDE 01/03/2025, ACREDIT.MYPE 15/05/2024, PDT 710 PRESENTADO, RENTA ANUAL S/ 14500.50, BENEFICIARIO FINAL, PLAME + AFP, OMNILIFE, Cliente requiere visita mensual'
          : idx === 1
            ? 'PLAME (RXH)'
            : 'Control al dia';
      const row = wsP.addRow([
        ruc,
        digit,
        `EMPRESA PILOTO ${idx} SAC`,
        idx % 3 === 0 ? 'RMT' : idx % 3 === 1 ? 'RG' : 'RE',
        solU,
        solP,
        `AFP_${idx}`,
        `AfpPass_${idx}`,
        idx === 12 ? 7654321 : `4012${1000 + idx}`,
        tel,
        obs,
      ]);
      paint(row, 'FFFFFF00');
      if (commentCount < 50) note(row.getCell(6), `Comentario celda ${idx}`, idx % 2 === 1);
    }
  }
  for (let m = 0; m < 6; m++) {
    wsP.addRow([
      m < 2 ? '20100000019' : '',
      0,
      `SIN RUC PRINCIPAL ${m}`,
      'RUS',
      `PEND_${m}`,
      `PendPass_${m}`,
      '',
      '',
      '',
      '',
      'Tramite',
    ]);
  }
  wsP.addRow(['CLIENTES DE BAJA O SUSPENSION']);
  for (let b = 0; b < 35; b++) {
    const ruc = b < 15 ? dupRucs[b]! : validRuc(rucCounter++);
    wsP.addRow([
      ruc,
      Number(ruc.slice(-1)),
      `EMPRESA BAJA ${b} EIRL`,
      'RE',
      `BAJA_SOL_${b}`,
      `BajaPass_${b}`,
      `AFP_BAJA_${b}`,
      `AfpBajaPass_${b}`,
      '',
      '911222333',
      b === 15 ? 'SUSP.TEMPORAL POSIBLE RETORNO' : 'Suspendida temporalmente',
    ]);
  }
  const wsT = wb.addWorksheet('EN TRAMITE');
  wsT.addRow([
    'RUC',
    'RAZON SOCIAL',
    'REGIMEN',
    'SUNAT SOL > USUARIO',
    'SUNAT SOL > CLAVE',
    'OBSERVACIONES',
  ]);
  for (let t = 0; t < 12; t++) {
    const row = wsT.addRow([
      '',
      `NUEVA EMPRESA TRAMITE ${t} SAC`,
      'RMT',
      `TRAM_${t}`,
      `TramPass_${t}`,
      'En inscripcion',
    ]);
    if (commentCount < 55) note(row.getCell(2), `Tramite comentario ${t}`, false);
  }
  const ws4 = wb.addWorksheet('RTA 4TA');
  ws4.addRow(['REPORTE CONSOLIDADO RENTA 4TA CATEGORIA']);
  ws4.addRow(['RUC', 'APELLIDOS Y NOMBRES', 'SUNAT SOL', '', 'OBSERVACIONES']);
  ws4.addRow(['', '', 'USUARIO', 'CLAVE', '']);
  ws4.mergeCells('C2:D2');
  for (let c = 0; c < 32; c++) {
    const row = ws4.addRow([
      c < 5 ? dupRucs[15 + c]! : validRuc(rucCounter++),
      `PROFESIONAL CUARTA ${c}`,
      `CUARTA_${c}`,
      `CuartaPass_${c}`,
      'Recibos',
    ]);
    if (commentCount < 60) note(row.getCell(4), `Cuarta nota ${c}`, true);
  }
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

describe('F1-S4 Replica forense ExcelJS piloto (~435 filas, 7 defectos, < 5s)', () => {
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

  it('sanea los 7 defectos forenses, rescata 60/60 comentarios, exige RBAC/resolucion y commitea < 5s', async () => {
    const ws = createTempWorkspace('importer-pilot-');
    const server = await createEmbeddedServer({
      dbPath: ws.resolvePath('data/contabcore.sqlite'),
      identityDir: ws.resolvePath('identity'),
      backupDir: ws.resolvePath('backups'),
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
    const call = (m: string, p: string, b?: unknown, t?: string) =>
      apiJson(agent, baseUrl, m, p, b, t);
    const boot = await call('POST', '/api/v1/studio/bootstrap', {
      studioName: 'Estudio Piloto Forense S.A.C.',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: {
        username: 'admin',
        fullName: 'Admin Estudio',
        password: 'SuperPass#2026',
        pin: '246810',
      },
      serverDevice: {
        deviceId: 'srv-pilot-01',
        deviceName: 'Server Piloto',
        publicKeyEd25519: devKeys.serverIdentityPubBase64,
      },
    });
    expect(boot.status).toBe(201);
    const adminToken = (boot.data.session as { token: string }).token;

    const roles: Array<{
      u: string;
      role: UserRole;
      cache: 'DIRECTORY_ONLY' | 'DISABLED' | 'FULL_READONLY';
    }> = [
      { u: 'worker_uno', role: 'ACCOUNTANT_WORKER', cache: 'DIRECTORY_ONLY' },
      { u: 'remote_adm', role: 'TRUSTED_REMOTE_ADMIN', cache: 'FULL_READONLY' },
      { u: 'tech_soporte', role: 'TECH_SUPPORT', cache: 'DISABLED' },
    ];
    for (const r of roles) {
      const cu = await call(
        'POST',
        '/api/v1/users',
        {
          username: r.u,
          fullName: `Usuario ${r.u}`,
          role: r.role,
          password: 'RolePass#2026!',
          canViewSecretsDirect: false,
          secretScope: 'NONE',
          offlineCachePolicy: r.cache,
        },
        adminToken,
      );
      expect(cu.status).toBe(201);
      const lg = await call('POST', '/api/v1/auth/login', {
        username: r.u,
        password: 'RolePass#2026!',
        deviceId: 'srv-pilot-01',
      });
      expect(lg.status).toBe(200);
      expect(
        (await call('GET', '/api/v1/importer/templates', undefined, String(lg.data.token))).status,
      ).toBe(403);
    }

    const fileBase64 = (await buildPilotReplicaWorkbookBuffer()).toString('base64');
    const t0 = performance.now();

    const inspectRes = await call(
      'POST',
      '/api/v1/importer/inspect',
      { fileName: 'PILOTO.xlsx', fileBase64 },
      adminToken,
    );
    expect(inspectRes.status).toBe(200);
    const sheets = inspectRes.data.sheets as Array<Record<string, unknown>>;
    expect(sheets.length).toBe(3);
    expect(sheets[2]?.headerRowIndex).toBe(2);
    expect(sheets[2]?.subHeaderRowIndex).toBe(3);
    expect((sheets[0]?.redSeparatorRows as number[]).length).toBe(10);
    expect((sheets[0]?.digitSeparatorRows as number[]).length).toBe(10);
    expect((sheets[2]?.columns as Array<{ rawHeader: string }>).map((c) => c.rawHeader)).toContain(
      'SUNAT SOL > USUARIO',
    );

    const dryRes = await call(
      'POST',
      '/api/v1/importer/dry-run',
      { fileName: 'PILOTO.xlsx', fileBase64 },
      adminToken,
    );
    expect(dryRes.status).toBe(200);
    expect(dryRes.data.canCommit).toBe(false);
    expect(dryRes.data.metrics).toMatchObject({
      totalRowsRead: 435,
      commentsRescued: 60,
      spacesTrimmed: 7,
      formulasHandled: 24,
      rucErrorsFixed: 5,
      rowsWithoutRuc: 18,
      duplicatesDetected: 20,
    });
    expect(
      (dryRes.data.metrics as Record<string, number>).dniSevenDigitAlerts,
    ).toBeGreaterThanOrEqual(1);
    const dryText = JSON.stringify(dryRes.data);
    expect(dryText).not.toContain('ClaveSol_0');
    expect(dryText).not.toContain('Secreto_\t4');

    expect(
      (
        await call(
          'POST',
          '/api/v1/importer/commit',
          { fileName: 'PILOTO.xlsx', fileBase64 },
          adminToken,
        )
      ).status,
    ).toBe(409);

    const dupGroups = dryRes.data.duplicateGroups as Array<{ groupKey: string }>;
    const duplicateDecisions = Object.fromEntries(
      dupGroups.map((g) => [g.groupKey, { action: 'FUSIONAR_INTELIGENTE' }]),
    );
    const pendingRucs = dryRes.data.pendingRucRows as Array<{ rowKey: string; reason: string }>;
    const rucResolutions = Object.fromEntries(
      pendingRucs.map((p, idx) =>
        p.reason === 'INVALID_MOD11'
          ? [p.rowKey, { action: 'FIX_RUC', fixedRuc: validRuc(900 + idx) }]
          : idx % 6 === 5
            ? [p.rowKey, { action: 'SKIP' }]
            : [p.rowKey, { action: 'IMPORT_AS_EN_TRAMITE' }],
      ),
    );

    const commitRes = await call(
      'POST',
      '/api/v1/importer/commit',
      {
        fileName: 'PILOTO.xlsx',
        fileBase64,
        duplicateDecisions,
        rucResolutions,
        dniFixConfirmations: { 'PRINCIPAL:17:dni_titular': true },
      },
      adminToken,
    );
    expect(performance.now() - t0).toBeLessThan(5000);
    expect(commitRes.status).toBe(201);
    expect(commitRes.data.commentsRescued).toBe(60);

    const db = server.db;
    expect(
      (
        db
          .prepare("SELECT COUNT(*) AS n FROM client_notes WHERE note_type = 'EXCEL_COMMENT'")
          .get() as { n: number }
      ).n,
    ).toBe(60);
    expect(
      (
        db
          .prepare(
            "SELECT COUNT(*) AS n FROM clients WHERE telefono LIKE '%#REF!%' OR telefono LIKE '%#VALUE!%'",
          )
          .get() as { n: number }
      ).n,
    ).toBe(0);
    expect(
      db
        .prepare(
          'SELECT es_prico, fraccionamiento_info, sire_afecto, sire_afecto_desde, acreditacion_mype_fecha, pdt_710_estado, renta_anual_monto, beneficiario_final, plame_mode FROM clients WHERE razon_social = ?',
        )
        .get('EMPRESA PILOTO 0 SAC'),
    ).toMatchObject({
      es_prico: 1,
      fraccionamiento_info: '123-2025',
      sire_afecto: 1,
      sire_afecto_desde: '2025-03-01',
      acreditacion_mype_fecha: '2024-05-15',
      pdt_710_estado: 'PRESENTADO',
      renta_anual_monto: 14500.5,
      beneficiario_final: 1,
      plame_mode: 'PLAME_AFP',
    });
    expect(
      db
        .prepare(
          "SELECT lifecycle_status, posible_retorno FROM clients WHERE razon_social = 'EMPRESA BAJA 15 EIRL'",
        )
        .get(),
    ).toEqual({ lifecycle_status: 'SUSPENDIDO_TEMPORAL', posible_retorno: 1 });
    expect(
      (
        db
          .prepare("SELECT dni_titular FROM clients WHERE razon_social = 'EMPRESA PILOTO 12 SAC'")
          .get() as { dni_titular: string }
      ).dni_titular,
    ).toBe('07654321');
    expect(
      (
        db
          .prepare(
            "SELECT t.name FROM client_tags t JOIN client_tag_links l ON l.tag_id=t.id JOIN clients c ON c.id=l.client_id WHERE c.razon_social='EMPRESA PILOTO 0 SAC'",
          )
          .get() as { name: string }
      ).name,
    ).toBe('OMNILIFE');

    const vRow = db
      .prepare(
        "SELECT v.id, v.client_id, v.username_plain FROM vault_entries v JOIN clients c ON c.id=v.client_id WHERE c.razon_social='EMPRESA PILOTO 4 SAC' AND v.portal_code='SUNAT_SOL'",
      )
      .get() as { id: string; client_id: string; username_plain: string };
    expect(vRow.username_plain).toBe('USR_SOL_4');
    const rev = await call(
      'POST',
      `/api/v1/vault/client/${vRow.client_id}/reveal`,
      { vaultEntryId: vRow.id },
      adminToken,
    );
    expect(rev.status).toBe(200);
    expect(rev.data.secretPlain).toBe('Secreto_ 4');
    expect(
      (
        db
          .prepare("SELECT COUNT(*) AS n FROM vault_entries WHERE username_plain LIKE '%#REF!%'")
          .get() as { n: number }
      ).n,
    ).toBe(0);
    expect(
      db
        .prepare('SELECT trigger_mode, status FROM backup_history WHERE id = ?')
        .get(String(commitRes.data.preImportBackupId)),
    ).toEqual({ trigger_mode: 'PRE_IMPORT', status: 'EXITOSO' });
    expect(verifyAuditChain(db).valid).toBe(true);
  });

  it('resuelve colision SENSICO vs SUNAT_SOL, headerOverrides en filas 9-10, muestra > fila 10 con •••••• y sampleNames por color', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('PRINCIPAL');
    for (let r = 1; r <= 8; r++) ws.addRow([`CARATULA FILA ${r}`]);
    ws.addRow(['RUC', 'RAZON SOCIAL', 'CLAVE', 'CLAVE', 'CLAVE', 'CLAVE LIBRE']);
    ws.addRow(['', '', 'SOL', 'SENSICO', 'OTRO PORTAL', 'OBSERVACION EXTRA']);
    ws.mergeCells('C9:E9');

    for (let r = 11; r <= 26; r++) {
      const row = ws.addRow([
        validRuc(700 + r),
        `CONSTRUCTORA ${r} SAC`,
        r === 11 ? 'SecSol_11' : '',
        r === 25 ? 'SecSencico_25' : '',
        r === 12 ? 'OtroSecreto_12' : '',
        'Dato no secreto',
      ]);
      if (r === 11 || r === 12) {
        row.eachCell((cell) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
        });
      }
    }
    const buf = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);

    const insp = await inspectExcelWorkbook(buf, 'CLAVES_SOL_2026.xlsx', {
      headerOverrides: { PRINCIPAL: { headerRowIndex: 9, subHeaderRowIndex: 10 } },
    });
    const sheet = insp.sheets[0]!;
    expect(sheet.headerRowIndex).toBe(9);
    expect(sheet.subHeaderRowIndex).toBe(10);
    expect(sheet.dataStartRow).toBe(11);
    expect(sheet.previewRows.length).toBe(15);
    expect(sheet.previewRows[8]?.values.slice(2, 5)).toEqual(['CLAVE', 'CLAVE', 'CLAVE']);

    const solCol = sheet.columns.find((c) => c.columnIndex === 3)!;
    const sencicoCol = sheet.columns.find((c) => c.columnIndex === 4)!;
    const otherCol = sheet.columns.find((c) => c.columnIndex === 5)!;
    expect(solCol.target).toBe('vault:SUNAT_SOL:secret');
    expect(sencicoCol.target).toBe('vault:SENCICO:secret');
    expect(otherCol.target).toBe('custom:clave_otro_portal');
    expect(solCol.sampleValue).toBe('••••••');
    expect(sencicoCol.sampleValue).toBe('••••••');
    expect(otherCol.sampleValue).toBe('••••••');
    expect(JSON.stringify(sheet)).not.toContain('SecSol_11');
    expect(JSON.stringify(sheet)).not.toContain('SecSencico_25');
    expect(JSON.stringify(sheet)).not.toContain('OtroSecreto_12');
    expect(sheet.previewRows[10]?.values[2]).toBe('••••••');
    expect(sheet.colorPalette[0]?.sampleNames).toEqual([
      'CONSTRUCTORA 11 SAC',
      'CONSTRUCTORA 12 SAC',
    ]);
  });
});
