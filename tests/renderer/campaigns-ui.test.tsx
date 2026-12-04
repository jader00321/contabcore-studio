// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SEMAPHORE_STATUSES, type CampaignItemDto, type SemaphoreStatus } from '@contabcore/shared';
import { SemaphoreBadge } from '../../apps/desktop/src/renderer/features/campaigns/SemaphoreBadge';
import { AppShellCoordinator } from '../../apps/desktop/src/renderer/features/shell/AppShellCoordinator';
import { useActivePopoverStore } from '../../apps/desktop/src/renderer/hooks/useActivePopoverStore';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useModalDraftStore } from '../../apps/desktop/src/renderer/hooks/useModalDraftStore';
import { useWorkspaceStore } from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../apps/desktop/src/renderer/services/contingency-guard';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';
import { createOperationsBridge } from '../../apps/desktop/src/renderer/services/operations-bridge';
import {
  CAMPAIGN_MOCK,
  mkBoardClient,
  mkBootstrap,
  mkItem,
  mkRuc,
  mkUser,
  SUMMARY_MOCK,
} from './campaigns-test-fixtures';

describe('F3-S3 Pantalla 5 (Campanas, Semaforo Daltonico, Editor SUNAT) y Anti-Colision', () => {
  beforeEach(() => {
    useActivePopoverStore.getState().closePopover();
    useModalDraftStore.getState().clearAllDrafts();
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.getState().setTransportMode('LOCAL_SERVER');
    useWorkspaceStore.getState().resetWorkspaceState();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    useActivePopoverStore.getState().closePopover();
    useModalDraftStore.getState().clearAllDrafts();
    cleanup();
  });

  it('renderiza los 6 estados del Semaforo con triple codificacion daltonica sin emojis', () => {
    const expectedLabels: Record<SemaphoreStatus, string> = {
      PRESENTADO: 'Presentado',
      NO_APLICA: 'No aplica',
      PENDIENTE_LEJANO: 'Pendiente',
      POR_VENCER: 'Por vencer',
      CRITICO_HOY: 'Vence hoy',
      VENCIDO: 'Vencido',
    };

    const { container } = render(
      <div>
        {SEMAPHORE_STATUSES.map((status) => (
          <SemaphoreBadge key={status} status={status} />
        ))}
      </div>,
    );

    const svgSignatures = new Set<string>();
    for (const status of SEMAPHORE_STATUSES) {
      const badge = screen.getByTestId(`semaphore-badge-${status}`);
      expect(badge).toHaveTextContent(expectedLabels[status]);
      const svg = badge.querySelector('svg');
      expect(svg).not.toBeNull();
      svgSignatures.add(svg!.innerHTML);
    }
    expect(svgSignatures.size).toBe(6);
    expect(/[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]/.test(container.innerHTML)).toBe(false);
  });

  it('aplica RBAC estricto en Pantalla 5 y opera SunatScheduleEditorModal con occlusion y validacion inline', async () => {
    const sampleItems = [
      mkItem(1, 'VENCIDO', 'TRANSPORTES GRAU EIRL'),
      mkItem(2, 'POR_VENCER', 'CLINICA NORTE SRL'),
    ];
    const saveSchedulesBulk = vi
      .fn()
      .mockResolvedValue({ fiscalYear: 2026, upsertedCount: 1, items: [] });
    const importSchedulesCsv = vi
      .fn()
      .mockResolvedValue({ fiscalYear: 2026, upsertedCount: 1, items: [] });

    for (const role of ['ACCOUNTANT_WORKER', 'TRUSTED_REMOTE_ADMIN'] as const) {
      useAuthSessionStore.getState().setSessionUser(mkUser(`u-${role}`, role, role));
      useAuthSessionStore.getState().setActiveRoute('campaigns');
      const opsBridge = createOperationsBridge({
        listCampaigns: vi.fn().mockResolvedValue([CAMPAIGN_MOCK]),
        getCampaignItems: vi.fn().mockResolvedValue({
          campaign: CAMPAIGN_MOCK,
          summary: SUMMARY_MOCK,
          items: sampleItems,
        }),
      });
      render(
        <AppShellCoordinator
          bridge={createDesktopBridge()}
          bootstrap={mkBootstrap()}
          operationsBridge={opsBridge}
        />,
      );
      expect(await screen.findByTestId('campaigns-matrix-table')).toBeInTheDocument();
      expect(screen.getAllByTestId('campaign-link-evidence-btn').length).toBeGreaterThan(0);
      expect(screen.queryByTestId('schedule-editor-open-btn')).toBeNull();
      expect(screen.queryByTestId('campaigns-create-open-btn')).toBeNull();
      cleanup();
    }

    useAuthSessionStore.getState().setSessionUser(mkUser('u-tech', 'soporte', 'TECH_SUPPORT'));
    useAuthSessionStore.getState().setActiveRoute('campaigns');
    render(
      <AppShellCoordinator
        bridge={createDesktopBridge()}
        bootstrap={mkBootstrap()}
        operationsBridge={createOperationsBridge()}
      />,
    );
    expect(await screen.findByTestId('campaigns-access-denied')).toBeInTheDocument();
    expect(screen.queryByTestId('campaigns-matrix-table')).toBeNull();
    cleanup();

    const user = userEvent.setup();
    const callTimeline: Array<{ occluded: boolean; modalMounted: boolean }> = [];
    const desktopBridge = createDesktopBridge({
      setPortalOverlayState: vi.fn(async (p) => {
        callTimeline.push({
          occluded: p.occluded,
          modalMounted: Boolean(
            document.querySelector('[data-testid="sunat-schedule-editor-modal"]'),
          ),
        });
      }),
    });
    useAuthSessionStore.getState().setSessionUser(mkUser('u-cpa', 'contador', 'OPERATIONAL_ADMIN'));
    useAuthSessionStore.getState().setActiveRoute('campaigns');
    const opsAdmin = createOperationsBridge({
      listCampaigns: vi.fn().mockResolvedValue([CAMPAIGN_MOCK]),
      getCampaignItems: vi
        .fn()
        .mockResolvedValue({ campaign: CAMPAIGN_MOCK, summary: SUMMARY_MOCK, items: sampleItems }),
      getSchedulesByYear: vi.fn().mockResolvedValue([]),
      saveSchedulesBulk,
      importSchedulesCsv,
    });

    render(
      <AppShellCoordinator
        bridge={desktopBridge}
        bootstrap={mkBootstrap()}
        operationsBridge={opsAdmin}
      />,
    );
    await screen.findByTestId('campaigns-matrix-table');
    expect(screen.getByTestId('campaigns-create-open-btn')).toBeInTheDocument();

    await user.click(screen.getByTestId('schedule-editor-open-btn'));
    expect(await screen.findByTestId('sunat-schedule-editor-modal')).toBeInTheDocument();
    expect(callTimeline[0]).toEqual({ occluded: true, modalMounted: false });

    const febCell = screen.getByTestId('schedule-cell-2026-02-0');
    await user.type(febCell, '2026-02-30');
    expect(screen.getByTestId('schedule-inline-error')).toBeInTheDocument();
    expect(screen.getByTestId('schedule-save-bulk-btn')).toBeDisabled();

    await user.clear(febCell);
    await user.type(febCell, '2026-03-16');
    expect(screen.queryByTestId('schedule-inline-error')).toBeNull();
    await user.click(screen.getByTestId('schedule-save-bulk-btn'));
    expect(saveSchedulesBulk).toHaveBeenCalledWith(2026, [
      expect.objectContaining({
        periodYm: '2026-02',
        scheduleType: 'GENERAL',
        ultimoDigito: 0,
        dueDate: '2026-03-16',
      }),
    ]);

    await user.type(screen.getByTestId('schedule-csv-input'), '2026,2026-11,GENERAL,0,2026-12-15');
    await user.click(screen.getByTestId('schedule-import-csv-btn'));
    expect(importSchedulesCsv).toHaveBeenCalledWith(2026, '2026,2026-11,GENERAL,0,2026-12-15');

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('sunat-schedule-editor-modal')).toBeNull());
    expect(callTimeline.at(-1)?.occluded).toBe(false);
  });

  it('vincula constancia client_downloads -> PRESENTADO y bloquea mutaciones en Modo Contingencia OFFLINE', async () => {
    const user = userEvent.setup();
    const pendingItem = mkItem(3, 'POR_VENCER', 'AGROPIURA EXPORT SAC');
    const presentedItem: CampaignItemDto = {
      ...pendingItem,
      status: 'PRESENTADO',
      semaphoreStatus: 'PRESENTADO',
      downloadId: 'dl-1',
      downloadFileName: 'Constancia_PDT621.pdf',
      downloadRelativePath: '2026\\11-Noviembre\\Constancia_PDT621.pdf',
      ordenNumero: '492102',
    };
    const setPortalOverlayState = vi.fn().mockResolvedValue(undefined);
    const linkCampaignEvidence = vi.fn().mockResolvedValue(presentedItem);
    const opsBridge = createOperationsBridge({
      listCampaigns: vi.fn().mockResolvedValue([CAMPAIGN_MOCK]),
      getCampaignItems: vi.fn().mockResolvedValue({
        campaign: CAMPAIGN_MOCK,
        summary: SUMMARY_MOCK,
        items: [pendingItem],
      }),
      listClientDownloads: vi.fn().mockResolvedValue([
        {
          id: 'dl-1',
          clientId: pendingItem.clientId,
          portalCode: 'SUNAT_NP_DECLARA_FACIL',
          periodYm: '2026-11',
          fileName: 'Constancia_PDT621.pdf',
          relativePath: '2026\\11-Noviembre\\Constancia_PDT621.pdf',
          fullPath: 'C:\\Estudio\\2026\\11-Noviembre\\Constancia_PDT621.pdf',
          fileSizeBytes: 2048,
          sha256: 'a'.repeat(64),
          downloadedBy: 'u-worker',
          downloadedAt: '2026-11-28T15:00:00Z',
        },
      ]),
      linkCampaignEvidence,
    });

    useAuthSessionStore.getState().setSessionUser(mkUser('u-boss', 'gerente', 'SUPERADMIN'));
    useAuthSessionStore.getState().setActiveRoute('campaigns');

    render(
      <AppShellCoordinator
        bridge={createDesktopBridge({ setPortalOverlayState })}
        bootstrap={mkBootstrap()}
        operationsBridge={opsBridge}
      />,
    );

    expect(await screen.findByTestId('semaphore-badge-POR_VENCER')).toBeInTheDocument();
    await user.click(screen.getByTestId('campaign-link-evidence-btn'));
    const popover = await screen.findByTestId('campaign-link-evidence-popover');
    expect(within(popover).getByTestId('evidence-mark-no-aplica-btn')).toBeInTheDocument();
    expect(setPortalOverlayState).toHaveBeenCalledWith({
      occluded: true,
      reason: 'campaign-link-evidence',
    });
    expect(within(popover).getByTestId('evidence-download-option-dl-1')).toHaveTextContent(
      '2026\\11-Noviembre\\Constancia_PDT621.pdf',
    );

    await user.type(within(popover).getByTestId('evidence-order-number-input'), '492102');
    await user.click(within(popover).getByTestId('evidence-submit-btn'));

    expect(linkCampaignEvidence).toHaveBeenCalledWith(
      expect.objectContaining({
        campaignId: CAMPAIGN_MOCK.id,
        itemId: pendingItem.id,
        downloadId: 'dl-1',
        orderNumber: '492102',
      }),
    );
    expect(await screen.findByTestId('semaphore-badge-PRESENTADO')).toBeInTheDocument();
    expect(screen.getByText('#492102')).toBeInTheDocument();

    act(() => useAuthSessionStore.getState().setTransportMode('OFFLINE'));
    const linkBtn = screen.getByTestId('campaign-link-evidence-btn');
    const schedBtn = screen.getByTestId('schedule-editor-open-btn');
    expect(linkBtn).toBeDisabled();
    expect(schedBtn).toBeDisabled();
    expect(linkBtn).toHaveAttribute('title', OFFLINE_READONLY_TOOLTIP);
    expect(schedBtn).toHaveAttribute('title', OFFLINE_READONLY_TOOLTIP);
  });

  it('abre CollisionWarningDialog en DailyBoardCoordinator, cancela seguro y permite Abrir de Todas Formas', async () => {
    const user = userEvent.setup();
    const rucOccupied = mkRuc('2010000051');
    const setPortalOverlayState = vi.fn().mockResolvedValue(undefined);
    const launchBlindPortal = vi.fn(async (p) => ({
      viewId: `v-${p.clientId}`,
      partitionId: `persist:ruc_${p.ruc}`,
      status: 'AUTHENTICATED' as const,
      softLimitWarning: false,
      hibernatedViewIds: [],
    }));

    useWorkspaceStore.getState().setClients([
      mkBoardClient('11111111-1111-4111-8111-111111111151', rucOccupied, 'TEXTILES PIURA SAC', {
        userId: 'u-ana',
        userFullName: 'Ana M.',
        portalCode: 'SUNAT_NP_SIRE',
        startedAt: new Date(Date.now() - 4 * 60_000).toISOString(),
      }),
    ]);

    useAuthSessionStore
      .getState()
      .setSessionUser(mkUser('u-carlos', 'carlos', 'ACCOUNTANT_WORKER'));
    render(
      <AppShellCoordinator
        bridge={createDesktopBridge({ setPortalOverlayState, launchBlindPortal })}
        bootstrap={mkBootstrap()}
      />,
    );

    const launchBtn = screen.getByTestId(`client-launch-btn-${rucOccupied}`);
    await user.click(launchBtn);
    const dialog = await screen.findByTestId('portal-collision-dialog');
    expect(dialog).toHaveTextContent('Ana M.');
    expect(setPortalOverlayState).toHaveBeenCalledWith({
      occluded: true,
      reason: 'portal-collision-dialog',
    });
    expect(screen.getByTestId('collision-cancel-btn')).toHaveFocus();

    await user.click(screen.getByTestId('collision-cancel-btn'));
    await waitFor(() => expect(screen.queryByTestId('portal-collision-dialog')).toBeNull());
    expect(launchBlindPortal).not.toHaveBeenCalled();
    expect(setPortalOverlayState).toHaveBeenLastCalledWith({ occluded: false });

    await user.click(launchBtn);
    await screen.findByTestId('portal-collision-dialog');
    await user.click(screen.getByTestId('collision-force-open-btn'));
    await waitFor(() => expect(launchBlindPortal).toHaveBeenCalledTimes(1));

    cleanup();
    const rucAsync = mkRuc('2010000052');
    const cidAsync = '11111111-1111-4111-8111-111111111152';
    useWorkspaceStore
      .getState()
      .setClients([mkBoardClient(cidAsync, rucAsync, 'NORTE LOGISTICA EIRL')]);
    useAuthSessionStore.getState().setSessionUser(mkUser('u-boss', 'gerente', 'SUPERADMIN'));
    useAuthSessionStore.getState().setActiveRoute('board');
    const opsPresence = createOperationsBridge({
      getActivePresence: vi.fn().mockResolvedValue({
        items: [],
        collision: {
          clientId: cidAsync,
          portalCode: 'SUNAT_SOL_BUZON',
          collisionDetected: true,
          conflictingUsers: [
            {
              userId: 'u-ana',
              userDisplayName: 'Ana Live',
              role: 'ACCOUNTANT_WORKER',
              startedAt: new Date(Date.now() - 120_000).toISOString(),
            },
          ],
        },
      }),
    });
    render(
      <AppShellCoordinator
        bridge={createDesktopBridge({ setPortalOverlayState, launchBlindPortal })}
        bootstrap={mkBootstrap()}
        operationsBridge={opsPresence}
      />,
    );
    await user.click(screen.getByTestId(`client-launch-btn-${rucAsync}`));
    expect(await screen.findByTestId('portal-collision-dialog')).toHaveTextContent('Ana Live');
  });

  it('muestra estado vacio guiado en 2 pasos sin duplicidad, periodos en espanol y vista previa de universo (UAT-05A)', async () => {
    const user = userEvent.setup();
    const getCampaignUniversePreview = vi.fn(async (campaignType: string) => ({
      campaignType: campaignType as 'PDT_621_SIRE' | 'PLAME_AFP_ONP',
      eligibleCount: campaignType === 'PLAME_AFP_ONP' ? 2 : 5,
      totalActiveClients: 6,
    }));
    const opsEmpty = createOperationsBridge({
      listCampaigns: vi.fn().mockResolvedValue([]),
      getSchedulesByYear: vi.fn().mockResolvedValue([]),
      getCampaignUniversePreview,
    });

    useAuthSessionStore.getState().setSessionUser(mkUser('u-boss', 'gerente', 'SUPERADMIN'));
    useAuthSessionStore.getState().setActiveRoute('campaigns');

    render(
      <AppShellCoordinator
        bridge={createDesktopBridge()}
        bootstrap={mkBootstrap()}
        operationsBridge={opsEmpty}
      />,
    );

    const empty = await screen.findByTestId('campaigns-empty-state');
    expect(empty).toHaveTextContent('Diciembre 2026 (2026-12)');
    expect(screen.queryByTestId('campaigns-create-open-btn')).toBeNull();
    expect(screen.queryByTestId('schedule-editor-open-btn')).toBeNull();
    expect(screen.getByTestId('campaigns-empty-step1-schedule-btn')).toBeInTheDocument();
    const step2Btn = screen.getByTestId('campaigns-empty-step2-create-btn');

    const periodSel = screen.getByTestId('campaigns-period-select');
    expect(
      within(periodSel).getByRole('option', { name: 'Diciembre 2026 (2026-12)' }),
    ).toBeTruthy();

    await user.click(step2Btn);
    const createModal = await screen.findByTestId('campaigns-create-modal');
    expect(within(createModal).getByTestId('create-campaign-schedule-select')).toHaveTextContent(
      'Cronograma General Mensual SUNAT',
    );
    expect(within(createModal).getByTestId('create-campaign-universe-preview')).toHaveTextContent(
      'Ingresarán 5 empresa(s) activa(s) de 6 activas del estudio.',
    );

    await user.selectOptions(
      within(createModal).getByTestId('create-campaign-type-select'),
      'PLAME_AFP_ONP',
    );
    await waitFor(() =>
      expect(within(createModal).getByTestId('create-campaign-universe-preview')).toHaveTextContent(
        'Ingresarán 2 empresa(s) activa(s) de 6 activas del estudio.',
      ),
    );
  });
});
