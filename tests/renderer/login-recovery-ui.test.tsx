// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import { LoginScreen } from '../../apps/desktop/src/renderer/features/auth/LoginScreen';
import { UsersPermissionsPanel } from '../../apps/desktop/src/renderer/features/admin/UsersPermissionsPanel';
import { OverlayOcclusionProvider } from '../../apps/desktop/src/renderer/features/shell/OverlayOcclusionProvider';
import { useToastStore } from '../../apps/desktop/src/renderer/hooks/useToastStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';

const TECH_ENUM_LEAK =
  /\b(SUPERADMIN|OPERATIONAL_ADMIN|TRUSTED_REMOTE_ADMIN|ACCOUNTANT_WORKER|TECH_SUPPORT|FULL_READONLY|DIRECTORY_ONLY|DISABLED|ASSIGNED|SUPERVISED|GLOBAL|NONE)\b/;

const mkBootstrap = (
  nodeRole: BootstrapResponse['nodeRole'] = 'SERVER_MAIN',
): BootstrapResponse => ({
  isConfigured: true,
  requiresLogin: true,
  nodeRole,
  serverState: 'RUNNING',
  serverError: null,
  serverPort: 4820,
  lanIp: '10.46.84.180',
  downloadsRootPath: 'C:\\Estudio_Descargas',
  connectedClientsCount: 0,
  appVersion: '0.1.0',
  transportMode: nodeRole === 'SERVER_MAIN' ? 'LOCAL_SERVER' : 'LAN',
  license: {
    mode: 'PILOT_OPEN',
    lifecycleState: 'PILOT_OPEN',
    planTier: 'PILOT_OPEN',
    billingCycle: 'PILOT',
    licenseId: null,
    studioName: 'Estudio Mendoza',
    studioRuc: '20600000013',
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
    studioName: 'Estudio Mendoza',
    studioRuc: '20600000013',
    commercialBrand: 'Estudio Mendoza',
    logoPath: null,
    brandAccentHex: '#1E40AF',
  },
});

describe('UAT-10A LoginScreen ágil, SuperadminRecoveryModal y guía Admin en Usuarios', () => {
  beforeEach(() => {
    localStorage.clear();
    useToastStore.getState().clearToasts();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    useToastStore.getState().clearToasts();
  });

  it('recuerda solo último username en localStorage y oculta botón de resguardo en PC Cliente', async () => {
    const user = userEvent.setup();
    const admin: AuthUserProfile = {
      id: '00000000-0000-4000-8000-000000000001',
      username: 'jmendoza',
      fullName: 'José Mendoza',
      role: 'SUPERADMIN',
      canViewSecretsDirect: true,
      secretScope: 'GLOBAL',
      offlineCachePolicy: 'FULL_READONLY',
    };
    const loginWithCredentials = vi.fn(async () => ({
      user: admin,
      bootstrap: mkBootstrap('CLIENT_LAN'),
    }));

    const { unmount } = render(
      <LoginScreen
        bridge={createDesktopBridge({ loginWithCredentials })}
        bootstrap={mkBootstrap('CLIENT_LAN')}
        onAuthenticated={vi.fn()}
        onBootstrapRefreshed={vi.fn()}
      />,
    );
    await user.click(screen.getByTestId('login-recovery-help-btn'));
    expect(screen.queryByTestId('login-open-superadmin-recovery-btn')).toBeNull();

    await user.type(screen.getByTestId('login-username-input'), 'jmendoza');
    await user.type(screen.getByTestId('login-secret-input'), 'MiClaveSecret#2026');
    await user.click(screen.getByTestId('login-submit-btn'));
    expect(localStorage.getItem('contabcore.last_username')).toBe('jmendoza');
    expect(JSON.stringify(localStorage)).not.toContain('MiClaveSecret');

    unmount();
    render(
      <LoginScreen
        bridge={createDesktopBridge({ loginWithCredentials })}
        bootstrap={mkBootstrap('CLIENT_LAN')}
        onAuthenticated={vi.fn()}
        onBootstrapRefreshed={vi.fn()}
      />,
    );
    expect((screen.getByTestId('login-username-input') as HTMLInputElement).value).toBe('jmendoza');
    expect((screen.getByTestId('login-secret-input') as HTMLInputElement).value).toBe('');
  });

  it('completa SuperadminRecoveryModal 2 pasos, sanitiza errores y conserva nota PIN opcional', async () => {
    const user = userEvent.setup();
    const recoverSuperadmin = vi
      .fn()
      .mockRejectedValueOnce(
        new Error("Error invoking remote method 'auth:recover': Error: INVALID_RECOVERY_KEY"),
      )
      .mockResolvedValueOnce({
        ok: true,
        mode: 'VERIFY',
        verified: true,
        superadminUsername: 'jefe_piura',
        superadminFullName: 'Carlos Jefe',
      })
      .mockResolvedValueOnce({ ok: true, mode: 'RESET', recovered: true, username: 'jefe_piura' });

    render(
      <LoginScreen
        bridge={createDesktopBridge({ recoverSuperadmin })}
        bootstrap={mkBootstrap('SERVER_MAIN')}
        onAuthenticated={vi.fn()}
        onBootstrapRefreshed={vi.fn()}
      />,
    );
    await user.click(screen.getByTestId('login-recovery-help-btn'));
    await user.click(screen.getByTestId('login-open-superadmin-recovery-btn'));

    const key64 = 'a1b2 c3d4 e5f6 7890 a1b2 c3d4 e5f6 7890 a1b2 c3d4 e5f6 7890 a1b2 c3d4 e5f6 7890';
    await user.type(screen.getByTestId('recovery-modal-key-input'), key64);
    await user.click(screen.getByTestId('recovery-verify-btn'));

    const err = await screen.findByTestId('recovery-modal-error');
    expect(err.textContent).toContain('Hoja de Resguardo de 256 bits');
    expect(err.textContent).not.toContain('Error invoking remote method');

    await user.click(screen.getByTestId('recovery-verify-btn'));
    expect(await screen.findByTestId('recovery-verified-username')).toHaveTextContent(
      '@jefe_piura',
    );
    expect(
      screen.getByText(
        /Opcional: déjelo vacío para conservar su PIN actual \(desbloqueado\), o escriba 4–6 dígitos para cambiarlo/i,
      ),
    ).toBeInTheDocument();

    await user.type(screen.getByTestId('recovery-new-password-input'), 'NuevaClave#2026');
    await user.type(screen.getByTestId('recovery-confirm-password-input'), 'NuevaClave#2026');
    await user.click(screen.getByTestId('recovery-reset-submit-btn'));

    expect(await screen.findByTestId('login-recovery-success-banner')).toHaveTextContent(
      /@jefe_piura/i,
    );
    expect((screen.getByTestId('login-username-input') as HTMLInputElement).value).toBe(
      'jefe_piura',
    );
    expect(screen.getByTestId('login-secret-input')).toHaveFocus();
  });

  it('UsersPermissionsPanel muestra guía de 3 pasos, botón Copiar usuario y cero fugas técnicas', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    render(
      <OverlayOcclusionProvider bridge={createDesktopBridge()}>
        <UsersPermissionsPanel
          currentUserId="u-jefe"
          loading={false}
          isContingencyOffline={false}
          users={[
            {
              id: 'u-ana',
              username: 'anacontadora',
              fullName: 'Ana Paredes',
              role: 'ACCOUNTANT_WORKER',
              canViewSecretsDirect: false,
              secretScope: 'NONE',
              offlineCachePolicy: 'DIRECTORY_ONLY',
              isActive: true,
              hasPin: true,
              pinLocked: true,
              pinLockedUntil: null,
              pinFailedAttempts: 5,
              createdAt: '2026-12-01T10:00:00.000Z',
              updatedAt: '2026-12-01T10:00:00.000Z',
            },
          ]}
          onCreateUser={vi.fn(async () => undefined)}
          onUpdatePolicy={vi.fn(async () => undefined)}
          onUnlockPin={vi.fn(async () => undefined)}
        />
      </OverlayOcclusionProvider>,
    );

    const guide = screen.getByTestId('admin-forgot-credentials-guide');
    expect(guide).toHaveTextContent('¿Un trabajador olvidó su usuario, contraseña o PIN?');
    expect(TECH_ENUM_LEAK.test(guide.textContent ?? '')).toBe(false);

    const row = screen.getByTestId('admin-user-row-u-ana');
    await user.click(within(row).getByTestId('admin-user-copy-btn-u-ana'));
    expect(writeText).toHaveBeenCalledWith('anacontadora');
    expect(useToastStore.getState().toasts.some((t) => t.title === 'Usuario copiado')).toBe(true);
    expect(TECH_ENUM_LEAK.test(row.textContent ?? '')).toBe(false);
  });
});
