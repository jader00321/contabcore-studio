import crypto from 'node:crypto';
import type {
  IpcEventPushPayload,
  OfficialPortalCode,
  PortalNavigateActionRequest,
  PortalNavigationStateDto,
  PortalsConfigManifest,
} from '@contabcore/shared';
import type { Rectangle, Session } from 'electron';
import {
  archiveInlinePdf,
  attachSessionDownloadOrganizer,
  type SessionDownloadEvent,
} from '../downloads/download-organizer';
import {
  attachPortalNavListeners,
  buildPortalNavigationState,
  executePortalNavigationAction,
  extractSafeHost,
} from './portal-navigation';
import {
  evaluateTabMemoryPolicy,
  isAllowedPortalUrl,
  mapBeforeInputShortcut,
  resolvePartitionId,
  type BeforeInputKeySpec,
} from './portal-policy';

export * from './portal-policy';

export interface PortalBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PortalViewAdapter {
  setBounds: (rect: Rectangle) => void;
  setVisible: (visible: boolean) => void;
  webContents: {
    loadURL: (url: string) => Promise<void> | void;
    downloadURL: (url: string) => void;
    getURL: () => string;
    getTitle?: () => string;
    isLoading?: () => boolean;
    isDestroyed?: () => boolean;
    reload?: () => void;
    canGoBack?: () => boolean;
    canGoForward?: () => boolean;
    goBack?: () => void;
    goForward?: () => void;
    navigationHistory?: {
      canGoBack: () => boolean;
      canGoForward: () => boolean;
      goBack: () => void;
      goForward: () => void;
    };
    close?: () => void;
    session: {
      clearCache: () => Promise<void> | void;
      setPermissionRequestHandler?: (
        handler: (wc: unknown, permission: string, callback: (allow: boolean) => void) => void,
      ) => void;
      on: (event: 'will-download', listener: (...args: never[]) => void) => void;
    };
    setWindowOpenHandler: (
      handler: (details: { url: string }) => {
        action: 'allow' | 'deny';
        overrideBrowserWindowOptions?: Record<string, unknown>;
      },
    ) => void;
    on: (
      event: 'before-input-event',
      listener: (event: { preventDefault: () => void }, input: BeforeInputKeySpec) => void,
    ) => void;
  };
}

export interface ContentViewHostLike {
  isDestroyed?: () => boolean;
  contentView: {
    addChildView: (view: PortalViewAdapter) => void;
    removeChildView: (view: PortalViewAdapter) => void;
  };
}

interface PortalTabRecord {
  viewId: string;
  clientId: string;
  ruc: string | null;
  razonSocial: string;
  portalCode: OfficialPortalCode;
  partitionId: string;
  configuredUrl: string;
  currentUrl: string;
  allowedDomains: readonly string[];
  lastActiveAtMs: number;
  isHibernated: boolean;
  isAttached: boolean;
  isLoading: boolean;
  pageTitle: string | null;
  view: PortalViewAdapter | null;
}

export interface OpenPortalTabParams {
  viewId?: string;
  clientId: string;
  ruc: string | null;
  razonSocial: string;
  portalCode: OfficialPortalCode;
  url: string;
  allowedDomains: readonly string[];
  nowMs?: number;
}

export interface PortalViewManagerDeps {
  hostWindow: ContentViewHostLike;
  preloadPortalPath: string;
  getDownloadsRootPath: () => string;
  onPushEvent?: (payload: IpcEventPushPayload) => void;
  onDownloadEvent?: (event: SessionDownloadEvent) => void;
  onSecurityBlocked?: (detail: { portalCode: string; blockedUrl: string }) => void;
  createPortalView?: (
    partition: string,
    preloadPath: string,
  ) => Promise<PortalViewAdapter> | PortalViewAdapter;
}

const hardenedSessions = new WeakSet<object>();

async function createDefaultElectronPortalView(
  partition: string,
  preloadPath: string,
): Promise<PortalViewAdapter> {
  const electronMod = await import('electron');
  const view = new electronMod.WebContentsView({
    webPreferences: {
      partition,
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: false,
      spellcheck: false,
      disableDialogs: false,
    },
  });
  return view as unknown as PortalViewAdapter;
}

/** Administra pestanas WebContentsView aisladas por RUC, z-order guard, memoria, popups y will-download. */
export class PortalViewManager {
  private readonly tabs: PortalTabRecord[] = [];
  private activeViewId: string | null = null;
  private isOccluded = false;
  private isWorkspaceVisible = true;
  private lastBounds: PortalBounds = { x: 0, y: 0, width: 0, height: 0 };

  constructor(private readonly deps: PortalViewManagerDeps) {}

  private isHostDestroyed(): boolean {
    try {
      return this.deps.hostWindow.isDestroyed?.() === true;
    } catch {
      return true;
    }
  }

  private isViewDestroyed(view: PortalViewAdapter | null | undefined): boolean {
    if (!view) return true;
    try {
      return view.webContents.isDestroyed?.() === true;
    } catch {
      return true;
    }
  }

  private attachChildView(tab: PortalTabRecord): void {
    if (!tab.view || tab.isAttached || this.isHostDestroyed() || this.isViewDestroyed(tab.view)) {
      return;
    }
    try {
      this.deps.hostWindow.contentView.addChildView(tab.view);
      tab.isAttached = true;
    } catch {
      tab.isAttached = false;
    }
  }

  private detachChildView(tab: PortalTabRecord): void {
    if (!tab.view) return;
    if (tab.isAttached && !this.isHostDestroyed()) {
      try {
        this.deps.hostWindow.contentView.removeChildView(tab.view);
      } catch {
        // Ignore Object has been destroyed during host teardown
      }
    }
    tab.isAttached = false;
  }

  private buildNavigationState(tab: PortalTabRecord): PortalNavigationStateDto {
    return buildPortalNavigationState(tab, this.isViewDestroyed(tab.view));
  }

  private emitNavigationState(tab: PortalTabRecord): void {
    const state = this.buildNavigationState(tab);
    this.deps.onPushEvent?.({ type: 'portal:navigation-state', ...state });
  }

  private syncActiveViewPresentation(): void {
    const active = this.tabs.find((t) => t.viewId === this.activeViewId);
    for (const tab of this.tabs) {
      if (!tab.view || this.isViewDestroyed(tab.view)) continue;
      if (
        tab.viewId !== this.activeViewId ||
        !this.isWorkspaceVisible ||
        this.isOccluded ||
        tab.isHibernated
      ) {
        try {
          tab.view.setVisible(false);
        } catch {
          // Ignore destroyed view visibility calls
        }
        if (!this.isWorkspaceVisible && tab.isAttached) {
          this.detachChildView(tab);
        }
      }
    }
    if (!active?.view || active.isHibernated || this.isViewDestroyed(active.view)) return;
    if (this.isWorkspaceVisible) {
      this.attachChildView(active);
      if (!this.isOccluded) {
        try {
          active.view.setBounds({ ...this.lastBounds });
          active.view.setVisible(true);
        } catch {
          // Ignore destroyed view bounds/visibility calls
        }
      }
    }
  }

  getActiveViewId(): string | null {
    return this.activeViewId;
  }

  getTabSnapshot() {
    return this.tabs.map((t) => ({
      viewId: t.viewId,
      clientId: t.clientId,
      portalCode: t.portalCode,
      partitionId: t.partitionId,
      isHibernated: t.isHibernated,
      isAttached: t.isAttached,
      isActive: t.viewId === this.activeViewId,
      isVisible:
        t.viewId === this.activeViewId &&
        this.isWorkspaceVisible &&
        !this.isOccluded &&
        !t.isHibernated,
    }));
  }

  private async mountTabView(tab: PortalTabRecord, targetUrl: string): Promise<void> {
    const factory = this.deps.createPortalView ?? createDefaultElectronPortalView;
    const view = await factory(tab.partitionId, this.deps.preloadPortalPath);
    tab.view = view;
    tab.isHibernated = false;

    const ses = view.webContents.session;
    if (!hardenedSessions.has(ses)) {
      hardenedSessions.add(ses);
      ses.setPermissionRequestHandler?.((_wc, _perm, callback) => callback(false));
      attachSessionDownloadOrganizer(
        ses as unknown as Session,
        () => ({
          clientId: tab.clientId,
          ruc: tab.ruc,
          razonSocial: tab.razonSocial,
          portalCode: tab.portalCode,
          rootPath: this.deps.getDownloadsRootPath(),
        }),
        (evt) => {
          if (evt.type === 'COMPLETED') {
            this.deps.onPushEvent?.({
              type: 'portal:download-completed',
              clientId: evt.context.clientId,
              relativePath: evt.target.relativePath,
              fileName: evt.target.fileName,
            });
          }
          this.deps.onDownloadEvent?.(evt);
        },
      );
    }

    view.webContents.setWindowOpenHandler(({ url }) => {
      if (!isAllowedPortalUrl(url, tab.allowedDomains)) {
        this.deps.onSecurityBlocked?.({ portalCode: tab.portalCode, blockedUrl: url });
        return { action: 'deny' };
      }
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          webPreferences: {
            partition: tab.partitionId,
            preload: this.deps.preloadPortalPath,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
            devTools: false,
          },
        },
      };
    });

    attachPortalNavListeners(view.webContents, {
      onLoadingChange: (loading) => {
        tab.isLoading = loading;
        this.emitNavigationState(tab);
      },
      onTitleUpdated: (title) => {
        tab.pageTitle = title;
        this.emitNavigationState(tab);
      },
      onStateChanged: () => this.emitNavigationState(tab),
    });

    view.webContents.on('before-input-event', (event, input) => {
      const shortcut = mapBeforeInputShortcut(input);
      if (shortcut) {
        event.preventDefault();
        this.deps.onPushEvent?.({ type: 'shortcut:triggered', shortcut });
      }
    });

    if (this.isWorkspaceVisible) {
      this.attachChildView(tab);
    }
    await view.webContents.loadURL(targetUrl);
  }

  async openOrActivateTab(params: OpenPortalTabParams) {
    const nowMs = params.nowMs ?? Date.now();
    const partitionId = resolvePartitionId(params.clientId, params.ruc);
    let tab = this.tabs.find(
      (t) => (params.viewId && t.viewId === params.viewId) || t.clientId === params.clientId,
    );
    let shouldReloadExisting = false;
    if (!tab) {
      tab = {
        viewId: params.viewId ?? crypto.randomUUID(),
        clientId: params.clientId,
        ruc: params.ruc,
        razonSocial: params.razonSocial,
        portalCode: params.portalCode,
        partitionId,
        configuredUrl: params.url,
        currentUrl: params.url,
        allowedDomains: params.allowedDomains,
        lastActiveAtMs: nowMs,
        isHibernated: false,
        isAttached: false,
        isLoading: false,
        pageTitle: null,
        view: null,
      };
      this.tabs.push(tab);
    } else {
      const portalChanged =
        tab.portalCode !== params.portalCode || tab.configuredUrl !== params.url;
      tab.portalCode = params.portalCode;
      tab.ruc = params.ruc;
      tab.razonSocial = params.razonSocial;
      tab.configuredUrl = params.url;
      tab.allowedDomains = params.allowedDomains;
      tab.lastActiveAtMs = nowMs;
      if (portalChanged) {
        tab.currentUrl = params.url;
        shouldReloadExisting = true;
      }
    }

    await this.activateTab(tab, nowMs, shouldReloadExisting);
    const policy = evaluateTabMemoryPolicy(
      this.tabs.map((t) => ({
        viewId: t.viewId,
        lastActiveAtMs: t.lastActiveAtMs,
        isActive: t.viewId === this.activeViewId,
        isHibernated: t.isHibernated,
      })),
      nowMs,
    );
    for (const hid of policy.tabsToHibernate) await this.hibernateTab(hid);
    return {
      viewId: tab.viewId,
      partitionId,
      softLimitWarning: policy.softLimitWarning,
      hibernatedViewIds: policy.tabsToHibernate,
    };
  }

  private async activateTab(
    tab: PortalTabRecord,
    nowMs = Date.now(),
    forceReload = false,
  ): Promise<void> {
    this.activeViewId = tab.viewId;
    tab.lastActiveAtMs = nowMs;
    if (!tab.view || tab.isHibernated || this.isViewDestroyed(tab.view)) {
      await this.mountTabView(tab, tab.currentUrl);
    } else if (forceReload || !extractSafeHost(tab.view.webContents.getURL())) {
      await tab.view.webContents.loadURL(tab.currentUrl);
      this.emitNavigationState(tab);
    }
    this.syncActiveViewPresentation();
  }

  private async hibernateTab(viewId: string): Promise<void> {
    const tab = this.tabs.find((t) => t.viewId === viewId);
    if (!tab?.view || tab.isHibernated) return;
    if (!this.isViewDestroyed(tab.view)) {
      try {
        tab.currentUrl = tab.view.webContents.getURL() || tab.currentUrl;
      } catch {
        // Keep cached URL
      }
    }
    this.detachChildView(tab);
    if (!this.isViewDestroyed(tab.view)) {
      try {
        tab.view.webContents.close?.();
      } catch {
        // Ignore already closed webContents
      }
    }
    tab.view = null;
    tab.isHibernated = true;
  }

  resizeBounds(bounds: PortalBounds): void {
    this.lastBounds = {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.max(0, Math.round(bounds.width)),
      height: Math.max(0, Math.round(bounds.height)),
    };
    const active = this.tabs.find((t) => t.viewId === this.activeViewId);
    if (!active?.view || active.isHibernated || this.isViewDestroyed(active.view)) return;
    if (this.isWorkspaceVisible && !this.isOccluded) {
      try {
        active.view.setBounds({ ...this.lastBounds });
      } catch {
        // Ignore destroyed view bounds calls
      }
    }
  }

  setWorkspaceVisible(visible: boolean): void {
    this.isWorkspaceVisible = visible;
    this.syncActiveViewPresentation();
  }

  setOverlayState(occluded: boolean): void {
    this.isOccluded = occluded;
    this.syncActiveViewPresentation();
  }

  async navigateAction(
    viewId: string,
    action: PortalNavigateActionRequest['action'],
    targetUrl?: string,
    openExternal?: (url: string) => Promise<void> | void,
  ): Promise<PortalNavigationStateDto> {
    const tab = this.tabs.find((t) => t.viewId === viewId);
    if (!tab?.view || tab.isHibernated || this.isViewDestroyed(tab.view)) {
      throw new Error('PORTAL_VIEW_NOT_ACTIVE');
    }
    await executePortalNavigationAction({
      tab,
      action,
      targetUrl,
      openExternal,
      onSecurityBlocked: this.deps.onSecurityBlocked,
    });
    const state = this.buildNavigationState(tab);
    this.deps.onPushEvent?.({ type: 'portal:navigation-state', ...state });
    return state;
  }

  async switchTab(target: number | string, nowMs = Date.now()): Promise<boolean> {
    const tab =
      typeof target === 'number'
        ? target === 9
          ? this.tabs[this.tabs.length - 1]
          : this.tabs[target - 1]
        : this.tabs.find((t) => t.viewId === target);
    if (!tab) return false;
    await this.activateTab(tab, nowMs);
    this.emitNavigationState(tab);
    return true;
  }

  async closeTab(viewId: string): Promise<boolean> {
    const idx = this.tabs.findIndex((t) => t.viewId === viewId);
    if (idx === -1) return false;
    const [removed] = this.tabs.splice(idx, 1);
    if (removed?.view) {
      if (!this.isViewDestroyed(removed.view)) {
        try {
          await removed.view.webContents.session.clearCache();
        } catch {
          // Ignore cache cleanup errors during teardown
        }
      }
      this.detachChildView(removed);
      if (!this.isViewDestroyed(removed.view)) {
        try {
          removed.view.webContents.close?.();
        } catch {
          // Ignore already closed webContents
        }
      }
      removed.view = null;
    }
    if (this.activeViewId === viewId) {
      this.activeViewId = null;
      const fallback = this.tabs[Math.max(0, idx - 1)];
      if (fallback) await this.activateTab(fallback);
    }
    return true;
  }

  archiveInlinePdfForView(viewId: string, explicitPdfUrl?: string): string {
    const tab = this.tabs.find((t) => t.viewId === viewId);
    if (!tab?.view || this.isViewDestroyed(tab.view)) {
      throw new Error(`Vista activa no encontrada para archivar PDF: ${viewId}`);
    }
    return archiveInlinePdf(tab.view.webContents, explicitPdfUrl);
  }

  /** Devuelve el WebContents vivo de una pestana activa para inyeccion ciega segura. */
  getWebContentsForView(viewId: string): PortalViewAdapter['webContents'] | null {
    const tab = this.tabs.find((t) => t.viewId === viewId);
    return tab?.view && !tab.isHibernated && !this.isViewDestroyed(tab.view)
      ? tab.view.webContents
      : null;
  }

  /** Desmonta de forma limpia e idempotente todas las vistas WebContentsView al cerrar la aplicacion. */
  disposeAll(): void {
    for (const tab of this.tabs) {
      this.detachChildView(tab);
      if (tab.view && !this.isViewDestroyed(tab.view)) {
        try {
          tab.view.webContents.close?.();
        } catch {
          // Ignore Object has been destroyed during host teardown
        }
      }
      tab.view = null;
      tab.isAttached = false;
    }
    this.tabs.length = 0;
    this.activeViewId = null;
  }

  /** Actualiza dominios permitidos en vivo sin cerrar, recargar ni destruir sesiones WebContentsView activas. */
  refreshPortalPolicies(manifest: PortalsConfigManifest): number {
    let updatedCount = 0;
    for (const tab of this.tabs) {
      const updatedDef = manifest.portals.find((portal) => portal.portalCode === tab.portalCode);
      if (updatedDef) {
        tab.allowedDomains = updatedDef.allowedDomains;
        updatedCount += 1;
      }
    }
    return updatedCount;
  }
}
