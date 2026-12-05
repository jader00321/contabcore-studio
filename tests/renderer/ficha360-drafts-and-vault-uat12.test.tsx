// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  DRAWER_DRAFT_TTL_MS,
  useDrawerDraftStore,
} from '../../apps/desktop/src/renderer/hooks/useDrawerDraftStore';
import { useModalDraftStore } from '../../apps/desktop/src/renderer/hooks/useModalDraftStore';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import {
  useWorkspaceStore,
  type BoardClientItem,
} from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';
import { ClientDrawer360Coordinator } from '../../apps/desktop/src/renderer/features/clients/ClientDrawer360Coordinator';
import { TaxSummaryEditForm } from '../../apps/desktop/src/renderer/features/clients/TaxSummaryEditForm';
import { TabVaultEntries } from '../../apps/desktop/src/renderer/features/clients/TabVaultEntries';
import { formatPeruShortDate } from '../../apps/desktop/src/renderer/services/ui-labels';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';

const BOSS: AuthUserProfile = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'jefe',
  fullName: 'Jefe Estudio',
  role: 'SUPERADMIN',
  canViewSecretsDirect: true,
  secretScope: 'GLOBAL',
  offlineCachePolicy: 'FULL_READONLY',
  portfolioScope: 'ALL_CLIENTS',
};

const WORKER: AuthUserProfile = {
  id: '00000000-0000-4000-8000-000000000002',
  username: 'ana',
  fullName: 'Ana Contador',
  role: 'ACCOUNTANT_WORKER',
  canViewSecretsDirect: false,
  secretScope: 'NONE',
  offlineCachePolicy: 'DISABLED',
  portfolioScope: 'ASSIGNED_ONLY',
};

const CLI_A: BoardClientItem = {
  id: 'cli-a',
  ruc: '20100000109',
  razonSocial: 'ALFA CONSULTORES S.A.C.',
  nombreComercial: 'Alfa Studio',
  dniTitular: '40112233',
  ultimoDigito: 9,
  lifecycleStatus: 'ACTIVO',
  posibleRetorno: false,
  regimen: '4TA',
  plameMode: 'PLAME_RXH',
  sireAfecto: true,
  esPrico: false,
  telefono: '999111222',
  assignedUserId: WORKER.id,
  assignedUserName: WORKER.fullName,
  isAssignedToCurrentUser: true,
  tags: ['Prioritario'],
};

const CLI_B: BoardClientItem = {
  ...CLI_A,
  id: 'cli-b',
  ruc: '20200000205',
  razonSocial: 'BETA INVERSIONES S.R.L.',
  nombreComercial: null,
  tags: [],
};

function seedStores() {
  useWorkspaceStore.getState().setClients([CLI_A, CLI_B]);
  useWorkspaceStore.getState().setClient360Detail(CLI_A.id, {
    sireAfectoDesde: '2025-01-01',
    acreditacionMypeFecha: '2024-08-20',
    fechaInicio: '2020-02-15',
    direccion: 'Av. Javier Prado 123',
    vaultEntries: [],
    notes: [],
    lifecycleHistory: [],
    campaigns: [],
    downloads: [],
    dynamicFields: [
      {
        fieldDefId: 'df-1',
        fieldKey: 'sector',
        label: 'Sector',
        fieldType: 'TEXT',
        valueText: 'Servicios',
      },
    ],
  });
  useWorkspaceStore.getState().setClient360Detail(CLI_B.id, {
    fechaInicio: '2021-05-10',
    vaultEntries: [],
    notes: [],
    lifecycleHistory: [],
    campaigns: [],
    downloads: [],
    dynamicFields: [
      {
        fieldDefId: 'df-1',
        fieldKey: 'sector',
        label: 'Sector',
        fieldType: 'TEXT',
        valueText: 'Comercio',
      },
    ],
  });
}

function mkSummaryDraft() {
  return {
    editing: true,
    razonSocial: CLI_A.razonSocial,
    nombreComercial: '',
    regimen: 'RMT' as const,
    plameMode: 'NO' as const,
    sireAfecto: false,
    sireAfectoDesde: '',
    acreditacionMypeFecha: '',
    esPrico: false,
    pdt710Estado: 'NO_APLICA' as const,
    rentaAnualMonto: '',
    beneficiarioFinal: false,
    fraccionamientoInfo: '',
    dniTitular: '',
    direccion: '',
    telefono: '',
    fechaInicio: '',
    cuentasBancarias: '',
    assignedUserId: WORKER.id,
    assignedUserTouched: false,
    tagIds: [],
    tagsTouched: false,
  };
}

function mkVault(
  id: string,
  portalCode: 'SUNAT_SOL' | 'SUNAT_DNI' | 'AFPNET' | 'EMAIL_CLIENTE',
  label: string,
  user: string | null = null,
  healthStatus: 'OK' | 'SIN_VERIFICAR' = 'OK',
) {
  return {
    id,
    clientId: CLI_A.id,
    portalCode,
    label,
    usernameMasked: user ? `${user.slice(0, 3)}***` : null,
    usernamePlain: user,
    healthStatus,
    lastLoginAt: null,
  };
}

describe('UAT-12B: Ficha 360° en Portal, Scroll Backdrop, Borradores 5 min por clientId y Bóveda', () => {
  beforeEach(() => {
    useDrawerDraftStore.getState().clearAllDrafts();
    useModalDraftStore.getState().clearAllDrafts();
    useAuthSessionStore.getState().resetSessionState();
    useWorkspaceStore.getState().resetWorkspaceState();
    seedStores();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    vi.restoreAllMocks();
  });

  it('cierra por clic fuera, reenvía wheel scroll al <main> de fondo y NUNCA autoguarda al cerrar', () => {
    const updateClientSummary = vi.fn(async () => ({}));
    const addClientNote = vi.fn(async () => ({}));
    const updateClientCustomValue = vi.fn(async () => undefined);
    const onClose = vi.fn();
    const bridge = createDesktopBridge({
      updateClientSummary,
      addClientNote,
      updateClientCustomValue,
    });

    const { unmount } = render(
      <div>
        <main data-shell-scroll="true" style={{ height: '300px', overflowY: 'auto' }} />
        <ClientDrawer360Coordinator
          bridge={bridge}
          clientId={CLI_A.id}
          currentUser={BOSS}
          isContingencyOffline={false}
          onClose={onClose}
          onLaunchPortal={vi.fn()}
        />
      </div>,
    );

    const backdrop = screen.getByTestId('client-360-backdrop');
    expect(backdrop.parentElement).toBe(document.body);

    const mainEl = document.querySelector('main[data-shell-scroll="true"]') as HTMLElement;
    const scrollBySpy = vi.fn();
    mainEl.scrollBy = scrollBySpy;

    fireEvent.wheel(backdrop, { deltaY: 180 });
    expect(scrollBySpy).toHaveBeenCalledWith({ top: 180, left: 0, behavior: 'auto' });

    fireEvent.wheel(screen.getByTestId('client-360-drawer'), { deltaY: 180 });
    expect(scrollBySpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('client-edit-summary-btn'));
    fireEvent.change(screen.getByTestId('summary-edit-razon-social'), {
      target: { value: 'ALFA CAMBIO TEMPORAL S.A.C.' },
    });
    fireEvent.click(screen.getByTestId('client-360-tab-notes'));
    fireEvent.change(screen.getByTestId('client-note-input'), {
      target: { value: 'Nota sin enviar a SQLite' },
    });

    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount();
    expect(updateClientSummary).not.toHaveBeenCalled();
    expect(addClientNote).not.toHaveBeenCalled();
    expect(updateClientCustomValue).not.toHaveBeenCalled();
  });

  it('conserva borradores y pestaña activa independientes por clientId con TTL 300_000 ms, atajo Ctrl+Enter y Descartar', () => {
    vi.useFakeTimers();
    const addClientNote = vi.fn(async (_id, body) => ({ id: 'n-1', content: body.content }));
    const bridge = createDesktopBridge({ addClientNote });

    const { unmount: unmountA1 } = render(
      <ClientDrawer360Coordinator
        bridge={bridge}
        clientId={CLI_A.id}
        currentUser={BOSS}
        isContingencyOffline={false}
        onClose={vi.fn()}
        onLaunchPortal={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId('client-edit-summary-btn'));
    fireEvent.change(screen.getByTestId('summary-edit-nombre-comercial'), {
      target: { value: 'Alfa Borrador Temporal' },
    });
    fireEvent.click(screen.getByTestId('client-360-tab-notes'));
    fireEvent.change(screen.getByTestId('client-note-input'), {
      target: { value: 'Pendiente envío A' },
    });
    unmountA1();

    act(() => vi.advanceTimersByTime(180_000));

    const { unmount: unmountB } = render(
      <ClientDrawer360Coordinator
        bridge={bridge}
        clientId={CLI_B.id}
        currentUser={BOSS}
        isContingencyOffline={false}
        onClose={vi.fn()}
        onLaunchPortal={vi.fn()}
      />,
    );
    expect(screen.getByTestId('client-360-panel-summary')).toBeInTheDocument();
    expect(screen.queryByTestId('client-360-unsaved-badge')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('client-360-tab-notes'));
    expect((screen.getByTestId('client-note-input') as HTMLTextAreaElement).value).toBe('');
    fireEvent.change(screen.getByTestId('client-note-input'), { target: { value: 'Nota B' } });
    unmountB();

    const { unmount: unmountA2 } = render(
      <ClientDrawer360Coordinator
        bridge={bridge}
        clientId={CLI_A.id}
        currentUser={BOSS}
        isContingencyOffline={false}
        onClose={vi.fn()}
        onLaunchPortal={vi.fn()}
      />,
    );
    expect(screen.getByTestId('client-360-unsaved-badge')).toBeInTheDocument();
    expect(screen.getByTestId('client-360-panel-notes')).toBeInTheDocument();
    expect((screen.getByTestId('client-note-input') as HTMLTextAreaElement).value).toBe(
      'Pendiente envío A',
    );

    act(() => vi.advanceTimersByTime(310_000));
    expect(useDrawerDraftStore.getState().hasUnsavedDraft(CLI_B.id)).toBe(false);
    expect(useDrawerDraftStore.getState().hasUnsavedDraft(CLI_A.id)).toBe(true);

    fireEvent.keyDown(screen.getByTestId('client-note-input'), { key: 'Enter', ctrlKey: true });
    expect(addClientNote).toHaveBeenCalledWith(CLI_A.id, {
      content: 'Pendiente envío A',
      noteType: 'OPERATIONAL',
    });

    fireEvent.click(screen.getByTestId('client-360-tab-summary'));
    expect((screen.getByTestId('summary-edit-nombre-comercial') as HTMLInputElement).value).toBe(
      'Alfa Borrador Temporal',
    );
    fireEvent.click(screen.getByTestId('summary-edit-discard-btn'));
    expect(screen.queryByTestId('summary-edit-form')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('client-360-tab-dynamic'));
    const dynInput = within(screen.getByTestId('client-360-panel-dynamic')).getByRole('textbox');
    fireEvent.change(dynInput, { target: { value: 'Industria' } });
    fireEvent.click(screen.getByTestId('client-dynamic-discard-btn'));
    expect((dynInput as HTMLInputElement).value).toBe('Servicios');

    unmountA2();
    act(() => vi.advanceTimersByTime(DRAWER_DRAFT_TTL_MS));
    expect(useDrawerDraftStore.getState().getClientDraft(CLI_A.id)).toBeNull();
  });

  it('formatea fechas dd/mm/aaaa, copia Ficha Rápida sin secretos y edita Razón Social/Responsable/Etiquetas con RBAC', async () => {
    expect(formatPeruShortDate('2020-02-15')).toBe('15/02/2020');
    const writeText = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    const updateClientSummary = vi.fn(async (_id: string, _patch: unknown) => ({
      razon_social: 'ALFA NUEVA S.A.C.',
      nombre_comercial: 'Alfa Renovada',
      assigned_user_id: WORKER.id,
      assigned_user_name: WORKER.fullName,
      is_assigned_to_current_user: false,
      tags: [{ name: 'Prioritario' }, { name: 'VIP' }],
    }));
    const listTags = vi.fn(async () => [
      { id: 't1', name: 'Prioritario', colorHex: '#1E40AF' },
      { id: 't2', name: 'VIP', colorHex: '#0F766E' },
    ]);
    const listAssignableUsers = vi.fn(async () => [
      { id: BOSS.id, fullName: BOSS.fullName, role: BOSS.role, isActive: true },
      { id: WORKER.id, fullName: WORKER.fullName, role: WORKER.role, isActive: true },
    ]);
    const bridge = createDesktopBridge({
      updateClientSummary,
      listTags,
      listAssignableUsers,
    });

    render(
      <ClientDrawer360Coordinator
        bridge={bridge}
        clientId={CLI_A.id}
        currentUser={BOSS}
        isContingencyOffline={false}
        onClose={vi.fn()}
        onLaunchPortal={vi.fn()}
      />,
    );

    const summary = screen.getByTestId('client-360-panel-summary');
    expect(summary).toHaveTextContent('15/02/2020');
    expect(summary).toHaveTextContent('20/08/2024');
    expect(summary).toHaveTextContent('01/01/2025');

    fireEvent.click(screen.getByTestId('summary-copy-quick-btn'));
    expect(writeText).toHaveBeenCalledTimes(1);
    const clip = writeText.mock.calls[0]?.[0] ?? '';
    expect(clip).toContain('RUC: 20100000109');
    expect(clip).toContain('Fecha de Inicio: 15/02/2020');
    expect(clip).not.toContain('Clave');

    fireEvent.click(screen.getByTestId('client-edit-summary-btn'));
    await waitFor(() => expect(screen.getByTestId('summary-edit-tag-t2')).toBeInTheDocument());
    fireEvent.change(screen.getByTestId('summary-edit-razon-social'), {
      target: { value: 'ALFA NUEVA S.A.C.' },
    });
    fireEvent.change(screen.getByTestId('summary-edit-nombre-comercial'), {
      target: { value: 'Alfa Renovada' },
    });
    fireEvent.change(screen.getByTestId('summary-edit-assigned-user'), {
      target: { value: BOSS.id },
    });
    fireEvent.click(screen.getByTestId('summary-edit-tag-t2'));
    fireEvent.click(screen.getByTestId('summary-edit-save-btn'));

    await waitFor(() => expect(updateClientSummary).toHaveBeenCalledTimes(1));
    expect(updateClientSummary.mock.calls[0]?.[1]).toMatchObject({
      razonSocial: 'ALFA NUEVA S.A.C.',
      nombreComercial: 'Alfa Renovada',
      assignedUserId: BOSS.id,
      tagIds: ['t1', 't2'],
    });

    cleanup();
    render(
      <TaxSummaryEditForm
        draft={mkSummaryDraft()}
        userRole="ACCOUNTANT_WORKER"
        isContingencyOffline={false}
        saving={false}
        saveError={null}
        tagsCatalog={[]}
        assignableUsers={[
          { id: WORKER.id, fullName: WORKER.fullName, role: WORKER.role, isActive: true },
        ]}
        onChangeField={vi.fn()}
        onToggleTag={vi.fn()}
        onCancel={vi.fn()}
        onDiscard={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );
    expect(screen.getByTestId('summary-edit-assigned-user')).toBeDisabled();
  });

  it('ordena SUNAT SOL primero, muestra No requerido/Sin usuario, Abrir portal y modal Portal en document.body', () => {
    const onLaunchBlind = vi.fn();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const bridge = createDesktopBridge();

    const { container } = render(
      <TabVaultEntries
        bridge={bridge}
        clientId={CLI_A.id}
        clientRegimen="4TA"
        currentUser={BOSS}
        isAssignedClient
        tempPassesByVaultEntryId={{}}
        isContingencyOffline={false}
        onLaunchBlind={onLaunchBlind}
        onPassSubmitted={vi.fn()}
        onPassExpired={vi.fn()}
        entries={[
          mkVault('v-mail', 'EMAIL_CLIENTE', 'Correo', 'contacto@alfa.pe'),
          mkVault('v-afp', 'AFPNET', 'AFPnet', null, 'SIN_VERIFICAR'),
          mkVault('v-dni', 'SUNAT_DNI', 'SUNAT DNI'),
          mkVault('v-sol', 'SUNAT_SOL', 'SUNAT SOL', 'ALFA2026'),
        ]}
      />,
    );

    const rows = Array.from(container.querySelectorAll('[data-testid^="vault-memory-row-"]')).map(
      (el) => el.getAttribute('data-testid'),
    );
    expect(rows).toEqual([
      'vault-memory-row-SUNAT_SOL',
      'vault-memory-row-SUNAT_DNI',
      'vault-memory-row-AFPNET',
      'vault-memory-row-EMAIL_CLIENTE',
    ]);
    expect(screen.getByTestId('client-360-panel-vault').textContent).not.toContain('---');
    expect(screen.getByTestId('vault-memory-row-SUNAT_DNI')).toHaveTextContent('No requerido');
    expect(screen.getByTestId('vault-memory-row-AFPNET')).toHaveTextContent('Sin usuario');
    expect(screen.getByTestId('vault-health-unverified-tip')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('vault-health-unverified-tip'));
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      /marcará como Válida al confirmar ingreso/i,
    );

    fireEvent.click(screen.getByTestId('vault-copy-user-EMAIL_CLIENTE'));
    expect(writeText).toHaveBeenCalledWith('contacto@alfa.pe');

    fireEvent.click(screen.getByTestId('vault-open-portal-SUNAT_DNI'));
    expect(onLaunchBlind).toHaveBeenCalledWith(
      expect.objectContaining({ portalCode: 'SUNAT_DNI' }),
    );

    fireEvent.click(screen.getByTestId('vault-add-entry-btn'));
    const modalBackdrop = screen.getByTestId('vault-entry-modal-backdrop');
    expect(modalBackdrop.parentElement).toBe(document.body);
    fireEvent.change(screen.getByTestId('vault-form-portal'), {
      target: { value: 'EMAIL_CLIENTE' },
    });
    expect(screen.getByTestId('vault-entry-form-modal')).toHaveTextContent(
      'Correo electrónico del cliente',
    );
    expect((screen.getByTestId('vault-form-username') as HTMLInputElement).placeholder).toBe(
      'Ej. gerencia@empresa.pe',
    );

    cleanup();
    const onLaunchPortal = vi.fn();
    useWorkspaceStore.getState().setClient360Detail(CLI_A.id, {
      vaultEntries: [
        mkVault('v-dni2', 'SUNAT_DNI', 'SUNAT DNI'),
        mkVault('v-afp2', 'AFPNET', 'AFPnet', 'USR_AFP'),
      ],
    });
    render(
      <ClientDrawer360Coordinator
        bridge={createDesktopBridge()}
        clientId={CLI_A.id}
        initialTab="vault"
        currentUser={BOSS}
        isContingencyOffline={false}
        onClose={vi.fn()}
        onLaunchPortal={onLaunchPortal}
      />,
    );
    fireEvent.click(screen.getByTestId('vault-open-portal-SUNAT_DNI'));
    expect(onLaunchPortal).toHaveBeenCalledWith(
      expect.anything(),
      'SUNAT_SOL_BUZON',
      undefined,
      true,
    );
    fireEvent.click(screen.getByTestId('vault-open-portal-AFPNET'));
    expect(onLaunchPortal).toHaveBeenCalledWith(
      expect.anything(),
      'EXT_AFPNET',
      undefined,
      undefined,
    );
  });

  it('purga todos los borradores de Drawer 360° al cerrar sesión', () => {
    useDrawerDraftStore
      .getState()
      .saveSectionDraft(CLI_A.id, 'note', { content: 'Secreto temporal', noteType: 'OPERATIONAL' });
    expect(useDrawerDraftStore.getState().hasUnsavedDraft(CLI_A.id)).toBe(true);
    useAuthSessionStore.getState().clearAuthenticatedSession(true);
    expect(useDrawerDraftStore.getState().hasUnsavedDraft(CLI_A.id)).toBe(false);
  });
});
