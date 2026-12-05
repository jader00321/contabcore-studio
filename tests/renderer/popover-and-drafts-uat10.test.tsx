// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { computeRucCheckDigit, type UserRole } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { InfoTip } from '../../apps/desktop/src/renderer/components/InfoTip';
import { RestoreCcbakModal } from '../../apps/desktop/src/renderer/features/admin/RestoreCcbakModal';
import { UserInspectorEditModal } from '../../apps/desktop/src/renderer/features/admin/UserInspectorEditModal';
import {
  FieldHelpPopover,
  UserRoleGuideModal,
} from '../../apps/desktop/src/renderer/features/admin/UserRoleGuidanceCard';
import { AssignRucModal } from '../../apps/desktop/src/renderer/features/board-0-9/AssignRucModal';
import { ClientRowActions } from '../../apps/desktop/src/renderer/features/board-0-9/ClientRowActions';
import { CreateClientModal } from '../../apps/desktop/src/renderer/features/board-0-9/CreateClientModal';
import { CreateCampaignModal } from '../../apps/desktop/src/renderer/features/campaigns/CreateCampaignModal';
import { AppShellCoordinator } from '../../apps/desktop/src/renderer/features/shell/AppShellCoordinator';
import { ContingencyReadOnlyBanner } from '../../apps/desktop/src/renderer/features/shell/ContingencyReadOnlyBanner';
import { PinLockScreen } from '../../apps/desktop/src/renderer/features/shell/PinLockScreen';
import { VaultEntryFormModal } from '../../apps/desktop/src/renderer/features/vault/VaultEntryFormModal';
import { useActivePopoverStore } from '../../apps/desktop/src/renderer/hooks/useActivePopoverStore';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useModalDraftStore } from '../../apps/desktop/src/renderer/hooks/useModalDraftStore';
import { mapClientRowToBoardItem } from '../../apps/desktop/src/renderer/hooks/useWorkspaceLoader';
import {
  useWorkspaceStore,
  type BoardClientItem,
} from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';
import {
  buildFallbackBootstrap,
  buildFallbackCreatedClient,
} from '../../apps/desktop/src/renderer/services/desktop-bridge-fallbacks';

const mkRuc = (p10: string) => `${p10}${computeRucCheckDigit(p10)}`;
const mkUser = (id: string, role: UserRole): AuthUserProfile => ({
  id,
  username: `user_${id}`,
  fullName: role === 'SUPERADMIN' ? 'Jefe Estudio' : 'Ana Contadora',
  role,
  canViewSecretsDirect: role === 'SUPERADMIN',
  secretScope: role === 'SUPERADMIN' ? 'GLOBAL' : 'NONE',
  offlineCachePolicy: role === 'ACCOUNTANT_WORKER' ? 'DIRECTORY_ONLY' : 'FULL_READONLY',
  portfolioScope: 'ALL_CLIENTS',
});
const BOSS = mkUser('u-boss', 'SUPERADMIN');
const WORKER_ALL = mkUser('u-worker', 'ACCOUNTANT_WORKER');
const DEMO_CLIENT: BoardClientItem = {
  ...mapClientRowToBoardItem(
    buildFallbackCreatedClient({
      ruc: mkRuc('2010007097'),
      razonSocial: 'COMERCIAL ANDINA SAC',
      regimen: 'RMT',
      plameMode: 'PLAME_AFP',
      esPrico: false,
      sireAfecto: true,
      lifecycleStatus: 'ACTIVO',
      posibleRetorno: false,
    }),
  ),
  id: 'cli-1',
  tags: [],
  isAssignedToCurrentUser: false,
  availableVaultCodes: ['SUNAT_SOL'],
  hasSunatSol: true,
  sunatSolHealth: 'OK',
};
const [noop, asyncNoop] = [() => undefined, async () => undefined];
const byId = (tid: string) => screen.getByTestId(tid);
const setVal = (tid: string, value: string) => fireEvent.change(byId(tid), { target: { value } });
const getBackdrop = (el: HTMLElement) => (el.classList.contains('fixed') ? el : el.parentElement!);
const clickBackdrop = (tid: string) => {
  const bd = getBackdrop(byId(tid));
  fireEvent.mouseDown(bd);
  fireEvent.click(bd);
  return bd;
};
const dumpDrafts = () =>
  JSON.stringify(Object.values(useModalDraftStore.getState().drafts).map((d) => d.data));
const resetStores = () => {
  useActivePopoverStore.getState().closePopover();
  useModalDraftStore.getState().clearAllDrafts();
};

describe('UAT-10C Popovers Exclusivos, Backdrop Seguro y Borradores 5 Min Zero-Trust', () => {
  beforeEach(() => {
    resetStores();
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.getState().setTransportMode('LOCAL_SERVER');
    useWorkspaceStore.getState().resetWorkspaceState();
  });

  afterEach(() => {
    resetStores();
    vi.useRealTimers();
    cleanup();
    vi.restoreAllMocks();
  });

  it('mantiene exclusividad global entre InfoTip, Lanzar, FieldHelp y popovers TopBar, cerrando en Esc/fuera/ruta', async () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), 'apps/desktop/src/renderer/styles/index.css'),
      'utf8',
    );
    expect(css).toContain('@keyframes cc-popover-enter');
    expect(css).toContain('.animate-popover-enter');

    render(
      <div>
        <span data-testid="outside-zone">Zona libre</span>
        <InfoTip testId="tip-a" label="Tip A" content="Contenido A" />
        <InfoTip testId="tip-b" label="Tip B" content="Contenido B" />
        <FieldHelpPopover topic="role" label="Rol" />
        <ClientRowActions
          client={DEMO_CLIENT}
          userRole="SUPERADMIN"
          isContingencyOffline={false}
          onLaunchPortal={noop}
          onOpenClient360={noop}
          onReportRejectedKey={noop}
        />
      </div>,
    );

    fireEvent.click(byId('tip-a'));
    expect(screen.getByRole('tooltip')).toHaveClass('animate-popover-enter');
    fireEvent.click(byId('tip-b'));
    expect(screen.getAllByRole('tooltip')).toHaveLength(1);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Contenido B');

    fireEvent.click(byId(`client-portals-menu-btn-${DEMO_CLIENT.ruc}`));
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(screen.getByRole('menu')).toHaveClass('animate-popover-enter');

    fireEvent.click(byId('admin-help-btn-role'));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(byId('admin-help-panel-role')).toHaveClass('animate-popover-enter');

    fireEvent.pointerDown(byId('outside-zone'));
    expect(screen.queryByTestId('admin-help-panel-role')).toBeNull();

    fireEvent.click(byId('tip-a'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    cleanup();

    useAuthSessionStore.getState().setSessionUser(BOSS);
    useWorkspaceStore.getState().setClients([DEMO_CLIENT]);
    const boot = buildFallbackBootstrap({
      isConfigured: true,
      nodeRole: 'SERVER_MAIN',
      serverState: 'RUNNING',
    });
    render(<AppShellCoordinator bridge={createDesktopBridge()} bootstrap={boot} />);

    fireEvent.click(byId('topbar-server-1click-btn'));
    expect(await screen.findByTestId('topbar-server-popover')).toHaveClass('animate-popover-enter');

    fireEvent.click(byId('topbar-notifications-btn'));
    await waitFor(() => expect(screen.queryByTestId('topbar-server-popover')).toBeNull());
    expect(await screen.findByTestId('notification-popover')).toHaveClass('animate-popover-enter');

    fireEvent.click(byId('board-infotip-only-mine'));
    await waitFor(() => expect(screen.queryByTestId('notification-popover')).toBeNull());
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    fireEvent.click(byId('sidebar-nav-campaigns'));
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(useActivePopoverStore.getState().activePopoverId).toBeNull();
  });

  it('useBackdropClose evita cierres por arrastre, protege PinLockScreen/purga y resetFilters respeta ALL_CLIENTS', () => {
    const [onCancelCreate, onCloseGuide, onUnlock, onDismissPurge] = [
      vi.fn(),
      vi.fn(),
      vi.fn(),
      vi.fn(),
    ];
    const pinProps = {
      open: true,
      currentUser: BOSS,
      failedAttempts: 0,
      requiresMasterPassword: false,
      onVerifyUnlock: async () => ({ ok: false }),
      onRecordFailure: noop,
      onUnlocked: onUnlock,
    };
    const purgeProps = {
      isOffline: true,
      lastSyncAt: null,
      cacheExpiresAt: null,
      purgeNotice: { code: 'CACHE_TTL_EXPIRED' as const, message: 'Caché expirado.' },
      onRetryConnection: noop,
      onDismissPurgeNotice: onDismissPurge,
    };
    render(
      <div>
        <CreateClientModal
          isOffline={false}
          busy={false}
          errorMessage={null}
          onSubmit={asyncNoop}
          onCancel={onCancelCreate}
        />
        <UserRoleGuideModal onClose={onCloseGuide} />
        <PinLockScreen {...pinProps} />
        <ContingencyReadOnlyBanner {...purgeProps} />
      </div>,
    );

    const createBd = getBackdrop(byId('board-create-client-modal'));
    fireEvent.mouseDown(byId('create-client-razon-input'));
    fireEvent.click(createBd);
    expect(onCancelCreate).not.toHaveBeenCalled();

    clickBackdrop('board-create-client-modal');
    expect(onCancelCreate).toHaveBeenCalledTimes(1);

    clickBackdrop('admin-users-role-guide-modal');
    expect(onCloseGuide).toHaveBeenCalledTimes(1);

    const pinBd = clickBackdrop('pin-lock-screen');
    fireEvent.keyDown(pinBd, { key: 'Escape' });
    expect(byId('pin-lock-screen')).toBeInTheDocument();
    expect(onUnlock).not.toHaveBeenCalled();

    clickBackdrop('contingency-purge-modal');
    expect(onDismissPurge).not.toHaveBeenCalled();
    expect(useModalDraftStore.getState().drafts['pin-lock']).toBeUndefined();

    act(() => {
      useAuthSessionStore.getState().setSessionUser(WORKER_ALL);
      useWorkspaceStore.getState().patchFilters({ onlyMyPortfolio: true, search: 'ANDINA' });
      useWorkspaceStore.getState().resetFilters(false);
    });
    expect(useWorkspaceStore.getState().filters.onlyMyPortfolio).toBe(false);
    expect(useWorkspaceStore.getState().filters.search).toBe('');
  });

  it('conserva borradores independientes 5 min (300_000 ms), pausa abierto, limpia formulario y borra manual', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T15:00:00Z'));

    const props = {
      isOffline: false,
      busy: false,
      errorMessage: null,
      onSubmit: asyncNoop,
      onCancel: noop,
    };
    const { unmount: unmountClient1 } = render(<CreateClientModal {...props} />);
    setVal('create-client-razon-input', 'ANDES CONTABLE SAC');
    fireEvent.click(byId('create-client-sol-toggle'));
    setVal('create-client-sol-username', 'MODDATOS');
    setVal('create-client-sol-secret', 'ClaveSolSecreta99');
    const draftSnap = useModalDraftStore.getState().drafts['create-client'];
    expect(draftSnap?.data).toMatchObject({
      razonSocial: 'ANDES CONTABLE SAC',
      solUsername: 'MODDATOS',
    });
    expect('solSecret' in (draftSnap?.data ?? {})).toBe(false);
    expect(dumpDrafts()).not.toContain('ClaveSolSecreta99');
    act(() => vi.advanceTimersByTime(600_000));
    expect(useModalDraftStore.getState().hasDraft('create-client')).toBe(true);
    unmountClient1();
    act(() => vi.advanceTimersByTime(180_000));
    expect(useModalDraftStore.getState().hasDraft('create-client')).toBe(true);
    const { unmount: unmountClient2 } = render(<CreateClientModal {...props} />);
    expect(byId('create-client-razon-input')).toHaveValue('ANDES CONTABLE SAC');
    expect(byId('create-client-sol-username')).toHaveValue('MODDATOS');
    expect(byId('create-client-sol-secret')).toHaveValue('');
    expect(screen.getByText(/sus datos se conservan 5 min/i)).toBeInTheDocument();
    fireEvent.click(byId('modal-clear-draft-btn'));
    expect(byId('create-client-razon-input')).toHaveValue('');
    expect(useModalDraftStore.getState().hasDraft('create-client')).toBe(false);
    setVal('create-client-razon-input', 'TEMPORAL SAC');
    expect(useModalDraftStore.getState().hasDraft('create-client')).toBe(true);
    setVal('create-client-razon-input', '');
    expect(useModalDraftStore.getState().hasDraft('create-client')).toBe(false);
    setVal('create-client-razon-input', 'EMPRESA UNO SAC');
    unmountClient2();
    act(() => vi.advanceTimersByTime(180_000));
    const { unmount: unmountCampaign } = render(
      <CreateCampaignModal periodYm="2026-12" busy={false} onConfirm={noop} onCancel={noop} />,
    );
    fireEvent.change(screen.getByLabelText(/Nombre descriptivo/i), {
      target: { value: 'Campaña Especial Dic' },
    });
    unmountCampaign();
    act(() => vi.advanceTimersByTime(120_000));
    expect(useModalDraftStore.getState().hasDraft('create-client')).toBe(false);
    expect(useModalDraftStore.getState().hasDraft('create-campaign')).toBe(true);
    act(() => vi.advanceTimersByTime(180_000));
    expect(useModalDraftStore.getState().hasDraft('create-campaign')).toBe(false);
  });

  it('aplica Zero-Trust en Bóveda, Inspector y .ccbak, limpia al guardar y purga al cerrar sesión/cambiar usuario', async () => {
    const vaultProps = {
      open: true,
      clientId: 'cli-1',
      mode: 'create' as const,
      existingCodes: [] as const,
      isContingencyOffline: false,
      onCancel: noop,
      onSubmit: asyncNoop,
    };
    const { unmount: unmountVault } = render(<VaultEntryFormModal {...vaultProps} />);
    setVal('vault-form-username', 'USU_SOL');
    setVal('vault-form-secret', 'SecretoBoveda1');
    expect(useModalDraftStore.getState().getDraft('vault-entry:cli-1')).toEqual({
      usernamePlain: 'USU_SOL',
    });
    expect(dumpDrafts()).not.toContain('SecretoBoveda1');
    unmountVault();
    const { unmount: unmountVault2 } = render(
      <VaultEntryFormModal {...vaultProps} clientId="cli-2" />,
    );
    expect((byId('vault-form-username') as HTMLInputElement).value).toBe('');
    unmountVault2();

    const inspProps = {
      user: { ...WORKER_ALL, isActive: true, hasPin: true, pinLocked: false },
      currentUserId: BOSS.id,
      activeSuperadminCount: 1,
      isContingencyOffline: false,
      onClose: noop,
      onSave: asyncNoop,
      onUnlockPin: asyncNoop,
    };
    const { unmount: unmountInspector } = render(<UserInspectorEditModal {...inspProps} />);
    setVal('admin-edit-fullname-input', 'Ana Editada');
    fireEvent.click(byId('admin-edit-toggle-credentials-btn'));
    setVal('admin-edit-password-input', 'NuevaClaveAdmin88');
    setVal('admin-edit-password-confirm-input', 'NuevaClaveAdmin88');
    setVal('admin-edit-pin-input', '4820');
    expect(dumpDrafts()).toContain('Ana Editada');
    expect(dumpDrafts()).not.toContain('NuevaClaveAdmin88');
    expect(dumpDrafts()).not.toContain('4820');
    unmountInspector();

    const { unmount: unmountRestore } = render(
      <RestoreCcbakModal busy={false} onCancel={noop} onConfirm={noop} />,
    );
    setVal('admin-restore-path-input', 'C:\\Backups\\estudio.ccbak');
    setVal('admin-restore-username-input', 'jefe_admin');
    setVal('admin-restore-password-input', 'ClaveMaestraSecret2026');
    fireEvent.click(byId('admin-restore-tab-key'));
    setVal('admin-restore-key-input', 'AAAA-BBBB-CCCC-DDDD');
    expect(useModalDraftStore.getState().getDraft('restore-ccbak')).toEqual({
      filePath: 'C:\\Backups\\estudio.ccbak',
    });
    expect(dumpDrafts()).not.toContain('jefe_admin');
    expect(dumpDrafts()).not.toContain('ClaveMaestraSecret2026');
    expect(dumpDrafts()).not.toContain('AAAA-BBBB-CCCC-DDDD');
    unmountRestore();

    const rucProps = {
      client: { ...DEMO_CLIENT, ruc: null, lifecycleStatus: 'EN_TRAMITE' as const },
      isOffline: false,
      busy: false,
      errorMessage: null,
      onSubmit: async () => true,
      onCancel: noop,
    };
    const { unmount: unmountRuc } = render(<AssignRucModal {...rucProps} />);
    setVal('assign-ruc-input', mkRuc('2060123456'));
    expect(useModalDraftStore.getState().hasDraft('assign-ruc', DEMO_CLIENT.id)).toBe(true);
    await act(async () => {
      fireEvent.click(byId('assign-ruc-submit-btn'));
    });
    expect(useModalDraftStore.getState().hasDraft('assign-ruc')).toBe(false);
    unmountRuc();

    useAuthSessionStore.getState().setSessionUser(BOSS);
    expect(Object.keys(useModalDraftStore.getState().drafts).length).toBeGreaterThanOrEqual(3);
    useAuthSessionStore.getState().clearAuthenticatedSession();
    expect(useModalDraftStore.getState().drafts).toEqual({});

    useAuthSessionStore.getState().setSessionUser(BOSS);
    useModalDraftStore.getState().saveDraft('create-client', { razonSocial: 'OTRA SAC' });
    useAuthSessionStore.getState().setSessionUser(WORKER_ALL);
    expect(useModalDraftStore.getState().drafts).toEqual({});
  });
});
