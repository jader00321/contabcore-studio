import {
  isValidIsoCalendarDate,
  isValidPeriodYm,
  SUNAT_SCHEDULE_TYPES,
  type SunatScheduleType,
  type UpsertSunatScheduleEntry,
} from '@contabcore/shared';
import { OperationsServiceError } from './operations-error';

export interface CsvParseErrorDetail {
  line: number;
  field: string;
  message: string;
}

const SCHEDULE_SET = new Set<string>(SUNAT_SCHEDULE_TYPES);
const CSV_HEADERS = ['fiscal_year', 'period_ym', 'schedule_type', 'ultimo_digito', 'due_date'];

function validateCsvColumns(
  line: number,
  cols: string[],
  expectedFy?: number,
): { entry?: Required<UpsertSunatScheduleEntry>; errors: CsvParseErrorDetail[] } {
  if (cols.length !== 5) {
    return { errors: [{ line, field: 'row', message: 'Se requieren exactamente 5 columnas.' }] };
  }
  const [fyRaw, periodYm, stRaw, digRaw, dueDate] = cols as [
    string,
    string,
    string,
    string,
    string,
  ];
  const fy = /^\d{4}$/.test(fyRaw) ? Number(fyRaw) : Number.NaN;
  const dig = /^[0-9]$/.test(digRaw) ? Number(digRaw) : Number.NaN;
  const errors: CsvParseErrorDetail[] = [];
  if (!Number.isInteger(fy) || fy < 2020 || fy > 2100) {
    errors.push({ line, field: 'fiscal_year', message: `Ano invalido: ${fyRaw}` });
  } else if (expectedFy !== undefined && fy !== expectedFy) {
    errors.push({ line, field: 'fiscal_year', message: `Ano != ${expectedFy}` });
  }
  if (!isValidPeriodYm(periodYm)) {
    errors.push({ line, field: 'period_ym', message: `Periodo invalido: ${periodYm}` });
  }
  if (!SCHEDULE_SET.has(stRaw)) {
    errors.push({ line, field: 'schedule_type', message: `Tipo invalido: ${stRaw}` });
  }
  if (!Number.isInteger(dig)) {
    errors.push({ line, field: 'ultimo_digito', message: `Digito invalido: ${digRaw}` });
  }
  if (!isValidIsoCalendarDate(dueDate)) {
    errors.push({ line, field: 'due_date', message: `Fecha invalida: ${dueDate}` });
  }
  if (errors.length > 0) return { errors };
  return {
    errors,
    entry: {
      fiscalYear: fy,
      periodYm,
      scheduleType: stRaw as SunatScheduleType,
      ultimoDigito: dig,
      dueDate,
    },
  };
}

/** Parser CSV puro y estricto para cronogramas anuales SUNAT con detalle de error por linea. */
export function parseSchedulesCsv(
  csvText: string,
  expectedFiscalYear?: number,
): Array<Required<UpsertSunatScheduleEntry>> {
  const cleaned = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    throw new OperationsServiceError(400, 'INVALID_SCHEDULES_CSV', 'El contenido CSV esta vacio.');
  }
  const lines = cleaned.split(/\r?\n/);
  const headers = (lines[0] ?? '').split(',').map((h) => h.trim().toLowerCase());
  if (headers.length !== CSV_HEADERS.length || !CSV_HEADERS.every((h, i) => headers[i] === h)) {
    throw new OperationsServiceError(
      400,
      'INVALID_SCHEDULES_CSV',
      `Cabecera esperada: ${CSV_HEADERS.join(',')}`,
      [{ line: 1, field: 'header', message: 'Cabecera CSV invalida.' }],
    );
  }
  const parsed: Array<Required<UpsertSunatScheduleEntry>> = [];
  const errors: CsvParseErrorDetail[] = [];
  for (let i = 1; i < lines.length; i++) {
    const raw = (lines[i] ?? '').trim();
    if (!raw) continue;
    const cols = raw.split(',').map((c) => c.trim());
    const res = validateCsvColumns(i + 1, cols, expectedFiscalYear);
    if (res.errors.length > 0) errors.push(...res.errors);
    else if (res.entry) parsed.push(res.entry);
  }
  if (errors.length > 0) {
    throw new OperationsServiceError(
      400,
      'INVALID_SCHEDULES_CSV',
      `Errores de validacion CSV en ${errors.length} campo(s).`,
      errors,
    );
  }
  if (parsed.length === 0) {
    throw new OperationsServiceError(400, 'INVALID_SCHEDULES_CSV', 'CSV sin filas de datos.');
  }
  return parsed;
}
