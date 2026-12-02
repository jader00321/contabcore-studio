import type {
  OfficialPortalCode,
  PortalDefinitionConfig,
  PortalLoginStepSchema,
  PortalsConfigManifest,
} from '@contabcore/shared';
import type { z } from 'zod';
import { wipeBuffer } from '../../server/crypto/vault-cipher';
import { verifyPortalsConfigSignature } from '../../server/portals/default-portals-config';

type PortalLoginStep = z.infer<typeof PortalLoginStepSchema>;

export interface WebFrameLike {
  url: string;
  detached?: boolean;
  executeJavaScript: (code: string, userGesture?: boolean) => Promise<unknown>;
}

export interface WebContentsLike {
  mainFrame: WebFrameLike & { framesInSubtree?: readonly WebFrameLike[] };
  getURL?: () => string;
}

export interface BlindInjectPayload {
  clientId: string;
  ruc: string | null;
  portalCode: OfficialPortalCode;
  vaultEntryId: string | null;
  usernamePlain: string | null;
  secretBuffer?: Buffer | null;
  secretPlain?: string | null;
}

export interface BlindAutoLoginDeps {
  viewId: string;
  webContents: WebContentsLike;
  manifest: PortalsConfigManifest;
  serverIdentityPubPem: string;
  payload: BlindInjectPayload;
  isPublicLookup?: boolean;
  onHealthUpdate?: (status: 'OK' | 'RECHAZADA', reason?: string | null) => Promise<void> | void;
  onCaptchaDetected?: () => Promise<void> | void;
  waitAfterSubmit?: () => Promise<void>;
}

export interface BlindAutoLoginResult {
  status:
    | 'AUTHENTICATED'
    | 'ALREADY_AUTHENTICATED'
    | 'CAPTCHA_REQUIRED'
    | 'CREDENTIALS_REJECTED'
    | 'FAILED';
  viewId: string;
  clientId: string;
  portalCode: OfficialPortalCode;
  frameUrl: string | null;
  message: string;
  errorText?: string | null;
  matchedCaptchaSelector?: string | null;
}

export class BlindLoginError extends Error {
  readonly code:
    'INVALID_PORTALS_CONFIG_SIGNATURE' | 'PORTAL_CONFIG_NOT_FOUND' | 'TARGET_FRAME_NOT_FOUND';
  constructor(code: BlindLoginError['code'], message: string) {
    super(message);
    this.name = 'BlindLoginError';
    this.code = code;
  }
}

/** Selecciona el WebFrameMain objetivo recorriendo framesInSubtree (soporte iframes cross-origin SUNAT). */
export function selectTargetFrame(
  frames: readonly WebFrameLike[],
  frameTarget: PortalDefinitionConfig['frameTarget'],
): WebFrameLike | null {
  const live = frames.filter((f) => !f.detached);
  if (live.length === 0) return null;

  if (frameTarget.mode === 'MAIN_FRAME') {
    return (
      live.find((f) => frameTarget.urlContains.some((sub) => f.url.includes(sub))) ??
      live[0] ??
      null
    );
  }

  for (const pattern of frameTarget.urlContains) {
    const childMatch = live.find((f, idx) => idx > 0 && f.url.includes(pattern));
    if (childMatch) return childMatch;
    const anyMatch = live.find((f) => f.url.includes(pattern));
    if (anyMatch) return anyMatch;
  }
  return live[0] ?? null;
}

/** Genera script de inyeccion compatible con React, Angular y jQuery mediante descriptor nativo value. */
export function buildFieldInjectionScript(
  selectors: readonly string[],
  value: string,
  protectPassword = false,
): string {
  const selsJson = JSON.stringify(selectors);
  const valJson = JSON.stringify(value);
  return `(() => {
    const sels = ${selsJson};
    const val = ${valJson};
    for (let i = 0; i < sels.length; i++) {
      const el = document.querySelector(sels[i]);
      if (!el) continue;
      if (${protectPassword ? 'true' : 'false'}) {
        el.setAttribute('data-cc-blind-pw', '1');
        if (el.type && el.type !== 'password') el.type = 'password';
      }
      el.focus?.();
      const proto = window.HTMLInputElement?.prototype;
      const desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : undefined;
      if (desc && typeof desc.set === 'function') desc.set.call(el, val);
      else el.value = val;
      el.dispatchEvent?.(new Event('input', { bubbles: true }));
      el.dispatchEvent?.(new Event('change', { bubbles: true }));
      el.dispatchEvent?.(new Event('blur', { bubbles: true }));
      return true;
    }
    return false;
  })()`;
}

/** Genera script seguro de clic para botones previos (RUC/SOL) o SUBMIT / menu post-login. */
export function buildClickActionScript(selectors: readonly string[], focusOnly = false): string {
  return `(() => {
    const sels = ${JSON.stringify(selectors)};
    for (let i = 0; i < sels.length; i++) {
      const el = document.querySelector(sels[i]);
      if (!el) continue;
      ${focusOnly ? 'el.focus?.();' : 'el.click?.();'}
      return sels[i];
    }
    return null;
  })()`;
}

/** Genera script de inspeccion del DOM objetivo (sesion activa, CAPTCHA o banner de clave invalida). */
export function buildDomProbeScript(probe: {
  captchaSelectors: readonly string[];
  errorSelectors: readonly string[];
  successUrlContains: readonly string[];
  successDomSelectors: readonly string[];
}): string {
  return `(() => {
    const href = String(window.location?.href ?? '');
    const urlOk = ${JSON.stringify(probe.successUrlContains)}.some((s) => href.includes(s));
    const domOk = ${JSON.stringify(probe.successDomSelectors)}.some((s) => Boolean(document.querySelector(s)));
    const isVisible = (el) => {
      if (!el || el.hidden || el.getAttribute?.('aria-hidden') === 'true') return false;
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        const st = window.getComputedStyle(el);
        if (st && (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0')) {
          return false;
        }
      }
      return true;
    };
    const rejRx = /(clave|contrase|password|usuario|ruc|pin|credencial|incorrect|inv[aá]lid|no existe|err[oó]n|rechazad|bloquead|autenticaci|fall[oó]|verifi)/i;
    let captchaSel = null;
    for (const s of ${JSON.stringify(probe.captchaSelectors)}) {
      const cel = document.querySelector(s);
      if (cel && isVisible(cel)) { captchaSel = s; break; }
    }
    let errorText = null;
    for (const s of ${JSON.stringify(probe.errorSelectors)}) {
      const el = document.querySelector(s);
      if (!el || !isVisible(el)) continue;
      const txt = el?.textContent?.trim();
      if (txt && rejRx.test(txt)) { errorText = txt.slice(0, 180); break; }
    }
    return { isLoggedIn: urlOk || domOk, captchaSel, errorText };
  })()`;
}

async function probeFrameState(
  frame: WebFrameLike,
  portal: PortalDefinitionConfig,
): Promise<{ isLoggedIn: boolean; captchaSel: string | null; errorText: string | null }> {
  const res = await frame.executeJavaScript(
    buildDomProbeScript({
      captchaSelectors: portal.captchaSelectors,
      errorSelectors: portal.errorSelectors,
      successUrlContains: portal.successIndicator.urlContains,
      successDomSelectors: portal.successIndicator.domSelectors,
    }),
    false,
  );
  if (res && typeof res === 'object') {
    const o = res as Record<string, unknown>;
    return {
      isLoggedIn: Boolean(o.isLoggedIn),
      captchaSel: typeof o.captchaSel === 'string' ? o.captchaSel : null,
      errorText: typeof o.errorText === 'string' ? o.errorText : null,
    };
  }
  return { isLoggedIn: false, captchaSel: null, errorText: null };
}

async function runStepInFrame(
  frame: WebFrameLike,
  step: PortalLoginStep,
  payload: BlindInjectPayload,
  secretBuf: Buffer | null,
): Promise<void> {
  if (step.action === 'CLICK_IF_PRESENT' || step.action === 'SUBMIT') {
    await frame.executeJavaScript(buildClickActionScript(step.selectors, false), true);
    return;
  }
  if (step.action === 'FILL_FIELD') {
    const val = step.field === 'ruc' ? (payload.ruc ?? '') : (payload.usernamePlain ?? '');
    if (!val) return;
    await frame.executeJavaScript(buildFieldInjectionScript(step.selectors, val, false), true);
    return;
  }
  if (step.action === 'FILL_SECRET' && secretBuf && secretBuf.length > 0) {
    const code = buildFieldInjectionScript(step.selectors, secretBuf.toString('utf8'), true);
    await frame.executeJavaScript(code, true);
  }
}

/**
 * Ejecuta Blind Auto-Login validando firma Ed25519, seleccionando frame en subtree y zeroizando RAM secreta.
 */
export async function executeBlindAutoLogin(
  deps: BlindAutoLoginDeps,
): Promise<BlindAutoLoginResult> {
  if (!verifyPortalsConfigSignature(deps.manifest, deps.serverIdentityPubPem)) {
    throw new BlindLoginError(
      'INVALID_PORTALS_CONFIG_SIGNATURE',
      'Firma Ed25519 invalida o alterada en portals.config.json.',
    );
  }
  const portal = deps.manifest.portals.find((p) => p.portalCode === deps.payload.portalCode);
  if (!portal) {
    throw new BlindLoginError(
      'PORTAL_CONFIG_NOT_FOUND',
      `Portal sin adaptador: ${deps.payload.portalCode}`,
    );
  }

  const secretBuf =
    deps.payload.secretBuffer ??
    (deps.payload.secretPlain ? Buffer.from(deps.payload.secretPlain, 'utf8') : null);
  deps.payload.secretPlain = null;

  try {
    const sub = deps.webContents.mainFrame.framesInSubtree;
    const allFrames = sub && sub.length > 0 ? sub : [deps.webContents.mainFrame];
    const targetFrame = selectTargetFrame(allFrames, portal.frameTarget);
    if (!targetFrame) {
      throw new BlindLoginError(
        'TARGET_FRAME_NOT_FOUND',
        'No se encontro frame destino para inyeccion.',
      );
    }

    const preMainState = await probeFrameState(deps.webContents.mainFrame, portal);
    const preTargetState =
      targetFrame === deps.webContents.mainFrame
        ? preMainState
        : await probeFrameState(targetFrame, portal);
    if (preMainState.isLoggedIn || preTargetState.isLoggedIn) {
      if (portal.postLoginNavigation.menuClickSequence.length > 0) {
        await targetFrame.executeJavaScript(
          buildClickActionScript(portal.postLoginNavigation.menuClickSequence, false),
          true,
        );
      }
      return {
        status: 'ALREADY_AUTHENTICATED',
        viewId: deps.viewId,
        clientId: deps.payload.clientId,
        portalCode: deps.payload.portalCode,
        frameUrl: targetFrame.url,
        message: 'Sesion SSO vigente detectada; navegacion directa completada.',
      };
    }

    let captchaDetected: string | null = preTargetState.captchaSel;
    let submitted = false;

    for (const step of portal.loginSteps) {
      if (step.action === 'SUBMIT') {
        const checkBeforeSubmit = await probeFrameState(targetFrame, portal);
        captchaDetected = captchaDetected ?? checkBeforeSubmit.captchaSel;
        if (captchaDetected) {
          await targetFrame.executeJavaScript(
            buildClickActionScript(portal.captchaSelectors, true),
            true,
          );
          await deps.onCaptchaDetected?.();
          return {
            status: 'CAPTCHA_REQUIRED',
            viewId: deps.viewId,
            clientId: deps.payload.clientId,
            portalCode: deps.payload.portalCode,
            frameUrl: targetFrame.url,
            matchedCaptchaSelector: captchaDetected,
            message: 'Complete la verificacion humana (CAPTCHA) y pulse Ingresar en la pagina.',
          };
        }
        submitted = true;
      }
      await runStepInFrame(targetFrame, step, deps.payload, secretBuf);
    }

    wipeBuffer(secretBuf);
    if (!submitted && captchaDetected) {
      await deps.onCaptchaDetected?.();
      return {
        status: 'CAPTCHA_REQUIRED',
        viewId: deps.viewId,
        clientId: deps.payload.clientId,
        portalCode: deps.payload.portalCode,
        frameUrl: targetFrame.url,
        matchedCaptchaSelector: captchaDetected,
        message: 'RUC completado. Complete la verificacion humana para consultar.',
      };
    }

    const isPublic = Boolean(
      deps.isPublicLookup || portal.authMode === 'PUBLIC_RUC' || !deps.payload.vaultEntryId,
    );

    if (submitted && deps.waitAfterSubmit) await deps.waitAfterSubmit();
    const postState = await probeFrameState(targetFrame, portal);
    const hasNewCredentialRejection =
      !isPublic &&
      submitted &&
      Boolean(postState.errorText) &&
      postState.errorText !== preTargetState.errorText;
    if (hasNewCredentialRejection && postState.errorText) {
      await deps.onHealthUpdate?.('RECHAZADA', postState.errorText);
      return {
        status: 'CREDENTIALS_REJECTED',
        viewId: deps.viewId,
        clientId: deps.payload.clientId,
        portalCode: deps.payload.portalCode,
        frameUrl: targetFrame.url,
        errorText: postState.errorText,
        message: 'Credencial rechazada por portal; reintento automatico bloqueado.',
      };
    }

    if (portal.postLoginNavigation.menuClickSequence.length > 0) {
      await targetFrame.executeJavaScript(
        buildClickActionScript(portal.postLoginNavigation.menuClickSequence, false),
        true,
      );
    }
    if (!isPublic) {
      await deps.onHealthUpdate?.('OK', null);
    }
    return {
      status: 'AUTHENTICATED',
      viewId: deps.viewId,
      clientId: deps.payload.clientId,
      portalCode: deps.payload.portalCode,
      frameUrl: targetFrame.url,
      message: isPublic
        ? 'RUC pre-rellenado de forma segura; complete la verificacion en el portal.'
        : 'Acceso ciego completado y sesion protegida.',
    };
  } finally {
    wipeBuffer(secretBuf);
  }
}
