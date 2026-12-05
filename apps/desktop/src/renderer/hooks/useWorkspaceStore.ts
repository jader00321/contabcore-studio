import { create } from 'zustand';
import {
  OFFICIAL_PORTALS_CATALOG,
  resolveVaultCodeForPortal,
  type TempPassDuration,
  type VaultPortalCode,
} from '@contabcore/shared';
import {
  createEmptyClient360Bundle,
  type ActiveTempPassRecord,
  type Client360DetailBundle,
  type ClientLifecycleHistoryEntry,
  type ClientNoteEntry,
  type VaultEntryMetadata,
} from './client-360-store-types';
import {
  closePortalTabInList,
  createInitialBoardFilters,
  openPortalTabInList,
  switchPortalTabInList,
  type BoardClientItem,
  type BoardFiltersState,
  type OpenPortalTabInput,
  type PortalSessionTab,
} from './workspace-tab-policy';

export * from './workspace-tab-policy';
export * from './client-360-store-types';

export interface WorkspaceState {
  clients: BoardClientItem[];
  clientsLoading: boolean;
  clientsError: string | null;
  filters: BoardFiltersState;
  tabs: PortalSessionTab[];
  activeTabId: string | null;
  memoryLimitWarning: boolean;
  toolsRailCollapsed: boolean;
  selectedClientIdFor360: string | null;
  client360Loading: boolean;
  client360Error: string | null;
  client360Details: Record<string, Client360DetailBundle>;
  tempPassesByVaultEntryId: Record<string, ActiveTempPassRecord>;
  setClients: (clients: BoardClientItem[]) => void;
  setClientsLoading: (loading: boolean) => void;
  setClientsError: (error: string | null) => void;
  patchFilters: (patch: Partial<BoardFiltersState>) => void;
  resetFilters: (onlyAssignedMode?: boolean) => void;
  openPortalTab: (input: OpenPortalTabInput) => PortalSessionTab;
  switchPortalTab: (tabId: string, nowMs?: number) => PortalSessionTab | null;
  closePortalTab: (tabId: string) => void;
  updatePortalTab: (tabId: string, patch: Partial<PortalSessionTab>) => void;
  hibernateIdleTabs: () => void;
  toggleToolsRail: () => void;
  setSelectedClientIdFor360: (clientId: string | null) => void;
  setClient360Loading: (loading: boolean) => void;
  setClient360Error: (error: string | null) => void;
  setClient360Detail: (clientId: string, detail: Partial<Client360DetailBundle>) => void;
  syncClientVaultSnapshot: (clientId: string, vaultEntries: readonly VaultEntryMetadata[]) => void;
  updateClientRecord: (
    clientId: string,
    patch: Partial<BoardClientItem>,
    detailPatch?: Partial<Client360DetailBundle>,
    historyEntry?: ClientLifecycleHistoryEntry,
  ) => void;
  addClientNote: (clientId: string, note: ClientNoteEntry) => void;
  upsertTempPass: (pass: ActiveTempPassRecord) => void;
  applyTempPassEvent: (evt: {
    passId: string;
    status: ActiveTempPassRecord['status'];
    expiresAt?: string | null;
    clientId?: string;
    vaultEntryId?: string;
    durationPreset?: TempPassDuration;
  }) => void;
  resetWorkspaceState: () => void;
}

/** Store Zustand compartido del Tablero 0-9, Multi-Sesion, Ficha 360 y Pases Temporales. */
export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  clients: [],
  clientsLoading: false,
  clientsError: null,
  filters: createInitialBoardFilters(),
  tabs: [],
  activeTabId: null,
  memoryLimitWarning: false,
  toolsRailCollapsed: false,
  selectedClientIdFor360: null,
  client360Loading: false,
  client360Error: null,
  client360Details: {},
  tempPassesByVaultEntryId: {},

  setClients: (clients) => set({ clients, clientsLoading: false, clientsError: null }),
  setClientsLoading: (clientsLoading) => set({ clientsLoading }),
  setClientsError: (clientsError) => set({ clientsError, clientsLoading: false }),

  patchFilters: (patch) =>
    set((s) => ({
      filters: {
        ...s.filters,
        ...patch,
        regimen: patch.activeTab === 'RENTA_4TA' ? 'ALL' : (patch.regimen ?? s.filters.regimen),
        posibleRetornoOnly:
          patch.activeTab && patch.activeTab !== 'SUSPENDIDOS'
            ? false
            : (patch.posibleRetornoOnly ?? s.filters.posibleRetornoOnly),
        suspendedSubStatus:
          patch.activeTab && patch.activeTab !== 'SUSPENDIDOS'
            ? 'ALL'
            : (patch.suspendedSubStatus ?? s.filters.suspendedSubStatus),
      },
    })),

  resetFilters: (onlyAssignedMode = false) =>
    set((s) => ({
      filters: {
        ...createInitialBoardFilters(),
        activeTab: s.filters.activeTab,
        viewMode: s.filters.viewMode,
        onlyMyPortfolio: Boolean(onlyAssignedMode),
      },
    })),

  openPortalTab: (input) => {
    const res = openPortalTabInList(get().tabs, input);
    set({
      tabs: res.tabs,
      activeTabId: res.activeTab.id,
      memoryLimitWarning: res.memoryLimitWarning,
    });
    return res.tabs.find((t) => t.id === res.activeTab.id) ?? res.activeTab;
  },

  switchPortalTab: (tabId, nowMs) => {
    const res = switchPortalTabInList(get().tabs, tabId, nowMs);
    if (!res.activeTabId) return null;
    set({
      tabs: res.tabs,
      activeTabId: res.activeTabId,
      memoryLimitWarning: res.memoryLimitWarning,
    });
    return res.tabs.find((t) => t.id === res.activeTabId) ?? null;
  },

  closePortalTab: (tabId) => set((s) => closePortalTabInList(s.tabs, s.activeTabId, tabId)),
  updatePortalTab: (tabId, patch) =>
    set((s) => ({ tabs: s.tabs.map((t) => (t.id === tabId ? { ...t, ...patch } : t)) })),
  hibernateIdleTabs: () =>
    set((s) => ({
      tabs: s.tabs.map((t) => (t.id === s.activeTabId ? t : { ...t, isHibernated: true })),
    })),
  toggleToolsRail: () => set((s) => ({ toolsRailCollapsed: !s.toolsRailCollapsed })),
  setSelectedClientIdFor360: (selectedClientIdFor360) =>
    set({ selectedClientIdFor360, client360Error: null }),
  setClient360Loading: (client360Loading) => set({ client360Loading }),
  setClient360Error: (client360Error) => set({ client360Error, client360Loading: false }),

  setClient360Detail: (clientId, detail) =>
    set((s) => ({
      client360Details: {
        ...s.client360Details,
        [clientId]: {
          ...(s.client360Details[clientId] ?? createEmptyClient360Bundle()),
          ...detail,
        },
      },
    })),

  syncClientVaultSnapshot: (clientId, vaultEntries) =>
    set((s) => {
      const entriesCopy = [...vaultEntries];
      const availableVaultCodes: VaultPortalCode[] = [
        ...new Set(entriesCopy.map((v) => v.portalCode)),
      ];
      const vaultHealthStatus: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR' = entriesCopy.some(
        (v) => v.healthStatus === 'RECHAZADA',
      )
        ? 'RECHAZADA'
        : entriesCopy.some((v) => v.healthStatus === 'OK')
          ? 'OK'
          : 'SIN_VERIFICAR';
      const prevDetail = s.client360Details[clientId] ?? createEmptyClient360Bundle();
      const targetClient = s.clients.find((c) => c.id === clientId);
      const allowDni = targetClient?.regimen === '4TA';
      const solEntries = entriesCopy.filter(
        (v) => v.portalCode === 'SUNAT_SOL' || (allowDni && v.portalCode === 'SUNAT_DNI'),
      );
      const hasSunatSol = solEntries.length > 0;
      const sunatSolHealth: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR' | null = !hasSunatSol
        ? null
        : solEntries.some((v) => v.healthStatus === 'RECHAZADA')
          ? 'RECHAZADA'
          : solEntries.some((v) => v.healthStatus === 'OK')
            ? 'OK'
            : 'SIN_VERIFICAR';
      return {
        client360Details: {
          ...s.client360Details,
          [clientId]: { ...prevDetail, vaultEntries: entriesCopy },
        },
        clients: s.clients.map((c) =>
          c.id === clientId
            ? { ...c, vaultHealthStatus, availableVaultCodes, hasSunatSol, sunatSolHealth }
            : c,
        ),
        tabs: s.tabs.map((t) => {
          if (t.clientId !== clientId) return t;
          const cat = OFFICIAL_PORTALS_CATALOG.find((p) => p.portalCode === t.portalCode);
          const resolvedCode = resolveVaultCodeForPortal(t.portalCode, {
            dualChoice: t.dualChoice16,
            availableVaultCodes,
          });
          const entry = resolvedCode
            ? entriesCopy.find((v) => v.portalCode === resolvedCode)
            : undefined;
          const missingCredential = Boolean(cat?.requiresCredentials && !entry);
          const keyRejected = entry?.healthStatus === 'RECHAZADA';
          return {
            ...t,
            missingCredential,
            keyRejected,
            ...(entry && !keyRejected ? { errorMessage: null } : {}),
          };
        }),
      };
    }),

  updateClientRecord: (clientId, patch, detailPatch, historyEntry) =>
    set((s) => {
      const prevDetail = s.client360Details[clientId] ?? createEmptyClient360Bundle();
      return {
        clients: s.clients.map((c) => (c.id === clientId ? { ...c, ...patch } : c)),
        client360Details: {
          ...s.client360Details,
          [clientId]: {
            ...prevDetail,
            ...detailPatch,
            lifecycleHistory: historyEntry
              ? [historyEntry, ...prevDetail.lifecycleHistory]
              : prevDetail.lifecycleHistory,
          },
        },
      };
    }),

  addClientNote: (clientId, note) =>
    set((s) => {
      const prevDetail = s.client360Details[clientId] ?? createEmptyClient360Bundle();
      return {
        client360Details: {
          ...s.client360Details,
          [clientId]: { ...prevDetail, notes: [note, ...prevDetail.notes] },
        },
      };
    }),

  upsertTempPass: (pass) =>
    set((s) => ({
      tempPassesByVaultEntryId: { ...s.tempPassesByVaultEntryId, [pass.vaultEntryId]: pass },
    })),

  applyTempPassEvent: (evt) =>
    set((s) => {
      const next = { ...s.tempPassesByVaultEntryId };
      let matched = false;
      for (const [vid, rec] of Object.entries(next)) {
        if (rec.id === evt.passId || (evt.vaultEntryId && vid === evt.vaultEntryId)) {
          next[vid] = {
            ...rec,
            id: evt.passId,
            status: evt.status,
            expiresAt: evt.expiresAt !== undefined ? evt.expiresAt : rec.expiresAt,
            ...(evt.durationPreset ? { durationPreset: evt.durationPreset } : {}),
          };
          matched = true;
        }
      }
      if (!matched && evt.vaultEntryId && evt.clientId) {
        next[evt.vaultEntryId] = {
          id: evt.passId,
          clientId: evt.clientId,
          vaultEntryId: evt.vaultEntryId,
          status: evt.status,
          durationPreset: evt.durationPreset ?? '15_MIN',
          expiresAt: evt.expiresAt ?? null,
        };
      }
      return { tempPassesByVaultEntryId: next };
    }),

  resetWorkspaceState: () =>
    set({
      clients: [],
      clientsLoading: false,
      clientsError: null,
      filters: createInitialBoardFilters(),
      tabs: [],
      activeTabId: null,
      memoryLimitWarning: false,
      toolsRailCollapsed: false,
      selectedClientIdFor360: null,
      client360Loading: false,
      client360Error: null,
      client360Details: {},
      tempPassesByVaultEntryId: {},
    }),
}));
