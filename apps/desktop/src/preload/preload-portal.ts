export interface PortalHardeningOptions {
  blindMode: boolean;
}
export interface PortalEventLike {
  key?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  target?: unknown;
  preventDefault: () => void;
  stopPropagation?: () => void;
}
export interface PortalInputElementLike {
  tagName?: string;
  type?: string;
  getAttribute?: (name: string) => string | null;
  setAttribute?: (name: string, value: string) => void;
}
export interface PortalDocumentLike {
  activeElement?: unknown;
  documentElement?: unknown;
  querySelectorAll?: (selector: string) => Iterable<unknown>;
  addEventListener: (t: string, fn: (e: PortalEventLike) => void, capture?: boolean) => void;
  removeEventListener?: (t: string, fn: (e: PortalEventLike) => void, capture?: boolean) => void;
}
export interface MutationRecordLike {
  type: string;
  attributeName?: string | null;
  target: unknown;
  addedNodes?: Iterable<unknown>;
}
export interface MutationObserverLike {
  observe: (target: unknown, options: Record<string, unknown>) => void;
  disconnect: () => void;
}
export interface PortalWindowLike {
  addEventListener?: (t: string, fn: (e: PortalEventLike) => void, capture?: boolean) => void;
  removeEventListener?: (t: string, fn: (e: PortalEventLike) => void, capture?: boolean) => void;
  MutationObserver?: new (cb: (mutations: MutationRecordLike[]) => void) => MutationObserverLike;
}

function isProtectedPassword(el: unknown, tracked: WeakSet<object>): el is PortalInputElementLike {
  if (!el || typeof el !== 'object') return false;
  const c = el as PortalInputElementLike;
  if (tracked.has(c) || c.getAttribute?.('data-cc-blind-pw') === '1') return true;
  if (c.tagName?.toUpperCase() === 'INPUT') {
    return (c.getAttribute?.('type') ?? c.type ?? '').toLowerCase() === 'password';
  }
  return false;
}

function enforcePasswordMask(el: unknown, tracked: WeakSet<object>): void {
  if (!isProtectedPassword(el, tracked)) return;
  tracked.add(el);
  const inp = el as PortalInputElementLike;
  const attrType = inp.getAttribute?.('type')?.toLowerCase();
  if (
    (inp.type && inp.type.toLowerCase() !== 'password') ||
    (attrType && attrType !== 'password')
  ) {
    inp.type = 'password';
    inp.setAttribute?.('type', 'password');
  }
  if (inp.getAttribute?.('data-cc-blind-pw') !== '1') inp.setAttribute?.('data-cc-blind-pw', '1');
}

export function isBlockedInspectionShortcut(evt: PortalEventLike): boolean {
  const key = (evt.key ?? '').toUpperCase();
  if (key === 'F12') return true;
  if (!evt.ctrlKey && !evt.metaKey) return false;
  if (evt.shiftKey && (key === 'I' || key === 'J' || key === 'C')) return true;
  return key === 'U';
}

/** Instala guardas anti-inspeccion y reversion MutationObserver de input[type=password]. */
export function installPortalHardeningGuards(
  doc: PortalDocumentLike,
  win: PortalWindowLike,
  options: PortalHardeningOptions,
): () => void {
  const tracked = new WeakSet<object>();
  for (const n of doc.querySelectorAll?.("input[type='password'], input[data-cc-blind-pw='1']") ??
    []) {
    if (n && typeof n === 'object') {
      tracked.add(n);
      enforcePasswordMask(n, tracked);
    }
  }
  const block = (e: PortalEventLike) => {
    e.preventDefault();
    e.stopPropagation?.();
  };
  const onKeyDown = (e: PortalEventLike) => {
    if (isBlockedInspectionShortcut(e)) block(e);
  };
  const onClip = (e: PortalEventLike) => {
    if (
      options.blindMode &&
      (isProtectedPassword(e.target, tracked) || isProtectedPassword(doc.activeElement, tracked))
    ) {
      block(e);
    }
  };
  doc.addEventListener('contextmenu', block, true);
  doc.addEventListener('keydown', onKeyDown, true);
  win.addEventListener?.('keydown', onKeyDown, true);
  doc.addEventListener('copy', onClip, true);
  doc.addEventListener('cut', onClip, true);

  let observer: MutationObserverLike | null = null;
  if (options.blindMode && win.MutationObserver) {
    observer = new win.MutationObserver((muts) => {
      for (const m of muts) {
        if (
          m.type === 'attributes' &&
          (!m.attributeName || m.attributeName.toLowerCase() === 'type')
        ) {
          enforcePasswordMask(m.target, tracked);
        } else if (m.type === 'childList' && m.addedNodes) {
          for (const node of m.addedNodes) enforcePasswordMask(node, tracked);
        }
      }
    });
    observer.observe(doc.documentElement ?? doc, {
      attributes: true,
      attributeFilter: ['type'],
      childList: true,
      subtree: true,
    });
  }
  return () => {
    doc.removeEventListener?.('contextmenu', block, true);
    doc.removeEventListener?.('keydown', onKeyDown, true);
    win.removeEventListener?.('keydown', onKeyDown, true);
    doc.removeEventListener?.('copy', onClip, true);
    doc.removeEventListener?.('cut', onClip, true);
    observer?.disconnect();
  };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && !process.env.VITEST) {
  const docLike = document as unknown as PortalDocumentLike;
  const winLike = window as unknown as PortalWindowLike;
  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      () => installPortalHardeningGuards(docLike, winLike, { blindMode: true }),
      { once: true },
    );
  } else {
    installPortalHardeningGuards(docLike, winLike, { blindMode: true });
  }
}
