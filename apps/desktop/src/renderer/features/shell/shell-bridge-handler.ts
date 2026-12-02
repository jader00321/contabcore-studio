import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { IpcEventPushPayload } from '@contabcore/shared/contracts/ipc';
import type { UiNotificationItem } from '../../hooks/useAuthSessionStore';
import type { DesktopBridge } from '../../services/desktop-bridge';
import type { UiTransportMode } from '../../services/contingency-guard';

export const SHELL_FALLBACK_ADMIN: AuthUserProfile = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'admin',
  fullName: 'Administrador',
  role: 'SUPERADMIN',
  canViewSecretsDirect: true,
  secretScope: 'GLOBAL',
  offlineCachePolicy: 'FULL_READONLY',
};

interface ShellBridgeEventContext {
  bridge: DesktopBridge;
  activeTabId: string | null;
  tabs: readonly { id: string; clientId: string }[];
  updatePortalTab: (tabId: string, patch: Record<string, unknown>) => void;
  switchPortalTab: (tabId: string) => void;
  setTransportMode: (mode: UiTransportMode, latencyMs?: number | null) => void;
  pushNotification: (item: Omit<UiNotificationItem, 'read'>) => void;
  setAvailableUpdate: (upd: { version: string; releaseNotes?: string } | null) => void;
  setPortalsConfigVersion: (version: string | null) => void;
}

/** Procesa eventos push IPC del Main Process hacia los stores Zustand del Shell. */
export function applyShellIpcEvent(event: IpcEventPushPayload, ctx: ShellBridgeEventContext): void {
  const now = new Date().toISOString();
  if (event.type === 'transport:changed') {
    ctx.setTransportMode(event.transportMode, event.latencyMs);
  } else if (event.type === 'system:update-available') {
    ctx.setAvailableUpdate({ version: event.version, releaseNotes: event.releaseNotes });
    ctx.pushNotification({
      id: `update-${event.version}`,
      tab: 'system',
      title: `Actualización LAN v${event.version} disponible`,
      detail: event.releaseNotes ?? 'Lista para aplicar desde servidor local.',
      createdAt: now,
    });
  } else if (event.type === 'portals:config-updated') {
    ctx.setPortalsConfigVersion(event.configVersion);
    ctx.pushNotification({
      id: `portals-${event.configVersion}`,
      tab: 'system',
      title: `Portales actualizados v${event.configVersion}`,
      detail: 'Selectores recargados en caliente sin cerrar sesiones activas.',
      createdAt: now,
    });
  } else if (event.type === 'portal:download-completed') {
    ctx.pushNotification({
      id: `dl-${Date.now()}`,
      tab: 'operational',
      title: 'Constancia archivada',
      detail: event.relativePath,
      createdAt: now,
    });
    for (const t of ctx.tabs.filter((item) => item.clientId === event.clientId)) {
      ctx.updatePortalTab(t.id, {
        lastDownload: {
          relativePath: event.relativePath,
          fileName: event.fileName,
          downloadedAt: now,
        },
      });
    }
  } else if (event.type === 'portal:captcha-detected') {
    ctx.updatePortalTab(event.viewId, { captchaRequired: true });
  } else if (event.type === 'portal:inline-pdf-detected') {
    ctx.updatePortalTab(event.viewId, { inlinePdfUrl: event.available ? 'inline://pdf' : null });
  } else if (event.type === 'portal:navigation-state') {
    ctx.updatePortalTab(event.viewId, {
      isLoading: event.isLoading,
      navigation: {
        canGoBack: event.canGoBack,
        canGoForward: event.canGoForward,
        currentHost: event.currentHost,
        pageTitle: event.pageTitle,
      },
    });
  } else if (event.type === 'shortcut:triggered') {
    if (event.shortcut === 'REINJECT_CREDENTIALS' && ctx.activeTabId) {
      const targetTabId = ctx.activeTabId;
      ctx.updatePortalTab(targetTabId, { isLoading: true });
      void ctx.bridge
        .reinjectPortalCredentials(targetTabId)
        .then((res) => {
          ctx.updatePortalTab(targetTabId, {
            isLoading: false,
            captchaRequired: res?.status === 'CAPTCHA_REQUIRED',
            keyRejected: res?.status === 'CREDENTIALS_REJECTED',
          });
        })
        .catch(() => {
          ctx.updatePortalTab(targetTabId, { isLoading: false });
        });
    } else if (event.shortcut === 'SWITCH_TAB_LAST' && ctx.tabs.length > 0) {
      const targetId = ctx.tabs[ctx.tabs.length - 1]!.id;
      ctx.switchPortalTab(targetId);
      void ctx.bridge.switchPortalTab({ target: targetId });
    } else if (event.shortcut.startsWith('SWITCH_TAB_')) {
      const target = ctx.tabs[Number(event.shortcut.replace('SWITCH_TAB_', '')) - 1];
      if (target) {
        ctx.switchPortalTab(target.id);
        void ctx.bridge.switchPortalTab({ target: target.id });
      }
    }
  }
}
