// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { computeRucCheckDigit } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { classifyHexColor } from '../../apps/desktop/src/server/importer/importer-colors';
import {
  buildPaletteColorLabels,
  resolveHexColorLabel,
} from '../../apps/desktop/src/renderer/services/ui-labels';
import { inferLocalTargetFromHeader } from '../../apps/desktop/src/renderer/features/importer/importer-column-helpers';
import { ImportWizardCoordinator } from '../../apps/desktop/src/renderer/features/importer/ImportWizardCoordinator';
import { DuplicateConsoleSideBySide } from '../../apps/desktop/src/renderer/features/importer/DuplicateConsoleSideBySide';
import { MissingRucAndDniTray } from '../../apps/desktop/src/renderer/features/importer/MissingRucAndDniTray';
import type {
  DryRunReport,
  DuplicateGroupReport,
  DuplicateSideBySideRecord,
  RucPendingResolution,
  SheetInspectionReport,
  WorkbookInspectionResult,
} from '../../apps/desktop/src/renderer/features/importer/importer-ui-types';
import { useImportWizardStore } from '../../apps/desktop/src/renderer/hooks/useImportWizardStore';
import { createDesktopBridge } from '../../apps/desktop/src/renderer/services/desktop-bridge';

const mkRuc = (s: number) => `${2060000000 + s}${computeRucCheckDigit(String(2060000000 + s))}`;
const id = (t: string) => screen.getByTestId(t);
const clk = (t: string) => fireEvent.click(id(t));
const has = (t: string, v: string | RegExp) => expect(id(t)).toHaveTextContent(v);
const BOSS = JSON.parse(
  '{"id":"u1","username":"jefe","fullName":"Jefe","role":"SUPERADMIN","canViewSecretsDirect":true,"secretScope":"GLOBAL","offlineCachePolicy":"FULL_READONLY"}',
) as AuthUserProfile;
const BASES = JSON.parse(
  '{"side":{"razonSocial":"ALFA PERU SAC","posibleRetorno":false,"regimen":"RMT","esPrico":false,"sireAfecto":true,"dniTitular":"40112233","telefono":null,"direccion":null,"vaultSummary":[],"tags":[],"notesCount":0},"sheet":{"visibility":"visible","headerRowIndex":1,"subHeaderRowIndex":null,"dataStartRow":2,"totalRows":10,"previewRows":[],"colorPalette":[],"redSeparatorRows":[],"digitSeparatorRows":[],"dividerMarkers":[]}}',
);
const mkCols = (csv: string) =>
  csv.split(';').map((s) => {
    const [i, h, t, c, v] = s.split('|');
    return {
      columnIndex: +i!,
      rawHeader: h!,
      normalizedHeader: h!,
      target: t,
      confidence: +c!,
      sampleValue: v === 'NULL' ? null : v!,
    };
  });
const mkSide = (csv: string): DuplicateSideBySideRecord => {
  const [originLabel, plameMode, lifecycleStatus = 'ACTIVO', fillHex, fillFamily] = csv.split('|');
  return { ...BASES.side, originLabel, plameMode, lifecycleStatus, fillHex, fillFamily };
};
const mkSheet = (
  name: string,
  index: number,
  prof: string,
  csv: string,
  extra?: Partial<SheetInspectionReport>,
) =>
  ({
    ...BASES.sheet,
    name,
    index,
    suggestedProfile: prof,
    columns: mkCols(csv),
    ...extra,
  }) as SheetInspectionReport;
const mkRow = (rowNumber: number, csv: string, fillHex: string | null = null, sub = false) => ({
  rowNumber,
  values: csv.split('|'),
  fillHex,
  fillFamily: fillHex ? 'YELLOW' : 'NONE',
  ...(sub ? { isSubHeaderRow: true } : {}),
});
const mkPal = (csv: string) =>
  csv.split(';').map((s) => {
    const [hex, family, cnt, suggestedAction, n] = s.split('|');
    return { hex: hex!, family, rowCount: +cnt!, suggestedAction, sampleNames: [n!] };
  });

const buildInspection = () =>
  ({
    fileName: 'CLAVES_SOL_2026_PILOTO.xlsx',
    fileSha256: '80c8916df0abcdef1234',
    format: 'XLSX',
    sheetCount: 3,
    sheets: [
      mkSheet(
        'PRINCIPAL',
        0,
        'PRINCIPAL_ACTIVOS_BAJA',
        `1|RUC|ruc|0.99|${mkRuc(1)};2|BENEFICIARIO > FINAL|beneficiario_final|0.95|SI;3|EXTRA|observations_overloaded|0.65|Nota;4|SOL > CLAVE|vault:SUNAT_SOL:secret|0.96|••••••;5|COL_5|ignore|0|NULL`,
        {
          subHeaderRowIndex: 2,
          dataStartRow: 3,
          totalRows: 50,
          dataRowCount: 40,
          repeatedHeaderRows: [4],
          previewRows: [
            mkRow(1, 'RUC|RAZON SOCIAL|BENEFICIARIO|SOL'),
            mkRow(2, '||FINAL|CLAVE'),
            mkRow(3, `${mkRuc(1)}|ANDES SAC|SI|••••••`, '#FFFF00'),
            mkRow(4, 'ITEM|RUC|RAZON SOCIAL|CONTRASEÑA', null, true),
          ] as SheetInspectionReport['previewRows'],
          colorPalette: mkPal(
            '#FFFF00|YELLOW|15|ACTIVO|ANDES;#E2EFD9|GREEN|8|NONE|VERDE;#C6E0B4|GREEN|6|NONE|MEDIO;#D9E1F2|BLUE|5|NONE|CELESTE;#FCE4D6|ORANGE|4|NONE|NARANJA;#D9D9D9|GRAY|4|NONE|GRIS',
          ) as SheetInspectionReport['colorPalette'],
          dividerMarkers: [{ rowNumber: 35, text: 'BAJA', targetStatus: 'BAJA_DEFINITIVA' }],
        },
      ),
      mkSheet('EN TRAMITE', 1, 'EN_TRAMITE', '1|RAZON SOCIAL|razon_social|0.96|TRAMITE'),
      mkSheet('RTA 4TA', 2, 'RTA_4TA', `1|RUC|ruc|0.99|${mkRuc(2)}`),
    ],
  }) as WorkbookInspectionResult;

const mkG = (csv: string, a: string, b: string) => {
  const [groupKey, s, sourceKind, recommendedAction] = csv.split('|');
  return {
    groupKey,
    ruc: mkRuc(+s!),
    sourceKind,
    occurrenceCount: 2,
    recommendedAction,
    resolvedAction: null,
    diffFields: [],
    sideA: mkSide(a),
    sideB: mkSide(b),
  } as DuplicateGroupReport;
};
const buildStep4Report = (): DryRunReport => ({
  canCommit: false,
  metrics: JSON.parse(
    '{"totalRowsRead":48,"commentsRescued":14,"spacesTrimmed":5,"formulasHandled":3,"rucErrorsFixed":2,"rowsWithoutRuc":1,"dniSevenDigitAlerts":0,"newClientsCount":38,"updateClientsCount":4,"skippedCount":0,"duplicatesDetected":2,"duplicatesResolved":0,"unresolvedDuplicatesCount":2,"unresolvedRucsCount":1}',
  ),
  duplicateGroups: [
    mkG(
      'DUP-INTRA|10|INTRA_FILE|FUSIONAR_INTELIGENTE',
      'Fila 5 · PRINCIPAL|PLAME_AFP|ACTIVO|#E2EFD9|GREEN',
      'Fila 28 · PRINCIPAL|PLAME_RXH|SUSPENDIDO_TEMPORAL|#D9E1F2|BLUE',
    ),
    mkG(
      'DUP-DB|11|EXISTING_DB|UPSERT_ACTUALIZAR_EXISTENTE',
      'Fila 9 · PRINCIPAL|NO',
      'Existente en BD|PLAME',
    ),
  ],
  pendingRucRows: JSON.parse(
    '[{"rowKey":"EN TRAMITE:8","sheetName":"EN TRAMITE","rowNumber":8,"razonSocial":"CONTRIBUYENTE SIN NOMBRE (EN TRAMITE:8)","rowSnippet":"Regularizar expediente municipal en Ventanilla","sourceSheet":"EN_TRAMITE","reason":"INVALID_MOD11","rawRucValue":"10999","resolution":null}]',
  ),
  warnings: [],
});

describe('UAT-11C UX Contable Importador Excel Pasos 1-4', () => {
  afterEach(() => {
    useImportWizardStore.getState().resetWizard();
    cleanup();
    vi.restoreAllMocks();
  });

  it('clasifica pasteles Excel con nombres humanos diferenciados y mapea BENEFICIARIO > FINAL', () => {
    const fams = ['#E2EFD9', '#E2EFDA', '#C6E0B4', '#D9E1F2', '#FCE4D6', '#D9D9D9'];
    expect(fams.map(classifyHexColor)).toEqual([
      'GREEN',
      'GREEN',
      'GREEN',
      'BLUE',
      'ORANGE',
      'GRAY',
    ]);
    const hexPairs =
      '#FFFF00|Amarillo;#FF0000|Rojo;#E2EFD9|Verde claro;#C6E0B4|Verde medio;#A9D08E|Verde oliva;#00B050|Verde intenso;#D9E1F2|Celeste;#FCE4D6|Naranja suave;#D9D9D9|Gris';
    for (const seg of hexPairs.split(';'))
      expect(resolveHexColorLabel(seg.split('|')[0]!)).toBe(seg.split('|')[1]);
    const pal = buildPaletteColorLabels([{ hex: '#E2EFD9' }, { hex: '#E2EFDA' }]);
    expect(Object.values(pal)).toEqual(['Verde claro', 'Verde claro (tono 2)']);
    const benef = inferLocalTargetFromHeader('BENEFICIARIO > FINAL');
    expect(benef).toEqual({ target: 'beneficiario_final', confidence: 0.95 });
  });

  it('unifica cabecera sin hash, aplica banners de tranquilidad, oculta #Hex y muestra 3 tarjetas en Paso 4', async () => {
    const bridge = createDesktopBridge({
      selectAndInspectExcel: vi.fn(async () => ({
        status: 'INSPECTED' as const,
        inspection: buildInspection(),
        fileBase64: 'QQ==',
      })),
      runImportDryRun: vi.fn(async () => buildStep4Report()),
    });
    render(
      <ImportWizardCoordinator
        bridge={bridge}
        currentUser={BOSS}
        isContingencyOffline={false}
        onNavigateToBoard={vi.fn()}
      />,
    );
    clk('importer-select-file-btn');
    const step1 = await screen.findByTestId('importer-step-1');
    expect(id('importer-wizard-root')).toHaveClass('pb-8', 'gap-4');
    expect(id('importer-active-draft-bar')).not.toHaveTextContent('80c8916df0');
    expect(screen.getAllByTestId('importer-discard-draft-btn')).toHaveLength(1);
    has('importer-step-guide', 'Listo. Detectamos 3 hojas y sus títulos automáticamente.');
    const sheetOpts =
      'Cartera Principal (Activos, Suspendidos y Bajas)|Empresas En Trámite (Aún sin RUC)|No importar esta hoja';
    for (const l of sheetOpts.split('|'))
      expect(within(id('importer-sheet-profile-PRINCIPAL')).getByText(l)).toBeInTheDocument();
    expect(screen.queryByTestId('importer-header-row-select')).toBeNull();
    clk('importer-manual-adjust-toggle');
    expect(id('importer-header-row-select')).toBeInTheDocument();
    const subHdr = step1.querySelector('tr[data-sub-header-row="true"]');
    expect(subHdr).toHaveTextContent('CONTRASEÑA');
    expect(subHdr).not.toHaveTextContent('••••••');
    clk('importer-next-btn');

    const step2 = await screen.findByTestId('importer-step-2');
    expect(step2).not.toHaveTextContent(/#[0-9A-F]{6}/i);
    for (const c of ['Verde claro', 'Verde medio', 'Celeste', 'Naranja suave', 'Gris'])
      expect(step2).toHaveTextContent(c);
    expect(step2).toHaveTextContent('Secciones detectadas dentro de tu Excel');
    expect(step2).not.toHaveTextContent('0 divisores numéricos de dígito');
    expect(screen.getAllByTitle('Código Excel #E2EFD9').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByTestId('importer-divider-input')).toBeNull();
    clk('importer-divider-toggle-btn');
    expect(id('importer-divider-input')).toBeInTheDocument();
    clk('importer-ignore-colors-infotip');
    expect(screen.getByRole('tooltip')).toHaveTextContent('solo decorativos');
    clk('importer-next-btn');

    const step3 = await screen.findByTestId('importer-step-3');
    has('importer-step3-ready-banner', 'Todas tus columnas fueron reconocidas sin conflictos.');
    has('importer-step3-tab-PRINCIPAL', 'Listo');
    has('importer-col-status-1', 'Detectado');
    expect(id('importer-col-status-2')).toHaveAttribute('title', 'Coincidencia 95%');
    has('importer-col-status-3', 'Revisar');
    expect(step3).not.toHaveTextContent('99%');
    has('importer-empty-cols-toggle', 'Mostrar 1 columna vacía sin datos');
    clk('importer-empty-cols-toggle');
    has('importer-col-status-5', 'Omitido');
    const colOpts =
      'No importar esta columna|Observaciones y notas del cliente|Último Dígito del RUC (calculado automáticamente)|DNI del Titular / Representante';
    for (const l of colOpts.split('|'))
      expect(within(id('importer-col-target-1')).getByText(l)).toBeInTheDocument();
    expect(screen.queryByTestId('importer-add-custom-field-btn')).toBeNull();
    clk('importer-optional-tools-toggle');
    expect(id('importer-add-custom-field-btn')).toBeInTheDocument();
    clk('importer-next-btn');

    await screen.findByTestId('importer-step-4');
    has('importer-step4-card-ready', 'Listas para guardar');
    has('importer-step4-card-ready', '42');
    has('importer-step4-card-duplicates', '2 pendientes');
    has('importer-step4-card-rucs', '1 pendientes');
    clk('importer-autoclean-details-toggle');
    has('importer-autoclean-details-box', /Comentarios rescatados\s*14/);
  });

  it('formatea PLAME legible, oculta Actualizar Existente en INTRA_FILE y calma filas resueltas con rowSnippet', () => {
    const groups = buildStep4Report().duplicateGroups;
    render(<DuplicateConsoleSideBySide groups={groups} decisions={{}} onDecide={vi.fn()} />);
    has('importer-dup-merge-guide', 'Fusionar Inteligente (Recomendado):');
    has('importer-dup-console', 'PLAME + AFP');
    has('importer-dup-console', 'PLAME (RxH 4ta)');
    expect(id('importer-dup-console')).not.toHaveTextContent('PLAME_AFP');
    expect(screen.queryByTestId('importer-dup-btn-upsert')).toBeNull();
    clk(`importer-dup-item-${groups[1]!.ruc}`);
    expect(id('importer-dup-btn-upsert')).toBeInTheDocument();
    cleanup();

    function ControlledTray() {
      const [resolutions, setResolutions] = useState<Record<string, RucPendingResolution>>({});
      return (
        <MissingRucAndDniTray
          pendingRucRows={buildStep4Report().pendingRucRows}
          rucResolutions={resolutions}
          warnings={[]}
          dniFixConfirmations={{}}
          onResolveRuc={(k, r) => setResolutions((p) => ({ ...p, [k]: r }))}
          onConfirmDniFix={vi.fn()}
        />
      );
    }
    render(<ControlledTray />);
    has('importer-ruc-snippet-EN TRAMITE:8', 'Regularizar expediente municipal en Ventanilla');
    expect(screen.getByText('Dígito verificador inválido')).toBeInTheDocument();
    expect(id('importer-ruc-input-EN TRAMITE:8')).toHaveClass('w-60', 'max-w-full');
    clk('importer-ruc-tramite-btn-EN TRAMITE:8');
    const resolvedRow = id('importer-ruc-row-EN TRAMITE:8');
    expect(resolvedRow).toHaveAttribute('data-resolved', 'true');
    expect(resolvedRow).toHaveClass('opacity-75', 'bg-slate-50');
    expect(screen.queryByText('Dígito verificador inválido')).toBeNull();
    clk('importer-ruc-change-btn-EN TRAMITE:8');
    expect(id('importer-ruc-input-EN TRAMITE:8')).toBeInTheDocument();
  });
});
