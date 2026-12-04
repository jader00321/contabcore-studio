import type { ReactNode } from 'react';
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

function renderRouteContent(p: ShellContentRouterProps): ReactNode {
  if (p.activeRoute === 'board') {
    return (
      <DailyBoardCoordinator
        currentUser={p.currentUser}
        isContingencyOffline={p.isContingencyOffline}
        bridge={p.bridge}
        operationsBridge={p.operationsBridge}
        onLaunchClientPortal={p.onLaunchClientPortal}
        onOpenClient360={(c) => p.onOpenClient360(c.id, 'summary')}
        onNavigateToImporter={() => p.onSelectRoute('importer')}
        onNavigateToCampaigns={() => p.onSelectRoute('campaigns')}
        onClientCreated={p.onClientsImported}
      />
    );
  }
  if (p.activeRoute === 'campaigns') {
    return (
      <CampaignsBoardCoordinator
        currentUser={p.currentUser}
        isContingencyOffline={p.isContingencyOffline}
        operationsBridge={p.operationsBridge}
        onLaunchClientPortal={(c, code) => p.onLaunchClientPortal(c, code)}
      />
    );
  }
  if (p.activeRoute === 'hierarchy') {
    return (
      <HierarchyHubCoordinator
        currentUser={p.currentUser}
        isContingencyOffline={p.isContingencyOffline}
        hierarchyBridge={p.hierarchyBridge}
      />
    );
  }
  if (p.activeRoute === 'workspace') {
    return (
      <MultiSessionCoordinator
        bridge={p.bridge}
        currentUser={p.currentUser}
        isContingencyOffline={p.isContingencyOffline}
        onOpenOmniSearch={p.onOpenOmniSearch}
        onNavigateToBoard={() => p.onSelectRoute('board')}
        onOpenClient360={(cid) => p.onOpenClient360(cid, 'vault')}
      />
    );
  }
  if (p.activeRoute === 'importer') {
    return (
      <ImportWizardCoordinator
        bridge={p.bridge}
        currentUser={p.currentUser}
        isContingencyOffline={p.isContingencyOffline}
        onNavigateToBoard={() => p.onSelectRoute('board')}
        onCommitSuccess={p.onClientsImported}
      />
    );
  }
  if (p.activeRoute === 'admin') {
    return (
      <AdminCenterCoordinator
        currentUser={p.currentUser}
        nodeRole={p.bootstrap.nodeRole}
        isContingencyOffline={p.isContingencyOffline}
        desktopBridge={p.bridge}
        adminBridge={p.adminBridge}
        onServerStateSynced={p.onServerStateSynced}
      />
    );
  }
  if (p.activeRoute === 'audit' || p.activeRoute === 'sqlite-console') {
    return (
      <DiagnosticsCoordinator
        currentUser={p.currentUser}
        activeRoute={p.activeRoute}
        isContingencyOffline={p.isContingencyOffline}
        diagnosticsBridge={p.diagnosticsBridge}
        onNavigateRoute={p.onSelectRoute}
      />
    );
  }
  return (
    <section className="flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-300 bg-slate-100 p-8 text-center">
      <Shield className="mb-3 h-8 w-8 text-slate-600" strokeWidth={1.75} />
      <p className="text-sm font-semibold text-slate-800">
        Área de trabajo lista para el módulo: {p.activeNavMeta.label}
      </p>
      <p className="mt-1 text-xs text-slate-600">
        Atajos activos: Ctrl+K buscador, Ctrl+L bloqueo PIN, Ctrl+B barra lateral.
      </p>
    </section>
  );
}

/** Enrutador desacoplado de las vistas principales del Shell persistente. */
export function ShellContentRouter(props: ShellContentRouterProps) {
  const isWorkspaceRoute = props.activeRoute === 'workspace';
  return (
    <div
      key={props.activeRoute}
      data-testid="shell-route-stage"
      className={
        isWorkspaceRoute
          ? 'animate-view-enter flex h-full min-h-0 min-w-0 flex-1 flex-col'
          : 'animate-view-enter flex min-h-full min-w-0 flex-col pb-4'
      }
    >
      {renderRouteContent(props)}
    </div>
  );
}
