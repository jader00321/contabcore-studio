import {
  getLimaDateParts,
  type ClientLifecycleStatus,
  type OfficialPortalCode,
  type PlameMode,
  type SemaphoreStatus,
  type TaxRegime,
  type VaultPortalCode,
} from '@contabcore/shared';

export type BoardTabId = 'ACTIVOS' | 'EN_TRAMITE' | 'RENTA_4TA' | 'SUSPENDIDOS';
export type BoardViewMode = 'GROUPS_0_9' | 'TABLE';
export type SuspendedSubStatusFilter =
  'ALL' | 'SUSPENDIDO_TEMPORAL' | 'BAJA_DEFINITIVA' | 'BAJA_OFICIO';

export interface BoardClientItem {
  id: string;
  ruc: string | null;
  razonSocial: string;
  nombreComercial?: string | null;
  dniTitular: string | null;
  ultimoDigito: number | null;
  lifecycleStatus: ClientLifecycleStatus;
  posibleRetorno: boolean;
  regimen: TaxRegime;
  plameMode: PlameMode;
  sireAfecto: boolean;
  esPrico: boolean;
  telefono?: string | null;
  daysInTramite?: number;
  assignedUserId?: string | null;
  assignedUserName?: string | null;
  isAssignedToCurrentUser?: boolean;
  tags: readonly string[];
  semaphoreStatus?: SemaphoreStatus;
  vaultHealthStatus?: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR';
  availableVaultCodes?: readonly VaultPortalCode[];
  hasSunatSol?: boolean;
  sunatSolHealth?: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR' | null;
  activePresence?: {
    userId: string;
    userFullName: string;
    portalCode: string;
    startedAt?: string;
  } | null;
}

export interface BoardFiltersState {
  activeTab: BoardTabId;
  onlyMyPortfolio: boolean;
  posibleRetornoOnly: boolean;
  suspendedSubStatus: SuspendedSubStatusFilter;
  search: string;
  regimen: TaxRegime | 'ALL';
  plameFilter: 'ALL' | 'WITH_PLAME' | PlameMode;
  sireFilter: 'ALL' | 'SIRE_ONLY' | 'NON_SIRE';
  tag: string;
  responsibleUserId: string;
  digitFilter: number | 'ALL';
  solHealthFilter: 'ALL' | 'READY' | 'MISSING' | 'REJECTED';
  viewMode: BoardViewMode;
  periodYm: string;
}

export interface PortalNavigationSnapshot {
  canGoBack: boolean;
  canGoForward: boolean;
  currentHost: string | null;
  pageTitle: string | null;
}

export interface PortalSessionTab {
  id: string;
  clientId: string;
  ruc: string | null;
  razonSocial: string;
  ultimoDigito: number | null;
  portalCode: OfficialPortalCode;
  dualChoice16?: 'RNP_OSCE' | 'SENCICO';
  partitionId: string;
  isHibernated: boolean;
  lastActiveAt: number;
  captchaRequired: boolean;
  keyRejected: boolean;
  missingCredential?: boolean;
  inlinePdfUrl: string | null;
  lastDownload: { relativePath: string; fileName: string; downloadedAt: string } | null;
  tempPassExpiresAt?: string | null;
  isLoading?: boolean;
  errorMessage?: string | null;
  navigation?: PortalNavigationSnapshot;
  webmailProvider?: 'MICROSOFT' | 'GMAIL' | 'YAHOO' | 'CORPORATE' | 'GENERIC' | null;
  webmailSuggestedUrls?: ReadonlyArray<{ label: string; url: string }>;
}

export interface OpenPortalTabInput {
  id?: string;
  clientId: string;
  ruc: string | null;
  razonSocial: string;
  ultimoDigito?: number | null;
  portalCode: OfficialPortalCode;
  dualChoice16?: 'RNP_OSCE' | 'SENCICO';
  keyRejected?: boolean;
  missingCredential?: boolean;
  nowMs?: number;
}

export const MAX_LIVE_TABS = 6;
export const MAX_SOFT_TABS = 8;
export const IDLE_HIBERNATE_MS = 10 * 60 * 1000;

export const resolveClientPartitionId = (clientId: string, ruc: string | null): string =>
  typeof ruc === 'string' && /^\d{11}$/.test(ruc.trim())
    ? `persist:ruc_${ruc.trim()}`
    : `persist:client_${clientId}`;

export const deriveUltimoDigito = (ruc: string | null): number | null =>
  typeof ruc === 'string' && /^\d{11}$/.test(ruc.trim()) ? Number(ruc.trim().charAt(10)) : null;

export const getDefaultPortalForClient = (regimen: TaxRegime): OfficialPortalCode =>
  regimen === '4TA' ? 'SUNAT_SOL_SEE' : 'SUNAT_SOL_BUZON';

export const createInitialBoardFilters = (): BoardFiltersState => ({
  activeTab: 'ACTIVOS',
  onlyMyPortfolio: false,
  posibleRetornoOnly: false,
  suspendedSubStatus: 'ALL',
  search: '',
  regimen: 'ALL',
  plameFilter: 'ALL',
  sireFilter: 'ALL',
  tag: 'ALL',
  responsibleUserId: 'ALL',
  digitFilter: 'ALL',
  solHealthFilter: 'ALL',
  viewMode: 'GROUPS_0_9',
  periodYm: getLimaDateParts(new Date()).periodYm,
});

/** Aplica politica de memoria WebContentsView: 1..6 activas, hibernacion >10m en 7..8 y aviso >8. */
export function applyTabMemoryPolicy(
  tabs: readonly PortalSessionTab[],
  activeTabId: string | null,
  nowMs = Date.now(),
  idleMs = IDLE_HIBERNATE_MS,
): { tabs: PortalSessionTab[]; memoryLimitWarning: boolean } {
  const next = tabs.map((t) => ({ ...t }));
  const live = next.filter((t) => !t.isHibernated);
  if (live.length > MAX_LIVE_TABS) {
    const candidates = live
      .filter((t) => t.id !== activeTabId && nowMs - t.lastActiveAt >= idleMs)
      .sort((a, b) => a.lastActiveAt - b.lastActiveAt);
    for (let i = 0; i < Math.min(live.length - MAX_LIVE_TABS, candidates.length); i++) {
      candidates[i]!.isHibernated = true;
    }
  }
  return { tabs: next, memoryLimitWarning: next.length > MAX_SOFT_TABS };
}

export function openPortalTabInList(tabs: readonly PortalSessionTab[], input: OpenPortalTabInput) {
  const nowMs = input.nowMs ?? Date.now();
  const normalizedRuc =
    typeof input.ruc === 'string' && input.ruc.trim().length > 0 ? input.ruc.trim() : null;
  const existing = tabs.find(
    (t) =>
      (input.id && t.id === input.id) ||
      t.clientId === input.clientId ||
      (Boolean(normalizedRuc) && t.ruc === normalizedRuc),
  );
  const id = existing?.id ?? input.id ?? `view-${input.clientId}-${input.portalCode}`;
  const portalChanged = Boolean(existing && existing.portalCode !== input.portalCode);
  const activeTab: PortalSessionTab = existing
    ? {
        ...existing,
        ruc: input.ruc ?? existing.ruc,
        razonSocial: input.razonSocial || existing.razonSocial,
        ultimoDigito: input.ultimoDigito ?? existing.ultimoDigito,
        portalCode: input.portalCode,
        ...(input.dualChoice16
          ? { dualChoice16: input.dualChoice16 }
          : portalChanged
            ? { dualChoice16: undefined }
            : {}),
        isHibernated: false,
        lastActiveAt: nowMs,
        captchaRequired: portalChanged ? false : existing.captchaRequired,
        keyRejected:
          input.keyRejected !== undefined
            ? input.keyRejected
            : portalChanged
              ? false
              : existing.keyRejected,
        missingCredential:
          input.missingCredential !== undefined
            ? input.missingCredential
            : portalChanged
              ? false
              : existing.missingCredential,
        errorMessage: portalChanged ? null : existing.errorMessage,
        ...(portalChanged
          ? { navigation: undefined, webmailProvider: null, webmailSuggestedUrls: undefined }
          : {}),
      }
    : {
        id,
        clientId: input.clientId,
        ruc: input.ruc,
        razonSocial: input.razonSocial,
        ultimoDigito: input.ultimoDigito ?? deriveUltimoDigito(input.ruc),
        portalCode: input.portalCode,
        ...(input.dualChoice16 ? { dualChoice16: input.dualChoice16 } : {}),
        partitionId: resolveClientPartitionId(input.clientId, input.ruc),
        isHibernated: false,
        lastActiveAt: nowMs,
        captchaRequired: false,
        keyRejected: Boolean(input.keyRejected),
        missingCredential: Boolean(input.missingCredential),
        inlinePdfUrl: null,
        lastDownload: null,
      };
  const raw = existing ? tabs.map((t) => (t.id === id ? activeTab : t)) : [...tabs, activeTab];
  const policy = applyTabMemoryPolicy(raw, id, nowMs);
  return { tabs: policy.tabs, activeTab, memoryLimitWarning: policy.memoryLimitWarning };
}

export function switchPortalTabInList(
  tabs: readonly PortalSessionTab[],
  tabId: string,
  nowMs = Date.now(),
) {
  if (!tabs.some((t) => t.id === tabId)) {
    return { tabs: [...tabs], activeTabId: null, memoryLimitWarning: tabs.length > MAX_SOFT_TABS };
  }
  const raw = tabs.map((t) =>
    t.id === tabId ? { ...t, isHibernated: false, lastActiveAt: nowMs } : t,
  );
  const policy = applyTabMemoryPolicy(raw, tabId, nowMs);
  return { tabs: policy.tabs, activeTabId: tabId, memoryLimitWarning: policy.memoryLimitWarning };
}

export function closePortalTabInList(
  tabs: readonly PortalSessionTab[],
  activeTabId: string | null,
  tabId: string,
) {
  const idx = tabs.findIndex((t) => t.id === tabId);
  if (idx === -1) {
    return { tabs: [...tabs], activeTabId, memoryLimitWarning: tabs.length > MAX_SOFT_TABS };
  }
  const remaining = tabs.filter((t) => t.id !== tabId);
  const nextActive =
    activeTabId === tabId ? (remaining[Math.max(0, idx - 1)]?.id ?? null) : activeTabId;
  return {
    tabs: remaining,
    activeTabId: nextActive,
    memoryLimitWarning: remaining.length > MAX_SOFT_TABS,
  };
}
