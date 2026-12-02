import { Shield } from 'lucide-react';
import type { OfficialPortalCode, TaxRegime } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import type { AppRouteId } from '../../hooks/useAuthSessionStore';
import type { AdminBridgeApi } from '../../services/admin-bridge';
import type { DesktopBridge } from '../../services/desktop-bridge';
import type { DiagnosticsBridge } from '../../services/diagnostics-bridge';
import type { HierarchyBridgeApi } from '../../services/hierarchy-bridge';
import type { OperationsBridgeApi } from '../../services/operations-bridge';
import { AdminCenterCoordinator } from '../admin/AdminCenterCoordinator';
import { DailyBoardCoordinator } from '../board-0-9/DailyBoardCoordinator';
import { CampaignsBoardCoordinator } from '../campaigns/CampaignsBoardCoordinator';
import { DiagnosticsCoordinator } from '../diagnostics/DiagnosticsCoordinator';
import { HierarchyHubCoordinator } from '../hierarchy/HierarchyHubCoordinator';
import { ImportWizardCoordinator } from '../importer/ImportWizardCoordinator';
import { MultiSessionCoordinator } from '../portals/MultiSessionCoordinator';

export interface ShellContentRouterProps {
  activeRoute: AppRouteId;
  activeNavMeta: { label: string; description: string };
  bootstrap: BootstrapResponse;
  currentUser: AuthUserProfile;
  isContingencyOffline: boolean;
  bridge: DesktopBridge;
  diagnosticsBridge?: DiagnosticsBridge;
  adminBridge?: AdminBridgeApi;
  operationsBridge?: OperationsBridgeApi;
  hierarchyBridge?: HierarchyBridgeApi;
  onSelectRoute: (route: AppRouteId) => void;
  onOpenOmniSearch: () => void;
  onOpenClient360: (clientId: string, tab: 'summary' | 'vault') => void;
  onLaunchClientPortal: (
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
  ) => void;
  onServerStateSynced?: (status: {
    serverState: 'RUNNING' | 'STOPPED' | 'ERROR';
    port: number;
    connectedClientsCount?: number;
  }) => void;
  onClientsImported?: () => Promise<void> | void;
}

/** Enrutador desacoplado de las vistas principales del Shell persistente. */
export function ShellContentRouter({
  activeRoute,
  activeNavMeta,
  bootstrap,
  currentUser,
  isContingencyOffline,
  bridge,
  diagnosticsBridge,
  adminBridge,
  operationsBridge,
  hierarchyBridge,
  onSelectRoute,
  onOpenOmniSearch,
  onOpenClient360,
  onLaunchClientPortal,
  onServerStateSynced,
  onClientsImported,
}: ShellContentRouterProps) {
  if (activeRoute === 'board') {
    return (
      <DailyBoardCoordinator
        currentUser={currentUser}
        isContingencyOffline={isContingencyOffline}
        bridge={bridge}
        operationsBridge={operationsBridge}
        onLaunchClientPortal={onLaunchClientPortal}
        onOpenClient360={(c) => onOpenClient360(c.id, 'summary')}
        onNavigateToImporter={() => onSelectRoute('importer')}
        onNavigateToCampaigns={() => onSelectRoute('campaigns')}
        onClientCreated={onClientsImported}
      />
    );
  }
  if (activeRoute === 'campaigns') {
    return (
      <CampaignsBoardCoordinator
        currentUser={currentUser}
        isContingencyOffline={isContingencyOffline}
        operationsBridge={operationsBridge}
        onLaunchClientPortal={(c, code) => onLaunchClientPortal(c, code)}
      />
    );
  }
  if (activeRoute === 'hierarchy') {
    return (
      <HierarchyHubCoordinator
        currentUser={currentUser}
        isContingencyOffline={isContingencyOffline}
        hierarchyBridge={hierarchyBridge}
      />
    );
  }
  if (activeRoute === 'workspace') {
    return (
      <MultiSessionCoordinator
        bridge={bridge}
        currentUser={currentUser}
        isContingencyOffline={isContingencyOffline}
        onOpenOmniSearch={onOpenOmniSearch}
        onNavigateToBoard={() => onSelectRoute('board')}
        onOpenClient360={(cid) => onOpenClient360(cid, 'vault')}
      />
    );
  }
  if (activeRoute === 'importer') {
    return (
      <ImportWizardCoordinator
        bridge={bridge}
        currentUser={currentUser}
        isContingencyOffline={isContingencyOffline}
        onNavigateToBoard={() => onSelectRoute('board')}
        onCommitSuccess={onClientsImported}
      />
    );
  }
  if (activeRoute === 'admin') {
    return (
      <AdminCenterCoordinator
        currentUser={currentUser}
        nodeRole={bootstrap.nodeRole}
        isContingencyOffline={isContingencyOffline}
        desktopBridge={bridge}
        adminBridge={adminBridge}
        onServerStateSynced={onServerStateSynced}
      />
    );
  }
  if (activeRoute === 'audit' || activeRoute === 'sqlite-console') {
    return (
      <DiagnosticsCoordinator
        currentUser={currentUser}
        activeRoute={activeRoute}
        isContingencyOffline={isContingencyOffline}
        diagnosticsBridge={diagnosticsBridge}
        onNavigateRoute={onSelectRoute}
      />
    );
  }
  return (
    <section className="flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-300 bg-slate-100 p-8 text-center">
      <Shield className="mb-3 h-8 w-8 text-slate-600" strokeWidth={1.75} />
      <p className="text-sm font-semibold text-slate-800">
        Área de trabajo lista para el módulo: {activeNavMeta.label}
      </p>
      <p className="mt-1 text-xs text-slate-600">
        Atajos activos: Ctrl+K buscador, Ctrl+L bloqueo PIN, Ctrl+B barra lateral.
      </p>
    </section>
  );
}
