import { describe, expect, it } from 'vitest';
import {
  RucValidationError,
  computeRucCheckDigit,
  deriveUltimoDigito,
  inspectDni,
  isValidRucMod11,
  sanitizeInvisibleSpaces,
} from '@contabcore/shared/tax/ruc-validator';

describe('ruc-validator (Modulo 11 SUNAT, saneamiento invisible y DNI)', () => {
  it('valida RUCs oficiales Modulo 11 de prefijos 10, 15, 17 y 20 incluyendo residuos 0 y 1', () => {
    const validRucs = [
      '10000000014',
      '15000000016',
      '17000000019',
      '20000000010',
      '20600000013',
      '20001000111',
    ];

    for (const ruc of validRucs) {
      expect(isValidRucMod11(ruc)).toBe(true);
      expect(deriveUltimoDigito(ruc)).toBe(Number(ruc[10]));
    }

    expect(computeRucCheckDigit('2000000001')).toBe(0);
    expect(computeRucCheckDigit('2000100011')).toBe(1);
  });

  it('sanea espacios ASCII, NBSP, zero-width, BOM inline, tabulaciones y saltos de linea', () => {
    const dirty = ' \uFEFF\u00A02060\u200B0000013\t\r\n ';
    expect(sanitizeInvisibleSpaces(dirty)).toBe('20600000013');
    expect(isValidRucMod11(dirty)).toBe(true);
    expect(deriveUltimoDigito(dirty)).toBe(3);
  });

  it('rechaza RUCs con digito verificador adulterado o longitud invalida', () => {
    expect(isValidRucMod11('20600000019')).toBe(false);
    expect(isValidRucMod11('2060000001')).toBe(false);
    expect(isValidRucMod11('206000000130')).toBe(false);
    expect(isValidRucMod11('2060000001A')).toBe(false);
    expect(isValidRucMod11('')).toBe(false);

    expect(() => deriveUltimoDigito('20600000019')).toThrowError(RucValidationError);
    expect(() => deriveUltimoDigito('12345')).toThrowError(RucValidationError);
    expect(() => computeRucCheckDigit('123')).toThrowError(RucValidationError);
  });

  it('detecta DNIs validos de 8 digitos y alertas de 7 digitos sin cero inicial', () => {
    expect(inspectDni(' 04123456\u00A0')).toEqual({
      normalized: '04123456',
      status: 'VALID_8',
    });

    expect(inspectDni('4123456')).toEqual({
      normalized: '04123456',
      status: 'MISSING_LEADING_ZERO_7',
    });

    expect(inspectDni('12345')).toEqual({ normalized: null, status: 'INVALID' });
    expect(inspectDni('123456789')).toEqual({ normalized: null, status: 'INVALID' });
    expect(inspectDni('4123456X')).toEqual({ normalized: null, status: 'INVALID' });
  });
});
