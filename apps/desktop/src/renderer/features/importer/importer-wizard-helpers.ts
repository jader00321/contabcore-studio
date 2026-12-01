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
      dividerText: sh.dividerMarkers[0]?.text ?? 'CLIENTES DE BAJA O SUSPENSION',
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
    sheetConfigs: insp.sheets.map((s) => ({
      sheetName: s.name,
      profile: w.s1[s.name]?.profile ?? s.suggestedProfile,
      useColorRules: w.s2[s.name]?.useColorRules ?? true,
      columns: w.cols[s.name] ?? s.columns,
    })),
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

export function getMaskedColumnSample(s: SheetInspectionReport, c: ColumnMappingRule): string {
  const sec =
    c.target.endsWith(':secret') || /CLAVE|PASS|CONTRASENA|SECRETO/i.test(c.normalizedHeader);
  const raw =
    s.previewRows
      .find((r) => r.rowNumber >= s.dataStartRow && r.values[c.columnIndex - 1]?.trim())
      ?.values[c.columnIndex - 1]?.trim() ?? '';
  return !raw ? '(Sin muestra)' : sec ? '******' : raw;
}
