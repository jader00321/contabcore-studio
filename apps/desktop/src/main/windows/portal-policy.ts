import type { IpcEventPushPayload } from '@contabcore/shared';

export interface TabMemoryState {
  viewId: string;
  lastActiveAtMs: number;
  isActive: boolean;
  isHibernated: boolean;
}

export interface TabMemoryPolicyDecision {
  tabsToHibernate: string[];
  softLimitWarning: boolean;
}

export interface BeforeInputKeySpec {
  type?: string;
  key: string;
  control?: boolean;
  meta?: boolean;
  shift?: boolean;
  alt?: boolean;
}

export type PushShortcutName = Extract<
  IpcEventPushPayload,
  { type: 'shortcut:triggered' }
>['shortcut'];

const DEFAULT_IDLE_HIBERNATE_MS = 10 * 60 * 1000;

/** Resuelve la particion Electron aislada por contribuyente segun RN-11. */
export function resolvePartitionId(clientId: string, ruc: string | null): string {
  if (typeof ruc === 'string' && /^\d{11}$/.test(ruc.trim())) {
    return `persist:ruc_${ruc.trim()}`;
  }
  return `persist:client_${clientId}`;
}

function hostMatchesPattern(hostname: string, pattern: string): boolean {
  const cleanHost = hostname.toLowerCase();
  const cleanPat = pattern.replace(/^\*\./, '').trim().toLowerCase();
  if (!cleanPat) return false;
  return cleanHost === cleanPat || cleanHost.endsWith(`.${cleanPat}`);
}

/** Valida estrictamente URLs de navegacion o popup contra la lista blanca de dominios del portal. */
export function isAllowedPortalUrl(rawUrl: string, allowedDomains: readonly string[]): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed === 'about:blank') return true;
  if (trimmed.startsWith('blob:')) {
    const inner = trimmed.slice(5);
    if (inner.startsWith('null/')) return false;
    return isAllowedPortalUrl(inner, allowedDomains);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  const protoOk =
    parsed.protocol === 'https:' ||
    (parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'));
  if (!protoOk) return false;
  return allowedDomains.some((pattern) => hostMatchesPattern(parsed.hostname, pattern));
}

/** Evalua la politica de memoria 1-6 activas, hibernacion >10m en 7-8 y aviso suave >8 pestanas. */
export function evaluateTabMemoryPolicy(
  tabs: readonly TabMemoryState[],
  nowMs: number,
  maxLiveWithoutHibernation = 6,
  maxSoftTabs = 8,
  idleMs = DEFAULT_IDLE_HIBERNATE_MS,
): TabMemoryPolicyDecision {
  const liveTabs = tabs.filter((t) => !t.isHibernated);
  const tabsToHibernate: string[] = [];
  if (liveTabs.length > maxLiveWithoutHibernation) {
    const candidates = liveTabs
      .filter((t) => !t.isActive && nowMs - t.lastActiveAtMs > idleMs)
      .sort((a, b) => a.lastActiveAtMs - b.lastActiveAtMs);
    const excess = liveTabs.length - maxLiveWithoutHibernation;
    for (let i = 0; i < Math.min(excess, candidates.length); i++) {
      tabsToHibernate.push(candidates[i]!.viewId);
    }
  }
  return { tabsToHibernate, softLimitWarning: tabs.length > maxSoftTabs };
}

/** Mapea pulsaciones before-input-event dentro de WebContentsView hacia comandos del Shell UI. */
export function mapBeforeInputShortcut(input: BeforeInputKeySpec): PushShortcutName | null {
  if (input.type && input.type !== 'keyDown') return null;
  const key = input.key.toUpperCase();
  if (key === 'ESCAPE' && !input.control && !input.meta && !input.shift) return 'CLOSE_OVERLAY';
  const mod = Boolean(input.control || input.meta);
  if (!mod || input.alt) return null;
  if (input.shift && key === 'R') return 'REINJECT_CREDENTIALS';
  if (input.shift) return null;
  if (key === 'K') return 'OMNI_SEARCH';
  if (key === 'L') return 'PIN_LOCK';
  if (key === 'B') return 'TOGGLE_SIDEBAR';
  if (key >= '1' && key <= '8') return `SWITCH_TAB_${key}` as PushShortcutName;
  if (key === '9') return 'SWITCH_TAB_LAST';
  return null;
}
