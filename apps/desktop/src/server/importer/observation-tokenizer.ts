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
  if (/^\d{4}[/-]\d{2}[/-]\d{2}$/.test(raw)) return raw.replace(/\//g, '-');
  const m = raw.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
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
