import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { IpcEventPushPayload } from '@contabcore/shared/contracts/ipc';
import type { DesktopBridge } from '../../services/desktop-bridge';

export interface OverlayRegistration {
  id: string;
  reason: string;
  closeOnEsc?: boolean;
  onEscClose?: () => void;
}

export type GlobalShortcutType = 'OMNI_SEARCH' | 'PIN_LOCK' | 'TOGGLE_SIDEBAR';
export type ShortcutListener = (shortcut: GlobalShortcutType) => void;

export interface OverlayOcclusionContextValue {
  hasActiveOverlay: boolean;
  isOverlayReady: (id: string) => boolean;
  acquireOcclusion: (reg: OverlayRegistration) => Promise<void>;
  releaseOcclusion: (id: string) => Promise<void>;
  subscribeShortcuts: (listener: ShortcutListener) => () => void;
}

const OverlayOcclusionContext = createContext<OverlayOcclusionContextValue | null>(null);

export interface OverlayOcclusionProviderProps {
  bridge: DesktopBridge;
  onBridgeEvent?: (event: IpcEventPushPayload) => void;
  children: ReactNode;
}

/**
 * Guardia Z-Order con conteo de referencias para Electron WebContentsView (DOC-05 §2.4).
 * Garantiza setPortalOverlayState({ occluded: true }) antes de montar cualquier dialogo DOM.
 */
export function OverlayOcclusionProvider({
  bridge,
  onBridgeEvent,
  children,
}: OverlayOcclusionProviderProps) {
  const pendingRef = useRef<Map<string, OverlayRegistration>>(new Map());
  const stackOrderRef = useRef<string[]>([]);
  const listenersRef = useRef<Set<ShortcutListener>>(new Set());
  const [confirmedIds, setConfirmedIds] = useState<ReadonlySet<string>>(() => new Set());

  const emitShortcut = useCallback((shortcut: GlobalShortcutType) => {
    for (const listener of listenersRef.current) {
      listener(shortcut);
    }
  }, []);

  const subscribeShortcuts = useCallback((listener: ShortcutListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const acquireOcclusion = useCallback(
    async (reg: OverlayRegistration) => {
      const wasEmpty = pendingRef.current.size === 0;
      pendingRef.current.set(reg.id, reg);
      if (!stackOrderRef.current.includes(reg.id)) {
        stackOrderRef.current.push(reg.id);
      }

      if (wasEmpty) {
        await bridge.setPortalOverlayState({ occluded: true, reason: reg.reason });
      }

      if (pendingRef.current.has(reg.id)) {
        setConfirmedIds((prev) => {
          if (prev.has(reg.id)) return prev;
          const next = new Set(prev);
          next.add(reg.id);
          return next;
        });
      }
    },
    [bridge],
  );

  const releaseOcclusion = useCallback(
    async (id: string) => {
      if (!pendingRef.current.has(id)) return;
      pendingRef.current.delete(id);
      stackOrderRef.current = stackOrderRef.current.filter((item) => item !== id);

      setConfirmedIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });

      if (pendingRef.current.size === 0) {
        await bridge.setPortalOverlayState({ occluded: false });
      }
    },
    [bridge],
  );

  const closeTopEscapableOverlay = useCallback(() => {
    const topId = stackOrderRef.current[stackOrderRef.current.length - 1];
    if (!topId) return;
    const topReg = pendingRef.current.get(topId);
    if (!topReg || topReg.closeOnEsc === false) {
      return;
    }
    topReg.onEscClose?.();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === 'k') {
        event.preventDefault();
        emitShortcut('OMNI_SEARCH');
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'l') {
        event.preventDefault();
        emitShortcut('PIN_LOCK');
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === 'b') {
        event.preventDefault();
        emitShortcut('TOGGLE_SIDEBAR');
        return;
      }
      if (event.key === 'Escape') {
        closeTopEscapableOverlay();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeTopEscapableOverlay, emitShortcut]);

  useEffect(() => {
    return bridge.onEventPush((payload) => {
      if (payload.type === 'shortcut:triggered') {
        if (
          payload.shortcut === 'OMNI_SEARCH' ||
          payload.shortcut === 'PIN_LOCK' ||
          payload.shortcut === 'TOGGLE_SIDEBAR'
        ) {
          emitShortcut(payload.shortcut);
          return;
        }
        if (payload.shortcut === 'CLOSE_OVERLAY') {
          closeTopEscapableOverlay();
          return;
        }
      }
      onBridgeEvent?.(payload);
    });
  }, [bridge, closeTopEscapableOverlay, emitShortcut, onBridgeEvent]);

  const isOverlayReady = useCallback((id: string) => confirmedIds.has(id), [confirmedIds]);

  const contextValue = useMemo<OverlayOcclusionContextValue>(
    () => ({
      hasActiveOverlay: confirmedIds.size > 0,
      isOverlayReady,
      acquireOcclusion,
      releaseOcclusion,
      subscribeShortcuts,
    }),
    [acquireOcclusion, confirmedIds.size, isOverlayReady, releaseOcclusion, subscribeShortcuts],
  );

  return (
    <OverlayOcclusionContext.Provider value={contextValue}>
      {children}
    </OverlayOcclusionContext.Provider>
  );
}

/** Hook de acceso al contexto Z-Order Guard dentro del Shell. */
export function useOverlayOcclusion(): OverlayOcclusionContextValue {
  const ctx = useContext(OverlayOcclusionContext);
  if (!ctx) {
    throw new Error('useOverlayOcclusion debe ejecutarse dentro de OverlayOcclusionProvider.');
  }
  return ctx;
}

/** Hook seguro que retorna null si el componente se monta aislado fuera de OverlayOcclusionProvider. */
export function useOptionalOverlayOcclusion(): OverlayOcclusionContextValue | null {
  return useContext(OverlayOcclusionContext);
}
