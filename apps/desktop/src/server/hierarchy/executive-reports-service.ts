import {
  getLimaDateParts,
  isValidIsoCalendarDate,
  TAX_REGIMES,
  type CampaignItemStatus,
  type EnTramiteAlertDto,
  type ExecutiveReportDto,
  type SemaphoreStatus,
  type TaxRegime,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import type { AuthenticatedActor } from '../auth/auth-middleware';
import {
  computeDaysUntilDueLima,
  computeTaxSemaphoreStatus,
  summarizeSemaphoreStatuses,
} from '../operations/semaphore-calculator';
import { loadPeriodSchedulesMap, resolveScheduleDueDate } from '../operations/sunat-schedules-repo';
import { hErr } from './hierarchy-error';

interface CampaignMetricRow {
  worker_id: string | null;
  worker_name: string | null;
  ultimo_digito: number | null;
  regimen: TaxRegime;
  due_date: string | null;
  status: CampaignItemStatus;
}

interface ActiveClientFallbackRow {
  worker_id: string | null;
  worker_name: string | null;
  ultimo_digito: number | null;
  regimen: TaxRegime;
  es_prico: number;
}

interface EnTramiteClientRow {
  id: string;
  razon_social: string;
  dni_titular: string | null;
  regimen: TaxRegime;
  fecha_inicio: string | null;
  created_at: string;
}

function isOrderOverdue(dueAt: string, nowUtc: Date): boolean {
  const trimmed = dueAt.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const diff = computeDaysUntilDueLima(trimmed, nowUtc);
    return diff !== null && diff < 0;
  }
  const ts = Date.parse(trimmed);
  return Number.isFinite(ts) && ts < nowUtc.getTime();
}

function computeReferenceDateLima(fechaInicio: string | null, createdAt: string): string {
  if (fechaInicio && isValidIsoCalendarDate(fechaInicio.slice(0, 10))) {
    return fechaInicio.slice(0, 10);
  }
  const ts = Date.parse(createdAt);
  if (Number.isFinite(ts)) return getLimaDateParts(new Date(ts)).isoDate;
  return createdAt.slice(0, 10);
}

/** Construye reporte ejecutivo en tiempo real y alertas EN_TRAMITE > umbral (RF-36, RF-40). */
export function buildExecutiveReport(
  db: Database.Database,
  actor: AuthenticatedActor,
  query?: { periodYm?: string },
  nowUtc: Date = new Date(),
): ExecutiveReportDto {
  if (actor.role !== 'SUPERADMIN' && actor.role !== 'OPERATIONAL_ADMIN') {
    throw hErr(
      403,
      'FORBIDDEN_ROLE',
      'Reporte ejecutivo reservado para SUPERADMIN y OPERATIONAL_ADMIN.',
    );
  }

  const lima = getLimaDateParts(nowUtc);
  const periodYm = query?.periodYm ?? lima.periodYm;
  const settings = db
    .prepare("SELECT en_tramite_alert_days FROM studio_settings WHERE id = 'default'")
    .get() as { en_tramite_alert_days: number } | undefined;
  const thresholdDays = settings?.en_tramite_alert_days ?? 30;

  const itemSql =
    "SELECT COALESCE(ci.assigned_user_id, ca.user_id) AS worker_id, u.full_name AS worker_name, c.ultimo_digito, c.regimen, ci.due_date, ci.status FROM campaign_items ci JOIN campaigns cp ON cp.id = ci.campaign_id JOIN clients c ON c.id = ci.client_id LEFT JOIN client_assignments ca ON ca.client_id = c.id AND ca.is_active = 1 AND ca.assignment_role = 'PRIMARY_ACCOUNTANT' LEFT JOIN users u ON u.id = COALESCE(ci.assigned_user_id, ca.user_id) WHERE cp.period_ym = ? AND cp.status = 'ACTIVA' AND c.is_deleted = 0";
  const campaignRows = db.prepare(itemSql).all(periodYm) as CampaignMetricRow[];

  const workerMap = new Map<
    string,
    { userId: string | null; fullName: string; statuses: SemaphoreStatus[] }
  >();
  const digitBuckets: SemaphoreStatus[][] = Array.from({ length: 10 }, () => []);
  const regimeMap = new Map<TaxRegime, SemaphoreStatus[]>();
  const allStatuses: SemaphoreStatus[] = [];

  const pushMetric = (
    workerId: string | null,
    workerName: string | null,
    digit: number | null,
    regimen: TaxRegime,
    sem: SemaphoreStatus,
  ) => {
    allStatuses.push(sem);
    const wKey = workerId ?? '__UNASSIGNED__';
    const wEntry = workerMap.get(wKey) ?? {
      userId: workerId,
      fullName: workerName ?? 'Sin asignar',
      statuses: [],
    };
    wEntry.statuses.push(sem);
    workerMap.set(wKey, wEntry);
    if (digit !== null && digit >= 0 && digit <= 9) digitBuckets[digit]!.push(sem);
    const rList = regimeMap.get(regimen) ?? [];
    rList.push(sem);
    regimeMap.set(regimen, rList);
  };

  if (campaignRows.length > 0) {
    for (const r of campaignRows) {
      pushMetric(
        r.worker_id,
        r.worker_name,
        r.ultimo_digito,
        r.regimen,
        computeTaxSemaphoreStatus({ itemStatus: r.status, dueDateIso: r.due_date, nowUtc }),
      );
    }
  } else {
    const schedMap = loadPeriodSchedulesMap(db, periodYm);
    const clientSql =
      "SELECT ca.user_id AS worker_id, u.full_name AS worker_name, c.ultimo_digito, c.regimen, c.es_prico FROM clients c LEFT JOIN client_assignments ca ON ca.client_id = c.id AND ca.is_active = 1 AND ca.assignment_role = 'PRIMARY_ACCOUNTANT' LEFT JOIN users u ON u.id = ca.user_id WHERE c.lifecycle_status = 'ACTIVO' AND c.is_deleted = 0";
    for (const c of db.prepare(clientSql).all() as ActiveClientFallbackRow[]) {
      const due = resolveScheduleDueDate(schedMap, c.ultimo_digito, c.es_prico === 1);
      pushMetric(
        c.worker_id,
        c.worker_name,
        c.ultimo_digito,
        c.regimen,
        computeTaxSemaphoreStatus({ itemStatus: 'PENDIENTE', dueDateIso: due, nowUtc }),
      );
    }
  }

  const byWorker = Array.from(workerMap.values())
    .sort((a, b) =>
      a.userId === null ? 1 : b.userId === null ? -1 : a.fullName.localeCompare(b.fullName, 'es'),
    )
    .map((w) => ({
      userId: w.userId,
      fullName: w.fullName,
      summary: summarizeSemaphoreStatuses(w.statuses),
    }));
  const byDigit = digitBuckets.map((statuses, digit) => ({
    digit,
    summary: summarizeSemaphoreStatuses(statuses),
  }));
  const byRegime = TAX_REGIMES.filter((reg) => regimeMap.has(reg)).map((regimen) => ({
    regimen,
    summary: summarizeSemaphoreStatuses(regimeMap.get(regimen)!),
  }));

  const countOne = (sql: string) => (db.prepare(sql).get() as { cnt: number }).cnt;
  const openDueOrders = db
    .prepare(
      "SELECT due_at FROM direct_orders WHERE status IN ('EMITIDA', 'LEIDA', 'EN_PROGRESO') AND due_at IS NOT NULL",
    )
    .all() as Array<{ due_at: string }>;

  const tramiteRows = db
    .prepare(
      "SELECT id, razon_social, dni_titular, regimen, fecha_inicio, created_at FROM clients WHERE lifecycle_status = 'EN_TRAMITE' AND is_deleted = 0",
    )
    .all() as EnTramiteClientRow[];
  const enTramiteAlerts: EnTramiteAlertDto[] = [];
  for (const t of tramiteRows) {
    const refDate = computeReferenceDateLima(t.fecha_inicio, t.created_at);
    const diff = computeDaysUntilDueLima(refDate, nowUtc);
    const ageDays = diff !== null ? -diff : 0;
    if (ageDays > thresholdDays) {
      enTramiteAlerts.push({
        clientId: t.id,
        razonSocial: t.razon_social,
        dniTitular: t.dni_titular,
        regimen: t.regimen,
        referenceDate: refDate,
        ageDays,
        thresholdDays,
      });
    }
  }
  enTramiteAlerts.sort((a, b) => b.ageDays - a.ageDays);

  return {
    periodYm,
    generatedAtLima: lima.isoDate,
    enTramiteThresholdDays: thresholdDays,
    globalSemaphore: summarizeSemaphoreStatuses(allStatuses),
    byWorker,
    byDigit,
    byRegime,
    pendingTempPassesCount: countOne(
      "SELECT COUNT(*) AS cnt FROM temp_access_passes WHERE status = 'PENDIENTE'",
    ),
    escalatedFindingsCount: countOne(
      "SELECT COUNT(*) AS cnt FROM findings WHERE status = 'ESCALADO_JEFE'",
    ),
    openFindingsCount: countOne(
      "SELECT COUNT(*) AS cnt FROM findings WHERE status IN ('ABIERTO', 'EN_TRIAJE_CONTADOR', 'ESCALADO_JEFE')",
    ),
    activeDirectOrdersCount: countOne(
      "SELECT COUNT(*) AS cnt FROM direct_orders WHERE status IN ('EMITIDA', 'LEIDA', 'EN_PROGRESO')",
    ),
    overdueDirectOrdersCount: openDueOrders.filter((o) => isOrderOverdue(o.due_at, nowUtc)).length,
    enTramiteAlerts,
  };
}
