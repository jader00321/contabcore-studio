import crypto from 'node:crypto';
import { PortableSchedulesBundleSchema, type PortableSchedulesBundle } from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { appendAuditEvent } from '../audit/audit-service';
import { nextSyncSeq, type AuthenticatedActor } from '../auth/auth-middleware';
import { runImmediateTransaction } from '../db/connection';
import { listSchedulesByYear } from '../operations/sunat-schedules-repo';

export class PortabilityServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'PortabilityServiceError';
  }
}

/** Exporta cronogramas sunat_schedules de un ano fiscal sin IDs internos como paquete .ccsched. */
export function exportSunatSchedulesBundle(
  db: Database.Database,
  fiscalYear: number,
  nowUtc: Date = new Date(),
): PortableSchedulesBundle {
  return PortableSchedulesBundleSchema.parse({
    format: 'CONTABCORE_SCHED_V1',
    fiscalYear,
    exportedAt: nowUtc.toISOString(),
    entries: listSchedulesByYear(db, fiscalYear).map((r) => ({
      fiscalYear: r.fiscalYear,
      periodYm: r.periodYm,
      scheduleType: r.scheduleType,
      ultimoDigito: r.ultimoDigito,
      dueDate: r.dueDate,
    })),
  });
}

/** Importa cronogramas .ccsched idempotentemente reasignando updated_by al actor del estudio destino. */
export function importPortableSchedulesBundle(
  db: Database.Database,
  actor: AuthenticatedActor,
  rawBundle: unknown,
  nowUtc: Date = new Date(),
): { fiscalYear: number; upsertedCount: number } {
  const parsed = PortableSchedulesBundleSchema.safeParse(rawBundle);
  if (!parsed.success) {
    throw new PortabilityServiceError(
      400,
      'INVALID_PORTABILITY_BUNDLE',
      'Formato .ccsched invalido.',
    );
  }
  const bundle = parsed.data;
  if (bundle.entries.length === 0) {
    throw new PortabilityServiceError(400, 'EMPTY_PORTABILITY_BUNDLE', 'Paquete .ccsched vacio.');
  }

  const nowIso = nowUtc.toISOString();
  const sql =
    'INSERT INTO sunat_schedules (id, fiscal_year, period_ym, schedule_type, ultimo_digito, due_date, updated_by, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(period_ym, schedule_type, ultimo_digito) DO UPDATE SET fiscal_year = excluded.fiscal_year, due_date = excluded.due_date, updated_by = excluded.updated_by, updated_at = excluded.updated_at, sync_seq = excluded.sync_seq';
  runImmediateTransaction(db, () => {
    const stmt = db.prepare(sql);
    for (const e of bundle.entries) {
      const vals = [
        crypto.randomUUID(),
        e.fiscalYear ?? bundle.fiscalYear,
        e.periodYm,
        e.scheduleType,
        e.ultimoDigito,
        e.dueDate,
      ];
      stmt.run(...vals, actor.userId, nowIso, nextSyncSeq(db));
    }
  });

  appendAuditEvent(db, {
    eventType: 'PORTABILITY_SCHEDULES_IMPORTED',
    actorUserId: actor.userId,
    actorRole: actor.role,
    deviceId: actor.deviceId,
    entityType: 'sunat_schedules',
    entityId: String(bundle.fiscalYear),
    summary: `Cronograma portable .ccsched ${bundle.fiscalYear} importado (${bundle.entries.length} registros)`,
    metadata: { fiscalYear: bundle.fiscalYear, upsertedCount: bundle.entries.length },
    createdAt: nowIso,
  });
  return { fiscalYear: bundle.fiscalYear, upsertedCount: bundle.entries.length };
}
