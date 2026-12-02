import { sanitizeInvisibleSpaces } from '@contabcore/shared';
import type ExcelJS from 'exceljs';
import { normalizeHeaderText, readCellTextRaw } from './importer-colors';
import type { ColumnMappingRule } from './importer-types';

export const SUBHEADER_KEYWORDS = [
  'USUARIO',
  'USER',
  'CLAVE',
  'PASSWORD',
  'PASS',
  'CONTRASENA',
  'EMAIL',
  'CORREO',
  'ACCESO',
  'CUENTA',
  'MODO',
  'LINK',
  'AFECTO',
  'AHORROS',
] as const;

const CORE_IDENTITY_HEADER_RE =
  /^(?:RUC|RAZON\s*SOCIAL|APELLIDOS(?:\s*Y\s*NOMBRES)?|NOMBRE(?:S|\s*COMERCIAL)?|DNI|USUARIO|USER|CLAVE|CONTRASENA|PASSWORD|PASS)$/;

const KNOWN_HEADER_RE =
  /^(?:RUC|RAZON\s*SOCIAL|APELLIDOS(?:\s*Y\s*NOMBRES)?|NOMBRE\s*COMERCIAL|DNI(?:\s*TITULAR)?|USUARIO|USER|CLAVE|CONTRASENA|PASSWORD|PASS|ULTIMO\s*DIGITO|DIGITO|REGIMEN|OBSERVACIONES?|ESTADO|FECHA\s*INICIO|TELEFONO|CELULAR|DIRECCION|PLAME|SIRE|PDT\s*710|ACREDIT\.?\s*MYPE|RENTA\s*ANUAL|BENEFICIARIO\s*FINAL|FRACC(?:\.|IONAMIENTO)?|PRICO|AFP(?:\s*NET)?|ONP|DETRACC\.?(?:\s*BCO\.?\s*NACION)?|CTAS?\s*CTES?|ITEM|NRO|N°)$/;

const SENSITIVE_SECRET_TEXT_RE =
  /\b(?:CLAVE|PASS(?:WORD)?|CONTRASENA|SECRETO|PGTA\s*SECTA|PREGUNTA\s*SECRETA)\b/;

const ISOLATED_BAJA_RE = /^(?:(?:CLIENTES\s+)?DE\s+BAJA|BAJA(?:\s+DEFINITIVA)?)$/;

export interface DetectedSubHeaderBlock {
  consumedRows: 1 | 2;
  headers: Array<{ columnIndex: number; rawHeader: string; normalizedHeader: string }>;
}
/** Detecta si el texto de una celda contiene credenciales o preguntas secretas en texto libre. */
export function containsSensitiveSecretText(raw: string): boolean {
  const norm = normalizeHeaderText(raw);
  return norm.length > 0 && SENSITIVE_SECRET_TEXT_RE.test(norm);
}
/** Determina si una celda es esclava de una combinacion horizontal/vertical ya cubierta por su master. */
export function isMergedSlaveCell(cell: ExcelJS.Cell, rowNum: number, colNum: number): boolean {
  return Boolean(
    cell.isMerged &&
    cell.master &&
    (Number(cell.master.row) !== rowNum || Number(cell.master.col) !== colNum),
  );
}
/** Lee texto de celda propagando unicamente merges horizontales nacidos en la misma fila. */
export function readCellPropagatingRowMerge(row: ExcelJS.Row, col: number, rowNum: number): string {
  const cell = row.getCell(col);
  if (cell.isMerged && cell.master && Number(cell.master.row) === rowNum) {
    return sanitizeInvisibleSpaces(readCellTextRaw(cell.master));
  }
  return sanitizeInvisibleSpaces(readCellTextRaw(cell));
}
/** Lee texto propio de una celda descartando repeticiones en celdas esclavas de un merge. */
export function readOwnCellText(row: ExcelJS.Row, col: number, rowNum: number): string {
  const cell = row.getCell(col);
  return isMergedSlaveCell(cell, rowNum, col) ? '' : sanitizeInvisibleSpaces(readCellTextRaw(cell));
}

function rowTextForHeaderCheck(row: ExcelJS.Row, col: number): string {
  const cell = row.getCell(col);
  if (cell.isMerged && Number(cell.master.row) === Number(cell.row)) {
    return normalizeHeaderText(readCellTextRaw(cell.master));
  }
  return normalizeHeaderText(readCellTextRaw(cell));
}

/** Verifica si la fila siguiente actua como sub-cabecera de segundo nivel respecto a la fila superior. */
export function isTwoLevelSubHeaderRow(
  ws: ExcelJS.Worksheet,
  topRowNum: number,
  subRowNum: number,
  maxCol: number,
): boolean {
  if (subRowNum <= topRowNum || subRowNum > ws.rowCount) return false;
  const topR = ws.getRow(topRowNum);
  const nxtR = ws.getRow(subRowNum);
  let subHits = 0;
  let hMerges = 0;
  for (let c = 1; c <= maxCol; c++) {
    const cTop = topR.getCell(c);
    if (cTop.isMerged && Number(cTop.master.row) === topRowNum && Number(cTop.master.col) !== c) {
      hMerges++;
    }
    const subTxt = rowTextForHeaderCheck(nxtR, c);
    if (subTxt && SUBHEADER_KEYWORDS.some((k) => subTxt.includes(k))) subHits++;
  }
  return subHits >= 2 || (hMerges >= 1 && subHits >= 1);
}

/** Detecta filas de encabezados repetidos en sub-tablas apiladas y construye su mapa de cabeceras. */
export function detectRepeatedSubHeaderAtRow(
  ws: ExcelJS.Worksheet,
  rowNumber: number,
  maxCol: number,
): DetectedSubHeaderBlock | null {
  if (rowNumber < 1 || rowNumber > ws.rowCount) return null;
  const row = ws.getRow(rowNumber);
  let coreHits = 0;
  let knownHits = 0;
  let nonEmptyCount = 0;

  for (let c = 1; c <= maxCol; c++) {
    const txt = readOwnCellText(row, c, rowNumber);
    if (!txt) continue;
    nonEmptyCount++;
    if (/\b\d{11}\b/.test(txt) || /^\d{8}$/.test(txt) || txt.length > 45) return null;
    const norm = normalizeHeaderText(txt);
    if (CORE_IDENTITY_HEADER_RE.test(norm)) coreHits++;
    else if (KNOWN_HEADER_RE.test(norm)) knownHits++;
  }

  const totalHits = coreHits + knownHits;
  if (coreHits < 2 || totalHits < 3 || nonEmptyCount === 0) return null;
  if (totalHits / nonEmptyCount < 0.55) return null;

  const hasSub = isTwoLevelSubHeaderRow(ws, rowNumber, rowNumber + 1, maxCol);
  const subRowNum = hasSub ? rowNumber + 1 : null;
  const subRowObj = subRowNum ? ws.getRow(subRowNum) : null;
  const headers: DetectedSubHeaderBlock['headers'] = [];
  for (let c = 1; c <= maxCol; c++) {
    const topRaw = readCellPropagatingRowMerge(row, c, rowNumber);
    const subRaw =
      subRowObj && subRowNum ? readCellPropagatingRowMerge(subRowObj, c, subRowNum) : '';
    const rawHeader =
      topRaw && subRaw && normalizeHeaderText(topRaw) !== normalizeHeaderText(subRaw)
        ? `${topRaw} > ${subRaw}`
        : topRaw || subRaw || `COL_${c}`;
    headers.push({ columnIndex: c, rawHeader, normalizedHeader: normalizeHeaderText(rawHeader) });
  }
  return { consumedRows: subRowNum ? 2 : 1, headers };
}

/** Identifica filas separadoras solo-titulo (con texto en Razon Social y 0 columnas de datos reales). */
export function isTitleOnlySeparatorRow(
  row: ExcelJS.Row,
  rowNumber: number,
  maxCol: number,
  cols: readonly ColumnMappingRule[],
): { isTitleOnly: boolean; titleText: string; isIsolatedBaja: boolean } {
  const ignoredSet = new Set(cols.filter((c) => c.target === 'ignore').map((c) => c.columnIndex));
  const razonSet = new Set(
    cols.filter((c) => c.target === 'razon_social').map((c) => c.columnIndex),
  );
  let hasNote = false;
  let hasRuc = false;
  const razonTexts: string[] = [];
  const otherTexts: string[] = [];

  for (let c = 1; c <= maxCol; c++) {
    const cell = row.getCell(c);
    if (cell.note) hasNote = true;
    const txt = readOwnCellText(row, c, rowNumber);
    if (!txt) continue;
    if (/\b\d{11}\b/.test(txt)) hasRuc = true;
    if (razonSet.has(c)) razonTexts.push(txt);
    else if (!ignoredSet.has(c)) otherTexts.push(txt);
  }

  if (hasNote || hasRuc) return { isTitleOnly: false, titleText: '', isIsolatedBaja: false };
  const titleText =
    razonTexts.length > 0 && otherTexts.length === 0
      ? razonTexts.join(' ').trim()
      : razonSet.size === 0 && otherTexts.length === 1 && !/^\d+$/.test(otherTexts[0]!)
        ? otherTexts[0]!.trim()
        : '';
  if (!titleText) return { isTitleOnly: false, titleText: '', isIsolatedBaja: false };
  return {
    isTitleOnly: true,
    titleText,
    isIsolatedBaja: ISOLATED_BAJA_RE.test(normalizeHeaderText(titleText)),
  };
}
