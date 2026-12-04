import { isValidRucMod11 } from '@contabcore/shared';
import type {
  ColumnMappingRule,
  CommitImportReceipt,
  CustomFieldDefDraft,
  CustomFieldType,
  DryRunReport,
  DuplicateResolutionDecision,
  ImpliedTargetField,
  ImportDryRunInput,
  ImportTemplateRecord,
  RucPendingResolution,
  SheetInspectionReport,
  SheetStep1Config,
  SheetStep2Config,
  WorkbookInspectionResult,
} from './importer-ui-types';
import {
  containsSensitiveSecretSample,
  inferLocalTargetFromHeader,
  normalizeUiHeader,
  STATIC_MAPPING_OPTIONS,
  toExcelColumnLetter,
} from './importer-column-helpers';

export {
  containsSensitiveSecretSample,
  getMaskedColumnSample,
  inferLocalTargetFromHeader,
  isEmptyAutoColumn,
  isSecretColumnRule,
  STATIC_MAPPING_OPTIONS,
  toExcelColumnLetter,
} from './importer-column-helpers';

export interface WizardWorkState {
  inspection: WorkbookInspectionResult | null;
  fileBase64?: string;
  activeSheet: string;
  s1: Record<string, SheetStep1Config>;
  s2: Record<string, SheetStep2Config>;
  cols: Record<string, ColumnMappingRule[]>;
  customFields: CustomFieldDefDraft[];
  dryRun: DryRunReport | null;
  dupDecisions: Record<string, DuplicateResolutionDecision>;
  rucResolutions: Record<string, RucPendingResolution>;
  dniFixes: Record<string, boolean>;
  receipt: CommitImportReceipt | null;
}

export const MAX_EXCEL_DROP_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXCEL_EXTENSIONS = ['.xlsx', '.xlsm', '.xls'] as const;

/** Valida extensión y tamaño antes de leer bytes en Drag & Drop seguro bajo sandbox: true. */
export function validateExcelDropFile(file: Pick<File, 'name' | 'size'>): string | null {
  const lower = file.name.trim().toLowerCase();
  if (!ALLOWED_EXCEL_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return 'Formato no compatible. Arrastra o selecciona un libro Excel (.xlsx, .xlsm o .xls).';
  }
  if (file.size <= 0) return 'El archivo seleccionado está vacío (0 bytes).';
  if (file.size > MAX_EXCEL_DROP_BYTES) {
    return `El archivo "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)} MB) excede el límite permitido de 25 MB.`;
  }
  return null;
}

/** Recalcula al instante cabeceras y muestras desde previewRows al mover Cabecera / Títulos combinados. */
export function recomputeSheetHeadersFromPreview(
  sheet: SheetInspectionReport,
  currentCols: readonly ColumnMappingRule[],
  headerRowIndex: number,
  subHeaderRowIndex: number | null,
): ColumnMappingRule[] {
  const topRow = sheet.previewRows.find((r) => r.rowNumber === headerRowIndex);
  const subRow = subHeaderRowIndex
    ? sheet.previewRows.find((r) => r.rowNumber === subHeaderRowIndex)
    : undefined;
  const maxCol = Math.max(currentCols.length, sheet.columns.length, topRow?.values.length ?? 0);
  const dataStart = (subHeaderRowIndex ?? headerRowIndex) + 1;
  const result: ColumnMappingRule[] = [];

  for (let c = 1; c <= maxCol; c++) {
    const topVal = (topRow?.values[c - 1] ?? '').trim();
    const subVal = (subRow?.values[c - 1] ?? '').trim();
    const rawHeader =
      topVal && subVal && normalizeUiHeader(topVal) !== normalizeUiHeader(subVal)
        ? `${topVal} > ${subVal}`
        : topVal || subVal || `COL_${c}`;
    const normalizedHeader = normalizeUiHeader(rawHeader);
    const prev = currentCols.find((col) => col.columnIndex === c);
    const inferred =
      prev && prev.normalizedHeader === normalizedHeader
        ? { target: prev.target, confidence: prev.confidence }
        : inferLocalTargetFromHeader(normalizedHeader);
    const rawSample =
      sheet.previewRows
        .find((r) => r.rowNumber >= dataStart && r.values[c - 1]?.trim())
        ?.values[c - 1]?.trim() ?? null;
    const mask =
      inferred.target.endsWith(':secret') ||
      containsSensitiveSecretSample(normalizedHeader) ||
      (rawSample !== null && containsSensitiveSecretSample(rawSample));
    result.push({
      columnIndex: c,
      columnLetter: toExcelColumnLetter(c),
      rawHeader,
      normalizedHeader,
      target: inferred.target,
      confidence: inferred.confidence,
      sampleValue: rawSample ? (mask ? '••••••' : rawSample) : null,
      ...(prev?.target === inferred.target && prev.customFieldLabel
        ? { customFieldLabel: prev.customFieldLabel, customFieldType: prev.customFieldType }
        : {}),
    });
  }
  return result;
}

export function applyStep1ConfigChange(
  prev: WizardWorkState,
  sheetName: string,
  patch: Partial<SheetStep1Config>,
): WizardWorkState {
  const prevCfg = prev.s1[sheetName];
  if (!prevCfg) return prev;
  const nextCfg = { ...prevCfg, ...patch };
  const nextS1 = { ...prev.s1, [sheetName]: nextCfg };
  if (patch.headerRowIndex === undefined && patch.subHeaderRowIndex === undefined) {
    return { ...prev, s1: nextS1 };
  }
  const sh = prev.inspection?.sheets.find((s) => s.name === sheetName);
  if (!sh) return { ...prev, s1: nextS1 };
  return {
    ...prev,
    s1: nextS1,
    cols: {
      ...prev.cols,
      [sheetName]: recomputeSheetHeadersFromPreview(
        sh,
        prev.cols[sheetName] ?? sh.columns,
        nextCfg.headerRowIndex,
        nextCfg.subHeaderRowIndex,
      ),
    },
  };
}

export function buildWorkbookHeaderOverrides(
  inspection: WorkbookInspectionResult,
  s1: Record<string, SheetStep1Config>,
  overrideSheet?: string,
  overrideCfg?: SheetStep1Config,
) {
  return Object.fromEntries(
    inspection.sheets.map((s) => {
      const cfg = s.name === overrideSheet && overrideCfg ? overrideCfg : s1[s.name];
      return [
        s.name,
        {
          headerRowIndex: cfg?.headerRowIndex ?? s.headerRowIndex,
          subHeaderRowIndex: cfg !== undefined ? cfg.subHeaderRowIndex : s.subHeaderRowIndex,
        },
      ];
    }),
  );
}

export function mergeFreshReinspection(
  prev: WizardWorkState,
  fresh: WorkbookInspectionResult,
): WizardWorkState {
  return {
    ...prev,
    inspection: fresh,
    cols: Object.fromEntries(fresh.sheets.map((s) => [s.name, s.columns])),
  };
}

/** Construye el estado inicial del Wizard a partir de una inspección de libro Excel. */
export function makeWizardWorkState(
  insp: WorkbookInspectionResult | null = null,
  fileBase64?: string,
): WizardWorkState {
  const s1: Record<string, SheetStep1Config> = {};
  const s2: Record<string, SheetStep2Config> = {};
  const cols: Record<string, ColumnMappingRule[]> = {};
  const cf = new Map<string, CustomFieldDefDraft>();
  for (const sh of insp?.sheets ?? []) {
    s1[sh.name] = {
      profile: sh.suggestedProfile,
      headerRowIndex: sh.headerRowIndex,
      subHeaderRowIndex: sh.subHeaderRowIndex,
    };
    s2[sh.name] = {
      useColorRules: true,
      colorActions: Object.fromEntries(sh.colorPalette.map((c) => [c.hex, c.suggestedAction])),
      dividerText: '',
      dividerTargetStatus: sh.dividerMarkers[0]?.targetStatus ?? 'SUSPENDIDO_TEMPORAL',
    };
    cols[sh.name] = sh.columns;
    for (const c of sh.columns) {
      if (c.target.startsWith('custom:') && !cf.has(c.target.slice(7))) {
        const k = c.target.slice(7);
        cf.set(k, {
          fieldKey: k,
          label: c.customFieldLabel ?? k,
          fieldType: c.customFieldType ?? 'TEXT',
        });
      }
    }
  }
  return {
    inspection: insp,
    fileBase64,
    activeSheet: insp?.sheets[0]?.name ?? '',
    s1,
    s2,
    cols,
    customFields: Array.from(cf.values()),
    dryRun: null,
    dupDecisions: {},
    rucResolutions: {},
    dniFixes: {},
    receipt: null,
  };
}

/** Aplica reglas de hojas y mapeos de columnas desde una plantilla guardada. */
export function applyTemplateToWork(
  prev: WizardWorkState,
  tpl: ImportTemplateRecord,
): WizardWorkState {
  const s1 = { ...prev.s1 };
  const s2 = { ...prev.s2 };
  for (const [k, r] of Object.entries(tpl.sheetRules)) {
    if (s1[k]) s1[k] = { ...s1[k], profile: r.profile };
    if (s2[k] && r.useColorRules !== undefined)
      s2[k] = { ...s2[k], useColorRules: r.useColorRules };
  }
  return { ...prev, s1, s2, cols: { ...prev.cols, ...tpl.columnMappings } };
}

/** Genera el payload tipado para Dry-Run o Commit conservando decisiones del usuario. */
export function buildImportRunPayload(
  w: WizardWorkState,
  templateId: string | null,
): ImportDryRunInput {
  const insp = w.inspection!;
  return {
    fileName: insp.fileName,
    fileSha256: insp.fileSha256,
    fileBase64: w.fileBase64,
    templateId,
    sheetConfigs: insp.sheets.map((s) => {
      const st1 = w.s1[s.name];
      const st2 = w.s2[s.name];
      const extraText = st2?.dividerText.trim() ?? '';
      return {
        sheetName: s.name,
        profile: st1?.profile ?? s.suggestedProfile,
        useColorRules: st2?.useColorRules ?? true,
        headerRowIndex: st1?.headerRowIndex ?? s.headerRowIndex,
        subHeaderRowIndex: st1 !== undefined ? st1.subHeaderRowIndex : s.subHeaderRowIndex,
        colorActions: st2?.colorActions,
        extraDividerRule: extraText
          ? { text: extraText, targetStatus: st2?.dividerTargetStatus ?? 'SUSPENDIDO_TEMPORAL' }
          : null,
        columns: w.cols[s.name] ?? s.columns,
      };
    }),
    duplicateDecisions: w.dupDecisions,
    rucResolutions: w.rucResolutions,
    dniFixConfirmations: w.dniFixes,
  };
}

/** Actualiza el destino de una columna adjuntando metadata de campo dinámico si aplica. */
export function updateSheetColumnTarget(
  w: WizardWorkState,
  sheet: string,
  colIdx: number,
  target: ImpliedTargetField,
): WizardWorkState {
  const found = w.customFields.find((x) => `custom:${x.fieldKey}` === target);
  return {
    ...w,
    cols: {
      ...w.cols,
      [sheet]: (w.cols[sheet] ?? []).map((c) =>
        c.columnIndex === colIdx
          ? {
              ...c,
              target,
              ...(found ? { customFieldLabel: found.label, customFieldType: found.fieldType } : {}),
            }
          : c,
      ),
    },
  };
}

/** Registra un nuevo campo dinámico (custom_field_defs) sin duplicar clave. */
export function appendCustomFieldDraft(
  w: WizardWorkState,
  label: string,
  fieldType: CustomFieldType,
): WizardWorkState {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const fieldKey = /^[a-z]/.test(slug) ? slug : `c_${slug || Date.now()}`;
  if (w.customFields.some((x) => x.fieldKey === fieldKey)) return w;
  return { ...w, customFields: [...w.customFields, { fieldKey, label, fieldType }] };
}

/** Calcula bloqueantes vivos de Paso 4 combinando reporte Dry-Run y decisiones locales. */
export function computeStep4Blockers(w: WizardWorkState, isOffline: boolean) {
  const unresDups = w.dryRun
    ? w.dryRun.duplicateGroups.filter(
        (g) => !(w.dupDecisions[g.groupKey]?.action ?? g.resolvedAction),
      ).length
    : 0;
  const unresRucs = w.dryRun
    ? w.dryRun.pendingRucRows.filter((r) => {
        const res = w.rucResolutions[r.rowKey] ?? r.resolution;
        return !res || (res.action === 'FIX_RUC' && !isValidRucMod11(res.fixedRuc));
      }).length
    : 0;
  return {
    unresDups,
    unresRucs,
    canCommit: Boolean(w.dryRun) && unresDups === 0 && unresRucs === 0 && !isOffline,
  };
}

export function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i] ?? 0);
  return btoa(bin);
}

export function buildSaveTemplateInput(w: WizardWorkState, name: string, isDefault: boolean) {
  const insp = w.inspection!;
  return {
    name,
    sheetRules: Object.fromEntries(
      insp.sheets.map((s) => [
        s.name,
        {
          profile: w.s1[s.name]?.profile ?? s.suggestedProfile,
          useColorRules: w.s2[s.name]?.useColorRules ?? true,
        },
      ]),
    ),
    columnMappings: w.cols,
    isDefault,
  };
}

export interface ColumnCollisionGroup {
  target: ImpliedTargetField;
  targetLabel: string;
  columns: ColumnMappingRule[];
}

function getTargetDisplayLabel(
  target: ImpliedTargetField,
  customFields?: readonly CustomFieldDefDraft[],
): string {
  const staticHit = STATIC_MAPPING_OPTIONS.find(([val]) => val === target);
  if (staticHit) return staticHit[1];
  const customHit = customFields?.find((f) => `custom:${f.fieldKey}` === target);
  return customHit ? customHit.label : target;
}

/** Detecta colisiones de mapeo en una hoja excluyendo ignore y observations_overloaded. */
export function detectColumnTargetCollisions(
  columns: readonly ColumnMappingRule[],
  customFields?: readonly CustomFieldDefDraft[],
): ColumnCollisionGroup[] {
  const grouped = new Map<ImpliedTargetField, ColumnMappingRule[]>();
  for (const col of columns) {
    if (col.target === 'ignore' || col.target === 'observations_overloaded') continue;
    const list = grouped.get(col.target) ?? [];
    list.push(col);
    grouped.set(col.target, list);
  }
  const collisions: ColumnCollisionGroup[] = [];
  for (const [target, list] of grouped.entries()) {
    if (list.length >= 2) {
      collisions.push({
        target,
        targetLabel: getTargetDisplayLabel(target, customFields),
        columns: list,
      });
    }
  }
  return collisions;
}

export function detectWorkbookColumnCollisions(
  sheets: readonly SheetInspectionReport[],
  columnsBySheet: Record<string, ColumnMappingRule[]>,
  customFields?: readonly CustomFieldDefDraft[],
) {
  const bySheet: Record<string, ColumnCollisionGroup[]> = {};
  let totalCollisions = 0;
  for (const sh of sheets) {
    const groups = detectColumnTargetCollisions(
      columnsBySheet[sh.name] ?? sh.columns,
      customFields,
    );
    bySheet[sh.name] = groups;
    totalCollisions += groups.length;
  }
  return { bySheet, totalCollisions };
}

/** Lee y valida un archivo Excel arrastrado o elegido desde input local. */
export async function readDroppedExcelBase64(
  file: File,
): Promise<{ fileName: string; fileBase64: string } | { error: string }> {
  const validationErr = validateExcelDropFile(file);
  if (validationErr) return { error: validationErr };
  return { fileName: file.name, fileBase64: arrayBufferToBase64(await file.arrayBuffer()) };
}

export function hasPendingWizardDraftChanges(work: WizardWorkState, step: number): boolean {
  return (
    step >= 2 ||
    Boolean(work.dryRun) ||
    Object.keys(work.dupDecisions).length > 0 ||
    Object.keys(work.rucResolutions).length > 0
  );
}

export async function reinspectWorkbookHeader(
  reInspectFn: (arg: {
    fileName: string;
    fileBase64: string;
    headerOverrides: Record<string, { headerRowIndex: number; subHeaderRowIndex: number | null }>;
  }) => Promise<WorkbookInspectionResult>,
  work: WizardWorkState,
  sheetName: string,
  nextCfg: SheetStep1Config,
): Promise<WorkbookInspectionResult | null> {
  if (!work.inspection || !work.fileBase64) return null;
  const fresh = await reInspectFn({
    fileName: work.inspection.fileName,
    fileBase64: work.fileBase64,
    headerOverrides: buildWorkbookHeaderOverrides(work.inspection, work.s1, sheetName, nextCfg),
  });
  return fresh.sheets.length > 0 ? fresh : null;
}

/** Construye el mensaje de tranquilidad para Paso 1 cuando hojas y títulos fueron detectados sin alertas. */
export function buildStep1TranquilityBanner(sheets: readonly SheetInspectionReport[]): {
  ready: boolean;
  message: string;
} {
  const count = sheets.length;
  const hasAlert =
    count === 0 || sheets.some((s) => s.columns.length === 0 || s.headerRowIndex < 1);
  if (hasAlert) {
    return {
      ready: false,
      message:
        'Revisa en qué fila empiezan los títulos de tus columnas usando "Ajustar manualmente (opcional)".',
    };
  }
  const noun = count === 1 ? '1 hoja' : `${count} hojas`;
  return {
    ready: true,
    message: `Listo. Detectamos ${noun} y sus títulos automáticamente. Verifica que las empresas aparezcan debajo de la franja verde y continúa.`,
  };
}

/** Calcula el banner de tranquilidad para Paso 3 y el indicador Listo/Revisar por hoja. */
export function buildStep3StatusSummary(
  totalCollisions: number,
  sheetCollisionCount: number,
): {
  bannerReady: boolean;
  bannerMessage: string;
  sheetReady: boolean;
  sheetBadgeLabel: 'Listo' | 'Revisar';
} {
  const sheetReady = sheetCollisionCount === 0;
  const bannerReady = totalCollisions === 0;
  return {
    bannerReady,
    bannerMessage: bannerReady
      ? 'Todas tus columnas fueron reconocidas sin conflictos. Solo cambia una fila si deseas enviar esa columna a otro campo; si la asignación se ve bien, continúa.'
      : 'Detectamos columnas repetidas apuntando al mismo campo. Corrige las filas resaltadas en rojo para habilitar la revisión final.',
    sheetReady,
    sheetBadgeLabel: sheetReady ? 'Listo' : 'Revisar',
  };
}

export interface Step4SummaryModel {
  readyTotalCount: number;
  newClientsCount: number;
  updateClientsCount: number;
  unresolvedDuplicatesCount: number;
  duplicatesDetected: number;
  unresolvedRucsCount: number;
  pendingRucTotal: number;
  dniAlertsCount: number;
  formulaAlertsCount: number;
  autoCleanTotalCount: number;
  autoCleanItems: ReadonlyArray<{ label: string; count: number }>;
}

/** Resume las métricas del Dry-Run en 3 tarjetas limpias más detalle desplegable de limpieza automática. */
export function buildStep4SummaryModel(
  report: DryRunReport,
  unresolvedDuplicatesCount: number,
  unresolvedRucsCount: number,
): Step4SummaryModel {
  const m = report.metrics;
  const formulaAlertsCount = report.warnings.filter(
    (w) => w.code === 'FORMULA_ERROR_DISCARDED',
  ).length;
  const dniAlertsCount = report.warnings.filter(
    (w) => w.code === 'DNI_MISSING_LEADING_ZERO_7',
  ).length;
  const autoCleanItems = [
    { label: 'Comentarios rescatados', count: m.commentsRescued },
    { label: 'Espacios limpios', count: m.spacesTrimmed },
    { label: 'Fórmulas limpiadas', count: m.formulasHandled },
    { label: 'Dígitos de RUC corregidos', count: m.rucErrorsFixed },
  ];
  return {
    readyTotalCount: m.newClientsCount + m.updateClientsCount,
    newClientsCount: m.newClientsCount,
    updateClientsCount: m.updateClientsCount,
    unresolvedDuplicatesCount,
    duplicatesDetected: m.duplicatesDetected,
    unresolvedRucsCount,
    pendingRucTotal: report.pendingRucRows.length,
    dniAlertsCount,
    formulaAlertsCount,
    autoCleanTotalCount: m.commentsRescued + m.spacesTrimmed + m.formulasHandled + m.rucErrorsFixed,
    autoCleanItems,
  };
}

export const wizardErrText = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;
