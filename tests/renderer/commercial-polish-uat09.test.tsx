// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeRucCheckDigit, type DirectOrderDto, type UserRole } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { InfoTip } from '../../apps/desktop/src/renderer/components/InfoTip';
import { ToastViewport } from '../../apps/desktop/src/renderer/components/ToastViewport';
import { RestoreCcbakModal } from '../../apps/desktop/src/renderer/features/admin/RestoreCcbakModal';
import { TripleBackupPanel } from '../../apps/desktop/src/renderer/features/admin/TripleBackupPanel';
import { UserInspectorEditModal } from '../../apps/desktop/src/renderer/features/admin/UserInspectorEditModal';
import { AssignRucModal } from '../../apps/desktop/src/renderer/features/board-0-9/AssignRucModal';
import { BoardFiltersBar } from '../../apps/desktop/src/renderer/features/board-0-9/BoardFiltersBar';
import { ClientRowActions } from '../../apps/desktop/src/renderer/features/board-0-9/ClientRowActions';
import { CreateClientModal } from '../../apps/desktop/src/renderer/features/board-0-9/CreateClientModal';
import { useBoardActions } from '../../apps/desktop/src/renderer/features/board-0-9/useBoardActions';
import { CampaignsBoardCoordinator } from '../../apps/desktop/src/renderer/features/campaigns/CampaignsBoardCoordinator';
import { CreateCampaignModal } from '../../apps/desktop/src/renderer/features/campaigns/CreateCampaignModal';
import { useCampaignsBoardController } from '../../apps/desktop/src/renderer/features/campaigns/useCampaignsBoardController';
import { ClientDrawer360Coordinator } from '../../apps/desktop/src/renderer/features/clients/ClientDrawer360Coordinator';
import { TabVaultEntries } from '../../apps/desktop/src/renderer/features/clients/TabVaultEntries';
import { EmitDirectOrderModal } from '../../apps/desktop/src/renderer/features/hierarchy/EmitDirectOrderModal';
import { HierarchyHubCoordinator } from '../../apps/desktop/src/renderer/features/hierarchy/HierarchyHubCoordinator';
import { useHierarchyHubController } from '../../apps/desktop/src/renderer/features/hierarchy/useHierarchyHubController';
import { AppShellCoordinator } from '../../apps/desktop/src/renderer/features/shell/AppShellCoordinator';
import { useActivePopoverStore } from '../../apps/desktop/src/renderer/hooks/useActivePopoverStore';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useModalDraftStore } from '../../apps/desktop/src/renderer/hooks/useModalDraftStore';
import { useToastStore } from '../../apps/desktop/src/renderer/hooks/useToastStore';
import { mapClientRowToBoardItem } from '../../apps/desktop/src/renderer/hooks/useWorkspaceLoader';
import { useWorkspaceStore } from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';
import {
  buildFallbackBootstrap,
  buildFallbackCreatedClient,
} from '../../apps/desktop/src/renderer/services/desktop-bridge-fallbacks';
import { createHierarchyBridge } from '../../apps/desktop/src/renderer/services/hierarchy-bridge';
import { createOperationsBridge } from '../../apps/desktop/src/renderer/services/operations-bridge';

const mkRuc = (b: string) => `${b}${computeRucCheckDigit(b)}`;
const mkUser = (role: UserRole): AuthUserProfile => ({
  id: '00000000-0000-4000-8000-000000000001',
  username: 'jefe_demo',
  fullName: 'Jefe Estudio',
  role,
  canViewSecretsDirect: true,
  secretScope: 'GLOBAL',
  offlineCachePolicy: 'FULL_READONLY',
});
const BOSS = mkUser('SUPERADMIN');
const WORKER = mkUser('ACCOUNTANT_WORKER');
const DEMO_INPUT = {
  ruc: mkRuc('2010007097'),
  razonSocial: 'COMERCIAL ANDINA SAC',
  regimen: 'RMT' as const,
  plameMode: 'PLAME_AFP' as const,
  esPrico: false,
  sireAfecto: true,
  lifecycleStatus: 'ACTIVO' as const,
  posibleRetorno: false,
};
const CLIENT = mapClientRowToBoardItem(buildFallbackCreatedClient(DEMO_INPUT));
const ISO = '2026-12-02T16:00:00Z';
const MOCK_ORDER: DirectOrderDto = {
  id: 'o1',
  issuedBy: 'u1',
  issuerFullName: 'Jefe',
  assignedTo: 'u2',
  assigneeFullName: 'Ana',
  clientId: null,
  clientRuc: null,
  clientRazonSocial: null,
  title: 'Orden',
  instructions: 'PDF',
  priority: 'URGENTE',
  status: 'EMITIDA',
  dueAt: null,
  ackedAt: null,
  completedAt: null,
  evidenceNote: null,
  evidenceDownloadId: null,
  evidenceFileName: null,
  evidenceRelativePath: null,
  createdAt: ISO,
  updatedAt: ISO,
  syncSeq: 1,
};
const noop = () => undefined;
const asyncNoop = async () => undefined;
const byIds = (s: string) => s.split(',');
const lastToast = () => useToastStore.getState().toasts.at(-1)?.title;

describe('UAT-09B Pulido Comercial: InfoTip, Guías, Toasts y Micro-Animaciones CSS', () => {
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
    vi.useRealTimers();
    cleanup();
    vi.restoreAllMocks();
  });

  it('InfoTip abre por clic, cierra con Esc/clic fuera, sin blue-* y soporta nativeTitleOnly', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <div>
        <span data-testid="outside">Zona externa</span>
        <InfoTip testId="demo-tip" label="Ayuda demo" content="Explicación contable clara." />
        <InfoTip testId="native-tip" label="Nativo" content="Texto nativo" nativeTitleOnly />
      </div>,
    );
    expect(/\b(?:bg|text|border|ring|from|to|via)-blue-/.test(container.innerHTML)).toBe(false);
    const btn = screen.getByTestId('demo-tip');
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    await user.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('tooltip')).toHaveTextContent('Explicación contable clara.');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    await user.click(btn);
    fireEvent.pointerDown(screen.getByTestId('outside'));
    expect(screen.queryByRole('tooltip')).toBeNull();
    const nat = screen.getByTestId('native-tip');
    expect(nat).toHaveAttribute('title', 'Texto nativo');
    await user.click(nat);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('renderiza guías contextuales e InfoTips en Tablero 0-9, Campañas, Jerarquía y Triple Respaldo', async () => {
    const user = userEvent.setup();
    const filters = { ...useWorkspaceStore.getState().filters, activeTab: 'SUSPENDIDOS' as const };
    render(
      <div>
        <BoardFiltersBar
          userRole="SUPERADMIN"
          filters={filters}
          tabCounts={{ ACTIVOS: 1, EN_TRAMITE: 0, RENTA_4TA: 0, SUSPENDIDOS: 1 }}
          availableTags={['VIP']}
          availableResponsibles={[]}
          canCreateClient
          onOpenCreateClient={noop}
          onPatchFilters={noop}
          onResetFilters={noop}
        />
        <ClientRowActions
          client={CLIENT}
          userRole="SUPERADMIN"
          isContingencyOffline={false}
          onLaunchPortal={noop}
          onOpenClient360={noop}
          onReportRejectedKey={noop}
        />
        <CampaignsBoardCoordinator currentUser={BOSS} isContingencyOffline={false} />
        <HierarchyHubCoordinator
          currentUser={WORKER}
          isContingencyOffline={false}
          hierarchyBridge={createHierarchyBridge()}
        />
        <TripleBackupPanel
          userRole="SUPERADMIN"
          nodeRole="SERVER_MAIN"
          isContingencyOffline={false}
          retentionLimit={14}
          history={[]}
          usbDevices={[]}
          driveStatus={null}
          canManageUsbAndRestore
          onCreateLocalBackup={asyncNoop}
          onRegisterUsb={asyncNoop}
          onRevokeUsb={asyncNoop}
          onStartDriveAuth={asyncNoop}
          onUploadDrive={asyncNoop}
          onRestoreCcbak={vi.fn()}
        />
      </div>,
    );
    expect(await screen.findByTestId('campaigns-infotip-semaphore')).toBeInTheDocument();
    for (const id of byIds(
      'board-infotip-only-mine,board-infotip-view-mode,board-infotip-posible-retorno',
    )) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    expect(screen.getByTestId(`client-launch-btn-${CLIENT.ruc}`)).toHaveAttribute(
      'title',
      expect.stringContaining('sin mostrar la clave'),
    );
    expect(screen.getByTestId(`client-360-btn-${CLIENT.ruc}`)).toHaveAttribute(
      'title',
      expect.stringContaining('bóveda cifrada'),
    );
    expect(screen.getByTestId('hierarchy-flow-guide')).toHaveTextContent(
      'Trabajador reporta → Contador Principal revisa/escala → Jefe decide',
    );
    expect(screen.getByTestId('backups-header-guide')).toHaveTextContent(
      'Triple Respaldo Cifrado (.ccbak)',
    );
    await user.click(screen.getByTestId('backups-infotip-ccbak'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Hoja de Resguardo física de 256 bits');
  });

  it('useToastStore limita a 3, auto-cierra a 3500 ms, cierra con × y protege WebContentsView + PortalToolsRail en workspace', () => {
    vi.useFakeTimers();
    const { rerender } = render(<ToastViewport portalWorkspaceVisible={false} />);
    const vp = screen.getByTestId('toast-viewport');
    expect(vp).toHaveAttribute('data-position', 'bottom-right');
    expect(vp).toHaveClass('bottom-4', 'right-4');
    rerender(<ToastViewport portalWorkspaceVisible />);
    expect(vp).toHaveAttribute('data-position', 'top-bar');
    expect(vp).toHaveClass('top-2', 'right-4');
    act(() => {
      for (const t of ['info', 'success', 'warning', 'error'] as const) {
        useToastStore.getState().pushToast({ tone: t, title: `Toast ${t}` });
      }
    });
    expect(screen.getAllByRole('status')).toHaveLength(3);
    expect(screen.queryByText('Toast info')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Cerrar notificación' })[0]!);
    expect(screen.getAllByRole('status')).toHaveLength(2);
    act(() => vi.advanceTimersByTime(3500));
    expect(screen.queryAllByRole('status')).toHaveLength(0);
    vi.useRealTimers();
    cleanup();

    useAuthSessionStore.getState().setSessionUser(BOSS);
    useAuthSessionStore.getState().setActiveRoute('workspace');
    useWorkspaceStore.getState().openPortalTab({
      clientId: CLIENT.id,
      ruc: CLIENT.ruc,
      razonSocial: CLIENT.razonSocial,
      ultimoDigito: 0,
      portalCode: 'SUNAT_SOL_BUZON',
    });
    render(
      <AppShellCoordinator
        bridge={createDesktopBridge()}
        bootstrap={buildFallbackBootstrap({
          isConfigured: true,
          nodeRole: 'SERVER_MAIN',
          serverState: 'RUNNING',
        })}
      />,
    );
    expect(screen.getByTestId('toast-viewport')).toHaveAttribute('data-position', 'top-bar');
    expect(screen.getByTestId('portal-rail-guide')).toHaveTextContent('sesión aislada');
    const stage = screen.getByTestId('shell-route-stage');
    for (const c of byIds('animate-view-enter,flex,h-full,min-h-0,flex-1,flex-col'))
      expect(stage).toHaveClass(c);
  });

  it('dispara Toasts reales en Tablero 0-9, Bóveda 360°, Campañas y Centro Jerárquico', async () => {
    useWorkspaceStore.getState().setClients([CLIENT]);
    const bridge = createDesktopBridge();
    const { result: board } = renderHook(() =>
      useBoardActions({ userRole: 'SUPERADMIN', periodYm: '2026-12', clients: [CLIENT], bridge }),
    );
    await act(async () => {
      await board.current.submitCreateClient(DEMO_INPUT);
    });
    expect(lastToast()).toBe('Contribuyente registrado');

    const opBridge = createOperationsBridge();
    const { result: cmp } = renderHook(() =>
      useCampaignsBoardController({ currentUser: BOSS, providedBridge: opBridge }),
    );
    await act(async () => {
      await cmp.current.createCampaignConfirm({
        name: 'PDT 621 Dic',
        campaignType: 'PDT_621_SIRE',
        periodYm: '2026-12',
        scheduleType: 'GENERAL',
      });
    });
    expect(lastToast()).toBe('Campaña generada');

    const hierBridge = createHierarchyBridge({
      issueDirectOrder: vi.fn(async (i) => ({ ...MOCK_ORDER, title: i.title })),
    });
    const { result: hier } = renderHook(() =>
      useHierarchyHubController({ currentUser: BOSS, providedBridge: hierBridge }),
    );
    await act(async () => {
      await hier.current.confirmEmitOrder({
        assignedTo: 'u2',
        title: 'Presentar PDT 621',
        instructions: 'Adjuntar constancia PDF hoy.',
        priority: 'URGENTE',
      });
    });
    expect(lastToast()).toBe('Orden directa emitida');

    render(
      <TabVaultEntries
        bridge={bridge}
        clientId={CLIENT.id}
        entries={[]}
        currentUser={BOSS}
        isAssignedClient
        tempPassesByVaultEntryId={{}}
        isContingencyOffline={false}
        onLaunchBlind={noop}
        onPassSubmitted={noop}
        onPassExpired={noop}
      />,
    );
    fireEvent.click(screen.getByTestId('vault-add-entry-btn'));
    expect(screen.getByTestId('vault-entry-form-modal')).toHaveClass('animate-modal-enter');
    fireEvent.change(screen.getByTestId('vault-form-username'), { target: { value: 'USU1' } });
    fireEvent.change(screen.getByTestId('vault-form-secret'), { target: { value: 'Clave1' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('vault-form-submit'));
    });
    expect(lastToast()).toBe('Credencial guardada en bóveda');
  });

  it('define @keyframes/prefers-reduced-motion en index.css y aplica clases de transición en modales y drawer', () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), 'apps/desktop/src/renderer/styles/index.css'),
      'utf8',
    );
    for (const k of ['view', 'modal', 'drawer', 'toast']) {
      expect(css).toContain(`@keyframes cc-${k}-enter`);
      expect(css).toContain(`.animate-${k}-enter`);
    }
    expect(css).toContain('.cc-btn-press');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    useWorkspaceStore.getState().setClients([CLIENT]);
    const mBase = { busy: false, isContingencyOffline: false, isOffline: false, onCancel: noop };
    render(
      <div>
        <ClientDrawer360Coordinator
          bridge={createDesktopBridge()}
          clientId={CLIENT.id}
          currentUser={BOSS}
          isContingencyOffline={false}
          onClose={noop}
          onLaunchPortal={noop}
        />
        <CreateClientModal {...mBase} errorMessage={null} onSubmit={asyncNoop} />
        <AssignRucModal {...mBase} client={CLIENT} errorMessage={null} onSubmit={asyncNoop} />
        <CreateCampaignModal {...mBase} periodYm="2026-12" onConfirm={noop} />
        <EmitDirectOrderModal {...mBase} users={[]} clients={[]} onConfirm={asyncNoop} />
        <RestoreCcbakModal {...mBase} onConfirm={noop} />
        <UserInspectorEditModal
          user={{ ...WORKER, isActive: true, pinLocked: false }}
          currentUserId="boss-1"
          activeSuperadminCount={1}
          isContingencyOffline={false}
          onClose={noop}
          onSave={asyncNoop}
          onUnlockPin={asyncNoop}
        />
      </div>,
    );
    expect(screen.getByTestId('client-360-drawer')).toHaveClass('animate-drawer-enter');
    for (const tid of byIds(
      'board-create-client-modal,board-assign-ruc-modal,campaigns-create-modal,hierarchy-emit-order-modal',
    )) {
      expect(screen.getByTestId(tid)).toHaveClass('animate-modal-enter');
    }
    for (const tid of ['admin-restore-modal', 'admin-user-inspector-modal']) {
      expect(screen.getByTestId(tid).querySelector('form')).toHaveClass('animate-modal-enter');
    }
  });
});
