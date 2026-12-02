import {
  sanitizeInvisibleSpaces,
  type ClientLifecycleStatus,
  type PlameMode,
  type TaxRegime,
} from '@contabcore/shared';
import { normalizeHeaderText } from './importer-colors';

export type Pdt710Estado = 'NO_APLICA' | 'PENDIENTE' | 'PRESENTADO' | 'EXONERADO';

export interface ParsedOverloadedObservation {
  esPrico: boolean;
  fraccionamientoInfo: string | null;
  sireAfecto: boolean;
  sireAfectoDesde: string | null;
  acreditacionMypeFecha: string | null;
  pdt710Estado: Pdt710Estado | null;
  rentaAnualMonto: number | null;
  beneficiarioFinal: boolean;
  plameMode: PlameMode | null;
  tags: string[];
  lifecycleHint: ClientLifecycleStatus | null;
  posibleRetorno: boolean;
  operationalNote: string | null;
}

export function normalizeDateToken(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = sanitizeInvisibleSpaces(raw);
  let y = 0;
  let m = 0;
  let d = 0;
  const isoMatch = trimmed.match(/^(\d{4})[/-](\d{2})[/-](\d{2})$/);
  if (isoMatch) {
    y = Number(isoMatch[1]);
    m = Number(isoMatch[2]);
    d = Number(isoMatch[3]);
  } else {
    const latamMatch = trimmed.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
    if (!latamMatch) return null;
    d = Number(latamMatch[1]);
    m = Number(latamMatch[2]);
    y = Number(latamMatch[3]);
  }
  if (y < 1950 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseAffirmativeToken(raw: string): boolean | null {
  const norm = normalizeHeaderText(raw);
  if (!norm) return null;
  if (/^(?:SI|OK|AFECTO|PRESENTAD[OA]|PRICO|X|1|TRUE|ACTIVO)$/.test(norm)) return true;
  if (/^(?:-|NO|NO\s*APLICA|N\/A|0|FALSE|INACTIVO)$/.test(norm)) return false;
  return null;
}

export function normalizePdt710Token(raw: string): {
  estado: Pdt710Estado;
  narrativeNote: string | null;
} {
  const clean = sanitizeInvisibleSpaces(raw);
  const norm = normalizeHeaderText(clean);
  if (!norm || /^(?:-|NO|NO\s*APLICA|N\/A)$/.test(norm)) {
    return { estado: 'NO_APLICA', narrativeNote: null };
  }
  if (/^(?:OK|SI|PRESENTAD[OA])$/.test(norm)) {
    return { estado: 'PRESENTADO', narrativeNote: null };
  }
  if (/^PENDIENTE$/.test(norm)) return { estado: 'PENDIENTE', narrativeNote: null };
  if (/^EXONERAD[OA]$/.test(norm)) return { estado: 'EXONERADO', narrativeNote: null };
  return { estado: 'NO_APLICA', narrativeNote: clean || null };
}

export function normalizeBeneficiarioFinalToken(raw: string): {
  value: boolean;
  narrativeNote: string | null;
} {
  const clean = sanitizeInvisibleSpaces(raw);
  const parsed = parseAffirmativeToken(clean);
  if (parsed !== null) return { value: parsed, narrativeNote: null };
  return { value: false, narrativeNote: clean || null };
}

export function normalizeRentaAnualValue(raw: string): {
  monto: number | null;
  narrativeNote: string | null;
} {
  const clean = sanitizeInvisibleSpaces(raw);
  const norm = normalizeHeaderText(clean);
  if (!norm || /^(?:-|NO|NO\s*APLICA|N\/A)$/.test(norm)) {
    return { monto: null, narrativeNote: null };
  }
  const numericCandidate = clean
    .replace(/^S\/\.?\s*/i, '')
    .replace(/,/g, '')
    .trim();
  if (/^-?\d+(?:\.\d+)?$/.test(numericCandidate)) {
    const val = Number(numericCandidate);
    if (Number.isFinite(val)) return { monto: val, narrativeNote: null };
  }
  return { monto: null, narrativeNote: clean || null };
}

export function normalizeRegimen(raw: string): TaxRegime {
  const norm = normalizeHeaderText(raw);
  if (/\bRMT\b|MYPE/.test(norm)) return 'RMT';
  if (/\bRER\b|\bRE\b|ESPECIAL/.test(norm)) return 'RE';
  if (/\bRG\b|GENERAL/.test(norm)) return 'RG';
  if (/\bRUS\b|NRUS/.test(norm)) return 'RUS';
  if (/\b4TA\b|CUARTA/.test(norm)) return '4TA';
  if (/\b1RA\b|PRIMERA/.test(norm)) return '1RA';
  return 'SIN_REGIMEN';
}

/** Tokeniza columnas sobrecargadas extrayendo indicadores tributarios, etiquetas, estado y texto narrativo residual. */
export function parseOverloadedObservations(raw: string): ParsedOverloadedObservation {
  let working = sanitizeInvisibleSpaces(raw);
  const consume = (re: RegExp): RegExpMatchArray | null => {
    const m = working.match(re);
    if (m) working = working.replace(re, ' ');
    return m;
  };
  const esPrico = Boolean(consume(/\bPRICO\b/i));
  const fraccMatch = consume(/\bFRACC(?:\.|IONAMIENTO)?(?:\s*[:=-]?\s*([^,;|]+))?/i);
  const sireMatch = consume(
    /\bSIRE(?:\s+AFECTO)?(?:\s*(?:DESDE\s*)?(\d{2}[/-]\d{2}[/-]\d{4}|\d{4}[/-]\d{2}[/-]\d{2}))?/i,
  );
  const mypeMatch = consume(
    /\bACREDIT(?:\.|ACION)?\s*MYPE(?:\s*(\d{2}[/-]\d{2}[/-]\d{4}|\d{4}[/-]\d{2}[/-]\d{2}))?/i,
  );
  const pdtMatch = consume(/\bPDT\s*710(?:\s*(PRESENTADO|PENDIENTE|EXONERADO))?/i);
  const rentaMatch = consume(/\bRENTA\s*ANUAL(?:\s*(?:S\/\.?\s*)?([\d,.]+))?/i);
  const beneficiarioFinal = Boolean(consume(/\bBENEFICIARIO\s*FINAL\b/i));
  let plameMode: PlameMode | null = null;
  if (consume(/\bPLAME\s*(?:\+|CON|Y)\s*AFP\b/i)) plameMode = 'PLAME_AFP';
  else if (consume(/\bPLAME\s*(?:\(|\/|\+|Y)?\s*(?:RXH|4TA|HONORARIOS)\)?/i))
    plameMode = 'PLAME_RXH';
  else if (consume(/\bPLAME\b/i)) plameMode = 'PLAME';
  const tags: string[] = [];
  if (consume(/\bOMNILIFE\b/i)) tags.push('OMNILIFE');

  let lifecycleHint: ClientLifecycleStatus | null = null;
  let posibleRetorno = false;
  if (consume(/\bSUSP(?:\.|ENDID[OA])?(?:\s*TEMP(?:\.|ORAL)?)?/i)) {
    lifecycleHint = 'SUSPENDIDO_TEMPORAL';
    if (consume(/(?:POSIBLE\s*RETORNO|PUEDE\s*VOLVER|RETORNO)/i)) posibleRetorno = true;
  } else if (consume(/\bBAJA\s*(?:DE\s*)?OFICIO\b/i)) {
    lifecycleHint = 'BAJA_OFICIO';
  } else if (consume(/\bBAJA(?:\s*DEFINITIVA)?\b/i)) {
    lifecycleHint = 'BAJA_DEFINITIVA';
  }

  const narrative = sanitizeInvisibleSpaces(working.replace(/[|;,]+/g, ' ').replace(/\s+/g, ' '));
  const rentaVal = rentaMatch?.[1] ? Number(rentaMatch[1].replace(/,/g, '')) : null;
  const pdtRaw = pdtMatch?.[1]?.toUpperCase();
  const pdt710Estado: Pdt710Estado | null = pdtMatch
    ? pdtRaw === 'PRESENTADO' || pdtRaw === 'EXONERADO'
      ? pdtRaw
      : 'PENDIENTE'
    : null;

  return {
    esPrico,
    fraccionamientoInfo: fraccMatch
      ? sanitizeInvisibleSpaces(fraccMatch[1] ?? '') || 'FRACCIONAMIENTO'
      : null,
    sireAfecto: Boolean(sireMatch),
    sireAfectoDesde: normalizeDateToken(sireMatch?.[1]),
    acreditacionMypeFecha: normalizeDateToken(mypeMatch?.[1]),
    pdt710Estado,
    rentaAnualMonto: rentaVal !== null && Number.isFinite(rentaVal) ? rentaVal : null,
    beneficiarioFinal,
    plameMode,
    tags,
    lifecycleHint,
    posibleRetorno,
    operationalNote: narrative.length > 0 ? narrative : null,
  };
}

export interface DirectTaxSummaryAccumulator {
  fechaInicio: string | null;
  sireAfecto: boolean;
  sireDesde: string | null;
  mypeFecha: string | null;
  pdt710: Pdt710Estado | null;
  rentaAnual: number | null;
  beneficiarioFinal: boolean;
  fracc: string | null;
  esPrico: boolean;
}

/** Aplica el saneamiento de columnas directas de 1. Resumen y retorna nota operacional residual si existe. */
export function applyDirectTaxSummaryToken(
  target: string,
  val: string,
  acc: DirectTaxSummaryAccumulator,
): string | null {
  if (target === 'fecha_inicio') {
    const dt = normalizeDateToken(val);
    if (dt) {
      acc.fechaInicio = dt;
      return null;
    }
    return val;
  }
  if (target === 'sire_afecto') {
    const directDate = normalizeDateToken(val);
    if (directDate) {
      acc.sireAfecto = true;
      acc.sireDesde = directDate;
      return null;
    }
    const boolVal = parseAffirmativeToken(val);
    if (boolVal !== null) {
      if (boolVal) acc.sireAfecto = true;
      return null;
    }
    const obs = parseOverloadedObservations(val);
    if (obs.sireAfecto || obs.sireAfectoDesde) {
      acc.sireAfecto = true;
      acc.sireDesde = obs.sireAfectoDesde ?? acc.sireDesde;
      return obs.operationalNote;
    }
    const emb = val.match(/(\d{2}[/-]\d{2}[/-]\d{4}|\d{4}[/-]\d{2}[/-]\d{2})/);
    const dt = emb ? normalizeDateToken(emb[1]) : null;
    if (dt) {
      acc.sireAfecto = true;
      acc.sireDesde = dt;
      return null;
    }
    return val;
  }
  if (target === 'acreditacion_mype_fecha') {
    const dt = normalizeDateToken(val);
    if (dt) {
      acc.mypeFecha = dt;
      return null;
    }
    return parseAffirmativeToken(val) === null ? val : null;
  }
  if (target === 'pdt_710_estado') {
    const pdt = normalizePdt710Token(val);
    acc.pdt710 = pdt.estado;
    return pdt.narrativeNote;
  }
  if (target === 'renta_anual_monto') {
    const renta = normalizeRentaAnualValue(val);
    if (renta.monto !== null) acc.rentaAnual = renta.monto;
    return renta.narrativeNote;
  }
  if (target === 'beneficiario_final') {
    const bf = normalizeBeneficiarioFinalToken(val);
    if (bf.value) acc.beneficiarioFinal = true;
    return bf.narrativeNote;
  }
  if (target === 'fraccionamiento_info') {
    if (parseAffirmativeToken(val) !== false) acc.fracc = val;
    return null;
  }
  if (target === 'es_prico') {
    if (parseAffirmativeToken(val) === true) acc.esPrico = true;
    return null;
  }
  return null;
}
