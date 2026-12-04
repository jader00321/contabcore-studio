import crypto from 'node:crypto';
import { computeRucCheckDigit } from '@contabcore/shared';
import Database from 'better-sqlite3';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildImportDryRunPlan } from '../../apps/desktop/src/server/importer/duplicates-resolver';
import {
  inspectLoadedWorkbook,
  loadWorkbookSafe,
} from '../../apps/desktop/src/server/importer/excel-inspector';
import { runForensicSanitization } from '../../apps/desktop/src/server/importer/forensic-sanitizer';

const validRuc = (seed: number) =>
  `${2030000000 + seed}${computeRucCheckDigit(String(2030000000 + seed))}`;

const paintYellow = (row: ExcelJS.Row) =>
  row.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
  });

async function inspectAndSanitize(wb: ExcelJS.Workbook) {
  const buf = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const loaded = await loadWorkbookSafe(buf);
  const inspection = inspectLoadedWorkbook(loaded, 'CLAVES_SOL_2026.xlsx', sha);
  const sanitized = runForensicSanitization(loaded, inspection);
  return { inspection, sanitized };
}

describe('UAT-07A Motor Forense Universal (Desempate BN, 1. Resumen, Sub-tablas, Solo-Titulo y Limpieza)', () => {
  it('desempata DNI+CLAVE contiguo a DETRACC. BCO. NACION hacia DETRACCIONES_BN, tolera repetidas vacias/decimales y mapea 1. Resumen', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('CLAVE 26');
    ws.addRow(
      'ITEM|RUC|RAZON SOCIAL|DNI|USUARIO|CLAVE|ACREDIT.MYPE|PDT 710|RENTA ANUAL|BENEFICIARIO FINAL|FRACC|SIRE|CTAS CTES|DETRACC. BCO. NACION|DNI|CLAVE|CLAVE|RENTA ANUAL|FECHA INICIO'.split(
        '|',
      ),
    );
    ws.addRow('|||||||||||AFECTO|Y/O AHORROS|N° DE CTA|||||'.split('|'));

    paintYellow(
      ws.addRow([
        1,
        validRuc(11),
        'COMERCIAL ANDINA SAC',
        '40112233',
        'SOL_ANDINA',
        'ClaveSol_11',
        '2024-05-15',
        'OK',
        '14500.50',
        'OK',
        'Res. 012-2026',
        new Date(Date.UTC(1899, 11, 30, 0, 0, 0)),
        'BCP 191-000111',
        '00-631-009988',
        '40112233',
        'ClaveBn_11',
        '',
        '552.24',
        'CLAVE OSCE 998877 / PGTA SECTA mascota',
      ]),
    );
    const r2 = ws.addRow(
      `2|${validRuc(12)}|SERVICIOS LIMA EIRL|41223344|SOL_LIMA|ClaveSol_12||SUSP.TEMPORAL 11.06.26|552.24|NO|-|2025-03-01|BBVA 0011-222|00-631-001122|41223344|ClaveBn_12||980.40|2022-08-10`.split(
        '|',
      ),
    );
    r2.getCell(3).note = 'Comentario oculto preservado';

    for (let e = 0; e < 5; e++) ws.addRow([]).getCell(1).border = { top: { style: 'thin' } };

    const { inspection, sanitized } = await inspectAndSanitize(wb);
    const sheet = inspection.sheets[0]!;
    expect(sheet.dataRowCount).toBe(2);
    expect(sheet.totalRows).toBeGreaterThanOrEqual(7);

    const byIdx = new Map(sheet.columns.map((c) => [c.columnIndex, c]));
    expect(byIdx.get(4)).toMatchObject({ columnLetter: 'D', target: 'dni_titular' });
    expect(byIdx.get(6)?.target).toBe('vault:SUNAT_SOL:secret');
    expect(byIdx.get(7)?.target).toBe('acreditacion_mype_fecha');
    expect(byIdx.get(8)?.target).toBe('pdt_710_estado');
    expect(byIdx.get(9)?.target).toBe('renta_anual_monto');
    expect(byIdx.get(10)?.target).toBe('beneficiario_final');
    expect(byIdx.get(11)?.target).toBe('fraccionamiento_info');
    expect(byIdx.get(12)?.target).toBe('sire_afecto');
    expect(byIdx.get(13)?.target).toBe('cuentas_bancarias');
    expect(byIdx.get(14)?.target).toBe('custom:cuenta_detracciones_bn');
    expect(byIdx.get(15)).toMatchObject({
      columnLetter: 'O',
      target: 'vault:DETRACCIONES_BN:username',
    });
    expect(byIdx.get(16)).toMatchObject({
      columnLetter: 'P',
      target: 'vault:DETRACCIONES_BN:secret',
    });
    expect(byIdx.get(17)?.target).toBe('ignore');
    expect(byIdx.get(18)?.target).toMatch(/^custom:renta_anual/);
    expect(byIdx.get(18)?.customFieldType).toBe('NUMBER');
    expect(byIdx.get(19)?.sampleValue).toBe('••••••');
    expect(byIdx.get(12)?.sampleValue).toBe('2025-03-01');
    expect(JSON.stringify(inspection)).not.toContain('998877');
    expect(JSON.stringify(inspection)).not.toContain('1899-12-30');

    expect(sanitized.rows).toHaveLength(2);
    const s1 = sanitized.rows[0]!;
    expect(s1).toMatchObject({
      acreditacionMypeFecha: '2024-05-15',
      pdt710Estado: 'PRESENTADO',
      rentaAnualMonto: 14500.5,
      beneficiarioFinal: true,
      fraccionamientoInfo: 'Res. 012-2026',
      sireAfecto: false,
      sireAfectoDesde: null,
      fechaInicio: null,
      cuentasBancarias: 'BCP 191-000111',
    });
    expect(s1.vaultItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          portalCode: 'SUNAT_SOL',
          usernamePlain: 'SOL_ANDINA',
          plaintextSecret: 'ClaveSol_11',
        }),
        expect.objectContaining({
          portalCode: 'DETRACCIONES_BN',
          usernamePlain: '40112233',
          plaintextSecret: 'ClaveBn_11',
        }),
      ]),
    );
    expect(
      s1.notes.some((n) => n.noteType === 'OPERATIONAL' && n.content.includes('CLAVE OSCE')),
    ).toBe(true);

    const s2 = sanitized.rows[1]!;
    expect(s2).toMatchObject({
      pdt710Estado: 'NO_APLICA',
      sireAfecto: true,
      sireAfectoDesde: '2025-03-01',
      fechaInicio: '2022-08-10',
    });
    expect(
      s2.notes.some((n) => n.noteType === 'OPERATIONAL' && n.content === 'SUSP.TEMPORAL 11.06.26'),
    ).toBe(true);
    expect(
      s2.notes.some(
        (n) => n.noteType === 'EXCEL_COMMENT' && n.content === 'Comentario oculto preservado',
      ),
    ).toBe(true);
  });

  it('detecta sub-tablas con cabeceras repetidas desplazadas (rescate hibrido), omite separadores solo-titulo (incl. DE BAJA con ITEM) y expone rawRucValue', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('EN TRAMITE');
    const pipe = (s: string) => s.split('|');
    ws.addRow(
      pipe('ITEM|RUC|ULTIMO DIGITO|RAZON SOCIAL|DNI|USUARIO|CLAVE|COL_8|AFP NET > USUARIO'),
    );
    ws.addRow(pipe('1|103879432||INVERSIONES UNO SAC|40111222|USR_1|PassOrig_1||'));
    ws.addRow(pipe('2|||PARA BALANCE 2017|||||'));
    ws.addRow(pipe('ITEM|RAZON SOCIAL|RUC|DNI|USUARIO|||CONTRASEÑA|USUARIO'));
    ws.addRow(pipe(`3|INVERSIONES DOS SAC|${validRuc(31)}|41222333|USR_2|||PassDesplazada_2|`));
    ws.addRow(pipe(`4|INVERSIONES TRES SAC|${validRuc(32)}|42333444|USR_3||PassHibrida_3||`));
    ws.addRow(pipe('ITEM|RUC|ULTIMO DIGITO|RAZON SOCIAL|DNI|USUARIO||CLAVE'));
    ws.addRow(pipe('5|||DE BAJA|||||'));
    ws.addRow(pipe(`6|${validRuc(33)}||EMPRESA DADA DE BAJA SAC|43444555|USR_B||PassBaja`));
    paintYellow(
      ws.addRow(pipe(`7|${validRuc(34)}||EMPRESA AMARILLA TRAMITE SAC|44555666|USR_A||PassAct`)),
    );
    ws.addRow(pipe('8|||TRAMITES PENDIENTE|||||'));
    ws.addRow(pipe('9|2024-08-01||EMPRESA CUATRO EIRL|45666777|USR_4||PassTramite_4|'));

    const wsP = wb.addWorksheet('PRINCIPAL');
    wsP.addRow(['RUC', 'RAZON SOCIAL', 'REGIMEN']);
    wsP.addRow(['', 'DE BAJA', '']);
    wsP.addRow([validRuc(35), 'BAJA SIN COLOR SAC', 'RMT']);
    paintYellow(wsP.addRow([validRuc(36), 'AMARILLA SOBRE BAJA SAC', 'RMT']));

    const { inspection, sanitized } = await inspectAndSanitize(wb);
    const sheet = inspection.sheets[0]!;
    expect(sheet.columns.find((c) => c.columnIndex === 9)?.sampleValue).toBeNull();
    expect(sheet.repeatedHeaderRows).toEqual(expect.arrayContaining([4, 7]));
    expect(sheet.titleOnlySeparatorRows).toEqual(expect.arrayContaining([3, 8, 11]));

    const tramRows = sanitized.rows.filter((r) => r.sheetName === 'EN TRAMITE');
    const byName = new Map(tramRows.map((r) => [r.razonSocial, r]));
    expect(tramRows.map((r) => r.razonSocial)).toEqual([
      'INVERSIONES UNO SAC',
      'INVERSIONES DOS SAC',
      'INVERSIONES TRES SAC',
      'EMPRESA DADA DE BAJA SAC',
      'EMPRESA AMARILLA TRAMITE SAC',
      'EMPRESA CUATRO EIRL',
    ]);
    expect(sanitized.omittedTitleSeparators?.map((t) => t.text)).toEqual([
      'PARA BALANCE 2017',
      'DE BAJA',
      'TRAMITES PENDIENTE',
      'DE BAJA',
    ]);
    expect(byName.get('INVERSIONES DOS SAC')?.vaultItems[0]).toMatchObject({
      portalCode: 'SUNAT_SOL',
      usernamePlain: 'USR_2',
      plaintextSecret: 'PassDesplazada_2',
    });
    expect(byName.get('INVERSIONES TRES SAC')?.vaultItems[0]).toMatchObject({
      portalCode: 'SUNAT_SOL',
      usernamePlain: 'USR_3',
      plaintextSecret: 'PassHibrida_3',
    });
    expect(byName.get('EMPRESA DADA DE BAJA SAC')?.lifecycleStatus).toBe('BAJA_DEFINITIVA');
    expect(byName.get('EMPRESA AMARILLA TRAMITE SAC')?.lifecycleStatus).toBe('EN_TRAMITE');
    expect(byName.get('EMPRESA CUATRO EIRL')?.rawRucValue).toBe('2024-08-01');
    expect(tramRows[0]?.rawRucValue).toBe('103879432');

    const pRows = new Map(
      sanitized.rows.filter((r) => r.sheetName === 'PRINCIPAL').map((r) => [r.razonSocial, r]),
    );
    expect(pRows.get('BAJA SIN COLOR SAC')?.lifecycleStatus).toBe('BAJA_DEFINITIVA');
    expect(pRows.get('AMARILLA SOBRE BAJA SAC')?.lifecycleStatus).toBe('ACTIVO');

    const memDb = new Database(':memory:');
    memDb.exec(
      'CREATE TABLE clients (id TEXT PRIMARY KEY, ruc TEXT, razon_social TEXT, dni_titular TEXT, lifecycle_status TEXT, posible_retorno INTEGER, regimen TEXT, plame_mode TEXT, sire_afecto INTEGER, es_prico INTEGER, direccion TEXT, telefono TEXT); CREATE TABLE vault_entries (client_id TEXT, portal_code TEXT, username_plain TEXT, secret_ciphertext BLOB); CREATE TABLE client_tags (id TEXT, name TEXT); CREATE TABLE client_tag_links (client_id TEXT, tag_id TEXT);',
    );
    const plan = buildImportDryRunPlan(memDb, sanitized);
    memDb.close();
    expect(plan.report.omittedTitleSeparators).toHaveLength(4);
    expect(plan.report.pendingRucRows.map((p) => p.rawRucValue)).toEqual([
      '103879432',
      '2024-08-01',
    ]);
  });

  it('UAT-11A mapea BENEFICIARIO > FINAL (95%), no enmascara sub-cabecera repetida en fila 15 y genera rowSnippet seguro', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('EN TRAMITE');
    ws.addRow(['ITEM', 'RUC', 'RAZON SOCIAL', 'BENEFICIARIO', 'OBSERVACIONES', 'SUNAT SOL', '']);
    ws.addRow(['', '', '', 'FINAL', '', 'USUARIO', 'CLAVE']);
    ws.mergeCells('F1:G1');

    for (let r = 3; r <= 12; r++) {
      if (r === 8) {
        ws.addRow([
          r,
          '10999',
          '',
          '',
          'Regularizar expediente municipal en Ventanilla',
          'SOL_SIN_NOM',
          'SecretoMuyPrivado88',
        ]);
      } else if (r === 9) {
        ws.addRow([r, '', '', '', 'CLAVE SOL Secreta 999888', '', '']);
      } else {
        ws.addRow([
          r,
          validRuc(500 + r),
          `CONTRIBUYENTE ${r} SAC`,
          'SI',
          'Regimen MYPE activo',
          `USR_${r}`,
          `ClaveSecreta_${r}`,
        ]);
      }
    }
    // Fila 13 y 14 de relleno, fila 15 sub-encabezado repetido con literal CONTRASEÑA
    ws.addRow([11, validRuc(511), 'CONTRIBUYENTE 11 SAC', 'NO', 'Ok', 'USR_11', 'ClaveSecreta_11']);
    ws.addRow([12, validRuc(512), 'CONTRIBUYENTE 12 SAC', 'SI', 'Ok', 'USR_12', 'ClaveSecreta_12']);
    ws.addRow([
      'ITEM',
      'RUC',
      'RAZON SOCIAL',
      'BENEFICIARIO',
      'OBSERVACIONES',
      'USUARIO',
      'CONTRASEÑA',
    ]);
    ws.addRow([
      13,
      validRuc(513),
      'CONTRIBUYENTE 13 SAC',
      'SI',
      'Nuevo bloque',
      'USR_13',
      'ClaveBloque2',
    ]);

    const { inspection, sanitized } = await inspectAndSanitize(wb);
    const sheet = inspection.sheets[0]!;
    const benefCol = sheet.columns.find((c) => c.columnIndex === 4)!;
    expect(benefCol.rawHeader).toBe('BENEFICIARIO > FINAL');
    expect(benefCol.target).toBe('beneficiario_final');
    expect(benefCol.confidence).toBe(0.95);

    expect(sheet.repeatedHeaderRows).toContain(15);
    const row15 = sheet.previewRows.find((p) => p.rowNumber === 15)!;
    expect(row15.isSubHeaderRow).toBe(true);
    expect(row15.values).toEqual([
      'ITEM',
      'RUC',
      'RAZON SOCIAL',
      'BENEFICIARIO',
      'OBSERVACIONES',
      'USUARIO',
      'CONTRASEÑA',
    ]);
    const row13 = sheet.previewRows.find((p) => p.rowNumber === 13)!;
    expect(row13.isSubHeaderRow).toBeUndefined();
    expect(row13.values[6]).toBe('••••••');

    const memDb = new Database(':memory:');
    memDb.exec(
      'CREATE TABLE clients (id TEXT PRIMARY KEY, ruc TEXT, razon_social TEXT, dni_titular TEXT, lifecycle_status TEXT, posible_retorno INTEGER, regimen TEXT, plame_mode TEXT, sire_afecto INTEGER, es_prico INTEGER, direccion TEXT, telefono TEXT); CREATE TABLE vault_entries (client_id TEXT, portal_code TEXT, username_plain TEXT, secret_ciphertext BLOB); CREATE TABLE client_tags (id TEXT, name TEXT); CREATE TABLE client_tag_links (client_id TEXT, tag_id TEXT);',
    );
    const plan = buildImportDryRunPlan(memDb, sanitized);
    memDb.close();

    const firstRow = sanitized.rows.find((r) => r.rowNumber === 3)!;
    expect(firstRow.beneficiarioFinal).toBe(true);

    const row8 = plan.report.pendingRucRows.find((p) => p.rowNumber === 8)!;
    expect(row8.razonSocial).toBe('CONTRIBUYENTE SIN NOMBRE (EN TRAMITE:8)');
    expect(row8.rowSnippet).toContain('Regularizar expediente municipal');
    expect(row8.rowSnippet?.length ?? 0).toBeLessThanOrEqual(90);
    expect(row8.rowSnippet).not.toContain('SecretoMuyPrivado88');
    expect(row8.rowSnippet).not.toContain('SOL_SIN_NOM');

    expect(JSON.stringify(plan.report)).not.toContain('ClaveSecreta_');
    expect(JSON.stringify(plan.report)).not.toContain('999888');
  });
});
