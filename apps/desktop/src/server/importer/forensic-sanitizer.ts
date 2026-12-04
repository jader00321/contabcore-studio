import {
  deriveUltimoDigito,
  inspectDni,
  isValidRucMod11,
  sanitizeInvisibleSpaces,
  type ClientLifecycleStatus,
  type VaultPortalCode,
} from '@contabcore/shared';
import ExcelJS from 'exceljs';
import { remapColumnsForSubTable } from './column-mapper';
import {
  detectDividerMarker,
  formatSafeExcelDate,
  getRowDominantFill,
  isDigitSeparatorRow,
  normalizeHeaderText,
  readCellTextRaw,
} from './importer-colors';
import type {
  ForensicSanitizationResult,
  OmittedTitleSeparatorItem,
  RescuedNoteItem,
  SanitizedImportRow,
  SanitizedVaultSecretItem,
  SanitizerMetrics,
  SanitizerWarning,
  SheetOverrideConfig,
  SheetProfile,
  WorkbookInspectionResult,
} from './importer-types';
import {
  applyDirectTaxSummaryToken,
  normalizeRegimen,
  parseOverloadedObservations,
  type DirectTaxSummaryAccumulator,
} from './observation-tokenizer';
import { buildSafeRowSnippet, isExcludedSecretColumnForSnippet } from './row-snippet-builder';
import {
  detectRepeatedSubHeaderAtRow,
  isMergedSlaveCell,
  isTitleOnlySeparatorRow,
} from './subtable-header-detector';

export * from './observation-tokenizer';

const EXCEL_ERR_TOKENS = new Set([
  '#REF!',
  '#VALUE!',
  '#NAME?',
  '#N/A',
  '#DIV/0!',
  '#NULL!',
  '#NUM!',
]);

function cleanControlSpaces(raw: string): { value: string; changed: boolean } {
  const stripped = sanitizeInvisibleSpaces(raw.replace(/[\t\r\n]+/g, ' '));
  return { value: stripped, changed: stripped !== raw };
}

function extractNoteText(note: string | ExcelJS.Comment | undefined): string | null {
  if (!note) return null;
  const raw =
    typeof note === 'string'
      ? note
      : Array.isArray(note.texts)
        ? note.texts.map((t) => t.text ?? '').join('')
        : '';
  const cleaned = sanitizeInvisibleSpaces(raw)
    .replace(/^(Note:|Comentario:)\s*/i, '')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

function unwrapCell(cell: ExcelJS.Cell): {
  raw: string;
  hadFormula: boolean;
  formulaError: string | null;
} {
  const v = cell.value;
  if (v === null || v === undefined) return { raw: '', hadFormula: false, formulaError: null };
  if (typeof v === 'string') {
    const trimmed = v.trim();
    return EXCEL_ERR_TOKENS.has(trimmed.toUpperCase())
      ? { raw: '', hadFormula: true, formulaError: trimmed.toUpperCase() }
      : { raw: v, hadFormula: false, formulaError: null };
  }
  if (typeof v === 'number' || typeof v === 'boolean')
    return { raw: String(v), hadFormula: false, formulaError: null };
  if (v instanceof Date)
    return { raw: formatSafeExcelDate(v), hadFormula: false, formulaError: null };
  if (typeof v === 'object') {
    if ('error' in v) return { raw: '', hadFormula: true, formulaError: String(v.error) };
    if ('formula' in v || 'sharedFormula' in v || cell.type === ExcelJS.ValueType.Formula) {
      const r = 'result' in v ? v.result : undefined;
      if (r === null || r === undefined) return { raw: '', hadFormula: true, formulaError: null };
      if (typeof r === 'object' && 'error' in r)
        return { raw: '', hadFormula: true, formulaError: String(r.error) };
      if (r instanceof Date)
        return { raw: formatSafeExcelDate(r), hadFormula: true, formulaError: null };
      const str = String(r);
      return EXCEL_ERR_TOKENS.has(str.trim().toUpperCase())
        ? { raw: '', hadFormula: true, formulaError: str.trim().toUpperCase() }
        : { raw: str, hadFormula: true, formulaError: null };
    }
    if ('richText' in v && Array.isArray(v.richText)) {
      return {
        raw: v.richText.map((x) => x.text ?? '').join(''),
        hadFormula: false,
        formulaError: null,
      };
    }
    if ('text' in v && typeof v.text === 'string')
      return { raw: v.text, hadFormula: false, formulaError: null };
  }
  return { raw: '', hadFormula: false, formulaError: null };
}

function mapSourceSheet(profile: SheetProfile): SanitizedImportRow['sourceSheet'] {
  if (profile === 'EN_TRAMITE') return 'EN_TRAMITE';
  if (profile === 'RTA_4TA') return 'RTA_4TA';
  if (profile === 'ESTUDIO_EXTERNO') return 'OTRO_ESTUDIO';
  return 'PRINCIPAL';
}

const DIRECT_TAX_TARGETS = new Set([
  'fecha_inicio',
  'sire_afecto',
  'acreditacion_mype_fecha',
  'pdt_710_estado',
  'renta_anual_monto',
  'beneficiario_final',
  'fraccionamiento_info',
  'es_prico',
]);

/** Aplica el saneamiento forense completo de DOC-04 §8 (los 7 defectos) sobre las hojas configuradas. */
export function runForensicSanitization(
  workbook: ExcelJS.Workbook,
  inspection: WorkbookInspectionResult,
  options?: { sheetConfigs?: SheetOverrideConfig[]; dniFixConfirmations?: Record<string, boolean> },
): ForensicSanitizationResult {
  const cfgMap = new Map((options?.sheetConfigs ?? []).map((c) => [c.sheetName, c]));
  const dniFixes = options?.dniFixConfirmations ?? {};
  const rows: SanitizedImportRow[] = [];
  const allWarnings: SanitizerWarning[] = [];
  const omittedTitleSeparators: OmittedTitleSeparatorItem[] = [];
  const metrics: SanitizerMetrics = {
    totalRowsRead: 0,
    commentsRescued: 0,
    spacesTrimmed: 0,
    formulasHandled: 0,
    rucErrorsFixed: 0,
    rowsWithoutRuc: 0,
    dniSevenDigitAlerts: 0,
  };

  for (const sheetMeta of inspection.sheets) {
    const cfg = cfgMap.get(sheetMeta.name);
    const profile = cfg?.profile ?? sheetMeta.suggestedProfile;
    if (profile === 'IGNORAR') continue;
    const ws = workbook.getWorksheet(sheetMeta.name);
    if (!ws) continue;

    const useColors = cfg?.useColorRules ?? true;
    const baseCols = cfg?.columns ?? sheetMeta.columns;
    let activeCols = baseCols;
    let hybridFallbackSecretCols: number[] = [];
    const maxCol = Math.max(ws.columnCount || 0, baseCols.length, 1);
    const effectiveDataStartRow =
      cfg?.headerRowIndex !== undefined
        ? (cfg.subHeaderRowIndex ?? cfg.headerRowIndex) + 1
        : sheetMeta.dataStartRow;
    const extraDividerNeedle = cfg?.extraDividerRule?.text
      ? normalizeHeaderText(cfg.extraDividerRule.text)
      : '';
    let blockStatus: ClientLifecycleStatus | null = null;
    let isolatedBajaStatus: ClientLifecycleStatus | null = null;

    for (let r = effectiveDataStartRow; r <= ws.rowCount; r++) {
      const subHdr = detectRepeatedSubHeaderAtRow(ws, r, maxCol);
      if (subHdr) {
        const remapped = remapColumnsForSubTable(
          ws,
          subHdr.headers,
          r + subHdr.consumedRows,
          baseCols,
        );
        activeCols = remapped.cols;
        hybridFallbackSecretCols = remapped.hybridFallbackSecretCols;
        isolatedBajaStatus = null;
        r += subHdr.consumedRows - 1;
        continue;
      }

      const row = ws.getRow(r);
      const fill = getRowDominantFill(row, maxCol);
      const marker = detectDividerMarker(row, maxCol);
      if (marker) {
        blockStatus = marker.targetStatus;
        isolatedBajaStatus = null;
        continue;
      }
      if (extraDividerNeedle && cfg?.extraDividerRule) {
        const joinedRowText = Array.from({ length: maxCol }, (_, idx) =>
          normalizeHeaderText(readCellTextRaw(row.getCell(idx + 1))),
        )
          .filter(Boolean)
          .join(' ');
        if (
          joinedRowText &&
          !/\b\d{11}\b/.test(joinedRowText) &&
          joinedRowText.includes(extraDividerNeedle)
        ) {
          blockStatus = cfg.extraDividerRule.targetStatus;
          isolatedBajaStatus = null;
          continue;
        }
      }
      const colorAction = useColors && fill.hex ? cfg?.colorActions?.[fill.hex] : undefined;
      if (colorAction === 'IGNORAR_SEPARADOR') continue;
      if (
        (useColors && colorAction === undefined && fill.family === 'RED') ||
        isDigitSeparatorRow(row, maxCol)
      )
        continue;

      const rowWarnings: SanitizerWarning[] = [];
      const rowNotes: RescuedNoteItem[] = [];
      const vaultAcc = new Map<
        VaultPortalCode,
        { label: string; user: string | null; secret: string | null }
      >();
      const customValues: SanitizedImportRow['customValues'] = [];
      const obsChunks: string[] = [];
      const safeCellSnippets: string[] = [];

      let rucRaw = '';
      let manualDigitRaw = '';
      let razonSocial = '';
      let nombreComercial: string | null = null;
      let dniTitularRaw = '';
      let regimenRaw = '';
      let plameRaw = '';
      let telefono: string | null = null;
      let direccion: string | null = null;
      let cuentasBancarias: string | null = null;
      const summaryAcc: DirectTaxSummaryAccumulator = {
        fechaInicio: null,
        sireAfecto: false,
        sireDesde: null,
        mypeFecha: null,
        pdt710: null,
        rentaAnual: null,
        beneficiarioFinal: false,
        fracc: null,
        esPrico: false,
      };
      let hybridSecretFallback: string | null = null;
      let hasAnyContent = false;

      for (let c = 1; c <= maxCol; c++) {
        const cell = row.getCell(c);
        const noteTxt = extractNoteText(cell.note);
        if (noteTxt) {
          metrics.commentsRescued++;
          rowNotes.push({
            noteType: 'EXCEL_COMMENT',
            originSheet: ws.name,
            originCell: cell.address,
            content: noteTxt,
          });
          hasAnyContent = true;
        }
        const unwrapped = unwrapCell(cell);
        if (unwrapped.hadFormula) metrics.formulasHandled++;
        if (unwrapped.formulaError) {
          rowWarnings.push({
            code: 'FORMULA_ERROR_DISCARDED',
            sheet: ws.name,
            rowNumber: r,
            cell: cell.address,
            detail: `Error de fórmula ${unwrapped.formulaError} descartado en ${ws.name}!${cell.address}`,
          });
        }
        if (isMergedSlaveCell(cell, r, c)) continue;
        const rule = activeCols.find((m) => m.columnIndex === c);
        if (!rule || rule.target === 'ignore') {
          if (hybridFallbackSecretCols.includes(c) && unwrapped.raw) {
            const candidate = cleanControlSpaces(unwrapped.raw).value;
            if (candidate) hybridSecretFallback = hybridSecretFallback ?? candidate;
          } else if (rule && unwrapped.raw && !isExcludedSecretColumnForSnippet(rule)) {
            const candidate = cleanControlSpaces(unwrapped.raw).value;
            if (candidate && candidate !== '-') safeCellSnippets.push(candidate);
          }
          continue;
        }
        if (!unwrapped.raw) continue;
        hasAnyContent = true;

        const cleaned = cleanControlSpaces(unwrapped.raw);
        if (cleaned.changed) {
          metrics.spacesTrimmed++;
          rowWarnings.push({
            code: 'SPACES_TRIMMED',
            sheet: ws.name,
            rowNumber: r,
            cell: cell.address,
            field: rule.target,
            detail: 'Espacios invisibles saneados',
          });
        }
        const val = cleaned.value;
        if (!val) continue;
        if (
          rule.target !== 'ruc' &&
          rule.target !== 'ultimo_digito_ignored' &&
          rule.target !== 'razon_social' &&
          !isExcludedSecretColumnForSnippet(rule) &&
          !hybridFallbackSecretCols.includes(c)
        ) {
          safeCellSnippets.push(val);
        }

        if (rule.target === 'ruc') rucRaw = val.replace(/\s+/g, '');
        else if (rule.target === 'ultimo_digito_ignored') manualDigitRaw = val;
        else if (rule.target === 'razon_social') razonSocial = val;
        else if (rule.target === 'nombre_comercial') nombreComercial = val;
        else if (rule.target === 'dni_titular') dniTitularRaw = val.replace(/\s+/g, '');
        else if (rule.target === 'regimen') regimenRaw = val;
        else if (rule.target === 'plame_mode') plameRaw = val;
        else if (rule.target === 'telefono') telefono = val;
        else if (rule.target === 'direccion') direccion = val;
        else if (rule.target === 'cuentas_bancarias') cuentasBancarias = val;
        else if (DIRECT_TAX_TARGETS.has(rule.target)) {
          const noteFromSummary = applyDirectTaxSummaryToken(rule.target, val, summaryAcc);
          if (noteFromSummary) {
            rowNotes.push({
              noteType: 'OPERATIONAL',
              originSheet: ws.name,
              originCell: cell.address,
              content: noteFromSummary,
            });
          }
        } else if (rule.target === 'estado_raw' || rule.target === 'observations_overloaded') {
          obsChunks.push(val);
        } else if (rule.target.startsWith('vault:')) {
          const [, portalStr, kind] = rule.target.split(':');
          const portal = portalStr as VaultPortalCode;
          const entry = vaultAcc.get(portal) ?? { label: portal, user: null, secret: null };
          if (kind === 'username') entry.user = val;
          else entry.secret = val;
          vaultAcc.set(portal, entry);
        } else if (rule.target.startsWith('custom:')) {
          const fieldKey = rule.target.slice(7);
          customValues.push({
            fieldKey,
            label: rule.customFieldLabel ?? fieldKey,
            fieldType: rule.customFieldType ?? 'TEXT',
            valueText: val,
          });
        }
      }

      if (!hasAnyContent || (!razonSocial && !rucRaw && rowNotes.length === 0)) continue;

      if (!rucRaw && rowNotes.length === 0) {
        const titleCheck = isTitleOnlySeparatorRow(row, r, maxCol, activeCols);
        if (titleCheck.isTitleOnly) {
          omittedTitleSeparators.push({
            sheetName: ws.name,
            rowNumber: r,
            text: titleCheck.titleText,
          });
          isolatedBajaStatus = titleCheck.isIsolatedBaja ? 'BAJA_DEFINITIVA' : null;
          continue;
        }
      }

      if (hybridSecretFallback) {
        const solEntry = vaultAcc.get('SUNAT_SOL') ?? {
          label: 'SUNAT_SOL',
          user: null,
          secret: null,
        };
        if (!solEntry.secret) {
          solEntry.secret = hybridSecretFallback;
          vaultAcc.set('SUNAT_SOL', solEntry);
        }
      }

      metrics.totalRowsRead++;
      const rowKey = `${ws.name}:${r}`;
      const obsParsed = parseOverloadedObservations(obsChunks.join(' | '));
      const rucValid = isValidRucMod11(rucRaw);
      const rucStatus: SanitizedImportRow['rucStatus'] = !rucRaw
        ? 'MISSING'
        : rucValid
          ? 'VALID'
          : 'INVALID_MOD11';
      if (rucValid) {
        const realDigit = deriveUltimoDigito(rucRaw);
        if (
          manualDigitRaw &&
          /^\d+$/.test(manualDigitRaw) &&
          Number(manualDigitRaw) !== realDigit
        ) {
          metrics.rucErrorsFixed++;
          rowWarnings.push({
            code: 'ULTIMO_DIGITO_MISMATCH_FIXED',
            sheet: ws.name,
            rowNumber: r,
            detail: `ULTIMO DIGITO Excel (${manualDigitRaw}) corregido a ${realDigit} por Modulo 11.`,
          });
        }
      } else {
        metrics.rowsWithoutRuc++;
        rowWarnings.push({
          code: 'RUC_MISSING_OR_INVALID',
          sheet: ws.name,
          rowNumber: r,
          detail: rucRaw ? `RUC invalido por Modulo 11: ${rucRaw}` : 'Fila sin RUC',
        });
      }

      let dni7DigitAlert = false;
      const checkDniField = (raw: string, fieldName: string): string | null => {
        if (!raw) return null;
        const insp = inspectDni(raw);
        if (insp.status === 'VALID_8') return insp.normalized;
        if (insp.status === 'MISSING_LEADING_ZERO_7' && insp.normalized) {
          dni7DigitAlert = true;
          metrics.dniSevenDigitAlerts++;
          rowWarnings.push({
            code: 'DNI_MISSING_LEADING_ZERO_7',
            sheet: ws.name,
            rowNumber: r,
            field: fieldName,
            suggestedValue: insp.normalized,
            detail: `Posible 0 inicial perdido en ${fieldName} (${raw} -> ${insp.normalized}).`,
          });
          return dniFixes[`${rowKey}:${fieldName}`] ? insp.normalized : null;
        }
        return null;
      };
      const dniTitular = checkDniField(dniTitularRaw, 'dni_titular');
      const sunatDniEntry = vaultAcc.get('SUNAT_DNI');
      if (sunatDniEntry?.user) {
        const fixedDniUser = checkDniField(sunatDniEntry.user, 'vault:SUNAT_DNI:username');
        if (fixedDniUser) sunatDniEntry.user = fixedDniUser;
      }

      const explicitColorStatus: ClientLifecycleStatus | null = useColors
        ? colorAction && colorAction !== 'NONE'
          ? colorAction
          : colorAction === undefined && fill.family === 'YELLOW'
            ? profile === 'EN_TRAMITE'
              ? 'EN_TRAMITE'
              : 'ACTIVO'
            : null
        : null;
      let lifecycleStatus: ClientLifecycleStatus =
        profile === 'EN_TRAMITE' || !rucValid ? 'EN_TRAMITE' : 'ACTIVO';
      if (blockStatus) lifecycleStatus = blockStatus;
      else if (explicitColorStatus) lifecycleStatus = explicitColorStatus;
      else if (isolatedBajaStatus) lifecycleStatus = isolatedBajaStatus;
      if (obsParsed.lifecycleHint) lifecycleStatus = obsParsed.lifecycleHint;
      const posibleRetorno = lifecycleStatus === 'SUSPENDIDO_TEMPORAL' && obsParsed.posibleRetorno;

      if (obsParsed.operationalNote) {
        rowNotes.push({
          noteType: 'OPERATIONAL',
          originSheet: ws.name,
          originCell: null,
          content: obsParsed.operationalNote,
        });
      }
      const vaultItems: SanitizedVaultSecretItem[] = [];
      for (const [portalCode, item] of vaultAcc.entries()) {
        if (item.secret || item.user) {
          vaultItems.push({
            portalCode,
            label: item.label,
            usernamePlain: item.user,
            plaintextSecret: item.secret ?? '',
          });
        }
      }

      allWarnings.push(...rowWarnings);
      rows.push({
        rowKey,
        sheetName: ws.name,
        rowNumber: r,
        sourceSheet: mapSourceSheet(profile),
        ruc: rucValid ? rucRaw : null,
        rawRucValue: rucRaw || null,
        rucStatus,
        razonSocial: razonSocial || `CONTRIBUYENTE SIN NOMBRE (${ws.name}:${r})`,
        rowSnippet: !razonSocial
          ? buildSafeRowSnippet({ safeCellSnippets, notes: rowNotes })
          : null,
        nombreComercial,
        dniTitular,
        dni7DigitAlert,
        lifecycleStatus,
        posibleRetorno,
        regimen: regimenRaw
          ? normalizeRegimen(regimenRaw)
          : profile === 'RTA_4TA'
            ? '4TA'
            : 'SIN_REGIMEN',
        plameMode:
          obsParsed.plameMode ??
          (plameRaw ? parseOverloadedObservations(plameRaw).plameMode : null) ??
          'NO',
        sireAfecto: summaryAcc.sireAfecto || obsParsed.sireAfecto,
        sireAfectoDesde: summaryAcc.sireDesde ?? obsParsed.sireAfectoDesde,
        acreditacionMypeFecha: summaryAcc.mypeFecha ?? obsParsed.acreditacionMypeFecha,
        pdt710Estado: summaryAcc.pdt710 ?? obsParsed.pdt710Estado ?? 'NO_APLICA',
        rentaAnualMonto: summaryAcc.rentaAnual ?? obsParsed.rentaAnualMonto,
        beneficiarioFinal: summaryAcc.beneficiarioFinal || obsParsed.beneficiarioFinal,
        fraccionamientoInfo: summaryAcc.fracc ?? obsParsed.fraccionamientoInfo,
        esPrico: summaryAcc.esPrico || obsParsed.esPrico,
        direccion,
        telefono,
        fechaInicio: summaryAcc.fechaInicio,
        cuentasBancarias,
        fillHex: fill.hex,
        tags: obsParsed.tags,
        notes: rowNotes,
        vaultItems,
        customValues,
        warnings: rowWarnings,
      });
    }
  }
  return { rows, metrics, warnings: allWarnings, omittedTitleSeparators };
}
