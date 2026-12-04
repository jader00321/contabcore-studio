import { isValidRucMod11, sanitizeInvisibleSpaces } from '@contabcore/shared';
import type ExcelJS from 'exceljs';
import { normalizeHeaderText, readCellTextRaw, toExcelColumnLetter } from './importer-colors';
import type { ColumnMappingRule, ImpliedTargetField } from './importer-types';

const DETRACC_ANCHOR_RE =
  /(DETRACC(?:\.|ION(?:ES)?)?|BCO\.?\s*NACION|BANCO\s*(?:DE\s*LA\s*)?NACION|\bBN\b)/;
const DECIMAL_AMOUNT_RE = /^-?(?:S\/\.?\s*)?\d{1,3}(?:,\d{3})*\.\d{1,4}$|^-?\d+\.\d{1,4}$/;
const PORTAL_QUALIFIER_RE = /(SUNAT|SOL|AFP|ONP|SUNAFIL|RNP|OSCE|SEN[SC]ICO|CORREO|EMAIL|MAIL)/;

/** Extrae hasta 30 muestras reales no vacias de una columna respetando filas excluidas. */
export function collectColumnSamples(
  ws: ExcelJS.Worksheet,
  columnIndex: number,
  startRow: number,
  skipRowsSet?: ReadonlySet<number>,
): string[] {
  const samples: string[] = [];
  for (let r = startRow; r <= ws.rowCount && samples.length < 30; r++) {
    if (skipRowsSet?.has(r)) continue;
    const val = sanitizeInvisibleSpaces(readCellTextRaw(ws.getRow(r).getCell(columnIndex)));
    if (val) samples.push(val);
  }
  return samples;
}

function makeCustomSlug(normalizedHeader: string, columnIndex: number): string {
  const key =
    normalizedHeader
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || `campo_${columnIndex}`;
  return /^[a-z]/.test(key) ? key : `c_${key}`;
}

function classifyByHeaderAndSamples(
  header: { columnIndex: number; rawHeader: string; normalizedHeader: string },
  samples: readonly string[],
): ColumnMappingRule {
  const h = header.normalizedHeader;
  const columnLetter = toExcelColumnLetter(header.columnIndex);
  const mk = (
    target: ImpliedTargetField,
    confidence: number,
    extra?: Partial<ColumnMappingRule>,
  ): ColumnMappingRule => ({
    ...header,
    columnLetter,
    target,
    confidence,
    ...extra,
  });

  if (/\bRUC\b/.test(h)) return mk('ruc', 0.99);
  if (/ULTIMO.*DIGITO|\bDIGITO\b/.test(h)) return mk('ultimo_digito_ignored', 0.98);
  if (/RAZON SOCIAL|APELLIDO|CLIENTE|EMPRESA|TITULAR NOMBRE/.test(h)) {
    return mk('razon_social', 0.96);
  }
  if (/NOMBRE COMERCIAL/.test(h)) return mk('nombre_comercial', 0.95);
  if (/REGIMEN/.test(h)) return mk('regimen', 0.95);
  if (/PLAME/.test(h)) return mk('plame_mode', 0.95);
  if (/\bSIRE\b/.test(h)) return mk('sire_afecto', 0.95);
  if (/ACREDIT.*MYPE|\bMYPE\b/.test(h)) return mk('acreditacion_mype_fecha', 0.95);
  if (/\bPDT\s*710\b/.test(h)) return mk('pdt_710_estado', 0.95);
  if (/RENTA\s*ANUAL/.test(h)) return mk('renta_anual_monto', 0.94);
  if (/BENEFICIARIO(?:\s*>\s*|\s*)FINAL|\bBENEF\.\s*FINAL\b/i.test(h)) {
    return mk('beneficiario_final', 0.95);
  }
  if (/\bFRACC(?:\.|IONAMIENTO)?\b/.test(h)) return mk('fraccionamiento_info', 0.94);
  if (/\bPRICO\b/.test(h)) return mk('es_prico', 0.94);
  if (/OBSERV|ESTADO|SITUACION|COMENTARIO|DETALLE|NOTAS/.test(h)) {
    return mk('observations_overloaded', 0.92);
  }
  if (/TELEFONO|CELULAR|WHATSAPP|FONO/.test(h)) return mk('telefono', 0.93);
  if (/DIRECCION|DOMICILIO/.test(h)) return mk('direccion', 0.93);
  if (/FECHA INICIO|INICIO ACTIV/.test(h)) return mk('fecha_inicio', 0.9);
  if (/(CUENTA.*BANC|CTAS?\s*CTES?|CUENTAS?\s*CORRIENTES?|AHORROS|\bCCI\b)/.test(h)) {
    return mk('cuentas_bancarias', 0.92);
  }

  const isPass = /CLAVE|PASS|CONTRASENA|PIN|SECRETO/.test(h);
  const isUser = /USUARIO|USER|EMAIL|CORREO|DNI|ACCESS/.test(h);
  if (/AFP/.test(h) && (isPass || isUser)) {
    return mk(isPass ? 'vault:AFPNET:secret' : 'vault:AFPNET:username', 0.96);
  }
  if (/ONP/.test(h) && (isPass || isUser)) {
    return mk(isPass ? 'vault:ONP:secret' : 'vault:ONP:username', 0.96);
  }
  if (DETRACC_ANCHOR_RE.test(h)) {
    if (isPass) return mk('vault:DETRACCIONES_BN:secret', 0.95);
    if (isUser) return mk('vault:DETRACCIONES_BN:username', 0.95);
    if (/\b(?:CTA|CUENTA)\b|N°/.test(h)) {
      return mk('custom:cuenta_detracciones_bn', 0.9, {
        customFieldLabel: 'Cuenta Detracciones BN',
        customFieldType: 'TEXT',
      });
    }
  }
  if (/SUNAFIL/.test(h) && (isPass || isUser)) {
    return mk(isPass ? 'vault:SUNAFIL:secret' : 'vault:SUNAFIL:username', 0.95);
  }
  if (/(RNP|OSCE)/.test(h) && (isPass || isUser)) {
    return mk(isPass ? 'vault:RNP_OSCE:secret' : 'vault:RNP_OSCE:username', 0.95);
  }
  if (/SEN[SC]ICO/.test(h) && (isPass || isUser)) {
    return mk(isPass ? 'vault:SENCICO:secret' : 'vault:SENCICO:username', 0.95);
  }
  if (/(CORREO|EMAIL|MAIL)/.test(h)) {
    return mk(isPass ? 'vault:EMAIL_CLIENTE:secret' : 'vault:EMAIL_CLIENTE:username', 0.93);
  }
  if (/\bDNI\b/.test(h)) {
    if (isPass) return mk('vault:SUNAT_DNI:secret', 0.95);
    if (/SUNAT|CLAVE|SOL/.test(h) && isUser) return mk('vault:SUNAT_DNI:username', 0.94);
    return mk('dni_titular', 0.94);
  }
  if (/(SOL|SUNAT)/.test(h) && (isPass || isUser)) {
    return mk(isPass ? 'vault:SUNAT_SOL:secret' : 'vault:SUNAT_SOL:username', 0.96);
  }
  const isCompoundHeader = h.includes('>');
  if (!isCompoundHeader && /CLAVE|CONTRASENA|PASS(?:WORD)?/.test(h)) {
    return mk('vault:SUNAT_SOL:secret', 0.85);
  }
  if (!isCompoundHeader && /USUARIO/.test(h)) {
    return mk('vault:SUNAT_SOL:username', 0.85);
  }

  if (samples.length > 0) {
    if (samples.filter((s) => isValidRucMod11(s)).length / samples.length >= 0.7) {
      return mk('ruc', 0.9);
    }
    if (samples.filter((s) => /^\d{7,8}$/.test(s)).length / samples.length >= 0.7) {
      return mk('dni_titular', 0.82);
    }
    if (
      samples.filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)).length / samples.length >=
      0.7
    ) {
      return mk('vault:EMAIL_CLIENTE:username', 0.85);
    }
    if (
      samples.filter((s) => /^(RMT|RE|RG|RUS|1RA|4TA)$/i.test(s)).length / samples.length >=
      0.6
    ) {
      return mk('regimen', 0.85);
    }
  }
  if (/^COL_\d+$/.test(h) || /^(?:N[°º.]?|NO\.?|NRO\.?|ITEM|#)$/.test(h)) return mk('ignore', 0.9);
  const key = makeCustomSlug(h, header.columnIndex);
  return mk(`custom:${key}`, 0.65, {
    customFieldLabel: header.rawHeader,
    customFieldType:
      samples.length > 0 && samples.every((s) => /^\d+(\.\d+)?$/.test(s)) ? 'NUMBER' : 'TEXT',
  });
}

function isSimpleBnUserCandidate(col: ColumnMappingRule): boolean {
  const h = col.normalizedHeader;
  if (PORTAL_QUALIFIER_RE.test(h)) return false;
  return /\b(?:DNI|USUARIO|USER)\b/.test(h);
}

function isSimpleBnSecretCandidate(col: ColumnMappingRule): boolean {
  const h = col.normalizedHeader;
  if (PORTAL_QUALIFIER_RE.test(h)) return false;
  return /\b(?:CLAVE|PASS(?:WORD)?|CONTRASENA|PIN|SECRETO)\b/.test(h);
}

function applyDetraccionesNeighborTieBreak(rules: ColumnMappingRule[]): void {
  for (let i = 0; i < rules.length; i++) {
    const anchor = rules[i]!;
    if (!DETRACC_ANCHOR_RE.test(anchor.normalizedHeader)) continue;
    const hasSunatLeft = rules.some(
      (c) =>
        c.columnIndex < anchor.columnIndex &&
        (c.target === 'ruc' ||
          c.target === 'vault:SUNAT_SOL:username' ||
          c.target === 'vault:SUNAT_SOL:secret'),
    );
    if (!hasSunatLeft) continue;

    const rightCandidates = rules
      .slice(i + 1)
      .filter((c) => !/^COL_\d+$/.test(c.normalizedHeader))
      .slice(0, 2);
    if (rightCandidates.length < 2) continue;

    const [first, second] = rightCandidates;
    if (first && second && isSimpleBnUserCandidate(first) && isSimpleBnSecretCandidate(second)) {
      if (
        anchor.target === 'vault:DETRACCIONES_BN:username' ||
        anchor.target.startsWith('custom:')
      ) {
        anchor.target = 'custom:cuenta_detracciones_bn';
        anchor.customFieldLabel = 'Cuenta Detracciones BN';
        anchor.customFieldType = 'TEXT';
        anchor.confidence = 0.92;
      }
      first.target = 'vault:DETRACCIONES_BN:username';
      first.confidence = 0.94;
      second.target = 'vault:DETRACCIONES_BN:secret';
      second.confidence = 0.94;
      break;
    }
  }
}

function makeUniqueCustomTarget(
  col: ColumnMappingRule,
  usedKeys: Set<string>,
  suffixColLetter = true,
): `custom:${string}` {
  const letter = (col.columnLetter ?? toExcelColumnLetter(col.columnIndex)).toLowerCase();
  const baseSlug = makeCustomSlug(normalizeHeaderText(col.rawHeader), col.columnIndex);
  let candidate = suffixColLetter ? `${baseSlug}_col_${letter}` : baseSlug;
  let seq = 2;
  while (usedKeys.has(candidate)) {
    candidate = `${baseSlug}_col_${letter}_${seq++}`;
  }
  usedKeys.add(candidate);
  return `custom:${candidate}`;
}

function isDecimalSampleColumn(samples: readonly string[]): boolean {
  if (samples.length === 0) return false;
  const decimalHits = samples.filter((s) => DECIMAL_AMOUNT_RE.test(s.trim())).length;
  return decimalHits / samples.length >= 0.6;
}

function applyRepeatedColumnTieBreak(
  rules: ColumnMappingRule[],
  samplesByCol: Map<number, string[]>,
): void {
  const usedCustomKeys = new Set<string>(
    rules.filter((r) => r.target.startsWith('custom:')).map((r) => r.target.slice(7)),
  );
  const solAnchors = rules
    .filter((r) => r.target === 'ruc' || r.target === 'vault:SUNAT_SOL:username')
    .map((r) => r.columnIndex);
  const minDistToSol = (colIdx: number): number => {
    if (solAnchors.length === 0) return colIdx;
    return Math.min(...solAnchors.map((a) => Math.abs(colIdx - a)));
  };

  const groups = new Map<ImpliedTargetField, ColumnMappingRule[]>();
  for (const r of rules) {
    if (r.target === 'ignore' || r.target === 'observations_overloaded') continue;
    const list = groups.get(r.target) ?? [];
    list.push(r);
    groups.set(r.target, list);
  }

  const IDENTITY_SOL_TARGETS = new Set<ImpliedTargetField>([
    'ruc',
    'dni_titular',
    'vault:SUNAT_SOL:username',
    'vault:SUNAT_SOL:secret',
  ]);

  for (const [target, list] of groups.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => {
      const aHas = (samplesByCol.get(a.columnIndex)?.length ?? 0) > 0 ? 1 : 0;
      const bHas = (samplesByCol.get(b.columnIndex)?.length ?? 0) > 0 ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      if (IDENTITY_SOL_TARGETS.has(target)) {
        const distDiff = minDistToSol(a.columnIndex) - minDistToSol(b.columnIndex);
        if (distDiff !== 0) return distDiff;
      }
      if (b.confidence !== a.confidence) return b.confidence - a.confidence;
      return a.columnIndex - b.columnIndex;
    });

    for (const secondary of sorted.slice(1)) {
      const secSamples = samplesByCol.get(secondary.columnIndex) ?? [];
      if (secSamples.length === 0) {
        secondary.target = 'ignore';
        secondary.confidence = 0.9;
        continue;
      }
      const isDecimal = isDecimalSampleColumn(secSamples);
      secondary.target = makeUniqueCustomTarget(secondary, usedCustomKeys, true);
      secondary.customFieldLabel = `${secondary.rawHeader} (Col. ${secondary.columnLetter ?? toExcelColumnLetter(secondary.columnIndex)})`;
      secondary.customFieldType =
        isDecimal || secSamples.every((s) => /^\d+(\.\d+)?$/.test(s)) ? 'NUMBER' : 'TEXT';
      secondary.confidence = isDecimal ? 0.75 : 0.72;
    }
  }
}

/** Sugiere el campo destino de base de datos o boveda usando nombre de cabecera y hasta 30 filas muestra. */
export function suggestColumnTarget(
  ws: ExcelJS.Worksheet,
  header: { columnIndex: number; rawHeader: string; normalizedHeader: string },
  startRow: number,
  skipRowsSet?: ReadonlySet<number>,
): ColumnMappingRule {
  const samples = collectColumnSamples(ws, header.columnIndex, startRow, skipRowsSet);
  return classifyByHeaderAndSamples(header, samples);
}

/** Resuelve el mapeo completo de cabeceras de una hoja aplicando desempate contextual y sin colisiones evitables. */
export function resolveSheetColumnMappings(
  ws: ExcelJS.Worksheet,
  headers: ReadonlyArray<{ columnIndex: number; rawHeader: string; normalizedHeader: string }>,
  dataStartRow: number,
  skipRowsSet?: ReadonlySet<number>,
): ColumnMappingRule[] {
  const samplesByCol = new Map<number, string[]>();
  const rules = headers.map((header) => {
    const samples = collectColumnSamples(ws, header.columnIndex, dataStartRow, skipRowsSet);
    samplesByCol.set(header.columnIndex, samples);
    return classifyByHeaderAndSamples(header, samples);
  });
  applyDetraccionesNeighborTieBreak(rules);
  applyRepeatedColumnTieBreak(rules, samplesByCol);
  return rules;
}

/** Remapea columnas tras detectar un sub-encabezado repetido preservando overrides unicos previos. */
export function remapColumnsForSubTable(
  ws: ExcelJS.Worksheet,
  subHeaders: ReadonlyArray<{ columnIndex: number; rawHeader: string; normalizedHeader: string }>,
  subDataStartRow: number,
  prevCols: readonly ColumnMappingRule[],
): { cols: ColumnMappingRule[]; hybridFallbackSecretCols: number[] } {
  const prevSolSecretIndices = new Set(
    prevCols.filter((c) => c.target === 'vault:SUNAT_SOL:secret').map((c) => c.columnIndex),
  );
  const mapped = resolveSheetColumnMappings(ws, subHeaders, subDataStartRow);
  const byNorm = new Map<string, ColumnMappingRule>();
  const normCounts = new Map<string, number>();
  for (const c of prevCols) {
    if (c.target === 'ignore' || /^COL_\d+$/.test(c.normalizedHeader)) continue;
    normCounts.set(c.normalizedHeader, (normCounts.get(c.normalizedHeader) ?? 0) + 1);
    byNorm.set(c.normalizedHeader, c);
  }
  const merged = mapped.map((col) => {
    const prevMatch =
      normCounts.get(col.normalizedHeader) === 1 ? byNorm.get(col.normalizedHeader) : undefined;
    if (prevMatch && col.confidence < 0.85) {
      return {
        ...col,
        target: prevMatch.target,
        customFieldLabel: prevMatch.customFieldLabel,
        customFieldType: prevMatch.customFieldType,
      };
    }
    return col;
  });
  const activeSolSecretIndices = new Set(
    merged.filter((c) => c.target === 'vault:SUNAT_SOL:secret').map((c) => c.columnIndex),
  );
  const hybridFallbackSecretCols = merged
    .filter(
      (c) =>
        prevSolSecretIndices.has(c.columnIndex) &&
        !activeSolSecretIndices.has(c.columnIndex) &&
        c.target === 'ignore',
    )
    .map((c) => c.columnIndex);
  return { cols: merged, hybridFallbackSecretCols };
}
