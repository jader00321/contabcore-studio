import { create } from 'zustand';
import type { AuthUserProfile, StudioSettingsPublic } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import type { LicenseStatusSnapshot } from '@contabcore/shared/contracts/license';
import type { ClientLifecycleStatus, TaxRegime, UserRole } from '@contabcore/shared';
import type { UiTransportMode } from '../services/contingency-guard';
import { useDrawerDraftStore } from './useDrawerDraftStore';
import { useModalDraftStore } from './useModalDraftStore';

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
  requiresLogin: boolean;
  studioHydrated: boolean;
  serverState: 'STOPPED' | 'STARTING' | 'RUNNING' | 'ERROR';
  serverError: string | null;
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
  completeAuthenticatedSession: (payload: {
    user: AuthUserProfile;
    bootstrap: BootstrapResponse;
  }) => void;
  clearAuthenticatedSession: (requiresLogin?: boolean) => void;
  syncStudioIdentity: (settings: StudioSettingsPublic, license?: LicenseStatusSnapshot) => void;
  setConnectedClientsCount: (count: number) => void;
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
  requiresLogin: false,
  studioHydrated: false,
  serverState: 'STOPPED',
  serverError: null,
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

  applyBootstrap: (b) =>
    set((s) => ({
      bootstrap: b,
      requiresLogin: Boolean(b.requiresLogin),
      studioHydrated: Boolean(b.studioSettingsPublic),
      serverState: b.serverState,
      serverError: b.serverError ?? null,
      serverPort: b.serverPort,
      connectedClientsCount: b.connectedClientsCount ?? s.connectedClientsCount,
      transportMode: b.transportMode,
      activeRoute: s.currentUser ? s.activeRoute : DEFAULT_ROUTE_FOR_ROLE(undefined),
    })),

  setSessionUser: (user) =>
    set((s) => {
      if (!user || (s.currentUser !== null && s.currentUser.id !== user.id)) {
        useModalDraftStore.getState().clearAllDrafts();
        useDrawerDraftStore.getState().clearAllDrafts();
      }
      return {
        currentUser: user,
        requiresLogin: user ? false : s.requiresLogin,
        activeRoute: DEFAULT_ROUTE_FOR_ROLE(user?.role),
        isPinLocked: false,
        failedPinAttempts: 0,
        pinLockRequiresPassword: false,
      };
    }),

  completeAuthenticatedSession: ({ user, bootstrap }) =>
    set((s) => {
      if (s.currentUser !== null && s.currentUser.id !== user.id) {
        useModalDraftStore.getState().clearAllDrafts();
        useDrawerDraftStore.getState().clearAllDrafts();
      }
      return {
        bootstrap,
        currentUser: user,
        requiresLogin: false,
        studioHydrated: Boolean(bootstrap.studioSettingsPublic) || s.studioHydrated,
        serverState: bootstrap.serverState,
        serverError: bootstrap.serverError ?? null,
        serverPort: bootstrap.serverPort,
        connectedClientsCount: bootstrap.connectedClientsCount ?? s.connectedClientsCount,
        transportMode: bootstrap.transportMode,
        activeRoute: DEFAULT_ROUTE_FOR_ROLE(user.role),
        isPinLocked: false,
        failedPinAttempts: 0,
        pinLockRequiresPassword: false,
      };
    }),

  clearAuthenticatedSession: (requiresLogin = true) =>
    set((s) => {
      useModalDraftStore.getState().clearAllDrafts();
      useDrawerDraftStore.getState().clearAllDrafts();
      return {
        currentUser: null,
        requiresLogin,
        isPinLocked: false,
        failedPinAttempts: 0,
        pinLockRequiresPassword: false,
        activeRoute: 'board',
        bootstrap: s.bootstrap ? { ...s.bootstrap, requiresLogin } : null,
      };
    }),

  syncStudioIdentity: (settings, license) =>
    set((s) => ({
      studioHydrated: true,
      bootstrap: s.bootstrap
        ? {
            ...s.bootstrap,
            ...(license ? { license } : {}),
            studioSettingsPublic: {
              studioName: settings.studioName,
              commercialBrand: settings.commercialBrand,
              logoPath: settings.logoPath,
              brandAccentHex: settings.brandAccentHex,
            },
          }
        : s.bootstrap,
    })),

  setConnectedClientsCount: (connectedClientsCount) => set({ connectedClientsCount }),

  setTransportMode: (transportMode, latencyMs) =>
    set((s) => ({ transportMode, latencyMs: latencyMs !== undefined ? latencyMs : s.latencyMs })),
  setCacheSyncStatus: (m) =>
    set((s) => ({
      lastSyncAt: m.lastSyncAt !== undefined ? m.lastSyncAt : s.lastSyncAt,
      cacheExpiresAt: m.cacheExpiresAt !== undefined ? m.cacheExpiresAt : s.cacheExpiresAt,
    })),
  setCachePurgeNotice: (cachePurgeNotice) => set({ cachePurgeNotice }),
  setServerState: (serverState, port) =>
    set((s) => ({ serverState, serverPort: port ?? s.serverPort })),
  setActiveRoute: (activeRoute) => set({ activeRoute }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  lockWithPin: () => set({ isPinLocked: true }),
  recordPinFailure: () =>
    set((s) => {
      const next = s.failedPinAttempts + 1;
      return { failedPinAttempts: next, pinLockRequiresPassword: next >= 5 };
    }),
  unlockSession: () =>
    set({ isPinLocked: false, failedPinAttempts: 0, pinLockRequiresPassword: false }),
  pushNotification: (item) =>
    set((s) => ({ notifications: [{ ...item, read: false }, ...s.notifications].slice(0, 50) })),
  markNotificationRead: (id) =>
    set((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    })),
  setQuickSearchClients: (quickSearchClients) => set({ quickSearchClients }),
  setAvailableUpdate: (availableUpdate) => set({ availableUpdate }),
  setPortalsConfigVersion: (portalsConfigVersion) => set({ portalsConfigVersion }),
  resetSessionState: () => {
    useModalDraftStore.getState().clearAllDrafts();
    useDrawerDraftStore.getState().clearAllDrafts();
    set({
      currentUser: null,
      requiresLogin: false,
      studioHydrated: false,
      serverError: null,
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
    });
  },
}));
