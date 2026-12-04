import { VAULT_PORTAL_CODES, type VaultPortalCode } from '@contabcore/shared';
import { formatVaultPortalLabel } from '../../services/ui-labels';
import type {
  ColumnMappingRule,
  ImpliedTargetField,
  SheetInspectionReport,
} from './importer-ui-types';

const EMPTY_COL_HEADER_RE = /^COL_\d+$/i;
const SENSITIVE_SECRET_SAMPLE_RE =
  /\b(?:CLAVE|PASS(?:WORD)?|CONTRASENA|SECRETO|PGTA\s*SECTA|PREGUNTA\s*SECRETA)\b/;

/** Normaliza encabezados o textos removiendo tildes y colapsando espacios en mayúsculas. */
export function normalizeUiHeader(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/** Convierte un índice de columna 1-based a letra de columna estilo Excel (1 -> A, 27 -> AA). */
export function toExcelColumnLetter(columnIndex: number): string {
  let n = Math.floor(columnIndex);
  if (n < 1) return '';
  let out = '';
  while (n > 0) {
    out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export interface MappingOptionGroup {
  readonly label: string;
  readonly options: ReadonlyArray<[string, string]>;
}

export const MAPPING_OPTION_GROUPS: ReadonlyArray<MappingOptionGroup> = [
  {
    label: 'Identificación del Contribuyente',
    options: [
      ['ruc', 'RUC'],
      ['razon_social', 'Razón Social'],
      ['nombre_comercial', 'Nombre Comercial'],
      ['dni_titular', 'DNI del Titular / Representante'],
      ['ultimo_digito_ignored', 'Último Dígito del RUC (calculado automáticamente)'],
    ],
  },
  {
    label: 'Datos Tributarios y Resumen',
    options: [
      ['regimen', 'Régimen'],
      ['plame_mode', 'PLAME'],
      ['sire_afecto', 'SIRE Afecto / Fecha'],
      ['acreditacion_mype_fecha', 'Acreditación MYPE'],
      ['pdt_710_estado', 'PDT 710'],
      ['renta_anual_monto', 'Renta Anual (S/)'],
      ['beneficiario_final', 'Beneficiario Final'],
      ['fraccionamiento_info', 'Fraccionamiento'],
      ['es_prico', 'PRICO'],
      ['estado_raw', 'Estado'],
      ['fecha_inicio', 'Fecha Inicio'],
    ],
  },
  {
    label: 'Bóveda de Claves (Cifrado)',
    options: VAULT_PORTAL_CODES.flatMap((v): Array<[string, string]> => [
      [`vault:${v}:username`, `${formatVaultPortalLabel(v)} — Usuario`],
      [`vault:${v}:secret`, `${formatVaultPortalLabel(v)} — Clave`],
    ]),
  },
  {
    label: 'Contacto y Datos Adicionales',
    options: [
      ['telefono', 'Teléfono'],
      ['direccion', 'Dirección'],
      ['cuentas_bancarias', 'Cuentas Bancarias'],
      ['observations_overloaded', 'Observaciones y notas del cliente'],
    ],
  },
  {
    label: 'Acciones Especiales',
    options: [['ignore', 'No importar esta columna']],
  },
];

export const STATIC_MAPPING_OPTIONS: Array<[string, string]> = MAPPING_OPTION_GROUPS.flatMap(
  (g) => [...g.options],
);

const SIMPLE_HEADER_RULES: ReadonlyArray<[RegExp, ImpliedTargetField, number]> = [
  [/^COL_\d+$/, 'ignore', 0],
  [/DIGITO/, 'ultimo_digito_ignored', 0.95],
  [/RAZON SOCIAL|EMPRESA|CONTRIBUYENTE|APELLIDOS Y NOMBRES/, 'razon_social', 0.96],
  [/NOMBRE COMERCIAL/, 'nombre_comercial', 0.95],
  [/REGIMEN|RMT|RER|NRUS|RG/, 'regimen', 0.92],
  [/PLAME|T-?REGISTRO/, 'plame_mode', 0.92],
  [/\bSIRE\b/, 'sire_afecto', 0.95],
  [/ACREDIT.*MYPE|\bMYPE\b/, 'acreditacion_mype_fecha', 0.95],
  [/\bPDT\s*710\b/, 'pdt_710_estado', 0.95],
  [/RENTA\s*ANUAL/, 'renta_anual_monto', 0.94],
  [/BENEFICIARIO(?:\s*>\s*|\s+)FINAL|\bBENEF\.\s*FINAL\b/, 'beneficiario_final', 0.95],
  [/\bFRACC(?:\.|IONAMIENTO)?\b/, 'fraccionamiento_info', 0.94],
  [/\bPRICO\b/, 'es_prico', 0.94],
  [
    /(CUENTA.*BANC|CTAS?\s*CTES?|CUENTAS?\s*CORRIENTES?|AHORROS|\bCCI\b)/,
    'cuentas_bancarias',
    0.92,
  ],
  [/OBSERVA|NOTA|COMENT|DETALLE/, 'observations_overloaded', 0.88],
  [/CEL|TEL/, 'telefono', 0.88],
  [/DIR/, 'direccion', 0.85],
  [/FECHA INICIO|INICIO ACTIV/, 'fecha_inicio', 0.9],
];

const PORTAL_HEADER_RULES: ReadonlyArray<[RegExp, VaultPortalCode]> = [
  [/SEN[SC]ICO/, 'SENCICO'],
  [/AFP/, 'AFPNET'],
  [/ONP/, 'ONP'],
  [/SUNAFIL/, 'SUNAFIL'],
  [/(RNP|OSCE)/, 'RNP_OSCE'],
];

/** Infiere localmente el campo ContabCore ante recálculos interactivos de cabecera en Paso 1. */
export function inferLocalTargetFromHeader(normHeader: string): {
  target: ImpliedTargetField;
  confidence: number;
} {
  if (/(^|\b)RUC(\b|$)/.test(normHeader) && !/TRAMITE/.test(normHeader)) {
    return { target: 'ruc', confidence: 0.99 };
  }
  if (/DETRACC|BCO\.?\s*NACION|\bBN\b/.test(normHeader)) {
    if (/CLAVE|PASS|CONTRASE/.test(normHeader))
      return { target: 'vault:DETRACCIONES_BN:secret', confidence: 0.94 };
    if (/USU|USER|DNI/.test(normHeader))
      return { target: 'vault:DETRACCIONES_BN:username', confidence: 0.94 };
    if (/CTA|CUENTA/.test(normHeader))
      return { target: 'custom:cuenta_detracciones_bn', confidence: 0.9 };
  }
  for (const [re, portal] of PORTAL_HEADER_RULES) {
    if (re.test(normHeader)) {
      return {
        target: /USU|USER/.test(normHeader) ? `vault:${portal}:username` : `vault:${portal}:secret`,
        confidence: 0.95,
      };
    }
  }
  if (/DNI/.test(normHeader)) return { target: 'dni_titular', confidence: 0.9 };
  if (/SOL/.test(normHeader) && /CLAVE|CONTRASE|PASS|USU|USER/.test(normHeader)) {
    return {
      target: /USU|USER/.test(normHeader) ? 'vault:SUNAT_SOL:username' : 'vault:SUNAT_SOL:secret',
      confidence: 0.97,
    };
  }
  if (!normHeader.includes('>') && /CLAVE|CONTRASENA|PASS/.test(normHeader)) {
    return { target: 'vault:SUNAT_SOL:secret', confidence: 0.9 };
  }
  if (!normHeader.includes('>') && /USUARIO/.test(normHeader)) {
    return { target: 'vault:SUNAT_SOL:username', confidence: 0.9 };
  }
  for (const [re, target, confidence] of SIMPLE_HEADER_RULES) {
    if (re.test(normHeader)) return { target, confidence };
  }
  return { target: 'ignore', confidence: 0.25 };
}

/** Detecta secretos o preguntas secretas embebidos dentro de muestras textuales no-clave. */
export function containsSensitiveSecretSample(raw: string): boolean {
  const norm = normalizeUiHeader(raw);
  return norm.length > 0 && SENSITIVE_SECRET_SAMPLE_RE.test(norm);
}

export function isSecretColumnRule(c: ColumnMappingRule): boolean {
  if (c.target.endsWith(':secret')) return true;
  if (c.target !== 'ignore' && !c.target.startsWith('custom:')) return false;
  return containsSensitiveSecretSample(c.normalizedHeader);
}

/** Retorna muestra segura enmascarando claves tanto por columna como por contenido textual. */
export function getMaskedColumnSample(s: SheetInspectionReport, c: ColumnMappingRule): string {
  const skip = new Set<number>([
    ...(s.repeatedHeaderRows ?? []),
    ...(s.titleOnlySeparatorRows ?? []),
  ]);
  const raw =
    c.sampleValue !== undefined
      ? (c.sampleValue?.trim() ?? '')
      : (s.previewRows
          .find(
            (r) =>
              r.rowNumber >= s.dataStartRow &&
              !skip.has(r.rowNumber) &&
              r.values[c.columnIndex - 1]?.trim(),
          )
          ?.values[c.columnIndex - 1]?.trim() ?? '');
  if (!raw) return '(Sin muestra)';
  return isSecretColumnRule(c) ||
    containsSensitiveSecretSample(raw) ||
    raw === '******' ||
    raw === '••••••'
    ? '••••••'
    : raw;
}

export function isEmptyAutoColumn(s: SheetInspectionReport, c: ColumnMappingRule): boolean {
  return (
    c.target === 'ignore' &&
    EMPTY_COL_HEADER_RE.test(c.rawHeader.trim()) &&
    getMaskedColumnSample(s, c) === '(Sin muestra)'
  );
}
