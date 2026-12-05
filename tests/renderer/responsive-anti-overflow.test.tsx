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
  { route: 'importer', sentinelTestId: 'importer-dropzone' },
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
        useAuthSessionStore
          .getState()
          .setSessionUser(mkUser('u-boss', 'Julio Vasquez Demo', 'SUPERADMIN'));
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
        expect(shellRoot).toHaveClass(
          'h-full',
          'min-h-0',
          'overflow-x-hidden',
          'overflow-y-hidden',
        );
        expect(shellRoot.scrollWidth).toBeLessThanOrEqual(shellRoot.clientWidth);

        const mainEl = container.querySelector('main');
        expect(mainEl).not.toBeNull();
        const stageEl = screen.getByTestId('shell-route-stage');
        if (spec.route === 'workspace') {
          expect(mainEl).toHaveClass('min-h-0', 'flex-1', 'flex-col', 'overflow-hidden', 'p-0');
          expect(stageEl).toHaveClass('h-full', 'min-h-0', 'flex-1', 'flex-col');
        } else {
          expect(mainEl).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto', 'pb-8');
          expect(mainEl).not.toHaveClass('flex-col');
          expect(stageEl).toHaveClass('min-h-full', 'flex-col', 'pb-4');
          expect(stageEl).not.toHaveClass('h-full');
        }

        const searchTrigger = screen.getByTestId('topbar-omnisearch-trigger');
        expect(searchTrigger).toBeVisible();
        expect(searchTrigger).toHaveClass('min-w-0', 'flex-1', 'max-w-md');
        const userPill = screen.getByTestId('topbar-user-role-pill');
        expect(userPill).toHaveClass('whitespace-nowrap');
        expect(userPill).toHaveTextContent('Julio Vasquez Demo');
        const userFullName = screen.getByTestId('topbar-user-fullname');
        expect(userFullName).toHaveClass('max-w-[200px]', 'whitespace-nowrap');
        expect(userFullName).not.toHaveClass('max-w-28');
        const activeNavBtn = screen.getByTestId(`sidebar-nav-${spec.route}`);
        expect(activeNavBtn).toBeVisible();
        expect(activeNavBtn).toHaveClass('bg-brand');
        expect(activeNavBtn.getAttribute('title')).toBeTruthy();

        const toggleBtn = screen.getByTestId('sidebar-toggle-btn');
        expect(toggleBtn).toBeVisible();
        const expectedToggleLabel = collapseSidebar
          ? 'Expandir barra lateral (Ctrl+B)'
          : 'Colapsar barra lateral (Ctrl+B)';
        expect(toggleBtn).toHaveAttribute('title', expectedToggleLabel);
        expect(toggleBtn).toHaveAttribute('aria-label', expectedToggleLabel);

        const sidebar = screen.getByTestId('shell-sidebar-nav');
        expect(sidebar).toHaveClass(collapseSidebar ? 'w-[64px]' : 'w-[228px]');
        expect(sidebar).toHaveClass('h-full', 'min-h-0', 'overflow-hidden');
        if (collapseSidebar) {
          expect(activeNavBtn.getAttribute('title')).toContain('—');
          expect(activeNavBtn.getAttribute('aria-label')).toContain('—');
        }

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
