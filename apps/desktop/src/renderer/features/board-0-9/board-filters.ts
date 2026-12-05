import type { OfficialPortalCode, PortfolioScope, UserRole } from '@contabcore/shared';
import { isWorkerRestrictedPortfolio, type ClientLifecycleStatus } from '@contabcore/shared';
import { pushToast } from '../../hooks/useToastStore';
import type { BoardClientItem, BoardFiltersState, BoardTabId } from '../../hooks/useWorkspaceStore';
import type { OperationsBridgeApi } from '../../services/operations-bridge';

export type SolHealthFilterKey = 'READY' | 'MISSING' | 'REJECTED';

export interface SolHealthMeta {
  key: SolHealthFilterKey | 'NO_RUC';
  colorCls: string;
  title: string;
  label: string;
}

/** Resuelve el estado consolidado de Clave SOL (o DNI en 4TA) alineado con UI, filtros y CSV. */
export function resolveClientSolHealthKey(client: BoardClientItem): SolHealthFilterKey | 'NO_RUC' {
  if (!client.ruc || !client.ruc.trim()) return 'NO_RUC';
  const rejected =
    client.sunatSolHealth === 'RECHAZADA' ||
    (client.sunatSolHealth === undefined && client.vaultHealthStatus === 'RECHAZADA');
  if (rejected) return 'REJECTED';
  const hasCode =
    client.regimen === '4TA'
      ? Boolean(client.availableVaultCodes?.some((c) => c === 'SUNAT_SOL' || c === 'SUNAT_DNI'))
      : Boolean(client.availableVaultCodes?.includes('SUNAT_SOL'));
  const ready =
    client.hasSunatSol === true ||
    hasCode ||
    (client.hasSunatSol === undefined && client.vaultHealthStatus === 'OK');
  return ready ? 'READY' : 'MISSING';
}

export function resolveSolHealthMeta(client: BoardClientItem): SolHealthMeta {
  const key = resolveClientSolHealthKey(client);
  if (key === 'NO_RUC') {
    return {
      key,
      colorCls: 'bg-slate-300',
      label: 'Sin RUC',
      title: 'Sin RUC asignado: registre el RUC para habilitar portales SUNAT',
    };
  }
  if (key === 'REJECTED') {
    return {
      key,
      colorCls: 'bg-red-600',
      label: 'Rechazada',
      title: 'Clave SOL rechazada por SUNAT: actualice en Ficha 360°',
    };
  }
  if (key === 'READY') {
    return {
      key,
      colorCls: 'bg-emerald-600',
      label: 'Lista',
      title: 'Clave SOL guardada y lista',
    };
  }
  return {
    key,
    colorCls: 'bg-amber-400',
    label: 'Sin clave',
    title: 'Sin Clave SOL registrada en bóveda',
  };
}

/** Indica si existe algun filtro secundario activo en el Tablero 0-9. */
export function hasBoardActiveFilters(filters: BoardFiltersState): boolean {
  return (
    filters.search.trim().length > 0 ||
    filters.regimen !== 'ALL' ||
    filters.plameFilter !== 'ALL' ||
    filters.sireFilter !== 'ALL' ||
    filters.tag !== 'ALL' ||
    filters.responsibleUserId !== 'ALL' ||
    filters.digitFilter !== 'ALL' ||
    filters.solHealthFilter !== 'ALL' ||
    filters.posibleRetornoOnly ||
    filters.suspendedSubStatus !== 'ALL'
  );
}

/** Calcula conteo de empresas por digito 0..9 para la barra de salto rapido. */
export function countBoardDigits(clients: readonly BoardClientItem[]): Record<number, number> {
  const counts: Record<number, number> = {
    0: 0,
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
    6: 0,
    7: 0,
    8: 0,
    9: 0,
  };
  for (const c of clients) {
    if (typeof c.ultimoDigito === 'number' && c.ultimoDigito >= 0 && c.ultimoDigito <= 9) {
      counts[c.ultimoDigito] = (counts[c.ultimoDigito] ?? 0) + 1;
    }
  }
  return counts;
}

/** Extrae opciones unicas de responsables presentes en la cartera cargada. */
export function extractBoardResponsibles(
  clients: readonly BoardClientItem[],
): Array<{ id: string; label: string }> {
  const map = new Map<string, string>();
  for (const c of clients) {
    const key = c.assignedUserId ?? c.assignedUserName;
    if (key && c.assignedUserName) map.set(key, c.assignedUserName);
  }
  return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
}

export interface PresenceConflictItem {
  userId: string;
  userDisplayName: string;
  portalCode: string;
  startedAt: string | null;
}

/** Consulta colisiones en vivo de otros colegas antes de abrir un portal SUNAT. */
export async function resolvePresenceConflicts(
  client: BoardClientItem,
  portalCode: OfficialPortalCode,
  currentUserId: string,
  operationsBridge?: OperationsBridgeApi,
): Promise<PresenceConflictItem[]> {
  if (client.activePresence && client.activePresence.userId !== currentUserId) {
    return [
      {
        userId: client.activePresence.userId,
        userDisplayName: client.activePresence.userFullName,
        portalCode: client.activePresence.portalCode,
        startedAt: client.activePresence.startedAt ?? null,
      },
    ];
  }
  if (!operationsBridge) return [];
  try {
    const res = await operationsBridge.getActivePresence({ clientId: client.id, portalCode });
    if (res.collision?.collisionDetected && res.collision.conflictingUsers.length > 0) {
      return res.collision.conflictingUsers.map((u) => ({
        userId: u.userId,
        userDisplayName: u.userDisplayName,
        portalCode,
        startedAt: u.startedAt,
      }));
    }
    return res.items
      .filter((s) => s.userId !== currentUserId && s.clientId === client.id)
      .map((s) => ({
        userId: s.userId,
        userDisplayName: s.userDisplayName,
        portalCode: s.portalCode,
        startedAt: s.startedAt,
      }));
  } catch {
    return [];
  }
}

/** Copia el RUC al portapapeles y muestra un Toast confirmatorio. */
export function copyClientRucToClipboard(ruc: string | null, razonSocial?: string): void {
  if (!ruc) return;
  void navigator.clipboard?.writeText(ruc).catch(() => undefined);
  pushToast({
    tone: 'success',
    title: 'RUC copiado al portapapeles',
    description: razonSocial ? `${ruc} · ${razonSocial}` : ruc,
  });
}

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
    if (
      filters.activeTab !== 'RENTA_4TA' &&
      filters.regimen !== 'ALL' &&
      c.regimen !== filters.regimen
    ) {
      return false;
    }
    if (filters.digitFilter !== 'ALL' && c.ultimoDigito !== filters.digitFilter) return false;
    if (
      filters.solHealthFilter !== 'ALL' &&
      resolveClientSolHealthKey(c) !== filters.solHealthFilter
    ) {
      return false;
    }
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
    if (filters.responsibleUserId === 'UNASSIGNED') {
      if (c.assignedUserId || c.assignedUserName) return false;
    } else if (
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
