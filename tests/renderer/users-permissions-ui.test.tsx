// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { AdminCenterCoordinator } from '../../apps/desktop/src/renderer/features/admin/AdminCenterCoordinator';
import { OverlayOcclusionProvider } from '../../apps/desktop/src/renderer/features/shell/OverlayOcclusionProvider';
import { useActivePopoverStore } from '../../apps/desktop/src/renderer/hooks/useActivePopoverStore';
import { useModalDraftStore } from '../../apps/desktop/src/renderer/hooks/useModalDraftStore';
import {
  createAdminBridge,
  type AdminBridgeApi,
  type AdminUserRecord,
} from '../../apps/desktop/src/renderer/services/admin-bridge';
import { OFFLINE_READONLY_TOOLTIP } from '../../apps/desktop/src/renderer/services/contingency-guard';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';

const TECH_ENUM_LEAK =
  /\b(SUPERADMIN|OPERATIONAL_ADMIN|TRUSTED_REMOTE_ADMIN|ACCOUNTANT_WORKER|TECH_SUPPORT|FULL_READONLY|DIRECTORY_ONLY|DISABLED|ASSIGNED|SUPERVISED|GLOBAL|NONE|ALL_CLIENTS|ASSIGNED_ONLY)\b/;

const JEFE_USER: AuthUserProfile = {
  id: 'u-jefe',
  username: 'jefe',
  fullName: 'Carlos Mendoza Jefe',
  role: 'SUPERADMIN',
  canViewSecretsDirect: true,
  secretScope: 'GLOBAL',
  offlineCachePolicy: 'FULL_READONLY',
};

const SEED_USERS: AdminUserRecord[] = [
  {
    ...JEFE_USER,
    isActive: true,
    hasPin: true,
    pinLocked: false,
    pinLockedUntil: null,
    pinFailedAttempts: 0,
    createdAt: '2026-11-30T15:00:00.000Z',
    updatedAt: '2026-11-30T15:00:00.000Z',
  },
  {
    id: 'u-ana',
    username: 'anacontadora',
    fullName: 'Ana Paredes Quispe',
    role: 'ACCOUNTANT_WORKER',
    canViewSecretsDirect: false,
    secretScope: 'NONE',
    offlineCachePolicy: 'DIRECTORY_ONLY',
    isActive: true,
    hasPin: true,
    pinLocked: true,
    pinLockedUntil: '2026-12-01T19:30:00.000Z',
    pinFailedAttempts: 5,
    createdAt: '2026-11-28T16:00:00.000Z',
    updatedAt: '2026-11-29T18:00:00.000Z',
  },
  {
    id: 'u-tech',
    username: 'soporte01',
    fullName: 'Luis Soporte Sistemas',
    role: 'TECH_SUPPORT',
    canViewSecretsDirect: false,
    secretScope: 'NONE',
    offlineCachePolicy: 'DISABLED',
    isActive: false,
    hasPin: false,
    pinLocked: false,
    pinLockedUntil: null,
    pinFailedAttempts: 0,
    createdAt: '2026-11-25T14:00:00.000Z',
    updatedAt: '2026-11-26T14:00:00.000Z',
  },
];

function buildHarness(options?: { offline?: boolean; overrides?: Partial<AdminBridgeApi> }) {
  const events: string[] = [];
  const setPortalOverlayState = vi
    .fn()
    .mockImplementation(async (p: { occluded: boolean; reason?: string }) => {
      events.push(`overlay:${p.occluded}:${p.reason ?? 'none'}`);
    });
  const desktopBridge = createDesktopBridge({ setPortalOverlayState });
  let users = SEED_USERS.map((u) => ({ ...u }));
  const createUser = vi.fn(async (input) => {
    const { password: _pw, pin, ...rest } = input;
    const rec: AdminUserRecord = {
      id: 'u-nuevo',
      ...rest,
      isActive: true,
      hasPin: Boolean(pin),
      pinLocked: false,
      pinLockedUntil: null,
      pinFailedAttempts: 0,
      createdAt: '2026-12-01T18:00:00.000Z',
      updatedAt: '2026-12-01T18:00:00.000Z',
    };
    users = [...users, rec];
    return rec;
  });
  const updateUserPolicy = vi.fn(async ({ id, ...patch }) => {
    const ex = users.find((u) => u.id === id)!;
    const { password: _pw, pin, clearPin, ...safePatch } = patch;
    const next: AdminUserRecord = {
      ...ex,
      ...safePatch,
      hasPin: pin ? true : clearPin ? false : ex.hasPin,
      pinLocked: pin || clearPin ? false : ex.pinLocked,
      updatedAt: '2026-12-01T19:00:00.000Z',
    };
    users = users.map((u) => (u.id === id ? next : u));
    return next;
  });
  const unlockUserPin = vi.fn(async (uid: string) => {
    users = users.map((u) =>
      u.id === uid ? { ...u, pinLocked: false, pinLockedUntil: null, pinFailedAttempts: 0 } : u,
    );
    return { unlocked: true as const, userId: uid };
  });
  const adminBridge = createAdminBridge({
    listUsers: vi.fn(async () => users),
    createUser,
    updateUserPolicy,
    unlockUserPin,
    ...options?.overrides,
  });

  const view = render(
    <OverlayOcclusionProvider bridge={desktopBridge}>
      <AdminCenterCoordinator
        currentUser={JEFE_USER}
        nodeRole="SERVER_MAIN"
        isContingencyOffline={Boolean(options?.offline)}
        desktopBridge={desktopBridge}
        adminBridge={adminBridge}
        initialSubTab="users"
      />
    </OverlayOcclusionProvider>,
  );
  return {
    ...view,
    events,
    desktopBridge,
    setPortalOverlayState,
    createUser,
    updateUserPolicy,
    unlockUserPin,
  };
}

describe('UAT-04B UI Usuarios, Guia Roles en Espanol e Inspector/Editor Modal', () => {
  beforeEach(() => {
    useActivePopoverStore.getState().closePopover();
    useModalDraftStore.getState().clearAllDrafts();
    vi.restoreAllMocks();
  });
  afterEach(() => {
    useActivePopoverStore.getState().closePopover();
    useModalDraftStore.getState().clearAllDrafts();
    cleanup();
  });

  it('muestra selectores/listado 100% en espanol, auto-ajusta 5 roles, bloquea prohibitivos y valida editable incompatible', async () => {
    const user = userEvent.setup();
    buildHarness();
    const roleSel = (await screen.findByTestId('admin-user-role-select')) as HTMLSelectElement;
    const scopeSel = screen.getByTestId('admin-user-scope-select') as HTMLSelectElement;
    const offlineSel = screen.getByTestId('admin-user-offline-select') as HTMLSelectElement;
    const portfolioSel = screen.getByTestId('admin-user-portfolio-select') as HTMLSelectElement;
    const directChk = screen.getByTestId('admin-user-direct-secrets-checkbox') as HTMLInputElement;

    for (const sel of [
      roleSel,
      scopeSel,
      offlineSel,
      portfolioSel,
      screen.getByTestId('admin-users-role-filter'),
      screen.getByTestId('admin-users-status-filter'),
    ]) {
      for (const opt of Array.from((sel as HTMLSelectElement).options)) {
        expect(opt.textContent ?? '').not.toMatch(TECH_ENUM_LEAK);
      }
    }
    expect(portfolioSel.value).toBe('ALL_CLIENTS');
    expect(portfolioSel.selectedOptions[0]?.textContent).toBe(
      'Todas las empresas del estudio (por defecto)',
    );
    const rowAna = await screen.findByTestId('admin-user-row-u-ana');
    expect(rowAna.textContent ?? '').not.toMatch(TECH_ENUM_LEAK);
    expect(rowAna).toHaveTextContent('Contador de Cartera');
    expect(rowAna).toHaveTextContent('Acceso: Toda la cartera');
    expect(rowAna).toHaveTextContent('PIN bloqueado');

    // Estado inicial Contador de Cartera: controles prohibidos deshabilitados y Tarjeta Viva actualizada
    expect(directChk).toBeDisabled();
    expect(screen.getByTestId('admin-user-direct-lock-note')).toBeInTheDocument();
    expect(screen.getByTestId('admin-user-create-guidance')).toHaveTextContent('Puede hacer');
    expect(screen.getByTestId('admin-user-create-guidance')).toHaveTextContent('Restringido');

    await user.selectOptions(roleSel, 'SUPERADMIN');
    expect(directChk.checked).toBe(true);
    expect(scopeSel.value).toBe('GLOBAL');
    expect(offlineSel.value).toBe('FULL_READONLY');
    expect(screen.getByTestId('admin-user-create-guidance')).toHaveTextContent('Jefe del Estudio');

    await user.selectOptions(roleSel, 'OPERATIONAL_ADMIN');
    expect(scopeSel.value).toBe('SUPERVISED');
    expect(screen.getByTestId('admin-user-create-guidance')).toHaveTextContent(
      'Contador Principal',
    );

    await user.selectOptions(roleSel, 'TECH_SUPPORT');
    expect(directChk).toBeDisabled();
    expect(offlineSel.value).toBe('DISABLED');
    expect(screen.getByTestId('admin-user-create-guidance')).toHaveTextContent('Soporte Técnico');

    await user.selectOptions(roleSel, 'TRUSTED_REMOTE_ADMIN');
    expect(directChk.checked).toBe(true);
    expect(scopeSel.value).toBe('ASSIGNED');
    await user.selectOptions(scopeSel, 'NONE');
    expect(await screen.findByTestId('admin-user-policy-error')).toBeInTheDocument();
    expect(screen.getByTestId('admin-user-create-submit')).toBeDisabled();
  });

  it('opera ayudas ?, modal guia con occlusion, PasswordInput en clave/PIN y limpia error al escribir', async () => {
    const user = userEvent.setup();
    const rejectOnce = vi
      .fn()
      .mockRejectedValueOnce(new Error('Ya existe un usuario con ese nombre.'))
      .mockImplementationOnce(async (input) => ({
        id: 'u-pedro',
        ...input,
        isActive: true,
        hasPin: true,
        pinLocked: false,
      }));
    const { events, setPortalOverlayState } = buildHarness({
      overrides: { createUser: rejectOnce },
    });

    await user.click(await screen.findByTestId('admin-help-btn-role'));
    expect(await screen.findByTestId('admin-help-panel-role')).toHaveTextContent(
      'Jefe del Estudio',
    );
    await user.click(screen.getByTestId('admin-help-btn-secretScope'));
    expect(await screen.findByTestId('admin-help-panel-secretScope')).toHaveTextContent(
      'Alcance de Secretos',
    );
    await user.click(screen.getByTestId('admin-help-btn-offlineCachePolicy'));
    expect(await screen.findByTestId('admin-help-panel-offlineCachePolicy')).toHaveTextContent(
      'Política sin Conexión',
    );

    await user.click(screen.getByTestId('admin-users-open-guide-btn'));
    const guideModal = await screen.findByTestId('admin-users-role-guide-modal');
    expect(events[0]).toBe('overlay:true:admin-users-role-guide');
    expect(guideModal.textContent ?? '').not.toMatch(TECH_ENUM_LEAK);
    expect(guideModal).toHaveTextContent('Contador de Cartera');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('admin-users-role-guide-modal')).toBeNull());
    expect(setPortalOverlayState).toHaveBeenLastCalledWith({ occluded: false });

    const pwInput = screen.getByTestId('admin-user-password-input') as HTMLInputElement;
    const pinInput = screen.getByTestId('admin-user-pin-input') as HTMLInputElement;
    const pwToggle = screen.getByTestId('admin-user-password-input-toggle-visibility');
    expect(pwInput.type).toBe('password');
    expect(pwToggle).toHaveAttribute('tabindex', '-1');
    await user.click(pwToggle);
    expect(pwInput.type).toBe('text');
    await user.click(screen.getByTestId('admin-user-pin-input-toggle-visibility'));
    expect(pinInput.type).toBe('text');

    await user.type(screen.getByTestId('admin-user-username-input'), 'pedro');
    await user.type(screen.getByTestId('admin-user-fullname-input'), 'Pedro Rojas');
    await user.type(pwInput, 'ClaveFuerte123');
    expect(screen.getByTestId('admin-user-password-hint')).toHaveTextContent('Longitud válida');
    await user.type(pinInput, '48ab2019z');
    expect(pinInput.value).toBe('482019');
    expect(screen.getByTestId('admin-user-pin-counter')).toHaveTextContent('6/6 dígitos');

    await user.click(screen.getByTestId('admin-user-create-submit'));
    expect(await screen.findByTestId('admin-user-create-error')).toHaveTextContent(
      'Ya existe un usuario',
    );
    await user.type(screen.getByTestId('admin-user-username-input'), '2');
    expect(screen.queryByTestId('admin-user-create-error')).toBeNull();
    await user.click(screen.getByTestId('admin-user-create-submit'));
    expect(await screen.findByTestId('admin-user-create-success')).toHaveTextContent('pedro2');
  });

  it('filtra usuarios, edita perfil/credenciales con Quitar PIN y protege ultimo Jefe / cuenta propia', async () => {
    const user = userEvent.setup();
    const { events, updateUserPolicy, unlockUserPin, setPortalOverlayState } = buildHarness();

    await screen.findByTestId('admin-user-row-u-ana');
    await user.type(screen.getByTestId('admin-users-search-input'), 'soporte');
    expect(screen.queryByTestId('admin-user-row-u-ana')).toBeNull();
    expect(screen.getByTestId('admin-user-row-u-tech')).toBeInTheDocument();
    await user.clear(screen.getByTestId('admin-users-search-input'));
    await user.selectOptions(screen.getByTestId('admin-users-status-filter'), 'INACTIVE');
    expect(screen.queryByTestId('admin-user-row-u-ana')).toBeNull();
    await user.selectOptions(screen.getByTestId('admin-users-status-filter'), 'ALL');
    await user.selectOptions(screen.getByTestId('admin-users-role-filter'), 'ACCOUNTANT_WORKER');
    expect(screen.queryByTestId('admin-user-row-u-jefe')).toBeNull();
    await user.selectOptions(screen.getByTestId('admin-users-role-filter'), 'ALL');

    await user.click(screen.getByTestId('admin-user-inspect-btn-u-ana'));
    const modal = await screen.findByTestId('admin-user-inspector-modal');
    expect(events[0]).toBe('overlay:true:admin-user-inspector');
    expect(within(modal).getByTestId('admin-inspector-pin-status')).toHaveTextContent(
      'PIN bloqueado',
    );

    await user.click(within(modal).getByTestId('admin-inspector-unlock-pin-btn'));
    expect(unlockUserPin).toHaveBeenCalledWith('u-ana');
    await waitFor(() =>
      expect(within(modal).getByTestId('admin-inspector-pin-status')).toHaveTextContent(
        'PIN configurado',
      ),
    );

    await user.click(within(modal).getByTestId('admin-edit-toggle-credentials-btn'));
    await user.type(within(modal).getByTestId('admin-edit-password-input'), 'NuevaClave99');
    await user.type(within(modal).getByTestId('admin-edit-password-confirm-input'), 'Distinta99');
    expect(within(modal).getByTestId('admin-edit-password-match')).toHaveTextContent(
      'no coinciden',
    );
    expect(within(modal).getByTestId('admin-edit-save-btn')).toBeDisabled();

    await user.clear(within(modal).getByTestId('admin-edit-password-confirm-input'));
    await user.type(within(modal).getByTestId('admin-edit-password-confirm-input'), 'NuevaClave99');
    expect(within(modal).getByTestId('admin-edit-password-match')).toHaveTextContent('coinciden');
    await user.selectOptions(
      within(modal).getByTestId('admin-edit-portfolio-select'),
      'ASSIGNED_ONLY',
    );
    await user.click(within(modal).getByTestId('admin-edit-clear-pin-checkbox'));
    await user.clear(within(modal).getByTestId('admin-edit-fullname-input'));
    await user.type(
      within(modal).getByTestId('admin-edit-fullname-input'),
      'Ana Paredes Actualizada',
    );
    await user.click(within(modal).getByTestId('admin-edit-save-btn'));

    expect(updateUserPolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'u-ana',
        fullName: 'Ana Paredes Actualizada',
        portfolioScope: 'ASSIGNED_ONLY',
        password: 'NuevaClave99',
        clearPin: true,
      }),
    );
    expect(await screen.findByTestId('admin-user-portfolio-badge-u-ana')).toHaveTextContent(
      'Acceso: Solo asignadas',
    );
    await waitFor(() => expect(screen.queryByTestId('admin-user-inspector-modal')).toBeNull());
    expect(setPortalOverlayState).toHaveBeenLastCalledWith({ occluded: false });

    await user.click(screen.getByTestId('admin-user-inspect-btn-u-jefe'));
    const selfModal = await screen.findByTestId('admin-user-inspector-modal');
    expect(within(selfModal).getByTestId('admin-edit-self-guard')).toBeInTheDocument();
    expect(within(selfModal).getByTestId('admin-edit-last-superadmin-guard')).toBeInTheDocument();
    expect(within(selfModal).getByTestId('admin-edit-role-select')).toBeDisabled();
    expect(within(selfModal).getByTestId('admin-edit-status-select')).toBeDisabled();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('admin-user-inspector-modal')).toBeNull());
  });

  it('bloquea creacion, edicion y desbloqueo de PIN en Modo Contingencia OFFLINE con tooltip oficial', async () => {
    const user = userEvent.setup();
    buildHarness({ offline: true });
    const createBtn = await screen.findByTestId('admin-user-create-submit');
    expect(createBtn).toBeDisabled();
    expect(createBtn).toHaveAttribute('title', OFFLINE_READONLY_TOOLTIP);
    const rowUnlock = screen.getByTestId('admin-user-unlock-pin-u-ana');
    expect(rowUnlock).toBeDisabled();
    expect(rowUnlock).toHaveAttribute('title', OFFLINE_READONLY_TOOLTIP);

    await user.click(screen.getByTestId('admin-user-inspect-btn-u-ana'));
    const modal = await screen.findByTestId('admin-user-inspector-modal');
    expect(within(modal).getByTestId('admin-edit-save-btn')).toBeDisabled();
    expect(within(modal).getByTestId('admin-edit-save-btn')).toHaveAttribute(
      'title',
      OFFLINE_READONLY_TOOLTIP,
    );
    expect(within(modal).getByTestId('admin-inspector-unlock-pin-btn')).toBeDisabled();
  });
});
