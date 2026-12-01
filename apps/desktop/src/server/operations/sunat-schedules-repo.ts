import crypto from 'node:crypto';
import {
  isValidIsoCalendarDate,
  isValidPeriodYm,
  SUNAT_SCHEDULE_TYPES,
  type CampaignType,
  type SunatScheduleDto,
  type SunatScheduleType,
  type UpsertSunatScheduleEntry,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { appendAuditEvent } from '../audit/audit-service';
import { nextSyncSeq, type AuthenticatedActor } from '../auth/auth-middleware';
import { runImmediateTransaction } from '../db/connection';
import { opErr } from './operations-error';

export { OperationsServiceError } from './operations-error';
export { parseSchedulesCsv, type CsvParseErrorDetail } from './sunat-schedules-csv';

interface RawScheduleRow {
  id: string;
  fiscal_year: number;
  period_ym: string;
  schedule_type: SunatScheduleType;
  ultimo_digito: number;
  due_date: string;
  updated_by: string | null;
  updated_at: string;
  sync_seq: number;
}

const SCHEDULE_SET = new Set<string>(SUNAT_SCHEDULE_TYPES);

const mapRow = (r: RawScheduleRow): SunatScheduleDto => ({
  id: r.id,
  fiscalYear: r.fiscal_year,
  periodYm: r.period_ym,
  scheduleType: r.schedule_type,
  ultimoDigito: r.ultimo_digito,
  dueDate: r.due_date,
  updatedBy: r.updated_by,
  updatedAt: r.updated_at,
  syncSeq: r.sync_seq,
});

function assertValidEntry(e: Required<UpsertSunatScheduleEntry>): void {
  if (!Number.isInteger(e.fiscalYear) || e.fiscalYear < 2020 || e.fiscalYear > 2100)
    throw opErr(400, 'INVALID_FISCAL_YEAR', `Ano fiscal invalido: ${e.fiscalYear}`);
  if (!isValidPeriodYm(e.periodYm))
    throw opErr(400, 'INVALID_PERIOD', `Periodo invalido: ${e.periodYm}`);
  if (!SCHEDULE_SET.has(e.scheduleType))
    throw opErr(400, 'INVALID_SCHEDULE_TYPE', `Tipo invalido: ${e.scheduleType}`);
  if (!Number.isInteger(e.ultimoDigito) || e.ultimoDigito < 0 || e.ultimoDigito > 9)
    throw opErr(400, 'INVALID_DIGIT', 'ultimo_digito debe estar entre 0 y 9.');
  if (!isValidIsoCalendarDate(e.dueDate))
    throw opErr(400, 'INVALID_DUE_DATE', `Fecha invalida: ${e.dueDate}`);
}

/** Lista los cronogramas oficiales SUNAT de un ano fiscal, filtrados opcionalmente por tipo/periodo. */
export function listSchedulesByYear(
  db: Database.Database,
  fiscalYear: number,
  filters?: { scheduleType?: SunatScheduleType; periodYm?: string },
): SunatScheduleDto[] {
  if (!Number.isInteger(fiscalYear) || fiscalYear < 2020 || fiscalYear > 2100) {
    throw opErr(400, 'INVALID_FISCAL_YEAR', 'Ano fiscal invalido.');
  }
  const clauses = ['fiscal_year = ?'];
  const params: unknown[] = [fiscalYear];
  if (filters?.scheduleType) {
    clauses.push('schedule_type = ?');
    params.push(filters.scheduleType);
  }
  if (filters?.periodYm) {
    clauses.push('period_ym = ?');
    params.push(filters.periodYm);
  }
  const sql = `SELECT * FROM sunat_schedules WHERE ${clauses.join(' AND ')} ORDER BY period_ym ASC, schedule_type ASC, ultimo_digito ASC`;
  return (db.prepare(sql).all(...params) as RawScheduleRow[]).map(mapRow);
}

/** Realiza upsert idempotente en sunat_schedules con incremento sync_seq y auditoria SHA-256. */
export function upsertSchedulesBulk(
  db: Database.Database,
  actor: AuthenticatedActor,
  entries: ReadonlyArray<Required<UpsertSunatScheduleEntry>>,
  nowUtc: Date = new Date(),
  source: 'BULK_JSON' | 'CSV_IMPORT' = 'BULK_JSON',
): { upsertedCount: number; items: SunatScheduleDto[] } {
  if (entries.length === 0) throw opErr(400, 'EMPTY_SCHEDULES', 'Envie al menos un registro.');
  entries.forEach(assertValidEntry);

  const nowIso = nowUtc.toISOString();
  const sql =
    'INSERT INTO sunat_schedules (id, fiscal_year, period_ym, schedule_type, ultimo_digito, due_date, updated_by, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(period_ym, schedule_type, ultimo_digito) DO UPDATE SET fiscal_year = excluded.fiscal_year, due_date = excluded.due_date, updated_by = excluded.updated_by, updated_at = excluded.updated_at, sync_seq = excluded.sync_seq';
  const keys = runImmediateTransaction(db, () => {
    const stmt = db.prepare(sql);
    return entries.map((e) => {
      const args = [
        crypto.randomUUID(),
        e.fiscalYear,
        e.periodYm,
        e.scheduleType,
        e.ultimoDigito,
        e.dueDate,
      ];
      stmt.run(...args, actor.userId, nowIso, nextSyncSeq(db));
      return [e.periodYm, e.scheduleType, e.ultimoDigito] as const;
    });
  });

  const fiscalYears = [...new Set(entries.map((e) => e.fiscalYear))].sort((a, b) => a - b);
  const scheduleTypes = [...new Set(entries.map((e) => e.scheduleType))];
  appendAuditEvent(db, {
    eventType: 'SUNAT_SCHEDULE_UPDATED',
    actorUserId: actor.userId,
    actorRole: actor.role,
    deviceId: actor.deviceId,
    entityType: 'sunat_schedules',
    entityId: fiscalYears.join(','),
    summary: `Cronograma SUNAT actualizado (${entries.length} registros, ${source})`,
    metadata: { fiscalYears, scheduleTypes, upsertedCount: entries.length, source },
    createdAt: nowIso,
  });

  const find = db.prepare(
    'SELECT * FROM sunat_schedules WHERE period_ym = ? AND schedule_type = ? AND ultimo_digito = ?',
  );
  const items = keys
    .map(([p, t, d]) => find.get(p, t, d) as RawScheduleRow | undefined)
    .filter((r): r is RawScheduleRow => Boolean(r))
    .map(mapRow);
  return { upsertedCount: entries.length, items };
}

/** Carga mapa de vencimientos de un periodo indexado por `${scheduleType}:${ultimoDigito}`. */
export function loadPeriodSchedulesMap(
  db: Database.Database,
  periodYm: string,
): Map<string, string> {
  const rows = db
    .prepare(
      'SELECT schedule_type, ultimo_digito, due_date FROM sunat_schedules WHERE period_ym = ?',
    )
    .all(periodYm) as Array<{
    schedule_type: SunatScheduleType;
    ultimo_digito: number;
    due_date: string;
  }>;
  return new Map(rows.map((r) => [`${r.schedule_type}:${r.ultimo_digito}`, r.due_date]));
}

/** Resuelve vencimiento oficial priorizando BUENOS_CONTRIBUYENTES para PRICO con fallback. */
export function resolveScheduleDueDate(
  scheduleMap: ReadonlyMap<string, string>,
  ultimoDigito: number | null,
  isPrico: boolean,
  campaignType?: CampaignType,
  preferredType?: SunatScheduleType,
): string | null {
  if (ultimoDigito === null || ultimoDigito < 0 || ultimoDigito > 9) return null;
  const order: SunatScheduleType[] = [];
  if (isPrico) order.push('BUENOS_CONTRIBUYENTES');
  if (preferredType) order.push(preferredType);
  if (campaignType === 'PLAME_AFP_ONP') order.push('PLAME', 'GENERAL');
  else if (campaignType === 'PDT_621_SIRE') order.push('GENERAL', 'SIRE');
  else if (campaignType === 'RENTA_ANUAL') order.push('RENTA_ANUAL', 'GENERAL');
  else order.push('GENERAL');
  for (const kind of order) {
    const due = scheduleMap.get(`${kind}:${ultimoDigito}`);
    if (due) return due;
  }
  return null;
}
