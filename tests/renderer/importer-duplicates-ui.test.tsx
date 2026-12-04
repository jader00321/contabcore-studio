// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { computeRucCheckDigit, type UserRole } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import { App } from '../../apps/desktop/src/renderer/App';
import type {
  ColumnMappingRule,
  DryRunReport,
  DuplicateSideBySideRecord,
  ImpliedTargetField,
  WorkbookInspectionResult,
} from '../../apps/desktop/src/renderer/features/importer/importer-ui-types';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useImportWizardStore } from '../../apps/desktop/src/renderer/hooks/useImportWizardStore';
import { useWorkspaceStore } from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';

const mkRuc = (seed: number) =>
  `${2010000000 + seed}${computeRucCheckDigit(String(2010000000 + seed))}`;
const SECRET_PLAIN = 'ClaveSolUltraSecreta2026!';
const mkCol = (i: number, h: string, t: ImpliedTargetField, c = 0.96): ColumnMappingRule => ({
  columnIndex: i,
  rawHeader: h,
  normalizedHeader: h,
  target: t,
  confidence: c,
});

const makeBootstrap = async (): Promise<BootstrapResponse> => ({
  ...(await createDesktopBridge().getBootstrap()),
  isConfigured: true,
  nodeRole: 'SERVER_MAIN',
  serverState: 'RUNNING',
});

const makeProfile = (role: UserRole): AuthUserProfile => ({
  id: '00000000-0000-4000-8000-000000000001',
  username: role.toLowerCase(),
  fullName: `Usuario ${role}`,
  role,
  canViewSecretsDirect: role === 'SUPERADMIN',
  secretScope: role === 'SUPERADMIN' ? 'GLOBAL' : 'NONE',
  offlineCachePolicy: role === 'ACCOUNTANT_WORKER' ? 'DIRECTORY_ONLY' : 'FULL_READONLY',
});

const mkRow = (rowNumber: number, values: string[], yellow = false) => ({
  rowNumber,
  values,
  fillHex: yellow ? '#FFFF00' : null,
  fillFamily: yellow ? ('YELLOW' as const) : ('NONE' as const),
});

const buildSampleInspection = (): WorkbookInspectionResult => ({
  fileName: 'Cartera_Estudio_2026.xlsx',
  fileSha256: 'abc123def4567890',
  format: 'XLSX',
  sheetCount: 2,
  sheets: [
    {
      name: 'PRINCIPAL',
      index: 0,
      visibility: 'visible',
      suggestedProfile: 'PRINCIPAL_ACTIVOS_BAJA',
      headerRowIndex: 1,
      subHeaderRowIndex: null,
      dataStartRow: 2,
      totalRows: 420,
      previewRows: [
        mkRow(1, ['RUC', 'RAZON SOCIAL', 'CLAVE SOL']),
        mkRow(2, [mkRuc(1), 'EMPRESA ALFA SAC', '••••••'], true),
      ],
      columns: [
        mkCol(1, 'RUC', 'ruc', 0.99),
        mkCol(2, 'RAZON SOCIAL', 'razon_social', 0.96),
        mkCol(3, 'CLAVE SOL', 'vault:SUNAT_SOL:secret', 0.95),
      ],
      colorPalette: [
        { hex: '#FFFF00', family: 'YELLOW', rowCount: 78, suggestedAction: 'ACTIVO' },
        { hex: '#FF0000', family: 'RED', rowCount: 10, suggestedAction: 'IGNORAR_SEPARADOR' },
      ],
      redSeparatorRows: [15],
      digitSeparatorRows: [16],
      dividerMarkers: [
        {
          rowNumber: 220,
          text: 'CLIENTES DE BAJA O SUSPENSION',
          targetStatus: 'SUSPENDIDO_TEMPORAL',
        },
      ],
    },
    {
      name: 'RTA 4TA',
      index: 1,
      visibility: 'visible',
      suggestedProfile: 'RTA_4TA',
      headerRowIndex: 2,
      subHeaderRowIndex: 3,
      dataStartRow: 4,
      totalRows: 15,
      previewRows: [
        mkRow(2, ['AFP NET', 'AFP NET']),
        mkRow(3, ['USUARIO', 'CLAVE']),
        mkRow(4, ['40123456', '••••••']),
      ],
      columns: [
        mkCol(1, 'AFP NET > USUARIO', 'vault:AFPNET:username', 0.96),
        mkCol(2, 'AFP NET > CLAVE', 'vault:AFPNET:secret', 0.96),
      ],
      colorPalette: [],
      redSeparatorRows: [],
      digitSeparatorRows: [],
      dividerMarkers: [],
    },
  ],
});

const mkSide = (
  originLabel: string,
  p?: Partial<DuplicateSideBySideRecord>,
): DuplicateSideBySideRecord => ({
  originLabel,
  razonSocial: 'INVERSIONES SOL SAC',
  lifecycleStatus: 'ACTIVO',
  posibleRetorno: false,
  regimen: 'RMT',
  plameMode: 'PLAME',
  esPrico: false,
  sireAfecto: true,
  dniTitular: '40123456',
  telefono: '073-111222',
  direccion: 'Av. Grau 100',
  vaultSummary: ['SUNAT_SOL:MOD1:SET'],
  tags: ['OMNILIFE'],
  notesCount: 1,
  ...p,
});

function buildPilotDryRunFixture(): DryRunReport {
  return {
    canCommit: false,
    metrics: {
      totalRowsRead: 435,
      commentsRescued: 60,
      spacesTrimmed: 7,
      formulasHandled: 24,
      rucErrorsFixed: 5,
      rowsWithoutRuc: 18,
      dniSevenDigitAlerts: 1,
      newClientsCount: 382,
      updateClientsCount: 12,
      skippedCount: 0,
      duplicatesDetected: 20,
      duplicatesResolved: 0,
      unresolvedDuplicatesCount: 20,
      unresolvedRucsCount: 18,
    },
    duplicateGroups: Array.from({ length: 20 }, (_, i) => {
      const ruc = mkRuc(100 + i);
      return {
        groupKey: `RUC:${ruc}`,
        ruc,
        sourceKind: i === 19 ? 'EXISTING_DB' : 'INTRA_FILE',
        occurrenceCount: 2,
        sideA: mkSide(`Fila ${10 + i} PRINCIPAL [#FFFF00]`),
        sideB: mkSide(i === 19 ? 'Existente en BD' : `Fila ${250 + i} PRINCIPAL`, {
          lifecycleStatus: 'SUSPENDIDO_TEMPORAL',
          posibleRetorno: true,
          regimen: 'RE',
          plameMode: 'NO',
          vaultSummary: ['AFPNET:USR2:SET'],
          tags: [],
        }),
        diffFields: [
          {
            field: 'lifecycleStatus',
            label: 'Estado',
            valueA: 'ACTIVO',
            valueB: 'SUSPENDIDO_TEMPORAL',
          },
        ],
        recommendedAction: i === 19 ? 'UPSERT_ACTUALIZAR_EXISTENTE' : 'FUSIONAR_INTELIGENTE',
        resolvedAction: null,
      };
    }),
    pendingRucRows: Array.from({ length: 18 }, (_, i) => ({
      rowKey: `PRINCIPAL:${300 + i}`,
      sheetName: 'PRINCIPAL',
      rowNumber: 300 + i,
      razonSocial: `TRAMITE ${i + 1} EIRL`,
      sourceSheet: 'PRINCIPAL',
      reason: i === 0 ? 'INVALID_MOD11' : 'MISSING',
      resolution: null,
    })),
    warnings: [
      {
        code: 'DNI_MISSING_LEADING_ZERO_7',
        sheet: 'PRINCIPAL',
        rowNumber: 88,
        field: 'dni_titular',
        suggestedValue: '04567891',
        detail: 'Posible 0 inicial perdido (4567891 -> 04567891).',
      },
      {
        code: 'FORMULA_ERROR_DISCARDED',
        sheet: 'PRINCIPAL',
        rowNumber: 92,
        cell: 'G92',
        detail: 'Error de formula #REF! descartado en PRINCIPAL!G92',
      },
    ],
  };
}

const BLOCKED: UserRole[] = ['ACCOUNTANT_WORKER', 'TRUSTED_REMOTE_ADMIN', 'TECH_SUPPORT'];
const DUP_BTNS = ['importer-dup-btn-merge', 'importer-dup-btn-keep-a', 'importer-dup-btn-keep-b'];
const click = (id: string) => fireEvent.click(screen.getByTestId(id));
const setVal = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(id), { target: { value } });
const inspectOk = () =>
  vi.fn(async () => ({ status: 'INSPECTED' as const, inspection: buildSampleInspection() }));

async function openImporter(
  role: UserRole,
  boot: BootstrapResponse,
  bridge: ReturnType<typeof createDesktopBridge>,
) {
  useAuthSessionStore.getState().setSessionUser(makeProfile(role));
  const res = render(<App bridge={bridge} initialBootstrap={boot} />);
  click('sidebar-nav-importer');
  fireEvent.click(await screen.findByTestId('importer-select-file-btn'));
  return res;
}

describe('F1-S8 Pantalla 4 Wizard Importador 4 Pasos y Consola de Duplicados', () => {
  let boot: BootstrapResponse;

  beforeEach(async () => {
    boot = await makeBootstrap();
    useImportWizardStore.getState().resetWizard();
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.setState({ bootstrap: null });
    useWorkspaceStore.getState().resetWorkspaceState();
  });

  afterEach(() => {
    useImportWizardStore.getState().resetWizard();
    cleanup();
    vi.restoreAllMocks();
  });

  it('aislamiento RBAC: ACCOUNTANT_WORKER, TRUSTED_REMOTE_ADMIN y TECH_SUPPORT no montan wizard ni consola', async () => {
    for (const role of BLOCKED) {
      useAuthSessionStore.getState().setSessionUser(makeProfile(role));
      render(<App bridge={createDesktopBridge()} initialBootstrap={boot} />);
      expect(screen.queryByTestId('sidebar-nav-importer')).toBeNull();
      act(() => useAuthSessionStore.getState().setActiveRoute('importer'));
      expect(await screen.findByTestId('importer-rbac-blocked')).toBeInTheDocument();
      expect(screen.queryByTestId('importer-step-indicator')).toBeNull();
      expect(screen.queryByTestId('importer-dup-console')).toBeNull();
      expect(screen.queryByTestId('importer-commit-btn')).toBeNull();
      cleanup();
    }
  });

  it('bloquea avance ciego ante binario .xls (LEGACY_XLS_DETECTED) y permite conversion local', async () => {
    const selectAndInspectExcel = vi.fn(async (arg?: { convertWithLibreOffice?: boolean }) =>
      arg?.convertWithLibreOffice
        ? ({ status: 'INSPECTED', inspection: buildSampleInspection() } as const)
        : {
            status: 'LEGACY_XLS_DETECTED' as const,
            legacy: {
              error: 'LEGACY_XLS_DETECTED' as const,
              fileName: 'cartera_2026.xls',
              message: 'OLE2 detectado.',
              conversionGuide: ['Guardar como .xlsx'],
              libreOfficeAvailable: true,
            },
          },
    );
    await openImporter('OPERATIONAL_ADMIN', boot, createDesktopBridge({ selectAndInspectExcel }));
    expect(await screen.findByTestId('importer-xls-warning')).toBeInTheDocument();
    expect(screen.queryByTestId('importer-step-1')).toBeNull();
    click('importer-xls-convert-btn');
    expect(await screen.findByTestId('importer-step-1')).toBeInTheDocument();
    expect(selectAndInspectExcel).toHaveBeenCalledWith({
      fileName: 'cartera_2026.xls',
      convertWithLibreOffice: true,
    });
  });

  it('recorre Pasos 1->2->3->4, crea campo dinamico, guarda plantilla y enmascara secretos', async () => {
    const saveImportTemplate = vi.fn(async (input) => ({
      id: 'tpl-001',
      ...input,
      description: null,
      isDefault: Boolean(input.isDefault),
      createdBy: '00000000-0000-4000-8000-000000000001',
      createdAt: '2026-11-29T00:00:00Z',
      updatedAt: '2026-11-29T00:00:00Z',
    }));
    const base = buildPilotDryRunFixture();
    const runImportDryRun = vi.fn(async () => ({
      ...base,
      canCommit: true,
      duplicateGroups: [],
      pendingRucRows: [],
      metrics: { ...base.metrics, unresolvedDuplicatesCount: 0, unresolvedRucsCount: 0 },
    }));
    const bridge = createDesktopBridge({
      selectAndInspectExcel: inspectOk(),
      saveImportTemplate,
      runImportDryRun,
    });

    const { container } = await openImporter('SUPERADMIN', boot, bridge);
    expect(await screen.findByTestId('importer-step-1')).toBeInTheDocument();
    expect(screen.getByTestId('importer-sheet-profile-RTA 4TA')).toHaveValue('RTA_4TA');
    click('importer-next-btn');

    expect(await screen.findByTestId('importer-step-2')).toBeInTheDocument();
    click('importer-ignore-colors-checkbox');
    click('importer-divider-toggle-btn');
    setVal('importer-divider-input', 'INACTIVOS HISTORICOS');
    click('importer-next-btn');

    expect(await screen.findByTestId('importer-step-3')).toBeInTheDocument();
    expect(container.innerHTML).not.toContain(SECRET_PLAIN);
    expect(container.innerHTML).toContain('••••••');
    click('importer-optional-tools-toggle');
    click('importer-add-custom-field-btn');
    setVal('importer-custom-field-label', 'Sector Economico');
    setVal('importer-custom-field-type', 'SELECT');
    click('importer-custom-field-submit');
    setVal('importer-col-target-2', 'custom:sector_economico');
    click('importer-save-template-btn');
    setVal('importer-template-name-input', 'Plantilla Piloto 2026');
    click('importer-template-submit-btn');
    await waitFor(() => expect(saveImportTemplate).toHaveBeenCalledTimes(1));

    click('importer-next-btn');
    expect(await screen.findByTestId('importer-step-4')).toBeInTheDocument();
    expect(runImportDryRun).toHaveBeenCalledTimes(1);
  });

  it('bloquea commit hasta resolver 20 duplicados y 18 sin RUC, valida Mod 11, DNI 7d, PRE_IMPORT y rollback', async () => {
    const fixture = buildPilotDryRunFixture();
    const commitImportBatch = vi
      .fn()
      .mockRejectedValueOnce(new Error('SQLITE_CONSTRAINT_FAILED'))
      .mockResolvedValueOnce({
        batchId: 'batch-pilot-01',
        preImportBackupId: 'bak-pre-import-01',
        preImportBackupPath: 'backups/pre-import.sqlite',
        createdCount: 382,
        updatedCount: 12,
        duplicatesResolved: 20,
        commentsRescued: 60,
        spacesTrimmed: 7,
        formulasHandled: 24,
        rucErrorsFixed: 5,
        rowsWithoutRuc: 17,
      });
    const bridge = createDesktopBridge({
      selectAndInspectExcel: inspectOk(),
      runImportDryRun: vi.fn(async () => fixture),
      commitImportBatch,
    });

    const { container } = await openImporter('SUPERADMIN', boot, bridge);
    for (let s = 1; s <= 3; s++) {
      expect(await screen.findByTestId(`importer-step-${s}`)).toBeInTheDocument();
      click('importer-next-btn');
    }

    expect(await screen.findByTestId('importer-dup-console')).toBeInTheDocument();
    expect(screen.getByTestId('importer-pre-import-notice')).toHaveTextContent(
      'Respaldo Preventivo',
    );
    expect(screen.getByTestId('importer-commit-btn')).toBeDisabled();
    expect(container.innerHTML).not.toContain(SECRET_PLAIN);
    expect(container.innerHTML).toContain('Presente — Cifrada al grabar');
    expect(screen.getByTestId('importer-dup-color-chip-a')).toHaveTextContent('Amarillo');
    expect(screen.getByTestId('importer-dup-console')).not.toHaveTextContent('[#FFFF00]');
    expect(screen.queryByTestId('importer-dup-btn-upsert')).toBeNull();
    click(`importer-dup-item-${fixture.duplicateGroups[19]!.ruc}`);
    expect(screen.getByTestId('importer-dup-btn-upsert')).toBeInTheDocument();
    expect(screen.getByTestId('importer-dup-btn-omit')).toBeInTheDocument();

    fixture.duplicateGroups.forEach((g, idx) => {
      click(`importer-dup-item-${g.ruc}`);
      click(DUP_BTNS[idx % 3]!);
    });
    expect(screen.getByTestId('importer-commit-btn')).toBeDisabled();

    click('importer-tab-pending-ruc');
    expect(await screen.findByTestId('importer-missing-ruc-tray')).toBeInTheDocument();
    expect(container.innerHTML).toContain('#REF!');
    expect(screen.getByTestId('importer-missing-ruc-tray')).toHaveTextContent(
      'Error de fórmula #REF!',
    );

    const firstRowKey = fixture.pendingRucRows[0]!.rowKey;
    setVal(`importer-ruc-input-${firstRowKey}`, '20100000000');
    expect(screen.getByTestId(`importer-ruc-fix-btn-${firstRowKey}`)).toBeDisabled();
    setVal(`importer-ruc-input-${firstRowKey}`, mkRuc(555));
    click(`importer-ruc-fix-btn-${firstRowKey}`);
    fixture.pendingRucRows.slice(1).forEach((row, idx) => {
      click(`importer-ruc-${idx === 0 ? 'skip' : 'tramite'}-btn-${row.rowKey}`);
    });
    click('importer-dni-fix-btn-PRINCIPAL:88:dni_titular');

    await waitFor(() => expect(screen.getByTestId('importer-commit-btn')).toBeEnabled());
    act(() => useAuthSessionStore.getState().setTransportMode('OFFLINE_READONLY'));
    expect(screen.getByTestId('importer-commit-btn')).toBeDisabled();
    act(() => useAuthSessionStore.getState().setTransportMode('LOCAL_SERVER'));
    expect(screen.getByTestId('importer-commit-btn')).toBeEnabled();

    click('importer-commit-btn');
    expect(await screen.findByTestId('importer-commit-error')).toHaveTextContent(
      'Rollback Atómico Completado — Base intacta',
    );
    click('importer-commit-btn');
    expect(await screen.findByTestId('importer-commit-success')).toBeInTheDocument();
    expect(commitImportBatch).toHaveBeenLastCalledWith(
      expect.objectContaining({ dniFixConfirmations: { 'PRINCIPAL:88:dni_titular': true } }),
    );
  });

  it('UAT-03B: valida Drag & Drop (extension/tamano sin arrayBuffer), cabecera Filas 9-10, colapso COL_XX, colisiones Paso 3 y lote duplicados', async () => {
    const base = buildSampleInspection();
    const tenRows = Array.from({ length: 10 }, (_, idx) =>
      mkRow(
        idx + 1,
        idx === 8
          ? ['RUC', 'RAZON SOCIAL', 'CLAVE', '']
          : idx === 9
            ? ['', '', 'SENSICO', '']
            : ['TITULO'],
      ),
    );
    const pSheet = base.sheets[0]!;
    const uatInsp: WorkbookInspectionResult = {
      ...base,
      sheets: [
        {
          ...pSheet,
          subHeaderRowIndex: 2,
          previewRows: tenRows,
          columns: [
            mkCol(1, 'RUC', 'ruc', 0.99),
            mkCol(2, 'RAZON SOCIAL', 'razon_social', 0.96),
            mkCol(3, 'CLAVE > SENSICO', 'vault:SENCICO:secret', 0.95),
            { ...mkCol(4, 'COL_4', 'ignore', 0), sampleValue: null },
          ],
          colorPalette: [
            {
              hex: '#FFFF00',
              family: 'YELLOW',
              rowCount: 12,
              suggestedAction: 'ACTIVO',
              sampleNames: ['EMPRESA ALFA SAC'],
            },
          ],
        },
        base.sheets[1]!,
      ],
    };
    const reInspectExcel = vi.fn(async () => ({ ...uatInsp, sheets: [] }));
    const selectAndInspectExcel = vi.fn(async () => ({
      status: 'INSPECTED' as const,
      inspection: uatInsp,
      fileBase64: 'QQ==',
    }));
    const runImportDryRun = vi.fn(async () => buildPilotDryRunFixture());

    useAuthSessionStore.getState().setSessionUser(makeProfile('SUPERADMIN'));
    render(
      <App
        bridge={createDesktopBridge({ selectAndInspectExcel, reInspectExcel, runImportDryRun })}
        initialBootstrap={boot}
      />,
    );
    click('sidebar-nav-importer');
    const dropzone = await screen.findByTestId('importer-dropzone');
    expect(screen.getAllByTestId('importer-select-file-btn')).toHaveLength(1);

    const invalidArrBuf = vi.fn(async () => new ArrayBuffer(4));
    fireEvent.drop(dropzone, {
      dataTransfer: {
        files: [{ name: 'manual.pdf', size: 1024, arrayBuffer: invalidArrBuf }],
      },
    });
    expect(await screen.findByTestId('importer-commit-error')).toHaveTextContent(
      'Formato no compatible',
    );
    expect(invalidArrBuf).not.toHaveBeenCalled();

    const oversizedArrBuf = vi.fn(async () => new ArrayBuffer(4));
    fireEvent.drop(dropzone, {
      dataTransfer: {
        files: [{ name: 'gigante.xlsx', size: 26 * 1024 * 1024, arrayBuffer: oversizedArrBuf }],
      },
    });
    expect(await screen.findByTestId('importer-commit-error')).toHaveTextContent('25 MB');
    expect(oversizedArrBuf).not.toHaveBeenCalled();

    const validFile = {
      name: 'CLAVES SOL 2026.xlsx',
      size: 4096,
      arrayBuffer: vi.fn(async () => new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer),
    };
    fireEvent.drop(dropzone, { dataTransfer: { files: [validFile] } });
    expect(await screen.findByTestId('importer-step-1')).toBeInTheDocument();

    click('importer-manual-adjust-toggle');
    setVal('importer-header-row-select', '9');
    expect(screen.getByTestId('importer-header-span-badge')).toHaveTextContent('Filas 9-10');
    await waitFor(() =>
      expect(reInspectExcel).toHaveBeenCalledWith(
        expect.objectContaining({
          fileName: 'Cartera_Estudio_2026.xlsx',
          headerOverrides: expect.objectContaining({
            PRINCIPAL: { headerRowIndex: 9, subHeaderRowIndex: 10 },
          }),
        }),
      ),
    );
    click('importer-next-btn');

    expect(await screen.findByTestId('importer-step-2')).toBeInTheDocument();
    expect(screen.getByText('Ej.: EMPRESA ALFA SAC')).toBeInTheDocument();
    click('importer-next-btn');

    expect(await screen.findByTestId('importer-step-3')).toBeInTheDocument();
    expect(screen.queryByTestId('importer-col-target-4')).toBeNull();
    click('importer-empty-cols-toggle');
    expect(screen.getByTestId('importer-col-target-4')).toBeInTheDocument();

    setVal('importer-col-target-4', 'ruc');
    expect(await screen.findByTestId('importer-col-collision-alert')).toBeInTheDocument();
    expect(screen.getByTestId('importer-next-btn')).toBeDisabled();
    setVal('importer-col-target-4', 'ignore');
    expect(screen.getByTestId('importer-next-btn')).toBeEnabled();
    click('importer-next-btn');

    expect(await screen.findByTestId('importer-step-4')).toBeInTheDocument();
    expect(screen.getByTestId('importer-tab-pending-ruc')).toHaveTextContent(
      'Observaciones (20: 18 RUC · 1 DNI · 1 Fórmulas)',
    );
    click('importer-dup-apply-all-btn');
    expect(await screen.findByTestId('importer-dup-apply-all-confirm-box')).toBeInTheDocument();
    click('importer-dup-apply-all-confirm-btn');
    expect(screen.queryByTestId('importer-dup-apply-all-btn')).toBeNull();
  });
});
