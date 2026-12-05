// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeRucCheckDigit, type PortfolioScope, type UserRole } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import { App } from '../../apps/desktop/src/renderer/App';
import { useActivePopoverStore } from '../../apps/desktop/src/renderer/hooks/useActivePopoverStore';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useModalDraftStore } from '../../apps/desktop/src/renderer/hooks/useModalDraftStore';
import {
  useWorkspaceStore,
  type BoardClientItem,
} from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';
import { createOperationsBridge } from '../../apps/desktop/src/renderer/services/operations-bridge';

const mkRuc = (p10: string) => `${p10}${computeRucCheckDigit(p10)}`;

const makeUser = (
  role: UserRole,
  portfolioScope: PortfolioScope = 'ALL_CLIENTS',
): AuthUserProfile => ({
  id: '00000000-0000-4000-8000-000000000001',
  username: role.toLowerCase(),
  fullName: role === 'SUPERADMIN' ? 'Jefe Estudio' : 'Contador Principal',
  role,
  canViewSecretsDirect: role === 'SUPERADMIN',
  secretScope: role === 'ACCOUNTANT_WORKER' ? 'NONE' : 'GLOBAL',
  offlineCachePolicy: role === 'ACCOUNTANT_WORKER' ? 'DIRECTORY_ONLY' : 'FULL_READONLY',
  portfolioScope,
});

const FEATURES = Object.fromEntries(
  'lanSync,remoteTailscale,tempAccessPasses,offlineCache,hierarchyWorkflow,googleDriveBackup,lanAutoUpdater,whiteLabelBranding,executiveReports,auditExport,portalHotUpdates'
    .split(',')
    .map((k) => [k, true]),
) as BootstrapResponse['license']['features'];

const makeBootstrap = (): BootstrapResponse => ({
  isConfigured: true,
  nodeRole: 'SERVER_MAIN',
  serverState: 'RUNNING',
  serverPort: 4820,
  appVersion: '0.1.0',
  transportMode: 'LOCAL_SERVER',
  license: {
    mode: 'PILOT_OPEN',
    lifecycleState: 'PILOT_OPEN',
    planTier: 'PILOT_OPEN',
    billingCycle: 'PILOT',
    licenseId: null,
    studioName: 'Estudio Piura',
    studioRuc: null,
    issuedAt: null,
    expiresAt: null,
    daysRemaining: null,
    graceDaysRemaining: 0,
    clockTamperDetected: false,
    hardwareMismatchWarning: false,
    features: FEATURES,
  },
  studioSettingsPublic: {
    studioName: 'Estudio Piura',
    commercialBrand: 'Estudio Piura',
    logoPath: null,
    brandAccentHex: '#1E40AF',
  },
});

const mkCli = (
  id: string,
  ruc: string | null,
  name: string,
  patch: Partial<BoardClientItem>,
): BoardClientItem => ({
  id,
  ruc,
  razonSocial: name,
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

function seedBoardData() {
  const ruc0 = mkRuc('2010000010'); // digit may vary, let's check via ultimoDigito
  const ruc4ta = mkRuc('1040000011');
  const rucSusp = mkRuc('2010000012');
  const rucBaja = mkRuc('2010000013');
  const tramiteId = '99999999-9999-4999-8999-999999999991';
  useWorkspaceStore.getState().setClients([
    mkCli('11111111-1111-4111-8111-111111111101', ruc0, 'COMERCIAL SOL LISTO SAC', {
      plameMode: 'PLAME_AFP',
      sireAfecto: true,
      assignedUserId: 'u-1',
      assignedUserName: 'Ana Morales',
      hasSunatSol: true,
      sunatSolHealth: 'SIN_VERIFICAR',
      availableVaultCodes: ['SUNAT_SOL'],
    }),
    mkCli('11111111-1111-4111-8111-111111111102', ruc4ta, 'GAGO CAMES ROBERTO', {
      regimen: '4TA',
      dniTitular: null,
      hasSunatSol: true,
      sunatSolHealth: 'OK',
      availableVaultCodes: ['SUNAT_DNI'],
    }),
    mkCli(tramiteId, null, 'EMPRESA NUEVA SIN RUC EIRL', {
      lifecycleStatus: 'EN_TRAMITE',
      regimen: 'RG',
      hasSunatSol: false,
    }),
    mkCli('11111111-1111-4111-8111-111111111104', rucSusp, 'CONSULTORA SUSPENDIDA SRL', {
      lifecycleStatus: 'SUSPENDIDO_TEMPORAL',
      posibleRetorno: true,
      hasSunatSol: false,
    }),
    mkCli('11111111-1111-4111-8111-111111111105', rucBaja, 'COMERCIO DE OFICIO SAC', {
      lifecycleStatus: 'BAJA_OFICIO',
      hasSunatSol: true,
      sunatSolHealth: 'RECHAZADA',
      vaultHealthStatus: 'RECHAZADA',
    }),
  ]);
  return { ruc0, ruc4ta, rucSusp, rucBaja, tramiteId };
}

describe('UAT-08A Bloque A: Cronogramas Reales, Renta 4ta, PLAME + AFP, Salud SOL, Asignar RUC y Masivos', () => {
  beforeEach(() => {
    useActivePopoverStore.getState().closePopover();
    useModalDraftStore.getState().clearAllDrafts();
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.setState({ bootstrap: null });
    useWorkspaceStore.getState().resetWorkspaceState();
  });

  afterEach(() => {
    useActivePopoverStore.getState().closePopover();
    useModalDraftStore.getState().clearAllDrafts();
    cleanup();
    vi.restoreAllMocks();
  });

  it('usa fechas reales SUNAT (o aviso único sin cronograma + enlace Campañas), oculta fechas en Suspendidos, limpia Renta 4ta y traduce PLAME + AFP', async () => {
    const { ruc0, ruc4ta, rucSusp, rucBaja } = seedBoardData();
    const digit0 = Number(ruc0[10]);
    const periodYm = useWorkspaceStore.getState().filters.periodYm;
    useAuthSessionStore.getState().setSessionUser(makeUser('SUPERADMIN'));
    const getSchedulesByYear = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValue([
        {
          id: 's1',
          fiscalYear: Number(periodYm.slice(0, 4)),
          periodYm,
          scheduleType: 'GENERAL' as const,
          ultimoDigito: digit0,
          dueDate: '2027-01-15',
          updatedBy: null,
          updatedAt: '2026-12-01T00:00:00Z',
          syncSeq: 1,
        },
      ]);
    const opsBridge = createOperationsBridge({ getSchedulesByYear });
    const user = userEvent.setup();

    render(
      <App
        bridge={createDesktopBridge()}
        operationsBridge={opsBridge}
        initialBootstrap={makeBootstrap()}
      />,
    );

    expect(screen.getByTestId('board-activos-guidance')).toHaveTextContent(
      'Activos reúne la totalidad de contribuyentes activos del estudio',
    );
    expect(await screen.findByTestId('board-no-schedule-banner')).toHaveTextContent(
      'Sin cronograma SUNAT cargado',
    );
    expect(screen.queryByTestId(`digit-no-schedule-${(digit0 + 1) % 10}`)).toBeNull();
    expect(screen.getByTestId(`client-row-${ruc0}`)).toHaveTextContent('PLAME + AFP');
    expect(screen.getByTestId(`client-row-${ruc0}`)).not.toHaveTextContent('PLAME_AFP');

    // Indicadores discretos de salud SOL
    expect(screen.getByTestId(`client-sol-health-${ruc0}`)).toHaveAttribute(
      'title',
      'Clave SOL guardada y lista',
    );
    expect(screen.getByTestId(`client-sol-health-${ruc4ta}`)).toHaveAttribute(
      'title',
      'Clave SOL guardada y lista',
    );

    // Enlace único superior hacia Campanas y Semaforo cuando falta cronograma
    await user.click(screen.getByTestId('board-no-schedule-go-campaigns'));
    expect(await screen.findByTestId('campaigns-board-screen')).toBeInTheDocument();
    await user.click(screen.getByTestId('sidebar-nav-board'));
    expect(await screen.findByTestId(`digit-due-date-${digit0}`)).toHaveTextContent(
      'Vence: 15-Ene-2027',
    );

    // Renta 4ta sin guion suelto ---
    await user.click(screen.getByTestId('board-tab-4ta'));
    const row4ta = await screen.findByTestId(`client-row-${ruc4ta}`);
    expect(row4ta).not.toHaveTextContent('---');

    // Suspendidos y Bajas: cero fechas de vencimiento, badges diferenciados y filtro por sub-estado
    await user.click(screen.getByTestId('board-tab-suspendidos'));
    expect(screen.queryByText(/Vence:/i)).toBeNull();
    expect(screen.queryByText(/Sin cronograma cargado/i)).toBeNull();
    expect(screen.getByTestId(`client-lifecycle-badge-${rucSusp}`)).toHaveTextContent(
      'Suspendido Temporal',
    );
    expect(screen.getByTestId(`client-lifecycle-badge-${rucBaja}`)).toHaveTextContent(
      'Baja de Oficio',
    );
    expect(screen.getByTestId(`client-sol-health-${rucBaja}`)).toHaveAttribute(
      'title',
      expect.stringContaining('rechazada'),
    );

    await user.selectOptions(screen.getByTestId('filter-suspended-substatus'), 'BAJA_OFICIO');
    expect(screen.getByTestId(`client-row-${rucBaja}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`client-row-${rucSusp}`)).toBeNull();
  });

  it('deshabilita Lanzar en SIN RUC y ejecuta Asignar RUC con OverlayOcclusionProvider, Mod 11 y activación', async () => {
    const { tramiteId } = seedBoardData();
    const newRuc = mkRuc('2060123456');
    const occlusionEvents: boolean[] = [];
    const assignClientRuc = vi.fn(async (p) => ({
      id: p.clientId,
      ruc: p.ruc,
      lifecycle_status: p.activateFromTramite ? 'ACTIVO' : 'EN_TRAMITE',
    }));
    useAuthSessionStore.getState().setSessionUser(makeUser('OPERATIONAL_ADMIN'));
    const user = userEvent.setup();

    render(
      <App
        bridge={createDesktopBridge({
          assignClientRuc,
          setPortalOverlayState: vi.fn(async (p) => {
            occlusionEvents.push(p.occluded);
          }),
        })}
        initialBootstrap={makeBootstrap()}
      />,
    );

    await user.click(screen.getByTestId('board-tab-tramite'));
    expect(screen.getByTestId(`client-launch-btn-${tramiteId}`)).toBeDisabled();
    expect(screen.getByTestId(`client-portals-menu-btn-${tramiteId}`)).toBeDisabled();

    await user.click(screen.getByTestId(`client-assign-ruc-btn-${tramiteId}`));
    expect(await screen.findByTestId('board-assign-ruc-modal')).toBeInTheDocument();
    expect(occlusionEvents[0]).toBe(true);
    expect(screen.getByTestId('assign-ruc-activate-checkbox')).toBeChecked();

    await user.type(screen.getByTestId('assign-ruc-input'), '20601234569');
    expect(screen.getByTestId('assign-ruc-submit-btn')).toBeDisabled();
    await user.clear(screen.getByTestId('assign-ruc-input'));
    await user.type(screen.getByTestId('assign-ruc-input'), newRuc);
    await user.click(screen.getByTestId('assign-ruc-submit-btn'));

    await waitFor(() => expect(screen.queryByTestId('board-assign-ruc-modal')).toBeNull());
    expect(assignClientRuc).toHaveBeenCalledWith({
      clientId: tramiteId,
      ruc: newRuc,
      activateFromTramite: true,
    });
    expect(occlusionEvents.at(-1)).toBe(false);
    await user.click(screen.getByTestId('board-tab-activos'));
    expect(await screen.findByTestId(`client-row-${newRuc}`)).toBeInTheDocument();
  });

  it('muestra columnas Estado/PLAME/Responsable en Tabla Dinamica y ejecuta acciones masivas con RBAC y Offline', async () => {
    const { ruc0, ruc4ta } = seedBoardData();
    const assignClientsBatch = vi.fn(async (p) => ({
      assignedCount: p.clientIds.length,
      userId: p.userId,
    }));
    const updateClientsLifecycleBatch = vi.fn(async (p) => ({
      updatedCount: p.clientIds.length,
      newStatus: p.newStatus,
      posibleRetorno: p.posibleRetorno,
      updatedClientIds: p.clientIds,
    }));
    const addTagToClientsBatch = vi.fn(async (p) => ({
      tag: { id: 't1', name: p.tagName, colorHex: '#1E40AF' },
      taggedCount: p.clientIds.length,
      clientIds: p.clientIds,
    }));
    const listAssignableUsers = vi.fn(async () => [
      { id: 'u-1', fullName: 'Ana Morales', role: 'ACCOUNTANT_WORKER', isActive: true },
      { id: 'u-2', fullName: 'Carlos Vega', role: 'OPERATIONAL_ADMIN', isActive: true },
    ]);
    useAuthSessionStore.getState().setSessionUser(makeUser('OPERATIONAL_ADMIN'));
    const user = userEvent.setup();

    render(
      <App
        bridge={createDesktopBridge({
          listAssignableUsers,
          assignClientsBatch,
          updateClientsLifecycleBatch,
          addTagToClientsBatch,
        })}
        initialBootstrap={makeBootstrap()}
      />,
    );

    await user.click(screen.getByTestId('board-view-toggle'));
    const table = await screen.findByTestId('board-dynamic-table');
    expect(within(table).getByText('Estado')).toBeInTheDocument();
    expect(within(table).getByText('PLAME / SIRE')).toBeInTheDocument();
    expect(within(table).getByText('Responsable')).toBeInTheDocument();

    await user.click(within(table).getByLabelText('Seleccionar COMERCIAL SOL LISTO SAC'));
    expect(screen.getByTestId('dynamic-bulk-bar')).toBeInTheDocument();

    // Baja definitiva deshabilitada para OPERATIONAL_ADMIN
    const statusSel = screen.getByTestId('bulk-lifecycle-status-select');
    expect(within(statusSel).getByText(/Baja Definitiva/i)).toBeDisabled();

    await user.selectOptions(screen.getByTestId('bulk-assign-responsible-select'), 'u-2');
    await user.click(screen.getByTestId('bulk-assign-responsible-btn'));
    await waitFor(() =>
      expect(assignClientsBatch).toHaveBeenCalledWith({
        clientIds: ['11111111-1111-4111-8111-111111111101'],
        userId: 'u-2',
        replacePrimary: true,
      }),
    );

    await user.click(within(table).getByLabelText('Seleccionar GAGO CAMES ROBERTO'));
    await user.type(screen.getByTestId('bulk-tag-input'), 'VIP_PIURA');
    await user.click(screen.getByTestId('bulk-tag-apply-btn'));
    await waitFor(() =>
      expect(addTagToClientsBatch).toHaveBeenCalledWith({
        clientIds: ['11111111-1111-4111-8111-111111111102'],
        tagName: 'VIP_PIURA',
      }),
    );

    await user.click(within(table).getByLabelText('Seleccionar COMERCIAL SOL LISTO SAC'));
    await user.type(screen.getByTestId('bulk-lifecycle-reason-input'), 'Suspensión por viaje');
    await user.click(screen.getByTestId('bulk-lifecycle-apply-btn'));
    await waitFor(() => expect(updateClientsLifecycleBatch).toHaveBeenCalledTimes(1));

    // En modo OFFLINE y ACCOUNTANT_WORKER no permite acciones masivas
    await user.click(within(table).getByLabelText('Seleccionar GAGO CAMES ROBERTO'));
    act(() => useAuthSessionStore.getState().setTransportMode('OFFLINE_READONLY'));
    expect(screen.getByTestId('bulk-assign-responsible-btn')).toBeDisabled();
    act(() => {
      useAuthSessionStore.getState().setTransportMode('LOCAL_SERVER');
      useAuthSessionStore.getState().setSessionUser(makeUser('ACCOUNTANT_WORKER', 'ASSIGNED_ONLY'));
    });
    expect(screen.queryByTestId('dynamic-bulk-bar')).toBeNull();
    expect(screen.queryByLabelText(`Seleccionar GAGO CAMES ROBERTO`)).toBeNull();
    expect(screen.queryByTestId(`client-row-${ruc0}`)).toBeNull();
    expect(screen.getByTestId(`client-row-${ruc4ta}`)).toBeInTheDocument();
  });
});
