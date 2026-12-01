// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { AppShellCoordinator } from '../../apps/desktop/src/renderer/features/shell/AppShellCoordinator';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useWorkspaceStore } from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { createAdminBridge } from '../../apps/desktop/src/renderer/services/admin-bridge';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';
import { createHierarchyBridge } from '../../apps/desktop/src/renderer/services/hierarchy-bridge';
import { createOperationsBridge } from '../../apps/desktop/src/renderer/services/operations-bridge';
import { CAMPAIGN_MOCK, mkItem, SUMMARY_MOCK } from './campaigns-test-fixtures';
import {
  FINDING_ESCALADO,
  H_CLIENTS,
  mkBootstrap,
  mkUser,
  ORDER_CRITICA,
  PASS_PENDING,
  TEAM_USERS,
} from './hierarchy-test-fixtures';

const EMOJI_PATTERN = /[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF]/;

const TARGET_VIEWPORTS = [
  { label: '1280x720', width: 1280, height: 720, collapseSidebar: true },
  { label: '1366x768', width: 1366, height: 768, collapseSidebar: true },
  { label: '1920x1080', width: 1920, height: 1080, collapseSidebar: false },
] as const;

const KEY_ROUTES = [
  { route: 'board', sentinelTestId: 'daily-board-screen' },
  { route: 'workspace', sentinelTestId: 'multisession-workspace' },
  { route: 'campaigns', sentinelTestId: 'campaigns-board-screen' },
  { route: 'hierarchy', sentinelTestId: 'hierarchy-hub-screen' },
  { route: 'admin', sentinelTestId: 'admin-server-toggle-btn' },
] as const;

function setViewportSize(width: number, height: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    writable: true,
    value: height,
  });
  window.dispatchEvent(new Event('resize'));
}

describe('F3-S4 Responsivo Anti-Overflow (1280x720, 1366x768, 1920x1080) y Cero Emojis', () => {
  beforeEach(() => {
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.getState().setTransportMode('LOCAL_SERVER');
    useWorkspaceStore.getState().resetWorkspaceState();
    useWorkspaceStore.getState().setClients(H_CLIENTS);
    useWorkspaceStore.getState().openPortalTab({
      clientId: H_CLIENTS[0]!.id,
      ruc: H_CLIENTS[0]!.ruc,
      razonSocial: H_CLIENTS[0]!.razonSocial,
      portalCode: 'SUNAT_SOL_BUZON',
    });
    vi.restoreAllMocks();
  });

  afterEach(() => cleanup());

  it.each(TARGET_VIEWPORTS)(
    'mantiene Shell sin scroll horizontal, controles primarios visibles y 0 emojis en $label',
    async ({ width, height, collapseSidebar }) => {
      act(() => setViewportSize(width, height));

      const opsBridge = createOperationsBridge({
        listCampaigns: vi.fn().mockResolvedValue([CAMPAIGN_MOCK]),
        getCampaignItems: vi.fn().mockResolvedValue({
          campaign: CAMPAIGN_MOCK,
          summary: SUMMARY_MOCK,
          items: [mkItem(1, 'POR_VENCER', H_CLIENTS[0]!.razonSocial)],
        }),
      });
      const hBridge = createHierarchyBridge({
        listFindings: vi.fn().mockResolvedValue([FINDING_ESCALADO]),
        listDirectOrders: vi.fn().mockResolvedValue([ORDER_CRITICA]),
        listTempPasses: vi.fn().mockResolvedValue([PASS_PENDING]),
        listTeamUsers: vi.fn().mockResolvedValue(TEAM_USERS),
      });
      const adminBridge = createAdminBridge();

      for (const spec of KEY_ROUTES) {
        useAuthSessionStore.getState().setSessionUser(mkUser('u-boss', 'J. Mendoza', 'SUPERADMIN'));
        useAuthSessionStore.setState({
          sidebarCollapsed: collapseSidebar,
          activeRoute: spec.route,
        });

        const { container } = render(
          <AppShellCoordinator
            bridge={createDesktopBridge()}
            bootstrap={mkBootstrap()}
            operationsBridge={opsBridge}
            hierarchyBridge={hBridge}
            adminBridge={adminBridge}
          />,
        );

        expect(await screen.findByTestId(spec.sentinelTestId)).toBeInTheDocument();
        const shellRoot = screen.getByTestId('shell-root-container');
        expect(shellRoot).toHaveClass('overflow-x-hidden');
        expect(shellRoot.scrollWidth).toBeLessThanOrEqual(shellRoot.clientWidth);

        expect(screen.getByTestId('topbar-omnisearch-trigger')).toBeVisible();
        expect(screen.getByTestId(`sidebar-nav-${spec.route}`)).toBeVisible();
        expect(screen.getByTestId('shell-sidebar-nav')).toHaveClass(
          collapseSidebar ? 'w-[64px]' : 'w-[228px]',
        );

        if (spec.route === 'board') {
          expect(screen.getByTestId(`client-launch-btn-${H_CLIENTS[0]!.ruc}`)).toBeInTheDocument();
        } else if (spec.route === 'campaigns') {
          expect(await screen.findByTestId('campaigns-matrix-table')).toBeInTheDocument();
        } else if (spec.route === 'hierarchy') {
          expect(screen.getByTestId('hierarchy-boss-emit-order-btn')).toBeInTheDocument();
        }

        expect(EMOJI_PATTERN.test(container.innerHTML)).toBe(false);
        cleanup();
      }
    },
  );
});
