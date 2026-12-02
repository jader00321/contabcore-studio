import type { PortalNavigateActionRequest, PortalNavigationStateDto } from '@contabcore/shared';
import { isAllowedPortalUrl } from './portal-policy';

export interface PortalNavHistoryLike {
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  goBack: () => void;
  goForward: () => void;
}

export interface PortalNavWebContentsLike {
  loadURL: (url: string) => Promise<void> | void;
  getURL: () => string;
  getTitle?: () => string;
  isLoading?: () => boolean;
  isDestroyed?: () => boolean;
  reload?: () => void;
  canGoBack?: () => boolean;
  canGoForward?: () => boolean;
  goBack?: () => void;
  goForward?: () => void;
  navigationHistory?: PortalNavHistoryLike;
}

export interface PortalNavTabInput {
  viewId: string;
  portalCode: string;
  configuredUrl: string;
  currentUrl: string;
  allowedDomains: readonly string[];
  isHibernated: boolean;
  isLoading: boolean;
  pageTitle: string | null;
  view: { webContents: PortalNavWebContentsLike } | null;
}

/** Extrae el host seguro (sin credenciales ni query params) para el encabezado visual. */
export function extractSafeHost(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || rawUrl === 'about:blank') return null;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.host : null;
  } catch {
    return null;
  }
}

/** Construye una instantanea segura de navegacion del WebContents activo. */
export function buildPortalNavigationState(
  tab: PortalNavTabInput,
  isDestroyed: boolean,
): PortalNavigationStateDto {
  if (!tab.view || tab.isHibernated || isDestroyed) {
    return {
      viewId: tab.viewId,
      canGoBack: false,
      canGoForward: false,
      isLoading: false,
      currentHost: extractSafeHost(tab.currentUrl),
      pageTitle: tab.pageTitle,
    };
  }
  const wc = tab.view.webContents;
  let rawUrl = tab.currentUrl;
  try {
    rawUrl = wc.getURL() || tab.currentUrl;
  } catch {
    rawUrl = tab.currentUrl;
  }
  const hist = wc.navigationHistory;
  let title = tab.pageTitle;
  try {
    const wcTitle = wc.getTitle?.();
    if (typeof wcTitle === 'string' && wcTitle.trim()) title = wcTitle.trim();
  } catch {
    // Ignore destroyed webContents title lookup
  }
  return {
    viewId: tab.viewId,
    canGoBack: hist ? Boolean(hist.canGoBack()) : Boolean(wc.canGoBack?.()),
    canGoForward: hist ? Boolean(hist.canGoForward()) : Boolean(wc.canGoForward?.()),
    isLoading: wc.isLoading ? Boolean(wc.isLoading()) : tab.isLoading,
    currentHost: extractSafeHost(rawUrl),
    pageTitle: title,
  };
}

/** Registra listeners de carga y navegacion sobre webContents manteniendo before-input-event al final. */
export function attachPortalNavListeners(
  wc: PortalNavWebContentsLike,
  handlers: {
    onLoadingChange: (loading: boolean) => void;
    onTitleUpdated: (title: string) => void;
    onStateChanged: () => void;
  },
): void {
  const emitter = wc as unknown as {
    on?: (ev: string, listener: (...args: unknown[]) => void) => void;
  };
  emitter.on?.('did-start-loading', () => handlers.onLoadingChange(true));
  emitter.on?.('did-stop-loading', () => handlers.onLoadingChange(false));
  emitter.on?.('did-navigate', () => handlers.onStateChanged());
  emitter.on?.('did-navigate-in-page', () => handlers.onStateChanged());
  emitter.on?.('page-title-updated', (_event, title) => {
    if (typeof title === 'string' && title.trim()) handlers.onTitleUpdated(title.trim());
    else handlers.onStateChanged();
  });
}

/** Ejecuta acciones reales de navegacion (atras, adelante, recargar, externo HTTPS, navegar HTTPS). */
export async function executePortalNavigationAction(params: {
  tab: PortalNavTabInput;
  action: PortalNavigateActionRequest['action'];
  targetUrl?: string;
  openExternal?: (url: string) => Promise<void> | void;
  onSecurityBlocked?: (detail: { portalCode: string; blockedUrl: string }) => void;
}): Promise<void> {
  const { tab, action, targetUrl, openExternal, onSecurityBlocked } = params;
  const wc = tab.view?.webContents;
  if (!wc) throw new Error('PORTAL_VIEW_NOT_ACTIVE');
  const hist = wc.navigationHistory;
  if (action === 'BACK') {
    if (hist ? hist.canGoBack() : wc.canGoBack?.()) {
      if (hist) hist.goBack();
      else wc.goBack?.();
    }
    return;
  }
  if (action === 'FORWARD') {
    if (hist ? hist.canGoForward() : wc.canGoForward?.()) {
      if (hist) hist.goForward();
      else wc.goForward?.();
    }
    return;
  }
  if (action === 'RELOAD') {
    if (wc.reload) wc.reload();
    else await wc.loadURL(wc.getURL() || tab.currentUrl);
    return;
  }
  if (action === 'OPEN_EXTERNAL') {
    const candidate = targetUrl ?? (wc.getURL() || tab.currentUrl);
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      throw new Error('EXTERNAL_URL_INVALID');
    }
    if (parsed.protocol !== 'https:') throw new Error('EXTERNAL_URL_HTTPS_ONLY');
    await openExternal?.(parsed.toString());
    return;
  }
  if (action === 'NAVIGATE_HTTPS') {
    let parsed: URL;
    try {
      parsed = new URL(targetUrl ?? '');
    } catch {
      throw new Error('PORTAL_URL_INVALID');
    }
    if (
      parsed.protocol !== 'https:' ||
      !isAllowedPortalUrl(parsed.toString(), tab.allowedDomains)
    ) {
      onSecurityBlocked?.({ portalCode: tab.portalCode, blockedUrl: targetUrl ?? '' });
      throw new Error('PORTAL_DOMAIN_NOT_ALLOWED');
    }
    tab.configuredUrl = parsed.toString();
    tab.currentUrl = parsed.toString();
    await wc.loadURL(parsed.toString());
  }
}
