// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { computeRucCheckDigit, type UserRole } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import { App } from '../../apps/desktop/src/renderer/App';
import { ImportWizardCoordinator } from '../../apps/desktop/src/renderer/features/importer/ImportWizardCoordinator';
import type {
  DryRunReport,
  WorkbookInspectionResult,
} from '../../apps/desktop/src/renderer/features/importer/importer-ui-types';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useImportWizardStore } from '../../apps/desktop/src/renderer/hooks/useImportWizardStore';
import { useWorkspaceStore } from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../apps/desktop/src/renderer/services/contingency-guard';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';

const CLIENT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const VAULT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const RUC_VALIDO = `2010000001${computeRucCheckDigit('2010000001')}`;

async function makeBootstrap(): Promise<BootstrapResponse> {
  const base = await createDesktopBridge().getBootstrap();
  return {
    ...base,
    isConfigured: true,
    nodeRole: 'CLIENT_HYBRID_BOSS',
    serverState: 'STOPPED',
    transportMode: 'LAN',
    studioSettingsPublic: {
      studioName: 'Estudio Piura',
      commercialBrand: 'Estudio Piura',
      logoPath: null,
      brandAccentHex: '#1E40AF',
    },
  };
}

const expectOfflineGuarded = (testId: string) => {
  const el = screen.getByTestId(testId);
  expect(el).toBeDisabled();
  expect(el).toHaveAttribute('title', OFFLINE_READONLY_TOOLTIP);
};

const makeProfile = (role: UserRole): AuthUserProfile => ({
  id: '00000000-0000-4000-8000-000000000050',
  username: role.toLowerCase(),
  fullName: `Usuario ${role}`,
  role,
  canViewSecretsDirect: role === 'SUPERADMIN',
  secretScope: role === 'SUPERADMIN' ? 'GLOBAL' : 'NONE',
  offlineCachePolicy: role === 'ACCOUNTANT_WORKER' ? 'DIRECTORY_ONLY' : 'FULL_READONLY',
});

function seedClient(lifecycleStatus: 'ACTIVO' | 'SUSPENDIDO_TEMPORAL') {
  const ws = useWorkspaceStore.getState();
  ws.setClients([
    {
      id: CLIENT_ID,
      ruc: RUC_VALIDO,
      razonSocial: 'COMERCIAL GRAU EIRL',
      dniTitular: '41234567',
      ultimoDigito: Number(RUC_VALIDO[10]),
      lifecycleStatus,
      posibleRetorno: lifecycleStatus === 'SUSPENDIDO_TEMPORAL',
      regimen: 'RMT',
      plameMode: 'PLAME',
      sireAfecto: false,
      esPrico: false,
      telefono: '073-445566',
      assignedUserName: 'Ana Morales',
      isAssignedToCurrentUser: true,
      tags: [],
      semaphoreStatus: 'PENDIENTE_LEJANO',
      vaultHealthStatus: 'OK',
    },
  ]);
  const vault = {
    id: VAULT_ID,
    clientId: CLIENT_ID,
    portalCode: 'SUNAT_SOL' as const,
    label: 'SOL',
    usernameMasked: 'GRA***',
    usernamePlain: 'GRAU2026',
    healthStatus: 'OK' as const,
    lastLoginAt: null,
  };
  const note = {
    id: 'n1',
    clientId: CLIENT_ID,
    noteType: 'OPERATIONAL' as const,
    originSheet: null,
    originCell: null,
    content: 'Nota solo lectura en cache',
    createdAt: '2026-11-30',
  };
  ws.setClient360Detail(CLIENT_ID, {
    direccion: 'Jr. Tacna 220, Piura',
    vaultEntries: [vault],
    notes: [note],
  });
}

describe('F2-S2 Modo Contingencia Offline Read-Only UI y Banner', () => {
  beforeEach(() => {
    useImportWizardStore.getState().resetWizard();
    useAuthSessionStore.getState().resetSessionState();
    useWorkspaceStore.getState().resetWorkspaceState();
    useAuthSessionStore.setState({ bootstrap: null, transportMode: 'LAN' });
  });
  afterEach(() => {
    useImportWizardStore.getState().resetWizard();
    cleanup();
    vi.restoreAllMocks();
  });

  it('muestra banner MODO CONTINGENCIA en OFFLINE, dispara Reintentar y bloquea mutaciones Ficha 360', async () => {
    seedClient('SUSPENDIDO_TEMPORAL');
    const retryNetworkConnection = vi.fn(async () => ({
      transportMode: 'LAN' as const,
      latencyMs: 3,
    }));
    const bridge = createDesktopBridge({ retryNetworkConnection });
    useAuthSessionStore.getState().setSessionUser(makeProfile('SUPERADMIN'));
    useWorkspaceStore.getState().patchFilters({ activeTab: 'SUSPENDIDOS' });
    render(<App bridge={bridge} initialBootstrap={await makeBootstrap()} />);
    expect(screen.queryByTestId('contingency-readonly-banner')).toBeNull();

    act(() => {
      useAuthSessionStore.getState().setCacheSyncStatus({
        lastSyncAt: new Date(Date.now() - 12 * 60_000).toISOString(),
        cacheExpiresAt: new Date(Date.now() + 70 * 3_600_000).toISOString(),
      });
      useAuthSessionStore.getState().setTransportMode('OFFLINE', null);
    });
    const banner = await screen.findByTestId('contingency-readonly-banner');
    expect(banner).toHaveTextContent('MODO CONTINGENCIA — SOLO LECTURA');

    fireEvent.click(screen.getByTestId(`client-360-btn-${RUC_VALIDO}`));
    const drawer = await screen.findByTestId('client-360-drawer');
    expect(
      within(drawer).getByRole('heading', { name: 'COMERCIAL GRAU EIRL' }),
    ).toBeInTheDocument();
    expectOfflineGuarded('client-lifecycle-select');
    expectOfflineGuarded('client-posible-retorno-checkbox');
    expectOfflineGuarded('client-edit-summary-btn');

    fireEvent.click(screen.getByTestId('client-360-tab-notes'));
    expect(screen.getByText('Nota solo lectura en cache')).toBeInTheDocument();
    expect(screen.getByTestId('client-note-input')).toBeDisabled();
    expect(screen.getByTestId('client-note-submit-btn')).toBeDisabled();

    fireEvent.click(screen.getByTestId('contingency-retry-btn'));
    await waitFor(() => expect(retryNetworkConnection).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByTestId('contingency-readonly-banner')).toBeNull());
    expect(screen.getByTestId('client-lifecycle-select')).toBeEnabled();
    fireEvent.click(screen.getByTestId('client-360-tab-summary'));
    expect(screen.getByTestId('client-edit-summary-btn')).toBeEnabled();
  });

  it('bloquea vault-request-pass-btn e importer-commit-btn en OFFLINE, reactiva en LAN y alerta purga', async () => {
    seedClient('ACTIVO');
    useAuthSessionStore.getState().setSessionUser(makeProfile('ACCOUNTANT_WORKER'));
    render(<App bridge={createDesktopBridge()} initialBootstrap={await makeBootstrap()} />);

    act(() => useAuthSessionStore.getState().setTransportMode('OFFLINE', null));
    fireEvent.click(screen.getByTestId(`client-360-btn-${RUC_VALIDO}`));
    await screen.findByTestId('client-360-drawer');
    fireEvent.click(screen.getByTestId('client-360-tab-vault'));

    await screen.findByTestId('vault-request-pass-btn');
    expectOfflineGuarded('vault-request-pass-btn');
    expectOfflineGuarded('vault-blind-launch-btn');

    act(() => useAuthSessionStore.getState().setTransportMode('LAN', 2));
    expect(screen.getByTestId('vault-request-pass-btn')).toBeEnabled();

    act(() => {
      useAuthSessionStore.getState().setTransportMode('OFFLINE', null);
      useAuthSessionStore
        .getState()
        .setCachePurgeNotice({ code: 'DEVICE_REVOKED', message: 'Dispositivo revocado.' });
    });
    expect(await screen.findByTestId('contingency-purge-modal')).toHaveTextContent(
      'DEVICE_REVOKED',
    );
    fireEvent.click(screen.getByTestId('contingency-purge-dismiss-btn'));
    await waitFor(() => expect(screen.queryByTestId('contingency-purge-modal')).toBeNull());
    cleanup();

    const inspection = {
      fileName: 'cartera.xlsx',
      fileSha256: 'a'.repeat(64),
      format: 'XLSX',
      sheetCount: 1,
      sheets: [
        {
          name: 'PRINCIPAL',
          index: 0,
          visibility: 'visible',
          suggestedProfile: 'PRINCIPAL_ACTIVOS_BAJA',
          headerRowIndex: 1,
          subHeaderRowIndex: null,
          dataStartRow: 2,
          totalRows: 10,
          previewRows: [],
          columns: [],
          colorPalette: [],
          redSeparatorRows: [],
          digitSeparatorRows: [],
          dividerMarkers: [],
        },
      ],
    } satisfies WorkbookInspectionResult;
    const metricZero =
      'commentsRescued,spacesTrimmed,formulasHandled,rucErrorsFixed,rowsWithoutRuc,dniSevenDigitAlerts,updateClientsCount,skippedCount,duplicatesDetected,duplicatesResolved,unresolvedDuplicatesCount,unresolvedRucsCount'.split(
        ',',
      );
    const metrics = {
      totalRowsRead: 1,
      newClientsCount: 1,
      ...Object.fromEntries(metricZero.map((k) => [k, 0])),
    } as DryRunReport['metrics'];
    const dryRun: DryRunReport = {
      canCommit: true,
      metrics,
      duplicateGroups: [],
      pendingRucRows: [],
      warnings: [],
    };
    const impBridge = createDesktopBridge({
      selectAndInspectExcel: vi.fn(async () => ({
        status: 'INSPECTED' as const,
        inspection,
        fileBase64: 'QQ==',
      })),
      runImportDryRun: vi.fn(async () => dryRun),
    });

    const wizard = (offline: boolean) => (
      <ImportWizardCoordinator
        bridge={impBridge}
        currentUser={makeProfile('SUPERADMIN')}
        isContingencyOffline={offline}
        onNavigateToBoard={vi.fn()}
      />
    );
    const { rerender } = render(wizard(true));
    fireEvent.click(screen.getByTestId('importer-select-file-btn'));
    for (const stepId of ['importer-step-1', 'importer-step-2', 'importer-step-3'] as const) {
      await screen.findByTestId(stepId);
      fireEvent.click(screen.getByTestId('importer-next-btn'));
    }
    await screen.findByTestId('importer-commit-btn');
    expectOfflineGuarded('importer-commit-btn');

    rerender(wizard(false));
    expect(screen.getByTestId('importer-commit-btn')).toBeEnabled();
  });
});
