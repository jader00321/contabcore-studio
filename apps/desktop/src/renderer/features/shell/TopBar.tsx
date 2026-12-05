import { useEffect, useRef } from 'react';
import {
  Bell,
  BriefcaseBusiness,
  Building2,
  Calculator,
  Crown,
  Lock,
  Power,
  Search,
  Server,
  ShieldCheck,
  UserCheck,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { UserRole } from '@contabcore/shared';
import { useActivePopoverStore } from '../../hooks/useActivePopoverStore';
import type {
  AuthSessionState,
  AvailableUpdateInfo,
  UiNotificationItem,
} from '../../hooks/useAuthSessionStore';
import { isOfflineReadOnly } from '../../services/contingency-guard';
import { formatUserRoleLabel } from '../../services/ui-labels';
import { NotificationPopover } from './NotificationPopover';
import { useOptionalOverlayOcclusion } from './OverlayOcclusionProvider';

export const SERVER_POPOVER_ID = 'server-popover';

const ROLE_META: Record<UserRole, { cls: string; Icon: typeof Crown }> = {
  SUPERADMIN: { cls: 'bg-brand-soft text-brand-text border-brand-border', Icon: Crown },
  OPERATIONAL_ADMIN: { cls: 'bg-teal-50 text-teal-900 border-teal-200', Icon: BriefcaseBusiness },
  TRUSTED_REMOTE_ADMIN: { cls: 'bg-indigo-50 text-indigo-900 border-indigo-200', Icon: UserCheck },
  ACCOUNTANT_WORKER: { cls: 'bg-slate-100 text-slate-800 border-slate-300', Icon: Calculator },
  TECH_SUPPORT: { cls: 'bg-violet-50 text-violet-900 border-violet-200', Icon: Wrench },
};

export interface TopBarProps {
  bootstrap: BootstrapResponse;
  currentUser: AuthUserProfile;
  transportMode: AuthSessionState['transportMode'];
  latencyMs: number | null;
  serverState: AuthSessionState['serverState'];
  serverPort: number;
  connectedClientsCount: number;
  notifications: UiNotificationItem[];
  availableUpdate: AvailableUpdateInfo | null;
  portalsConfigVersion: string | null;
  serverPopoverOpen: boolean;
  notificationsPopoverOpen: boolean;
  onOpenOmniSearch: () => void;
  onLockPin: () => void;
  onToggleServerPopover: () => void;
  onCloseServerPopover: () => void;
  onToggleServerRunning: () => void;
  onToggleNotificationsPopover: () => void;
  onCloseNotificationsPopover: () => void;
  onMarkNotificationRead: (id: string) => void;
  onInstallUpdateRestart: () => Promise<void> | void;
}

/** Barra superior persistente con Marca Blanca, buscador Ctrl+K, transporte vivo y boton servidor 1-clic. */
export function TopBar(p: TopBarProps) {
  const serverWrapRef = useRef<HTMLDivElement | null>(null);
  const occlusion = useOptionalOverlayOcclusion();
  const onCloseServerRef = useRef(p.onCloseServerPopover);
  onCloseServerRef.current = p.onCloseServerPopover;

  useEffect(() => {
    if (!p.serverPopoverOpen) return;
    const store = useActivePopoverStore.getState();
    if (store.activePopoverId !== SERVER_POPOVER_ID) {
      store.openPopover(SERVER_POPOVER_ID);
    }
    const unsub = useActivePopoverStore.subscribe((state, prev) => {
      if (
        prev.activePopoverId === SERVER_POPOVER_ID &&
        state.activePopoverId !== SERVER_POPOVER_ID
      ) {
        onCloseServerRef.current();
      }
    });
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && serverWrapRef.current?.contains(target)) return;
      useActivePopoverStore.getState().closePopover(SERVER_POPOVER_ID);
      onCloseServerRef.current();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!occlusion && e.key === 'Escape') {
        useActivePopoverStore.getState().closePopover(SERVER_POPOVER_ID);
        onCloseServerRef.current();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      unsub();
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [occlusion, p.serverPopoverOpen]);

  const brand =
    p.bootstrap.studioSettingsPublic?.commercialBrand ||
    p.bootstrap.studioSettingsPublic?.studioName ||
    'ContabCore Studio';
  const unread = p.notifications.filter((n) => !n.read).length;
  const { cls: roleCls, Icon: RoleIcon } = ROLE_META[p.currentUser.role];
  const offline = isOfflineReadOnly(p.transportMode);
  const isMainServerTransport =
    !offline &&
    p.transportMode !== 'TAILSCALE' &&
    (p.transportMode === 'LOCAL_SERVER' || p.bootstrap.nodeRole === 'SERVER_MAIN');
  const badgeClass = offline
    ? 'border-amber-300 bg-amber-50 text-amber-800'
    : p.transportMode === 'TAILSCALE'
      ? 'border-sky-300 bg-sky-50 text-sky-800'
      : 'border-emerald-300 bg-emerald-50 text-emerald-800';
  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-300 bg-white px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <div
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-white"
          style={{ backgroundColor: 'var(--cc-brand-primary, #1e40af)' }}
        >
          <Building2 className="h-4 w-4" strokeWidth={1.75} />
        </div>
        <span className="max-w-[200px] truncate text-sm font-bold text-slate-900">{brand}</span>
      </div>
      <button
        type="button"
        data-testid="topbar-omnisearch-trigger"
        onClick={p.onOpenOmniSearch}
        className="flex h-9 min-w-0 flex-1 max-w-md items-center justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-600 hover:bg-white"
      >
        <span className="inline-flex min-w-0 items-center gap-2 truncate">
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span className="truncate">Buscar RUC, Empresa, DNI o Comando...</span>
        </span>
        <kbd className="shrink-0 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px]">
          Ctrl+K
        </kbd>
      </button>
      <div className="flex shrink-0 items-center gap-1.5 xl:gap-2">
        <div
          data-testid="topbar-transport-badge"
          className={`tabular-fiscal inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-semibold ${badgeClass}`}
        >
          {offline && (
            <>
              <WifiOff className="h-3.5 w-3.5" />
              <span>Offline - Solo Lectura</span>
            </>
          )}
          {p.transportMode === 'TAILSCALE' && (
            <>
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Remoto Tailscale ({p.latencyMs ?? 34} ms)</span>
            </>
          )}
          {isMainServerTransport && (
            <>
              <Server className="h-3.5 w-3.5" />
              <span>Servidor Local Activo</span>
            </>
          )}
          {!offline && p.transportMode === 'LAN' && !isMainServerTransport && (
            <>
              <Wifi className="h-3.5 w-3.5" />
              <span>LAN {p.latencyMs ?? 2} ms</span>
            </>
          )}
        </div>
        {p.bootstrap.nodeRole === 'SERVER_MAIN' && (
          <div ref={serverWrapRef} className="relative">
            <button
              type="button"
              data-testid="topbar-server-1click-btn"
              onClick={p.onToggleServerPopover}
              className="tabular-fiscal inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <Server className="h-3.5 w-3.5 text-emerald-700" />
              <span>
                {p.serverState === 'RUNNING' ? 'Activo' : 'Detenido'} :{p.serverPort} ·{' '}
                {p.connectedClientsCount} PCs
              </span>
            </button>
            {p.serverPopoverOpen && (
              <div
                role="dialog"
                aria-label="Control Rápido del Servidor"
                data-testid="topbar-server-popover"
                className="animate-popover-enter absolute right-0 mt-2 w-72 rounded-xl border border-slate-300 bg-white p-4 shadow-lg"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">
                    Control Rápido del Servidor
                  </span>
                  <button
                    type="button"
                    onClick={p.onCloseServerPopover}
                    aria-label="Cerrar control servidor"
                  >
                    <X className="h-4 w-4 text-slate-500" />
                  </button>
                </div>
                <p className="tabular-fiscal mb-3 text-xs text-slate-600">
                  Puerto :{p.serverPort} · Estado:{' '}
                  {p.serverState === 'RUNNING'
                    ? 'Activo'
                    : p.serverState === 'ERROR'
                      ? 'Con alerta'
                      : 'Detenido'}
                </p>
                <button
                  type="button"
                  onClick={p.onToggleServerRunning}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
                >
                  <Power className="h-3.5 w-3.5" />
                  {p.serverState === 'RUNNING' ? 'Detener Servidor' : 'Iniciar Servidor'}
                </button>
              </div>
            )}
          </div>
        )}
        <div className="relative">
          <button
            type="button"
            data-testid="topbar-notifications-btn"
            onClick={p.onToggleNotificationsPopover}
            aria-label="Notificaciones"
            className="relative inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <Bell className="h-4 w-4" strokeWidth={1.75} />
            {unread > 0 && (
              <span className="tabular-fiscal absolute -right-1 -top-1 rounded-full bg-red-700 px-1 text-[10px] font-bold text-white">
                {unread}
              </span>
            )}
          </button>
          <NotificationPopover
            open={p.notificationsPopoverOpen}
            notifications={p.notifications}
            availableUpdate={p.availableUpdate}
            portalsConfigVersion={p.portalsConfigVersion}
            transportMode={p.transportMode}
            onClose={p.onCloseNotificationsPopover}
            onMarkNotificationRead={p.onMarkNotificationRead}
            onInstallUpdateRestart={p.onInstallUpdateRestart}
          />
        </div>
        <button
          type="button"
          data-testid="topbar-pin-lock-btn"
          onClick={p.onLockPin}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <Lock className="h-3.5 w-3.5" />
          <span>PIN</span>
        </button>
        <div
          data-testid="topbar-user-role-pill"
          title={`${p.currentUser.fullName} · ${formatUserRoleLabel(p.currentUser.role)}`}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-semibold ${roleCls}`}
        >
          <RoleIcon className="h-3.5 w-3.5 shrink-0" />
          <span
            data-testid="topbar-user-fullname"
            className="max-w-[200px] truncate whitespace-nowrap"
          >
            {p.currentUser.fullName}
          </span>
        </div>
      </div>
    </header>
  );
}
