import { sanitizeInvisibleSpaces } from '@contabcore/shared';
import type ExcelJS from 'exceljs';
import type { DividerMarkerSummary, FillColorFamily } from './importer-types';

const THEME_BASE_HEX: Record<number, string> = {
  0: 'FFFFFF',
  1: '000000',
  2: 'EEECE1',
  3: '1F497D',
  4: '4F81BD',
  5: 'C0504D',
  6: '9BBB59',
  7: '8064A2',
  8: '4BACC6',
  9: 'F79646',
};

/** Convierte indice de columna 1-based a letra de columna Excel (1 -> A, 27 -> AA). */
export function toExcelColumnLetter(columnIndex: number): string {
  let n = Math.max(1, Math.floor(columnIndex));
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** Formatea una fecha Excel a ISO YYYY-MM-DD descartando epocas invalidas (< 1950 o > 2100). */
export function formatSafeExcelDate(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getUTCFullYear();
  if (year < 1950 || year > 2100) return '';
  return date.toISOString().slice(0, 10);
}

export function normalizeHeaderText(raw: string): string {
  return sanitizeInvisibleSpaces(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function readCellTextRaw(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (v instanceof Date) return formatSafeExcelDate(v);
  if (typeof v === 'object') {
    if ('richText' in v && Array.isArray(v.richText)) {
      return v.richText.map((r) => r.text ?? '').join('');
    }
    if ('text' in v && typeof v.text === 'string') return v.text;
    if ('result' in v) {
      const r = v.result;
      if (r === null || r === undefined) return '';
      if (typeof r === 'object' && 'error' in r) return '';
      if (r instanceof Date) return formatSafeExcelDate(r);
      return String(r);
    }
    if ('error' in v) return '';
  }
  return '';
}

export function resolveColorHex(fill: ExcelJS.Fill | undefined): string | null {
  if (!fill || fill.type !== 'pattern' || fill.pattern === 'none' || fill.pattern === 'gray125') {
    return null;
  }
  const c = (fill.fgColor ?? fill.bgColor) as
    (Partial<ExcelJS.Color> & { tint?: number }) | undefined;
  if (!c) return null;
  if (typeof c.argb === 'string' && c.argb.length >= 6) {
    const hex = c.argb.length === 8 ? c.argb.slice(2).toUpperCase() : c.argb.toUpperCase();
    return `#${hex}`;
  }
  if (typeof c.theme === 'number') {
    const base = THEME_BASE_HEX[c.theme];
    if (!base) return null;
    const tint = typeof c.tint === 'number' ? c.tint : 0;
    const ch = [0, 2, 4].map((i) => {
      const val = parseInt(base.slice(i, i + 2), 16);
      const adj = tint >= 0 ? val + (255 - val) * tint : val * (1 + tint);
      return Math.min(255, Math.max(0, Math.round(adj)))
        .toString(16)
        .padStart(2, '0')
        .toUpperCase();
    });
    return `#${ch.join('')}`;
  }
  return null;
}

export function classifyHexColor(hex: string | null): FillColorFamily {
  if (!hex || hex === '#FFFFFF' || hex === '#000000') return 'NONE';
  const clean = hex.replace(/^#/, '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 'OTHER';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (r >= 248 && g >= 248 && b >= 248) return 'NONE';
  if (Math.max(r, g, b) - Math.min(r, g, b) <= 16) return 'GRAY';
  if (
    (r >= 170 && g <= 95 && b <= 95 && r - g >= 75) ||
    (r >= 200 && r - g >= 28 && Math.abs(g - b) <= 22 && b >= g - 12)
  ) {
    return 'RED';
  }
  if (
    (r >= 200 && g >= 100 && g < 165 && b <= 95) ||
    (r >= 220 &&
      g >= 145 &&
      g < 235 &&
      b >= 110 &&
      b < g - 8 &&
      r - b >= 30 &&
      r - g >= (g - b) * 0.7)
  ) {
    return 'ORANGE';
  }
  if (g >= 140 && g > r + 6 && g > b + 10) return 'GREEN';
  if (
    (r >= 190 && g >= 165 && b <= 170 && r >= g - 6) ||
    (r >= 225 && g >= 210 && b <= 218 && g - b >= 20 && r >= g - 6 && r - g <= 25)
  ) {
    return 'YELLOW';
  }
  if (b >= 150 && b > r + 18 && b >= g) return 'BLUE';
  return 'OTHER';
}

export function getRowDominantFill(
  row: ExcelJS.Row,
  colLimit: number,
): { hex: string | null; family: FillColorFamily } {
  const counts = new Map<string, { hex: string; family: FillColorFamily; n: number }>();
  for (let c = 1; c <= colLimit; c++) {
    const hex = resolveColorHex(row.getCell(c).fill);
    const family = classifyHexColor(hex);
    if (!hex || family === 'NONE') continue;
    const prev = counts.get(hex);
    counts.set(hex, { hex, family, n: (prev?.n ?? 0) + 1 });
  }
  let best: { hex: string; family: FillColorFamily; n: number } | null = null;
  for (const item of counts.values()) {
    if (!best || item.n > best.n || (item.n === best.n && item.family === 'RED')) best = item;
  }
  return best ? { hex: best.hex, family: best.family } : { hex: null, family: 'NONE' };
}

export function detectDividerMarker(
  row: ExcelJS.Row,
  colLimit: number,
): DividerMarkerSummary | null {
  const texts: string[] = [];
  for (let c = 1; c <= colLimit; c++) {
    const t = normalizeHeaderText(readCellTextRaw(row.getCell(c)));
    if (t) texts.push(t);
  }
  const joined = texts.join(' ');
  if (!joined || /\b\d{11}\b/.test(joined)) return null;
  if (/CLIENTES DE BAJA|BAJA O SUSPENSION|SUSPENDID[OA]S?|INACTIV[OA]S?/.test(joined)) {
    const targetStatus = /OFICIO/.test(joined)
      ? 'BAJA_OFICIO'
      : /SUSPEN/.test(joined)
        ? 'SUSPENDIDO_TEMPORAL'
        : 'BAJA_DEFINITIVA';
    return { rowNumber: row.number, text: joined, targetStatus };
  }
  return null;
}

export function isDigitSeparatorRow(row: ExcelJS.Row, colLimit: number): boolean {
  const nonEmpty: string[] = [];
  for (let c = 1; c <= colLimit; c++) {
    const t = sanitizeInvisibleSpaces(readCellTextRaw(row.getCell(c)));
    if (t) nonEmpty.push(t);
  }
  return nonEmpty.length > 0 && nonEmpty.length <= 2 && nonEmpty.every((t) => /^[0-9]$/.test(t));
}
