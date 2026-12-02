import { useEffect, useRef } from 'react';
import { Globe, Shield } from 'lucide-react';
import type { PortalSessionTab } from '../../hooks/useWorkspaceStore';
import type { DesktopBridge } from '../../services/desktop-bridge';
import { useOptionalOverlayOcclusion } from '../shell/OverlayOcclusionProvider';

export interface PortalViewportAnchorProps {
  bridge: DesktopBridge;
  activeTab: PortalSessionTab | null;
  forceOccluded?: boolean;
}

/**
 * Contenedor geometrico exclusivo para WebContentsView nativo (DOC-05 §2.4).
 * Reporta rectangulo entero via ResizeObserver y muestra lienzo neutro seguro ante overlays.
 */
export function PortalViewportAnchor({
  bridge,
  activeTab,
  forceOccluded,
}: PortalViewportAnchorProps) {
  const anchorRef = useRef<HTMLElement | null>(null);
  const occlusion = useOptionalOverlayOcclusion();
  const isOccluded = forceOccluded ?? occlusion?.hasActiveOverlay ?? false;
  const activeViewId = activeTab?.id ?? null;

  useEffect(() => {
    const el = anchorRef.current;
    if (!el || !activeViewId || typeof ResizeObserver === 'undefined') {
      return;
    }

    const reportBounds = (entry?: ResizeObserverEntry) => {
      const rect = el.getBoundingClientRect();
      const content = entry?.contentRect;
      const x = Math.max(0, Math.round(rect.left !== 0 ? rect.left : (content?.left ?? 0)));
      const y = Math.max(0, Math.round(rect.top !== 0 ? rect.top : (content?.top ?? 0)));
      const width = Math.max(0, Math.round(rect.width > 0 ? rect.width : (content?.width ?? 0)));
      const height = Math.max(
        0,
        Math.round(rect.height > 0 ? rect.height : (content?.height ?? 0)),
      );
      void bridge.resizePortalBounds({ viewId: activeViewId, x, y, width, height });
    };

    const observer = new ResizeObserver((entries) => {
      reportBounds(entries[0]);
    });
    observer.observe(el);
    const initRect = el.getBoundingClientRect();
    if (initRect.width > 0 && initRect.height > 0) {
      reportBounds();
    }

    return () => {
      observer.disconnect();
    };
  }, [activeViewId, bridge]);

  useEffect(() => {
    return () => {
      void bridge.setPortalWorkspaceVisible?.({ visible: false });
    };
  }, [bridge]);

  return (
    <section
      ref={anchorRef}
      data-testid="portal-viewport-anchor"
      className="relative flex min-h-[360px] flex-1 flex-col items-center justify-center overflow-hidden rounded-xl border border-slate-300 bg-slate-100 p-6 text-center"
    >
      {activeTab?.isLoading && !isOccluded && (
        <div
          data-testid="portal-loading-bar"
          className="absolute left-0 right-0 top-0 h-[2px] animate-pulse bg-brand"
        />
      )}

      {isOccluded ? (
        <div data-testid="portal-occluded-shield" className="max-w-md space-y-2">
          <Shield className="mx-auto h-9 w-9 text-slate-600" strokeWidth={1.75} />
          <p className="text-sm font-semibold text-slate-800">
            Vista de portal pausada temporalmente mientras completa la acción
          </p>
          <p className="text-xs text-slate-600">
            Espacio de portal oculto temporalmente por seguridad sin capturas de pantalla.
          </p>
        </div>
      ) : activeTab ? (
        <div className="space-y-1.5">
          <Globe className="mx-auto h-8 w-8 text-brand" strokeWidth={1.75} />
          <p className="text-sm font-semibold text-slate-900">{activeTab.razonSocial}</p>
          <p className="tabular-fiscal text-xs text-slate-600">
            Sesión aislada segura · {activeTab.ruc ? `RUC ${activeTab.ruc}` : 'Cliente sin RUC'}
          </p>
        </div>
      ) : (
        <div className="space-y-1">
          <Shield className="mx-auto h-8 w-8 text-slate-500" strokeWidth={1.75} />
          <p className="text-xs font-medium text-slate-600">
            Área de portales en espera de sesión.
          </p>
        </div>
      )}
    </section>
  );
}
