import {
  isWorkerRestrictedPortfolio,
  type ClientLifecycleStatus,
  type PortfolioScope,
  type UserRole,
} from '@contabcore/shared';
import type { BoardClientItem, BoardFiltersState, BoardTabId } from '../../hooks/useWorkspaceStore';

const MONTH_ABBR = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
] as const;

export const getClientRowTestId = (client: Pick<BoardClientItem, 'id' | 'ruc'>): string =>
  client.ruc ? `client-row-${client.ruc}` : `client-row-${client.id}`;

/** Formatea una fecha oficial ISO AAAA-MM-DD desde sunat_schedules sin fabricar fechas sinteticas. */
export function formatOfficialDueDateIso(isoDate: string | null | undefined): string | null {
  if (!isoDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const monthIdx = Number(match[2]) - 1;
  const abbr = MONTH_ABBR[monthIdx];
  if (!abbr) return null;
  return `${match[3]}-${abbr}-${match[1]}`;
}

/** Clases Tailwind diferenciadas para badge de estado operativo (respetando la paleta corporativa). */
export function getLifecycleBadgeClass(status: ClientLifecycleStatus): string {
  if (status === 'ACTIVO') return 'border-emerald-300 bg-emerald-50 text-emerald-900';
  if (status === 'EN_TRAMITE') return 'border-sky-300 bg-sky-50 text-sky-900';
  if (status === 'SUSPENDIDO_TEMPORAL') return 'border-amber-300 bg-amber-100 text-amber-950';
  if (status === 'BAJA_DEFINITIVA') return 'border-red-300 bg-red-100 text-red-900';
  return 'border-rose-300 bg-rose-100 text-rose-900';
}

export function matchesBoardTab(client: BoardClientItem, tab: BoardTabId): boolean {
  if (tab === 'ACTIVOS') return client.lifecycleStatus === 'ACTIVO';
  if (tab === 'EN_TRAMITE') return client.lifecycleStatus === 'EN_TRAMITE';
  if (tab === 'RENTA_4TA') {
    return (
      client.regimen === '4TA' &&
      (client.lifecycleStatus === 'ACTIVO' || client.lifecycleStatus === 'EN_TRAMITE')
    );
  }
  return (
    client.lifecycleStatus === 'SUSPENDIDO_TEMPORAL' ||
    client.lifecycleStatus === 'BAJA_DEFINITIVA' ||
    client.lifecycleStatus === 'BAJA_OFICIO'
  );
}

export function countClientsByTab(
  clients: readonly BoardClientItem[],
  onlyMyPortfolio: boolean,
  userRole: UserRole,
  portfolioScope?: PortfolioScope | null,
): Record<BoardTabId, number> {
  const scoped =
    isWorkerRestrictedPortfolio(userRole, portfolioScope) || onlyMyPortfolio
      ? clients.filter((c) => Boolean(c.isAssignedToCurrentUser))
      : clients;
  return {
    ACTIVOS: scoped.filter((c) => matchesBoardTab(c, 'ACTIVOS')).length,
    EN_TRAMITE: scoped.filter((c) => matchesBoardTab(c, 'EN_TRAMITE')).length,
    RENTA_4TA: scoped.filter((c) => matchesBoardTab(c, 'RENTA_4TA')).length,
    SUSPENDIDOS: scoped.filter((c) => matchesBoardTab(c, 'SUSPENDIDOS')).length,
  };
}

/** Filtra clientes del Tablero 0-9 respetando pestana activa, RN-05 y posible_retorno. */
export function filterBoardClients(
  clients: readonly BoardClientItem[],
  filters: BoardFiltersState,
  userRole: UserRole,
  portfolioScope?: PortfolioScope | null,
): BoardClientItem[] {
  const enforcePortfolio =
    isWorkerRestrictedPortfolio(userRole, portfolioScope) || filters.onlyMyPortfolio;
  const query = filters.search.trim().toLowerCase();

  return clients.filter((c) => {
    if (enforcePortfolio && !c.isAssignedToCurrentUser) return false;
    if (!matchesBoardTab(c, filters.activeTab)) return false;
    if (
      filters.activeTab === 'SUSPENDIDOS' &&
      filters.suspendedSubStatus !== 'ALL' &&
      c.lifecycleStatus !== filters.suspendedSubStatus
    ) {
      return false;
    }
    if (
      filters.activeTab === 'SUSPENDIDOS' &&
      filters.posibleRetornoOnly &&
      (c.lifecycleStatus !== 'SUSPENDIDO_TEMPORAL' || !c.posibleRetorno)
    ) {
      return false;
    }
    if (filters.regimen !== 'ALL' && c.regimen !== filters.regimen) return false;
    if (filters.plameFilter === 'WITH_PLAME' && c.plameMode === 'NO') return false;
    if (
      filters.plameFilter !== 'ALL' &&
      filters.plameFilter !== 'WITH_PLAME' &&
      c.plameMode !== filters.plameFilter
    ) {
      return false;
    }
    if (filters.sireFilter === 'SIRE_ONLY' && !c.sireAfecto) return false;
    if (filters.sireFilter === 'NON_SIRE' && c.sireAfecto) return false;
    if (
      filters.tag !== 'ALL' &&
      !c.tags.some((t) => t.toLowerCase() === filters.tag.toLowerCase())
    ) {
      return false;
    }
    if (
      filters.responsibleUserId !== 'ALL' &&
      (c.assignedUserId ?? c.assignedUserName ?? '') !== filters.responsibleUserId
    ) {
      return false;
    }
    if (query) {
      const hay = [
        c.ruc ?? '',
        c.razonSocial,
        c.nombreComercial ?? '',
        c.dniTitular ?? '',
        c.telefono ?? '',
        ...c.tags,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}
