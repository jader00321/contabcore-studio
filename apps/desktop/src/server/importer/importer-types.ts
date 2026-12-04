import type {
  ClientLifecycleStatus,
  PlameMode,
  TaxRegime,
  VaultPortalCode,
} from '@contabcore/shared';

export type ExcelBinaryFormat = 'XLSX' | 'LEGACY_XLS' | 'UNKNOWN';
export type SheetProfile =
  'PRINCIPAL_ACTIVOS_BAJA' | 'EN_TRAMITE' | 'RTA_4TA' | 'ESTUDIO_EXTERNO' | 'IGNORAR';
export type FillColorFamily =
  'YELLOW' | 'RED' | 'GREEN' | 'BLUE' | 'ORANGE' | 'GRAY' | 'NONE' | 'OTHER';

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

export interface ColumnMappingRule {
  columnIndex: number;
  columnLetter?: string;
  rawHeader: string;
  normalizedHeader: string;
  target: ImpliedTargetField;
  confidence: number;
  sampleValue?: string | null;
  customFieldLabel?: string;
  customFieldType?: 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT';
}

export interface ColorRuleSummary {
  hex: string;
  family: FillColorFamily;
  rowCount: number;
  suggestedAction: 'ACTIVO' | 'EN_TRAMITE' | 'SUSPENDIDO_TEMPORAL' | 'IGNORAR_SEPARADOR' | 'NONE';
  sampleNames?: string[];
}

export interface DividerMarkerSummary {
  rowNumber: number;
  text: string;
  targetStatus: Extract<
    ClientLifecycleStatus,
    'SUSPENDIDO_TEMPORAL' | 'BAJA_DEFINITIVA' | 'BAJA_OFICIO'
  >;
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
  colorPalette: ColorRuleSummary[];
  redSeparatorRows: number[];
  digitSeparatorRows: number[];
  repeatedHeaderRows?: number[];
  titleOnlySeparatorRows?: number[];
  dividerMarkers: DividerMarkerSummary[];
}

export interface WorkbookInspectionResult {
  fileName: string;
  fileSha256: string;
  format: 'XLSX';
  sheetCount: number;
  sheets: SheetInspectionReport[];
}

export interface HeaderOverrideSpec {
  headerRowIndex: number;
  subHeaderRowIndex: number | null;
}

export interface ExtraDividerRule {
  text: string;
  targetStatus: DividerMarkerSummary['targetStatus'];
}

export interface SheetOverrideConfig {
  sheetName: string;
  profile?: SheetProfile;
  useColorRules?: boolean;
  headerRowIndex?: number;
  subHeaderRowIndex?: number | null;
  colorActions?: Record<string, ColorRuleSummary['suggestedAction']>;
  extraDividerRule?: ExtraDividerRule | null;
  columns?: ColumnMappingRule[];
}

export interface SanitizedVaultSecretItem {
  portalCode: VaultPortalCode;
  label: string;
  usernamePlain: string | null;
  plaintextSecret: string;
}

export interface RescuedNoteItem {
  noteType: 'EXCEL_COMMENT' | 'OPERATIONAL';
  originSheet: string | null;
  originCell: string | null;
  content: string;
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

export interface SanitizedImportRow {
  rowKey: string;
  sheetName: string;
  rowNumber: number;
  sourceSheet: 'PRINCIPAL' | 'EN_TRAMITE' | 'RTA_4TA' | 'OTRO_ESTUDIO';
  ruc: string | null;
  rawRucValue?: string | null;
  rucStatus: 'VALID' | 'MISSING' | 'INVALID_MOD11';
  razonSocial: string;
  rowSnippet?: string | null;
  nombreComercial: string | null;
  dniTitular: string | null;
  dni7DigitAlert: boolean;
  lifecycleStatus: ClientLifecycleStatus;
  posibleRetorno: boolean;
  regimen: TaxRegime;
  plameMode: PlameMode;
  sireAfecto: boolean;
  sireAfectoDesde: string | null;
  acreditacionMypeFecha: string | null;
  pdt710Estado: 'NO_APLICA' | 'PENDIENTE' | 'PRESENTADO' | 'EXONERADO';
  rentaAnualMonto: number | null;
  beneficiarioFinal: boolean;
  fraccionamientoInfo: string | null;
  esPrico: boolean;
  direccion: string | null;
  telefono: string | null;
  fechaInicio: string | null;
  cuentasBancarias: string | null;
  fillHex: string | null;
  tags: string[];
  notes: RescuedNoteItem[];
  vaultItems: SanitizedVaultSecretItem[];
  customValues: Array<{
    fieldKey: string;
    label: string;
    fieldType: 'TEXT' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'SELECT';
    valueText: string;
  }>;
  warnings: SanitizerWarning[];
}

export interface SanitizerMetrics {
  totalRowsRead: number;
  commentsRescued: number;
  spacesTrimmed: number;
  formulasHandled: number;
  rucErrorsFixed: number;
  rowsWithoutRuc: number;
  dniSevenDigitAlerts: number;
}

export interface OmittedTitleSeparatorItem {
  sheetName: string;
  rowNumber: number;
  text: string;
}

export interface ForensicSanitizationResult {
  rows: SanitizedImportRow[];
  metrics: SanitizerMetrics;
  warnings: SanitizerWarning[];
  omittedTitleSeparators?: OmittedTitleSeparatorItem[];
}

export type DuplicateAction =
  | 'CONSERVAR_A'
  | 'CONSERVAR_B'
  | 'FUSIONAR_INTELIGENTE'
  | 'UPSERT_ACTUALIZAR_EXISTENTE'
  | 'OMITIR_AMBAS';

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

export interface DuplicateDiffField {
  field: string;
  label: string;
  valueA: string | null;
  valueB: string | null;
}

export interface DuplicateGroupReport {
  groupKey: string;
  ruc: string;
  sourceKind: 'INTRA_FILE' | 'EXISTING_DB' | 'BOTH';
  occurrenceCount: number;
  sideA: DuplicateSideBySideRecord;
  sideB: DuplicateSideBySideRecord;
  diffFields: DuplicateDiffField[];
  recommendedAction: DuplicateAction;
  resolvedAction: DuplicateAction | null;
}

export interface PendingRucRowReport {
  rowKey: string;
  sheetName: string;
  rowNumber: number;
  razonSocial: string;
  rowSnippet?: string | null;
  sourceSheet: SanitizedImportRow['sourceSheet'];
  reason: 'MISSING' | 'INVALID_MOD11';
  rawRucValue?: string | null;
  resolution: RucPendingResolution | null;
}

export interface ResolvedClientOperation {
  kind: 'INSERT' | 'UPSERT';
  existingClientId?: string;
  previousLifecycleStatus?: ClientLifecycleStatus;
  mergeMode?: 'FILL_EMPTY' | 'OVERWRITE_SELECTED' | 'OVERWRITE_ALL';
  existingOverwriteFields?: string[];
  row: SanitizedImportRow;
}

export interface DryRunReport {
  canCommit: boolean;
  metrics: SanitizerMetrics & {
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

export interface DryRunPlanResult {
  report: DryRunReport;
  operations: ResolvedClientOperation[];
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
