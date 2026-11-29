import type { TempPassDuration } from '../security/roles-matrix';

const PET_UTC_OFFSET_HOURS = -5;
const PET_UTC_OFFSET_MS = PET_UTC_OFFSET_HOURS * 60 * 60 * 1000;
const MS_PER_MINUTE = 60 * 1000;

export const SPANISH_MONTH_FOLDERS = [
  '01-Enero',
  '02-Febrero',
  '03-Marzo',
  '04-Abril',
  '05-Mayo',
  '06-Junio',
  '07-Julio',
  '08-Agosto',
  '09-Septiembre',
  '10-Octubre',
  '11-Noviembre',
  '12-Diciembre',
] as const;

export interface LimaDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  periodYm: string;
  isoDate: string;
  monthFolder: string;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Extrae componentes de calendario y hora en America/Lima (UTC-5 fijo) sin depender del huso del host.
 */
export function getLimaDateParts(dateUtc: Date): LimaDateParts {
  if (Number.isNaN(dateUtc.getTime())) {
    throw new RangeError('Fecha invalida proporcionada a getLimaDateParts.');
  }

  const shifted = new Date(dateUtc.getTime() + PET_UTC_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();

  const monthStr = pad2(month);
  const dayStr = pad2(day);
  const monthFolder = SPANISH_MONTH_FOLDERS[month - 1] ?? '01-Enero';

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    periodYm: `${year}-${monthStr}`,
    isoDate: `${year}-${monthStr}-${dayStr}`,
    monthFolder,
  };
}

/**
 * Calcula expires_at en ISO-8601 UTC segun la duracion cerrada de Pase Temporal en America/Lima.
 */
export function calculateTempPassExpiresAtUtc(
  decidedAtUtc: Date,
  preset: TempPassDuration,
  shiftEndTimePet = '19:00',
): string {
  if (Number.isNaN(decidedAtUtc.getTime())) {
    throw new RangeError('decidedAtUtc invalida.');
  }

  const baseMs = decidedAtUtc.getTime();
  switch (preset) {
    case '15_MIN':
      return new Date(baseMs + 15 * MS_PER_MINUTE).toISOString();
    case '30_MIN':
      return new Date(baseMs + 30 * MS_PER_MINUTE).toISOString();
    case '2_HOURS':
      return new Date(baseMs + 120 * MS_PER_MINUTE).toISOString();
    case 'END_OF_SHIFT': {
      const match = /^([0-2]\d):([0-5]\d)$/.exec(shiftEndTimePet);
      if (!match) {
        throw new RangeError(`Formato shiftEndTimePet invalido: ${shiftEndTimePet}`);
      }
      const shiftHour = Number(match[1]);
      const shiftMinute = Number(match[2]);
      if (shiftHour > 23) {
        throw new RangeError(`Hora fuera de rango en shiftEndTimePet: ${shiftEndTimePet}`);
      }

      const lima = getLimaDateParts(decidedAtUtc);
      const shiftEndUtcMs =
        Date.UTC(lima.year, lima.month - 1, lima.day, shiftHour, shiftMinute, 0, 0) -
        PET_UTC_OFFSET_MS;

      if (baseMs < shiftEndUtcMs) {
        return new Date(shiftEndUtcMs).toISOString();
      }

      // Horario extraordinario nocturno: menor entre +2 horas o 23:59 PET del mismo dia (DOC-03).
      const plusTwoHoursMs = baseMs + 120 * MS_PER_MINUTE;
      const endOfDayLimaUtcMs =
        Date.UTC(lima.year, lima.month - 1, lima.day, 23, 59, 0, 0) - PET_UTC_OFFSET_MS;

      return new Date(Math.min(plusTwoHoursMs, endOfDayLimaUtcMs)).toISOString();
    }
    default: {
      const exhaustive: never = preset;
      throw new Error(`Duracion de pase desconocida: ${String(exhaustive)}`);
    }
  }
}

/**
 * Formatea importes monetarios en Soles peruanos (PEN) de manera deterministica.
 */
export function formatPenCurrency(amount: number): string {
  if (!Number.isFinite(amount)) {
    throw new RangeError('El importe monetario debe ser un numero finito.');
  }

  const isNegative = amount < 0;
  const fixed = Math.abs(amount).toFixed(2);
  const parts = fixed.split('.');
  const intPart = parts[0] ?? '0';
  const decPart = parts[1] ?? '00';
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  return `${isNegative ? '-' : ''}S/ ${groupedInt}.${decPart}`;
}
