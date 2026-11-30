import { create } from 'zustand';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import type { ClientLifecycleStatus, TaxRegime, UserRole } from '@contabcore/shared';
import type { UiTransportMode } from '../services/contingency-guard';

export type AppRouteId =
  | 'board'
  | 'workspace'
  | 'campaigns'
  | 'hierarchy'
  | 'importer'
  | 'admin'
  | 'audit'
  | 'sqlite-console';

export interface CachePurgeNotice {
  code:
    | 'CACHE_TTL_EXPIRED'
    | 'CACHE_CLOCK_ROLLBACK'
    | 'DEVICE_REVOKED'
    | 'USER_INACTIVE'
    | 'POLICY_DISABLED'
    | 'SESSION_REVOKED';
  message: string;
}

export interface UiNotificationItem {
  id: string;
  tab: 'urgent' | 'operational' | 'system';
  title: string;
  detail: string;
  createdAt: string;
  read: boolean;
}

export interface AvailableUpdateInfo {
  version: string;
  releaseNotes?: string;
}

export interface QuickSearchClientItem {
  id: string;
  ruc: string | null;
  razonSocial: string;
  dniTitular: string | null;
  regimen: TaxRegime;
  lifecycleStatus: ClientLifecycleStatus;
}

export interface AuthSessionState {
  bootstrap: BootstrapResponse | null;
  currentUser: AuthUserProfile | null;
  serverState: 'STOPPED' | 'STARTING' | 'RUNNING' | 'ERROR';
  serverPort: number;
  connectedClientsCount: number;
  transportMode: UiTransportMode;
  latencyMs: number | null;
  lastSyncAt: string | null;
  cacheExpiresAt: string | null;
  cachePurgeNotice: CachePurgeNotice | null;
  activeRoute: AppRouteId;
  sidebarCollapsed: boolean;
  isPinLocked: boolean;
  failedPinAttempts: number;
  pinLockRequiresPassword: boolean;
  notifications: UiNotificationItem[];
  quickSearchClients: QuickSearchClientItem[];
  availableUpdate: AvailableUpdateInfo | null;
  portalsConfigVersion: string | null;

  applyBootstrap: (bootstrap: BootstrapResponse) => void;
  setSessionUser: (user: AuthUserProfile | null) => void;
  setTransportMode: (mode: UiTransportMode, latencyMs?: number | null) => void;
  setCacheSyncStatus: (meta: {
    lastSyncAt?: string | null;
    cacheExpiresAt?: string | null;
  }) => void;
  setCachePurgeNotice: (notice: CachePurgeNotice | null) => void;
  setServerState: (status: AuthSessionState['serverState'], port?: number) => void;
  setActiveRoute: (route: AppRouteId) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  lockWithPin: () => void;
  recordPinFailure: () => void;
  unlockSession: () => void;
  pushNotification: (item: Omit<UiNotificationItem, 'read'>) => void;
  markNotificationRead: (id: string) => void;
  setQuickSearchClients: (clients: QuickSearchClientItem[]) => void;
  setAvailableUpdate: (update: AvailableUpdateInfo | null) => void;
  setPortalsConfigVersion: (version: string | null) => void;
  resetSessionState: () => void;
}

const DEFAULT_ROUTE_FOR_ROLE = (role: UserRole | undefined): AppRouteId =>
  role === 'TECH_SUPPORT' ? 'sqlite-console' : 'board';

export const useAuthSessionStore = create<AuthSessionState>((set) => ({
  bootstrap: null,
  currentUser: null,
  serverState: 'STOPPED',
  serverPort: 4820,
  connectedClientsCount: 0,
  transportMode: 'LOCAL_SERVER',
  latencyMs: 2,
  lastSyncAt: null,
  cacheExpiresAt: null,
  cachePurgeNotice: null,
  activeRoute: 'board',
  sidebarCollapsed: false,
  isPinLocked: false,
  failedPinAttempts: 0,
  pinLockRequiresPassword: false,
  notifications: [],
  quickSearchClients: [],
  availableUpdate: null,
  portalsConfigVersion: null,

  applyBootstrap: (bootstrap) =>
    set((state) => ({
      bootstrap,
      serverState: bootstrap.serverState,
      serverPort: bootstrap.serverPort,
      transportMode: bootstrap.transportMode,
      activeRoute: state.currentUser ? state.activeRoute : DEFAULT_ROUTE_FOR_ROLE(undefined),
    })),

  setSessionUser: (user) =>
    set(() => ({
      currentUser: user,
      activeRoute: DEFAULT_ROUTE_FOR_ROLE(user?.role),
      isPinLocked: false,
      failedPinAttempts: 0,
      pinLockRequiresPassword: false,
    })),

  setTransportMode: (transportMode, latencyMs) =>
    set((state) => ({
      transportMode,
      latencyMs: latencyMs !== undefined ? latencyMs : state.latencyMs,
    })),

  setCacheSyncStatus: (meta) =>
    set((state) => ({
      lastSyncAt: meta.lastSyncAt !== undefined ? meta.lastSyncAt : state.lastSyncAt,
      cacheExpiresAt:
        meta.cacheExpiresAt !== undefined ? meta.cacheExpiresAt : state.cacheExpiresAt,
    })),

  setCachePurgeNotice: (cachePurgeNotice) => set({ cachePurgeNotice }),

  setServerState: (serverState, port) =>
    set((state) => ({
      serverState,
      serverPort: port ?? state.serverPort,
    })),

  setActiveRoute: (activeRoute) => set({ activeRoute }),

  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),

  lockWithPin: () => set({ isPinLocked: true }),

  recordPinFailure: () =>
    set((state) => {
      const next = state.failedPinAttempts + 1;
      return {
        failedPinAttempts: next,
        pinLockRequiresPassword: next >= 5,
      };
    }),

  unlockSession: () =>
    set({
      isPinLocked: false,
      failedPinAttempts: 0,
      pinLockRequiresPassword: false,
    }),

  pushNotification: (item) =>
    set((state) => ({
      notifications: [{ ...item, read: false }, ...state.notifications].slice(0, 50),
    })),

  markNotificationRead: (id) =>
    set((state) => ({
      notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    })),

  setQuickSearchClients: (quickSearchClients) => set({ quickSearchClients }),

  setAvailableUpdate: (availableUpdate) => set({ availableUpdate }),

  setPortalsConfigVersion: (portalsConfigVersion) => set({ portalsConfigVersion }),

  resetSessionState: () =>
    set({
      currentUser: null,
      lastSyncAt: null,
      cacheExpiresAt: null,
      cachePurgeNotice: null,
      activeRoute: 'board',
      isPinLocked: false,
      failedPinAttempts: 0,
      pinLockRequiresPassword: false,
      notifications: [],
      quickSearchClients: [],
      availableUpdate: null,
      portalsConfigVersion: null,
    }),
}));
