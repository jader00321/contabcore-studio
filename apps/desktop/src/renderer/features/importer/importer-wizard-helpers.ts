import { VAULT_PORTAL_CODES, isValidRucMod11 } from '@contabcore/shared';
import { formatVaultPortalLabel } from '../../services/ui-labels';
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
  WorkbookInspectionResult,
} from './importer-ui-types';
import type { SheetStep1Config } from './Step1SheetsHeaders';
import type { SheetStep2Config } from './Step2ColorsDividers';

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
const EMPTY_COL_HEADER_RE = /^COL_\d+$/i;

/** Valida extension y tamano antes de leer bytes en Drag & Drop seguro bajo sandbox: true. */
export function validateExcelDropFile(file: Pick<File, 'name' | 'size'>): string | null {
  const lower = file.name.trim().toLowerCase();
  if (!ALLOWED_EXCEL_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return 'Formato no compatible. Arrastra o selecciona un libro Excel (.xlsx, .xlsm o .xls).';
  }
  if (file.size <= 0) {
    return 'El archivo seleccionado está vacío (0 bytes).';
  }
  if (file.size > MAX_EXCEL_DROP_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return `El archivo "${file.name}" (${sizeMb} MB) excede el límite permitido de 25 MB.`;
  }
  return null;
}

const normalizeUiHeader = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

function inferLocalTargetFromHeader(normHeader: string): {
  target: ImpliedTargetField;
  confidence: number;
} {
  if (/^COL_\d+$/.test(normHeader)) return { target: 'ignore', confidence: 0 };
  if (/(^|\b)RUC(\b|$)/.test(normHeader) && !/TRAMITE/.test(normHeader)) {
    return { target: 'ruc', confidence: 0.99 };
  }
  if (/DIGITO/.test(normHeader)) return { target: 'ultimo_digito_ignored', confidence: 0.95 };
  if (/RAZON SOCIAL|EMPRESA|CONTRIBUYENTE|APELLIDOS Y NOMBRES/.test(normHeader)) {
    return { target: 'razon_social', confidence: 0.96 };
  }
  if (/NOMBRE COMERCIAL/.test(normHeader)) return { target: 'nombre_comercial', confidence: 0.95 };
  if (/DNI/.test(normHeader)) return { target: 'dni_titular', confidence: 0.9 };
  if (/REGIMEN|RMT|RER|NRUS|RG/.test(normHeader)) return { target: 'regimen', confidence: 0.92 };
  if (/PLAME|T-?REGISTRO/.test(normHeader)) return { target: 'plame_mode', confidence: 0.92 };
  if (/SEN[SC]ICO/.test(normHeader)) {
    return {
      target: /USU|USER/.test(normHeader) ? 'vault:SENCICO:username' : 'vault:SENCICO:secret',
      confidence: 0.95,
    };
  }
  if (/SOL/.test(normHeader) && /CLAVE|CONTRASE|PASS|USU|USER/.test(normHeader)) {
    return {
      target: /USU|USER/.test(normHeader) ? 'vault:SUNAT_SOL:username' : 'vault:SUNAT_SOL:secret',
      confidence: 0.97,
    };
  }
  if (!normHeader.includes('>') && /CLAVE/.test(normHeader)) {
    return { target: 'vault:SUNAT_SOL:secret', confidence: 0.9 };
  }
  if (!normHeader.includes('>') && /USUARIO/.test(normHeader)) {
    return { target: 'vault:SUNAT_SOL:username', confidence: 0.9 };
  }
  if (/DETRACC|BN/.test(normHeader)) {
    return {
      target: /USU|USER|CTA/.test(normHeader)
        ? 'vault:DETRACCIONES_BN:username'
        : 'vault:DETRACCIONES_BN:secret',
      confidence: 0.9,
    };
  }
  if (/AFP/.test(normHeader)) {
    return {
      target: /USU|USER/.test(normHeader) ? 'vault:AFPNET:username' : 'vault:AFPNET:secret',
      confidence: 0.95,
    };
  }
  if (/OBSERVA|NOTA|COMENT|DETALLE/.test(normHeader)) {
    return { target: 'observations_overloaded', confidence: 0.88 };
  }
  if (/CEL|TEL/.test(normHeader)) return { target: 'telefono', confidence: 0.88 };
  if (/DIR/.test(normHeader)) return { target: 'direccion', confidence: 0.85 };
  return { target: 'ignore', confidence: 0.25 };
}

/** Recalcula al instante cabeceras y muestras desde previewRows al mover Cabecera / Fusión 2 niveles. */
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
    const rule: ColumnMappingRule = {
      columnIndex: c,
      rawHeader,
      normalizedHeader,
      target: inferred.target,
      confidence: inferred.confidence,
      sampleValue: rawSample
        ? inferred.target.endsWith(':secret') ||
          /(CLAVE|PASS|CONTRASE[NÑ]A|SECRETO)/i.test(normalizedHeader)
          ? '••••••'
          : rawSample
        : null,
      ...(prev?.target === inferred.target && prev.customFieldLabel
        ? { customFieldLabel: prev.customFieldLabel, customFieldType: prev.customFieldType }
        : {}),
    };
    result.push(rule);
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
  const headerChanged = patch.headerRowIndex !== undefined || patch.subHeaderRowIndex !== undefined;
  if (!headerChanged) return { ...prev, s1: nextS1 };
  const sh = prev.inspection?.sheets.find((s) => s.name === sheetName);
  if (!sh) return { ...prev, s1: nextS1 };
  const recomputedCols = recomputeSheetHeadersFromPreview(
    sh,
    prev.cols[sheetName] ?? sh.columns,
    nextCfg.headerRowIndex,
    nextCfg.subHeaderRowIndex,
  );
  return { ...prev, s1: nextS1, cols: { ...prev.cols, [sheetName]: recomputedCols } };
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

/** Construye el estado inicial del Wizard a partir de una inspeccion de libro Excel. */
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
    if (s2[k] && r.useColorRules !== undefined) {
      s2[k] = { ...s2[k], useColorRules: r.useColorRules };
    }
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

/** Actualiza el destino de una columna adjuntando metadata de campo dinamico si aplica. */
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

/** Registra un nuevo campo dinamico (custom_field_defs) sin duplicar clave. */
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

export const STATIC_MAPPING_OPTIONS: Array<[string, string]> = [
  ...'ruc:RUC|razon_social:Razón Social|nombre_comercial:Nombre Comercial|dni_titular:DNI Titular|regimen:Régimen|plame_mode:PLAME|estado_raw:Estado|observations_overloaded:Observaciones / Etiquetas|telefono:Teléfono|direccion:Dirección|fecha_inicio:Fecha Inicio|cuentas_bancarias:Cuentas Bancarias|ultimo_digito_ignored:Último Dígito SUNAT|ignore:Ignorar'
    .split('|')
    .map((s) => s.split(':') as [string, string]),
  ...VAULT_PORTAL_CODES.flatMap((v): Array<[string, string]> => [
    [`vault:${v}:username`, `${formatVaultPortalLabel(v)} — Usuario`],
    [`vault:${v}:secret`, `${formatVaultPortalLabel(v)} — Clave`],
  ]),
];

export interface ColumnCollisionGroup {
  target: ImpliedTargetField;
  targetLabel: string;
  columns: ColumnMappingRule[];
}

export function isSecretColumnRule(c: ColumnMappingRule): boolean {
  if (c.target.endsWith(':secret')) return true;
  if (c.target !== 'ignore' && !c.target.startsWith('custom:')) return false;
  return /(CLAVE|PASS|CONTRASE[NÑ]A|SECRETO)/i.test(c.normalizedHeader);
}

export function getMaskedColumnSample(s: SheetInspectionReport, c: ColumnMappingRule): string {
  const raw =
    c.sampleValue !== undefined
      ? (c.sampleValue?.trim() ?? '')
      : (s.previewRows
          .find((r) => r.rowNumber >= s.dataStartRow && r.values[c.columnIndex - 1]?.trim())
          ?.values[c.columnIndex - 1]?.trim() ?? '');
  if (!raw) return '(Sin muestra)';
  return isSecretColumnRule(c) || raw === '******' || raw === '••••••' ? '••••••' : raw;
}

export function isEmptyAutoColumn(s: SheetInspectionReport, c: ColumnMappingRule): boolean {
  return (
    c.target === 'ignore' &&
    EMPTY_COL_HEADER_RE.test(c.rawHeader.trim()) &&
    getMaskedColumnSample(s, c) === '(Sin muestra)'
  );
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

/** Detecta colisiones de mapeo en pestanas activas excluyendo ignore y observations_overloaded. */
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
