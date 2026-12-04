import crypto from 'node:crypto';
import { sanitizeInvisibleSpaces } from '@contabcore/shared';
import ExcelJS from 'exceljs';
import { resolveSheetColumnMappings } from './column-mapper';
import {
  detectDividerMarker,
  getRowDominantFill,
  isDigitSeparatorRow,
  normalizeHeaderText,
  readCellTextRaw,
} from './importer-colors';
import {
  containsSensitiveSecretText,
  detectRepeatedSubHeaderAtRow,
  isTitleOnlySeparatorRow,
  isTwoLevelSubHeaderRow,
  readCellPropagatingRowMerge,
  readOwnCellText,
  SUBHEADER_KEYWORDS,
} from './subtable-header-detector';
import type {
  ColorRuleSummary,
  ColumnMappingRule,
  DividerMarkerSummary,
  ExcelBinaryFormat,
  FillColorFamily,
  HeaderOverrideSpec,
  SheetInspectionReport,
  SheetProfile,
  WorkbookInspectionResult,
} from './importer-types';

export * from './importer-types';

export class ExcelInspectorError extends Error {
  readonly code: 'LEGACY_XLS_DETECTED' | 'INVALID_EXCEL_FORMAT' | 'EMPTY_WORKBOOK';
  readonly conversionGuide?: readonly string[];
  constructor(
    code: 'LEGACY_XLS_DETECTED' | 'INVALID_EXCEL_FORMAT' | 'EMPTY_WORKBOOK',
    message: string,
    conversionGuide?: readonly string[],
  ) {
    super(message);
    this.name = 'ExcelInspectorError';
    this.code = code;
    this.conversionGuide = conversionGuide;
  }
}

const OLE2_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const HEADER_KW = [
  'RUC',
  'RAZON',
  'NOMBRE',
  'APELLIDO',
  'USUARIO',
  'CLAVE',
  'SOL',
  'REGIMEN',
  'DIGITO',
  'DNI',
  'CORREO',
  'EMAIL',
  'TELEFONO',
  'DIRECCION',
  'AFP',
  'ONP',
  'DETRACCION',
  'SUNAFIL',
  'RNP',
  'OSCE',
  'SENCICO',
  'ESTADO',
  'OBSERVACION',
  'PLAME',
  'SIRE',
  'PRICO',
  'PDT',
  'MYPE',
];
const GROUP_KW = [
  'AFP',
  'ONP',
  'SUNAT',
  'SOL',
  'CORREO',
  'EMAIL',
  'DETRACCION',
  'BN',
  'BANCO',
  'SUNAFIL',
  'RNP',
  'OSCE',
  'SENCICO',
  'DNI',
];

/** Verifica los primeros bytes del archivo para distinguir OOXML (.xlsx) del binario legado BIFF8 (.xls). */
export function detectExcelBinaryFormat(buffer: Buffer): ExcelBinaryFormat {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(OLE2_MAGIC)) return 'LEGACY_XLS';
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05)
  ) {
    return 'XLSX';
  }
  return 'UNKNOWN';
}

/** Carga segura de un Workbook ExcelJS validando antes firma binaria OOXML y rechazando .xls BIFF8. */
export async function loadWorkbookSafe(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const fmt = detectExcelBinaryFormat(buffer);
  if (fmt === 'LEGACY_XLS') {
    throw new ExcelInspectorError(
      'LEGACY_XLS_DETECTED',
      'Archivo .xls binario antiguo (OLE2 D0 CF 11 E0) detectado. Convierte a .xlsx para preservar colores y comentarios.',
      [
        'Ruta recomendada ($0/mes): LibreOffice Calc (soffice --headless --convert-to xlsx) en carpeta temporal aislada.',
        'Ruta manual en Excel/Calc: Abrir archivo -> Guardar como -> Libro de Excel (*.xlsx).',
      ],
    );
  }
  if (fmt !== 'XLSX') {
    throw new ExcelInspectorError(
      'INVALID_EXCEL_FORMAT',
      'El archivo no tiene firma ZIP/OOXML valida (.xlsx).',
    );
  }
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
  } catch {
    throw new ExcelInspectorError('INVALID_EXCEL_FORMAT', 'No se pudo leer el paquete .xlsx.');
  }
  if (workbook.worksheets.length === 0) {
    throw new ExcelInspectorError('EMPTY_WORKBOOK', 'El libro Excel no contiene hojas.');
  }
  return workbook;
}

function classifySheetProfile(name: string): SheetProfile {
  const norm = normalizeHeaderText(name);
  if (/TRAMITE/.test(norm)) return 'EN_TRAMITE';
  if (/RTA\s*4|4TA|CUARTA/.test(norm)) return 'RTA_4TA';
  if (/PRINCIPAL|CLIENTE|ACTIVO|BASE|CLAVE/.test(norm)) return 'PRINCIPAL_ACTIVOS_BAJA';
  return 'ESTUDIO_EXTERNO';
}

function rowTextForHeader(row: ExcelJS.Row, col: number): string {
  const cell = row.getCell(col);
  if (cell.isMerged && Number(cell.master.row) === Number(cell.row)) {
    return normalizeHeaderText(readCellTextRaw(cell.master));
  }
  return normalizeHeaderText(readCellTextRaw(cell));
}

function isSecretColumnLike(col: ColumnMappingRule): boolean {
  if (col.target.endsWith(':secret')) return true;
  if (col.target !== 'ignore' && !col.target.startsWith('custom:')) return false;
  return /(CLAVE|PASS|CONTRASE[NÑ]A|SECRETO)/i.test(col.normalizedHeader);
}

/** Recorre el rango completo de datos omitiendo cabeceras y separadores para extraer una muestra real no vacia. */
function extractFirstNonEmptySample(
  ws: ExcelJS.Worksheet,
  colIdx: number,
  dataStartRow: number,
  skipRowsSet: Set<number>,
): string | null {
  for (let r = dataStartRow; r <= ws.rowCount; r++) {
    if (skipRowsSet.has(r)) continue;
    const val = sanitizeInvisibleSpaces(readCellTextRaw(ws.getRow(r).getCell(colIdx)));
    if (val) return val;
  }
  return null;
}

function detectHeaderStructure(
  ws: ExcelJS.Worksheet,
  maxCol: number,
  override?: HeaderOverrideSpec,
) {
  let bestRow = 1;
  let subRow: number | null = null;

  if (override) {
    const safeMaxRow = Math.max(ws.rowCount, 1);
    bestRow = Math.min(Math.max(1, Math.floor(override.headerRowIndex)), safeMaxRow);
    subRow =
      override.subHeaderRowIndex !== null &&
      override.subHeaderRowIndex > bestRow &&
      override.subHeaderRowIndex <= safeMaxRow
        ? Math.floor(override.subHeaderRowIndex)
        : null;
  } else {
    const maxScan = Math.min(10, ws.rowCount);
    let bestScore = -1;
    for (let r = 1; r <= maxScan; r++) {
      const row = ws.getRow(r);
      let score = 0;
      let nonEmpty = 0;
      for (let c = 1; c <= maxCol; c++) {
        const txt = rowTextForHeader(row, c);
        if (!txt) continue;
        nonEmpty++;
        if (HEADER_KW.some((k) => txt.includes(k))) score += 2;
        if (SUBHEADER_KEYWORDS.some((k) => txt === k || txt.includes(k))) score += 1;
      }
      if (nonEmpty <= 1 && score < 3) continue;
      if (score > bestScore) {
        bestScore = score;
        bestRow = r;
      }
    }

    const nextRow = bestRow + 1;
    if (isTwoLevelSubHeaderRow(ws, bestRow, nextRow, maxCol)) {
      subRow = nextRow;
    }
    if (subRow === null && bestRow > 1) {
      const prevR = ws.getRow(bestRow - 1);
      const curR = ws.getRow(bestRow);
      let groupHits = 0;
      let curSubHits = 0;
      for (let c = 1; c <= maxCol; c++) {
        const gt = rowTextForHeader(prevR, c);
        const st = rowTextForHeader(curR, c);
        if (gt && GROUP_KW.some((k) => gt.includes(k))) groupHits++;
        if (st && SUBHEADER_KEYWORDS.some((k) => st.includes(k))) curSubHits++;
      }
      if (groupHits >= 1 && curSubHits >= 2) {
        subRow = bestRow;
        bestRow -= 1;
      }
    }
  }

  const topRowObj = ws.getRow(bestRow);
  const subRowObj = subRow ? ws.getRow(subRow) : null;
  const headers: Array<{ columnIndex: number; rawHeader: string; normalizedHeader: string }> = [];
  for (let c = 1; c <= maxCol; c++) {
    const topRaw = readCellPropagatingRowMerge(topRowObj, c, bestRow);
    const subRaw = subRowObj && subRow ? readCellPropagatingRowMerge(subRowObj, c, subRow) : '';
    const rawHeader =
      topRaw && subRaw && normalizeHeaderText(topRaw) !== normalizeHeaderText(subRaw)
        ? `${topRaw} > ${subRaw}`
        : topRaw || subRaw || `COL_${c}`;
    headers.push({ columnIndex: c, rawHeader, normalizedHeader: normalizeHeaderText(rawHeader) });
  }
  return {
    headerRowIndex: bestRow,
    subHeaderRowIndex: subRow,
    dataStartRow: (subRow ?? bestRow) + 1,
    headers,
  };
}

function rowHasAnyContentOrNote(row: ExcelJS.Row, rowNum: number, maxCol: number): boolean {
  for (let c = 1; c <= maxCol; c++) {
    if (row.getCell(c).note || readOwnCellText(row, c, rowNum)) return true;
  }
  return false;
}

/** Ejecuta inspeccion completa multi-hoja (visibles y ocultas) sobre un Workbook ExcelJS ya cargado. */
export function inspectLoadedWorkbook(
  workbook: ExcelJS.Workbook,
  fileName: string,
  fileSha256: string,
  options?: { headerOverrides?: Record<string, HeaderOverrideSpec> },
): WorkbookInspectionResult {
  const sheets: SheetInspectionReport[] = workbook.worksheets.map((ws, idx) => {
    const maxCol = Math.max(ws.columnCount || 0, ws.actualColumnCount || 0, 1);
    const profile = classifySheetProfile(ws.name);
    const { headerRowIndex, subHeaderRowIndex, dataStartRow, headers } = detectHeaderStructure(
      ws,
      maxCol,
      options?.headerOverrides?.[ws.name],
    );
    const redSeparatorRows: number[] = [];
    const digitSeparatorRows: number[] = [];
    const repeatedHeaderRows: number[] = [];
    const titleOnlySeparatorRows: number[] = [];
    const dividerMarkers: DividerMarkerSummary[] = [];
    const skipRowsSet = new Set<number>();
    const rowFills = new Map<number, ReturnType<typeof getRowDominantFill>>();

    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const fill = getRowDominantFill(row, maxCol);
      if (r <= 15 || fill.hex) rowFills.set(r, fill);
      if (r < dataStartRow) {
        skipRowsSet.add(r);
        continue;
      }
      const repeatedSub = detectRepeatedSubHeaderAtRow(ws, r, maxCol);
      if (repeatedSub) {
        repeatedHeaderRows.push(r);
        skipRowsSet.add(r);
        if (repeatedSub.consumedRows === 2 && r + 1 <= ws.rowCount) {
          repeatedHeaderRows.push(r + 1);
          skipRowsSet.add(r + 1);
          r += 1;
        }
        continue;
      }
      const isRed = fill.family === 'RED';
      const isDigitSep = isDigitSeparatorRow(row, maxCol);
      const marker = detectDividerMarker(row, maxCol);
      if (isRed) {
        redSeparatorRows.push(r);
        skipRowsSet.add(r);
      }
      if (isDigitSep) {
        digitSeparatorRows.push(r);
        skipRowsSet.add(r);
      }
      if (marker) {
        dividerMarkers.push(marker);
        skipRowsSet.add(r);
      }
    }

    const suggestedColumns = resolveSheetColumnMappings(ws, headers, dataStartRow, skipRowsSet);
    const secretCols = new Set(
      suggestedColumns.filter((col) => isSecretColumnLike(col)).map((col) => col.columnIndex),
    );
    const razonCol =
      suggestedColumns.find((col) => col.target === 'razon_social')?.columnIndex ?? null;

    const paletteMap = new Map<
      string,
      { hex: string; family: FillColorFamily; count: number; sampleNames: string[] }
    >();
    let dataRowCount = 0;

    for (let r = dataStartRow; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const fill = rowFills.get(r) ?? getRowDominantFill(row, maxCol);
      const alreadySkipped = skipRowsSet.has(r);
      let isTitleOnly = false;
      if (!alreadySkipped) {
        const titleCheck = isTitleOnlySeparatorRow(row, r, maxCol, suggestedColumns);
        if (titleCheck.isTitleOnly) {
          isTitleOnly = true;
          titleOnlySeparatorRows.push(r);
          skipRowsSet.add(r);
        } else if (rowHasAnyContentOrNote(row, r, maxCol)) {
          dataRowCount++;
        }
      }
      if (fill.hex) {
        const cur = paletteMap.get(fill.hex) ?? {
          hex: fill.hex,
          family: fill.family,
          count: 0,
          sampleNames: [],
        };
        cur.count += 1;
        if (!alreadySkipped && !isTitleOnly && razonCol !== null && cur.sampleNames.length < 2) {
          const sampleName = sanitizeInvisibleSpaces(readCellTextRaw(row.getCell(razonCol)));
          if (sampleName && !cur.sampleNames.includes(sampleName)) {
            cur.sampleNames.push(sampleName);
          }
        }
        paletteMap.set(fill.hex, cur);
      }
    }

    const repeatedHeaderSet = new Set(repeatedHeaderRows);
    const previewRows: SheetInspectionReport['previewRows'] = [];
    const previewLimit = Math.min(15, ws.rowCount);
    for (let r = 1; r <= previewLimit; r++) {
      const row = ws.getRow(r);
      const fill = rowFills.get(r) ?? getRowDominantFill(row, maxCol);
      const isSubHeaderRow = repeatedHeaderSet.has(r);
      const vals: string[] = [];
      for (let c = 1; c <= maxCol; c++) {
        const val = readCellPropagatingRowMerge(row, c, r);
        const mask =
          val &&
          r >= dataStartRow &&
          !isSubHeaderRow &&
          (secretCols.has(c) || containsSensitiveSecretText(val));
        vals.push(mask ? '••••••' : val);
      }
      previewRows.push({
        rowNumber: r,
        values: vals,
        fillHex: fill.hex,
        fillFamily: fill.family,
        ...(isSubHeaderRow ? { isSubHeaderRow: true } : {}),
      });
    }

    const columns: ColumnMappingRule[] = suggestedColumns.map((col) => {
      const rawSample = extractFirstNonEmptySample(ws, col.columnIndex, dataStartRow, skipRowsSet);
      const shouldMask =
        rawSample !== null && (isSecretColumnLike(col) || containsSensitiveSecretText(rawSample));
      return { ...col, sampleValue: rawSample ? (shouldMask ? '••••••' : rawSample) : null };
    });

    const colorPalette: ColorRuleSummary[] = Array.from(paletteMap.values()).map((c) => ({
      hex: c.hex,
      family: c.family,
      rowCount: c.count,
      sampleNames: c.sampleNames,
      suggestedAction:
        c.family === 'RED'
          ? 'IGNORAR_SEPARADOR'
          : c.family === 'YELLOW'
            ? profile === 'EN_TRAMITE'
              ? 'EN_TRAMITE'
              : 'ACTIVO'
            : 'NONE',
    }));

    return {
      name: ws.name,
      index: idx,
      visibility: (ws.state as 'visible' | 'hidden' | 'veryHidden') ?? 'visible',
      suggestedProfile: profile,
      headerRowIndex,
      subHeaderRowIndex,
      dataStartRow,
      totalRows: ws.rowCount,
      dataRowCount,
      previewRows,
      columns,
      colorPalette,
      redSeparatorRows,
      digitSeparatorRows,
      repeatedHeaderRows,
      titleOnlySeparatorRows,
      dividerMarkers,
    };
  });

  return { fileName, fileSha256, format: 'XLSX', sheetCount: sheets.length, sheets };
}

/** Inspecciona un buffer Excel (.xlsx), detecta binario legado .xls y retorna el analisis multi-hoja completo. */
export async function inspectExcelWorkbook(
  buffer: Buffer,
  fileName: string,
  options?: { headerOverrides?: Record<string, HeaderOverrideSpec> },
): Promise<WorkbookInspectionResult> {
  const fileSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const workbook = await loadWorkbookSafe(buffer);
  return inspectLoadedWorkbook(workbook, fileName, fileSha256, options);
}
