import {
  getLimaDateParts,
  sanitizeInvisibleSpaces,
  type Board09ClientRowDto,
  type Board09DigitGroupDto,
  type Board09Query,
  type Board09SummaryDto,
  type CampaignItemStatus,
  type PlameMode,
  type SemaphoreStatus,
  type SunatScheduleType,
  type TaxRegime,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import type { AuthenticatedActor } from '../auth/auth-middleware';
import {
  computeDaysUntilDueLima,
  computeTaxSemaphoreStatus,
  SEMAPHORE_RISK_PRIORITY,
  sortBySemaphoreRisk,
  summarizeSemaphoreStatuses,
} from './semaphore-calculator';
import {
  loadPeriodSchedulesMap,
  OperationsServiceError,
  resolveScheduleDueDate,
} from './sunat-schedules-repo';

interface BoardClientRow {
  id: string;
  ruc: string | null;
  ultimo_digito: number | null;
  razon_social: string;
  regimen: TaxRegime;
  plame_mode: PlameMode;
  sire_afecto: number;
  es_prico: number;
}

const isPortfolioScoped = (actor: AuthenticatedActor): boolean =>
  actor.role === 'ACCOUNTANT_WORKER' ||
  (actor.role === 'TRUSTED_REMOTE_ADMIN' && actor.secretScope !== 'GLOBAL');

/** Devuelve el Tablero Diario 0-9 con vencimientos oficiales de sunat_schedules y semaforo por rol. */
export function getDailyBoard09Summary(
  db: Database.Database,
  actor: AuthenticatedActor,
  params: Board09Query & { nowUtc?: Date },
): Board09SummaryDto {
  if (actor.role === 'TECH_SUPPORT') {
    throw new OperationsServiceError(
      403,
      'FORBIDDEN_ROLE',
      'Rol TECH_SUPPORT sin acceso operativo.',
    );
  }
  const nowUtc = params.nowUtc ?? new Date();
  const lima = getLimaDateParts(nowUtc);
  const periodYm = params.periodYm ?? lima.periodYm;
  const scheduleType: SunatScheduleType = params.scheduleType ?? 'GENERAL';

  if (
    params.campaignId &&
    !db.prepare('SELECT id FROM campaigns WHERE id = ?').get(params.campaignId)
  ) {
    throw new OperationsServiceError(404, 'CAMPAIGN_NOT_FOUND', 'Campana no existe.');
  }

  const clauses = ['c.is_deleted = 0', "c.lifecycle_status = 'ACTIVO'"];
  const sqlParams: unknown[] = [];
  if (isPortfolioScoped(actor)) {
    clauses.push(
      'EXISTS (SELECT 1 FROM client_assignments ca WHERE ca.client_id = c.id AND ca.user_id = ? AND ca.is_active = 1)',
    );
    sqlParams.push(actor.userId);
  }
  if (params.ultimoDigito !== undefined) {
    clauses.push('c.ultimo_digito = ?');
    sqlParams.push(params.ultimoDigito);
  }
  if (params.regimen) {
    clauses.push('c.regimen = ?');
    sqlParams.push(params.regimen);
  }
  if (params.assignedUserId) {
    clauses.push(
      'EXISTS (SELECT 1 FROM client_assignments cu WHERE cu.client_id = c.id AND cu.user_id = ? AND cu.is_active = 1)',
    );
    sqlParams.push(params.assignedUserId);
  }
  if (params.tagId) {
    clauses.push(
      'EXISTS (SELECT 1 FROM client_tag_links tl WHERE tl.client_id = c.id AND tl.tag_id = ?)',
    );
    sqlParams.push(params.tagId);
  }
  if (params.sireAfecto === '1' || params.sireAfecto === 'true') clauses.push('c.sire_afecto = 1');
  if (params.sireAfecto === '0' || params.sireAfecto === 'false') clauses.push('c.sire_afecto = 0');
  if (params.esPrico === '1' || params.esPrico === 'true') clauses.push('c.es_prico = 1');
  if (params.esPrico === '0' || params.esPrico === 'false') clauses.push('c.es_prico = 0');
  if (params.search && params.search.trim().length > 0) {
    const term = `%${sanitizeInvisibleSpaces(params.search)}%`;
    clauses.push("(COALESCE(c.ruc, '') LIKE ? OR c.razon_social LIKE ?)");
    sqlParams.push(term, term);
  }

  const clients = db
    .prepare(
      `SELECT c.id, c.ruc, c.ultimo_digito, c.razon_social, c.regimen, c.plame_mode, c.sire_afecto, c.es_prico FROM clients c WHERE ${clauses.join(' AND ')}`,
    )
    .all(...sqlParams) as BoardClientRow[];

  const scheduleMap = loadPeriodSchedulesMap(db, periodYm);
  const itemsSql = params.campaignId
    ? 'SELECT ci.client_id, ci.due_date, ci.status FROM campaign_items ci WHERE ci.campaign_id = ?'
    : "SELECT ci.client_id, ci.due_date, ci.status FROM campaign_items ci JOIN campaigns cp ON cp.id = ci.campaign_id WHERE cp.period_ym = ? AND cp.status = 'ACTIVA'";
  const rawItems = db.prepare(itemsSql).all(params.campaignId ?? periodYm) as Array<{
    client_id: string;
    due_date: string | null;
    status: CampaignItemStatus;
  }>;

  const itemsByClient = new Map<
    string,
    Array<{ due_date: string | null; status: CampaignItemStatus }>
  >();
  for (const row of rawItems) {
    const list = itemsByClient.get(row.client_id);
    if (list) list.push(row);
    else itemsByClient.set(row.client_id, [row]);
  }

  const buckets: Board09ClientRowDto[][] = Array.from({ length: 10 }, () => []);
  const withoutDigit: Board09ClientRowDto[] = [];
  const allStatuses: SemaphoreStatus[] = [];

  for (const cli of clients) {
    const scheduleDue = resolveScheduleDueDate(
      scheduleMap,
      cli.ultimo_digito,
      cli.es_prico === 1,
      undefined,
      scheduleType,
    );
    const cliItems = itemsByClient.get(cli.id);
    let bestStatus: CampaignItemStatus = 'PENDIENTE';
    let bestDue = scheduleDue;
    let bestSem = computeTaxSemaphoreStatus({
      itemStatus: 'PENDIENTE',
      dueDateIso: scheduleDue,
      nowUtc,
    });

    if (cliItems && cliItems.length > 0) {
      let bestPrio = Number.POSITIVE_INFINITY;
      for (const it of cliItems) {
        const due = it.due_date ?? scheduleDue;
        const sem = computeTaxSemaphoreStatus({ itemStatus: it.status, dueDateIso: due, nowUtc });
        const prio = SEMAPHORE_RISK_PRIORITY[sem];
        if (prio < bestPrio) {
          bestPrio = prio;
          bestSem = sem;
          bestStatus = it.status;
          bestDue = due;
        }
      }
    }

    allStatuses.push(bestSem);
    const rowDto: Board09ClientRowDto = {
      clientId: cli.id,
      ruc: cli.ruc,
      ultimoDigito: cli.ultimo_digito,
      razonSocial: cli.razon_social,
      regimen: cli.regimen,
      plameMode: cli.plame_mode,
      sireAfecto: cli.sire_afecto === 1,
      esPrico: cli.es_prico === 1,
      dueDate: bestDue,
      daysUntilDue: computeDaysUntilDueLima(bestDue, nowUtc),
      itemStatus: bestStatus,
      semaphoreStatus: bestSem,
    };

    if (cli.ultimo_digito !== null && cli.ultimo_digito >= 0 && cli.ultimo_digito <= 9) {
      buckets[cli.ultimo_digito]!.push(rowDto);
    } else {
      withoutDigit.push(rowDto);
    }
  }

  const groups: Board09DigitGroupDto[] = buckets.map((rows, digit) => {
    const sorted = sortBySemaphoreRisk(rows);
    return {
      digit,
      officialDueDate: scheduleMap.get(`${scheduleType}:${digit}`) ?? null,
      pricoDueDate: scheduleMap.get(`BUENOS_CONTRIBUYENTES:${digit}`) ?? null,
      summary: summarizeSemaphoreStatuses(sorted.map((r) => r.semaphoreStatus)),
      clients: sorted,
    };
  });

  return {
    periodYm,
    scheduleType,
    generatedAtLima: lima.isoDate,
    summary: summarizeSemaphoreStatuses(allStatuses),
    groups,
    withoutDigit: sortBySemaphoreRisk(withoutDigit),
  };
}
