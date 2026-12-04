import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bell, DownloadCloud, RefreshCw, Settings, X } from 'lucide-react';
import { useActivePopoverStore } from '../../hooks/useActivePopoverStore';
import type { AvailableUpdateInfo, UiNotificationItem } from '../../hooks/useAuthSessionStore';
import { getMutationGuardProps, type UiTransportMode } from '../../services/contingency-guard';
import { useOptionalOverlayOcclusion } from './OverlayOcclusionProvider';

export const NOTIFICATION_POPOVER_ID = 'notification-popover';

export type NotificationTabId = 'urgent' | 'operational' | 'system';

export interface NotificationPopoverProps {
  open: boolean;
  notifications: UiNotificationItem[];
  availableUpdate: AvailableUpdateInfo | null;
  portalsConfigVersion: string | null;
  transportMode: UiTransportMode;
  onClose: () => void;
  onMarkNotificationRead: (id: string) => void;
  onInstallUpdateRestart: () => Promise<void> | void;
}

const TAB_CONFIG: Array<{
  id: NotificationTabId;
  label: string;
  testId: string;
  Icon: typeof Bell;
}> = [
  { id: 'urgent', label: 'Urgentes', testId: 'notif-tab-urgentes', Icon: AlertTriangle },
  { id: 'operational', label: 'Operativas', testId: 'notif-tab-operativas', Icon: Bell },
  { id: 'system', label: 'Sistema', testId: 'notif-tab-sistema', Icon: Settings },
];

/** Centro de Notificaciones en 3 pestanas bajo Z-Order Guard con accion LAN Actualizar y Reiniciar. */
export function NotificationPopover({
  open,
  notifications,
  availableUpdate,
  portalsConfigVersion,
  transportMode,
  onClose,
  onMarkNotificationRead,
  onInstallUpdateRestart,
}: NotificationPopoverProps) {
  const [activeTab, setActiveTab] = useState<NotificationTabId>('urgent');
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const occlusion = useOptionalOverlayOcclusion();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const store = useActivePopoverStore.getState();
    if (store.activePopoverId !== NOTIFICATION_POPOVER_ID) {
      store.openPopover(NOTIFICATION_POPOVER_ID);
    }
    const unsub = useActivePopoverStore.subscribe((state, prev) => {
      if (
        prev.activePopoverId === NOTIFICATION_POPOVER_ID &&
        state.activePopoverId !== NOTIFICATION_POPOVER_ID
      ) {
        onCloseRef.current();
      }
    });
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (target && popoverRef.current?.contains(target)) return;
      if (target?.closest?.('[data-testid="topbar-notifications-btn"]')) return;
      useActivePopoverStore.getState().closePopover(NOTIFICATION_POPOVER_ID);
      onCloseRef.current();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!occlusion && e.key === 'Escape') {
        useActivePopoverStore.getState().closePopover(NOTIFICATION_POPOVER_ID);
        onCloseRef.current();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      unsub();
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [occlusion, open]);

  if (!open) return null;

  const tabItems = notifications.filter((item) => item.tab === activeTab);
  const updateGuard = getMutationGuardProps(
    transportMode,
    'Descargar paquete verificado desde la PC Principal y reiniciar',
  );

  const handleTriggerRestart = async () => {
    if (updateGuard.disabled || installingUpdate) return;
    setInstallingUpdate(true);
    try {
      await onInstallUpdateRestart();
    } finally {
      setInstallingUpdate(false);
    }
  };

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Centro de Notificaciones"
      data-testid="notification-popover"
      className="animate-popover-enter absolute right-0 mt-2 w-96 rounded-xl border border-slate-300 bg-white p-3 shadow-lg"
    >
      <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-2">
        <span className="text-xs font-bold text-slate-900">Centro de Notificaciones</span>
        <button
          type="button"
          data-testid="notif-close-btn"
          onClick={onClose}
          aria-label="Cerrar notificaciones"
          className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mb-2.5 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
        {TAB_CONFIG.map(({ id, label, testId, Icon }) => {
          const count =
            notifications.filter((n) => n.tab === id && !n.read).length +
            (id === 'system' && availableUpdate ? 1 : 0);
          const isSelected = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              data-testid={testId}
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                isSelected
                  ? 'bg-white text-brand-text shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>{label}</span>
              {count > 0 && (
                <span className="tabular-fiscal rounded-full bg-slate-200 px-1 text-[10px] text-slate-800">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === 'system' && (
        <div className="mb-2 space-y-2">
          {availableUpdate && (
            <div className="rounded-lg border border-brand-border bg-brand-soft p-2.5 text-xs">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-brand-text">
                  <DownloadCloud className="h-4 w-4 text-brand" />
                  <span>Actualización LAN v{availableUpdate.version}</span>
                </span>
              </div>
              {availableUpdate.releaseNotes && (
                <p className="mb-2 text-[11px] text-brand-text">{availableUpdate.releaseNotes}</p>
              )}
              <button
                type="button"
                data-testid="notif-btn-update-restart"
                disabled={updateGuard.disabled || installingUpdate}
                title={updateGuard.title}
                onClick={() => void handleTriggerRestart()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>
                  {installingUpdate ? 'Preparando reinicio...' : 'Actualizar y Reiniciar'}
                </span>
              </button>
            </div>
          )}

          {portalsConfigVersion && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-900">
              Adaptadores de portales activos en caliente: v{portalsConfigVersion}
            </div>
          )}
        </div>
      )}

      {tabItems.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-500">
          Sin avisos recientes en esta categoría.
        </p>
      ) : (
        <ul className="max-h-56 space-y-2 overflow-y-auto">
          {tabItems.map((n) => (
            <li
              key={n.id}
              onClick={() => onMarkNotificationRead(n.id)}
              className={`cursor-pointer rounded border p-2 text-xs ${
                n.read ? 'border-slate-200 bg-slate-50' : 'border-brand-border bg-brand-soft'
              }`}
            >
              <p className="font-semibold text-slate-900">{n.title}</p>
              <p className="text-slate-600">{n.detail}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
