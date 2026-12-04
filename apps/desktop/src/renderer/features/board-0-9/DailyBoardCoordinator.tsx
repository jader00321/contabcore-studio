import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  isWorkerRestrictedPortfolio,
  type OfficialPortalCode,
  type UserRole,
} from '@contabcore/shared';
import type { AuthUserProfile, CreateClientRequest } from '@contabcore/shared/contracts/api';
import { useBackdropClose } from '../../components/useBackdropClose';
import { useModalDraftStore } from '../../hooks/useModalDraftStore';
import { useWorkspaceStore, type BoardClientItem } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import type { DesktopBridge } from '../../services/desktop-bridge';
import type { OperationsBridgeApi } from '../../services/operations-bridge';
import { useOptionalOverlayOcclusion } from '../shell/OverlayOcclusionProvider';
import { AssignRucModal } from './AssignRucModal';
import { BoardFiltersBar } from './BoardFiltersBar';
import { countClientsByTab, filterBoardClients } from './board-filters';
import { CollisionWarningDialog, type ConflictingPresenceEntry } from './CollisionWarningDialog';
import { CreateClientModal, type InitialSolCredentials } from './CreateClientModal';
import { DigitGroupedList } from './DigitGroupedList';
import { DynamicClientsTable } from './DynamicClientsTable';
import { useBoardActions } from './useBoardActions';

export interface DailyBoardCoordinatorProps {
  currentUser: AuthUserProfile;
  isContingencyOffline: boolean;
  bridge?: DesktopBridge;
  operationsBridge?: OperationsBridgeApi;
  onLaunchClientPortal: (
    client: BoardClientItem,
    portalCode: OfficialPortalCode,
    dualChoice?: 'RNP_OSCE' | 'SENCICO',
  ) => void;
  onOpenClient360: (client: BoardClientItem) => void;
  onNavigateToImporter: () => void;
  onNavigateToCampaigns?: () => void;
  onRegisterFirstClient?: () => void;
  onClientCreated?: () => Promise<void> | void;
  onRetryLoad?: () => void;
}

interface PendingCollision {
  client: BoardClientItem;
  portalCode: OfficialPortalCode;
  dualChoice?: 'RNP_OSCE' | 'SENCICO';
  conflictingUsers: ConflictingPresenceEntry[];
}

const isAdminRole = (role: UserRole): boolean =>
  role === 'SUPERADMIN' || role === 'OPERATIONAL_ADMIN';

/** Coordinador de Pantalla 1: Tablero Operativo Diario 0-9, Tabla Dinamica y Anti-Colision. */
export function DailyBoardCoordinator({
  currentUser,
  isContingencyOffline,
  bridge,
  operationsBridge,
  onLaunchClientPortal,
  onOpenClient360,
  onNavigateToImporter,
  onNavigateToCampaigns,
  onRegisterFirstClient,
  onClientCreated,
  onRetryLoad,
}: DailyBoardCoordinatorProps) {
  const occlusion = useOptionalOverlayOcclusion();
  const clients = useWorkspaceStore((s) => s.clients);
  const clientsLoading = useWorkspaceStore((s) => s.clientsLoading);
  const clientsError = useWorkspaceStore((s) => s.clientsError);
  const filters = useWorkspaceStore((s) => s.filters);
  const patchFilters = useWorkspaceStore((s) => s.patchFilters);
  const resetFilters = useWorkspaceStore((s) => s.resetFilters);

  const actions = useBoardActions({
    userRole: currentUser.role,
    periodYm: filters.periodYm,
    clients,
    bridge,
    operationsBridge,
    onClientsMutated: onClientCreated,
  });

  const [pendingCollision, setPendingCollision] = useState<PendingCollision | null>(null);
  const [rejectedKeyClient, setRejectedKeyClient] = useState<BoardClientItem | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [creatingClient, setCreatingClient] = useState(false);
  const [createClientError, setCreateClientError] = useState<string | null>(null);

  const workerRestricted = isWorkerRestrictedPortfolio(
    currentUser.role,
    currentUser.portfolioScope,
  );

  const tabCounts = useMemo(
    () =>
      countClientsByTab(
        clients,
        filters.onlyMyPortfolio,
        currentUser.role,
        currentUser.portfolioScope,
      ),
    [clients, currentUser.portfolioScope, currentUser.role, filters.onlyMyPortfolio],
  );

  const filteredClients = useMemo(
    () => filterBoardClients(clients, filters, currentUser.role, currentUser.portfolioScope),
    [clients, currentUser.portfolioScope, currentUser.role, filters],
  );

  const availableResponsibles = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of clients) {
      const key = c.assignedUserId ?? c.assignedUserName;
      if (key && c.assignedUserName) map.set(key, c.assignedUserName);
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [clients]);

  const closeCollision = () => {
    setPendingCollision(null);
    void occlusion?.releaseOcclusion('portal-collision-dialog');
  };

  const closeRejectedModal = () => {
    setRejectedKeyClient(null);
    void occlusion?.releaseOcclusion('board-rejected-key');
  };
  const rejectedBackdropProps = useBackdropClose(closeRejectedModal);

  const closeCreateModal = () => {
    setCreateModalOpen(false);
    setCreateClientError(null);
    void occlusion?.releaseOcclusion('board-create-client');
  };

  const openCreateModal = () => {
    if (!isAdminRole(currentUser.role) || isContingencyOffline) return;
    if (onRegisterFirstClient && clients.length === 0) {
      onRegisterFirstClient();
      return;
    }
    setCreateClientError(null);
    setCreateModalOpen(true);
    void occlusion?.acquireOcclusion({
      id: 'board-create-client',
      reason: 'board-create-client',
      closeOnEsc: true,
      onEscClose: closeCreateModal,
    });
  };

  const handleSubmitNewClient = async (
    payload: CreateClientRequest,
    initialSol?: InitialSolCredentials,
  ): Promise<boolean> => {
    setCreatingClient(true);
    setCreateClientError(null);
    try {
      await actions.submitCreateClient(payload, initialSol);
      useModalDraftStore.getState().clearDraft('create-client');
      closeCreateModal();
      return true;
    } catch (err) {
      const code = (err as { code?: string; status?: number } | undefined)?.code;
      const status = (err as { status?: number } | undefined)?.status;
      const msg = err instanceof Error ? err.message : '';
      if (status === 409 || code === 'CLIENT_RUC_DUPLICATE' || /CLIENT_RUC_DUPLICATE/.test(msg)) {
        setCreateClientError('Ya existe un contribuyente registrado con ese número de RUC.');
      } else {
        setCreateClientError(msg || 'No se pudo registrar el contribuyente.');
      }
      return false;
    } finally {
      setCreatingClient(false);
    }
  };

  const openCollisionPrompt = (
    client: BoardClientItem,
    portalCode: OfficialPortalCode,
    conflictingUsers: ConflictingPresenceEntry[],
    dualChoice?: 'RNP_OSCE' | 'SENCICO',
  ) => {
    setPendingCollision({
      client,
      portalCode,
      conflictingUsers,
      ...(dualChoice ? { dualChoice } : {}),
    });
    void occlusion?.acquireOcclusion({
      id: 'portal-collision-dialog',
      reason: 'portal-collision-dialog',
      closeOnEsc: true,
      onEscClose: closeCollision,
    });
  };

  const handleRequestLaunch = (
    client: BoardClientItem,
    portalCode: OfficialPortalCode,
    dualChoice?: 'RNP_OSCE' | 'SENCICO',
  ) => {
    if (client.activePresence && client.activePresence.userId !== currentUser.id) {
      openCollisionPrompt(
        client,
        portalCode,
        [
          {
            userId: client.activePresence.userId,
            userDisplayName: client.activePresence.userFullName,
            portalCode: client.activePresence.portalCode,
            startedAt: client.activePresence.startedAt ?? null,
          },
        ],
        dualChoice,
      );
      return;
    }
    if (operationsBridge) {
      void operationsBridge
        .getActivePresence({ clientId: client.id, portalCode })
        .then((res) => {
          const conflicts: ConflictingPresenceEntry[] =
            res.collision?.collisionDetected && res.collision.conflictingUsers.length > 0
              ? res.collision.conflictingUsers.map((u) => ({
                  userId: u.userId,
                  userDisplayName: u.userDisplayName,
                  portalCode,
                  startedAt: u.startedAt,
                }))
              : res.items
                  .filter((s) => s.userId !== currentUser.id && s.clientId === client.id)
                  .map((s) => ({
                    userId: s.userId,
                    userDisplayName: s.userDisplayName,
                    portalCode: s.portalCode,
                    startedAt: s.startedAt,
                  }));
          if (conflicts.length > 0) {
            openCollisionPrompt(client, portalCode, conflicts, dualChoice);
            return;
          }
          onLaunchClientPortal(client, portalCode, dualChoice);
        })
        .catch(() => onLaunchClientPortal(client, portalCode, dualChoice));
      return;
    }
    onLaunchClientPortal(client, portalCode, dualChoice);
  };

  const handleOpenRejectedAlert = (client: BoardClientItem) => {
    setRejectedKeyClient(client);
    void occlusion?.acquireOcclusion({
      id: 'board-rejected-key',
      reason: 'board-rejected-key',
      closeOnEsc: true,
      onEscClose: closeRejectedModal,
    });
  };

  const canRegister = isAdminRole(currentUser.role) && !isContingencyOffline;
  const showCollisionDialog =
    Boolean(pendingCollision) &&
    (!occlusion || occlusion.isOverlayReady('portal-collision-dialog'));
  const showRejectedDialog =
    Boolean(rejectedKeyClient) && (!occlusion || occlusion.isOverlayReady('board-rejected-key'));
  const showCreateDialog =
    createModalOpen && (!occlusion || occlusion.isOverlayReady('board-create-client'));

  return (
    <div data-testid="daily-board-screen" className="space-y-3 pb-8">
      <BoardFiltersBar
        userRole={currentUser.role}
        portfolioScope={currentUser.portfolioScope}
        filters={filters}
        tabCounts={tabCounts}
        availableTags={actions.allTags}
        availableResponsibles={availableResponsibles}
        canCreateClient={isAdminRole(currentUser.role) && clients.length > 0}
        createClientDisabled={!canRegister}
        onOpenCreateClient={openCreateModal}
        onPatchFilters={patchFilters}
        onResetFilters={() => resetFilters(workerRestricted)}
      />

      {clientsLoading && (
        <div
          data-testid="board-loading-skeleton"
          className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3"
        >
          {Array.from({ length: 6 }, (_, idx) => (
            <div key={idx} className="h-[34px] animate-pulse rounded bg-slate-200/70" />
          ))}
        </div>
      )}

      {!clientsLoading && clientsError && (
        <div
          data-testid="board-error-banner"
          className="flex items-center justify-between rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {clientsError}
          </span>
          {onRetryLoad && (
            <button
              type="button"
              data-testid="board-retry-btn"
              onClick={onRetryLoad}
              className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-3 py-1 font-semibold text-red-800 hover:bg-red-100"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} /> Reintentar
            </button>
          )}
        </div>
      )}

      {actions.partialVaultWarning && (
        <div
          role="status"
          data-testid="board-partial-vault-warning"
          className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" strokeWidth={1.75} />
            {actions.partialVaultWarning}
          </span>
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={actions.clearPartialVaultWarning}
            className="rounded p-1 text-amber-800 hover:bg-amber-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {!clientsLoading && !clientsError && clients.length === 0 && (
        <div
          data-testid="board-empty-initial"
          className="flex flex-col items-center justify-center rounded-xl border border-slate-300 bg-white p-10 text-center"
        >
          <Building2 className="mb-3 h-9 w-9 text-slate-500" strokeWidth={1.75} />
          {isAdminRole(currentUser.role) ? (
            <>
              <h2 className="text-sm font-bold text-slate-900">Cartera inicial vacía</h2>
              <p className="mt-1 max-w-md text-xs text-slate-600">
                Importe su libro Excel maestro con limpieza automática o registre el primer
                contribuyente para iniciar operaciones.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  disabled={isContingencyOffline}
                  title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
                  onClick={onNavigateToImporter}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
                >
                  <FileSpreadsheet className="h-4 w-4" strokeWidth={1.75} />
                  Importar Libro Excel
                </button>
                <button
                  type="button"
                  data-testid="board-register-first-client-btn"
                  disabled={!canRegister}
                  title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" strokeWidth={1.75} />
                  Registrar Primer Contribuyente
                </button>
              </div>
            </>
          ) : (
            <p className="max-w-md text-xs font-medium text-slate-700">
              {workerRestricted
                ? 'Aún no tiene empresas asignadas en su cartera. Solicite asignación al Contador Principal.'
                : 'Aún no hay empresas registradas en el estudio. El Jefe del Estudio o Contador Principal debe importar o registrar las primeras empresas.'}
            </p>
          )}
        </div>
      )}

      {!clientsLoading && !clientsError && clients.length > 0 && filteredClients.length === 0 && (
        <div
          data-testid="board-empty-filtered"
          className="flex flex-col items-center justify-center rounded-xl border border-slate-300 bg-white p-8 text-center"
        >
          <p className="text-xs font-medium text-slate-700">
            Ningún contribuyente coincide con los filtros activos.
          </p>
          <button
            type="button"
            data-testid="board-clear-filters-btn"
            onClick={() => resetFilters(workerRestricted)}
            className="mt-3 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            Limpiar todos los filtros
          </button>
        </div>
      )}

      {!clientsLoading &&
        !clientsError &&
        filteredClients.length > 0 &&
        (filters.viewMode === 'GROUPS_0_9' ? (
          <DigitGroupedList
            clients={filteredClients}
            activeTab={filters.activeTab}
            dueDatesByDigit={actions.dueDatesByDigit}
            userRole={currentUser.role}
            isContingencyOffline={isContingencyOffline}
            showDniColumn={filters.activeTab === 'RENTA_4TA'}
            onLaunchPortal={handleRequestLaunch}
            onOpenClient360={onOpenClient360}
            onReportRejectedKey={handleOpenRejectedAlert}
            onAssignRuc={actions.openAssignRuc}
            onNavigateToCampaigns={onNavigateToCampaigns}
          />
        ) : (
          <DynamicClientsTable
            clients={filteredClients}
            userRole={currentUser.role}
            isContingencyOffline={isContingencyOffline}
            showDniColumn={filters.activeTab === 'RENTA_4TA'}
            assignableUsers={actions.assignableUsers}
            availableTags={actions.allTags}
            bulkBusy={actions.bulkBusy}
            bulkError={actions.bulkError}
            onLaunchPortal={handleRequestLaunch}
            onOpenClient360={onOpenClient360}
            onReportRejectedKey={handleOpenRejectedAlert}
            onAssignRuc={actions.openAssignRuc}
            onBulkAssign={actions.runBulkAssign}
            onBulkLifecycle={actions.runBulkLifecycle}
            onBulkAddTag={actions.runBulkAddTag}
          />
        ))}

      <footer className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-600">
        <span>
          Tip: Doble clic o [Enter] lanza SUNAT SOL · [Shift+Enter] abre Ficha 360 · Menú 18
          Portales en cada fila
        </span>
        <span className="tabular-fiscal">Mostrando {filteredClients.length} contribuyentes</span>
      </footer>

      {showCollisionDialog && pendingCollision && (
        <CollisionWarningDialog
          clientName={pendingCollision.client.razonSocial}
          clientRuc={pendingCollision.client.ruc}
          portalCode={pendingCollision.portalCode}
          conflictingUsers={pendingCollision.conflictingUsers}
          onCancel={closeCollision}
          onForceOpen={() => {
            const target = pendingCollision;
            closeCollision();
            onLaunchClientPortal(target.client, target.portalCode, target.dualChoice);
          }}
        />
      )}

      {showRejectedDialog && rejectedKeyClient && (
        <div
          {...rejectedBackdropProps}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-xl border border-red-300 bg-white p-5 shadow-xl"
          >
            <div className="mb-3 flex items-center gap-2 text-red-900">
              <ShieldAlert className="h-5 w-5 shrink-0" strokeWidth={1.75} />
              <h3 className="text-sm font-bold">Credencial Rechazada por Portal</h3>
            </div>
            <p className="text-xs text-slate-700">
              La credencial de <strong>{rejectedKeyClient.razonSocial}</strong> fue rechazada en el
              último intento. Se bloquea el reintento ciego repetitivo para evitar bloqueo en SUNAT.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeRejectedModal}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = rejectedKeyClient;
                  closeRejectedModal();
                  onOpenClient360(target);
                }}
                className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
              >
                Ir a Ficha 360 / Actualizar Clave
              </button>
            </div>
          </div>
        </div>
      )}

      {showCreateDialog && (
        <CreateClientModal
          isOffline={isContingencyOffline}
          busy={creatingClient}
          errorMessage={createClientError}
          onSubmit={handleSubmitNewClient}
          onCancel={closeCreateModal}
        />
      )}

      {actions.assignRucClient && (
        <AssignRucModal
          client={actions.assignRucClient}
          isOffline={isContingencyOffline}
          busy={actions.assignRucBusy}
          errorMessage={actions.assignRucError}
          onSubmit={actions.submitAssignRuc}
          onCancel={actions.closeAssignRuc}
        />
      )}
    </div>
  );
}
