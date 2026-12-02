import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import { computeRucCheckDigit } from '@contabcore/shared';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';
import { readLocalExcelSource } from '../../apps/desktop/src/main/importer/local-excel-ipc';
import { createPinnedHttpsAgent } from '../../apps/desktop/src/main/security/tls-pinning-agent';
import { createEmbeddedServer, type EmbeddedServerHandle } from '../../apps/desktop/src/server';
import { verifyAuditChain } from '../../apps/desktop/src/server/audit/audit-service';
import type { AuthenticatedActor } from '../../apps/desktop/src/server/auth/auth-middleware';
import { buildImportDryRunPlan } from '../../apps/desktop/src/server/importer/duplicates-resolver';
import {
  inspectLoadedWorkbook,
  loadWorkbookSafe,
} from '../../apps/desktop/src/server/importer/excel-inspector';
import { runForensicSanitization } from '../../apps/desktop/src/server/importer/forensic-sanitizer';
import {
  commitExcelImport,
  ImportCommitError,
} from '../../apps/desktop/src/server/importer/import-committer';
import { createTempWorkspace, type TempWorkspaceHandle } from '../helpers/temp-workspace';

const validRuc = (seed: number) =>
  `${2020000000 + seed}${computeRucCheckDigit(String(2020000000 + seed))}`;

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

describe('F1-S4 Consola Duplicados, Upsert, .xls OLE2, Templates, PRE_IMPORT y Rollback', () => {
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

  async function bootServer(prefix: string) {
    const ws = createTempWorkspace(prefix);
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
    const pubKey = crypto
      .generateKeyPairSync('ed25519')
      .publicKey.export({ format: 'der', type: 'spki' }) as Buffer;
    const post = (p: string, b?: unknown, t?: string) => apiJson(agent, baseUrl, 'POST', p, b, t);
    const del = (p: string, t?: string) => apiJson(agent, baseUrl, 'DELETE', p, undefined, t);
    const boot = await post('/api/v1/studio/bootstrap', {
      studioName: 'Estudio Upsert Test S.A.C.',
      studioRuc: '20100070970',
      downloadsRootPath: ws.resolvePath('Carpeta_Estudio'),
      admin: { username: 'admin', fullName: 'Admin', password: 'SuperPass#2026', pin: '246810' },
      serverDevice: {
        deviceId: 'srv-upsert-01',
        deviceName: 'Srv',
        publicKeyEd25519: pubKey.toString('base64'),
      },
    });
    expect(boot.status).toBe(201);
    const tok = (boot.data.session as { token: string }).token;
    return { ws, server, post, del, token: tok, userId: String(boot.data.userId) };
  }

  it('detecta binario legado .xls (D0 CF 11 E0) en API y en lector IPC local sin corromper ni copiar', async () => {
    const { ws, post, token } = await bootServer('importer-xls-');
    const ole = Buffer.concat([
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
      Buffer.alloc(128, 0),
    ]);
    const xlsPath = ws.resolvePath('legacy_book.xls');
    fs.writeFileSync(xlsPath, ole);

    const ipc = readLocalExcelSource(xlsPath);
    expect(ipc.ok).toBe(false);
    if (!ipc.ok) {
      expect(ipc.error).toBe('LEGACY_XLS_DETECTED');
      expect(ipc.conversionGuide.length).toBeGreaterThanOrEqual(2);
    }
    const inspect = await post(
      '/api/v1/importer/inspect',
      { fileName: 'legacy.xls', fileBase64: ole.toString('base64') },
      token,
    );
    expect(inspect.status).toBe(422);
    expect(inspect.data.error).toBe('LEGACY_XLS_DETECTED');
  });

  it('resuelve CONSERVAR_A, FUSIONAR_INTELIGENTE (SOL+AFPnet+notas), UPSERT, plantillas custom y PRE_IMPORT', async () => {
    const { server, post, del, token } = await bootServer('importer-dup-');
    const [rucA, rucFus, rucOmit, rucDb] = [validRuc(11), validRuc(12), validRuc(13), validRuc(14)];
    const exClient = await post(
      '/api/v1/clients',
      {
        ruc: rucDb,
        razonSocial: 'CLIENTE EXISTENTE BASE SAC',
        lifecycleStatus: 'EN_TRAMITE',
        regimen: 'RE',
        plameMode: 'NO',
        sireAfecto: false,
        esPrico: false,
      },
      token,
    );
    expect(exClient.status).toBe(201);
    const colRule = (i: number, h: string, t: string, label?: string) => ({
      columnIndex: i,
      rawHeader: h,
      normalizedHeader: h,
      target: t,
      confidence: 1,
      ...(label ? { customFieldLabel: label, customFieldType: 'NUMBER' } : {}),
    });
    const tplRes = await post(
      '/api/v1/importer/templates',
      {
        name: 'Plantilla Estudio Externo MYPE',
        sheetRules: { EXTERNO: { profile: 'ESTUDIO_EXTERNO', useColorRules: true } },
        columnMappings: {
          EXTERNO: [
            colRule(1, 'RUC', 'ruc'),
            colRule(2, 'RAZON SOCIAL', 'razon_social'),
            colRule(3, 'MONTO', 'custom:honorario_mensual', 'Honorario'),
          ],
        },
      },
      token,
    );
    expect(tplRes.status).toBe(201);
    const templateId = String(tplRes.data.id);

    const wb = new ExcelJS.Workbook();
    const wsP = wb.addWorksheet('PRINCIPAL');
    const hdrs =
      'RUC|RAZON SOCIAL|REGIMEN|SUNAT SOL > USUARIO|SUNAT SOL > CLAVE|AFP NET > USUARIO|AFP NET > CLAVE|TELEFONO|OBSERVACIONES';
    wsP.addRow(hdrs.split('|'));
    wsP
      .addRow(`${rucA}|CONSERVAR A PRIMERO SAC|RG|SOL_A1|PassA1|||999000111|`.split('|'))
      .getCell(2).note = 'Nota A';
    wsP.addRow(`${rucA}|CONSERVAR A SEGUNDO SAC|RMT|SOL_A2|PassA2|||999000222|`.split('|'));
    wsP
      .addRow(`${rucFus}|EMPRESA FUSIONADA TRAMITE|SIN_REGIMEN|SOL_FUS|PassSolFus||||`.split('|'))
      .getCell(2).note = 'Comentario SOL';
    const rF2 = wsP.addRow(
      `${rucFus}|EMPRESA FUSIONADA ACTIVA SAC|RMT|||AFP_FUS|PassAfpFus|988777666|OMNILIFE, PLAME + AFP`.split(
        '|',
      ),
    );
    rF2.getCell(4).note = { texts: [{ text: 'Comentario AFP' }] };
    rF2.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
    });
    wsP.addRow(`${rucOmit}|OMITIR 1|RUS|U1|P1||||`.split('|'));
    wsP.addRow(`${rucOmit}|OMITIR 2|RUS|U2|P2||||`.split('|'));
    wsP.addRow(
      `${rucDb}|CLIENTE EXISTENTE BASE SAC|RG|SOL_UPD|PassUpd|||955444333|PRICO`.split('|'),
    );

    const b64 = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer).toString('base64');
    const dry = await post(
      '/api/v1/importer/dry-run',
      { fileName: 'dup.xlsx', fileBase64: b64 },
      token,
    );
    expect(dry.status).toBe(200);
    expect(dry.data.canCommit).toBe(false);
    const groups = dry.data.duplicateGroups as Array<{ groupKey: string; diffFields: unknown[] }>;
    expect(groups.length).toBe(4);
    expect(
      groups.find((g) => g.groupKey === `RUC:${rucFus}`)?.diffFields.length,
    ).toBeGreaterThanOrEqual(2);

    const commitRes = await post(
      '/api/v1/importer/commit',
      {
        fileName: 'dup.xlsx',
        fileBase64: b64,
        duplicateDecisions: {
          [`RUC:${rucA}`]: { action: 'CONSERVAR_A' },
          [`RUC:${rucFus}`]: { action: 'FUSIONAR_INTELIGENTE' },
          [`RUC:${rucOmit}`]: { action: 'OMITIR_AMBAS' },
          [`RUC:${rucDb}`]: { action: 'UPSERT_ACTUALIZAR_EXISTENTE' },
        },
      },
      token,
    );
    expect(commitRes.status).toBe(201);

    const db = server.db;
    expect(
      db.prepare('SELECT razon_social, telefono FROM clients WHERE ruc = ?').get(rucA),
    ).toEqual({
      razon_social: 'CONSERVAR A PRIMERO SAC',
      telefono: '999000111',
    });
    expect(db.prepare('SELECT id FROM clients WHERE ruc = ?').get(rucOmit)).toBeUndefined();
    const fus = db
      .prepare('SELECT id, lifecycle_status, plame_mode FROM clients WHERE ruc = ?')
      .get(rucFus) as { id: string; lifecycle_status: string; plame_mode: string };
    expect(fus).toMatchObject({ lifecycle_status: 'ACTIVO', plame_mode: 'PLAME_AFP' });
    expect(
      (
        db
          .prepare('SELECT portal_code FROM vault_entries WHERE client_id = ? ORDER BY portal_code')
          .all(fus.id) as Array<{ portal_code: string }>
      ).map((p) => p.portal_code),
    ).toEqual(['AFPNET', 'SUNAT_SOL']);
    expect(
      (
        db
          .prepare(
            "SELECT COUNT(*) AS n FROM client_notes WHERE client_id = ? AND note_type = 'EXCEL_COMMENT'",
          )
          .get(fus.id) as { n: number }
      ).n,
    ).toBe(2);
    expect(
      db
        .prepare('SELECT lifecycle_status, regimen, es_prico, telefono FROM clients WHERE id = ?')
        .get(String(exClient.data.id)),
    ).toEqual({ lifecycle_status: 'ACTIVO', regimen: 'RG', es_prico: 1, telefono: '955444333' });

    const wbExt = new ExcelJS.Workbook();
    const wsExt = wbExt.addWorksheet('EXTERNO');
    wsExt.addRow(['RUC', 'RAZON SOCIAL', 'MONTO HONORARIO']);
    const rucExt = validRuc(50);
    wsExt.addRow([rucExt, 'EXTERNO SAC', '1850']);
    const extB64 = Buffer.from((await wbExt.xlsx.writeBuffer()) as ArrayBuffer).toString('base64');
    expect(
      (
        await post(
          '/api/v1/importer/commit',
          { fileName: 'ext.xlsx', fileBase64: extB64, templateId },
          token,
        )
      ).status,
    ).toBe(201);
    const cvSql =
      'SELECT cv.value_text FROM client_custom_values cv JOIN custom_field_defs cd ON cd.id=cv.field_def_id JOIN clients c ON c.id=cv.client_id WHERE c.ruc=? AND cd.field_key=?';
    expect(
      (db.prepare(cvSql).get(rucExt, 'honorario_mensual') as { value_text: string }).value_text,
    ).toBe('1850');

    expect((await del(`/api/v1/importer/templates/${templateId}`, token)).status).toBe(409);
    const t2 = await post(
      '/api/v1/importer/templates',
      {
        name: 'Temp',
        sheetRules: { X: { profile: 'PRINCIPAL_ACTIVOS_BAJA' } },
        columnMappings: { X: [] },
      },
      token,
    );
    expect((await del(`/api/v1/importer/templates/${String(t2.data.id)}`, token)).status).toBe(200);
  });

  it('aborta si falla backup PRE_IMPORT (RN-18) y ejecuta ROLLBACK total ante fallo en la fila final', async () => {
    const { ws, server, userId } = await bootServer('importer-rollback-');
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('PRINCIPAL');
    sheet.addRow(['RUC', 'RAZON SOCIAL', 'REGIMEN', 'SUNAT SOL > USUARIO', 'SUNAT SOL > CLAVE']);
    for (let i = 0; i < 15; i++) {
      sheet.addRow([
        validRuc(200 + i),
        `ROLLBACK EMPRESA ${i} SAC`,
        'RMT',
        `RUSER_${i}`,
        `RPass_${i}`,
      ]);
    }
    const buf = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    const loaded = await loadWorkbookSafe(buf);
    const plan = buildImportDryRunPlan(
      server.db,
      runForensicSanitization(loaded, inspectLoadedWorkbook(loaded, 'rb.xlsx', sha)),
    );
    const actor: AuthenticatedActor = {
      sessionId: 'sess-rb',
      userId,
      username: 'admin',
      fullName: 'Admin',
      role: 'SUPERADMIN',
      canViewSecretsDirect: true,
      secretScope: 'GLOBAL',
      offlineCachePolicy: 'FULL_READONLY',
      pairedDeviceId: 'pd-upsert-01',
      deviceId: 'srv-upsert-01',
      nodeRole: 'SERVER_MAIN',
      transportMode: 'LOCAL_SERVER',
    };

    await expect(
      commitExcelImport(server.db, crypto.randomBytes(32), actor, plan, {
        sourceFilename: 'rb.xlsx',
        sourceSha256: sha,
        backupDir: ws.resolvePath('backups'),
        preImportBackupHook: async () => {
          throw new Error('DISCO_LLENO_SIMULADO');
        },
      }),
    ).rejects.toBeInstanceOf(ImportCommitError);
    expect((server.db.prepare('SELECT COUNT(*) AS n FROM clients').get() as { n: number }).n).toBe(
      0,
    );

    await expect(
      commitExcelImport(server.db, crypto.randomBytes(32), actor, plan, {
        sourceFilename: 'rb.xlsx',
        sourceSha256: sha,
        backupDir: ws.resolvePath('backups'),
        onRowPersisted: (idx) => {
          if (idx === plan.operations.length - 1) throw new Error('FALLO_ULTIMA_FILA_SIMULADO');
        },
      }),
    ).rejects.toThrow('FALLO_ULTIMA_FILA_SIMULADO');

    expect((server.db.prepare('SELECT COUNT(*) AS n FROM clients').get() as { n: number }).n).toBe(
      0,
    );
    expect(
      (server.db.prepare('SELECT COUNT(*) AS n FROM vault_entries').get() as { n: number }).n,
    ).toBe(0);
    expect(
      (server.db.prepare('SELECT COUNT(*) AS n FROM client_notes').get() as { n: number }).n,
    ).toBe(0);
    const failed = server.db
      .prepare(
        "SELECT status, created_count, pre_import_backup_id FROM import_batches WHERE status='FAILED' ORDER BY executed_at DESC LIMIT 1",
      )
      .get() as { status: string; created_count: number; pre_import_backup_id: string };
    expect(failed.status).toBe('FAILED');
    expect(failed.created_count).toBe(0);
    expect(failed.pre_import_backup_id).toBeTruthy();
    expect(verifyAuditChain(server.db).valid).toBe(true);
  });

  it('propaga headerOverrides, colorActions y extraDividerRule en /inspect, /dry-run y /commit', async () => {
    const { server, post, token } = await bootServer('importer-overrides-');
    const wb = new ExcelJS.Workbook();
    const sh = wb.addWorksheet('CARTERA');
    sh.addRow(['TITULO DEL ESTUDIO']);
    sh.addRow(['SUBTITULO 2026']);
    sh.addRow(['BANNER', '', '']);
    sh.addRow(['RUC', 'RAZON SOCIAL', 'REGIMEN']);
    const r5 = sh.addRow([validRuc(401), 'EMPRESA COLOR EN TRAMITE SAC', 'RMT']);
    r5.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDDEEFF' } };
    });
    sh.addRow(['CARTERA HISTORICA PAUSA', '', '']);
    sh.addRow([validRuc(402), 'EMPRESA DIVISOR EXTRA EIRL', 'RER']);

    const b64 = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer).toString('base64');
    const reinsp = await post(
      '/api/v1/importer/inspect',
      {
        fileName: 'desplazada.xlsx',
        fileBase64: b64,
        headerOverrides: { CARTERA: { headerRowIndex: 4, subHeaderRowIndex: null } },
      },
      token,
    );
    expect(reinsp.status).toBe(200);
    const inspSheets = reinsp.data.sheets as Array<{ headerRowIndex: number; columns: unknown[] }>;
    expect(inspSheets[0]?.headerRowIndex).toBe(4);

    const payload = {
      fileName: 'desplazada.xlsx',
      fileBase64: b64,
      sheetConfigs: [
        {
          sheetName: 'CARTERA',
          headerRowIndex: 4,
          subHeaderRowIndex: null,
          colorActions: { '#DDEEFF': 'EN_TRAMITE' },
          extraDividerRule: { text: 'CARTERA HISTORICA PAUSA', targetStatus: 'BAJA_OFICIO' },
        },
      ],
    };
    const dry = await post('/api/v1/importer/dry-run', payload, token);
    expect(dry.status).toBe(200);
    expect((dry.data.metrics as { newClientsCount: number }).newClientsCount).toBe(2);
    const commit = await post('/api/v1/importer/commit', payload, token);
    expect(commit.status).toBe(201);

    const rows = server.db
      .prepare('SELECT razon_social, lifecycle_status FROM clients ORDER BY razon_social')
      .all() as Array<{ razon_social: string; lifecycle_status: string }>;
    expect(rows).toEqual([
      { razon_social: 'EMPRESA COLOR EN TRAMITE SAC', lifecycle_status: 'EN_TRAMITE' },
      { razon_social: 'EMPRESA DIVISOR EXTRA EIRL', lifecycle_status: 'BAJA_OFICIO' },
    ]);
  });

  it('UAT-07A: Fusionar Inteligente combina boveda campo-por-campo sin perder usuario (intra-archivo y UPSERT)', async () => {
    const { server, post, token } = await bootServer('importer-vault-merge-');
    const rucIntra = validRuc(601);
    const rucUpsert = validRuc(602);

    // Paso 1: primer lote Excel crea cliente existente con usuario '45481427' y clave vacia
    const seedWb = new ExcelJS.Workbook();
    const seedWs = seedWb.addWorksheet('PRINCIPAL');
    seedWs.addRow(['RUC', 'RAZON SOCIAL', 'REGIMEN', 'SUNAT SOL > USUARIO', 'SUNAT SOL > CLAVE']);
    seedWs.addRow([rucUpsert, 'EXISTENTE BOVEDA SAC', 'RMT', '45481427', '']);
    const seedB64 = Buffer.from((await seedWb.xlsx.writeBuffer()) as ArrayBuffer).toString(
      'base64',
    );
    const seedCommit = await post(
      '/api/v1/importer/commit',
      { fileName: 'seed_user_only.xlsx', fileBase64: seedB64 },
      token,
    );
    expect(seedCommit.status).toBe(201);

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('PRINCIPAL');
    ws.addRow(['RUC', 'RAZON SOCIAL', 'REGIMEN', 'SUNAT SOL > USUARIO', 'SUNAT SOL > CLAVE']);
    // Intra-archivo: Registro A tiene usuario sin clave; Registro B tiene '-' y clave presente
    ws.addRow([rucIntra, 'FUSION BOVEDA SAC', 'RMT', '45481427', '']);
    ws.addRow([rucIntra, 'FUSION BOVEDA SAC', 'RMT', '-', 'ClaveRealIntra#2026']);
    // UPSERT contra BD: Excel aporta solo clave con usuario vacio ('-')
    ws.addRow([rucUpsert, 'EXISTENTE BOVEDA SAC', 'RMT', '-', 'ClaveRealUpsert#2026']);

    const b64 = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer).toString('base64');
    const commit = await post(
      '/api/v1/importer/commit',
      {
        fileName: 'vault_merge.xlsx',
        fileBase64: b64,
        duplicateDecisions: {
          [`RUC:${rucIntra}`]: { action: 'FUSIONAR_INTELIGENTE' },
          [`RUC:${rucUpsert}`]: { action: 'FUSIONAR_INTELIGENTE' },
        },
      },
      token,
    );
    expect(commit.status).toBe(201);

    for (const [ruc, expectedSecret] of [
      [rucIntra, 'ClaveRealIntra#2026'],
      [rucUpsert, 'ClaveRealUpsert#2026'],
    ] as const) {
      const row = server.db
        .prepare(
          "SELECT v.id, v.client_id, v.username_plain FROM vault_entries v JOIN clients c ON c.id=v.client_id WHERE c.ruc=? AND v.portal_code='SUNAT_SOL'",
        )
        .get(ruc) as { id: string; client_id: string; username_plain: string | null };
      expect(row.username_plain).toBe('45481427');
      const rev = await post(
        `/api/v1/vault/client/${row.client_id}/reveal`,
        { vaultEntryId: row.id },
        token,
      );
      expect(rev.status).toBe(200);
      expect(rev.data.secretPlain).toBe(expectedSecret);
    }
  });
});
