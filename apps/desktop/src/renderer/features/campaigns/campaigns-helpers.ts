import {
  isValidIsoCalendarDate,
  type CampaignItemDto,
  type CampaignType,
  type SemaphoreStatus,
  type SemaphoreSummaryDto,
  type SunatScheduleDto,
  type SunatScheduleType,
  type UpsertSunatScheduleEntry,
} from '@contabcore/shared';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';
import {
  OperationsBridgeError,
  type CampaignUniversePreviewDto,
} from '../../services/operations-bridge';

export const SCHEDULE_MONTHS = [
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
] as const;

export const SCHEDULE_DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export const SEMAPHORE_RISK_ORDER: Record<SemaphoreStatus, number> = {
  VENCIDO: 0,
  CRITICO_HOY: 1,
  POR_VENCER: 2,
  PENDIENTE_LEJANO: 3,
  PRESENTADO: 4,
  NO_APLICA: 5,
};

/** Calcula resumen porcentual local del Semaforo para actualizacion instantanea. */
export function summarizeCampaignItems(items: readonly CampaignItemDto[]): SemaphoreSummaryDto {
  const c = {
    PRESENTADO: 0,
    NO_APLICA: 0,
    PENDIENTE_LEJANO: 0,
    POR_VENCER: 0,
    CRITICO_HOY: 0,
    VENCIDO: 0,
  };
  for (const item of items) c[item.semaphoreStatus] += 1;
  const total = items.length;
  const closed = c.PRESENTADO + c.NO_APLICA;
  return {
    total,
    presentado: c.PRESENTADO,
    noAplica: c.NO_APLICA,
    pendienteLejano: c.PENDIENTE_LEJANO,
    porVencer: c.POR_VENCER,
    criticoHoy: c.CRITICO_HOY,
    vencido: c.VENCIDO,
    completionPercent: total > 0 ? Math.round((closed / total) * 100) : 0,
  };
}

/** Filtra items de campana y ordena por prioridad de riesgo del Semaforo. */
export function filterAndSortCampaignItems(
  items: readonly CampaignItemDto[],
  filters: {
    semaphore: SemaphoreStatus | 'ALL';
    digit: number | 'ALL';
    responsible: string;
    search: string;
  },
): CampaignItemDto[] {
  const q = filters.search.trim().toLowerCase();
  return items
    .filter((item) => {
      if (filters.semaphore !== 'ALL' && item.semaphoreStatus !== filters.semaphore) return false;
      if (filters.digit !== 'ALL' && item.ultimoDigito !== filters.digit) return false;
      if (filters.responsible !== 'ALL' && item.assignedUserId !== filters.responsible)
        return false;
      if (q && !item.razonSocial.toLowerCase().includes(q) && !(item.ruc ?? '').includes(q)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const riskDiff =
        SEMAPHORE_RISK_ORDER[a.semaphoreStatus] - SEMAPHORE_RISK_ORDER[b.semaphoreStatus];
      if (riskDiff !== 0) return riskDiff;
      const da = a.dueDate ?? '9999-12-31';
      const db = b.dueDate ?? '9999-12-31';
      return da !== db ? da.localeCompare(db) : a.razonSocial.localeCompare(b.razonSocial);
    });
}

/** Construye mapa editable Mes x Digito y valida fechas ISO reales inline. */
export function buildScheduleGridMap(
  schedules: readonly SunatScheduleDto[],
  fiscalYear: number,
  scheduleType: SunatScheduleType,
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const s of schedules) {
    if (s.fiscalYear === fiscalYear && s.scheduleType === scheduleType) {
      next[`${s.periodYm}:${s.ultimoDigito}`] = s.dueDate;
    }
  }
  return next;
}

export function validateScheduleCells(
  cells: Readonly<Record<string, string>>,
  fiscalYear: number,
  scheduleType: SunatScheduleType,
): { invalidKeys: Set<string>; validEntries: UpsertSunatScheduleEntry[] } {
  const invalidKeys = new Set<string>();
  for (const [key, raw] of Object.entries(cells)) {
    const val = raw.trim();
    if (val && !isValidIsoCalendarDate(val)) invalidKeys.add(key);
  }
  const validEntries: UpsertSunatScheduleEntry[] = [];
  for (const m of SCHEDULE_MONTHS) {
    const periodYm = `${fiscalYear}-${m}`;
    for (const d of SCHEDULE_DIGITS) {
      const val = (cells[`${periodYm}:${d}`] ?? '').trim();
      if (val && isValidIsoCalendarDate(val)) {
        validEntries.push({ fiscalYear, periodYm, scheduleType, ultimoDigito: d, dueDate: val });
      }
    }
  }
  return { invalidKeys, validEntries };
}

export function formatScheduleError(err: unknown, fallback: string): string {
  const baseMsg = err instanceof Error ? err.message : fallback;
  if (err instanceof OperationsBridgeError && Array.isArray(err.details)) {
    const list = (err.details as Array<{ line?: number; message?: string }>)
      .map((d) => `L${d.line}: ${d.message}`)
      .join('; ');
    return list ? `${baseMsg} (${list})` : baseMsg;
  }
  return baseMsg;
}

/** Calcula localmente el conteo estimado de empresas activas elegibles como respaldo offline. */
export function computeLocalCampaignUniversePreview(
  clients: readonly BoardClientItem[],
  campaignType: CampaignType,
): CampaignUniversePreviewDto {
  const active = clients.filter((c) => c.lifecycleStatus === 'ACTIVO');
  const eligible = active.filter((c) => {
    if (campaignType === 'PDT_621_SIRE') {
      return c.regimen === 'RMT' || c.regimen === 'RE' || c.regimen === 'RG' || c.sireAfecto;
    }
    if (campaignType === 'PLAME_AFP_ONP') return c.plameMode !== 'NO';
    if (campaignType === 'RENTA_ANUAL') {
      return c.regimen === 'RMT' || c.regimen === 'RG' || c.regimen === '4TA';
    }
    return true;
  });
  return {
    campaignType,
    eligibleCount: eligible.length,
    totalActiveClients: active.length,
  };
}
