// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeRucCheckDigit, type UserRole } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import { App } from '../../apps/desktop/src/renderer/App';
import { Step3ColumnsTemplates } from '../../apps/desktop/src/renderer/features/importer/Step3ColumnsTemplates';
import { useActivePopoverStore } from '../../apps/desktop/src/renderer/hooks/useActivePopoverStore';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useModalDraftStore } from '../../apps/desktop/src/renderer/hooks/useModalDraftStore';
import {
  createEmptyClient360Bundle,
  useWorkspaceStore,
} from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';
import {
  buildFallbackBootstrap,
  buildFallbackCreatedClient,
} from '../../apps/desktop/src/renderer/services/desktop-bridge-fallbacks';

const mkRuc = (p10: string) => `${p10}${computeRucCheckDigit(p10)}`;
const id = (k: string) => screen.getByTestId(k);
const CLIENT_ID = '11111111-1111-4111-8111-111111111199';
const makeUser = (role: UserRole): AuthUserProfile => ({
  id: '00000000-0000-4000-8000-000000000001',
  username: role.toLowerCase(),
  fullName: 'Jefe Estudio',
  role,
  canViewSecretsDirect: true,
  secretScope: 'GLOBAL',
  offlineCachePolicy: 'FULL_READONLY',
});
const makeBootstrap = (): BootstrapResponse =>
  buildFallbackBootstrap({
    isConfigured: true,
    nodeRole: 'SERVER_MAIN',
    serverState: 'RUNNING',
    studioSettingsPublic: {
      studioName: 'Estudio Piura',
      commercialBrand: 'Estudio Piura',
      logoPath: null,
      brandAccentHex: '#1E40AF',
    },
  });

function seedClientWithDetail(ruc: string) {
  const s = useWorkspaceStore.getState();
  s.setClients([
    {
      id: CLIENT_ID,
      ruc,
      razonSocial: 'INDUSTRIAS DEL NORTE SAC',
      dniTitular: null,
      ultimoDigito: Number(ruc[10]),
      lifecycleStatus: 'ACTIVO',
      posibleRetorno: false,
      regimen: 'RMT',
      plameMode: 'PLAME_AFP',
      sireAfecto: true,
      esPrico: false,
      isAssignedToCurrentUser: true,
      tags: ['VIP'],
      hasSunatSol: true,
      sunatSolHealth: 'OK',
      availableVaultCodes: ['SUNAT_SOL'],
    },
  ]);
  s.setClient360Detail(CLIENT_ID, {
    ...createEmptyClient360Bundle(),
    sireAfectoDesde: '2024-03-01',
    rentaAnualMonto: 12450.5,
    direccion: 'Av. Grau 420',
    fechaInicio: '2019-07-01',
    cuentasBancarias: 'BN 00-631',
    notes: [
      {
        id: 'n1',
        clientId: CLIENT_ID,
        noteType: 'EXCEL_COMMENT',
        originSheet: 'P',
        originCell: 'F4',
        content: 'Nota',
        createdAt: '2026-12-01',
      },
    ],
    lifecycleHistory: [
      {
        id: 'h1',
        previousStatus: 'SUSPENDIDO_TEMPORAL',
        newStatus: 'ACTIVO',
        posibleRetornoSnapshot: false,
        reason: 'Reinicio',
        changedByName: 'Jefe',
        changedAt: '2026-12-01',
      },
    ],
    downloads: [
      {
        id: 'd1',
        clientId: CLIENT_ID,
        portalCode: 'SUNAT_NP_DECLARA_FACIL',
        periodYm: '2026-11',
        fileName: 'C621.pdf',
        relativePath: 'c.pdf',
        fullPath: 'C:/c.pdf',
        downloadedByName: 'Ana',
        downloadedAt: '2026-12-01',
      },
    ],
    dynamicFields: [
      {
        fieldDefId: 'df-1',
        fieldKey: 'sector',
        label: 'Sector',
        fieldType: 'TEXT',
        valueText: 'Agroindustria',
      },
      {
        fieldDefId: 'df-2',
        fieldKey: 'riesgo',
        label: 'Riesgo',
        fieldType: 'SELECT',
        options: ['Bajo', 'Medio', 'Alto'],
        valueText: null,
      },
    ],
  });
}

describe('UAT-08B Bloque B y C: Ficha 360 Pulida, Clave SOL en Alta y Desplegables Claros', () => {
  beforeEach(() => {
    useActivePopoverStore.getState().closePopover();
    useModalDraftStore.getState().clearAllDrafts();
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.setState({ bootstrap: null });
    useWorkspaceStore.getState().resetWorkspaceState();
  });
  afterEach(() => {
    useActivePopoverStore.getState().closePopover();
    useModalDraftStore.getState().clearAllDrafts();
    cleanup();
    vi.restoreAllMocks();
  });

  it('pule Ficha 360: 5 pestanas sin overflow, traduccion y edicion 7 campos, Constancias, Dinamicos con Guardar y Notas', async () => {
    seedClientWithDetail(mkRuc('2010000010'));
    useAuthSessionStore.getState().setSessionUser(makeUser('SUPERADMIN'));
    useWorkspaceStore.getState().setSelectedClientIdFor360(CLIENT_ID);
    const updateClientSummary = vi.fn(async (_id: string, _patch: unknown) => ({ ok: true }));
    const updateClientCustomValue = vi.fn(async () => undefined);
    const user = userEvent.setup();
    render(
      <App
        bridge={createDesktopBridge({ updateClientSummary, updateClientCustomValue })}
        initialBootstrap={makeBootstrap()}
      />,
    );

    const drawer = await screen.findByTestId('client-360-drawer');
    const tablist = within(drawer).getByRole('tablist', { name: /Secciones de Ficha 360/i });
    expect(tablist).toHaveClass('grid-cols-5');
    expect(tablist.className).not.toContain('overflow-x-auto');
    expect(within(tablist).getAllByRole('tab')).toHaveLength(5);

    const summary = id('client-360-panel-summary');
    for (const txt of [
      'RMT — Régimen MYPE Tributario',
      'PLAME + AFP',
      'No aplica',
      'Sin fraccionamiento',
      'S/ 12,450.50',
    ]) {
      expect(summary).toHaveTextContent(txt);
    }
    expect(summary).not.toHaveTextContent(/NO_APLICA|Sin fracc\./);

    await user.click(id('client-edit-summary-btn'));
    await user.selectOptions(id('summary-edit-regimen'), 'RG');
    await user.selectOptions(id('summary-edit-plame'), 'PLAME');
    await user.selectOptions(id('summary-edit-pdt710'), 'PRESENTADO');
    await user.clear(id('summary-edit-renta-anual'));
    await user.type(id('summary-edit-renta-anual'), '25000.75');
    await user.type(id('summary-edit-mype-fecha'), '2025-06-15');
    await user.type(id('summary-edit-fraccionamiento'), 'Art. 36 vigente');
    await user.type(id('summary-edit-dni'), '41234567');
    await user.click(id('summary-edit-beneficiario-final'));
    await user.click(id('summary-edit-save-btn'));

    await waitFor(() => expect(updateClientSummary).toHaveBeenCalledTimes(1));
    expect(updateClientSummary.mock.calls[0]?.[1]).toMatchObject({
      regimen: 'RG',
      plameMode: 'PLAME',
      pdt710Estado: 'PRESENTADO',
      rentaAnualMonto: 25000.75,
      acreditacionMypeFecha: '2025-06-15',
      beneficiarioFinal: true,
      fraccionamientoInfo: 'Art. 36 vigente',
      dniTitular: '41234567',
    });
    expect(await screen.findByText('Presentado')).toBeInTheDocument();
    expect(screen.getByText(/Art\. 36 vigente/)).toBeInTheDocument();
    const synced = useWorkspaceStore.getState().clients.find((c) => c.id === CLIENT_ID);
    expect([synced?.regimen, synced?.plameMode]).toEqual(['RG', 'PLAME']);

    await user.click(id('client-360-tab-notes'));
    const notesPanel = id('client-360-panel-notes');
    expect(notesPanel).toHaveTextContent('Comentario Excel');
    expect(notesPanel).not.toHaveTextContent('EXCEL_COMMENT');
    expect(notesPanel).toHaveTextContent('Suspendido Temporal -> Activo');

    await user.click(id('client-360-tab-evidences'));
    const evPanel = id('client-360-panel-evidences');
    expect(evPanel).toHaveTextContent('Constancias Archivadas del Estudio (1)');
    expect(evPanel).not.toHaveTextContent('Carpeta_Estudio');
    expect(evPanel).toHaveTextContent('Declara Fácil (PDT 621 + NPS)');

    await user.click(id('client-360-tab-dynamic'));
    const dynPanel = id('client-360-panel-dynamic');
    const dyn = (k: string) => within(dynPanel).getByTestId(k);
    expect(dyn('client-dynamic-save-status')).toHaveTextContent('Sin cambios');
    expect(dyn('client-dynamic-save-btn')).toBeDisabled();

    const textInput = within(dynPanel).getByDisplayValue('Agroindustria');
    await user.clear(textInput);
    await user.type(textInput, 'Exportadora');
    await user.selectOptions(within(dynPanel).getByRole('combobox'), 'Alto');
    expect(updateClientCustomValue).not.toHaveBeenCalled();
    expect(dyn('client-dynamic-save-status')).toHaveTextContent('Cambios sin guardar');
    expect(dyn('client-dynamic-save-btn')).toBeEnabled();

    await user.click(dyn('client-dynamic-save-btn'));
    await waitFor(() => expect(updateClientCustomValue).toHaveBeenCalledTimes(2));
    expect(dyn('client-dynamic-save-status')).toHaveTextContent('Guardado');
    expect(dyn('client-dynamic-save-btn')).toBeDisabled();

    await user.type(within(dynPanel).getByDisplayValue('Exportadora'), ' SAC');
    act(() => useAuthSessionStore.getState().setTransportMode('OFFLINE_READONLY'));
    expect(dyn('client-dynamic-save-btn')).toBeDisabled();
  });

  it('alta con Clave SOL opcional + fallo parcial boveda, menu Lanzar agrupado y selectores claros', async () => {
    const [ruc1, ruc2, ruc3] = [mkRuc('2010000010'), mkRuc('2060999888'), mkRuc('2060888777')];
    seedClientWithDetail(ruc1);
    useAuthSessionStore.getState().setSessionUser(makeUser('OPERATIONAL_ADMIN'));

    const createClient = vi.fn(async (input) => buildFallbackCreatedClient(input));
    const saveVaultEntry = vi
      .fn()
      .mockRejectedValueOnce(new Error('VAULT_WRITE_FAILED'))
      .mockResolvedValueOnce({} as never);
    const user = userEvent.setup();

    render(
      <App
        bridge={createDesktopBridge({ createClient, saveVaultEntry })}
        initialBootstrap={makeBootstrap()}
      />,
    );

    expect(
      within(id('filter-regimen')).getByText('RMT — Régimen MYPE Tributario'),
    ).toBeInTheDocument();
    expect(within(id('filter-plame')).getByText('PLAME + AFP')).toBeInTheDocument();

    await user.click(id(`client-portals-menu-btn-${ruc1}`));
    const menu = screen.getByRole('menu');
    for (const s of ['SUNAT SOL', 'Nueva Plataforma SUNAT', 'Portales Externos']) {
      expect(within(menu).getByText(s)).toBeInTheDocument();
    }

    const fillCreate = async (ruc: string, name: string, secret: string, solUser?: string) => {
      await user.click(id('create-client-sol-toggle'));
      await user.type(id('create-client-ruc-input'), ruc);
      await user.type(id('create-client-razon-input'), name);
      if (solUser) await user.type(id('create-client-sol-username'), solUser);
      await user.type(id('create-client-sol-secret'), secret);
      await user.click(id('create-client-submit-btn'));
      await waitFor(() => expect(screen.queryByTestId('board-create-client-modal')).toBeNull());
    };

    await user.click(id('board-new-client-btn'));
    expect(await screen.findByTestId('board-create-client-modal')).toBeInTheDocument();
    expect(id('create-client-sol-toggle')).toHaveAttribute('aria-expanded', 'false');
    await user.click(id('create-client-entramite-checkbox'));
    expect(screen.queryByTestId('create-client-sol-toggle')).toBeNull();
    await user.click(id('create-client-entramite-checkbox'));
    await fillCreate(ruc2, 'IMPORTACIONES SUR SAC', 'ClaveInicial99', 'MODDATOS');
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(saveVaultEntry).toHaveBeenCalledWith({
      clientId: expect.any(String),
      portalCode: 'SUNAT_SOL',
      label: 'SUNAT SOL',
      usernamePlain: 'MODDATOS',
      plaintextSecret: 'ClaveInicial99',
    });
    expect(await screen.findByTestId('board-partial-vault-warning')).toHaveTextContent(
      /IMPORTACIONES SUR SAC registrado correctamente/i,
    );

    await user.click(id('board-new-client-btn'));
    await fillCreate(ruc3, 'SOL EXITOSO EIRL', 'ClaveValida77');
    expect(id(`client-sol-health-${ruc3}`)).toHaveAttribute('title', 'Clave SOL guardada y lista');
  });

  it('estructura optgroup en espanol dentro del mapeo de columnas Paso 3 del Importador', () => {
    const emptySheet = {
      name: 'PRINCIPAL',
      index: 0,
      visibility: 'visible' as const,
      suggestedProfile: 'PRINCIPAL_ACTIVOS_BAJA' as const,
      headerRowIndex: 1,
      subHeaderRowIndex: null,
      dataStartRow: 2,
      totalRows: 10,
      previewRows: [],
      columns: [
        {
          columnIndex: 1,
          rawHeader: 'RUC',
          normalizedHeader: 'RUC',
          target: 'ruc' as const,
          confidence: 0.99,
        },
      ],
      colorPalette: [],
      redSeparatorRows: [],
      digitSeparatorRows: [],
      dividerMarkers: [],
    };
    const noop = vi.fn();
    render(
      <Step3ColumnsTemplates
        sheets={[emptySheet]}
        activeSheetName="PRINCIPAL"
        onSelectActiveSheet={noop}
        columnsBySheet={{}}
        customFields={[{ fieldKey: 'sector', label: 'Sector Económico', fieldType: 'TEXT' }]}
        isOffline={false}
        tplStatus={{ saving: false, notice: null, error: null }}
        onUpdateColumnRule={noop}
        onAddCustomField={noop}
        onSaveTemplate={noop}
        onPrev={noop}
        onNext={noop}
      />,
    );
    const select = id('importer-col-target-1');
    const groups = Array.from(select.querySelectorAll('optgroup')).map((g) =>
      g.getAttribute('label'),
    );
    expect(groups).toHaveLength(6);
    expect(groups[0]).toBe('Identificación del Contribuyente');
    expect(groups[2]).toBe('Bóveda de Claves (Cifrado)');
    expect(groups[5]).toBe('Campos Personalizados');
    expect(
      within(select).getByText('Banco de la Nación Detracciones — Usuario'),
    ).toBeInTheDocument();
  });
});
