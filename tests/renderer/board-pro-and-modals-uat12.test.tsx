// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeRucCheckDigit } from '@contabcore/shared';
import { RestoreCcbakModal } from '../../apps/desktop/src/renderer/features/admin/RestoreCcbakModal';
import { UserInspectorEditModal } from '../../apps/desktop/src/renderer/features/admin/UserInspectorEditModal';
import { UserRoleGuideModal } from '../../apps/desktop/src/renderer/features/admin/UserRoleGuidanceCard';
import { AssignRucModal } from '../../apps/desktop/src/renderer/features/board-0-9/AssignRucModal';
import { buildFilteredBoardCsv } from '../../apps/desktop/src/renderer/features/board-0-9/board-csv-export';
import { ClientRowActions } from '../../apps/desktop/src/renderer/features/board-0-9/ClientRowActions';
import { CollisionWarningDialog } from '../../apps/desktop/src/renderer/features/board-0-9/CollisionWarningDialog';
import { CreateClientModal } from '../../apps/desktop/src/renderer/features/board-0-9/CreateClientModal';
import { DailyBoardCoordinator } from '../../apps/desktop/src/renderer/features/board-0-9/DailyBoardCoordinator';
import { RejectedKeyModal } from '../../apps/desktop/src/renderer/features/board-0-9/RejectedKeyModal';
import { CreateCampaignModal } from '../../apps/desktop/src/renderer/features/campaigns/CreateCampaignModal';
import { LinkEvidencePopover } from '../../apps/desktop/src/renderer/features/campaigns/LinkEvidencePopover';
import { SunatScheduleEditorModal } from '../../apps/desktop/src/renderer/features/campaigns/SunatScheduleEditorModal';
import { BulkPortfolioAssignModal } from '../../apps/desktop/src/renderer/features/hierarchy/BulkPortfolioAssignModal';
import { EmitDirectOrderModal } from '../../apps/desktop/src/renderer/features/hierarchy/EmitDirectOrderModal';
import { MultiSessionCoordinator } from '../../apps/desktop/src/renderer/features/portals/MultiSessionCoordinator';
import { ContingencyReadOnlyBanner } from '../../apps/desktop/src/renderer/features/shell/ContingencyReadOnlyBanner';
import { OmniSearchModal } from '../../apps/desktop/src/renderer/features/shell/OmniSearchModal';
import { PinLockScreen } from '../../apps/desktop/src/renderer/features/shell/PinLockScreen';
import { TempPassRequestModal } from '../../apps/desktop/src/renderer/features/vault/TempPassRequestModal';
import { useActivePopoverStore } from '../../apps/desktop/src/renderer/hooks/useActivePopoverStore';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useModalDraftStore } from '../../apps/desktop/src/renderer/hooks/useModalDraftStore';
import { useToastStore } from '../../apps/desktop/src/renderer/hooks/useToastStore';
import {
  useWorkspaceStore,
  type BoardClientItem,
} from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';
import { buildFallbackCreatedClient } from '../../apps/desktop/src/renderer/services/desktop-bridge-fallbacks';
import { mkItem } from './campaigns-test-fixtures';
import { H_CLIENTS, TEAM_USERS, mkUser } from './hierarchy-test-fixtures';

const mkRuc = (p10: string) => `${p10}${computeRucCheckDigit(p10)}`;
const BOSS = mkUser('u-boss', 'Jefe Demo', 'SUPERADMIN');
const noop = () => undefined;
const asyncNoop = async () => undefined;

const mkClient = (
  id: string,
  ruc: string | null,
  razonSocial: string,
  patch?: Partial<BoardClientItem>,
): BoardClientItem => ({
  id,
  ruc,
  razonSocial,
  dniTitular: null,
  ultimoDigito: ruc ? Number(ruc[10]) : null,
  lifecycleStatus: 'ACTIVO',
  posibleRetorno: false,
  regimen: 'RMT',
  plameMode: 'NO',
  sireAfecto: false,
  esPrico: false,
  isAssignedToCurrentUser: true,
  tags: [],
  ...patch,
});

function seedProBoardClients() {
  const rucA = mkRuc('2010000001');
  const rucB = mkRuc('2010000002');
  const ruc4ta = mkRuc('1040123456');
  const rucTramite = mkRuc('2060555444');
  const rucSusp = mkRuc('2050111222');
  useWorkspaceStore.getState().setClients([
    mkClient('c-1', rucA, 'ALFA LOGISTICA SAC', {
      assignedUserId: 'u-cpa',
      assignedUserName: 'Carlos Contador',
      plameMode: 'PLAME_AFP',
      sireAfecto: true,
      hasSunatSol: true,
      sunatSolHealth: 'OK',
      availableVaultCodes: ['SUNAT_SOL'],
      tags: ['VIP'],
    }),
    mkClient('c-2', rucB, 'BETA SERVICIOS EIRL', {
      assignedUserId: null,
      assignedUserName: null,
      hasSunatSol: false,
      sunatSolHealth: null,
      availableVaultCodes: [],
      tags: [],
    }),
    mkClient('c-3', ruc4ta, 'GARCIA RUIZ ELENA', {
      regimen: '4TA',
      dniTitular: '40123456',
      hasSunatSol: true,
      sunatSolHealth: 'RECHAZADA',
      vaultHealthStatus: 'RECHAZADA',
      availableVaultCodes: ['SUNAT_DNI'],
    }),
    mkClient('c-4', rucTramite, 'TRAMITE CON RUC SAC', {
      lifecycleStatus: 'EN_TRAMITE',
      daysInTramite: 14,
      hasSunatSol: false,
    }),
    mkClient('c-5', rucSusp, 'REACTIVABLE CONSULTORES SRL', {
      lifecycleStatus: 'SUSPENDIDO_TEMPORAL',
      posibleRetorno: true,
      hasSunatSol: false,
    }),
  ]);
  return { rucA, rucB, ruc4ta, rucTramite, rucSusp };
}

describe('UAT-12C Modales en Portal con Scroll de Fondo, Tablero 0-9 Pro y CreateClientModal', () => {
  beforeEach(() => {
    useActivePopoverStore.getState().closePopover();
    useModalDraftStore.getState().clearAllDrafts();
    useToastStore.getState().clearToasts();
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.getState().setTransportMode('LOCAL_SERVER');
    useWorkspaceStore.getState().resetWorkspaceState();
  });

  afterEach(() => {
    useActivePopoverStore.getState().closePopover();
    useModalDraftStore.getState().clearAllDrafts();
    useToastStore.getState().clearToasts();
    cleanup();
    vi.restoreAllMocks();
  });

  it('portalea los 15 modales restantes a document.body, reenvia wheel hacia <main> y protege PinLockScreen/purga', async () => {
    const client = H_CLIENTS[0]!;
    useWorkspaceStore.getState().setClients(H_CLIENTS);
    useWorkspaceStore.getState().openPortalTab({
      clientId: client.id,
      ruc: client.ruc,
      razonSocial: client.razonSocial,
      portalCode: 'SUNAT_SOL_BUZON',
    });

    const mainEl = document.createElement('main');
    mainEl.setAttribute('data-shell-scroll', 'true');
    const scrollBySpy = vi.fn();
    Object.defineProperty(mainEl, 'scrollBy', { value: scrollBySpy, configurable: true });
    document.body.appendChild(mainEl);

    const [onUnlockPin, onDismissPurge] = [vi.fn(), vi.fn()];
    const base = {
      open: true,
      busy: false,
      saving: false,
      loading: false,
      loadingDownloads: false,
      isOffline: false,
      isContingencyOffline: false,
      errorMessage: null,
      clients: H_CLIENTS,
      users: TEAM_USERS,
      currentUser: BOSS,
      currentUserId: BOSS.id,
      userRole: 'SUPERADMIN' as const,
      activeSuperadminCount: 1,
      periodYm: '2026-12',
      fiscalYear: 2026,
      scheduleType: 'GENERAL' as const,
      schedules: [],
      downloads: [],
      failedAttempts: 0,
      requiresMasterPassword: false,
      lastSyncAt: null,
      cacheExpiresAt: null,
      bridge: createDesktopBridge(),
      onCancel: noop,
      onClose: noop,
      onConfirm: asyncNoop,
      onSubmit: asyncNoop,
      onSave: asyncNoop,
      onUnlockPin: asyncNoop,
      onSaveBulk: asyncNoop,
      onImportCsv: asyncNoop,
      onConfirmLink: noop,
      onMarkNoAplica: noop,
      onForceOpen: noop,
      onOpenClient360: noop,
      onSelectRoute: noop,
      onSelectClientPortal: noop,
      onSelectClient360: noop,
      onChangeYearAndType: noop,
      onOpenOmniSearch: noop,
      onNavigateToBoard: noop,
      onRetryConnection: noop,
      onRecordFailure: noop,
    };
    const editUser = {
      ...TEAM_USERS[0]!,
      canViewSecretsDirect: false,
      secretScope: 'NONE' as const,
      offlineCachePolicy: 'DIRECTORY_ONLY' as const,
      hasPin: false,
      pinLocked: false,
      pinLockedUntil: null,
      pinFailedAttempts: 0,
      createdAt: '',
      updatedAt: '',
    };
    const { container } = render(
      <div data-testid="mount-root">
        <CreateClientModal {...base} />
        <AssignRucModal {...base} client={client} />
        <CollisionWarningDialog
          {...base}
          clientName={client.razonSocial}
          clientRuc={client.ruc}
          portalCode="SUNAT_SOL_BUZON"
          conflictingUsers={[{ userId: 'u-2', userDisplayName: 'Carlos' }]}
        />
        <RejectedKeyModal {...base} client={client} />
        <TempPassRequestModal {...base} entryLabel="SUNAT SOL" portalCode="SUNAT_SOL" />
        <RestoreCcbakModal {...base} />
        <UserInspectorEditModal {...base} user={editUser} />
        <UserRoleGuideModal {...base} />
        <CreateCampaignModal {...base} />
        <SunatScheduleEditorModal {...base} />
        <LinkEvidencePopover {...base} item={mkItem(1, 'POR_VENCER', client.razonSocial)} />
        <BulkPortfolioAssignModal {...base} />
        <EmitDirectOrderModal {...base} />
        <OmniSearchModal {...base} clients={[]} />
        <MultiSessionCoordinator {...base} />
        <PinLockScreen
          {...base}
          onVerifyUnlock={async () => ({ ok: false })}
          onUnlocked={onUnlockPin}
        />
        <ContingencyReadOnlyBanner
          {...base}
          isOffline
          purgeNotice={{ code: 'CACHE_TTL_EXPIRED', message: 'Purga' }}
          onDismissPurgeNotice={onDismissPurge}
        />
      </div>,
    );

    await userEvent.setup().click(screen.getByTestId('portal-btn-report-issue'));
    const portalIds =
      'board-create-client-modal,board-assign-ruc-modal,portal-collision-dialog,board-rejected-key-modal,temp-pass-request-modal,admin-restore-modal,admin-user-inspector-modal,admin-users-role-guide-modal,campaigns-create-modal,sunat-schedule-editor-modal,campaign-link-evidence-popover,hierarchy-bulk-assign-modal,hierarchy-emit-order-modal,omni-search-modal,portal-rail-modal'.split(
        ',',
      );
    const mountRoot = screen.getByTestId('mount-root');
    for (const id of portalIds) {
      const el = screen.getByTestId(id);
      expect(document.body.contains(el)).toBe(true);
      expect(mountRoot.contains(el)).toBe(false);
    }

    const omniBackdrop = screen.getByTestId('omni-search-backdrop');
    expect(omniBackdrop).toHaveClass('items-center', 'p-4');
    fireEvent.wheel(screen.getByTestId('omni-search-modal'), { deltaY: 120 });
    expect(scrollBySpy).not.toHaveBeenCalled();
    fireEvent.wheel(omniBackdrop, { deltaY: 140 });
    expect(scrollBySpy).toHaveBeenCalledWith({ top: 140, left: 0, behavior: 'auto' });

    for (const [tid, fn] of [
      ['pin-lock-screen', onUnlockPin],
      ['contingency-purge-modal', onDismissPurge],
    ] as const) {
      const bd = screen.getByTestId(tid).parentElement!;
      fireEvent.mouseDown(bd);
      fireEvent.click(bd);
      fireEvent.wheel(bd, { deltaY: 80 });
      expect(fn).not.toHaveBeenCalled();
    }
    expect(scrollBySpy).toHaveBeenCalledTimes(1);
    expect(container.contains(screen.getByTestId('pin-lock-screen'))).toBe(true);
    mainEl.remove();
  });

  it('opera Tablero 0-9 Pro, Tabla Dinámica sticky/nowrap, salto rápido, copiar RUC, Activar/Reactivar y filtros', async () => {
    const { rucA, rucB, rucTramite, rucSusp } = seedProBoardClients();
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const assignClientRuc = vi.fn(async (p) => ({
      id: p.clientId,
      ruc: p.ruc,
      lifecycle_status: 'ACTIVO',
    }));
    const updateClientLifecycle = vi.fn(async () => ({ ok: true }));

    render(
      <DailyBoardCoordinator
        currentUser={BOSS}
        isContingencyOffline={false}
        bridge={createDesktopBridge({ assignClientRuc, updateClientLifecycle })}
        onLaunchClientPortal={noop}
        onOpenClient360={(c) => useWorkspaceStore.getState().setSelectedClientIdFor360(c.id)}
        onNavigateToImporter={noop}
      />,
    );

    expect(screen.getByTestId('board-no-schedule-banner')).toBeInTheDocument();
    await user.click(screen.getByTestId(`copy-ruc-btn-${rucA}`));
    expect(writeText).toHaveBeenCalledWith(rucA);
    expect(useToastStore.getState().toasts.at(-1)?.title).toBe('RUC copiado al portapapeles');

    const digitA = Number(rucA[10]);
    const digitB = Number(rucB[10]);
    await user.click(screen.getByTestId(`board-digit-jump-${digitA}`));
    expect(screen.getByTestId(`client-row-${rucA}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`board-digit-group-${digitB}`)).toBeNull();
    await user.click(screen.getByTestId('board-digit-jump-ALL'));

    await user.click(screen.getByTestId('board-toggle-all-digits-btn'));
    expect(screen.queryByTestId(`client-row-${rucA}`)).toBeNull();
    await user.click(screen.getByTestId('board-toggle-all-digits-btn'));
    expect(screen.getByTestId(`client-row-${rucA}`)).toBeInTheDocument();

    act(() => useWorkspaceStore.getState().setSelectedClientIdFor360('c-1'));
    expect(screen.getByTestId(`client-row-${rucA}`)).toHaveAttribute('data-active-360', 'true');

    await user.selectOptions(screen.getByTestId('filter-responsible'), 'UNASSIGNED');
    expect(screen.getByTestId(`client-row-${rucB}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`client-row-${rucA}`)).toBeNull();
    await user.selectOptions(screen.getByTestId('filter-responsible'), 'ALL');

    await user.selectOptions(screen.getByTestId('filter-sol-health'), 'READY');
    expect(screen.getByTestId(`client-row-${rucA}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`client-row-${rucB}`)).toBeNull();
    await user.selectOptions(screen.getByTestId('filter-sol-health'), 'ALL');

    await user.selectOptions(screen.getByTestId('filter-regimen'), 'RG');
    await user.click(screen.getByTestId('board-tab-4ta'));
    expect(useWorkspaceStore.getState().filters.regimen).toBe('ALL');
    expect(screen.queryByTestId('filter-regimen')).toBeNull();
    expect(screen.queryByTestId(`board-digit-group-${digitA}`)).toBeNull();

    await user.click(screen.getByTestId('board-tab-tramite'));
    expect(screen.getByTestId(`client-lifecycle-badge-${rucTramite}`)).toHaveTextContent(
      'En Trámite · 14 d',
    );
    await user.click(screen.getByTestId(`client-activate-btn-${rucTramite}`));
    await waitFor(() =>
      expect(assignClientRuc).toHaveBeenCalledWith({
        clientId: 'c-4',
        ruc: rucTramite,
        activateFromTramite: true,
      }),
    );

    await user.click(screen.getByTestId('board-tab-suspendidos'));
    await user.click(screen.getByTestId(`client-reactivate-btn-${rucSusp}`));
    expect(await screen.findByTestId('client-lifecycle-modal')).toBeInTheDocument();
    expect(screen.getByTestId('lifecycle-reason-input')).toHaveValue(
      'Reactivación de actividades ante SUNAT',
    );
    await user.click(screen.getByTestId('lifecycle-confirm-btn'));
    await waitFor(() =>
      expect(updateClientLifecycle).toHaveBeenCalledWith({
        clientId: 'c-5',
        newStatus: 'ACTIVO',
        posibleRetorno: false,
        reason: 'Reactivación de actividades ante SUNAT',
      }),
    );

    await user.click(screen.getByTestId('board-tab-activos'));
    await user.click(screen.getByTestId('board-view-toggle'));
    const table = await screen.findByTestId('board-dynamic-table');
    const thead = table.querySelector('thead');
    expect(thead).toHaveClass('sticky', 'top-0', 'z-10', 'bg-slate-50');
    expect(within(table).getByText('Régimen').closest('th')).toHaveClass('whitespace-nowrap');
    expect(screen.getByTestId(`client-row-${rucA}`)).toHaveAttribute('data-active-360', 'true');
    await user.click(within(table).getByLabelText('Seleccionar ALFA LOGISTICA SAC'));
    const bulkBar = screen.getByTestId('dynamic-bulk-bar');
    expect(bulkBar).toHaveClass('sticky', 'bottom-4', 'z-20');
    expect(bulkBar.compareDocumentPosition(thead!)).toBe(Node.DOCUMENT_POSITION_PRECEDING);
    expect(screen.getByTestId(`client-row-${rucA}`)).toBeInTheDocument();

    await user.click(screen.getByTestId('board-export-csv-btn'));
    expect(useToastStore.getState().toasts.at(-1)?.title).toBe('Directorio exportado a CSV');
  });

  it('posiciona menú Lanzar ▾ hacia arriba cuando falta espacio inferior y exporta CSV seguro sin secretos', async () => {
    const { rucA } = seedProBoardClients();
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(720);
    const client = useWorkspaceStore.getState().clients[0]!;
    const user = userEvent.setup();

    const { rerender } = render(
      <ClientRowActions
        client={client}
        userRole="ACCOUNTANT_WORKER"
        isContingencyOffline={false}
        onLaunchPortal={noop}
        onOpenClient360={noop}
        onReportRejectedKey={noop}
        onQuickActivate={noop}
        onQuickReactivate={noop}
      />,
    );
    expect(screen.queryByTestId(`client-activate-btn-${rucA}`)).toBeNull();
    const trigger = screen.getByTestId(`client-portals-menu-btn-${rucA}`);
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      top: 630,
      bottom: 660,
      left: 100,
      right: 120,
      width: 20,
      height: 30,
      x: 100,
      y: 630,
      toJSON: noop,
    });
    await user.click(trigger);
    const menu = screen.getByTestId(`client-portals-menu-${rucA}`);
    expect(menu).toHaveClass('w-[340px]', 'bottom-7');
    expect(menu).toHaveAttribute('data-placement', 'top');
    expect(within(menu).getAllByRole('menuitem')[0]!.getAttribute('title')).toMatch(/^\[01\]/);
    rerender(<div />);

    const csv = buildFilteredBoardCsv([
      mkClient('c-f', rucA, '=CMD("calc")', {
        nombreComercial: '+INJECTION',
        dniTitular: '40123456',
        assignedUserName: '@ADMIN',
        tags: ['-VIP'],
        hasSunatSol: true,
        sunatSolHealth: 'OK',
        availableVaultCodes: ['SUNAT_SOL'],
      }),
    ]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    for (const col of [
      'Dígito,RUC,Razón Social',
      'Estado Clave SOL',
      "'=CMD",
      "'+INJECTION",
      "'@ADMIN",
      "'-VIP",
    ]) {
      expect(csv).toContain(col);
    }
    for (const forbidden of ['password', 'secret', 'moddatos']) {
      expect(csv.toLowerCase()).not.toContain(forbidden);
    }
  });

  it('opera mejoras de CreateClientModal: bloqueo En Trámite, Natural/Jurídica, autocompletado DNI y Guardar y Abrir 360°', async () => {
    const rucNat = mkRuc('1040123456');
    const rucJur = mkRuc('2060123456');
    const onSubmit = vi.fn(async () => true);
    const user = userEvent.setup();

    render(
      <CreateClientModal
        isOffline={false}
        busy={false}
        errorMessage={null}
        assignableUsers={[{ id: 'u-cpa', fullName: 'Carlos Contador', role: 'OPERATIONAL_ADMIN' }]}
        availableTags={['OMNILIFE', 'VIP']}
        onSubmit={onSubmit}
        onCancel={noop}
      />,
    );

    await user.click(screen.getByTestId('create-client-entramite-checkbox'));
    expect(screen.getByTestId('create-client-status-select')).toBeDisabled();
    expect(screen.getByTestId('create-client-status-select')).toHaveValue('EN_TRAMITE');
    expect(screen.getByTestId('create-client-status-locked-hint')).toBeInTheDocument();
    await user.click(screen.getByTestId('create-client-entramite-checkbox'));

    await user.type(screen.getByTestId('create-client-ruc-input'), rucJur);
    expect(screen.getByTestId('create-client-ruc-status')).toHaveTextContent(
      `RUC válido · Dígito ${rucJur[10]} · Persona Jurídica`,
    );

    await user.clear(screen.getByTestId('create-client-ruc-input'));
    await user.type(screen.getByTestId('create-client-ruc-input'), rucNat);
    expect(screen.getByTestId('create-client-ruc-status')).toHaveTextContent(
      `RUC válido · Dígito ${rucNat[10]} · Persona Natural`,
    );
    expect(screen.getByTestId('create-client-dni-input')).toHaveValue('40123456');

    await user.clear(screen.getByTestId('create-client-dni-input'));
    await user.type(screen.getByTestId('create-client-dni-input'), '99887766');
    const quickDniBtn = screen.getByTestId('create-client-use-ruc-dni-btn');
    expect(quickDniBtn).toHaveTextContent('Usar DNI 40123456');
    await user.click(quickDniBtn);
    expect(screen.getByTestId('create-client-dni-input')).toHaveValue('40123456');

    await user.type(screen.getByTestId('create-client-razon-input'), 'QUISPE LOPEZ JUAN');
    await user.selectOptions(screen.getByTestId('create-client-responsible-select'), 'u-cpa');
    await user.type(screen.getByTestId('create-client-tag-input'), 'OMNILIFE');
    await user.click(screen.getByTestId('create-client-save-open-360-btn'));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          ruc: rucNat,
          dniTitular: '40123456',
          razonSocial: 'QUISPE LOPEZ JUAN',
        }),
        undefined,
        { assignedUserId: 'u-cpa', initialTag: 'OMNILIFE', open360AfterSave: true },
      ),
    );

    cleanup();
    const onOpenClient360 = vi.fn();
    render(
      <DailyBoardCoordinator
        currentUser={BOSS}
        isContingencyOffline={false}
        bridge={createDesktopBridge({
          createClient: vi.fn(async (input) => ({
            ...buildFallbackCreatedClient(input),
            id: 'cli-open-360',
          })),
        })}
        onLaunchClientPortal={noop}
        onOpenClient360={onOpenClient360}
        onNavigateToImporter={noop}
      />,
    );
    await user.click(screen.getByTestId('board-register-first-client-btn'));
    await user.type(screen.getByTestId('create-client-ruc-input'), rucJur);
    await user.type(screen.getByTestId('create-client-razon-input'), 'APERTURA DIRECTA SAC');
    await user.click(screen.getByTestId('create-client-save-open-360-btn'));
    await waitFor(() =>
      expect(onOpenClient360).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'cli-open-360', ruc: rucJur }),
      ),
    );
  });
});
