// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeRucCheckDigit } from '@contabcore/shared';
import type { AuthUserProfile, StudioSettingsPublic } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse, ContabCoreBridgeApi } from '@contabcore/shared/contracts/ipc';
import { App } from '../../apps/desktop/src/renderer/App';
import { WhiteLabelSettingsForm } from '../../apps/desktop/src/renderer/features/admin/WhiteLabelSettingsForm';
import { LoginScreen } from '../../apps/desktop/src/renderer/features/auth/LoginScreen';
import { ImportWizardCoordinator } from '../../apps/desktop/src/renderer/features/importer/ImportWizardCoordinator';
import type { WorkbookInspectionResult } from '../../apps/desktop/src/renderer/features/importer/importer-ui-types';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useImportWizardStore } from '../../apps/desktop/src/renderer/hooks/useImportWizardStore';
import { useWorkspaceStore } from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import {
  createAdminBridge,
  DEFAULT_ADMIN_LICENSE,
} from '../../apps/desktop/src/renderer/services/admin-bridge';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';
import { createDiagnosticsBridge } from '../../apps/desktop/src/renderer/services/diagnostics-bridge';

const RUC = `2060123456${computeRucCheckDigit('2060123456')}`;
const SUPER_USER: AuthUserProfile = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'admin',
  fullName: 'Admin Demo',
  role: 'SUPERADMIN',
  canViewSecretsDirect: true,
  secretScope: 'GLOBAL',
  offlineCachePolicy: 'FULL_READONLY',
};
const SETTINGS: StudioSettingsPublic = {
  studioName: 'Estudio Contable Piura Demo S.A.C.',
  studioRuc: RUC,
  commercialBrand: 'Estudio Contable Piura Demo S.A.C.',
  logoPath: null,
  brandAccentHex: '#047857',
  downloadsRootPath: 'C:\\ContabCore\\Archivos',
  shiftEndTimePet: '19:00',
  backupRetentionLocal: 14,
  offlineCacheTtlHours: 72,
  sqliteSyncMode: 'NORMAL',
  enTramiteAlertDays: 15,
};
const mkBoot = (p?: Partial<BootstrapResponse>): BootstrapResponse => ({
  isConfigured: true,
  nodeRole: 'SERVER_MAIN',
  serverState: 'RUNNING',
  serverPort: 4820,
  appVersion: '0.1.0',
  transportMode: 'LOCAL_SERVER',
  requiresLogin: true,
  connectedClientsCount: 2,
  license: DEFAULT_ADMIN_LICENSE,
  studioSettingsPublic: {
    studioName: SETTINGS.studioName,
    commercialBrand: SETTINGS.commercialBrand,
    logoPath: null,
    brandAccentHex: '#047857',
  },
  ...p,
});
type ProxyFn = NonNullable<ContabCoreBridgeApi['apiRequest']>;
const mkProxy = (
  fn: (r: {
    method: string;
    path: string;
    body?: unknown;
  }) => Promise<{ ok: boolean; status: number; data: unknown }>,
) => vi.fn(fn) as unknown as ProxyFn;

function setElectron(custom: Partial<ContabCoreBridgeApi>): ContabCoreBridgeApi {
  const api: ContabCoreBridgeApi = {
    getBootstrap: vi.fn(async () => mkBoot()),
    apiRequest: mkProxy(async () => ({ ok: true, status: 200, data: {} })),
    resizePortalBounds: vi.fn(async () => undefined),
    setPortalOverlayState: vi.fn(async () => undefined),
    switchPortalTab: vi.fn(async () => true),
    closePortalView: vi.fn(async () => true),
    openClientFolder: vi.fn(async () => 'C:\\Estudio'),
    archiveInlinePdf: vi.fn(async () => 'C:\\Estudio\\c.pdf'),
    onEventPush: vi.fn(() => () => undefined),
    ...custom,
  };
  (window as unknown as { contabCore?: ContabCoreBridgeApi }).contabCore = api;
  return api;
}

describe('UAT-01B Runtime Electron Hydration, LoginScreen y Guard Marca Blanca', () => {
  beforeEach(() => {
    document.documentElement.style.removeProperty('--cc-brand-primary');
    useImportWizardStore.getState().resetWizard();
    useAuthSessionStore.getState().resetSessionState();
    useWorkspaceStore.getState().setClients([]);
    vi.restoreAllMocks();
  });
  afterEach(() => {
    delete (window as unknown as { contabCore?: ContabCoreBridgeApi }).contabCore;
    useImportWizardStore.getState().resetWizard();
    cleanup();
  });

  it('muestra LoginScreen ante requiresLogin, reintenta EADDRINUSE e hidrata datos reales sin mocks', async () => {
    const routes: Record<string, unknown> = {
      '/api/v1/studio/settings': SETTINGS,
      '/api/v1/license/status': DEFAULT_ADMIN_LICENSE,
      '/api/v1/server/status': {
        serverState: 'RUNNING',
        port: 4820,
        lanIp: '10.10.20.15',
        tailscaleIp: '100.77.55.11',
        connectedClientsCount: 2,
      },
      '/api/v1/clients?limit=500': {
        total: 1,
        items: [
          {
            id: 'cli-1',
            ruc: RUC,
            razon_social: 'EMPRESA SOL REAL SAC',
            lifecycle_status: 'ACTIVO',
            regimen: 'RMT',
            plame_mode: 'PLAME',
            sire_afecto: 1,
            es_prico: 0,
            posible_retorno: 0,
          },
        ],
      },
      '/api/v1/users': { items: [{ ...SUPER_USER, isActive: true }] },
      '/api/v1/pairing/devices': {
        items: [
          {
            id: 'd1',
            deviceId: 'PC-1',
            deviceName: 'PC-MAIN',
            nodeRole: 'SERVER_MAIN',
            isRevoked: false,
            lastSeenAt: null,
          },
        ],
      },
    };
    const mock = setElectron({
      getBootstrap: vi.fn(async () =>
        mkBoot({
          serverState: 'ERROR',
          serverError: 'Puerto 4820 en uso (EADDRINUSE)',
          connectedClientsCount: 0,
        }),
      ),
      retryServerStart: vi.fn(async () =>
        mkBoot({ serverState: 'RUNNING', connectedClientsCount: 2 }),
      ),
      login: vi.fn(async () => ({
        user: SUPER_USER,
        bootstrap: mkBoot({ requiresLogin: false, connectedClientsCount: 2 }),
      })),
      apiRequest: mkProxy(async ({ path }) => ({
        ok: true,
        status: 200,
        data: routes[path] ?? { items: [] },
      })),
    });
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByTestId('login-server-error-banner')).toHaveTextContent(/EADDRINUSE/);
    expect(screen.getByTestId('login-submit-btn')).toBeDisabled();
    await user.click(screen.getByTestId('login-retry-server-btn'));
    await waitFor(() => expect(screen.getByTestId('login-submit-btn')).toBeEnabled());
    await user.type(screen.getByTestId('login-username-input'), 'admin');
    await user.type(screen.getByTestId('login-secret-input'), 'PiuraFuerte2026#');
    await user.click(screen.getByTestId('login-submit-btn'));
    expect(mock.login).toHaveBeenCalledWith({ username: 'admin', password: 'PiuraFuerte2026#' });
    expect(await screen.findByTestId('topbar-server-1click-btn')).toHaveTextContent('2 PCs');
    expect(screen.getByTestId('topbar-transport-badge')).toHaveTextContent('Servidor Local Activo');
    expect(screen.getByTestId('topbar-transport-badge')).not.toHaveTextContent('LAN 2 ms');
    expect(document.documentElement.style.getPropertyValue('--cc-brand-primary')).toBe('#047857');
    expect(await screen.findByText('EMPRESA SOL REAL SAC')).toBeInTheDocument();
    await user.click(screen.getByTestId('sidebar-nav-admin'));
    expect(await screen.findByText('10.10.20.15')).toBeInTheDocument();
    expect(screen.queryByText('192.168.1.50')).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--cc-brand-primary')).toBe('#047857');
  });

  it('WhiteLabelSettingsForm no sobreescribe --cc-brand-primary con #1E40AF mientras settings === null', () => {
    document.documentElement.style.setProperty('--cc-brand-primary', '#047857');
    render(
      <WhiteLabelSettingsForm
        userRole="SUPERADMIN"
        settings={null}
        license={DEFAULT_ADMIN_LICENSE}
        isContingencyOffline={false}
        onSave={vi.fn()}
        onActivateLicense={vi.fn()}
      />,
    );
    expect(screen.getByTestId('whitelabel-loading-notice')).toBeInTheDocument();
    expect(screen.getByTestId('admin-whitelabel-save-btn')).toBeDisabled();
    expect(document.documentElement.style.getPropertyValue('--cc-brand-primary')).toBe('#047857');
  });

  it('en Electron real falla sin stubs mock y Onboarding delega Recovery Key y ClipboardGuard a Main IPC', async () => {
    setElectron({
      apiRequest: mkProxy(async () => ({
        ok: false,
        status: 500,
        data: { error: 'DB_BUSY', message: 'SQLite ocupada real' },
      })),
    });
    await expect(createDiagnosticsBridge().getSqliteStatus()).rejects.toThrow(
      'SQLite ocupada real',
    );
    await expect(createAdminBridge().getServerStatus()).rejects.toThrow('SQLite ocupada real');
    const key = 'K9M2-P4Q7-R8T3-V6W9-X2Y5-Z7A4-C3D8-E5F1';
    const copySecretWithAutoWipe = vi.fn(async () => undefined);
    setElectron({
      getBootstrap: vi.fn(async () =>
        mkBoot({
          isConfigured: false,
          nodeRole: 'UNCONFIGURED',
          serverState: 'STOPPED',
          requiresLogin: false,
          studioSettingsPublic: null,
        }),
      ),
      completeServerOnboarding: vi.fn(async (i) => ({
        bootstrap: mkBoot({
          requiresLogin: false,
          studioSettingsPublic: {
            studioName: i.studioName,
            commercialBrand: i.commercialBrand,
            logoPath: null,
            brandAccentHex: i.brandAccentHex,
          },
        }),
        adminUser: SUPER_USER,
        recoveryKey: key,
      })),
      copySecretWithAutoWipe,
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByTestId('onboarding-select-server-btn'));
    await user.type(screen.getByTestId('onboarding-studio-name-input'), 'Estudio Real SAC');
    await user.type(screen.getByTestId('onboarding-studio-ruc-input'), RUC);
    await user.click(screen.getByTestId('onboarding-server-step1-next-btn'));
    await user.type(screen.getByTestId('onboarding-admin-fullname-input'), 'Admin Real');
    await user.type(screen.getByTestId('onboarding-admin-username-input'), 'adminreal');
    await user.type(screen.getByTestId('onboarding-admin-password-input'), 'ClaveFuerte2026#');
    await user.type(
      screen.getByTestId('onboarding-admin-password-confirm-input'),
      'ClaveFuerte2026#',
    );
    await user.type(screen.getByTestId('onboarding-admin-pin-input'), '4820');
    await user.click(screen.getByTestId('onboarding-server-submit-btn'));
    await user.click(await screen.findByTestId('onboarding-confirm-create-btn'));
    expect(await screen.findByTestId('onboarding-recovery-key-blocks')).toHaveTextContent('K9M2');
    await user.click(screen.getByTestId('onboarding-recovery-copy-btn'));
    expect(copySecretWithAutoWipe).toHaveBeenCalledWith(key);
  });

  it('ImportWizardCoordinator preserva fileBase64 en Pasos 1-4 hacia /dry-run y /commit y refresca cartera', async () => {
    const b64 = 'UEsDBBQAAAAIAF5S';
    const inspection: WorkbookInspectionResult = {
      fileName: 'cartera_sintetica_dev.xlsx',
      fileSha256: 'abc123def456',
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
          totalRows: 2,
          previewRows: [
            { rowNumber: 1, values: ['RUC', 'RAZON SOCIAL'], fillHex: null, fillFamily: 'NONE' },
          ],
          columns: [
            {
              columnIndex: 1,
              rawHeader: 'RUC',
              normalizedHeader: 'ruc',
              target: 'ruc',
              confidence: 0.99,
            },
            {
              columnIndex: 2,
              rawHeader: 'RAZON SOCIAL',
              normalizedHeader: 'razon_social',
              target: 'razon_social',
              confidence: 0.99,
            },
          ],
          colorPalette: [],
          redSeparatorRows: [],
          digitSeparatorRows: [],
          dividerMarkers: [],
        },
      ],
    };
    const zeroMetrics = {
      totalRowsRead: 1,
      rucErrorsFixed: 0,
      dniSevenDigitAlerts: 0,
      commentsRescued: 0,
      spacesTrimmed: 0,
      formulasHandled: 0,
      rowsWithoutRuc: 0,
      newClientsCount: 1,
      updateClientsCount: 0,
      skippedCount: 0,
      duplicatesDetected: 0,
      duplicatesResolved: 0,
      unresolvedDuplicatesCount: 0,
      unresolvedRucsCount: 0,
    };
    const impData: Record<string, { status: number; data: unknown }> = {
      '/api/v1/importer/templates': { status: 200, data: { items: [] } },
      '/api/v1/importer/dry-run': {
        status: 200,
        data: {
          canCommit: true,
          metrics: zeroMetrics,
          duplicateGroups: [],
          pendingRucRows: [],
          warnings: [],
        },
      },
      '/api/v1/importer/commit': {
        status: 201,
        data: {
          batchId: 'b1',
          preImportBackupId: 'bk1',
          preImportBackupPath: 'bk.sqlite',
          createdCount: 1,
          updatedCount: 0,
          skippedCount: 0,
          commentsRescued: 0,
          spacesTrimmed: 0,
          formulasHandled: 0,
          rucErrorsFixed: 0,
          rowsWithoutRuc: 0,
          duplicatesResolved: 0,
        },
      },
    };
    const apiRequest = mkProxy(async ({ path }) => ({
      ok: true,
      ...(impData[path] ?? { status: 200, data: {} }),
    }));
    setElectron({
      apiRequest,
      selectAndInspectExcel: vi.fn(async () => ({
        status: 'INSPECTED' as const,
        inspection,
        fileBase64: b64,
      })),
    });
    const onCommitSuccess = vi.fn();
    render(
      <ImportWizardCoordinator
        bridge={createDesktopBridge()}
        currentUser={SUPER_USER}
        isContingencyOffline={false}
        onNavigateToBoard={vi.fn()}
        onCommitSuccess={onCommitSuccess}
      />,
    );
    fireEvent.click(screen.getByTestId('importer-select-file-btn'));
    for (const sId of ['importer-step-1', 'importer-step-2', 'importer-step-3'] as const) {
      await screen.findByTestId(sId);
      fireEvent.click(screen.getByTestId('importer-next-btn'));
    }
    await screen.findByTestId('importer-commit-btn');
    fireEvent.click(screen.getByTestId('importer-commit-btn'));
    await waitFor(() => expect(onCommitSuccess).toHaveBeenCalledTimes(1));
    expect(apiRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/v1/importer/dry-run',
        body: expect.objectContaining({ fileBase64: b64 }),
      }),
    );
    expect(apiRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/v1/importer/commit',
        body: expect.objectContaining({ fileBase64: b64 }),
      }),
    );
  });

  it('LoginScreen sanitiza errores IPC tecnicos, valida PIN numerico y traduce codigos conocidos', async () => {
    const loginMock = vi
      .fn()
      .mockRejectedValueOnce(
        new Error("Error invoking remote method 'auth:login': Error: INVALID_CREDENTIALS"),
      )
      .mockRejectedValueOnce(
        new Error("Error invoking remote method 'auth:login': Error: NO_PIN_CONFIGURED"),
      )
      .mockRejectedValueOnce(
        new Error("Error invoking remote method 'auth:login': Error: PIN_LOCKED"),
      );
    setElectron({ login: loginMock });

    const user = userEvent.setup();
    render(
      <LoginScreen
        bridge={createDesktopBridge()}
        bootstrap={mkBoot()}
        onAuthenticated={vi.fn()}
        onBootstrapRefreshed={vi.fn()}
      />,
    );

    await user.type(screen.getByTestId('login-username-input'), 'admin');
    await user.type(screen.getByTestId('login-secret-input'), 'wrongpass');
    await user.click(screen.getByTestId('login-submit-btn'));

    const err1 = await screen.findByTestId('login-error-alert');
    expect(err1.textContent).toContain('Usuario, contraseña o PIN incorrecto');
    expect(err1.textContent).not.toContain('Error invoking remote method');

    await user.click(screen.getByTestId('login-mode-pin-btn'));
    const pinInput = screen.getByTestId('login-secret-input') as HTMLInputElement;
    expect(pinInput).toHaveFocus();
    await user.type(pinInput, '12ab34cd567');
    expect(pinInput.value).toBe('123456');

    await user.click(screen.getByTestId('login-mode-password-btn'));
    expect(screen.getByTestId('login-secret-input')).toHaveFocus();
    await user.click(screen.getByTestId('login-mode-pin-btn'));
    expect(screen.getByTestId('login-secret-input')).toHaveFocus();

    const helpBtn = screen.getByTestId('login-recovery-help-btn');
    expect(helpBtn).toHaveAttribute('aria-expanded', 'false');
    await user.click(helpBtn);
    expect(helpBtn).toHaveAttribute('aria-expanded', 'true');
    const helpBox = screen.getByTestId('login-recovery-help-box');
    expect(helpBox).toHaveTextContent(/Usuarios y Roles/i);
    expect(helpBox).toHaveTextContent(/Hoja de Resguardo de 256 bits/i);
    expect(screen.getByTestId('login-open-superadmin-recovery-btn')).toBeInTheDocument();

    await user.clear(pinInput);
    await user.type(pinInput, '12');
    await user.click(screen.getByTestId('login-submit-btn'));
    expect(await screen.findByTestId('login-error-alert')).toHaveTextContent(
      /PIN rápido debe contener entre 4 y 6 dígitos numéricos/i,
    );
    expect(loginMock).toHaveBeenCalledTimes(1);

    await user.clear(pinInput);
    await user.type(pinInput, '482012');
    await user.click(screen.getByTestId('login-submit-btn'));
    expect(await screen.findByTestId('login-error-alert')).toHaveTextContent(
      /no tiene un PIN rápido configurado/i,
    );

    await user.click(screen.getByTestId('login-submit-btn'));
    expect(await screen.findByTestId('login-error-alert')).toHaveTextContent(
      /PIN bloqueado temporalmente/i,
    );
  });
});
