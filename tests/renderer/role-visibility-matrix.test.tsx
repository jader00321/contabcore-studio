// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { computeRucCheckDigit, type UserRole } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import { App } from '../../apps/desktop/src/renderer/App';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useWorkspaceStore } from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';

const CLIENT_ID = '22222222-2222-4222-8222-222222222221';
const VAULT_SOL_ID = '33333333-3333-4333-8333-333333333331';
const TEST_SECRET = 'SuperClaveSol2026#';
const RUC_VALIDO = `2010000001${computeRucCheckDigit('2010000001')}`;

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

const makeProfile = (role: UserRole, opts?: Partial<AuthUserProfile>): AuthUserProfile => ({
  id: '00000000-0000-4000-8000-000000000099',
  username: role.toLowerCase(),
  fullName: `Usuario ${role}`,
  role,
  canViewSecretsDirect: role === 'SUPERADMIN',
  secretScope: role === 'SUPERADMIN' ? 'GLOBAL' : 'NONE',
  offlineCachePolicy: role === 'ACCOUNTANT_WORKER' ? 'DIRECTORY_ONLY' : 'FULL_READONLY',
  ...opts,
});

function seedClient360(isAssigned = true) {
  const ws = useWorkspaceStore.getState();
  ws.setClients([
    {
      id: CLIENT_ID,
      ruc: RUC_VALIDO,
      razonSocial: 'INDUSTRIAS PIURA SAC',
      dniTitular: '40123456',
      ultimoDigito: Number(RUC_VALIDO[10]),
      lifecycleStatus: 'ACTIVO',
      posibleRetorno: false,
      regimen: 'RMT',
      plameMode: 'PLAME_AFP',
      sireAfecto: true,
      esPrico: true,
      telefono: '073-321100',
      assignedUserName: 'Ana Morales',
      isAssignedToCurrentUser: isAssigned,
      tags: ['OMNILIFE', 'PRICO'],
      semaphoreStatus: 'POR_VENCER',
      vaultHealthStatus: 'OK',
    },
  ]);
  ws.setClient360Detail(CLIENT_ID, {
    sireAfectoDesde: '2024-01-01',
    acreditacionMypeFecha: '2023-05-10',
    pdt710Estado: 'PRESENTADO',
    rentaAnualMonto: 12450.5,
    beneficiarioFinal: true,
    fraccionamientoInfo: 'Res. 084-2026',
    direccion: 'Av. Grau 450, Piura',
    fechaInicio: '2018-03-15',
    cuentasBancarias: 'BN Detracciones 00-631-000123',
    vaultEntries: [
      {
        id: VAULT_SOL_ID,
        clientId: CLIENT_ID,
        portalCode: 'SUNAT_SOL',
        label: 'SUNAT SOL Principal',
        usernameMasked: 'MOD***',
        usernamePlain: 'MODPIURA1',
        healthStatus: 'OK',
        lastLoginAt: '2026-11-28T10:00:00Z',
      },
    ],
    notes: [
      {
        id: 'note-1',
        clientId: CLIENT_ID,
        noteType: 'EXCEL_COMMENT',
        originSheet: 'PRINCIPAL',
        originCell: 'F42',
        content: 'Fraccionamiento cuota vence los 28',
        createdAt: '2026-11-28',
      },
    ],
    lifecycleHistory: [
      {
        id: 'hist-1',
        previousStatus: 'EN_TRAMITE',
        newStatus: 'ACTIVO',
        posibleRetornoSnapshot: false,
        reason: 'Ficha RUC activada',
        changedByName: 'J. Mendoza',
        changedAt: '2026-11-01',
      },
    ],
    campaigns: [
      {
        id: 'camp-1',
        campaignName: 'PDT 621 / SIRE Noviembre',
        periodYm: '2026-11',
        dueDate: '2026-12-14',
        semaphoreStatus: 'POR_VENCER',
      },
    ],
    downloads: [
      {
        id: 'dl-1',
        clientId: CLIENT_ID,
        portalCode: 'SUNAT_NP_DECLARA_FACIL',
        periodYm: '2026-11',
        fileName: 'Constancia_621.pdf',
        relativePath: '2026\\11-Noviembre\\Constancia_621.pdf',
        fullPath: 'C:\\Estudio\\2026\\11-Noviembre\\Constancia_621.pdf',
        downloadedByName: 'Ana Morales',
        downloadedAt: '2026-11-25',
      },
    ],
    dynamicFields: [
      {
        fieldDefId: 'df-1',
        fieldKey: 'sector_economico',
        label: 'Sector Economico',
        fieldType: 'TEXT',
        valueText: 'Agroindustria',
      },
    ],
  });
}

describe('F1-S7B Matriz de Visibilidad por Rol, Boveda, Ficha 360 y Z-Order Guard', () => {
  const writeTextMock = vi.fn(async () => undefined);

  beforeEach(() => {
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.setState({ bootstrap: null });
    useWorkspaceStore.getState().resetWorkspaceState();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });
    writeTextMock.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('ACCOUNTANT_WORKER sin pase tiene 0 botones Revelar/Copiar y 0 secretos en DOM; Pase Temporal habilita y oculta en <1s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-11-29T15:00:00.000Z'));

    seedClient360(true);
    useAuthSessionStore
      .getState()
      .setSessionUser(
        makeProfile('ACCOUNTANT_WORKER', { canViewSecretsDirect: false, secretScope: 'NONE' }),
      );
    useWorkspaceStore.getState().setSelectedClientIdFor360(CLIENT_ID);

    const revealVaultSecret = vi.fn(async () => ({
      vaultEntryId: VAULT_SOL_ID,
      clientId: CLIENT_ID,
      usernamePlain: 'MODPIURA1',
      secretPlain: TEST_SECRET,
    }));

    const { container } = render(
      <App
        bridge={createDesktopBridge({ revealVaultSecret })}
        initialBootstrap={makeBootstrap()}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('client-360-drawer')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('client-360-tab-vault'));

    expect(screen.getByTestId('vault-blind-launch-btn')).toBeInTheDocument();
    expect(screen.getByTestId('vault-request-pass-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('vault-reveal-secret-btn')).toBeNull();
    expect(screen.queryByTestId('vault-copy-secret-btn')).toBeNull();
    expect(container.innerHTML).not.toContain(TEST_SECRET);
    expect(revealVaultSecret).not.toHaveBeenCalled();

    // Se aprueba Pase Temporal (pass:resolved) -> monta contador, Revelar y Copiar
    act(() => {
      useWorkspaceStore.getState().applyTempPassEvent({
        passId: 'pass-01',
        clientId: CLIENT_ID,
        vaultEntryId: VAULT_SOL_ID,
        status: 'APROBADO',
        durationPreset: '15_MIN',
        expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      });
    });

    expect(screen.getByTestId('vault-pass-countdown')).toBeInTheDocument();
    expect(screen.getByTestId('vault-reveal-secret-btn')).toBeInTheDocument();
    expect(screen.getByTestId('vault-copy-secret-btn')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('vault-reveal-secret-btn'));
    await waitFor(() => expect(container.innerHTML).toContain(TEST_SECRET));

    // Expira por reloj (< 1s) -> desaparecen botones y secreto del DOM inmediatamente
    act(() => {
      vi.advanceTimersByTime(15 * 60_000 + 600);
    });
    expect(screen.queryByTestId('vault-reveal-secret-btn')).toBeNull();
    expect(screen.queryByTestId('vault-copy-secret-btn')).toBeNull();
    expect(screen.queryByTestId('vault-pass-countdown')).toBeNull();
    expect(container.innerHTML).not.toContain(TEST_SECRET);

    // Re-habilitar y probar revocacion instantanea (pass:revoked)
    act(() => {
      useWorkspaceStore.getState().applyTempPassEvent({
        passId: 'pass-02',
        clientId: CLIENT_ID,
        vaultEntryId: VAULT_SOL_ID,
        status: 'APROBADO',
        durationPreset: '15_MIN',
        expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      });
    });
    expect(screen.getByTestId('vault-reveal-secret-btn')).toBeInTheDocument();
    act(() => {
      useWorkspaceStore.getState().applyTempPassEvent({
        passId: 'pass-02',
        status: 'REVOCADO',
      });
    });
    expect(screen.queryByTestId('vault-reveal-secret-btn')).toBeNull();
  });

  it('SUPERADMIN, OPERATIONAL_ADMIN y TRUSTED_REMOTE_ADMIN respetan secret_scope y auto-limpian en 30s; TECH_SUPPORT bloqueado', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    seedClient360(true);
    const revealVaultSecret = vi.fn(async () => ({
      vaultEntryId: VAULT_SOL_ID,
      clientId: CLIENT_ID,
      usernamePlain: 'MODPIURA1',
      secretPlain: TEST_SECRET,
    }));

    // 1. SUPERADMIN: revela y auto-enmascara a los 30s; copia con banner 30s y autolimpieza
    useAuthSessionStore.getState().setSessionUser(makeProfile('SUPERADMIN'));
    useWorkspaceStore.getState().setSelectedClientIdFor360(CLIENT_ID);
    const { container } = render(
      <App
        bridge={createDesktopBridge({ revealVaultSecret })}
        initialBootstrap={makeBootstrap()}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('client-360-drawer')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('client-360-tab-vault'));

    fireEvent.click(screen.getByTestId('vault-reveal-secret-btn'));
    await waitFor(() => expect(container.innerHTML).toContain(TEST_SECRET));
    fireEvent.click(screen.getByTestId('vault-copy-secret-btn'));
    expect(await screen.findByTestId('vault-clipboard-wipe-banner')).toHaveTextContent('30 s');
    expect(writeTextMock).toHaveBeenCalledWith(TEST_SECRET);

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(container.innerHTML).not.toContain(TEST_SECRET);
    expect(screen.queryByTestId('vault-clipboard-wipe-banner')).toBeNull();
    expect(writeTextMock).toHaveBeenLastCalledWith('');

    // 2. TRUSTED_REMOTE_ADMIN en alcance vs fuera de alcance
    act(() => {
      useAuthSessionStore.getState().setSessionUser(
        makeProfile('TRUSTED_REMOTE_ADMIN', {
          canViewSecretsDirect: true,
          secretScope: 'ASSIGNED',
        }),
      );
      useWorkspaceStore.getState().setSelectedClientIdFor360(CLIENT_ID);
    });
    expect(screen.getByTestId('vault-reveal-secret-btn')).toBeInTheDocument();

    act(() => {
      useWorkspaceStore
        .getState()
        .updateClientRecord(CLIENT_ID, { isAssignedToCurrentUser: false });
    });
    expect(screen.queryByTestId('vault-reveal-secret-btn')).toBeNull();

    // 3. OPERATIONAL_ADMIN habilitado puede revelar
    act(() => {
      useAuthSessionStore
        .getState()
        .setSessionUser(
          makeProfile('OPERATIONAL_ADMIN', { canViewSecretsDirect: true, secretScope: 'GLOBAL' }),
        );
      useWorkspaceStore.getState().setSelectedClientIdFor360(CLIENT_ID);
    });
    expect(screen.getByTestId('vault-reveal-secret-btn')).toBeInTheDocument();

    // 4. TECH_SUPPORT bloqueado de Ficha 360 y Boveda
    act(() => {
      useAuthSessionStore
        .getState()
        .setSessionUser(
          makeProfile('TECH_SUPPORT', { canViewSecretsDirect: false, secretScope: 'NONE' }),
        );
      useWorkspaceStore.getState().setSelectedClientIdFor360(CLIENT_ID);
    });
    expect(screen.queryByTestId('client-360-drawer')).toBeNull();
    expect(screen.queryByTestId('vault-reveal-secret-btn')).toBeNull();
  });

  it('valida posible_retorno solo en SUSPENDIDO_TEMPORAL, LifecycleModal, 5 pestanas y Z-Order Guard con Esc', async () => {
    seedClient360(true);
    useAuthSessionStore.getState().setSessionUser(makeProfile('SUPERADMIN'));
    useWorkspaceStore.getState().setSelectedClientIdFor360(CLIENT_ID);

    const callOrder: Array<{ occluded: boolean; drawerInDomAtCall: boolean }> = [];
    const bridge = createDesktopBridge({
      setPortalOverlayState: vi.fn(async (payload) => {
        callOrder.push({
          occluded: payload.occluded,
          drawerInDomAtCall: Boolean(document.querySelector('[data-testid="client-360-drawer"]')),
        });
      }),
    });

    render(<App bridge={bridge} initialBootstrap={makeBootstrap()} />);
    await waitFor(() => expect(screen.getByTestId('client-360-drawer')).toBeInTheDocument());

    // Z-Order Guard: occluded:true se disparo ANTES de montar el drawer
    expect(callOrder[0]).toEqual({ occluded: true, drawerInDomAtCall: false });

    // Pestana 1 Resumen (S/), Pestana 3 Notas (Origen: PRINCIPAL!F42), Pestana 4 Evidencias, Pestana 5 Dinamicos
    expect(screen.getByTestId('client-360-panel-summary')).toHaveTextContent('S/ 12,450.50');
    fireEvent.click(screen.getByTestId('client-360-tab-notes'));
    expect(screen.getByTestId('note-excel-origin-PRINCIPAL-F42')).toHaveTextContent(
      'Origen: PRINCIPAL!F42',
    );
    fireEvent.click(screen.getByTestId('client-360-tab-evidences'));
    expect(screen.getByText('Constancia_621.pdf')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('client-360-tab-dynamic'));
    expect(screen.getByDisplayValue('Agroindustria')).toBeInTheDocument();

    // client-posible-retorno-checkbox deshabilitado en ACTIVO; se habilita al pasar a SUSPENDIDO_TEMPORAL
    const retornoCheckbox = screen.getByTestId('client-posible-retorno-checkbox');
    expect(retornoCheckbox).toBeDisabled();

    fireEvent.change(screen.getByTestId('client-lifecycle-select'), {
      target: { value: 'SUSPENDIDO_TEMPORAL' },
    });
    expect(screen.getByTestId('client-lifecycle-modal')).toBeInTheDocument();
    expect(screen.getByTestId('lifecycle-confirm-btn')).toBeDisabled();

    fireEvent.change(screen.getByTestId('lifecycle-reason-input'), {
      target: { value: 'Cierre temporal por remodelacion' },
    });
    fireEvent.click(screen.getByTestId('lifecycle-modal-posible-retorno'));
    expect(screen.getByTestId('lifecycle-confirm-btn')).toBeEnabled();
    fireEvent.click(screen.getByTestId('lifecycle-confirm-btn'));

    await waitFor(() => expect(screen.queryByTestId('client-lifecycle-modal')).toBeNull());
    expect(screen.getByTestId('client-posible-retorno-checkbox')).toBeEnabled();
    expect(screen.getByTestId('client-posible-retorno-checkbox')).toBeChecked();

    // Esc cierra Drawer 360 y restaura occluded: false
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('client-360-drawer')).toBeNull());
    await waitFor(() => expect(callOrder.at(-1)?.occluded).toBe(false));
  });

  it('opera CRUD completo y rehabilitacion en Boveda 360 para Admins, oculta para Worker, bloquea Offline y sin duplicados', async () => {
    seedClient360(true);
    const rejId = '33333333-3333-4333-8333-333333333332';
    const mailId = '33333333-3333-4333-8333-333333333333';
    useWorkspaceStore.getState().setClient360Detail(CLIENT_ID, {
      vaultEntries: [
        {
          id: rejId,
          clientId: CLIENT_ID,
          portalCode: 'AFPNET',
          label: 'AFPNET',
          usernameMasked: 'AFP_USER',
          usernamePlain: 'AFP_USER',
          healthStatus: 'RECHAZADA',
          lastLoginAt: null,
        },
        {
          id: mailId,
          clientId: CLIENT_ID,
          portalCode: 'EMAIL_CLIENTE',
          label: 'Correo del Cliente',
          usernameMasked: 'demo@empresa.pe',
          usernamePlain: 'demo@empresa.pe',
          healthStatus: 'OK',
          lastLoginAt: null,
        },
      ],
    });
    const saveVaultEntry = vi.fn(async (p) => ({
      id: '33333333-3333-4333-8333-333333333339',
      clientId: p.clientId,
      portalCode: p.portalCode,
      label: p.label,
      usernameMasked: p.usernamePlain,
      usernamePlain: p.usernamePlain,
      healthStatus: 'SIN_VERIFICAR' as const,
      lastLoginAt: null,
    }));
    const updateVaultEntry = vi.fn(async (p) => ({
      id: p.entryId,
      clientId: p.clientId,
      portalCode: p.portalCode,
      label: p.label,
      usernameMasked: p.usernamePlain,
      usernamePlain: p.usernamePlain,
      healthStatus: 'SIN_VERIFICAR' as const,
      lastLoginAt: null,
    }));
    const rehabilitateVaultEntry = vi.fn(async (p) => ({
      vaultEntryId: p.vaultEntryId,
      clientId: CLIENT_ID,
      healthStatus: 'SIN_VERIFICAR' as const,
    }));
    const deleteVaultEntry = vi.fn(async (p) => ({
      ok: true,
      deletedId: p.entryId,
      clientId: p.clientId,
    }));

    useAuthSessionStore
      .getState()
      .setSessionUser(
        makeProfile('OPERATIONAL_ADMIN', { canViewSecretsDirect: true, secretScope: 'GLOBAL' }),
      );
    useWorkspaceStore.getState().setSelectedClientIdFor360(CLIENT_ID);

    render(
      <App
        bridge={createDesktopBridge({
          saveVaultEntry,
          updateVaultEntry,
          rehabilitateVaultEntry,
          deleteVaultEntry,
        })}
        initialBootstrap={makeBootstrap()}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('client-360-drawer')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('client-360-tab-vault'));

    const afpRow = screen.getByTestId('vault-memory-row-AFPNET');
    expect(afpRow).toHaveTextContent('AFPnet');
    expect(afpRow.textContent).not.toContain('AFPNET');

    fireEvent.click(screen.getByTestId('vault-add-entry-btn'));
    expect(await screen.findByTestId('vault-entry-form-modal')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('vault-form-username'), { target: { value: 'SOLUSER99' } });
    fireEvent.change(screen.getByTestId('vault-form-secret'), { target: { value: 'SolClave#99' } });
    fireEvent.click(screen.getByTestId('vault-form-submit'));
    await waitFor(() => expect(saveVaultEntry).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByTestId('vault-entry-form-modal')).toBeNull());
    expect(screen.getByTestId('vault-memory-row-SUNAT_SOL')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('vault-rehabilitate-entry-AFPNET'));
    await waitFor(() =>
      expect(rehabilitateVaultEntry).toHaveBeenCalledWith({ vaultEntryId: rejId }),
    );

    fireEvent.click(screen.getByTestId('vault-edit-entry-AFPNET'));
    expect(await screen.findByTestId('vault-entry-form-modal')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('vault-form-secret'), { target: { value: 'NewAfp#2026' } });
    fireEvent.click(screen.getByTestId('vault-form-submit'));
    await waitFor(() => expect(updateVaultEntry).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByTestId('vault-delete-entry-EMAIL_CLIENTE'));
    fireEvent.click(screen.getByTestId('vault-confirm-delete-EMAIL_CLIENTE'));
    await waitFor(() => expect(deleteVaultEntry).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByTestId('vault-memory-row-EMAIL_CLIENTE')).toBeNull());

    act(() => useAuthSessionStore.getState().setTransportMode('OFFLINE_READONLY'));
    expect(screen.getByTestId('vault-add-entry-btn')).toBeDisabled();

    act(() => {
      useAuthSessionStore.getState().setTransportMode('LOCAL_SERVER');
      useAuthSessionStore.getState().setSessionUser(makeProfile('ACCOUNTANT_WORKER'));
    });
    expect(screen.queryByTestId('vault-add-entry-btn')).toBeNull();
    expect(screen.queryByTestId('vault-edit-entry-AFPNET')).toBeNull();
    expect(screen.queryByTestId('vault-delete-entry-AFPNET')).toBeNull();
  });
});
