// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { computeRucCheckDigit } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import { App } from '../../apps/desktop/src/renderer/App';
import { DuplicateConsoleSideBySide } from '../../apps/desktop/src/renderer/features/importer/DuplicateConsoleSideBySide';
import { MissingRucAndDniTray } from '../../apps/desktop/src/renderer/features/importer/MissingRucAndDniTray';
import type {
  ColumnMappingRule,
  DryRunReport,
  DuplicateSideBySideRecord,
  PendingRucRowReport,
  SheetInspectionReport,
  WorkbookInspectionResult,
} from '../../apps/desktop/src/renderer/features/importer/importer-ui-types';
import { useAuthSessionStore } from '../../apps/desktop/src/renderer/hooks/useAuthSessionStore';
import { useImportWizardStore } from '../../apps/desktop/src/renderer/hooks/useImportWizardStore';
import { useToastStore } from '../../apps/desktop/src/renderer/hooks/useToastStore';
import { useWorkspaceStore } from '../../apps/desktop/src/renderer/hooks/useWorkspaceStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';

const mkRuc = (s: number) => `${2050000000 + s}${computeRucCheckDigit(String(2050000000 + s))}`;
const clk = (id: string) => fireEvent.click(screen.getByTestId(id));
const has = (id: string) => screen.getByTestId(id);
const q = (id: string) => screen.queryByTestId(id);
const mkUser = (id: string): AuthUserProfile => ({
  id,
  username: `u_${id.slice(-2)}`,
  fullName: `Contador ${id.slice(-2)}`,
  role: 'SUPERADMIN',
  canViewSecretsDirect: true,
  secretScope: 'GLOBAL',
  offlineCachePolicy: 'FULL_READONLY',
});
const mkCol = (
  i: number,
  h: string,
  t: ColumnMappingRule['target'],
  sample?: string | null,
): ColumnMappingRule => ({
  columnIndex: i,
  rawHeader: h,
  normalizedHeader: h,
  target: t,
  confidence: 0.94,
  ...(sample !== undefined ? { sampleValue: sample } : {}),
});
const mkRow = (rowNumber: number, csv: string, fillHex: string | null = null) => ({
  rowNumber,
  values: csv.split('|'),
  fillHex,
  fillFamily: fillHex ? ('YELLOW' as const) : ('NONE' as const),
});
const mkSide = (
  originLabel: string,
  fillHex: string,
  fillFamily: 'YELLOW' | 'GREEN',
  vault: string,
  st: 'ACTIVO' | 'SUSPENDIDO_TEMPORAL',
): DuplicateSideBySideRecord => ({
  originLabel,
  fillHex,
  fillFamily,
  razonSocial: 'COMERCIAL ANDES SAC',
  lifecycleStatus: st,
  posibleRetorno: st === 'SUSPENDIDO_TEMPORAL',
  regimen: 'RMT',
  plameMode: st === 'ACTIVO' ? 'PLAME' : 'NO',
  esPrico: false,
  sireAfecto: st === 'ACTIVO',
  dniTitular: st === 'ACTIVO' ? '45481427' : null,
  telefono: null,
  direccion: null,
  vaultSummary: [vault],
  tags: [],
  notesCount: 1,
});
const mkPal = (csv: string): SheetInspectionReport['colorPalette'] =>
  csv.split(';').map((seg) => {
    const [hex, family, cnt, suggestedAction, name] = seg.split('|');
    return {
      hex: hex!,
      family: family as 'YELLOW',
      rowCount: Number(cnt),
      suggestedAction: suggestedAction as 'ACTIVO',
      sampleNames: [name!],
    };
  });
const mkPending = (csv: string): PendingRucRowReport[] =>
  csv.split(';').map((seg) => {
    const [sheetName, rowNumber, razonSocial, reason, raw] = seg.split('|');
    return {
      rowKey: `${sheetName}:${rowNumber}`,
      sheetName: sheetName!,
      rowNumber: Number(rowNumber),
      razonSocial: razonSocial!,
      sourceSheet: 'PRINCIPAL',
      reason: reason as 'MISSING' | 'INVALID_MOD11',
      rawRucValue: raw || null,
      resolution: null,
    };
  });

const mkInspection = (): WorkbookInspectionResult => ({
  fileName: 'CLAVES_ESTUDIO_UNIVERSAL.xlsx',
  fileSha256: 'deadbeef12345678',
  format: 'XLSX',
  sheetCount: 1,
  sheets: [
    {
      name: 'CLAVE 26',
      index: 0,
      visibility: 'visible',
      suggestedProfile: 'PRINCIPAL_ACTIVOS_BAJA',
      headerRowIndex: 1,
      subHeaderRowIndex: 2,
      dataStartRow: 3,
      totalRows: 420,
      dataRowCount: 38,
      previewRows: [
        mkRow(1, 'RUC|RAZON SOCIAL|DETRACC|DNI|FECHA'),
        mkRow(2, '||N CTA||INICIO'),
        mkRow(3, `${mkRuc(1)}|ALFA SAC|00112233|45481427|CLAVE OSCE 999`, '#FFFF00'),
      ],
      columns: [
        mkCol(1, 'RUC', 'ruc'),
        mkCol(2, 'RAZON SOCIAL', 'razon_social'),
        mkCol(3, 'DETRACC > N° DE CTA', 'custom:cuenta_detracciones_bn', '00112233'),
        mkCol(4, 'DNI', 'vault:DETRACCIONES_BN:username', '45481427'),
        mkCol(5, 'FECHA INICIO', 'fecha_inicio', 'CLAVE OSCE 999'),
        mkCol(6, 'COL_6', 'ignore', null),
        ...Array.from({ length: 20 }, (_, i) => mkCol(7 + i, `CAMPO_${i + 1}`, 'ignore', `V${i}`)),
      ],
      colorPalette: mkPal(
        '#FFFF00|YELLOW|25|ACTIVO|ALFA SAC;#DDEBF7|BLUE|2|NONE|BETA EIRL;#E2EFDA|GREEN|1|NONE|GAMMA SRL',
      ),
      redSeparatorRows: [],
      digitSeparatorRows: [],
      dividerMarkers: [{ rowNumber: 30, text: 'DE BAJA', targetStatus: 'BAJA_DEFINITIVA' }],
    },
  ],
});

const ZEROS =
  'spacesTrimmed,formulasHandled,rucErrorsFixed,dniSevenDigitAlerts,updateClientsCount,skippedCount,duplicatesResolved'.split(
    ',',
  );
const mkDryRun = (): DryRunReport => ({
  canCommit: false,
  metrics: {
    ...(Object.fromEntries(ZEROS.map((k) => [k, 0])) as unknown as DryRunReport['metrics']),
    totalRowsRead: 38,
    commentsRescued: 2,
    rowsWithoutRuc: 3,
    newClientsCount: 35,
    duplicatesDetected: 1,
    unresolvedDuplicatesCount: 1,
    unresolvedRucsCount: 3,
  },
  duplicateGroups: [
    {
      groupKey: `RUC:${mkRuc(9)}`,
      ruc: mkRuc(9),
      sourceKind: 'INTRA_FILE',
      occurrenceCount: 2,
      diffFields: [],
      recommendedAction: 'FUSIONAR_INTELIGENTE',
      resolvedAction: null,
      sideA: mkSide(
        'Fila 10 · Hoja CLAVE 26',
        '#FFFF00',
        'YELLOW',
        'SUNAT_SOL:45481427:EMPTY',
        'ACTIVO',
      ),
      sideB: mkSide(
        'Fila 220 · Hoja CLAVE 26',
        '#66FF66',
        'GREEN',
        'SUNAT_SOL:-:SET',
        'SUSPENDIDO_TEMPORAL',
      ),
    },
  ],
  pendingRucRows: mkPending(
    'CLAVE 26|12|UNO EIRL|INVALID_MOD11|103879432;CLAVE 26|15|DOS SAC|MISSING|;CLAVE 26|16|TRES SRL|MISSING|',
  ),
  warnings: [],
  omittedTitleSeparators: [
    { sheetName: 'CLAVE 26', rowNumber: 8, text: 'PARA BALANCE 2017' },
    { sheetName: 'CLAVE 26', rowNumber: 30, text: 'DE BAJA' },
  ],
});

describe('UAT-07B Persistencia Zustand entre pestañas y UX universal Pasos 1-4', () => {
  let boot: BootstrapResponse;
  beforeEach(async () => {
    useToastStore.getState().clearToasts();
    boot = {
      ...(await createDesktopBridge().getBootstrap()),
      isConfigured: true,
      nodeRole: 'SERVER_MAIN',
      serverState: 'RUNNING',
    };
    useImportWizardStore.getState().resetWizard();
    useAuthSessionStore.getState().resetSessionState();
    useAuthSessionStore.setState({ bootstrap: null });
    useWorkspaceStore.getState().resetWorkspaceState();
  });
  afterEach(() => {
    useToastStore.getState().clearToasts();
    useImportWizardStore.getState().resetWizard();
    cleanup();
    vi.restoreAllMocks();
  });

  it('persiste borrador entre pestañas con indicador SidebarNav, resetea al cambiar/cerrar sesión y confirma descarte', async () => {
    const bridge = createDesktopBridge({
      selectAndInspectExcel: vi.fn(async () => ({
        status: 'INSPECTED' as const,
        inspection: mkInspection(),
        fileBase64: 'QQ==',
      })),
      runImportDryRun: vi.fn(async () => mkDryRun()),
    });
    useAuthSessionStore.getState().setSessionUser(mkUser('00000000-0000-4000-8000-000000000011'));
    render(<App bridge={bridge} initialBootstrap={boot} />);
    clk('sidebar-nav-importer');
    expect(has('importer-benefits-strip')).toHaveTextContent('1. Detecta sus hojas');
    expect(has('importer-benefits-strip')).toHaveTextContent(
      '4. Nada se guarda hasta su confirmación final',
    );
    fireEvent.click(await screen.findByTestId('importer-select-file-btn'));

    expect(await screen.findByTestId('importer-step-1')).toBeInTheDocument();
    clk('importer-manual-adjust-toggle');
    clk('importer-template-infotip');
    expect(screen.getByRole('tooltip')).toHaveTextContent('Detección automática');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(screen.getByText('38 filas con datos')).toBeInTheDocument();
    expect(has('importer-auto-subhead-badge')).toHaveTextContent('Detectado automáticamente');
    expect(screen.getByText('Fila')).toHaveClass('sticky', 'left-0');
    expect(screen.getByText('CAMPO_19')).toBeInTheDocument();
    expect(screen.queryByText('CAMPO_20')).toBeNull();
    clk('importer-two-level-help-btn');
    expect(has('importer-two-level-help-box')).toHaveTextContent('AFP NET -> Usuario / Clave');
    clk('importer-next-btn');

    expect(await screen.findByTestId('importer-step-2')).toBeInTheDocument();
    expect(has('importer-dividers-auto-note')).toBeInTheDocument();
    expect(screen.queryByText(/BETA EIRL/)).toBeNull();
    clk('importer-minor-colors-toggle');
    expect(screen.getByText(/BETA EIRL/)).toBeInTheDocument();
    clk('importer-next-btn');

    expect(await screen.findByTestId('importer-step-3')).toBeInTheDocument();
    expect(screen.getByText(/Col\. D · DNI/)).toBeInTheDocument();
    expect(has('importer-col-target-4')).toHaveTextContent(
      'Banco de la Nación Detracciones — Usuario',
    );
    expect(has('importer-empty-cols-toggle')).toHaveTextContent(
      'Mostrar 1 columna vacía sin datos',
    );
    clk('importer-empty-cols-toggle');
    expect(has('importer-empty-cols-toggle')).toHaveTextContent(
      'Ocultar 1 columna vacía sin datos',
    );
    expect(has('importer-step-3')).toHaveTextContent('••••••');
    clk('importer-next-btn');

    expect(await screen.findByTestId('importer-step-4')).toBeInTheDocument();
    expect(has('importer-step-guide')).toHaveTextContent('Paso 4 de 4');
    expect(has('sidebar-importer-draft-badge')).toHaveTextContent('En curso');

    clk('sidebar-nav-board');
    clk('sidebar-nav-admin');
    act(() => useAuthSessionStore.getState().setSidebarCollapsed(true));
    expect(has('sidebar-importer-draft-dot')).toBeInTheDocument();
    expect(has('sidebar-nav-importer')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('Importación en curso'),
    );

    act(() => useAuthSessionStore.getState().setSidebarCollapsed(false));
    clk('sidebar-nav-importer');
    expect(await screen.findByTestId('importer-step-4')).toBeInTheDocument();
    expect(has('importer-active-draft-bar')).toHaveTextContent('CLAVES_ESTUDIO_UNIVERSAL.xlsx');

    clk('importer-discard-draft-btn');
    expect(has('importer-discard-confirm-box')).toBeInTheDocument();
    clk('importer-discard-cancel-btn');
    expect(q('importer-discard-confirm-box')).toBeNull();
    clk('importer-discard-draft-btn');
    clk('importer-discard-confirm-btn');
    expect(await screen.findByTestId('importer-dropzone')).toBeInTheDocument();
    expect(q('sidebar-importer-draft-badge')).toBeNull();

    fireEvent.click(await screen.findByTestId('importer-select-file-btn'));
    expect(await screen.findByTestId('importer-step-1')).toBeInTheDocument();
    clk('importer-discard-draft-btn');
    expect(q('importer-discard-confirm-box')).toBeNull();
    expect(await screen.findByTestId('importer-dropzone')).toBeInTheDocument();

    fireEvent.click(await screen.findByTestId('importer-select-file-btn'));
    expect(await screen.findByTestId('importer-step-1')).toBeInTheDocument();
    act(() =>
      useAuthSessionStore.getState().setSessionUser(mkUser('00000000-0000-4000-8000-000000000099')),
    );
    expect(useImportWizardStore.getState().phase).toBe('empty');

    clk('sidebar-nav-importer');
    fireEvent.click(await screen.findByTestId('importer-select-file-btn'));
    expect(await screen.findByTestId('importer-step-1')).toBeInTheDocument();
    act(() => useAuthSessionStore.getState().clearAuthenticatedSession());
    expect(useImportWizardStore.getState().phase).toBe('empty');
  });

  it('muestra chips sin hex en Duplicados, vista previa bóveda campo-por-campo y acciones masivas RUC en Observaciones', () => {
    const dryRun = mkDryRun();
    render(
      <DuplicateConsoleSideBySide
        groups={dryRun.duplicateGroups}
        decisions={{}}
        onDecide={vi.fn()}
      />,
    );
    expect(has('importer-dup-color-chip-a')).toHaveTextContent('Amarillo');
    expect(has('importer-dup-color-chip-b')).toHaveTextContent('Verde');
    expect(has('importer-dup-console')).not.toHaveTextContent('[#FFFF00]');
    expect(has('importer-dup-btn-merge')).toHaveAttribute(
      'title',
      expect.stringContaining('campo por campo'),
    );
    expect(has('importer-dup-merge-preview')).toHaveTextContent(
      'SUNAT SOL (45481427): (Presente — Cifrada al grabar)',
    );
    cleanup();

    const batchSpy = vi.fn();
    render(
      <MissingRucAndDniTray
        pendingRucRows={dryRun.pendingRucRows}
        rucResolutions={{}}
        warnings={dryRun.warnings}
        dniFixConfirmations={{}}
        omittedTitleSeparators={dryRun.omittedTitleSeparators}
        onResolveRuc={vi.fn()}
        onResolveRucsBatch={batchSpy}
        onConfirmDniFix={vi.fn()}
      />,
    );
    const tray = has('importer-missing-ruc-tray');
    expect(tray).not.toHaveTextContent('INVALID_MOD11');
    expect(tray).not.toHaveTextContent('MISSING');
    expect(tray).toHaveTextContent('Valor en Excel: 103879432 · Faltan 2 dígitos');
    expect(tray).toHaveTextContent('Sin RUC en Excel');
    expect(has('importer-ruc-input-CLAVE 26:12')).toHaveValue('103879432');
    expect(has('importer-ruc-input-CLAVE 26:12')).toHaveClass('w-60');
    expect(has('importer-omitted-titles-toggle')).toHaveTextContent(
      '2 separadores/títulos omitidos automáticamente',
    );
    clk('importer-omitted-titles-toggle');
    expect(has('importer-omitted-titles-list')).toHaveTextContent('PARA BALANCE 2017');

    clk('importer-ruc-batch-tramite-btn');
    clk('importer-ruc-batch-confirm-btn');
    expect(batchSpy).toHaveBeenCalledWith({
      'CLAVE 26:15': { action: 'IMPORT_AS_EN_TRAMITE' },
      'CLAVE 26:16': { action: 'IMPORT_AS_EN_TRAMITE' },
    });
    clk('importer-ruc-batch-skip-btn');
    clk('importer-ruc-batch-confirm-btn');
    expect(batchSpy).toHaveBeenLastCalledWith({
      'CLAVE 26:12': { action: 'SKIP' },
      'CLAVE 26:15': { action: 'SKIP' },
      'CLAVE 26:16': { action: 'SKIP' },
    });
  });

  it('dispara notificación Toast al confirmar importación en Paso 4', async () => {
    const cleanDry = {
      ...mkDryRun(),
      canCommit: true,
      metrics: {
        ...mkDryRun().metrics,
        rowsWithoutRuc: 0,
        duplicatesDetected: 0,
        unresolvedDuplicatesCount: 0,
        unresolvedRucsCount: 0,
      },
      duplicateGroups: [],
      pendingRucRows: [],
      warnings: [],
    };
    const commitImportBatch = vi.fn(async () => ({
      batchId: 'imp-toast-01',
      preImportBackupId: 'bak-pre-01',
      preImportBackupPath: 'C:\\Backups\\pre.ccbak',
      spacesTrimmed: 0,
      formulasHandled: 0,
      rucErrorsFixed: 0,
      rowsWithoutRuc: 0,
      createdCount: 12,
      updatedCount: 3,
      duplicatesResolved: 0,
      commentsRescued: 4,
    }));
    const bridge = createDesktopBridge({
      selectAndInspectExcel: vi.fn(async () => ({
        status: 'INSPECTED' as const,
        inspection: mkInspection(),
        fileBase64: 'QQ==',
      })),
      runImportDryRun: vi.fn(async () => cleanDry),
      commitImportBatch,
    });
    useAuthSessionStore.getState().setSessionUser(mkUser('00000000-0000-4000-8000-000000000011'));
    render(<App bridge={bridge} initialBootstrap={boot} />);
    clk('sidebar-nav-importer');
    fireEvent.click(await screen.findByTestId('importer-select-file-btn'));
    await screen.findByTestId('importer-step-1');
    clk('importer-next-btn');
    await screen.findByTestId('importer-step-2');
    clk('importer-next-btn');
    await screen.findByTestId('importer-step-3');
    clk('importer-next-btn');
    await screen.findByTestId('importer-step-4');
    clk('importer-commit-btn');

    expect(await screen.findByTestId('importer-commit-success')).toBeInTheDocument();
    expect(commitImportBatch).toHaveBeenCalled();
    expect(screen.getByTestId('toast-viewport')).toHaveTextContent('Importación completada');
  });
});
