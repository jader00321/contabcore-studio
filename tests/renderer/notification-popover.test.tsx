// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BootstrapResponse, IpcEventPushPayload } from '@contabcore/shared/contracts/ipc';
import { App } from '../../apps/desktop/src/renderer/App';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../apps/desktop/src/renderer/services/contingency-guard';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';

function buildBootstrap(overrides?: Partial<BootstrapResponse>): BootstrapResponse {
  return {
    isConfigured: true,
    nodeRole: 'CLIENT_LAN',
    serverState: 'RUNNING',
    serverPort: 4820,
    appVersion: '0.1.0',
    transportMode: 'LAN',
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

describe('F2-S3 NotificationPopover en 3 pestanas y OverlayOcclusionProvider', () => {
  beforeEach(() => {
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.setState({ bootstrap: null, transportMode: 'LAN' });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('adquiere occlusion ANTES de montar, cambia entre las 3 pestanas, respeta guard OFFLINE y libera en Esc', async () => {
    let ipcListener: ((evt: IpcEventPushPayload) => void) | null = null;
    const callTimeline: Array<{ occluded: boolean; reason?: string; popoverInDom: boolean }> = [];
    const triggerUpdateAndRestart = vi.fn(async () => ({ ok: true }));

    const bridge = createDesktopBridge({
      setPortalOverlayState: vi.fn(async (payload) => {
        callTimeline.push({
          occluded: payload.occluded,
          ...(payload.reason ? { reason: payload.reason } : {}),
          popoverInDom: Boolean(document.querySelector('[data-testid="notification-popover"]')),
        });
      }),
      triggerUpdateAndRestart,
      onEventPush: (cb) => {
        ipcListener = cb;
        return () => {
          ipcListener = null;
        };
      },
    });

    const user = userEvent.setup();
    render(<App bridge={bridge} initialBootstrap={buildBootstrap()} />);

    act(() => {
      const store = useAuthSessionStore.getState();
      store.pushNotification({
        id: 'urg-1',
        tab: 'urgent',
        title: 'Orden Directa Critica',
        detail: 'Revisar PDT 621 cliente prioritario',
        createdAt: new Date().toISOString(),
      });
      store.pushNotification({
        id: 'op-1',
        tab: 'operational',
        title: 'Pase Temporal Aprobado',
        detail: 'Acceso habilitado por 15 min',
        createdAt: new Date().toISOString(),
      });
      ipcListener?.({
        type: 'system:update-available',
        version: '0.2.0',
        releaseNotes: 'Parche de actualizacion LAN firmado',
      });
      ipcListener?.({
        type: 'portals:config-updated',
        configVersion: '2026.12.01.1',
      });
    });

    await user.click(screen.getByTestId('topbar-notifications-btn'));
    const popover = await screen.findByTestId('notification-popover');
    expect(popover).toBeInTheDocument();

    expect(callTimeline[0]).toEqual({
      occluded: true,
      reason: 'notification-popover',
      popoverInDom: false,
    });

    // Pestana Urgentes visible por defecto + 3 tabs presentes
    const tabUrgentes = screen.getByTestId('notif-tab-urgentes');
    const tabOperativas = screen.getByTestId('notif-tab-operativas');
    const tabSistema = screen.getByTestId('notif-tab-sistema');
    expect(tabUrgentes).toBeInTheDocument();
    expect(tabOperativas).toBeInTheDocument();
    expect(tabSistema).toBeInTheDocument();
    expect(screen.getByText('Orden Directa Critica')).toBeInTheDocument();

    // Cambiar a Operativas
    await user.click(tabOperativas);
    expect(screen.getByText('Pase Temporal Aprobado')).toBeInTheDocument();

    // Cambiar a Sistema -> version LAN y boton Actualizar y Reiniciar habilitado en LAN
    await user.click(tabSistema);
    expect(screen.getByText('Actualización LAN v0.2.0 disponible')).toBeInTheDocument();
    const updateBtn = screen.getByTestId('notif-btn-update-restart');
    expect(updateBtn).toBeEnabled();

    await user.click(updateBtn);
    await waitFor(() => expect(triggerUpdateAndRestart).toHaveBeenCalledTimes(1));

    // Cambiar transporte a OFFLINE -> Actualizar y Reiniciar queda deshabilitado con tooltip solo lectura
    act(() => {
      ipcListener?.({ type: 'transport:changed', transportMode: 'OFFLINE', latencyMs: null });
    });
    const disabledBtn = screen.getByTestId('notif-btn-update-restart');
    expect(disabledBtn).toBeDisabled();
    expect(disabledBtn).toHaveAttribute('title', OFFLINE_READONLY_TOOLTIP);

    // Pulsar Esc cierra el popover y libera oclusion de WebContentsView
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('notification-popover')).toBeNull());
    await waitFor(() => expect(callTimeline.at(-1)?.occluded).toBe(false));
  });
});
