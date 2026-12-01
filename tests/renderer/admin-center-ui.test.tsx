// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import type { PortalsConfigManifest } from '@contabcore/shared/contracts/portals';
import { AppShellCoordinator } from '../../apps/desktop/src/renderer/features/shell/AppShellCoordinator';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import {
  createAdminBridge,
  DEFAULT_ADMIN_SETTINGS,
  type AdminBridgeApi,
} from '../../apps/desktop/src/renderer/services/admin-bridge';
import { OFFLINE_READONLY_TOOLTIP } from '../../apps/desktop/src/renderer/services/contingency-guard';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';

const mkUser = (id: string, username: string, role: AuthUserProfile['role']): AuthUserProfile => ({
  id,
  username,
  fullName: username,
  role,
  canViewSecretsDirect: role === 'SUPERADMIN',
  secretScope: role === 'SUPERADMIN' ? 'GLOBAL' : 'NONE',
  offlineCachePolicy: role === 'TECH_SUPPORT' ? 'DISABLED' : 'FULL_READONLY',
});

function mkBootstrap(nodeRole: BootstrapResponse['nodeRole'] = 'SERVER_MAIN'): BootstrapResponse {
  return {
    isConfigured: true,
    nodeRole,
    serverState: 'RUNNING',
    serverPort: 4820,
    appVersion: '0.1.0',
    transportMode: nodeRole === 'SERVER_MAIN' ? 'LOCAL_SERVER' : 'LAN',
    license: {
      mode: 'PILOT_OPEN',
      lifecycleState: 'PILOT_OPEN',
      planTier: 'PILOT_OPEN',
      billingCycle: 'PILOT',
      licenseId: null,
      studioName: 'Estudio Piloto Piura',
      studioRuc: '20100070970',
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
      studioName: 'Estudio Piloto Piura',
      commercialBrand: 'ContabCore Studio',
      logoPath: null,
      brandAccentHex: '#1E40AF',
    },
  };
}

const VALID_PORTALS_MANIFEST: PortalsConfigManifest = {
  schemaVersion: 1,
  configVersion: '2026.11.30',
  issuedAt: '2026-11-30T18:00:00.000Z',
  signatureEd25519: 'sigEd25519ValidSample123456',
  portals: [
    {
      portalCode: 'SUNAT_SOL',
      displayName: 'SUNAT Operaciones en Linea',
      category: 'SUNAT_SOL',
      credentialKind: 'SOL',
      vaultCode: 'SUNAT_SOL',
      alternativeVaultCode: null,
      launchUrl: 'https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm',
      allowedDomains: ['sunat.gob.pe'],
      frameTarget: { mode: 'MAIN_FRAME', urlContains: ['sunat.gob.pe'] },
      authMode: 'RUC_USER_PASS',
      loginSteps: [],
      captchaSelectors: [],
      errorSelectors: [],
      successIndicator: { urlContains: ['MenuInternet'], domSelectors: [] },
      postLoginNavigation: { menuClickSequence: [] },
    },
  ],
};

function buildMockAdminBridge(overrides?: Partial<AdminBridgeApi>): AdminBridgeApi {
  return createAdminBridge({
    listPairedDevices: vi.fn().mockResolvedValue([
      {
        id: 'pk-1',
        deviceId: 'pc-lan-01',
        deviceName: 'PC-CONTADOR-01',
        nodeRole: 'CLIENT_LAN',
        isRevoked: false,
        lastSeenAt: '2026-11-30T18:00:00Z',
      },
    ]),
    listUsers: vi.fn().mockResolvedValue([
      {
        ...mkUser('00000000-0000-4000-8000-000000000002', 'ana', 'ACCOUNTANT_WORKER'),
        isActive: true,
        pinLocked: true,
      },
    ]),
    listUsbDevices: vi.fn().mockResolvedValue([
      {
        id: 'usb-1',
        hardwareSerial: 'HW-991',
        volumeSerial: 'VOL-11',
        label: 'KINGSTON_64',
        isActive: true,
        isRevoked: false,
        lastSyncAt: null,
        lastSyncSha256: 'c'.repeat(64),
        syncState: 'VERIFIED',
      },
    ]),
    listBackupHistory: vi.fn().mockResolvedValue([]),
    ...overrides,
  });
}

describe('F2-S5B Pantalla 7 UI: Centro Admin, RBAC, RN-14, Occlusion .ccbak y Contingencia', () => {
  beforeEach(() => {
    useAuthSessionStore.getState().resetSessionState();
    vi.restoreAllMocks();
  });

  afterEach(() => cleanup());

  it('bloquea montaje administrativo para ACCOUNTANT_WORKER, TRUSTED_REMOTE_ADMIN y TECH_SUPPORT', async () => {
    for (const role of ['ACCOUNTANT_WORKER', 'TRUSTED_REMOTE_ADMIN', 'TECH_SUPPORT'] as const) {
      useAuthSessionStore.getState().setSessionUser(mkUser(`u-${role}`, role.toLowerCase(), role));
      useAuthSessionStore.getState().setActiveRoute('admin');
      const setOverlay = vi.fn().mockResolvedValue(undefined);
      const desktopBridge = createDesktopBridge({ setPortalOverlayState: setOverlay });
      const adminBridge = buildMockAdminBridge();

      render(
        <AppShellCoordinator
          bridge={desktopBridge}
          bootstrap={mkBootstrap('SERVER_MAIN')}
          adminBridge={adminBridge}
        />,
      );
      expect(await screen.findByTestId('admin-access-denied')).toBeInTheDocument();
      for (const tid of [
        'admin-server-toggle-btn',
        'admin-pairing-generate-btn',
        'admin-device-revoke-btn',
        'admin-backup-local-btn',
        'admin-usb-register-btn',
        'admin-restore-ccbak-btn',
      ]) {
        expect(screen.queryByTestId(tid)).toBeNull();
      }
      cleanup();
    }
  });

  it('restringe OPERATIONAL_ADMIN sin revoke/usb/restore e impone bloqueo RN-14 en cliente LAN', async () => {
    const adminBridge = buildMockAdminBridge();
    useAuthSessionStore
      .getState()
      .setSessionUser(mkUser('00000000-0000-4000-8000-000000000003', 'cpa', 'OPERATIONAL_ADMIN'));
    useAuthSessionStore.getState().setActiveRoute('admin');

    render(
      <AppShellCoordinator
        bridge={createDesktopBridge()}
        bootstrap={mkBootstrap('CLIENT_LAN')}
        adminBridge={adminBridge}
      />,
    );
    expect(await screen.findByTestId('admin-pairing-generate-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-server-toggle-btn')).toBeNull();
    expect(screen.queryByTestId('admin-device-revoke-btn')).toBeNull();

    await userEvent.click(screen.getByTestId('admin-tab-backups'));
    const localBtn = await screen.findByTestId('admin-backup-local-btn');
    expect(localBtn).toBeDisabled();
    expect(screen.getByTestId('admin-rn14-warning')).toHaveTextContent('RN-14');
    expect(screen.queryByTestId('admin-usb-register-btn')).toBeNull();
    expect(screen.queryByTestId('admin-restore-ccbak-btn')).toBeNull();
  });

  it('opera flujos completos SUPERADMIN en 5 sub-vistas, valida Mod11/RBAC y ordena OverlayOcclusion en modal .ccbak', async () => {
    const events: string[] = [];
    const setPortalOverlayState = vi
      .fn()
      .mockImplementation(async (p: { occluded: boolean; reason?: string }) => {
        events.push(`overlay:${p.occluded}:${p.reason ?? 'none'}`);
      });
    const toggleServerState = vi.fn().mockResolvedValue({
      serverState: 'STOPPED' as const,
      port: 4820,
      lanIp: '192.168.1.50',
      tailscaleIp: null,
      connectedClientsCount: 0,
    });
    const generatePairingCode = vi.fn().mockResolvedValue({
      code: '482915',
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
    const revokePairedDevice = vi
      .fn()
      .mockResolvedValue({ revoked: true as const, deviceId: 'pc-lan-01' });
    const createLocalBackup = vi.fn().mockResolvedValue({
      id: 'b1',
      targetType: 'LOCAL' as const,
      fileName: 'ok.ccbak',
      destinationPathOrId: 'bak/ok.ccbak',
      sizeBytes: 1024,
      sha256: 'a'.repeat(64),
      status: 'EXITOSO',
      triggerMode: 'MANUAL_SUPERADMIN',
      createdAt: new Date().toISOString(),
    });
    const updateStudioSettings = vi
      .fn()
      .mockImplementation(async (patch) => ({ ...DEFAULT_ADMIN_SETTINGS, ...patch }));
    const publishSignedPortalsConfig = vi
      .fn()
      .mockResolvedValue({ ok: true, configVersion: '2026.11.30', portalsCount: 1 });

    const desktopBridge = createDesktopBridge({ setPortalOverlayState });
    const adminBridge = buildMockAdminBridge({
      toggleServerState,
      generatePairingCode,
      revokePairedDevice,
      createLocalBackup,
      updateStudioSettings,
      publishSignedPortalsConfig,
    });

    useAuthSessionStore
      .getState()
      .setSessionUser(mkUser('00000000-0000-4000-8000-000000000001', 'jefe', 'SUPERADMIN'));
    useAuthSessionStore.getState().setActiveRoute('admin');
    render(
      <AppShellCoordinator
        bridge={desktopBridge}
        bootstrap={mkBootstrap('SERVER_MAIN')}
        adminBridge={adminBridge}
      />,
    );

    await userEvent.click(await screen.findByTestId('admin-server-toggle-btn'));
    expect(toggleServerState).toHaveBeenCalledWith('STOP');

    await userEvent.click(screen.getByTestId('admin-pairing-generate-btn'));
    expect(await screen.findByTestId('admin-pairing-code-display')).toHaveTextContent('482 915');

    await userEvent.click(screen.getByTestId('admin-device-revoke-btn'));
    expect(revokePairedDevice).toHaveBeenCalledWith('pc-lan-01');

    await userEvent.click(screen.getByTestId('admin-tab-users'));
    expect(await screen.findByTestId('admin-user-direct-secrets-checkbox')).toBeDisabled();
    await userEvent.selectOptions(
      screen.getByTestId('admin-user-role-select'),
      'TRUSTED_REMOTE_ADMIN',
    );
    await userEvent.selectOptions(screen.getByTestId('admin-user-scope-select'), 'NONE');
    expect(await screen.findByTestId('admin-user-policy-error')).toBeInTheDocument();
    expect(screen.getByTestId('admin-user-create-submit')).toBeDisabled();

    await userEvent.click(screen.getByTestId('admin-tab-whitelabel'));
    const rucInput = await screen.findByTestId('admin-whitelabel-ruc-input');
    fireEvent.change(rucInput, { target: { value: '20100070971' } });
    expect(await screen.findByTestId('admin-whitelabel-validation-error')).toBeInTheDocument();
    expect(screen.getByTestId('admin-whitelabel-save-btn')).toBeDisabled();
    fireEvent.change(rucInput, { target: { value: '20100070970' } });
    await userEvent.click(screen.getByTestId('admin-whitelabel-save-btn'));
    expect(updateStudioSettings).toHaveBeenCalled();

    await userEvent.click(screen.getByTestId('admin-tab-backups'));
    await userEvent.click(await screen.findByTestId('admin-backup-local-btn'));
    expect(createLocalBackup).toHaveBeenCalled();

    await userEvent.click(screen.getByTestId('admin-restore-ccbak-btn'));
    await screen.findByTestId('admin-restore-modal');
    expect(events[0]).toBe('overlay:true:admin-restore-ccbak');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('admin-restore-modal')).toBeNull());
    expect(setPortalOverlayState).toHaveBeenLastCalledWith({ occluded: false });

    await userEvent.click(screen.getByTestId('admin-tab-updates'));
    const jsonBox = await screen.findByTestId('admin-portals-json-input');
    fireEvent.change(jsonBox, { target: { value: '{"schemaVersion":99}' } });
    await userEvent.click(screen.getByTestId('admin-portals-publish-btn'));
    expect(await screen.findByTestId('admin-updates-error')).toHaveTextContent(
      'Error en la definición de portales',
    );
    fireEvent.change(jsonBox, { target: { value: JSON.stringify(VALID_PORTALS_MANIFEST) } });
    await userEvent.click(screen.getByTestId('admin-portals-publish-btn'));
    expect(publishSignedPortalsConfig).toHaveBeenCalledWith(VALID_PORTALS_MANIFEST);
  });

  it('bloquea todas las mutaciones de Pantalla 7 en Modo Contingencia OFFLINE con tooltip oficial', async () => {
    const adminBridge = buildMockAdminBridge();
    useAuthSessionStore
      .getState()
      .setSessionUser(mkUser('00000000-0000-4000-8000-000000000001', 'jefe', 'SUPERADMIN'));
    useAuthSessionStore.getState().setActiveRoute('admin');
    useAuthSessionStore.getState().setTransportMode('OFFLINE_READONLY', null);

    render(
      <AppShellCoordinator
        bridge={createDesktopBridge()}
        bootstrap={mkBootstrap('SERVER_MAIN')}
        adminBridge={adminBridge}
      />,
    );
    for (const id of [
      'admin-server-toggle-btn',
      'admin-pairing-generate-btn',
      'admin-device-revoke-btn',
    ]) {
      const btn = await screen.findByTestId(id);
      expect(btn).toBeDisabled();
      expect(btn).toHaveAttribute('title', OFFLINE_READONLY_TOOLTIP);
    }
    await userEvent.click(screen.getByTestId('admin-tab-backups'));
    for (const id of [
      'admin-backup-local-btn',
      'admin-usb-register-btn',
      'admin-restore-ccbak-btn',
    ]) {
      const btn = await screen.findByTestId(id);
      expect(btn).toBeDisabled();
      expect(btn).toHaveAttribute('title', OFFLINE_READONLY_TOOLTIP);
    }
    await userEvent.click(screen.getByTestId('admin-tab-users'));
    expect(await screen.findByTestId('admin-user-create-submit')).toBeDisabled();
    await userEvent.click(screen.getByTestId('admin-tab-whitelabel'));
    expect(await screen.findByTestId('admin-whitelabel-save-btn')).toBeDisabled();
    await userEvent.click(screen.getByTestId('admin-tab-updates'));
    expect(await screen.findByTestId('admin-update-announce-btn')).toBeDisabled();
  });
});
