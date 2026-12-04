// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeRucCheckDigit, type UserRole } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import { App } from '../../apps/desktop/src/renderer/App';
import { LoginScreen } from '../../apps/desktop/src/renderer/features/auth/LoginScreen';
import { TechSupportLoginGate } from '../../apps/desktop/src/renderer/features/diagnostics/TechSupportLoginGate';
import { PinLockScreen } from '../../apps/desktop/src/renderer/features/shell/PinLockScreen';
import { useActivePopoverStore } from '../../apps/desktop/src/renderer/hooks/useActivePopoverStore';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useModalDraftStore } from '../../apps/desktop/src/renderer/hooks/useModalDraftStore';
import { useWorkspaceStore } from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';

const mkRuc = (p10: string): string => `${p10}${computeRucCheckDigit(p10)}`;

const makeUser = (role: UserRole): AuthUserProfile => ({
  id: '00000000-0000-4000-8000-000000000001',
  username: role.toLowerCase(),
  fullName: 'Contadora Principal',
  role,
  canViewSecretsDirect: role === 'SUPERADMIN',
  secretScope: role === 'SUPERADMIN' ? 'GLOBAL' : 'NONE',
  offlineCachePolicy: role === 'ACCOUNTANT_WORKER' ? 'DIRECTORY_ONLY' : 'FULL_READONLY',
});

const makeBootstrap = (patch?: Partial<BootstrapResponse>): BootstrapResponse => ({
  isConfigured: true,
  requiresLogin: false,
  nodeRole: 'SERVER_MAIN',
  serverState: 'RUNNING',
  serverPort: 4820,
  lanIp: '192.168.1.42',
  downloadsRootPath: 'C:\\Documentos\\Carpeta_Estudio',
  appVersion: '0.1.0',
  transportMode: 'LOCAL_SERVER',
  license: {
    mode: 'PILOT_OPEN',
    lifecycleState: 'PILOT_OPEN',
    planTier: 'PILOT_OPEN',
    billingCycle: 'PILOT',
    licenseId: null,
    studioName: null,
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
    studioName: 'Estudio Contable Piura S.A.C.',
    studioRuc: mkRuc('2060123456'),
    commercialBrand: 'Piura Contadores',
    logoPath: null,
    brandAccentHex: '#1E40AF',
  },
  ...patch,
});

describe('UAT-03A PasswordInput, Onboarding Pasos 1-4 y CreateClientModal Tablero 0-9', () => {
  beforeEach(() => {
    document.documentElement.style.removeProperty('--cc-brand-primary');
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

  it('alterna ojo animado PasswordInput con tabIndex=-1 en LoginScreen, PinLockScreen y TechSupportLoginGate', async () => {
    const user = userEvent.setup();
    const onLogin = vi.fn(async () => ({
      user: makeUser('SUPERADMIN'),
      bootstrap: makeBootstrap(),
    }));
    const { unmount } = render(
      <LoginScreen
        bridge={createDesktopBridge({ loginWithCredentials: onLogin })}
        bootstrap={makeBootstrap({ requiresLogin: true })}
        onAuthenticated={vi.fn()}
        onBootstrapRefreshed={vi.fn()}
      />,
    );
    const loginSecret = screen.getByTestId('login-secret-input') as HTMLInputElement;
    const loginToggle = screen.getByTestId('login-secret-toggle-visibility');
    expect(loginSecret.type).toBe('password');
    expect(loginToggle).toHaveAttribute('tabindex', '-1');
    await user.click(loginToggle);
    expect(loginSecret.type).toBe('text');
    expect(loginToggle).toHaveAttribute('aria-pressed', 'true');
    await user.type(screen.getByTestId('login-username-input'), 'admin');
    await user.type(loginSecret, 'Clave1234{Enter}');
    await waitFor(() => expect(onLogin).toHaveBeenCalledTimes(1));
    unmount();

    const pinVerify = vi.fn(async () => ({ ok: true }));
    const pinUnlock = render(
      <PinLockScreen
        open
        currentUser={makeUser('SUPERADMIN')}
        failedAttempts={0}
        requiresMasterPassword={false}
        onVerifyUnlock={pinVerify}
        onRecordFailure={vi.fn()}
        onUnlocked={vi.fn()}
      />,
    );
    const pinInput = screen.getByTestId('pin-lock-input') as HTMLInputElement;
    const pinToggle = screen.getByTestId('pin-lock-toggle-visibility');
    expect(pinInput.type).toBe('password');
    expect(pinToggle).toHaveAttribute('tabindex', '-1');
    await user.click(pinToggle);
    expect(pinInput.type).toBe('text');
    pinUnlock.unmount();

    render(
      <TechSupportLoginGate
        isContingencyOffline={false}
        submitting={false}
        error={null}
        onAuthenticate={vi.fn(async () => undefined)}
      />,
    );
    const techInput = screen.getByTestId('tech-login-key') as HTMLInputElement;
    const techToggle = screen.getByTestId('tech-login-key-toggle-visibility');
    expect(techInput.type).toBe('password');
    expect(techToggle).toHaveAttribute('tabindex', '-1');
    await user.click(techToggle);
    expect(techInput.type).toBe('text');
  });

  it('blinda Onboarding Pasos 1-4: limpia alerta en vivo, Examinar IPC, color picker, checklist, Paso 3 sin Volver y resumen LAN', async () => {
    const validRuc = mkRuc('2060123456');
    const pickedFolder = 'D:\\SUNAT_Descargas_Estudio';
    const selectDirectory = vi.fn(async () => ({ canceled: false, directoryPath: pickedFolder }));
    const bootstrapServerStudio = vi.fn(async (input) => ({
      bootstrap: makeBootstrap({
        isConfigured: true,
        requiresLogin: false,
        lanIp: '192.168.1.42',
        downloadsRootPath: input.downloadsRootPath,
        studioSettingsPublic: {
          studioName: input.studioName,
          studioRuc: input.studioRuc,
          commercialBrand: input.commercialBrand,
          logoPath: null,
          brandAccentHex: input.brandAccentHex,
        },
      }),
      adminUser: makeUser('SUPERADMIN'),
      recoveryKey: 'ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-2345-9876',
    }));

    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });
    render(
      <App
        bridge={createDesktopBridge({ selectDirectory, bootstrapServerStudio })}
        initialBootstrap={makeBootstrap({
          isConfigured: false,
          nodeRole: 'UNCONFIGURED',
          serverState: 'STOPPED',
          studioSettingsPublic: null,
        })}
      />,
    );
    expect(screen.getByTestId('onboarding-primary-start-badge')).toHaveTextContent(
      /primera computadora del estudio/i,
    );
    expect(screen.getByText(/1 PC Principal/i)).toBeInTheDocument();

    await user.click(screen.getByTestId('onboarding-select-server-btn'));
    expect(screen.getByTestId('onboarding-setup-stepper')).toHaveTextContent('1. Estudio');
    expect(screen.getByTestId('onboarding-setup-stepper')).toHaveTextContent('2. Jefe del Estudio');
    expect(screen.getByTestId('onboarding-setup-stepper')).toHaveTextContent('3. Resguardo');
    expect(screen.getByText(/constancias PDF por empresa/i)).toBeInTheDocument();
    expect(screen.getByText('Elegir color')).toBeInTheDocument();
    await user.click(screen.getByTestId('onboarding-server-step1-next-btn'));
    expect(screen.getByTestId('onboarding-server-error-alert')).toHaveTextContent(/Razón Social/i);

    await user.type(screen.getByTestId('onboarding-studio-name-input'), 'Estudio Norte S.A.C.');
    expect(screen.queryByTestId('onboarding-server-error-alert')).toBeNull();

    await user.type(screen.getByTestId('onboarding-studio-ruc-input'), validRuc);
    await user.click(screen.getByTestId('onboarding-downloads-browse-btn'));
    expect(selectDirectory).toHaveBeenCalledTimes(1);
    const dirInput = screen.getByTestId('onboarding-downloads-root-input') as HTMLInputElement;
    expect(dirInput.value).toBe(pickedFolder);
    expect(dirInput.title).toBe(pickedFolder);

    fireEvent.change(screen.getByTestId('onboarding-brand-color-picker'), {
      target: { value: '#047857' },
    });
    expect(document.documentElement.style.getPropertyValue('--cc-brand-primary')).toBe('#047857');

    await user.click(screen.getByTestId('onboarding-server-step1-next-btn'));
    await user.type(screen.getByTestId('onboarding-admin-fullname-input'), 'Lucía Gómez');
    await user.type(screen.getByTestId('onboarding-admin-username-input'), 'lgomez');

    const pwInput = screen.getByTestId('onboarding-admin-password-input') as HTMLInputElement;
    await user.click(screen.getByTestId('onboarding-admin-password-input-toggle-visibility'));
    expect(pwInput.type).toBe('text');
    await user.type(pwInput, 'Clave1234');
    expect(screen.getByTestId('onboarding-password-checklist')).toHaveTextContent(
      'Mínimo 8 caracteres (obligatorio)',
    );

    await user.type(screen.getByTestId('onboarding-admin-password-confirm-input'), 'Clave1234');
    expect(screen.getByTestId('onboarding-password-match-status')).toHaveTextContent(
      'Las contraseñas coinciden',
    );

    await user.type(screen.getByTestId('onboarding-admin-pin-input'), '12ab34');
    expect((screen.getByTestId('onboarding-admin-pin-input') as HTMLInputElement).value).toBe(
      '1234',
    );
    expect(screen.getByTestId('onboarding-pin-counter')).toHaveTextContent('4/6 dígitos');
    expect(screen.getByText(/bloquear su pantalla en segundos con Ctrl\+L/i)).toBeInTheDocument();
    expect(screen.getByText(/Clave de Soporte Técnico \(Opcional\)/i)).toBeInTheDocument();

    await user.click(screen.getByTestId('onboarding-server-submit-btn'));
    const confirmModal = await screen.findByTestId('onboarding-confirm-modal');
    expect(confirmModal.parentElement).toBe(document.body);
    expect(confirmModal).toHaveTextContent('Estudio Norte S.A.C.');
    expect(confirmModal).toHaveTextContent('Administración → Marca Blanca');
    await user.click(screen.getByTestId('onboarding-confirm-cancel-btn'));
    expect(screen.queryByTestId('onboarding-confirm-modal')).toBeNull();
    expect((screen.getByTestId('onboarding-admin-username-input') as HTMLInputElement).value).toBe(
      'lgomez',
    );
    await user.click(screen.getByTestId('onboarding-server-submit-btn'));
    await user.click(await screen.findByTestId('onboarding-confirm-create-btn'));
    await waitFor(() =>
      expect(screen.getByTestId('onboarding-step-3-badge')).toHaveTextContent('Paso 3 de 3'),
    );
    expect(screen.getByText(/Su Seguro Maestro de Bóveda/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Volver/i })).toBeNull();
    expect(screen.getByTestId('onboarding-recovery-print-sheet')).toBeInTheDocument();

    await user.type(screen.getByTestId('onboarding-recovery-confirm-input'), '1111');
    expect(screen.getByTestId('onboarding-recovery-match-status')).toHaveTextContent(
      /No coincide/i,
    );
    await user.clear(screen.getByTestId('onboarding-recovery-confirm-input'));
    await user.type(screen.getByTestId('onboarding-recovery-confirm-input'), '9876');
    expect(screen.getByTestId('onboarding-recovery-match-status')).toHaveTextContent(
      /verificados/i,
    );
    await user.click(screen.getByTestId('onboarding-recovery-checkbox'));
    await user.click(screen.getByTestId('onboarding-recovery-finish-btn'));

    const summary = await screen.findByTestId('onboarding-server-ready-summary');
    expect(summary).toHaveTextContent('Estudio Norte S.A.C.');
    expect(summary).toHaveTextContent(validRuc);
    expect(summary).toHaveTextContent(pickedFolder);
    expect(summary).toHaveTextContent('192.168.1.42:4820');
    const pathDd = summary.querySelector(`dd[title="${pickedFolder.replace(/\\/g, '\\\\')}"]`);
    expect(pathDd).not.toBeNull();
    expect(pathDd).not.toHaveClass('truncate');
    expect(pathDd).toHaveClass('break-words');
    expect(summary).toHaveTextContent(/PC de Trabajo/i);
    expect(screen.getByTestId('onboarding-next-step-recommendation')).toHaveTextContent(
      /importe ahora su libro Excel/i,
    );
    await user.click(screen.getByTestId('onboarding-copy-lan-ip-btn'));
    expect(writeTextMock).toHaveBeenCalledWith('192.168.1.42:4820');
    expect(screen.getByTestId('onboarding-copy-lan-ip-btn')).toHaveTextContent('Copiado');
  });

  it('opera RestoreCcbakStep (Examinar IPC, 16 bloques hex, visibilidad, errores) y autorrelleno de ClientPairingSteps', async () => {
    const selectFile = vi.fn(async () => ({
      canceled: false,
      filePath: 'E:\\Respaldos\\estudio_2026.ccbak',
      fileName: 'estudio_2026.ccbak',
    }));
    const restoreCcbak = vi
      .fn()
      .mockRejectedValueOnce(
        new Error(
          "Error invoking remote method 'backup:restore-ccbak': Error: INVALID_CREDENTIALS",
        ),
      )
      .mockResolvedValueOnce({
        ok: true,
        message: 'Respaldo restaurado (42 clientes).',
      })
      .mockResolvedValueOnce({
        ok: true,
        message: 'Respaldo restaurado con contraseña del Jefe.',
        generatedRecoveryKey:
          'F1E2-D3C4-B5A6-9788-7960-5142-3324-1506-ABCD-EF01-2345-6789-9988-7766-5544-3322',
      });
    const getBootstrap = vi.fn(async () =>
      makeBootstrap({
        isConfigured: true,
        requiresLogin: true,
        nodeRole: 'SERVER_MAIN',
        serverState: 'RUNNING',
      }),
    );

    const user = userEvent.setup();
    const { unmount: unmountRestore1 } = render(
      <App
        bridge={createDesktopBridge({
          selectFile,
          restoreCcbak,
          getBootstrap,
          discoverMdnsServers: vi.fn(async () => [
            {
              serverName: 'PC-PRINCIPAL-OFICINA',
              host: '10.46.84.180',
              port: 4820,
              transportHint: 'LAN' as const,
              latencyMs: 3,
            },
          ]),
        })}
        initialBootstrap={makeBootstrap({
          isConfigured: false,
          nodeRole: 'UNCONFIGURED',
          serverState: 'STOPPED',
          studioSettingsPublic: null,
        })}
      />,
    );

    await user.click(screen.getByTestId('onboarding-select-client-btn'));
    expect(screen.getByText(/Paso 1 de 3/i)).toBeInTheDocument();
    const hostInput = screen.getByTestId('onboarding-pairing-host-input') as HTMLInputElement;
    expect(hostInput.value).toBe('');
    await user.click(await screen.findByText('PC-PRINCIPAL-OFICINA'));
    expect(hostInput.value).toBe('10.46.84.180');
    await user.click(screen.getByRole('button', { name: /Volver/i }));

    await user.click(screen.getByTestId('onboarding-restore-ccbak-btn'));
    expect(screen.getByText(/Paso 1 de 2/i)).toBeInTheDocument();
    expect(screen.getByText(/Paso 2 de 2/i)).toBeInTheDocument();
    expect(screen.getByTestId('onboarding-restore-usage-note')).toHaveTextContent(
      /formateó la PC o migró a un equipo nuevo/i,
    );
    expect(screen.getByTestId('onboarding-restore-tab-admin')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.click(screen.getByTestId('onboarding-restore-browse-btn'));
    expect(selectFile).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'PATH_ONLY',
        filters: [{ name: 'Respaldos ContabCore', extensions: ['ccbak'] }],
      }),
    );
    expect(screen.getByTestId('onboarding-restore-path-input')).toHaveValue(
      'E:\\Respaldos\\estudio_2026.ccbak',
    );

    await user.click(screen.getByTestId('onboarding-restore-tab-key'));
    const keyInput = screen.getByTestId('onboarding-restore-key-input') as HTMLInputElement;
    expect(keyInput.type).toBe('password');
    expect(keyInput.placeholder.split('-')).toHaveLength(16);
    await user.click(screen.getByTestId('onboarding-restore-key-toggle'));
    expect(keyInput.type).toBe('text');

    fireEvent.change(keyInput, { target: { value: 'abcd1234' } });
    await user.click(screen.getByTestId('onboarding-restore-submit-btn'));
    expect(screen.getByTestId('onboarding-restore-error')).toHaveTextContent(/64 caracteres/i);

    const raw64 = 'a1b2 c3d4-e5f6 7890-1234-5678 9abc-def0-0f1e-2d3c-4b5a-6978-8796-a5b4-c3d2-e1f0';
    fireEvent.change(keyInput, { target: { value: raw64 } });
    expect(screen.getByTestId('onboarding-restore-key-counter')).toHaveTextContent(
      '64/64 caracteres hex (16 bloques)',
    );
    expect(keyInput.value.split('-')).toHaveLength(16);

    await user.click(screen.getByTestId('onboarding-restore-submit-btn'));
    expect(await screen.findByTestId('onboarding-restore-error')).not.toHaveTextContent(
      'Error invoking remote method',
    );

    await user.click(screen.getByTestId('onboarding-restore-submit-btn'));
    expect(await screen.findByTestId('login-screen')).toBeInTheDocument();
    unmountRestore1();

    render(
      <App
        bridge={createDesktopBridge({ selectFile, restoreCcbak, getBootstrap })}
        initialBootstrap={makeBootstrap({
          isConfigured: false,
          nodeRole: 'UNCONFIGURED',
          serverState: 'STOPPED',
          studioSettingsPublic: null,
        })}
      />,
    );
    await user.click(screen.getByTestId('onboarding-restore-ccbak-btn'));
    await user.click(screen.getByTestId('onboarding-restore-browse-btn'));
    await user.type(screen.getByTestId('onboarding-restore-admin-username-input'), 'jefe');
    await user.type(
      screen.getByTestId('onboarding-restore-admin-password-input'),
      'ClaveMaestra99',
    );
    await user.click(screen.getByTestId('onboarding-restore-submit-btn'));
    expect(await screen.findByTestId('onboarding-restore-generated-key-panel')).toBeInTheDocument();
    expect(screen.getByTestId('onboarding-restore-generated-key-blocks').children).toHaveLength(16);
    expect(screen.queryByTestId('login-screen')).toBeNull();
    await user.click(screen.getByTestId('onboarding-restore-continue-login-btn'));
    expect(await screen.findByTestId('login-screen')).toBeInTheDocument();
  });

  it('crea contribuyentes desde Tablero 0-9 respetando RBAC, OverlayOcclusionProvider, Mod 11, En Trámite, 409 y Offline', async () => {
    const validRuc = mkRuc('2010007097');
    const occlusionTimeline: Array<{ occluded: boolean; modalMounted: boolean }> = [];
    const createClient = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('CLIENT_RUC_DUPLICATE'), { status: 409 }))
      .mockImplementation(async (input) => ({
        id: `cli-${input.ruc ?? 'tramite'}`,
        ruc: input.ruc,
        razon_social: input.razonSocial,
        lifecycle_status: input.lifecycleStatus,
        regimen: input.regimen,
        plame_mode: input.plameMode ?? 'NO',
        sire_afecto: input.sireAfecto ? 1 : 0,
        es_prico: input.esPrico ? 1 : 0,
        posible_retorno: input.posibleRetorno ? 1 : 0,
      }));

    useAuthSessionStore.getState().setSessionUser(makeUser('ACCOUNTANT_WORKER'));
    const workerView = render(
      <App bridge={createDesktopBridge({ createClient })} initialBootstrap={makeBootstrap()} />,
    );
    expect(screen.queryByRole('button', { name: /Registrar Primer Contribuyente/i })).toBeNull();
    workerView.unmount();

    useAuthSessionStore.getState().setSessionUser(makeUser('OPERATIONAL_ADMIN'));
    render(
      <App
        bridge={createDesktopBridge({
          createClient,
          setPortalOverlayState: vi.fn(async (p) => {
            occlusionTimeline.push({
              occluded: p.occluded,
              modalMounted: Boolean(
                document.querySelector('[data-testid="board-create-client-modal"]'),
              ),
            });
          }),
        })}
        initialBootstrap={makeBootstrap()}
      />,
    );

    const user = userEvent.setup();
    await user.click(screen.getByTestId('board-register-first-client-btn'));
    expect(await screen.findByTestId('board-create-client-modal')).toBeInTheDocument();
    expect(screen.getByTestId('create-client-sol-toggle')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByTestId('create-client-sol-secret')).toBeNull();
    expect(screen.getByTestId('create-client-sol-toggle')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByTestId('create-client-sol-secret')).toBeNull();
    expect(occlusionTimeline[0]).toEqual({ occluded: true, modalMounted: false });

    await user.type(screen.getByTestId('create-client-ruc-input'), '20100070979');
    expect(screen.getByTestId('create-client-ruc-status')).toHaveTextContent(
      /Dígito verificador inválido/i,
    );
    expect(screen.getByTestId('create-client-submit-btn')).toBeDisabled();

    await user.clear(screen.getByTestId('create-client-ruc-input'));
    await user.type(screen.getByTestId('create-client-ruc-input'), validRuc);
    await user.type(screen.getByTestId('create-client-razon-input'), 'EMPRESA DUPLICADA SAC');
    await user.click(screen.getByTestId('create-client-submit-btn'));
    expect(await screen.findByTestId('create-client-error-alert')).toHaveTextContent(
      /Ya existe un contribuyente registrado/i,
    );

    await user.click(screen.getByTestId('create-client-submit-btn'));
    await waitFor(() => expect(screen.queryByTestId('board-create-client-modal')).toBeNull());
    expect(occlusionTimeline.at(-1)?.occluded).toBe(false);
    expect(await screen.findByText('EMPRESA DUPLICADA SAC')).toBeInTheDocument();

    await user.click(screen.getByTestId('board-new-client-btn'));
    await screen.findByTestId('board-create-client-modal');
    await user.click(screen.getByTestId('create-client-entramite-checkbox'));
    expect(screen.getByTestId('create-client-ruc-input')).toBeDisabled();
    await user.type(screen.getByTestId('create-client-razon-input'), 'NUEVA EN TRAMITE EIRL');
    await user.click(screen.getByTestId('create-client-submit-btn'));
    expect(await screen.findByText('NUEVA EN TRAMITE EIRL')).toBeInTheDocument();

    act(() => useAuthSessionStore.getState().setTransportMode('OFFLINE_READONLY'));
    expect(screen.getByTestId('board-new-client-btn')).toBeDisabled();
  });
});
