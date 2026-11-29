import { useCallback, useEffect, useState } from 'react';
import { Shield, WifiOff } from 'lucide-react';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse, IpcEventPushPayload } from '@contabcore/shared/contracts/ipc';
import type { DesktopBridge } from '../../services/desktop-bridge';
import { useAuthSessionStore } from '../../hooks/useAuthSessionStore';
import { OmniSearchModal } from './OmniSearchModal';
import { OverlayOcclusionProvider, useOverlayOcclusion } from './OverlayOcclusionProvider';
import { PinLockScreen } from './PinLockScreen';
import { SHELL_NAV_CATALOG } from './role-navigation';
import { SidebarNav } from './SidebarNav';
import { TopBar } from './TopBar';

const DEFAULT_FALLBACK_USER: AuthUserProfile = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'admin',
  fullName: 'Administrador',
  role: 'SUPERADMIN',
  canViewSecretsDirect: true,
  secretScope: 'GLOBAL',
  offlineCachePolicy: 'FULL_READONLY',
};

export interface AppShellCoordinatorProps {
  bridge: DesktopBridge;
  bootstrap: BootstrapResponse;
}

function AppShellInner({ bridge, bootstrap }: AppShellCoordinatorProps) {
  const {
    hasActiveOverlay,
    isOverlayReady,
    acquireOcclusion,
    releaseOcclusion,
    subscribeShortcuts,
  } = useOverlayOcclusion();
  const [omniOpen, setOmniOpen] = useState(false);
  const [serverPopoverOpen, setServerPopoverOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const currentUser = useAuthSessionStore((s) => s.currentUser) ?? DEFAULT_FALLBACK_USER;
  const transportMode = useAuthSessionStore((s) => s.transportMode);
  const latencyMs = useAuthSessionStore((s) => s.latencyMs);
  const serverState = useAuthSessionStore((s) => s.serverState);
  const serverPort = useAuthSessionStore((s) => s.serverPort);
  const connectedClientsCount = useAuthSessionStore((s) => s.connectedClientsCount);
  const activeRoute = useAuthSessionStore((s) => s.activeRoute);
  const sidebarCollapsed = useAuthSessionStore((s) => s.sidebarCollapsed);
  const isPinLocked = useAuthSessionStore((s) => s.isPinLocked);
  const failedPinAttempts = useAuthSessionStore((s) => s.failedPinAttempts);
  const pinLockRequiresPassword = useAuthSessionStore((s) => s.pinLockRequiresPassword);
  const notifications = useAuthSessionStore((s) => s.notifications);
  const quickSearchClients = useAuthSessionStore((s) => s.quickSearchClients);
  const setActiveRoute = useAuthSessionStore((s) => s.setActiveRoute);
  const toggleSidebar = useAuthSessionStore((s) => s.toggleSidebar);
  const lockWithPin = useAuthSessionStore((s) => s.lockWithPin);
  const recordPinFailure = useAuthSessionStore((s) => s.recordPinFailure);
  const unlockSession = useAuthSessionStore((s) => s.unlockSession);
  const setServerState = useAuthSessionStore((s) => s.setServerState);
  const markNotificationRead = useAuthSessionStore((s) => s.markNotificationRead);

  const activeNavMeta =
    SHELL_NAV_CATALOG.find((item) => item.id === activeRoute) ?? SHELL_NAV_CATALOG[0]!;

  const closeOmni = useCallback(() => {
    setOmniOpen(false);
    void releaseOcclusion('omni-search');
  }, [releaseOcclusion]);

  const openOmni = useCallback(() => {
    if (isPinLocked) return;
    setOmniOpen(true);
    void acquireOcclusion({
      id: 'omni-search',
      reason: 'omni-search',
      closeOnEsc: true,
      onEscClose: closeOmni,
    });
  }, [acquireOcclusion, closeOmni, isPinLocked]);

  const closeServerPopover = useCallback(() => {
    setServerPopoverOpen(false);
    void releaseOcclusion('server-popover');
  }, [releaseOcclusion]);

  const toggleServerPopover = useCallback(() => {
    if (serverPopoverOpen) {
      closeServerPopover();
    } else {
      setServerPopoverOpen(true);
      void acquireOcclusion({
        id: 'server-popover',
        reason: 'server-popover',
        closeOnEsc: true,
        onEscClose: closeServerPopover,
      });
    }
  }, [acquireOcclusion, closeServerPopover, serverPopoverOpen]);

  const closeNotificationsPopover = useCallback(() => {
    setNotificationsOpen(false);
    void releaseOcclusion('notifications-popover');
  }, [releaseOcclusion]);

  const toggleNotificationsPopover = useCallback(() => {
    if (notificationsOpen) {
      closeNotificationsPopover();
    } else {
      setNotificationsOpen(true);
      void acquireOcclusion({
        id: 'notifications-popover',
        reason: 'notifications-popover',
        closeOnEsc: true,
        onEscClose: closeNotificationsPopover,
      });
    }
  }, [acquireOcclusion, closeNotificationsPopover, notificationsOpen]);

  const handleLockPin = useCallback(() => {
    void navigator.clipboard?.writeText('').catch(() => undefined);
    lockWithPin();
    void acquireOcclusion({
      id: 'pin-lock',
      reason: 'pin-lock',
      closeOnEsc: false,
    });
  }, [acquireOcclusion, lockWithPin]);

  const handleUnlocked = useCallback(() => {
    unlockSession();
    void releaseOcclusion('pin-lock');
  }, [releaseOcclusion, unlockSession]);

  useEffect(() => {
    return subscribeShortcuts((shortcut) => {
      if (shortcut === 'TOGGLE_SIDEBAR') {
        toggleSidebar();
      } else if (shortcut === 'OMNI_SEARCH') {
        openOmni();
      } else if (shortcut === 'PIN_LOCK') {
        handleLockPin();
      }
    });
  }, [handleLockPin, openOmni, subscribeShortcuts, toggleSidebar]);

  const handleToggleServerRunning = async () => {
    const action = serverState === 'RUNNING' ? 'STOP' : 'START';
    const res = await bridge.toggleServerState(action);
    setServerState(res.serverState, res.port);
  };

  return (
    <div className="flex h-screen flex-col overflow-x-hidden bg-slate-50 text-slate-900">
      <TopBar
        bootstrap={bootstrap}
        currentUser={currentUser}
        transportMode={transportMode}
        latencyMs={latencyMs}
        serverState={serverState}
        serverPort={serverPort}
        connectedClientsCount={connectedClientsCount}
        notifications={notifications}
        serverPopoverOpen={serverPopoverOpen && isOverlayReady('server-popover')}
        notificationsPopoverOpen={notificationsOpen && isOverlayReady('notifications-popover')}
        onOpenOmniSearch={openOmni}
        onLockPin={handleLockPin}
        onToggleServerPopover={toggleServerPopover}
        onCloseServerPopover={closeServerPopover}
        onToggleServerRunning={() => void handleToggleServerRunning()}
        onToggleNotificationsPopover={toggleNotificationsPopover}
        onCloseNotificationsPopover={closeNotificationsPopover}
        onMarkNotificationRead={markNotificationRead}
      />

      {transportMode === 'OFFLINE_READONLY' && (
        <div
          data-testid="contingency-readonly-banner"
          className="flex items-center justify-between border-b border-amber-300 bg-amber-100 px-4 py-2 text-xs font-semibold text-amber-950"
        >
          <span className="inline-flex items-center gap-2">
            <WifiOff className="h-4 w-4 text-amber-800" strokeWidth={1.75} />
            MODO CONTINGENCIA - SOLO LECTURA: cache local cifrado activo sin conexion al servidor.
          </span>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <SidebarNav
          userRole={currentUser.role}
          activeRoute={activeRoute}
          collapsed={sidebarCollapsed}
          onSelectRoute={setActiveRoute}
          onToggleCollapse={toggleSidebar}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-y-auto p-6">
          <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h1 className="text-base font-bold text-slate-900">{activeNavMeta.label}</h1>
              <p className="text-xs text-slate-600">{activeNavMeta.description}</p>
            </div>
            <span className="tabular-fiscal rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700">
              Rol activo: {currentUser.role}
            </span>
          </div>

          <section
            data-testid="portal-viewport-anchor"
            className="flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-300 bg-slate-100 p-8 text-center"
          >
            <Shield className="mb-3 h-8 w-8 text-slate-600" strokeWidth={1.75} />
            <p className="text-sm font-semibold text-slate-800">
              {hasActiveOverlay
                ? 'Vista de portal pausada temporalmente mientras completa la accion'
                : `Area de trabajo lista para el modulo: ${activeNavMeta.label}`}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Atajos activos: Ctrl+K buscador, Ctrl+L bloqueo PIN, Ctrl+B barra lateral.
            </p>
          </section>
        </main>
      </div>

      <OmniSearchModal
        open={omniOpen && isOverlayReady('omni-search')}
        userRole={currentUser.role}
        clients={quickSearchClients}
        onClose={closeOmni}
        onSelectRoute={(route) => setActiveRoute(route)}
        onSelectClientPortal={() => setActiveRoute('workspace')}
        onSelectClient360={() => setActiveRoute('board')}
      />

      <PinLockScreen
        open={isPinLocked && isOverlayReady('pin-lock')}
        currentUser={currentUser}
        failedAttempts={failedPinAttempts}
        requiresMasterPassword={pinLockRequiresPassword}
        onVerifyUnlock={(secret, asMaster) => bridge.verifyPinUnlock(secret, asMaster)}
        onRecordFailure={recordPinFailure}
        onUnlocked={handleUnlocked}
      />
    </div>
  );
}

/** Coordinador del Shell Persistente con OverlayOcclusionProvider y manejo global de atajos IPC. */
export function AppShellCoordinator({ bridge, bootstrap }: AppShellCoordinatorProps) {
  const setTransportMode = useAuthSessionStore((s) => s.setTransportMode);
  const pushNotification = useAuthSessionStore((s) => s.pushNotification);

  const handleBridgeEvent = useCallback(
    (event: IpcEventPushPayload) => {
      if (event.type === 'transport:changed') {
        setTransportMode(event.transportMode);
      } else if (event.type === 'portal:download-completed') {
        pushNotification({
          id: `dl-${Date.now()}`,
          tab: 'operational',
          title: 'Constancia archivada',
          detail: event.relativePath,
          createdAt: new Date().toISOString(),
        });
      }
    },
    [pushNotification, setTransportMode],
  );

  return (
    <OverlayOcclusionProvider bridge={bridge} onBridgeEvent={handleBridgeEvent}>
      <AppShellInner bridge={bridge} bootstrap={bootstrap} />
    </OverlayOcclusionProvider>
  );
}
