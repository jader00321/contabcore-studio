// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  OFFICIAL_PORTALS_CATALOG,
  computeRucCheckDigit,
  type PortfolioScope,
  type UserRole,
} from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import { App } from '../../apps/desktop/src/renderer/App';
import { TabObligationsEvidences } from '../../apps/desktop/src/renderer/features/clients/TabObligationsEvidences';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useToastStore } from '../../apps/desktop/src/renderer/hooks/useToastStore';
import {
  useWorkspaceStore,
  type BoardClientItem,
} from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { BridgeTransportError } from '../../apps/desktop/src/renderer/services/bridge-transport';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';

const mkRuc = (p10: string): string => `${p10}${computeRucCheckDigit(p10)}`;

const makeUser = (
  role: UserRole,
  canViewSecretsDirect = role === 'SUPERADMIN',
  portfolioScope: PortfolioScope = 'ALL_CLIENTS',
): AuthUserProfile => ({
  id: `00000000-0000-4000-8000-00000000000${role === 'ACCOUNTANT_WORKER' ? '2' : '1'}`,
  username: role.toLowerCase(),
  fullName: role === 'ACCOUNTANT_WORKER' ? 'Ana Trabajadora' : 'J. Mendoza',
  role,
  canViewSecretsDirect,
  secretScope: role === 'ACCOUNTANT_WORKER' ? 'NONE' : 'GLOBAL',
  offlineCachePolicy: role === 'ACCOUNTANT_WORKER' ? 'DIRECTORY_ONLY' : 'FULL_READONLY',
  portfolioScope,
});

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
    studioName: 'Estudio Piloto Piura',
    studioRuc: null,
    issuedAt: null,
    expiresAt: null,
    daysRemaining: null,
    graceDaysRemaining: 0,
    clockTamperDetected: false,
    hardwareMismatchWarning: false,
    features: Object.fromEntries(
      'lanSync,remoteTailscale,tempAccessPasses,offlineCache,hierarchyWorkflow,googleDriveBackup,lanAutoUpdater,whiteLabelBranding,executiveReports,auditExport,portalHotUpdates'
        .split(',')
        .map((k) => [k, true]),
    ) as BootstrapResponse['license']['features'],
  },
  studioSettingsPublic: {
    studioName: 'Estudio Contable Piura',
    commercialBrand: 'Estudio Piura',
    logoPath: null,
    brandAccentHex: '#1E40AF',
  },
});

const mkClient = (
  id: string,
  ruc: string | null,
  razonSocial: string,
  patch: Partial<BoardClientItem>,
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
  isAssignedToCurrentUser: false,
  tags: [],
  ...patch,
});

function seedSampleClients() {
  const activeRuc = mkRuc('2010000001');
  const renta4taRuc = mkRuc('1040000002');
  const retornoRuc = mkRuc('2010000003');
  const bajaRuc = mkRuc('2010000004');
  const tramiteId = '11111111-1111-4111-8111-111111111113';
  useWorkspaceStore.getState().setClients([
    mkClient('11111111-1111-4111-8111-111111111111', activeRuc, 'COMERCIAL NORTE PIURA SAC', {
      plameMode: 'PLAME',
      sireAfecto: true,
      isAssignedToCurrentUser: true,
      assignedUserName: 'Ana Trabajadora',
      tags: ['OMNILIFE'],
      semaphoreStatus: 'POR_VENCER',
      vaultHealthStatus: 'OK',
    }),
    mkClient('11111111-1111-4111-8111-111111111112', renta4taRuc, 'PEREZ GOMEZ CARLOS', {
      dniTitular: '40000001',
      regimen: '4TA',
      assignedUserName: 'Otro Contador',
      semaphoreStatus: 'PRESENTADO',
      vaultHealthStatus: 'OK',
    }),
    mkClient(tramiteId, null, 'NUEVA EMPRESA EN TRAMITE EIRL', {
      dniTitular: '40000002',
      lifecycleStatus: 'EN_TRAMITE',
      regimen: 'RG',
      daysInTramite: 45,
    }),
    mkClient('11111111-1111-4111-8111-111111111114', retornoRuc, 'CONSULTORA RETORNO SRL', {
      lifecycleStatus: 'SUSPENDIDO_TEMPORAL',
      posibleRetorno: true,
      regimen: 'RE',
    }),
    mkClient('11111111-1111-4111-8111-111111111115', bajaRuc, 'COMERCIO EXTINTO EIRL', {
      lifecycleStatus: 'BAJA_DEFINITIVA',
      regimen: 'RUS',
    }),
  ]);
  return { activeRuc, renta4taRuc, tramiteId, retornoRuc, bajaRuc };
}

describe('F1-S7A Pantalla 1 (Tablero 0-9) y Pantalla 2 (Multi-Sesion WebContentsView)', () => {
  const OriginalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.setState({ bootstrap: null });
    useWorkspaceStore.getState().resetWorkspaceState();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    globalThis.ResizeObserver = OriginalResizeObserver;
  });

  it('alterna Grupos 0-9 vs Tabla Dinamica, pestanas de estado y chip filter-posible-retorno', async () => {
    const { activeRuc, renta4taRuc, tramiteId, retornoRuc, bajaRuc } = seedSampleClients();
    useAuthSessionStore.getState().setSessionUser(makeUser('SUPERADMIN', true));
    const user = userEvent.setup();

    render(<App bridge={createDesktopBridge()} initialBootstrap={makeBootstrap()} />);
    expect(screen.getByTestId('board-digit-groups')).toBeInTheDocument();
    expect(screen.getByTestId(`client-row-${activeRuc}`)).toBeInTheDocument();

    await user.click(screen.getByTestId('board-view-toggle'));
    const table = screen.getByTestId('board-dynamic-table');
    expect(within(table).getByLabelText('Seleccionar todos')).toBeInTheDocument();
    await user.click(screen.getByTestId('board-view-toggle'));
    expect(screen.getByTestId('board-digit-groups')).toBeInTheDocument();

    // Filtros combinables: etiqueta OMNILIFE + busqueda instantanea
    await user.selectOptions(screen.getByTestId('filter-tag'), 'OMNILIFE');
    await user.selectOptions(screen.getByTestId('filter-sire'), 'SIRE_ONLY');
    await user.type(screen.getByTestId('board-search-input'), 'NORTE');
    expect(screen.getByTestId(`client-row-${activeRuc}`)).toBeInTheDocument();
    await user.click(screen.getByText('Limpiar'));

    await user.click(screen.getByTestId('board-tab-tramite'));
    expect(screen.getByTestId(`client-row-${tramiteId}`)).toBeInTheDocument();
    expect(screen.getByText('SIN RUC')).toBeInTheDocument();

    await user.click(screen.getByTestId('board-tab-4ta'));
    expect(screen.getByTestId(`client-row-${renta4taRuc}`)).toBeInTheDocument();
    expect(screen.getByText('40000001')).toBeInTheDocument();

    await user.click(screen.getByTestId('board-tab-suspendidos'));
    expect(screen.getByTestId(`client-row-${retornoRuc}`)).toBeInTheDocument();
    expect(screen.getByTestId(`client-row-${bajaRuc}`)).toBeInTheDocument();
    await user.click(screen.getByTestId('filter-posible-retorno'));
    expect(screen.getByTestId(`client-row-${retornoRuc}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`client-row-${bajaRuc}`)).toBeNull();
  });

  it('permite cartera completa por defecto y bloquea Solo Mi Cartera cuando es ASSIGNED_ONLY', async () => {
    const { activeRuc, renta4taRuc } = seedSampleClients();
    useAuthSessionStore.getState().setSessionUser(makeUser('ACCOUNTANT_WORKER', false));
    const launchBlindPortal = vi.fn(async (p) => ({
      viewId: `view-${p.clientId}-${p.portalCode}`,
      partitionId: `persist:ruc_${p.ruc}`,
      status: 'AUTHENTICATED' as const,
      softLimitWarning: false,
      hibernatedViewIds: [],
    }));

    render(
      <App
        bridge={createDesktopBridge({ launchBlindPortal })}
        initialBootstrap={makeBootstrap()}
      />,
    );
    const defaultToggle = screen.getByTestId('filter-only-my-portfolio');
    expect(defaultToggle).not.toBeChecked();
    expect(defaultToggle).toBeEnabled();
    expect(screen.getByTestId(`client-row-${activeRuc}`)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('board-tab-4ta'));
    expect(screen.getByTestId(`client-row-${renta4taRuc}`)).toBeInTheDocument();

    act(() => {
      useAuthSessionStore
        .getState()
        .setSessionUser(makeUser('ACCOUNTANT_WORKER', false, 'ASSIGNED_ONLY'));
      useWorkspaceStore.getState().resetFilters(true);
    });
    await userEvent.click(screen.getByTestId('board-tab-activos'));
    const onlyMineToggle = screen.getByTestId('filter-only-my-portfolio');
    expect(onlyMineToggle).toBeChecked();
    expect(onlyMineToggle).toBeDisabled();
    expect(screen.getByTestId(`client-row-${activeRuc}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`client-row-${renta4taRuc}`)).toBeNull();

    const row = screen.getByTestId(`client-row-${activeRuc}`);
    fireEvent.keyDown(row, { key: 'Enter', shiftKey: true });
    expect(useWorkspaceStore.getState().selectedClientIdFor360).toBe(
      '11111111-1111-4111-8111-111111111111',
    );

    fireEvent.keyDown(row, { key: 'Enter' });
    await waitFor(() => expect(screen.getByTestId('multisession-workspace')).toBeInTheDocument());
    expect(launchBlindPortal).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: '11111111-1111-4111-8111-111111111111',
        portalCode: 'SUNAT_SOL_BUZON',
      }),
    );

    act(() => useAuthSessionStore.getState().setActiveRoute('board'));
    fireEvent.doubleClick(await screen.findByTestId(`client-row-${activeRuc}`));
    await waitFor(() => expect(screen.getByTestId('multisession-workspace')).toBeInTheDocument());
    expect(launchBlindPortal).toHaveBeenCalledTimes(2);
  });

  it('monta 18 portales en portal-tools-rail, selector dual #16 y separa botones por rol sin secretos en DOM', async () => {
    const { activeRuc } = seedSampleClients();
    useAuthSessionStore.getState().setSessionUser(makeUser('ACCOUNTANT_WORKER', false));
    const launchBlindPortal = vi.fn(async (p) => ({
      viewId: `view-${p.clientId}-${p.portalCode}`,
      partitionId: `persist:ruc_${p.ruc}`,
      status: 'AUTHENTICATED' as const,
      softLimitWarning: false,
      hibernatedViewIds: [],
    }));
    const user = userEvent.setup();

    const { container } = render(
      <App
        bridge={createDesktopBridge({ launchBlindPortal })}
        initialBootstrap={makeBootstrap()}
      />,
    );
    fireEvent.doubleClick(screen.getByTestId(`client-row-${activeRuc}`));
    const rail = await screen.findByTestId('portal-tools-rail');
    const bannerText = screen.getByTestId('portal-context-banner').textContent ?? '';
    expect(bannerText).toContain(`Sesión aislada segura · RUC ${activeRuc}`);
    expect(bannerText).not.toContain('persist:ruc_');

    for (const portal of OFFICIAL_PORTALS_CATALOG) {
      expect(within(rail).getByTestId(`portal-item-${portal.portalCode}`)).toBeInTheDocument();
    }
    expect(within(rail).queryByTestId('portal-dual-16-toggle')).toBeNull();
    await user.click(within(rail).getByTestId('portal-item-EXT_RNP_OSCE_SENCICO'));
    expect(within(rail).getByTestId('portal-dual-16-toggle')).toBeInTheDocument();
    await user.click(within(rail).getByTestId('portal-dual-16-sencico'));
    expect(launchBlindPortal).toHaveBeenCalledWith(
      expect.objectContaining({ portalCode: 'EXT_RNP_OSCE_SENCICO', dualChoice: 'SENCICO' }),
    );
    await user.click(within(rail).getByTestId('portal-dual-16-rnp'));
    expect(launchBlindPortal).toHaveBeenCalledWith(
      expect.objectContaining({ portalCode: 'EXT_RNP_OSCE_SENCICO', dualChoice: 'RNP_OSCE' }),
    );

    await user.click(within(rail).getByTestId('portal-item-EXT_AFPNET'));
    expect(within(rail).queryByTestId('portal-dual-16-toggle')).toBeNull();
    expect(within(screen.getByTestId('portal-tabs-strip')).getAllByRole('tab')).toHaveLength(1);

    expect(screen.getByTestId('portal-btn-request-pass')).toBeInTheDocument();
    expect(screen.queryByTestId('portal-btn-memory-vault')).toBeNull();
    expect(container.innerHTML).not.toContain('ClaveSol');

    act(() => {
      useAuthSessionStore.getState().setSessionUser(makeUser('SUPERADMIN', true));
      useAuthSessionStore.getState().setActiveRoute('workspace');
    });
    const memBtn = await screen.findByTestId('portal-btn-memory-vault');
    expect(memBtn.className).toContain('bg-brand-soft');
    expect(memBtn.className).not.toContain('bg-slate-900');
    expect(screen.queryByTestId('portal-btn-request-pass')).toBeNull();
  });

  it('opera PortalNavigationBar, boton Actualizar clave 360 y oculta vista al cambiar ruta o cerrar ultimo tab', async () => {
    const { activeRuc } = seedSampleClients();
    useAuthSessionStore.getState().setSessionUser(makeUser('SUPERADMIN', true));
    const setPortalWorkspaceVisible = vi.fn(async () => undefined);
    const navigatePortalAction = vi.fn(async (p) => ({
      viewId: p.viewId,
      canGoBack: true,
      canGoForward: false,
      isLoading: false,
      currentHost: 'e-menu.sunat.gob.pe',
      pageTitle: 'SUNAT SOL',
    }));
    const launchBlindPortal = vi.fn(async (p) => {
      if (p.portalCode === 'EXT_AFPNET') {
        throw new BridgeTransportError('Clave rechazada', 423, 'VAULT_CREDENTIAL_REJECTED');
      }
      return {
        viewId: p.viewId ?? `view-${p.clientId}`,
        partitionId: `persist:ruc_${p.ruc}`,
        status: 'AUTHENTICATED' as const,
        softLimitWarning: false,
        hibernatedViewIds: [],
      };
    });
    const user = userEvent.setup();
    render(
      <App
        bridge={createDesktopBridge({
          launchBlindPortal,
          setPortalWorkspaceVisible,
          navigatePortalAction,
        })}
        initialBootstrap={makeBootstrap()}
      />,
    );

    fireEvent.doubleClick(screen.getByTestId(`client-row-${activeRuc}`));
    await screen.findByTestId('portal-navigation-bar');
    expect(setPortalWorkspaceVisible).toHaveBeenCalledWith({ visible: true });

    await user.click(screen.getByTestId('portal-nav-reload'));
    expect(navigatePortalAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'RELOAD' }),
    );
    await user.click(screen.getByTestId('portal-nav-open-external'));
    expect(navigatePortalAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'OPEN_EXTERNAL' }),
    );

    await user.click(screen.getByTestId('portal-item-EXT_AFPNET'));
    const fixBtn = await screen.findByTestId('portal-banner-update-vault');
    await user.click(fixBtn);
    expect(await screen.findByTestId('client-360-drawer')).toBeInTheDocument();
    expect(screen.getByTestId('client-360-panel-vault')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('client-360-drawer')).toBeNull());

    act(() => useAuthSessionStore.getState().setActiveRoute('board'));
    await waitFor(() =>
      expect(setPortalWorkspaceVisible).toHaveBeenLastCalledWith({ visible: false }),
    );
  });

  it('aplica memoria 1-6 / Moon 7-8 / aviso >8, ResizeObserver bounds enteros y lienzo neutro en overlay', async () => {
    let resizeCb: ResizeObserverCallback | null = null;
    globalThis.ResizeObserver = class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        resizeCb = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    const resizePortalBounds = vi.fn(async () => undefined);
    const setPortalOverlayState = vi.fn(async () => undefined);
    useAuthSessionStore.getState().setSessionUser(makeUser('SUPERADMIN', true));

    const baseNow = 1_700_000_000_000;
    const ws = useWorkspaceStore.getState();
    for (let i = 1; i <= 6; i++) {
      ws.openPortalTab({
        id: `tab-${i}`,
        clientId: `00000000-0000-4000-8000-00000000010${i}`,
        ruc: mkRuc(`201000001${i}`),
        razonSocial: `EMPRESA ${i} SAC`,
        portalCode: 'SUNAT_SOL_BUZON',
        nowMs: baseNow - (20 - i) * 60_000,
      });
    }
    expect(useWorkspaceStore.getState().tabs.every((t) => !t.isHibernated)).toBe(true);
    expect(useWorkspaceStore.getState().memoryLimitWarning).toBe(false);

    ws.openPortalTab({
      id: 'tab-7',
      clientId: '00000000-0000-4000-8000-000000000107',
      ruc: mkRuc('2010000017'),
      razonSocial: 'EMPRESA 7 SAC',
      portalCode: 'SUNAT_SOL_BUZON',
      nowMs: baseNow,
    });
    expect(useWorkspaceStore.getState().tabs.some((t) => t.isHibernated)).toBe(true);
    expect(useWorkspaceStore.getState().memoryLimitWarning).toBe(false);

    for (let i = 8; i <= 9; i++) {
      ws.openPortalTab({
        id: `tab-${i}`,
        clientId: `00000000-0000-4000-8000-00000000010${i}`,
        ruc: mkRuc(`201000001${i}`),
        razonSocial: `EMPRESA ${i} SAC`,
        portalCode: 'SUNAT_SOL_BUZON',
        nowMs: baseNow + i * 1000,
      });
    }
    expect(useWorkspaceStore.getState().memoryLimitWarning).toBe(true);
    useAuthSessionStore.getState().setActiveRoute('workspace');

    render(
      <App
        bridge={createDesktopBridge({ resizePortalBounds, setPortalOverlayState })}
        initialBootstrap={makeBootstrap()}
      />,
    );

    const anchor = await screen.findByTestId('portal-viewport-anchor');
    expect(screen.getByTestId('portal-tab-hibernated-tab-1')).toBeInTheDocument();
    expect(screen.getByTestId('portal-memory-limit-warning')).toBeInTheDocument();

    act(() => {
      const entry = {
        target: anchor,
        contentRect: { left: 228.4, top: 132.6, width: 956.2, height: 592.7 },
      } as unknown as ResizeObserverEntry;
      resizeCb?.([entry], {} as ResizeObserver);
    });

    await waitFor(() =>
      expect(resizePortalBounds).toHaveBeenCalledWith({
        viewId: 'tab-9',
        x: 228,
        y: 133,
        width: 956,
        height: 593,
      }),
    );

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(await screen.findByTestId('portal-occluded-shield')).toBeInTheDocument();
    expect(
      screen.getByText(/Vista de portal pausada temporalmente mientras completa la acción/i),
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('portal-occluded-shield')).toBeNull());
  });

  it('muestra rail sin recorte con title, estados y Re-inyectar clave en banner, y Toast en error de Abrir Carpeta', async () => {
    const { activeRuc } = seedSampleClients();
    useAuthSessionStore.getState().setSessionUser(makeUser('SUPERADMIN', true));
    const reinjectPortalCredentials = vi.fn(async () => ({
      ok: true,
      status: 'AUTHENTICATED' as const,
    }));
    const user = userEvent.setup();

    render(
      <App
        bridge={createDesktopBridge({ reinjectPortalCredentials })}
        initialBootstrap={makeBootstrap()}
      />,
    );
    fireEvent.doubleClick(screen.getByTestId(`client-row-${activeRuc}`));
    const rail = await screen.findByTestId('portal-tools-rail');
    expect(rail.className).toContain('w-[308px]');
    const item04 = within(rail).getByTestId('portal-item-SUNAT_SOL_DEUDA_FRACC');
    const item06 = within(rail).getByTestId('portal-item-SUNAT_SOL_RUC_TRAMITES');
    expect(item04).toHaveAttribute('title', '[04] Consulta de Deuda / Valores / Fraccionamientos');
    expect(item06).toHaveAttribute('title', '[06] Suspensión / Reactivación / Modificación RUC');
    expect(item04.className).toContain('focus-visible:ring-2');
    expect(item04.querySelector('span')?.className).toContain('line-clamp-2');

    expect(screen.getByTestId('portal-status-active')).toHaveTextContent('Sesión activa');
    await user.click(screen.getByTestId('portal-banner-reinject-btn'));
    expect(reinjectPortalCredentials).toHaveBeenCalledTimes(1);

    cleanup();
    useToastStore.getState().clearToasts();
    render(
      <TabObligationsEvidences
        bridge={createDesktopBridge({
          openClientFolder: vi.fn(async () => {
            throw new Error('Permiso denegado');
          }),
        })}
        clientId="11111111-1111-4111-8111-111111111111"
        campaigns={[]}
        downloads={[]}
      />,
    );
    await user.click(screen.getByRole('button', { name: /Abrir Carpeta/i }));
    await waitFor(() => expect(useToastStore.getState().toasts.at(-1)?.tone).toBe('error'));
    expect(useToastStore.getState().toasts.at(-1)?.title).toContain('No se pudo abrir la carpeta');
  });
});
