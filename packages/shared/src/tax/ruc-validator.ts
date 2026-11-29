const MOD11_FACTORS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2] as const;

export type DniInspectionStatus = 'VALID_8' | 'MISSING_LEADING_ZERO_7' | 'INVALID';

export interface DniInspectionResult {
  normalized: string | null;
  status: DniInspectionStatus;
}

export class RucValidationError extends Error {
  public readonly code: 'INVALID_RUC_FORMAT' | 'INVALID_RUC_MOD11';

  constructor(code: 'INVALID_RUC_FORMAT' | 'INVALID_RUC_MOD11', message: string) {
    super(message);
    this.name = 'RucValidationError';
    this.code = code;
  }
}

/**
 * Elimina espacios ASCII extremos, NBSP, espacios de ancho cero, BOM inline y saltos/tabulaciones.
 */
export function sanitizeInvisibleSpaces(value: string): string {
  return value.replace(/[\u00A0\u200B\uFEFF\r\n\t]/g, '').trim();
}

/**
 * Calcula el digito verificador oficial SUNAT Modulo 11 a partir de los 10 primeros digitos.
 */
export function computeRucCheckDigit(firstTenDigits: string): number {
  if (!/^\d{10}$/.test(firstTenDigits)) {
    throw new RucValidationError(
      'INVALID_RUC_FORMAT',
      'Se requieren exactamente 10 digitos numericos para calcular el digito verificador.',
    );
  }

  let weightedSum = 0;
  for (let index = 0; index < MOD11_FACTORS.length; index++) {
    const factor = MOD11_FACTORS[index] ?? 0;
    const digit = Number(firstTenDigits[index]);
    weightedSum += digit * factor;
  }

  return (11 - (weightedSum % 11)) % 10;
}

/**
 * Valida longitud exacta de 11 digitos y digito verificador Modulo 11 SUNAT tras saneamiento.
 */
export function isValidRucMod11(ruc: string): boolean {
  const cleaned = sanitizeInvisibleSpaces(ruc);
  if (!/^\d{11}$/.test(cleaned)) {
    return false;
  }

  const expectedDigit = computeRucCheckDigit(cleaned.slice(0, 10));
  return expectedDigit === Number(cleaned[10]);
}

/**
 * Deriva el ultimo digito (0..9) de un RUC validado por Modulo 11 (RN-07).
 */
export function deriveUltimoDigito(ruc: string): number {
  const cleaned = sanitizeInvisibleSpaces(ruc);
  if (!/^\d{11}$/.test(cleaned)) {
    throw new RucValidationError(
      'INVALID_RUC_FORMAT',
      'El RUC debe tener exactamente 11 digitos numericos.',
    );
  }

  const expectedDigit = computeRucCheckDigit(cleaned.slice(0, 10));
  const actualDigit = Number(cleaned[10]);
  if (expectedDigit !== actualDigit) {
    throw new RucValidationError(
      'INVALID_RUC_MOD11',
      'El digito verificador del RUC no coincide con el algoritmo Modulo 11 SUNAT.',
    );
  }

  return actualDigit;
}

/**
 * Inspecciona DNIs detectando valores de 7 digitos que perdieron el cero inicial en Excel.
 */
export function inspectDni(raw: string): DniInspectionResult {
  const cleaned = sanitizeInvisibleSpaces(raw);
  if (/^\d{8}$/.test(cleaned)) {
    return { normalized: cleaned, status: 'VALID_8' };
  }
  if (/^\d{7}$/.test(cleaned)) {
    return { normalized: `0${cleaned}`, status: 'MISSING_LEADING_ZERO_7' };
  }
  return { normalized: null, status: 'INVALID' };
}
