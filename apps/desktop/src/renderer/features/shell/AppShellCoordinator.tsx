import { useCallback, useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import type { OfficialPortalCode, TaxRegime } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse, IpcEventPushPayload } from '@contabcore/shared/contracts/ipc';
import type { DesktopBridge } from '../../services/desktop-bridge';
import type { DiagnosticsBridge } from '../../services/diagnostics-bridge';
import { isOfflineReadOnly } from '../../services/contingency-guard';
import { useAuthSessionStore } from '../../hooks/useAuthSessionStore';
import {
  deriveUltimoDigito,
  getDefaultPortalForClient,
  useWorkspaceStore,
} from '../../hooks/useWorkspaceStore';
import { DailyBoardCoordinator } from '../board-0-9/DailyBoardCoordinator';
import { ClientDrawer360Coordinator } from '../clients/ClientDrawer360Coordinator';
import { DiagnosticsCoordinator } from '../diagnostics/DiagnosticsCoordinator';
import { ImportWizardCoordinator } from '../importer/ImportWizardCoordinator';
import { MultiSessionCoordinator } from '../portals/MultiSessionCoordinator';
import { ContingencyReadOnlyBanner } from './ContingencyReadOnlyBanner';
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
  diagnosticsBridge?: DiagnosticsBridge;
}

function useOccludedOverlay(id: string, blocked = false) {
  const { isOverlayReady, acquireOcclusion, releaseOcclusion } = useOverlayOcclusion();
  const [isOpen, setIsOpen] = useState(false);

  const close = useCallback(() => {
    setIsOpen(false);
    void releaseOcclusion(id);
  }, [id, releaseOcclusion]);

  const open = useCallback(() => {
    if (blocked) return;
    setIsOpen(true);
    void acquireOcclusion({ id, reason: id, closeOnEsc: true, onEscClose: close });
  }, [acquireOcclusion, blocked, close, id]);

  const toggle = useCallback(() => {
    if (isOpen) close();
    else open();
  }, [close, isOpen, open]);

  return { readyOpen: isOpen && isOverlayReady(id), open, close, toggle };
}

function AppShellInner({ bridge, bootstrap, diagnosticsBridge }: AppShellCoordinatorProps) {
  const { isOverlayReady, acquireOcclusion, releaseOcclusion, subscribeShortcuts } =
    useOverlayOcclusion();
  const [retryingConnection, setRetryingConnection] = useState(false);
  const [drawerInitialTab, setDrawerInitialTab] = useState<'summary' | 'vault'>('summary');

  const {
    currentUser: rawCurrentUser,
    transportMode,
    latencyMs,
    lastSyncAt,
    cacheExpiresAt,
    cachePurgeNotice,
    serverState,
    serverPort,
    connectedClientsCount,
    activeRoute,
    sidebarCollapsed,
    isPinLocked,
    failedPinAttempts,
    pinLockRequiresPassword,
    notifications,
    availableUpdate,
    portalsConfigVersion,
    quickSearchClients,
    setActiveRoute,
    toggleSidebar,
    lockWithPin,
    recordPinFailure,
    unlockSession,
    setServerState,
    setTransportMode,
    setCachePurgeNotice,
    markNotificationRead,
  } = useAuthSessionStore();
  const currentUser = rawCurrentUser ?? DEFAULT_FALLBACK_USER;

  const workspaceClients = useWorkspaceStore((s) => s.clients);
  const selectedClientIdFor360 = useWorkspaceStore((s) => s.selectedClientIdFor360);
  const openPortalTab = useWorkspaceStore((s) => s.openPortalTab);
  const updatePortalTab = useWorkspaceStore((s) => s.updatePortalTab);
  const toggleToolsRail = useWorkspaceStore((s) => s.toggleToolsRail);
  const setSelectedClientIdFor360 = useWorkspaceStore((s) => s.setSelectedClientIdFor360);

  const activeNavMeta =
    SHELL_NAV_CATALOG.find((item) => item.id === activeRoute) ?? SHELL_NAV_CATALOG[0]!;
  const isContingencyOffline = isOfflineReadOnly(transportMode);

  const omni = useOccludedOverlay('omni-search', isPinLocked);
  const serverPopover = useOccludedOverlay('server-popover');
  const notifPopover = useOccludedOverlay('notification-popover');

  const handleLockPin = useCallback(() => {
    void bridge.wipeClipboardIfSecret().catch(() => undefined);
    lockWithPin();
    void acquireOcclusion({ id: 'pin-lock', reason: 'pin-lock', closeOnEsc: false });
  }, [acquireOcclusion, bridge, lockWithPin]);

  const handleUnlocked = useCallback(() => {
    unlockSession();
    void releaseOcclusion('pin-lock');
  }, [releaseOcclusion, unlockSession]);

  const { open: openOmni } = omni;
  useEffect(() => {
    return subscribeShortcuts((shortcut) => {
      if (shortcut === 'TOGGLE_SIDEBAR') {
        if (activeRoute === 'workspace') toggleToolsRail();
        else toggleSidebar();
      } else if (shortcut === 'OMNI_SEARCH') openOmni();
      else if (shortcut === 'PIN_LOCK') handleLockPin();
    });
  }, [activeRoute, handleLockPin, openOmni, subscribeShortcuts, toggleSidebar, toggleToolsRail]);

  const closeDrawer360 = useCallback(
    () => setSelectedClientIdFor360(null),
    [setSelectedClientIdFor360],
  );

  const openDrawer360 = useCallback(
    (clientId: string, tab: 'summary' | 'vault' = 'summary') => {
      if (currentUser.role === 'TECH_SUPPORT') return;
      setDrawerInitialTab(tab);
      setSelectedClientIdFor360(clientId);
    },
    [currentUser.role, setSelectedClientIdFor360],
  );

  const handleLaunchClientPortal = useCallback(
    async (
      client: {
        id: string;
        ruc: string | null;
        razonSocial: string;
        ultimoDigito?: number | null;
        regimen: TaxRegime;
        vaultHealthStatus?: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR';
      },
      portalCode?: OfficialPortalCode,
      dualChoice?: 'RNP_OSCE' | 'SENCICO',
    ) => {
      const targetPortal = portalCode ?? getDefaultPortalForClient(client.regimen);
      const tab = openPortalTab({
        clientId: client.id,
        ruc: client.ruc,
        razonSocial: client.razonSocial,
        ultimoDigito: client.ultimoDigito ?? deriveUltimoDigito(client.ruc),
        portalCode: targetPortal,
        dualChoice16: dualChoice,
        keyRejected: client.vaultHealthStatus === 'RECHAZADA',
      });
      updatePortalTab(tab.id, { isLoading: true, errorMessage: null });
      setSelectedClientIdFor360(null);
      setActiveRoute('workspace');
      try {
        const res = await bridge.launchBlindPortal({
          clientId: client.id,
          portalCode: targetPortal,
          ...(dualChoice ? { dualChoice } : {}),
          ruc: client.ruc,
        });
        updatePortalTab(tab.id, {
          isLoading: false,
          captchaRequired: res?.status === 'CAPTCHA_REQUIRED',
          keyRejected: res?.status === 'CREDENTIALS_REJECTED',
          inlinePdfUrl: res?.inlinePdfUrl ?? null,
        });
      } catch (err) {
        updatePortalTab(tab.id, {
          isLoading: false,
          errorMessage: err instanceof Error ? err.message : 'Error lanzando portal.',
        });
      }
    },
    [bridge, openPortalTab, setActiveRoute, setSelectedClientIdFor360, updatePortalTab],
  );

  const handleToggleServerRunning = async () => {
    const res = await bridge.toggleServerState(serverState === 'RUNNING' ? 'STOP' : 'START');
    setServerState(res.serverState, res.port);
  };

  const handleRetryConnection = async () => {
    setRetryingConnection(true);
    try {
      const res = await bridge.retryNetworkConnection();
      setTransportMode(res.transportMode, res.latencyMs);
    } finally {
      setRetryingConnection(false);
    }
  };

  return (
    <div
      data-selected-client-360={selectedClientIdFor360 ?? ''}
      className="flex h-screen flex-col overflow-x-hidden bg-slate-50 text-slate-900"
    >
      <TopBar
        bootstrap={bootstrap}
        currentUser={currentUser}
        transportMode={transportMode}
        latencyMs={latencyMs}
        serverState={serverState}
        serverPort={serverPort}
        connectedClientsCount={connectedClientsCount}
        notifications={notifications}
        availableUpdate={availableUpdate}
        portalsConfigVersion={portalsConfigVersion}
        serverPopoverOpen={serverPopover.readyOpen}
        notificationsPopoverOpen={notifPopover.readyOpen}
        onOpenOmniSearch={omni.open}
        onLockPin={handleLockPin}
        onToggleServerPopover={serverPopover.toggle}
        onCloseServerPopover={serverPopover.close}
        onToggleServerRunning={() => void handleToggleServerRunning()}
        onToggleNotificationsPopover={notifPopover.toggle}
        onCloseNotificationsPopover={notifPopover.close}
        onMarkNotificationRead={markNotificationRead}
        onInstallUpdateRestart={() => bridge.triggerUpdateAndRestart().then(() => undefined)}
      />

      <ContingencyReadOnlyBanner
        isOffline={isContingencyOffline}
        lastSyncAt={lastSyncAt}
        cacheExpiresAt={cacheExpiresAt}
        purgeNotice={cachePurgeNotice}
        retrying={retryingConnection}
        onRetryConnection={() => void handleRetryConnection()}
        onDismissPurgeNotice={() => setCachePurgeNotice(null)}
      />

      <div className="flex min-h-0 flex-1">
        <SidebarNav
          userRole={currentUser.role}
          activeRoute={activeRoute}
          collapsed={sidebarCollapsed}
          onSelectRoute={setActiveRoute}
          onToggleCollapse={toggleSidebar}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-y-auto p-4">
          <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2">
            <div>
              <h1 className="text-base font-bold text-slate-900">{activeNavMeta.label}</h1>
              <p className="text-xs text-slate-600">{activeNavMeta.description}</p>
            </div>
            <span className="tabular-fiscal rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700">
              Rol activo: {currentUser.role}
            </span>
          </div>

          {activeRoute === 'board' ? (
            <DailyBoardCoordinator
              currentUser={currentUser}
              isContingencyOffline={isContingencyOffline}
              onLaunchClientPortal={(c, code, dual) => void handleLaunchClientPortal(c, code, dual)}
              onOpenClient360={(c) => openDrawer360(c.id, 'summary')}
              onNavigateToImporter={() => setActiveRoute('importer')}
            />
          ) : activeRoute === 'workspace' ? (
            <MultiSessionCoordinator
              bridge={bridge}
              currentUser={currentUser}
              isContingencyOffline={isContingencyOffline}
              onOpenOmniSearch={omni.open}
              onNavigateToBoard={() => setActiveRoute('board')}
              onOpenClient360={(cid) => openDrawer360(cid, 'vault')}
            />
          ) : activeRoute === 'importer' ? (
            <ImportWizardCoordinator
              bridge={bridge}
              currentUser={currentUser}
              isContingencyOffline={isContingencyOffline}
              onNavigateToBoard={() => setActiveRoute('board')}
            />
          ) : activeRoute === 'audit' || activeRoute === 'sqlite-console' ? (
            <DiagnosticsCoordinator
              currentUser={currentUser}
              activeRoute={activeRoute}
              isContingencyOffline={isContingencyOffline}
              diagnosticsBridge={diagnosticsBridge}
              onNavigateRoute={setActiveRoute}
            />
          ) : (
            <section className="flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-300 bg-slate-100 p-8 text-center">
              <Shield className="mb-3 h-8 w-8 text-slate-600" strokeWidth={1.75} />
              <p className="text-sm font-semibold text-slate-800">
                Area de trabajo lista para el modulo: {activeNavMeta.label}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Atajos activos: Ctrl+K buscador, Ctrl+L bloqueo PIN, Ctrl+B barra lateral.
              </p>
            </section>
          )}
        </main>
      </div>

      <OmniSearchModal
        open={omni.readyOpen}
        userRole={currentUser.role}
        clients={quickSearchClients.length > 0 ? quickSearchClients : workspaceClients}
        onClose={omni.close}
        onSelectRoute={setActiveRoute}
        onSelectClientPortal={(client) => void handleLaunchClientPortal(client)}
        onSelectClient360={(client) => {
          openDrawer360(client.id, 'summary');
          setActiveRoute('board');
        }}
      />

      {selectedClientIdFor360 && currentUser.role !== 'TECH_SUPPORT' && (
        <ClientDrawer360Coordinator
          bridge={bridge}
          clientId={selectedClientIdFor360}
          currentUser={currentUser}
          isContingencyOffline={isContingencyOffline}
          initialTab={drawerInitialTab}
          onClose={closeDrawer360}
          onLaunchPortal={(c, code) => void handleLaunchClientPortal(c, code)}
        />
      )}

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

/** Coordinador del Shell Persistente con OverlayOcclusionProvider y manejo global de eventos IPC. */
export function AppShellCoordinator({
  bridge,
  bootstrap,
  diagnosticsBridge,
}: AppShellCoordinatorProps) {
  const setTransportMode = useAuthSessionStore((s) => s.setTransportMode);
  const pushNotification = useAuthSessionStore((s) => s.pushNotification);
  const setAvailableUpdate = useAuthSessionStore((s) => s.setAvailableUpdate);
  const setPortalsConfigVersion = useAuthSessionStore((s) => s.setPortalsConfigVersion);

  const handleBridgeEvent = useCallback(
    (event: IpcEventPushPayload) => {
      const ws = useWorkspaceStore.getState();
      if (event.type === 'transport:changed') {
        setTransportMode(event.transportMode, event.latencyMs);
      } else if (event.type === 'system:update-available') {
        setAvailableUpdate({ version: event.version, releaseNotes: event.releaseNotes });
        pushNotification({
          id: `update-${event.version}`,
          tab: 'system',
          title: `Actualizacion LAN v${event.version} disponible`,
          detail: event.releaseNotes ?? 'Lista para aplicar desde servidor local.',
          createdAt: new Date().toISOString(),
        });
      } else if (event.type === 'portals:config-updated') {
        setPortalsConfigVersion(event.configVersion);
        pushNotification({
          id: `portals-${event.configVersion}`,
          tab: 'system',
          title: `Portales actualizados v${event.configVersion}`,
          detail: 'Selectores recargados en caliente sin cerrar sesiones activas.',
          createdAt: new Date().toISOString(),
        });
      } else if (event.type === 'portal:download-completed') {
        pushNotification({
          id: `dl-${Date.now()}`,
          tab: 'operational',
          title: 'Constancia archivada',
          detail: event.relativePath,
          createdAt: new Date().toISOString(),
        });
        for (const t of ws.tabs.filter((item) => item.clientId === event.clientId)) {
          ws.updatePortalTab(t.id, {
            lastDownload: {
              relativePath: event.relativePath,
              fileName: event.fileName,
              downloadedAt: new Date().toISOString(),
            },
          });
        }
      } else if (event.type === 'portal:captcha-detected') {
        ws.updatePortalTab(event.viewId, { captchaRequired: true });
      } else if (event.type === 'portal:inline-pdf-detected') {
        ws.updatePortalTab(event.viewId, {
          inlinePdfUrl: event.available ? 'inline://pdf' : null,
        });
      } else if (event.type === 'shortcut:triggered') {
        if (event.shortcut === 'REINJECT_CREDENTIALS' && ws.activeTabId) {
          void bridge.reinjectPortalCredentials(ws.activeTabId);
        } else if (event.shortcut === 'SWITCH_TAB_LAST' && ws.tabs.length > 0) {
          const last = ws.tabs[ws.tabs.length - 1];
          if (last) ws.switchPortalTab(last.id);
        } else if (event.shortcut.startsWith('SWITCH_TAB_')) {
          const idx = Number(event.shortcut.replace('SWITCH_TAB_', '')) - 1;
          const target = ws.tabs[idx];
          if (target) ws.switchPortalTab(target.id);
        }
      }
    },
    [bridge, pushNotification, setAvailableUpdate, setPortalsConfigVersion, setTransportMode],
  );

  return (
    <OverlayOcclusionProvider bridge={bridge} onBridgeEvent={handleBridgeEvent}>
      <AppShellInner bridge={bridge} bootstrap={bootstrap} diagnosticsBridge={diagnosticsBridge} />
    </OverlayOcclusionProvider>
  );
}
