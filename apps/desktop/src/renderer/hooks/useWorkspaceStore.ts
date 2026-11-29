import { create } from 'zustand';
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
  setClients: (clients: BoardClientItem[]) => void;
  setClientsLoading: (loading: boolean) => void;
  setClientsError: (error: string | null) => void;
  patchFilters: (patch: Partial<BoardFiltersState>) => void;
  resetFilters: (isWorker?: boolean) => void;
  openPortalTab: (input: OpenPortalTabInput) => PortalSessionTab;
  switchPortalTab: (tabId: string, nowMs?: number) => PortalSessionTab | null;
  closePortalTab: (tabId: string) => void;
  updatePortalTab: (tabId: string, patch: Partial<PortalSessionTab>) => void;
  hibernateIdleTabs: () => void;
  toggleToolsRail: () => void;
  setSelectedClientIdFor360: (clientId: string | null) => void;
  resetWorkspaceState: () => void;
}

/** Store Zustand compartido del Tablero 0-9, pestanas WebContentsView y Ficha 360. */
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

  setClients: (clients) => set({ clients, clientsLoading: false, clientsError: null }),
  setClientsLoading: (clientsLoading) => set({ clientsLoading }),
  setClientsError: (clientsError) => set({ clientsError, clientsLoading: false }),

  patchFilters: (patch) =>
    set((s) => ({
      filters: {
        ...s.filters,
        ...patch,
        posibleRetornoOnly:
          patch.activeTab && patch.activeTab !== 'SUSPENDIDOS'
            ? false
            : (patch.posibleRetornoOnly ?? s.filters.posibleRetornoOnly),
      },
    })),

  resetFilters: (isWorker = false) =>
    set((s) => ({
      filters: {
        ...createInitialBoardFilters(),
        activeTab: s.filters.activeTab,
        viewMode: s.filters.viewMode,
        onlyMyPortfolio: isWorker,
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
    set((s) => ({
      tabs: s.tabs.map((t) => (t.id === tabId ? { ...t, ...patch } : t)),
    })),

  hibernateIdleTabs: () =>
    set((s) => ({
      tabs: s.tabs.map((t) => (t.id === s.activeTabId ? t : { ...t, isHibernated: true })),
    })),

  toggleToolsRail: () => set((s) => ({ toolsRailCollapsed: !s.toolsRailCollapsed })),
  setSelectedClientIdFor360: (selectedClientIdFor360) => set({ selectedClientIdFor360 }),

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
    }),
}));
