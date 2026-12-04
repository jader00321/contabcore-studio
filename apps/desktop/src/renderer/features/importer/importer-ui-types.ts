import type {
  ClientLifecycleStatus,
  PlameMode,
  TaxRegime,
  VaultPortalCode,
} from '@contabcore/shared';

export type SheetProfile =
  'PRINCIPAL_ACTIVOS_BAJA' | 'EN_TRAMITE' | 'RTA_4TA' | 'ESTUDIO_EXTERNO' | 'IGNORAR';
export type FillColorFamily =
  'YELLOW' | 'RED' | 'GREEN' | 'BLUE' | 'ORANGE' | 'GRAY' | 'NONE' | 'OTHER';
export type CustomFieldType = 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT';
export type ColorRuleAction =
  'ACTIVO' | 'EN_TRAMITE' | 'SUSPENDIDO_TEMPORAL' | 'IGNORAR_SEPARADOR' | 'NONE';
export type DividerTargetStatus = 'SUSPENDIDO_TEMPORAL' | 'BAJA_DEFINITIVA' | 'BAJA_OFICIO';
export interface SheetStep1Config {
  profile: SheetProfile;
  headerRowIndex: number;
  subHeaderRowIndex: number | null;
}
export interface SheetStep2Config {
  useColorRules: boolean;
  colorActions: Record<string, ColorRuleAction>;
  dividerText: string;
  dividerTargetStatus: DividerTargetStatus;
}
export type ImpliedTargetField =
  | 'ruc'
  | 'ultimo_digito_ignored'
  | 'razon_social'
  | 'nombre_comercial'
  | 'dni_titular'
  | 'regimen'
  | 'plame_mode'
  | 'sire_afecto'
  | 'acreditacion_mype_fecha'
  | 'pdt_710_estado'
  | 'renta_anual_monto'
  | 'beneficiario_final'
  | 'fraccionamiento_info'
  | 'es_prico'
  | 'estado_raw'
  | 'observations_overloaded'
  | 'telefono'
  | 'direccion'
  | 'fecha_inicio'
  | 'cuentas_bancarias'
  | 'ignore'
  | `vault:${VaultPortalCode}:${'username' | 'secret'}`
  | `custom:${string}`;
export type DuplicateAction =
  | 'CONSERVAR_A'
  | 'CONSERVAR_B'
  | 'FUSIONAR_INTELIGENTE'
  | 'UPSERT_ACTUALIZAR_EXISTENTE'
  | 'OMITIR_AMBAS';
export interface ColumnMappingRule {
  columnIndex: number;
  columnLetter?: string;
  rawHeader: string;
  normalizedHeader: string;
  target: ImpliedTargetField;
  confidence: number;
  sampleValue?: string | null;
  customFieldLabel?: string;
  customFieldType?: CustomFieldType;
}
export interface SheetInspectionReport {
  name: string;
  index: number;
  visibility: 'visible' | 'hidden' | 'veryHidden';
  suggestedProfile: SheetProfile;
  headerRowIndex: number;
  subHeaderRowIndex: number | null;
  dataStartRow: number;
  totalRows: number;
  dataRowCount?: number;
  previewRows: Array<{
    rowNumber: number;
    values: string[];
    fillHex: string | null;
    fillFamily: FillColorFamily;
    isSubHeaderRow?: boolean;
  }>;
  columns: ColumnMappingRule[];
  colorPalette: Array<{
    hex: string;
    family: FillColorFamily;
    rowCount: number;
    suggestedAction: ColorRuleAction;
    sampleNames?: string[];
  }>;
  redSeparatorRows: number[];
  digitSeparatorRows: number[];
  repeatedHeaderRows?: number[];
  titleOnlySeparatorRows?: number[];
  dividerMarkers: Array<{ rowNumber: number; text: string; targetStatus: DividerTargetStatus }>;
}
export interface WorkbookInspectionResult {
  fileName: string;
  fileSha256: string;
  format: 'XLSX';
  sheetCount: number;
  sheets: SheetInspectionReport[];
}
export interface LegacyXlsNoticePayload {
  error: 'LEGACY_XLS_DETECTED';
  fileName: string;
  message: string;
  conversionGuide: readonly string[];
  libreOfficeAvailable?: boolean;
}
export type SelectAndInspectExcelResult =
  | { status: 'INSPECTED'; fileBase64?: string; inspection: WorkbookInspectionResult }
  | { status: 'LEGACY_XLS_DETECTED'; legacy: LegacyXlsNoticePayload }
  | { status: 'CANCELLED' };
export interface HeaderOverrideSpec {
  headerRowIndex: number;
  subHeaderRowIndex: number | null;
}
export interface ExtraDividerRule {
  text: string;
  targetStatus: DividerTargetStatus;
}
export interface SheetOverrideConfig {
  sheetName: string;
  profile?: SheetProfile;
  useColorRules?: boolean;
  headerRowIndex?: number;
  subHeaderRowIndex?: number | null;
  colorActions?: Record<string, ColorRuleAction>;
  extraDividerRule?: ExtraDividerRule | null;
  columns?: ColumnMappingRule[];
}
export interface SanitizerWarning {
  code:
    | 'FORMULA_ERROR_DISCARDED'
    | 'ULTIMO_DIGITO_MISMATCH_FIXED'
    | 'DNI_MISSING_LEADING_ZERO_7'
    | 'SPACES_TRIMMED'
    | 'RUC_MISSING_OR_INVALID';
  sheet: string;
  rowNumber: number;
  cell?: string;
  field?: string;
  suggestedValue?: string;
  detail: string;
}
export interface DuplicateResolutionDecision {
  action: DuplicateAction;
  mergeMode?: 'FILL_EMPTY' | 'OVERWRITE_SELECTED' | 'OVERWRITE_ALL';
  overwriteFields?: string[];
}
export type RucPendingResolution =
  { action: 'FIX_RUC'; fixedRuc: string } | { action: 'IMPORT_AS_EN_TRAMITE' } | { action: 'SKIP' };
export interface DuplicateSideBySideRecord {
  originLabel: string;
  fillHex?: string | null;
  fillFamily?: FillColorFamily | null;
  razonSocial: string;
  lifecycleStatus: ClientLifecycleStatus;
  posibleRetorno: boolean;
  regimen: TaxRegime;
  plameMode: PlameMode;
  esPrico: boolean;
  sireAfecto: boolean;
  dniTitular: string | null;
  telefono: string | null;
  direccion: string | null;
  vaultSummary: string[];
  tags: string[];
  notesCount: number;
}
export interface DuplicateGroupReport {
  groupKey: string;
  ruc: string;
  sourceKind: 'INTRA_FILE' | 'EXISTING_DB' | 'BOTH';
  occurrenceCount: number;
  sideA: DuplicateSideBySideRecord;
  sideB: DuplicateSideBySideRecord;
  diffFields: Array<{ field: string; label: string; valueA: string | null; valueB: string | null }>;
  recommendedAction: DuplicateAction;
  resolvedAction: DuplicateAction | null;
}
export interface PendingRucRowReport {
  rowKey: string;
  sheetName: string;
  rowNumber: number;
  razonSocial: string;
  rowSnippet?: string | null;
  sourceSheet: 'PRINCIPAL' | 'EN_TRAMITE' | 'RTA_4TA' | 'OTRO_ESTUDIO';
  reason: 'MISSING' | 'INVALID_MOD11';
  rawRucValue?: string | null;
  resolution: RucPendingResolution | null;
}
export interface OmittedTitleSeparatorItem {
  sheetName: string;
  rowNumber: number;
  text: string;
}
export interface ImportSanitizerCounters {
  commentsRescued: number;
  spacesTrimmed: number;
  formulasHandled: number;
  rucErrorsFixed: number;
  rowsWithoutRuc: number;
}
export interface DryRunReport {
  canCommit: boolean;
  metrics: ImportSanitizerCounters & {
    totalRowsRead: number;
    dniSevenDigitAlerts: number;
    newClientsCount: number;
    updateClientsCount: number;
    skippedCount: number;
    duplicatesDetected: number;
    duplicatesResolved: number;
    unresolvedDuplicatesCount: number;
    unresolvedRucsCount: number;
  };
  duplicateGroups: DuplicateGroupReport[];
  pendingRucRows: PendingRucRowReport[];
  warnings: SanitizerWarning[];
  omittedTitleSeparators?: OmittedTitleSeparatorItem[];
}
export interface ImportDryRunInput {
  fileName: string;
  fileSha256?: string;
  fileBase64?: string;
  templateId?: string | null;
  sheetConfigs?: SheetOverrideConfig[];
  duplicateDecisions?: Record<string, DuplicateResolutionDecision>;
  rucResolutions?: Record<string, RucPendingResolution>;
  dniFixConfirmations?: Record<string, boolean>;
}
export interface CommitImportReceipt extends ImportSanitizerCounters {
  batchId: string;
  preImportBackupId: string;
  preImportBackupPath: string;
  createdCount: number;
  updatedCount: number;
  duplicatesResolved: number;
}
export interface ImportTemplateRecord {
  id: string;
  name: string;
  description: string | null;
  sheetRules: Record<string, { profile: SheetProfile; useColorRules?: boolean }>;
  columnMappings: Record<string, ColumnMappingRule[]>;
  isDefault: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}
export type SaveImportTemplateInput = Pick<
  ImportTemplateRecord,
  'name' | 'sheetRules' | 'columnMappings'
> & { description?: string | null; isDefault?: boolean };
export interface CustomFieldDefDraft {
  fieldKey: string;
  label: string;
  fieldType: CustomFieldType;
}
