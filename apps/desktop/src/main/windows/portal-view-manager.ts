import crypto from 'node:crypto';
import type {
  IpcEventPushPayload,
  OfficialPortalCode,
  PortalsConfigManifest,
} from '@contabcore/shared';
import type { Rectangle, Session } from 'electron';
import {
  archiveInlinePdf,
  attachSessionDownloadOrganizer,
  type SessionDownloadEvent,
} from '../downloads/download-organizer';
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
  currentUrl: string;
  allowedDomains: readonly string[];
  lastActiveAtMs: number;
  isHibernated: boolean;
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
  private lastBounds: PortalBounds = { x: 0, y: 0, width: 0, height: 0 };

  constructor(private readonly deps: PortalViewManagerDeps) {}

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
      isActive: t.viewId === this.activeViewId,
      isVisible: t.viewId === this.activeViewId && !this.isOccluded && !t.isHibernated,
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

    view.webContents.on('before-input-event', (event, input) => {
      const shortcut = mapBeforeInputShortcut(input);
      if (shortcut) {
        event.preventDefault();
        this.deps.onPushEvent?.({ type: 'shortcut:triggered', shortcut });
      }
    });

    this.deps.hostWindow.contentView.addChildView(view);
    await view.webContents.loadURL(targetUrl);
  }

  async openOrActivateTab(params: OpenPortalTabParams) {
    const nowMs = params.nowMs ?? Date.now();
    const partitionId = resolvePartitionId(params.clientId, params.ruc);
    let tab = this.tabs.find(
      (t) =>
        (params.viewId && t.viewId === params.viewId) ||
        (t.clientId === params.clientId && t.portalCode === params.portalCode),
    );
    if (!tab) {
      tab = {
        viewId: params.viewId ?? crypto.randomUUID(),
        clientId: params.clientId,
        ruc: params.ruc,
        razonSocial: params.razonSocial,
        portalCode: params.portalCode,
        partitionId,
        currentUrl: params.url,
        allowedDomains: params.allowedDomains,
        lastActiveAtMs: nowMs,
        isHibernated: false,
        view: null,
      };
      this.tabs.push(tab);
    } else {
      tab.currentUrl = params.url;
      tab.lastActiveAtMs = nowMs;
    }

    await this.activateTab(tab, nowMs);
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

  private async activateTab(tab: PortalTabRecord, nowMs = Date.now()): Promise<void> {
    if (this.activeViewId && this.activeViewId !== tab.viewId) {
      this.tabs.find((t) => t.viewId === this.activeViewId)?.view?.setVisible(false);
    }
    this.activeViewId = tab.viewId;
    tab.lastActiveAtMs = nowMs;
    if (!tab.view || tab.isHibernated) await this.mountTabView(tab, tab.currentUrl);
    if (tab.view) {
      tab.view.setBounds({ ...this.lastBounds });
      tab.view.setVisible(!this.isOccluded);
    }
  }

  private async hibernateTab(viewId: string): Promise<void> {
    const tab = this.tabs.find((t) => t.viewId === viewId);
    if (!tab?.view || tab.isHibernated) return;
    tab.currentUrl = tab.view.webContents.getURL() || tab.currentUrl;
    this.deps.hostWindow.contentView.removeChildView(tab.view);
    tab.view.webContents.close?.();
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
    this.tabs.find((t) => t.viewId === this.activeViewId)?.view?.setBounds({ ...this.lastBounds });
  }

  setOverlayState(occluded: boolean): void {
    this.isOccluded = occluded;
    const active = this.tabs.find((t) => t.viewId === this.activeViewId);
    if (!active?.view || active.isHibernated) return;
    if (occluded) active.view.setVisible(false);
    else {
      active.view.setBounds({ ...this.lastBounds });
      active.view.setVisible(true);
    }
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
    return true;
  }

  async closeTab(viewId: string): Promise<boolean> {
    const idx = this.tabs.findIndex((t) => t.viewId === viewId);
    if (idx === -1) return false;
    const [removed] = this.tabs.splice(idx, 1);
    if (removed?.view) {
      await removed.view.webContents.session.clearCache();
      this.deps.hostWindow.contentView.removeChildView(removed.view);
      removed.view.webContents.close?.();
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
    if (!tab?.view) throw new Error(`Vista activa no encontrada para archivar PDF: ${viewId}`);
    return archiveInlinePdf(tab.view.webContents, explicitPdfUrl);
  }

  /** Devuelve el WebContents vivo de una pestana activa para inyeccion ciega segura. */
  getWebContentsForView(viewId: string): PortalViewAdapter['webContents'] | null {
    const tab = this.tabs.find((t) => t.viewId === viewId);
    return tab?.view && !tab.isHibernated ? tab.view.webContents : null;
  }

  /** Desmonta de forma limpia todas las vistas WebContentsView al cerrar la aplicacion. */
  disposeAll(): void {
    for (const tab of this.tabs) {
      if (tab.view) {
        this.deps.hostWindow.contentView.removeChildView(tab.view);
        tab.view.webContents.close?.();
        tab.view = null;
      }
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
