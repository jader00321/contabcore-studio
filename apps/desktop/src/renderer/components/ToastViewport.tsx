import { AlertTriangle, CheckCircle2, Info, X, XCircle, type LucideIcon } from 'lucide-react';
import { useToastStore, type ToastTone } from '../hooks/useToastStore';

export interface ToastViewportProps {
  portalWorkspaceVisible?: boolean;
}

const TONE_STYLES: Record<ToastTone, { border: string; iconCls: string; Icon: LucideIcon }> = {
  success: {
    border: 'border-l-4 border-l-emerald-600',
    iconCls: 'text-emerald-700',
    Icon: CheckCircle2,
  },
  info: {
    border: 'border-l-4 border-l-brand',
    iconCls: 'text-brand',
    Icon: Info,
  },
  warning: {
    border: 'border-l-4 border-l-amber-600',
    iconCls: 'text-amber-700',
    Icon: AlertTriangle,
  },
  error: {
    border: 'border-l-4 border-l-red-600',
    iconCls: 'text-red-700',
    Icon: XCircle,
  },
};

/** Viewport global de notificaciones Toast, seguro frente al área nativa de WebContentsView. */
export function ToastViewport({ portalWorkspaceVisible = false }: ToastViewportProps) {
  const toasts = useToastStore((s) => s.toasts);
  const dismissToast = useToastStore((s) => s.dismissToast);
  const posCls = portalWorkspaceVisible ? 'top-2 right-4' : 'bottom-4 right-4';

  return (
    <div
      data-testid="toast-viewport"
      data-position={portalWorkspaceVisible ? 'top-bar' : 'bottom-right'}
      aria-live="polite"
      aria-atomic="false"
      className={`pointer-events-none fixed z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 ${posCls}`}
    >
      {toasts.map((item) => {
        const meta = TONE_STYLES[item.tone];
        const Icon = meta.Icon;
        return (
          <div
            key={item.id}
            role="status"
            data-testid={`toast-item-${item.tone}`}
            className={`animate-toast-enter pointer-events-auto flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-slate-900 shadow-lg ${meta.border}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.iconCls}`} strokeWidth={1.75} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900">{item.title}</p>
              {item.description && (
                <p className="mt-0.5 text-[11px] leading-snug text-slate-600">{item.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(item.id)}
              aria-label="Cerrar notificación"
              data-testid={`toast-dismiss-${item.id}`}
              className="rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
