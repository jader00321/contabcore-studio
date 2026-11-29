import type { UserRole } from '@contabcore/shared';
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

/** Calcula etiqueta de fecha de vencimiento SUNAT por periodo AAAA-MM y digito 0..9. */
export function getDueDateLabelForDigit(periodYm: string, digit: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodYm);
  if (!match) return `Digito ${digit}`;
  let year = Number(match[1]);
  let month = Number(match[2]) + 1;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  const day = 14 + digit;
  const abbr = MONTH_ABBR[month - 1] ?? 'Ene';
  return `${String(day).padStart(2, '0')}-${abbr}-${year}`;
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
): Record<BoardTabId, number> {
  const scoped =
    userRole === 'ACCOUNTANT_WORKER' || onlyMyPortfolio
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
): BoardClientItem[] {
  const enforcePortfolio = userRole === 'ACCOUNTANT_WORKER' || filters.onlyMyPortfolio;
  const query = filters.search.trim().toLowerCase();

  return clients.filter((c) => {
    if (enforcePortfolio && !c.isAssignedToCurrentUser) return false;
    if (!matchesBoardTab(c, filters.activeTab)) return false;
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
