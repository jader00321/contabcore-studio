import {
  getLimaDateParts,
  isValidIsoCalendarDate,
  SEMAPHORE_STATUSES,
  type CampaignItemStatus,
  type SemaphoreStatus,
  type SemaphoreSummaryDto,
} from '@contabcore/shared';

const MS_PER_CALENDAR_DAY = 86_400_000;
const DEFAULT_NEAR_THRESHOLD_DAYS = 3;

/** Orden deterministico de prioridad por riesgo tributario (menor indice = mayor urgencia). */
export const SEMAPHORE_RISK_PRIORITY: Readonly<Record<SemaphoreStatus, number>> = {
  VENCIDO: 0,
  CRITICO_HOY: 1,
  POR_VENCER: 2,
  PENDIENTE_LEJANO: 3,
  PRESENTADO: 4,
  NO_APLICA: 5,
};

export interface ComputeTaxSemaphoreInput {
  itemStatus?: CampaignItemStatus | string | null;
  dueDateIso?: string | null;
  nowUtc?: Date;
  nearThresholdDays?: number;
  hasEvidence?: boolean;
}

export interface SemaphoreSortableItem {
  semaphoreStatus?: SemaphoreStatus;
  status?: SemaphoreStatus | CampaignItemStatus | string;
  dueDate?: string | null;
  razonSocial?: string | null;
}

const SEMAPHORE_SET = new Set<string>(SEMAPHORE_STATUSES);

function parseDueDateParts(
  dueDateIso: string | null | undefined,
): { year: number; month: number; day: number } | null {
  if (!dueDateIso) return null;
  const datePart = dueDateIso.trim().slice(0, 10);
  if (!isValidIsoCalendarDate(datePart)) return null;
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d) return null;
  return { year: y, month: m, day: d };
}

/**
 * Calcula dias calendario entre hoy (America/Lima UTC-5) y dueDateIso (YYYY-MM-DD).
 * Retorna negativo si ya vencio, 0 si vence hoy en Lima, positivo si vence a futuro.
 */
export function computeDaysUntilDueLima(
  dueDateIso: string | null | undefined,
  nowUtc: Date = new Date(),
): number | null {
  const due = parseDueDateParts(dueDateIso);
  if (!due) return null;
  const limaToday = getLimaDateParts(nowUtc);
  const todayMidnightUtc = Date.UTC(limaToday.year, limaToday.month - 1, limaToday.day);
  const dueMidnightUtc = Date.UTC(due.year, due.month - 1, due.day);
  return Math.round((dueMidnightUtc - todayMidnightUtc) / MS_PER_CALENDAR_DAY);
}

/**
 * Calcula deterministicamente el estado del Semaforo Tributario de 6 estados en zona America/Lima.
 */
export function computeTaxSemaphoreStatus(input: ComputeTaxSemaphoreInput): SemaphoreStatus {
  if (input.itemStatus === 'PRESENTADO' || input.hasEvidence === true) {
    return 'PRESENTADO';
  }
  if (input.itemStatus === 'NO_APLICA') {
    return 'NO_APLICA';
  }

  const nearDays =
    typeof input.nearThresholdDays === 'number' &&
    Number.isInteger(input.nearThresholdDays) &&
    input.nearThresholdDays >= 0
      ? input.nearThresholdDays
      : DEFAULT_NEAR_THRESHOLD_DAYS;

  const daysDiff = computeDaysUntilDueLima(input.dueDateIso, input.nowUtc ?? new Date());
  if (daysDiff === null) {
    return 'PENDIENTE_LEJANO';
  }
  if (daysDiff < 0) {
    return 'VENCIDO';
  }
  if (daysDiff === 0) {
    return 'CRITICO_HOY';
  }
  if (daysDiff <= nearDays) {
    return 'POR_VENCER';
  }
  return 'PENDIENTE_LEJANO';
}

function resolveItemSemaphore(item: SemaphoreSortableItem): SemaphoreStatus {
  if (item.semaphoreStatus && SEMAPHORE_SET.has(item.semaphoreStatus)) {
    return item.semaphoreStatus;
  }
  if (item.status && SEMAPHORE_SET.has(item.status)) {
    return item.status as SemaphoreStatus;
  }
  return 'PENDIENTE_LEJANO';
}

/**
 * Ordena items deterministicamente por riesgo tributario:
 * VENCIDO -> CRITICO_HOY -> POR_VENCER -> PENDIENTE_LEJANO -> PRESENTADO -> NO_APLICA.
 */
export function sortBySemaphoreRisk<T extends SemaphoreSortableItem>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const prioA = SEMAPHORE_RISK_PRIORITY[resolveItemSemaphore(a)];
    const prioB = SEMAPHORE_RISK_PRIORITY[resolveItemSemaphore(b)];
    if (prioA !== prioB) return prioA - prioB;

    const dueA = a.dueDate ?? '9999-12-31';
    const dueB = b.dueDate ?? '9999-12-31';
    if (dueA !== dueB) return dueA.localeCompare(dueB);

    return (a.razonSocial ?? '').localeCompare(b.razonSocial ?? '', 'es', { sensitivity: 'base' });
  });
}

/**
 * Agrega contadores de los 6 estados del semaforo y porcentaje de cumplimiento.
 */
export function summarizeSemaphoreStatuses(
  statuses: readonly SemaphoreStatus[],
): SemaphoreSummaryDto {
  const counts: SemaphoreSummaryDto = {
    total: statuses.length,
    presentado: 0,
    noAplica: 0,
    pendienteLejano: 0,
    porVencer: 0,
    criticoHoy: 0,
    vencido: 0,
    completionPercent: 0,
  };

  for (const status of statuses) {
    switch (status) {
      case 'PRESENTADO':
        counts.presentado += 1;
        break;
      case 'NO_APLICA':
        counts.noAplica += 1;
        break;
      case 'PENDIENTE_LEJANO':
        counts.pendienteLejano += 1;
        break;
      case 'POR_VENCER':
        counts.porVencer += 1;
        break;
      case 'CRITICO_HOY':
        counts.criticoHoy += 1;
        break;
      case 'VENCIDO':
        counts.vencido += 1;
        break;
    }
  }

  const applicable = counts.total - counts.noAplica;
  if (counts.total === 0) {
    counts.completionPercent = 0;
  } else if (applicable <= 0) {
    counts.completionPercent = 100;
  } else {
    counts.completionPercent = Math.round((counts.presentado / applicable) * 100);
  }
  return counts;
}

/** Evaluador con reloj inyectable para pruebas deterministicas de fecha/hora en America/Lima. */
export function createSemaphoreEvaluator(nowProvider: () => Date = () => new Date()) {
  return {
    getTodayLimaIso(): string {
      return getLimaDateParts(nowProvider()).isoDate;
    },
    computeStatus(
      input: Omit<ComputeTaxSemaphoreInput, 'nowUtc'> & { nowUtc?: Date },
    ): SemaphoreStatus {
      return computeTaxSemaphoreStatus({
        ...input,
        nowUtc: input.nowUtc ?? nowProvider(),
      });
    },
    computeDaysUntilDue(dueDateIso: string | null | undefined, nowUtc?: Date): number | null {
      return computeDaysUntilDueLima(dueDateIso, nowUtc ?? nowProvider());
    },
  };
}
