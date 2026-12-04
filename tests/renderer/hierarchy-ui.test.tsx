// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppShellCoordinator } from '../../apps/desktop/src/renderer/features/shell/AppShellCoordinator';
import { useActivePopoverStore } from '../../apps/desktop/src/renderer/hooks/useActivePopoverStore';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useModalDraftStore } from '../../apps/desktop/src/renderer/hooks/useModalDraftStore';
import { useWorkspaceStore } from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../apps/desktop/src/renderer/services/contingency-guard';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';
import {
  createHierarchyBridge,
  EMPTY_EXECUTIVE_REPORT,
  EMPTY_SEMAPHORE_KPI,
  HierarchyBridgeError,
} from '../../apps/desktop/src/renderer/services/hierarchy-bridge';
import {
  FINDING_ABIERTO,
  FINDING_ESCALADO,
  H_CLIENTS,
  mkBootstrap,
  mkUser,
  ORDER_CRITICA,
  PASS_PENDING,
  TEAM_USERS,
} from './hierarchy-test-fixtures';

const kpi80 = { ...EMPTY_SEMAPHORE_KPI, total: 10, presentado: 8, completionPercent: 80 };
const EXEC_REPORT_MOCK = {
  ...EMPTY_EXECUTIVE_REPORT,
  globalSemaphore: kpi80,
  byWorker: [{ userId: 'u-worker', fullName: 'Ana Trabajadora', summary: kpi80 }],
  byDigit: [{ digit: 1, summary: kpi80 }],
  pendingTempPassesCount: 1,
  escalatedFindingsCount: 1,
  enTramiteAlerts: [
    {
      clientId: 'c-tramite',
      razonSocial: 'CONSTRUCTORA NUEVA EIRL',
      dniTitular: '40001122',
      regimen: 'RMT' as const,
      referenceDate: '2026-10-15',
      ageDays: 46,
      thresholdDays: 30,
    },
  ],
};

describe('F3-S4 Pantalla 6 Centro Jerarquico Adaptativo (6A/6B/6C), RBAC y Occlusion', () => {
  beforeEach(() => {
    useActivePopoverStore.getState().closePopover();
    useModalDraftStore.getState().clearAllDrafts();
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.getState().setTransportMode('LOCAL_SERVER');
    useWorkspaceStore.getState().resetWorkspaceState();
    useWorkspaceStore.getState().setClients(H_CLIENTS);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    useActivePopoverStore.getState().closePopover();
    useModalDraftStore.getState().clearAllDrafts();
    cleanup();
  });

  it('Vista 6A (ACCOUNTANT_WORKER): acusa lectura, completa con evidencia, crea hallazgo y oculta controles CPA/Jefe', async () => {
    const user = userEvent.setup();
    const activePass = {
      ...PASS_PENDING,
      id: 'pass-active-w',
      status: 'APROBADO' as const,
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    };
    const acknowledgeDirectOrder = vi
      .fn()
      .mockResolvedValue({ ...ORDER_CRITICA, status: 'LEIDA', ackedAt: '2026-11-30T16:00:00Z' });
    const completeDirectOrder = vi.fn().mockResolvedValue({
      ...ORDER_CRITICA,
      status: 'COMPLETADA',
      ackedAt: '2026-11-30T16:00:00Z',
    });
    const createFinding = vi.fn().mockResolvedValue({ ...FINDING_ABIERTO, id: 'fnd-new' });
    const hBridge = createHierarchyBridge({
      listDirectOrders: vi.fn().mockResolvedValue([ORDER_CRITICA]),
      listFindings: vi.fn().mockResolvedValue([FINDING_ABIERTO]),
      listTempPasses: vi.fn().mockResolvedValue([activePass]),
      listClientDownloads: vi.fn().mockResolvedValue([
        {
          id: 'dl-spot',
          clientId: H_CLIENTS[0]!.id,
          portalCode: 'DETRACCIONES_BN',
          periodYm: '2026-11',
          fileName: 'Constancia_SPOT.pdf',
          relativePath: '2026\\11-Noviembre\\Constancia_SPOT.pdf',
          fullPath: 'C:\\Estudio\\Constancia_SPOT.pdf',
          fileSizeBytes: 1024,
          sha256: 'a'.repeat(64),
          downloadedBy: 'u-worker',
          downloadedAt: '2026-11-30T15:50:00Z',
        },
      ]),
      acknowledgeDirectOrder,
      completeDirectOrder,
      createFinding,
    });

    useAuthSessionStore.getState().setSessionUser(mkUser('u-worker', 'ana', 'ACCOUNTANT_WORKER'));
    useAuthSessionStore.getState().setActiveRoute('hierarchy');

    render(
      <AppShellCoordinator
        bridge={createDesktopBridge()}
        bootstrap={mkBootstrap()}
        hierarchyBridge={hBridge}
      />,
    );

    expect(await screen.findByTestId('hierarchy-worker-view')).toBeInTheDocument();
    expect(screen.getByTestId('worker-pass-countdown-pass-active-w')).toBeInTheDocument();
    expect(screen.queryByTestId('hierarchy-pass-approve-15m')).toBeNull();
    expect(screen.queryByTestId('hierarchy-pass-revoke-btn')).toBeNull();
    expect(screen.queryByTestId('hierarchy-triage-escalate-btn')).toBeNull();
    expect(screen.queryByTestId('hierarchy-boss-emit-order-btn')).toBeNull();

    await user.click(screen.getByTestId('hierarchy-worker-ack-order-btn'));
    expect(acknowledgeDirectOrder).toHaveBeenCalledWith(ORDER_CRITICA.id, false);

    await user.click(screen.getByTestId('hierarchy-worker-complete-open-btn'));
    await screen.findByTestId('worker-order-download-select');
    await user.click(screen.getByTestId('worker-order-complete-submit-btn'));
    expect(completeDirectOrder).toHaveBeenCalledWith(
      ORDER_CRITICA.id,
      expect.objectContaining({ downloadId: 'dl-spot' }),
    );

    await user.type(screen.getByTestId('worker-finding-title-input'), 'Observacion Detraccion');
    await user.type(
      screen.getByTestId('worker-finding-desc-input'),
      'Cuenta BN sin saldo disponible',
    );
    await user.click(screen.getByTestId('hierarchy-worker-create-finding-btn'));
    expect(createFinding).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Observacion Detraccion' }),
    );
    cleanup();

    useAuthSessionStore
      .getState()
      .setSessionUser(mkUser('u-rem', 'remoto', 'TRUSTED_REMOTE_ADMIN'));
    useAuthSessionStore.getState().setActiveRoute('hierarchy');
    render(
      <AppShellCoordinator
        bridge={createDesktopBridge()}
        bootstrap={mkBootstrap()}
        hierarchyBridge={createHierarchyBridge()}
      />,
    );
    expect(await screen.findByTestId('hierarchy-worker-view')).toBeInTheDocument();
    expect(screen.queryByTestId('hierarchy-triage-escalate-btn')).toBeNull();
    expect(screen.queryByTestId('hierarchy-boss-emit-order-btn')).toBeNull();
  });

  it('Vista 6B (OPERATIONAL_ADMIN): aprueba/revoca pase 1-clic, maneja 409, escala filtrado y asigna OMNILIFE con occlusion', async () => {
    const user = userEvent.setup();
    const setPortalOverlayState = vi.fn().mockResolvedValue(undefined);
    const resolveTempPass = vi.fn().mockResolvedValueOnce({
      ...PASS_PENDING,
      status: 'APROBADO',
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
    });
    const revokeTempPass = vi
      .fn()
      .mockRejectedValueOnce(new HierarchyBridgeError('Ya resuelto', 409));
    const escalateFindingToBoss = vi.fn().mockResolvedValue(FINDING_ESCALADO);
    const assignClientsBulk = vi.fn().mockResolvedValue({
      assignedCount: 1,
      userId: 'u-worker',
      assignmentRole: 'PRIMARY_ACCOUNTANT',
    });

    const hBridge = createHierarchyBridge({
      listTempPasses: vi.fn().mockResolvedValue([PASS_PENDING]),
      listFindings: vi.fn().mockResolvedValue([FINDING_ABIERTO]),
      listDirectOrders: vi.fn().mockResolvedValue([]),
      getExecutiveReport: vi.fn().mockResolvedValue(EXEC_REPORT_MOCK),
      listTeamUsers: vi.fn().mockResolvedValue(TEAM_USERS),
      resolveTempPass,
      revokeTempPass,
      escalateFindingToBoss,
      assignClientsBulk,
    });

    useAuthSessionStore.getState().setSessionUser(mkUser('u-cpa', 'cpa', 'OPERATIONAL_ADMIN'));
    useAuthSessionStore.getState().setActiveRoute('hierarchy');

    render(
      <AppShellCoordinator
        bridge={createDesktopBridge({ setPortalOverlayState })}
        bootstrap={mkBootstrap()}
        hierarchyBridge={hBridge}
      />,
    );

    expect(await screen.findByTestId('hierarchy-pass-approve-15m')).toBeInTheDocument();
    expect(screen.queryByTestId('hierarchy-boss-emit-order-btn')).toBeNull();
    expect(screen.queryByTestId('boss-final-decisions-panel')).toBeNull();

    await user.click(screen.getByTestId('hierarchy-pass-approve-15m'));
    expect(resolveTempPass).toHaveBeenCalledWith({
      passId: PASS_PENDING.id,
      decision: 'APROBADO',
      durationPreset: '15_MIN',
    });

    await user.click(screen.getByTestId('hierarchy-pass-revoke-btn'));
    expect(await screen.findByTestId('hierarchy-pass-conflict-notice')).toHaveTextContent(
      'Pase ya gestionado',
    );

    await user.click(screen.getByTestId('hierarchy-triage-escalate-btn'));
    expect(screen.getByTestId('hierarchy-triage-validation-error')).toBeInTheDocument();
    expect(escalateFindingToBoss).not.toHaveBeenCalled();

    await user.type(
      screen.getByTestId('hierarchy-triage-note-input'),
      'Requiere aprobacion de gerencia por monto.',
    );
    await user.click(screen.getByTestId('hierarchy-triage-escalate-btn'));
    expect(escalateFindingToBoss).toHaveBeenCalledWith(
      FINDING_ABIERTO.id,
      'Requiere aprobacion de gerencia por monto.',
    );

    await user.click(screen.getByTestId('hierarchy-open-bulk-assign-btn'));
    const modal = await screen.findByTestId('hierarchy-bulk-assign-modal');
    expect(setPortalOverlayState).toHaveBeenCalledWith({
      occluded: true,
      reason: 'hierarchy-bulk-assign',
    });
    const tagInput = within(modal).getByTestId('bulk-assign-tag-input');
    await user.clear(tagInput);
    await user.type(tagInput, 'OMNILIFE');
    expect(within(modal).getByTestId('bulk-assign-preview-count')).toHaveTextContent(
      '1 empresa(s) seleccionada(s)',
    );
    await user.click(within(modal).getByTestId('hierarchy-bulk-assign-submit-btn'));
    expect(assignClientsBulk).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u-worker', clientIds: [H_CLIENTS[0]!.id] }),
    );
    fireEvent.keyDown(window, { key: 'Escape' });
  });

  it('Vista 6C (SUPERADMIN), TECH_SUPPORT bloqueado y guards en Modo Contingencia OFFLINE', async () => {
    const user = userEvent.setup();
    const setPortalOverlayState = vi.fn().mockResolvedValue(undefined);
    const decideEscalatedFinding = vi
      .fn()
      .mockResolvedValue({ ...FINDING_ESCALADO, status: 'CERRADO' });
    const issueDirectOrder = vi
      .fn()
      .mockResolvedValue({ ...ORDER_CRITICA, id: 'ord-new', title: 'Rectificar PDT 621' });
    const hBridge = createHierarchyBridge({
      listFindings: vi.fn().mockResolvedValue([FINDING_ABIERTO, FINDING_ESCALADO]),
      listDirectOrders: vi.fn().mockResolvedValue([ORDER_CRITICA]),
      listTempPasses: vi.fn().mockResolvedValue([PASS_PENDING]),
      getExecutiveReport: vi.fn().mockResolvedValue(EXEC_REPORT_MOCK),
      listTeamUsers: vi.fn().mockResolvedValue(TEAM_USERS),
      decideEscalatedFinding,
      issueDirectOrder,
    });

    useAuthSessionStore.getState().setSessionUser(mkUser('u-boss', 'jefe', 'SUPERADMIN'));
    useAuthSessionStore.getState().setActiveRoute('hierarchy');

    render(
      <AppShellCoordinator
        bridge={createDesktopBridge({ setPortalOverlayState })}
        bootstrap={mkBootstrap()}
        hierarchyBridge={hBridge}
      />,
    );

    const decisionsPanel = await screen.findByTestId('boss-final-decisions-panel');
    expect(
      within(decisionsPanel).getByTestId(`boss-escalated-card-${FINDING_ESCALADO.id}`),
    ).toBeInTheDocument();
    expect(
      within(decisionsPanel).queryByTestId(`boss-escalated-card-${FINDING_ABIERTO.id}`),
    ).toBeNull();
    expect(decisionsPanel).toHaveTextContent('Requiere autorizacion de gerencia');
    expect(screen.getByText(/CONSTRUCTORA NUEVA EIRL/i)).toBeInTheDocument();

    await user.type(
      screen.getByTestId(`boss-decision-input-${FINDING_ESCALADO.id}`),
      'Aprobado presentar recurso',
    );
    await user.click(screen.getByTestId('hierarchy-boss-decide-btn'));
    expect(decideEscalatedFinding).toHaveBeenCalledWith(FINDING_ESCALADO.id, {
      resolutionSummary: 'Aprobado presentar recurso',
      finalStatus: 'CERRADO',
    });

    await user.click(screen.getByTestId('hierarchy-boss-emit-order-btn'));
    const emitModal = await screen.findByTestId('hierarchy-emit-order-modal');
    expect(setPortalOverlayState).toHaveBeenCalledWith({
      occluded: true,
      reason: 'hierarchy-emit-order',
    });
    await user.type(within(emitModal).getByTestId('emit-order-title-input'), 'Rectificar PDT 621');
    await user.type(
      within(emitModal).getByTestId('emit-order-instructions-input'),
      'Subir constancia rectificatoria',
    );
    await user.click(within(emitModal).getByTestId('hierarchy-emit-order-submit-btn'));
    expect(issueDirectOrder).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Rectificar PDT 621', assignedTo: 'u-worker' }),
    );

    act(() => useAuthSessionStore.getState().setTransportMode('OFFLINE'));
    const emitBtn = screen.getByTestId('hierarchy-boss-emit-order-btn');
    expect(emitBtn).toBeDisabled();
    expect(emitBtn).toHaveAttribute('title', OFFLINE_READONLY_TOOLTIP);
    expect(screen.getByTestId('hierarchy-open-bulk-assign-btn')).toBeDisabled();
    cleanup();

    useAuthSessionStore.getState().setSessionUser(mkUser('u-tech', 'tech', 'TECH_SUPPORT'));
    useAuthSessionStore.getState().setActiveRoute('hierarchy');
    render(
      <AppShellCoordinator
        bridge={createDesktopBridge()}
        bootstrap={mkBootstrap()}
        hierarchyBridge={createHierarchyBridge()}
      />,
    );
    expect(await screen.findByTestId('hierarchy-access-denied')).toBeInTheDocument();
  });

  it('muestra estados vacios 0-9/En Tramite, boton en Ordenes Emitidas, aviso sin equipo y datetime-local Peru -05:00 (UAT-05A)', async () => {
    const user = userEvent.setup();
    const emptyBossReport = {
      ...EMPTY_EXECUTIVE_REPORT,
      byDigit: [],
      enTramiteAlerts: [],
    };
    const issueDirectOrder = vi.fn().mockResolvedValue({
      ...ORDER_CRITICA,
      id: 'ord-lima',
      title: 'Presentar SIRE',
    });

    // Escenario A: estudio sin trabajadores/supervisores activos (solo Jefe)
    const hNoTeam = createHierarchyBridge({
      listFindings: vi.fn().mockResolvedValue([]),
      listDirectOrders: vi.fn().mockResolvedValue([]),
      listTempPasses: vi.fn().mockResolvedValue([]),
      getExecutiveReport: vi.fn().mockResolvedValue(emptyBossReport),
      listTeamUsers: vi.fn().mockResolvedValue([TEAM_USERS[2]!]),
    });

    useAuthSessionStore.getState().setSessionUser(mkUser('u-boss', 'jefe', 'SUPERADMIN'));
    useAuthSessionStore.getState().setActiveRoute('hierarchy');

    render(
      <AppShellCoordinator
        bridge={createDesktopBridge()}
        bootstrap={mkBootstrap()}
        hierarchyBridge={hNoTeam}
      />,
    );

    expect(await screen.findByTestId('boss-digit-empty-state')).toHaveTextContent(
      'Aún no hay campañas ni empresas activas asignadas',
    );
    expect(screen.getByTestId('boss-tramite-empty-state')).toHaveTextContent(
      'Sin empresas En Trámite',
    );

    await user.click(screen.getByRole('tab', { name: /Órdenes Emitidas/i }));
    expect(await screen.findByTestId('hierarchy-orders-empty-state')).toBeInTheDocument();
    await user.click(screen.getByTestId('hierarchy-orders-emit-btn'));
    const noTeamModal = await screen.findByTestId('hierarchy-emit-order-modal');
    expect(within(noTeamModal).getByTestId('emit-order-no-recipients-alert')).toHaveTextContent(
      'Administración → Usuarios y Roles',
    );
    expect(within(noTeamModal).getByTestId('hierarchy-emit-order-submit-btn')).toBeDisabled();
    cleanup();

    // Escenario B: equipo registrado + conversion deterministica datetime-local -> -05:00
    const hWithTeam = createHierarchyBridge({
      listFindings: vi.fn().mockResolvedValue([]),
      listDirectOrders: vi.fn().mockResolvedValue([]),
      listTempPasses: vi.fn().mockResolvedValue([]),
      getExecutiveReport: vi.fn().mockResolvedValue(emptyBossReport),
      listTeamUsers: vi.fn().mockResolvedValue(TEAM_USERS),
      issueDirectOrder,
    });
    render(
      <AppShellCoordinator
        bridge={createDesktopBridge()}
        bootstrap={mkBootstrap()}
        hierarchyBridge={hWithTeam}
      />,
    );
    await screen.findByTestId('hierarchy-boss-dashboard');
    await user.click(screen.getByTestId('hierarchy-boss-emit-order-btn'));
    const modal = await screen.findByTestId('hierarchy-emit-order-modal');
    fireEvent.change(within(modal).getByTestId('emit-order-due-input'), {
      target: { value: '2026-12-05T18:00' },
    });
    await user.type(within(modal).getByTestId('emit-order-title-input'), 'Presentar SIRE');
    await user.type(
      within(modal).getByTestId('emit-order-instructions-input'),
      'Validar propuesta de compras y ventas',
    );
    await user.click(within(modal).getByTestId('hierarchy-emit-order-submit-btn'));
    expect(issueDirectOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        assignedTo: 'u-worker',
        dueAt: '2026-12-05T18:00:00-05:00',
        title: 'Presentar SIRE',
      }),
    );
  });
});
