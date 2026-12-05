import { isAllowedPortalUrl } from './portal-policy';

export interface WindowOpenDecision {
  action: 'allow' | 'deny';
  overrideBrowserWindowOptions?: Record<string, unknown>;
}

interface EventEmitterLike {
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
}

interface UserAgentTargetLike {
  setUserAgent?: (userAgent: string) => void;
  session?: { setUserAgent?: (userAgent: string) => void };
}

export interface PortalSecurityHooksParams {
  partitionId: string;
  preloadPortalPath: string;
  portalCode: string;
  chromeVersion?: string;
  getAllowedDomains: () => readonly string[];
  onSecurityBlocked?: (detail: { portalCode: string; blockedUrl: string }) => void;
}

const DEFAULT_CHROME_MAJOR = '131';
const BASE_PORTAL_WEB_PREFS = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  devTools: false,
} as const;

/** Construye un User-Agent estandar de Chrome en Windows sin tokens Electron ni ContabCoreStudio. */
export function buildCleanChromeUserAgent(chromeVersion?: string): string {
  const raw =
    chromeVersion ?? (typeof process !== 'undefined' ? process.versions?.chrome : '') ?? '';
  const major = /^(\d{2,3})/.exec(raw.trim())?.[1] ?? DEFAULT_CHROME_MAJOR;
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

/** Aplica el User-Agent Chrome limpio sobre la sesion aislada y webContents si exponen setUserAgent. */
export function applyCleanPortalUserAgent(
  target: UserAgentTargetLike,
  chromeVersion?: string,
): string {
  const cleanUa = buildCleanChromeUserAgent(chromeVersion);
  target.session?.setUserAgent?.(cleanUa);
  target.setUserAgent?.(cleanUa);
  return cleanUa;
}

/** Detecta si la vista cayo en la pagina raiz neutra "Bienvenidos a SUNAT" sin contexto OAuth2. */
export function isNeutralSunatAuthUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.hostname.toLowerCase() !== 'api-seguridad.sunat.gob.pe') return false;
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (cleanPath === '') return true;
    if (!cleanPath.endsWith('/oauth2/loginMenuSol')) return false;
    return !(
      parsed.searchParams.has('originalUrl') ||
      parsed.searchParams.has('state') ||
      parsed.searchParams.has('client_id') ||
      parsed.searchParams.has('redirect_uri')
    );
  } catch {
    return false;
  }
}

/** Protege will-navigate contra dominios no autorizados sin mutilar query strings OAuth2. */
export function attachWillNavigateGuard(
  wc: unknown,
  params: Pick<PortalSecurityHooksParams, 'portalCode' | 'getAllowedDomains' | 'onSecurityBlocked'>,
): void {
  (wc as EventEmitterLike).on?.('will-navigate', (eventObj, navigationUrl) => {
    const blockedUrl = typeof navigationUrl === 'string' ? navigationUrl : '';
    if (!isAllowedPortalUrl(blockedUrl, params.getAllowedDomains())) {
      (eventObj as { preventDefault?: () => void } | undefined)?.preventDefault?.();
      params.onSecurityBlocked?.({ portalCode: params.portalCode, blockedUrl });
    }
  });
}

/** Instancia un WebContentsView nativo de Electron aislado y con User-Agent Chrome limpio. */
export async function createDefaultElectronPortalView<T>(
  partition: string,
  preloadPath: string,
): Promise<T> {
  const electronMod = await import('electron');
  const view = new electronMod.WebContentsView({
    webPreferences: {
      ...BASE_PORTAL_WEB_PREFS,
      partition,
      preload: preloadPath,
      spellcheck: false,
      disableDialogs: false,
    },
  });
  applyCleanPortalUserAgent(view.webContents as unknown as UserAgentTargetLike);
  return view as unknown as T;
}

/** Registra UA Chrome limpio, will-navigate, windowOpenHandler y did-create-window en un WebContentsView. */
export function attachPortalViewSecurityHooks(
  wc: UserAgentTargetLike & {
    setWindowOpenHandler: (fn: (details: { url: string }) => WindowOpenDecision) => void;
  },
  params: PortalSecurityHooksParams,
): void {
  applyCleanPortalUserAgent(wc, params.chromeVersion);
  attachWillNavigateGuard(wc, params);
  wc.setWindowOpenHandler(({ url }) => {
    if (!isAllowedPortalUrl(url, params.getAllowedDomains())) {
      params.onSecurityBlocked?.({ portalCode: params.portalCode, blockedUrl: url });
      return { action: 'deny' };
    }
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        autoHideMenuBar: true,
        webPreferences: {
          ...BASE_PORTAL_WEB_PREFS,
          partition: params.partitionId,
          preload: params.preloadPortalPath,
        },
      },
    };
  });
  (wc as EventEmitterLike).on?.('did-create-window', (childWinRaw) => {
    const childWin = childWinRaw as {
      setMenuBarVisibility?: (visible: boolean) => void;
      webContents?: UserAgentTargetLike;
    } | null;
    if (!childWin) return;
    childWin.setMenuBarVisibility?.(false);
    if (childWin.webContents) {
      applyCleanPortalUserAgent(childWin.webContents, params.chromeVersion);
      attachWillNavigateGuard(childWin.webContents, params);
    }
  });
}
