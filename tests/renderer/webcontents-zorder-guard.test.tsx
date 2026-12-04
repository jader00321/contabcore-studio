// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeRucCheckDigit, type UserRole } from '@contabcore/shared';
import type { BootstrapResponse, IpcEventPushPayload } from '@contabcore/shared/contracts/ipc';
import { App } from '../../apps/desktop/src/renderer/App';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';

function buildBootstrap(overrides?: Partial<BootstrapResponse>): BootstrapResponse {
  return {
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
      features: {
        lanSync: true,
        remoteTailscale: true,
        tempAccessPasses: true,
        offlineCache: true,
        hierarchyWorkflow: true,
        googleDriveBackup: true,
        lanAutoUpdater: true,
        whiteLabelBranding: true,
        executiveReports: true,
        auditExport: true,
        portalHotUpdates: true,
      },
    },
    studioSettingsPublic: {
      studioName: 'Estudio Contable Piura',
      commercialBrand: 'Estudio Piura',
      logoPath: null,
      brandAccentHex: '#1E40AF',
    },
    ...overrides,
  };
}

describe('F1-S6 WebContents Z-Order Guard, Onboarding 1-Clic y Roles Shell', () => {
  beforeEach(() => {
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.setState({ bootstrap: null });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('invoca setPortalOverlayState({ occluded: true }) ANTES de montar Ctrl+K, respeta nesting y restaura en Esc', async () => {
    let ipcListener: ((evt: IpcEventPushPayload) => void) | null = null;
    const callTimeline: Array<{ occluded: boolean; reason?: string; modalInDomAtCall: boolean }> =
      [];

    const bridge = createDesktopBridge({
      setPortalOverlayState: vi.fn(async (payload) => {
        callTimeline.push({
          occluded: payload.occluded,
          ...(payload.reason ? { reason: payload.reason } : {}),
          modalInDomAtCall: Boolean(document.querySelector('[data-testid="omni-search-modal"]')),
        });
      }),
      onEventPush: (cb) => {
        ipcListener = cb;
        return () => {
          ipcListener = null;
        };
      },
    });

    render(<App bridge={bridge} initialBootstrap={buildBootstrap()} />);

    // Abrir OmniSearch mediante Ctrl+K
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const omniModal = await screen.findByTestId('omni-search-modal');
    expect(omniModal).toBeInTheDocument();
    expect(callTimeline[0]).toEqual({
      occluded: true,
      reason: 'omni-search',
      modalInDomAtCall: false,
    });

    // Esc cierra OmniSearch y restaura WebContentsView
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('omni-search-modal')).toBeNull());
    await waitFor(() => expect(callTimeline.at(-1)?.occluded).toBe(false));

    // Popover servidor + Ctrl+K (anidamiento): cerrar solo el primero NO libera occluded
    fireEvent.click(screen.getByTestId('topbar-server-1click-btn'));
    await screen.findByTestId('topbar-server-popover');
    act(() => ipcListener?.({ type: 'shortcut:triggered', shortcut: 'OMNI_SEARCH' }));
    await screen.findByTestId('omni-search-modal');

    const countBeforeEsc = callTimeline.length;
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('omni-search-modal')).toBeNull());
    expect(callTimeline.slice(countBeforeEsc).some((c) => c.occluded === false)).toBe(false);

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('topbar-server-popover')).toBeNull());
    await waitFor(() => expect(callTimeline.at(-1)?.occluded).toBe(false));
  });

  it('PinLockScreen (Ctrl+L) ignora Esc, escala a clave maestra al 5to fallo y desbloquea al validar', async () => {
    const verifyPinUnlock = vi.fn(async (secret: string, asMaster: boolean) => ({
      ok: asMaster ? secret === 'ClaveMaestra2026' : secret === '1234',
    }));
    const setPortalOverlayState = vi.fn(async () => undefined);
    const bridge = createDesktopBridge({ verifyPinUnlock, setPortalOverlayState });
    const user = userEvent.setup();

    render(<App bridge={bridge} initialBootstrap={buildBootstrap()} />);

    fireEvent.keyDown(window, { key: 'l', ctrlKey: true });
    const pinScreen = await screen.findByTestId('pin-lock-screen');
    expect(pinScreen).toBeInTheDocument();
    expect(setPortalOverlayState).toHaveBeenCalledWith({ occluded: true, reason: 'pin-lock' });

    // Esc no debe cerrar PinLockScreen
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByTestId('pin-lock-screen')).toBeInTheDocument();
    expect(setPortalOverlayState).not.toHaveBeenCalledWith({ occluded: false });

    // 5 fallos consecutivos activan solicitud de Contrasena Maestra
    for (let i = 0; i < 5; i++) {
      const input = screen.getByTestId('pin-lock-input');
      await user.clear(input);
      await user.type(input, '9999');
      await user.click(screen.getByTestId('pin-lock-submit-btn'));
    }
    expect(screen.getByText(/Se superaron 5 intentos de PIN/i)).toBeInTheDocument();

    await user.type(screen.getByTestId('pin-lock-input'), 'ClaveMaestra2026');
    await user.click(screen.getByTestId('pin-lock-submit-btn'));
    await waitFor(() => expect(screen.queryByTestId('pin-lock-screen')).toBeNull());
    await waitFor(() =>
      expect(setPortalOverlayState).toHaveBeenLastCalledWith({ occluded: false }),
    );
  });

  it('Onboarding PC Principal valida Modulo 11, exige ultimos 4 caracteres de Recovery Key y abre el Shell', async () => {
    const validRuc = `2010000001${computeRucCheckDigit('2010000001')}`;
    const recoveryKey = 'ABCD-EFGH-JKLM-NPQR-STUV-WXYZ-2345-9876';
    const bridge = createDesktopBridge({
      bootstrapServerStudio: vi.fn(async (input) => ({
        bootstrap: buildBootstrap({
          isConfigured: true,
          nodeRole: 'SERVER_MAIN',
          studioSettingsPublic: {
            studioName: input.studioName,
            commercialBrand: input.commercialBrand,
            logoPath: null,
            brandAccentHex: input.brandAccentHex,
          },
        }),
        adminUser: {
          id: '00000000-0000-4000-8000-000000000001',
          username: input.username,
          fullName: input.fullName,
          role: 'SUPERADMIN' as const,
          canViewSecretsDirect: true,
          secretScope: 'GLOBAL' as const,
          offlineCachePolicy: 'FULL_READONLY' as const,
        },
        recoveryKey,
      })),
    });

    const user = userEvent.setup();
    render(
      <App
        bridge={bridge}
        initialBootstrap={buildBootstrap({
          isConfigured: false,
          nodeRole: 'UNCONFIGURED',
          serverState: 'STOPPED',
        })}
      />,
    );

    await user.click(screen.getByTestId('onboarding-select-server-btn'));
    await user.type(screen.getByTestId('onboarding-studio-name-input'), 'Estudio Norte Piura');
    await user.type(screen.getByTestId('onboarding-studio-ruc-input'), '20100000000');
    await user.click(screen.getByTestId('onboarding-server-step1-next-btn'));
    expect(screen.getByText(/Módulo 11 SUNAT/i)).toBeInTheDocument();

    const rucInput = screen.getByTestId('onboarding-studio-ruc-input');
    await user.clear(rucInput);
    await user.type(rucInput, validRuc);
    await user.click(screen.getByTestId('onboarding-server-step1-next-btn'));

    await user.type(screen.getByTestId('onboarding-admin-fullname-input'), 'J. Mendoza');
    await user.type(screen.getByTestId('onboarding-admin-username-input'), 'jmendoza');
    await user.type(screen.getByTestId('onboarding-admin-password-input'), 'PiuraFuerte2026');
    await user.type(screen.getByTestId('onboarding-admin-password-confirm-input'), 'OtraClave1');
    await user.type(screen.getByTestId('onboarding-admin-pin-input'), '4820');
    await user.click(screen.getByTestId('onboarding-server-submit-btn'));
    expect(screen.getByTestId('onboarding-server-error-alert')).toHaveTextContent(/no coinciden/i);
    const confirmPwInput = screen.getByTestId('onboarding-admin-password-confirm-input');
    await user.clear(confirmPwInput);
    await user.type(confirmPwInput, 'PiuraFuerte2026');
    await user.click(screen.getByTestId('onboarding-server-submit-btn'));
    expect(await screen.findByTestId('onboarding-confirm-modal')).toBeInTheDocument();
    await user.click(screen.getByTestId('onboarding-confirm-create-btn'));

    const finishCeremonyBtn = await screen.findByTestId('onboarding-recovery-finish-btn');
    expect(finishCeremonyBtn).toBeDisabled();
    await user.click(screen.getByTestId('onboarding-recovery-checkbox'));
    await user.type(screen.getByTestId('onboarding-recovery-confirm-input'), '0000');
    expect(finishCeremonyBtn).toBeDisabled();

    const confirmInput = screen.getByTestId('onboarding-recovery-confirm-input');
    await user.clear(confirmInput);
    await user.type(confirmInput, '9876');
    expect(finishCeremonyBtn).toBeEnabled();

    await user.click(finishCeremonyBtn);
    await user.click(await screen.findByTestId('onboarding-finish-board-btn'));
    expect(await screen.findByTestId('topbar-server-1click-btn')).toBeInTheDocument();
  });

  it('Onboarding Cliente completa pairing 6 digitos TLS y oculta topbar-server-1click-btn', async () => {
    const testServerConnection = vi.fn(async () => ({
      reachable: true,
      status: 'RUNNING' as const,
      latencyMs: 3,
      message: 'PC Principal respondió correctamente en el puerto 4820 (3 ms).',
    }));
    const completeClientPairing = vi.fn(async () => ({
      pinnedCertSha256: 'abc123fingerprint',
      bootstrap: buildBootstrap({ nodeRole: 'CLIENT_LAN' as const, transportMode: 'LAN' as const }),
      user: {
        id: '00000000-0000-4000-8000-000000000002',
        username: 'worker1',
        fullName: 'Ana Contador',
        role: 'ACCOUNTANT_WORKER' as const,
        canViewSecretsDirect: false,
        secretScope: 'ASSIGNED' as const,
        offlineCachePolicy: 'DIRECTORY_ONLY' as const,
      },
    }));

    const user = userEvent.setup();
    render(
      <App
        bridge={createDesktopBridge({ completeClientPairing, testServerConnection })}
        initialBootstrap={buildBootstrap({
          isConfigured: false,
          nodeRole: 'UNCONFIGURED',
          serverState: 'STOPPED',
        })}
      />,
    );

    await user.click(screen.getByTestId('onboarding-select-client-btn'));
    const hostInput = screen.getByTestId('onboarding-pairing-host-input') as HTMLInputElement;
    expect(hostInput.value).toBe('');
    expect(hostInput).toHaveAttribute('placeholder', 'Ej.: 10.46.84.180');
    expect(
      screen.getByText(/No modifique el puerto salvo indicación técnica/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Administración → Red y Servidor/i)).toBeInTheDocument();
    await user.type(hostInput, '10.46.84.180');
    await user.click(screen.getByTestId('onboarding-test-connection-btn'));
    expect(await screen.findByTestId('onboarding-connection-test-result')).toHaveTextContent(
      /respondió correctamente/i,
    );
    await user.type(screen.getByTestId('onboarding-pairing-code-input'), '654321');
    await user.click(screen.getByTestId('onboarding-pairing-submit-btn'));

    await waitFor(() => expect(screen.getByTestId('topbar-transport-badge')).toBeInTheDocument());
    expect(screen.getByTestId('topbar-transport-badge')).toHaveTextContent('LAN 2 ms');
    expect(completeClientPairing).toHaveBeenCalledWith(
      expect.objectContaining({
        host: '10.46.84.180',
        pairingCode: '654321',
        nodeRole: 'CLIENT_LAN',
      }),
    );
    expect(screen.queryByTestId('topbar-server-1click-btn')).toBeNull();
  });

  it('filtra SidebarNav estrictamente por los 5 roles y conmuta ancho con Ctrl+B', async () => {
    const roleCases: Array<{ role: UserRole; expected: string[]; hidden: string[] }> = [
      {
        role: 'SUPERADMIN',
        expected: [
          'board',
          'workspace',
          'campaigns',
          'hierarchy',
          'importer',
          'admin',
          'audit',
          'sqlite-console',
        ],
        hidden: [],
      },
      {
        role: 'OPERATIONAL_ADMIN',
        expected: ['board', 'workspace', 'campaigns', 'hierarchy', 'importer', 'admin', 'audit'],
        hidden: ['sqlite-console'],
      },
      {
        role: 'TRUSTED_REMOTE_ADMIN',
        expected: ['board', 'workspace', 'campaigns', 'hierarchy'],
        hidden: ['importer', 'admin', 'audit', 'sqlite-console'],
      },
      {
        role: 'ACCOUNTANT_WORKER',
        expected: ['board', 'workspace', 'campaigns', 'hierarchy'],
        hidden: ['importer', 'admin', 'audit', 'sqlite-console'],
      },
      {
        role: 'TECH_SUPPORT',
        expected: ['sqlite-console'],
        hidden: ['board', 'workspace', 'campaigns', 'hierarchy', 'importer', 'admin', 'audit'],
      },
    ];

    for (const tc of roleCases) {
      useAuthSessionStore.getState().setSessionUser({
        id: '00000000-0000-4000-8000-000000000010',
        username: tc.role.toLowerCase(),
        fullName: tc.role,
        role: tc.role,
        canViewSecretsDirect: tc.role === 'SUPERADMIN',
        secretScope: 'GLOBAL',
        offlineCachePolicy: 'DISABLED' as const,
      });
      render(
        <App
          bridge={createDesktopBridge()}
          initialBootstrap={buildBootstrap({ nodeRole: 'CLIENT_LAN', transportMode: 'LAN' })}
        />,
      );
      for (const id of tc.expected) {
        expect(screen.getByTestId(`sidebar-nav-${id}`)).toBeInTheDocument();
      }
      for (const id of tc.hidden) {
        expect(screen.queryByTestId(`sidebar-nav-${id}`)).toBeNull();
      }
      cleanup();
    }

    render(<App bridge={createDesktopBridge()} initialBootstrap={buildBootstrap()} />);
    expect(screen.getByTestId('shell-sidebar-nav')).toHaveClass('w-[228px]');
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    await waitFor(() => expect(screen.getByTestId('shell-sidebar-nav')).toHaveClass('w-[64px]'));
  });
});
