import { useCallback, useEffect, useRef, useState } from 'react';
import type { OfficialPortalCode, TaxRegime } from '@contabcore/shared';
import type { BootstrapResponse, IpcEventPushPayload } from '@contabcore/shared/contracts/ipc';
import type { AdminBridgeApi } from '../../services/admin-bridge';
import type { DesktopBridge } from '../../services/desktop-bridge';
import type { DiagnosticsBridge } from '../../services/diagnostics-bridge';
import type { HierarchyBridgeApi } from '../../services/hierarchy-bridge';
import type { OperationsBridgeApi } from '../../services/operations-bridge';
import { isOfflineReadOnly } from '../../services/contingency-guard';
import { extractErrorCode, formatUiErrorMessage } from '../../services/error-messages';
import { formatUserRoleLabel } from '../../services/ui-labels';
import { useActivePopoverStore } from '../../hooks/useActivePopoverStore';
import { useAuthSessionStore } from '../../hooks/useAuthSessionStore';
import { useDrawerDraftStore } from '../../hooks/useDrawerDraftStore';
import { hasActiveImportDraft, useImportWizardStore } from '../../hooks/useImportWizardStore';
import { useModalDraftStore } from '../../hooks/useModalDraftStore';
import {
  deriveUltimoDigito,
  getDefaultPortalForClient,
  useWorkspaceStore,
} from '../../hooks/useWorkspaceStore';
import { ClientDrawer360Coordinator } from '../clients/ClientDrawer360Coordinator';
import { ToastViewport } from '../../components/ToastViewport';
import { ContingencyReadOnlyBanner } from './ContingencyReadOnlyBanner';
import { OmniSearchModal } from './OmniSearchModal';
import { OverlayOcclusionProvider, useOverlayOcclusion } from './OverlayOcclusionProvider';
import { PinLockScreen } from './PinLockScreen';
import { SHELL_NAV_CATALOG } from './role-navigation';
import { applyShellIpcEvent, SHELL_FALLBACK_ADMIN } from './shell-bridge-handler';
import { ShellContentRouter } from './ShellContentRouter';
import { SidebarNav } from './SidebarNav';
import { TopBar } from './TopBar';

export interface AppShellCoordinatorProps {
  bridge: DesktopBridge;
  bootstrap: BootstrapResponse;
  diagnosticsBridge?: DiagnosticsBridge;
  adminBridge?: AdminBridgeApi;
  operationsBridge?: OperationsBridgeApi;
  hierarchyBridge?: HierarchyBridgeApi;
  onClientsImported?: () => Promise<void> | void;
}

function useOccludedOverlay(id: string, blocked = false, exclusivePopover = false) {
  const { isOverlayReady, acquireOcclusion, releaseOcclusion } = useOverlayOcclusion();
  const [isOpen, setIsOpen] = useState(false);
  const activePopoverId = useActivePopoverStore((st) => st.activePopoverId);

  const close = useCallback(() => {
    setIsOpen(false);
    if (exclusivePopover) useActivePopoverStore.getState().closePopover(id);
    void releaseOcclusion(id);
  }, [exclusivePopover, id, releaseOcclusion]);

  const open = useCallback(() => {
    if (blocked) return;
    setIsOpen(true);
    if (exclusivePopover) useActivePopoverStore.getState().openPopover(id);
    void acquireOcclusion({ id, reason: id, closeOnEsc: true, onEscClose: close });
  }, [acquireOcclusion, blocked, close, exclusivePopover, id]);

  useEffect(() => {
    if (exclusivePopover && isOpen && activePopoverId !== id) {
      setIsOpen(false);
      void releaseOcclusion(id);
    }
  }, [activePopoverId, exclusivePopover, id, isOpen, releaseOcclusion]);

  const toggle = useCallback(() => {
    if (isOpen) close();
    else open();
  }, [close, isOpen, open]);

  return { readyOpen: isOpen && isOverlayReady(id), open, close, toggle };
}

function AppShellInner({
  bridge,
  bootstrap,
  diagnosticsBridge,
  adminBridge,
  operationsBridge,
  hierarchyBridge,
  onClientsImported,
}: AppShellCoordinatorProps) {
  const {
    hasActiveOverlay,
    isOverlayReady,
    acquireOcclusion,
    releaseOcclusion,
    subscribeShortcuts,
  } = useOverlayOcclusion();
  const [retryingConnection, setRetryingConnection] = useState(false);
  const [retryingServerStart, setRetryingServerStart] = useState(false);
  const [drawerInitialTab, setDrawerInitialTab] = useState<'summary' | 'vault'>('summary');

  const s = useAuthSessionStore();
  const handleRetryServerStart = useCallback(() => {
    setRetryingServerStart(true);
    void bridge
      .retryServerStart()
      .then(s.applyBootstrap)
      .finally(() => setRetryingServerStart(false));
  }, [bridge, s]);
  const currentUser = s.currentUser ?? SHELL_FALLBACK_ADMIN;
  const hasImportDraft = useImportWizardStore(hasActiveImportDraft);
  const workspaceClients = useWorkspaceStore((st) => st.clients);
  const workspaceTabsCount = useWorkspaceStore((st) => st.tabs.length);
  const selectedClientIdFor360 = useWorkspaceStore((st) => st.selectedClientIdFor360);
  const openPortalTab = useWorkspaceStore((st) => st.openPortalTab);
  const updatePortalTab = useWorkspaceStore((st) => st.updatePortalTab);
  const toggleToolsRail = useWorkspaceStore((st) => st.toggleToolsRail);
  const setSelectedClientIdFor360 = useWorkspaceStore((st) => st.setSelectedClientIdFor360);

  const activeNavMeta =
    SHELL_NAV_CATALOG.find((item) => item.id === s.activeRoute) ?? SHELL_NAV_CATALOG[0]!;
  const isContingencyOffline = isOfflineReadOnly(s.transportMode);

  const omni = useOccludedOverlay('omni-search', s.isPinLocked);
  const serverPopover = useOccludedOverlay('server-popover', false, true);
  const notifPopover = useOccludedOverlay('notification-popover', false, true);

  const handleLockPin = useCallback(() => {
    void bridge.wipeClipboardIfSecret().catch(() => undefined);
    s.lockWithPin();
    void acquireOcclusion({ id: 'pin-lock', reason: 'pin-lock', closeOnEsc: false });
  }, [acquireOcclusion, bridge, s]);

  const handleUnlocked = useCallback(() => {
    s.unlockSession();
    void releaseOcclusion('pin-lock');
  }, [releaseOcclusion, s]);

  const prevUserIdRef = useRef(currentUser.id);
  useEffect(() => {
    useImportWizardStore.getState().syncOwnerUser(currentUser.id);
    if (prevUserIdRef.current !== currentUser.id) {
      prevUserIdRef.current = currentUser.id;
      useModalDraftStore.getState().clearAllDrafts();
      useDrawerDraftStore.getState().clearAllDrafts();
      useActivePopoverStore.getState().closePopover();
    }
  }, [currentUser.id]);

  useEffect(() => {
    useActivePopoverStore.getState().closePopover();
  }, [s.activeRoute]);

  useEffect(() => () => useActivePopoverStore.getState().closePopover(), []);

  useEffect(() => {
    const visible = s.activeRoute === 'workspace' && workspaceTabsCount > 0;
    void bridge.setPortalWorkspaceVisible?.({ visible });
  }, [bridge, s.activeRoute, workspaceTabsCount]);

  useEffect(() => {
    return subscribeShortcuts((shortcut) => {
      if (shortcut === 'TOGGLE_SIDEBAR') {
        if (s.activeRoute === 'workspace') toggleToolsRail();
        else s.toggleSidebar();
      } else if (shortcut === 'OMNI_SEARCH') omni.open();
      else if (shortcut === 'PIN_LOCK') handleLockPin();
    });
  }, [handleLockPin, omni, s, subscribeShortcuts, toggleToolsRail]);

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
      preferAlternative?: boolean,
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
      s.setActiveRoute('workspace');
      try {
        const res = await bridge.launchBlindPortal({
          viewId: tab.id,
          clientId: client.id,
          portalCode: targetPortal,
          ...(dualChoice ? { dualChoice } : {}),
          ...(preferAlternative ? { preferAlternative } : {}),
          ruc: client.ruc,
        });
        updatePortalTab(tab.id, {
          isLoading: false,
          captchaRequired: res?.status === 'CAPTCHA_REQUIRED',
          keyRejected: res?.status === 'CREDENTIALS_REJECTED',
          inlinePdfUrl: res?.inlinePdfUrl ?? null,
        });
      } catch (err) {
        const errCode = extractErrorCode(err);
        updatePortalTab(tab.id, {
          isLoading: false,
          keyRejected: errCode === 'VAULT_CREDENTIAL_REJECTED',
          errorMessage: formatUiErrorMessage(err, 'No se pudo abrir el portal solicitado.'),
        });
      }
    },
    [bridge, openPortalTab, s, setSelectedClientIdFor360, updatePortalTab],
  );

  const isWorkspaceRoute = s.activeRoute === 'workspace';

  return (
    <div
      data-testid="shell-root-container"
      data-selected-client-360={selectedClientIdFor360 ?? ''}
      className="flex h-full min-h-0 flex-col overflow-x-hidden overflow-y-hidden bg-slate-50 text-slate-900"
    >
      <TopBar
        bootstrap={bootstrap}
        currentUser={currentUser}
        transportMode={s.transportMode}
        latencyMs={s.latencyMs}
        serverState={s.serverState}
        serverPort={s.serverPort}
        connectedClientsCount={s.connectedClientsCount}
        notifications={s.notifications}
        availableUpdate={s.availableUpdate}
        portalsConfigVersion={s.portalsConfigVersion}
        serverPopoverOpen={serverPopover.readyOpen}
        notificationsPopoverOpen={notifPopover.readyOpen}
        onOpenOmniSearch={omni.open}
        onLockPin={handleLockPin}
        onToggleServerPopover={serverPopover.toggle}
        onCloseServerPopover={serverPopover.close}
        onToggleServerRunning={() => {
          if (s.serverState === 'ERROR') return handleRetryServerStart();
          void bridge
            .toggleServerState(s.serverState === 'RUNNING' ? 'STOP' : 'START')
            .then((r) => s.setServerState(r.serverState, r.port));
        }}
        onToggleNotificationsPopover={notifPopover.toggle}
        onCloseNotificationsPopover={notifPopover.close}
        onMarkNotificationRead={s.markNotificationRead}
        onInstallUpdateRestart={() => bridge.triggerUpdateAndRestart().then(() => undefined)}
      />

      <ContingencyReadOnlyBanner
        isOffline={isContingencyOffline}
        lastSyncAt={s.lastSyncAt}
        cacheExpiresAt={s.cacheExpiresAt}
        purgeNotice={s.cachePurgeNotice}
        retrying={retryingConnection}
        onRetryConnection={() => {
          setRetryingConnection(true);
          void bridge
            .retryNetworkConnection()
            .then((res) => s.setTransportMode(res.transportMode, res.latencyMs))
            .finally(() => setRetryingConnection(false));
        }}
        onDismissPurgeNotice={() => s.setCachePurgeNotice(null)}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <SidebarNav
          userRole={currentUser.role}
          activeRoute={s.activeRoute}
          collapsed={s.sidebarCollapsed}
          hasImportDraft={hasImportDraft}
          onSelectRoute={s.setActiveRoute}
          onToggleCollapse={s.toggleSidebar}
        />

        <main
          data-shell-scroll="true"
          className={
            isWorkspaceRoute
              ? 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-0'
              : 'min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-6 pt-5 pb-8'
          }
        >
          <div
            className={`mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 ${
              isWorkspaceRoute ? 'px-4 pt-3' : ''
            }`}
          >
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-slate-900">{activeNavMeta.label}</h1>
              <p className="truncate text-xs text-slate-600">{activeNavMeta.description}</p>
            </div>
            <span className="tabular-fiscal shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700">
              Rol activo: {formatUserRoleLabel(currentUser.role)}
            </span>
          </div>

          {s.serverState === 'ERROR' && (
            <div
              data-testid="shell-server-error-banner"
              role="alert"
              className={`mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-950 ${
                isWorkspaceRoute ? 'mx-4' : ''
              }`}
            >
              <span>
                {s.serverError ??
                  `No se pudo iniciar el servidor local en el puerto ${s.serverPort}.`}
              </span>
              <button
                type="button"
                data-testid="shell-retry-server-btn"
                disabled={retryingServerStart}
                onClick={handleRetryServerStart}
                className="rounded border border-red-400 bg-white px-2.5 py-1 font-semibold text-red-900 hover:bg-red-100 disabled:opacity-50"
              >
                {retryingServerStart ? 'Reintentando...' : 'Reintentar Servidor'}
              </button>
            </div>
          )}

          <ShellContentRouter
            activeRoute={s.activeRoute}
            activeNavMeta={activeNavMeta}
            bootstrap={bootstrap}
            currentUser={currentUser}
            isContingencyOffline={isContingencyOffline}
            bridge={bridge}
            diagnosticsBridge={diagnosticsBridge}
            adminBridge={adminBridge}
            operationsBridge={operationsBridge}
            hierarchyBridge={hierarchyBridge}
            onSelectRoute={s.setActiveRoute}
            onOpenOmniSearch={omni.open}
            onOpenClient360={openDrawer360}
            onLaunchClientPortal={(c, code, dual) => void handleLaunchClientPortal(c, code, dual)}
            onServerStateSynced={(st) => {
              s.setServerState(st.serverState, st.port);
              if (typeof st.connectedClientsCount === 'number') {
                s.setConnectedClientsCount(st.connectedClientsCount);
              }
            }}
            onClientsImported={onClientsImported}
          />
        </main>
      </div>

      <OmniSearchModal
        open={omni.readyOpen}
        userRole={currentUser.role}
        clients={s.quickSearchClients.length > 0 ? s.quickSearchClients : workspaceClients}
        onClose={omni.close}
        onSelectRoute={s.setActiveRoute}
        onSelectClientPortal={(client) => void handleLaunchClientPortal(client)}
        onSelectClient360={(client) => {
          openDrawer360(client.id, 'summary');
          s.setActiveRoute('board');
        }}
      />

      {selectedClientIdFor360 && currentUser.role !== 'TECH_SUPPORT' && (
        <ClientDrawer360Coordinator
          bridge={bridge}
          clientId={selectedClientIdFor360}
          currentUser={currentUser}
          isContingencyOffline={isContingencyOffline}
          initialTab={drawerInitialTab}
          onClose={() => setSelectedClientIdFor360(null)}
          onLaunchPortal={(c, code, dual, preferAlt) =>
            void handleLaunchClientPortal(c, code, dual, preferAlt)
          }
        />
      )}

      <PinLockScreen
        open={s.isPinLocked && isOverlayReady('pin-lock')}
        currentUser={currentUser}
        failedAttempts={s.failedPinAttempts}
        requiresMasterPassword={s.pinLockRequiresPassword}
        onVerifyUnlock={(secret, asMaster) => bridge.verifyPinUnlock(secret, asMaster)}
        onRecordFailure={s.recordPinFailure}
        onUnlocked={handleUnlocked}
      />

      <ToastViewport
        portalWorkspaceVisible={
          s.activeRoute === 'workspace' && workspaceTabsCount > 0 && !hasActiveOverlay
        }
      />
    </div>
  );
}

/** Coordinador del Shell Persistente con OverlayOcclusionProvider y manejo global de eventos IPC. */
export function AppShellCoordinator({
  bridge,
  bootstrap,
  diagnosticsBridge,
  adminBridge,
  operationsBridge,
  hierarchyBridge,
  onClientsImported,
}: AppShellCoordinatorProps) {
  const setTransportMode = useAuthSessionStore((st) => st.setTransportMode);
  const pushNotification = useAuthSessionStore((st) => st.pushNotification);
  const setAvailableUpdate = useAuthSessionStore((st) => st.setAvailableUpdate);
  const setPortalsConfigVersion = useAuthSessionStore((st) => st.setPortalsConfigVersion);

  const handleBridgeEvent = useCallback(
    (event: IpcEventPushPayload) => {
      const ws = useWorkspaceStore.getState();
      applyShellIpcEvent(event, {
        bridge,
        activeTabId: ws.activeTabId,
        tabs: ws.tabs,
        updatePortalTab: ws.updatePortalTab,
        switchPortalTab: ws.switchPortalTab,
        setTransportMode,
        pushNotification,
        setAvailableUpdate,
        setPortalsConfigVersion,
      });
    },
    [bridge, pushNotification, setAvailableUpdate, setPortalsConfigVersion, setTransportMode],
  );

  return (
    <OverlayOcclusionProvider bridge={bridge} onBridgeEvent={handleBridgeEvent}>
      <AppShellInner
        bridge={bridge}
        bootstrap={bootstrap}
        diagnosticsBridge={diagnosticsBridge}
        adminBridge={adminBridge}
        operationsBridge={operationsBridge}
        hierarchyBridge={hierarchyBridge}
        onClientsImported={onClientsImported}
      />
    </OverlayOcclusionProvider>
  );
}
