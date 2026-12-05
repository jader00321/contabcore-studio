import { describe, expect, it, vi } from 'vitest';
import {
  installPortalHardeningGuards,
  type MutationRecordLike,
  type PortalDocumentLike,
  type PortalEventLike,
  type PortalWindowLike,
} from '../../apps/desktop/src/preload/preload-portal';
import {
  buildCleanChromeUserAgent,
  evaluateTabMemoryPolicy,
  isAllowedPortalUrl,
  isNeutralSunatAuthUrl,
  mapBeforeInputShortcut,
  PortalViewManager,
  resolvePartitionId,
  type ContentViewHostLike,
  type PortalViewAdapter,
} from '../../apps/desktop/src/main/windows/portal-view-manager';
import { registerPortalIpcHandlers } from '../../apps/desktop/src/main/ipc/portal-ipc';
import { signPortalsManifest } from '../../apps/desktop/src/server/portals/default-portals-config';
import { generateKeyPairSync } from 'node:crypto';

describe('F1-S5 Preload Hardening, Z-Order WebContentsView, Popups, Memoria y Atajos', () => {
  it('bloquea F12/DevTools/copy/cut y revierte mutacion de input password a text via MutationObserver', () => {
    const docListeners = new Map<string, Array<(e: PortalEventLike) => void>>();
    const pwInput = {
      tagName: 'INPUT',
      type: 'password',
      attrs: { type: 'password' } as Record<string, string>,
      getAttribute(k: string) {
        return this.attrs[k] ?? null;
      },
      setAttribute(k: string, v: string) {
        this.attrs[k] = v;
      },
    };
    const textInput = { tagName: 'INPUT', type: 'text', getAttribute: () => 'text' };

    let observerCb: ((m: MutationRecordLike[]) => void) | null = null;
    const doc: PortalDocumentLike = {
      activeElement: pwInput,
      documentElement: {},
      querySelectorAll: () => [pwInput],
      addEventListener: (t, fn) => {
        docListeners.set(t, [...(docListeners.get(t) ?? []), fn]);
      },
    };
    const win: PortalWindowLike = {
      MutationObserver: class {
        constructor(cb: (m: MutationRecordLike[]) => void) {
          observerCb = cb;
        }
        observe() {}
        disconnect() {}
      },
    };
    installPortalHardeningGuards(doc, win, { blindMode: true });

    const fire = (type: string, extra: Partial<PortalEventLike>) => {
      let prevented = false;
      const evt: PortalEventLike = {
        preventDefault: () => {
          prevented = true;
        },
        ...extra,
      };
      for (const fn of docListeners.get(type) ?? []) fn(evt);
      return prevented;
    };

    expect(fire('contextmenu', {})).toBe(true);
    expect(fire('keydown', { key: 'F12' })).toBe(true);
    expect(fire('keydown', { key: 'I', ctrlKey: true, shiftKey: true })).toBe(true);
    expect(fire('keydown', { key: 'J', ctrlKey: true, shiftKey: true })).toBe(true);
    expect(fire('keydown', { key: 'U', ctrlKey: true })).toBe(true);
    expect(fire('copy', { target: pwInput })).toBe(true);
    expect(fire('cut', { target: pwInput })).toBe(true);
    doc.activeElement = textInput;
    expect(fire('copy', { target: textInput })).toBe(false);

    pwInput.type = 'text';
    pwInput.setAttribute('type', 'text');
    observerCb!([{ type: 'attributes', attributeName: 'type', target: pwInput }]);
    expect(pwInput.type).toBe('password');
    expect(pwInput.getAttribute('type')).toBe('password');
  });

  it('valida particiones, URLs permitidas vs phishing, politica de memoria 6/7-8/>8 y before-input-event', () => {
    expect(resolvePartitionId('c1', '20100070970')).toBe('persist:ruc_20100070970');
    expect(resolvePartitionId('c-en-tramite', null)).toBe('persist:client_c-en-tramite');

    const domains = ['sunat.gob.pe', 'afpnet.com.pe'];
    expect(isAllowedPortalUrl('https://e-menu.sunat.gob.pe/menu', domains)).toBe(true);
    expect(isAllowedPortalUrl('blob:https://e-menu.sunat.gob.pe/uuid-pdf', domains)).toBe(true);
    expect(isAllowedPortalUrl('about:blank', domains)).toBe(true);
    expect(isAllowedPortalUrl('https://sunat.gob.pe.evil-phish.com/login', domains)).toBe(false);
    expect(isAllowedPortalUrl('blob:null/evil', domains)).toBe(false);

    const now = 1_000_000;
    const mkTab = (i: number, idleMs: number, isActive = false) => ({
      viewId: `v${i}`,
      lastActiveAtMs: now - idleMs,
      isActive,
      isHibernated: false,
    });
    expect(
      evaluateTabMemoryPolicy(
        [1, 2, 3, 4, 5, 6].map((i) => mkTab(i, 700_000)),
        now,
      ),
    ).toEqual({ tabsToHibernate: [], softLimitWarning: false });
    const pol7 = evaluateTabMemoryPolicy(
      [1, 2, 3, 4, 5, 6, 7].map((i) => mkTab(i, i === 1 ? 800_000 : 1_000, i === 7)),
      now,
    );
    expect(pol7).toEqual({ tabsToHibernate: ['v1'], softLimitWarning: false });
    expect(
      evaluateTabMemoryPolicy(
        [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => mkTab(i, 1_000, i === 9)),
        now,
      ).softLimitWarning,
    ).toBe(true);

    expect(mapBeforeInputShortcut({ key: 'k', control: true })).toBe('OMNI_SEARCH');
    expect(mapBeforeInputShortcut({ key: 'l', control: true })).toBe('PIN_LOCK');
    expect(mapBeforeInputShortcut({ key: 'r', control: true, shift: true })).toBe(
      'REINJECT_CREDENTIALS',
    );
    expect(mapBeforeInputShortcut({ key: 'b', control: true })).toBe('TOGGLE_SIDEBAR');
    expect(mapBeforeInputShortcut({ key: 'Escape' })).toBe('CLOSE_OVERLAY');
    expect(mapBeforeInputShortcut({ key: '3', control: true })).toBe('SWITCH_TAB_3');
    expect(mapBeforeInputShortcut({ key: '9', control: true })).toBe('SWITCH_TAB_LAST');
  });

  it('controla WebContentsView: z-order setVisible sin destruir sesion, windowOpenHandler y clearCache', async () => {
    const attached: PortalViewAdapter[] = [];
    const pushed: unknown[] = [];
    let visibleState = true;
    let clearedCache = false;
    let openHandler!: (d: { url: string }) => {
      action: string;
      overrideBrowserWindowOptions?: Record<string, unknown>;
    };
    let inputCb!: (
      e: { preventDefault: () => void },
      input: { key: string; control?: boolean },
    ) => void;

    const hostWindow: ContentViewHostLike = {
      contentView: { addChildView: (v) => attached.push(v), removeChildView: () => {} },
    };
    const mgr = new PortalViewManager({
      hostWindow,
      preloadPortalPath: 'C:/app/out/preload/preload-portal.js',
      getDownloadsRootPath: () => 'C:/Estudio',
      onPushEvent: (e) => pushed.push(e),
      createPortalView: () => ({
        setBounds: () => {},
        setVisible: (v) => {
          visibleState = v;
        },
        webContents: {
          loadURL: async () => {},
          downloadURL: () => {},
          getURL: () => 'https://e-menu.sunat.gob.pe/',
          session: {
            clearCache: async () => {
              clearedCache = true;
            },
            on: () => {},
          },
          setWindowOpenHandler: (fn) => {
            openHandler = fn;
          },
          on: (_ev, fn) => {
            inputCb = fn;
          },
        },
      }),
    });

    const opened = await mgr.openOrActivateTab({
      viewId: 'view-1',
      clientId: 'c-uuid',
      ruc: '20100070970',
      razonSocial: 'DEMO SAC',
      portalCode: 'SUNAT_SOL_BUZON',
      url: 'https://e-menu.sunat.gob.pe',
      allowedDomains: ['sunat.gob.pe'],
    });
    expect(opened.partitionId).toBe('persist:ruc_20100070970');
    expect(attached.length).toBe(1);

    mgr.setOverlayState(true);
    expect(visibleState).toBe(false);
    expect(mgr.getTabSnapshot()[0]?.isHibernated).toBe(false);
    mgr.setOverlayState(false);
    expect(visibleState).toBe(true);

    const allowedPopup = openHandler({ url: 'https://ww1.sunat.gob.pe/constancia' });
    expect(allowedPopup.action).toBe('allow');
    expect(
      (allowedPopup.overrideBrowserWindowOptions?.webPreferences as Record<string, unknown>)
        .partition,
    ).toBe('persist:ruc_20100070970');
    expect(openHandler({ url: 'https://malicious-site.example/phish' }).action).toBe('deny');

    let keyPrevented = false;
    inputCb(
      {
        preventDefault: () => {
          keyPrevented = true;
        },
      },
      { key: 'K', control: true },
    );
    expect(keyPrevented).toBe(true);
    expect(pushed).toEqual([{ type: 'shortcut:triggered', shortcut: 'OMNI_SEARCH' }]);

    await mgr.closeTab('view-1');
    expect(clearedCache).toBe(true);
  });

  it('desacopla vista al salir de workspace, bloquea abrir http externo y hace disposeAll idempotente', async () => {
    let addCalls = 0;
    let removeCalls = 0;
    let hostDestroyed = false;
    let visible = true;
    const loadedUrls: string[] = [];
    const openedExt: string[] = [];
    let currentUrl = 'https://www.afpnet.com.pe/';
    let backUsed = false;
    let fwdUsed = false;
    let reloaded = false;

    const hostWindow: ContentViewHostLike = {
      isDestroyed: () => hostDestroyed,
      contentView: {
        addChildView: () => {
          addCalls += 1;
        },
        removeChildView: () => {
          if (hostDestroyed) throw new TypeError('Object has been destroyed');
          removeCalls += 1;
        },
      },
    };
    const mgr = new PortalViewManager({
      hostWindow,
      preloadPortalPath: 'C:/app/out/preload/preload-portal.js',
      getDownloadsRootPath: () => 'C:/Estudio',
      createPortalView: () => ({
        setBounds: () => {},
        setVisible: (v) => {
          visible = v;
        },
        webContents: {
          loadURL: async (u) => {
            loadedUrls.push(u);
            currentUrl = u;
          },
          downloadURL: () => {},
          getURL: () => currentUrl,
          getTitle: () => 'AFPnet Portal',
          reload: () => {
            reloaded = true;
          },
          navigationHistory: {
            canGoBack: () => true,
            canGoForward: () => true,
            goBack: () => {
              backUsed = true;
            },
            goForward: () => {
              fwdUsed = true;
            },
          },
          session: { clearCache: async () => {}, on: () => {} },
          setWindowOpenHandler: () => ({ action: 'deny' }),
          on: () => {},
        },
      }),
    });

    await mgr.openOrActivateTab({
      viewId: 'view-c1',
      clientId: 'client-1',
      ruc: '20100070970',
      razonSocial: 'DEMO SAC',
      portalCode: 'EXT_AFPNET',
      url: 'https://www.afpnet.com.pe/',
      allowedDomains: ['afpnet.com.pe'],
    });
    // Reutiliza pestaña unica para mismo cliente al cambiar a BN Detracciones
    await mgr.openOrActivateTab({
      clientId: 'client-1',
      ruc: '20100070970',
      razonSocial: 'DEMO SAC',
      portalCode: 'EXT_BN_DETRACCIONES',
      url: 'https://bancaporinternet.bn.com.pe/BNWeb/Inicio',
      allowedDomains: ['bancaporinternet.bn.com.pe', 'zonasegura.bn.com.pe'],
    });
    expect(mgr.getTabSnapshot()).toHaveLength(1);
    expect(loadedUrls).toHaveLength(2);

    mgr.setWorkspaceVisible(false);
    expect(removeCalls).toBe(1);
    expect(visible).toBe(false);
    expect(mgr.getTabSnapshot()[0]?.isAttached).toBe(false);
    // Quitar overlay estando fuera de workspace no debe re-mostrar la vista nativa
    mgr.setOverlayState(false);
    expect(visible).toBe(false);
    expect(addCalls).toBe(1);

    mgr.setWorkspaceVisible(true);
    expect(addCalls).toBe(2);
    expect(visible).toBe(true);

    await mgr.navigateAction('view-c1', 'BACK');
    await mgr.navigateAction('view-c1', 'FORWARD');
    await mgr.navigateAction('view-c1', 'RELOAD');
    expect([backUsed, fwdUsed, reloaded]).toEqual([true, true, true]);

    await mgr.navigateAction('view-c1', 'OPEN_EXTERNAL', undefined, (u) => {
      openedExt.push(u);
    });
    expect(openedExt).toEqual(['https://bancaporinternet.bn.com.pe/BNWeb/Inicio']);

    const extSpy = vi.fn();
    await expect(
      mgr.navigateAction('view-c1', 'OPEN_EXTERNAL', 'http://inseguro.example/', extSpy),
    ).rejects.toThrow('EXTERNAL_URL_HTTPS_ONLY');
    await expect(
      mgr.navigateAction('view-c1', 'OPEN_EXTERNAL', 'javascript:alert(1)', extSpy),
    ).rejects.toThrow('EXTERNAL_URL_HTTPS_ONLY');
    expect(extSpy).not.toHaveBeenCalled();

    hostDestroyed = true;
    expect(() => mgr.disposeAll()).not.toThrow();
    expect(() => mgr.disposeAll()).not.toThrow();
    expect(mgr.getTabSnapshot()).toHaveLength(0);
    expect(mgr.getActiveViewId()).toBeNull();
  });

  it('aplica User-Agent Chrome Windows limpio, protege will-navigate con query OAuth2, did-create-window, SSO y reinyeccion', async () => {
    const cleanUa = buildCleanChromeUserAgent('131.0.6778.10');
    expect(cleanUa).toContain('Chrome/131.0.0.0 Safari/537.36');
    expect(cleanUa).not.toContain('Electron');
    expect(cleanUa).not.toContain('ContabCoreStudio');
    expect(isNeutralSunatAuthUrl('https://api-seguridad.sunat.gob.pe/')).toBe(true);
    expect(
      isNeutralSunatAuthUrl(
        'https://api-seguridad.sunat.gob.pe/v1/clientessol/x/oauth2/loginMenuSol',
      ),
    ).toBe(true);
    expect(
      isNeutralSunatAuthUrl(
        'https://api-seguridad.sunat.gob.pe/v1/clientessol/x/oauth2/loginMenuSol?originalUrl=https://e-menu.sunat.gob.pe&state=1',
      ),
    ).toBe(false);

    const wcListeners = new Map<string, Array<(...args: unknown[]) => void>>();
    const childListeners = new Map<string, Array<(...args: unknown[]) => void>>();
    const loads: string[] = [];
    let currentUrl = 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm';
    let sessionUa = '';
    let wcUa = '';
    let childMenuVisible: boolean | null = null;
    let childUa = '';
    const blocked: Array<{ portalCode: string; blockedUrl: string }> = [];

    const mgr = new PortalViewManager({
      hostWindow: { contentView: { addChildView: () => {}, removeChildView: () => {} } },
      preloadPortalPath: 'C:/app/out/preload/preload-portal.js',
      getDownloadsRootPath: () => 'C:/Estudio',
      onSecurityBlocked: (d) => blocked.push(d),
      createPortalView: () => ({
        setBounds: () => {},
        setVisible: () => {},
        webContents: {
          mainFrame: {
            url: currentUrl,
            executeJavaScript: async (code: string) =>
              code.includes('captchaSel')
                ? {
                    isLoggedIn: currentUrl.includes('MenuInternet'),
                    captchaSel: null,
                    errorText: null,
                  }
                : true,
          },
          loadURL: async (u: string) => {
            loads.push(u);
            currentUrl = u;
          },
          downloadURL: () => {},
          getURL: () => currentUrl,
          setUserAgent: (ua: string) => {
            wcUa = ua;
          },
          session: {
            clearCache: async () => {},
            setUserAgent: (ua: string) => {
              sessionUa = ua;
            },
            on: () => {},
          },
          setWindowOpenHandler: () => {},
          on: (ev: string, fn: unknown) => {
            wcListeners.set(ev, [
              ...(wcListeners.get(ev) ?? []),
              fn as (...args: unknown[]) => void,
            ]);
          },
        } as unknown as PortalViewAdapter['webContents'],
      }),
    });

    const ssoUrl = 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm?pestana=*&agrupa=*';
    const tab1 = await mgr.openOrActivateTab({
      clientId: '11111111-1111-4111-8111-111111111111',
      ruc: '10038885010',
      razonSocial: 'ANCAJIMA ANA',
      portalCode: 'SUNAT_SOL_BUZON',
      url: ssoUrl,
      allowedDomains: ['*.sunat.gob.pe'],
    });
    expect(wcUa).toContain('Chrome/');
    expect(wcUa).not.toContain('Electron');
    expect(sessionUa).toBe(wcUa);

    // Cambiar dentro de MenuInternet SSO no recarga destructivamente si sesion esta viva
    await mgr.openOrActivateTab({
      clientId: '11111111-1111-4111-8111-111111111111',
      ruc: '10038885010',
      razonSocial: 'ANCAJIMA ANA',
      portalCode: 'SUNAT_SOL_FICHA_RUC',
      url: ssoUrl,
      allowedDomains: ['*.sunat.gob.pe'],
    });
    expect(loads).toHaveLength(1);

    // will-navigate permite redirecciones OAuth2 completas y bloquea phishing
    let allowedPrevented = false;
    for (const fn of wcListeners.get('will-navigate') ?? []) {
      fn(
        { preventDefault: () => (allowedPrevented = true) },
        'https://e-factura.sunat.gob.pe/a?originalUrl=x&state=9',
      );
    }
    expect(allowedPrevented).toBe(false);
    let phishPrevented = false;
    for (const fn of wcListeners.get('will-navigate') ?? []) {
      fn({ preventDefault: () => (phishPrevented = true) }, 'https://evil-sunat.example/steal');
    }
    expect(phishPrevented).toBe(true);
    expect(blocked[0]?.blockedUrl).toBe('https://evil-sunat.example/steal');

    // did-create-window endurece popups PDF heredando UA limpio, menu oculto y will-navigate
    for (const fn of wcListeners.get('did-create-window') ?? []) {
      fn({
        setMenuBarVisibility: (v: boolean) => (childMenuVisible = v),
        webContents: {
          setUserAgent: (ua: string) => (childUa = ua),
          on: (ev: string, cb: (...a: unknown[]) => void) =>
            childListeners.set(ev, [...(childListeners.get(ev) ?? []), cb]),
        },
      });
    }
    expect(childMenuVisible).toBe(false);
    expect(childUa).not.toContain('Electron');
    let childBlocked = false;
    for (const fn of childListeners.get('will-navigate') ?? []) {
      fn({ preventDefault: () => (childBlocked = true) }, 'https://evil.example/pdf');
    }
    expect(childBlocked).toBe(true);

    // Re-inyectar sobre raiz neutra api-seguridad recarga la launchUrl oficial antes de inyectar
    const kp = generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    const manifest = signPortalsManifest(kp.privateKey);
    const handlers = new Map<string, (e: never, raw: unknown) => Promise<unknown>>();
    registerPortalIpcHandlers({
      ipcMain: { handle: (ch, h) => handlers.set(ch, h as never) },
      portalManager: mgr,
      getDownloadsRootPath: () => 'C:/Estudio',
      waitAfterSubmitMs: 0,
      domReadyPollIntervalMs: 0,
      domReadyTimeoutMs: 0,
      getPortalsManifest: async () => manifest,
      getServerIdentityPubPem: () => kp.publicKey,
      requestInjectPayload: async () => ({
        clientId: '11111111-1111-4111-8111-111111111111',
        ruc: '10038885010',
        razonSocial: 'ANCAJIMA ANA',
        portalCode: 'SUNAT_SOL_BUZON',
        requiresCredentials: true,
        resolvedVaultCode: 'SUNAT_SOL',
        vaultEntryId: 've-1',
        usernamePlain: 'USER',
        secretPlain: 'Clave#1',
      }),
    });
    currentUrl = 'https://api-seguridad.sunat.gob.pe/';
    await handlers.get('portal:launch-blind')!({} as never, {
      viewId: tab1.viewId,
      clientId: '11111111-1111-4111-8111-111111111111',
      portalCode: 'SUNAT_SOL_BUZON',
    });
    currentUrl = 'https://api-seguridad.sunat.gob.pe/';
    const loadsBeforeReinject = loads.length;
    await handlers.get('portal:reinject-credentials')!({} as never, { viewId: tab1.viewId });
    expect(loads.length).toBe(loadsBeforeReinject + 1);
    expect(loads[loads.length - 1]).toBe(ssoUrl);
  });
});
