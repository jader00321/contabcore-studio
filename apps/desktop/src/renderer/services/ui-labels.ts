import {
  OFFLINE_POLICY_GUIDANCE,
  OFFICIAL_PORTALS_CATALOG,
  PORTFOLIO_SCOPE_GUIDANCE,
  SECRET_SCOPE_GUIDANCE,
  type ClientLifecycleStatus,
  type OfficialPortalCode,
  type OfflineCachePolicy,
  type PlameMode,
  type PortfolioScope,
  type SecretScope,
  type TaxRegime,
  type UserRole,
  type VaultPortalCode,
} from '@contabcore/shared';
import type { FindingStatus } from '@contabcore/shared/contracts/hierarchy';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import type { LicenseLifecycleState, PlanTier } from '@contabcore/shared/contracts/license';

export const USER_ROLE_LABELS: Readonly<Record<UserRole, string>> = {
  SUPERADMIN: 'Jefe del Estudio',
  OPERATIONAL_ADMIN: 'Contador Principal',
  TRUSTED_REMOTE_ADMIN: 'Supervisor Remoto',
  ACCOUNTANT_WORKER: 'Contador de Cartera',
  TECH_SUPPORT: 'Soporte Técnico',
};

export const SECRET_SCOPE_LABELS: Readonly<Record<SecretScope, string>> = {
  NONE: SECRET_SCOPE_GUIDANCE.NONE.label,
  ASSIGNED: SECRET_SCOPE_GUIDANCE.ASSIGNED.label,
  SUPERVISED: SECRET_SCOPE_GUIDANCE.SUPERVISED.label,
  GLOBAL: SECRET_SCOPE_GUIDANCE.GLOBAL.label,
};

export const OFFLINE_CACHE_POLICY_LABELS: Readonly<Record<OfflineCachePolicy, string>> = {
  FULL_READONLY: OFFLINE_POLICY_GUIDANCE.FULL_READONLY.label,
  DIRECTORY_ONLY: OFFLINE_POLICY_GUIDANCE.DIRECTORY_ONLY.label,
  DISABLED: OFFLINE_POLICY_GUIDANCE.DISABLED.label,
};

export const PORTFOLIO_SCOPE_BADGE_LABELS: Readonly<Record<PortfolioScope, string>> = {
  ALL_CLIENTS: 'Acceso: Toda la cartera',
  ASSIGNED_ONLY: 'Acceso: Solo asignadas',
};

export const NODE_ROLE_LABELS: Readonly<Record<BootstrapResponse['nodeRole'], string>> = {
  UNCONFIGURED: 'Sin configurar',
  SERVER_MAIN: 'PC Principal',
  CLIENT_LAN: 'Estación de Oficina',
  CLIENT_REMOTE: 'Estación Remota',
  CLIENT_HYBRID_BOSS: 'Equipo Híbrido',
};

export const PLAN_TIER_LABELS: Readonly<Record<PlanTier, string>> = {
  PILOT_OPEN: 'Edición Piloto',
  TRIAL: 'Periodo de Prueba',
  INICIAL: 'Plan Inicial',
  ESTUDIO_PRO: 'Plan Estudio Pro',
  CORPORATIVA: 'Plan Corporativa',
  FUNDADOR: 'Plan Fundador',
};

export const LICENSE_STATE_LABELS: Readonly<Record<LicenseLifecycleState, string>> = {
  PILOT_OPEN: 'Activo',
  TRIAL: 'Periodo de Prueba',
  ACTIVE: 'Activa',
  EXPIRING_SOON: 'Por Vencer',
  COMMERCIAL_OFFLINE_GRACE: 'Periodo de Gracia',
  EXPIRED_READONLY: 'Vencida (Solo Lectura)',
};

export const CLIENT_STATUS_LABELS: Readonly<Record<ClientLifecycleStatus, string>> = {
  ACTIVO: 'Activo',
  SUSPENDIDO_TEMPORAL: 'Suspendido Temporal',
  BAJA_DEFINITIVA: 'Baja Definitiva',
  BAJA_OFICIO: 'Baja de Oficio',
  EN_TRAMITE: 'En Trámite',
};

export const TAX_REGIME_LABELS: Readonly<Record<TaxRegime | 'RENTA_4TA', string>> = {
  RMT: 'RMT',
  RE: 'RE',
  RG: 'RG',
  RUS: 'RUS',
  '1RA': '1ra Categoría',
  '4TA': 'Renta 4ta Categoría',
  RENTA_4TA: 'Renta 4ta Categoría',
  SIN_REGIMEN: 'Sin Régimen',
};

export const TAX_REGIME_OPTION_LABELS: Readonly<Record<TaxRegime, string>> = {
  RUS: 'RUS — Nuevo RUS',
  RE: 'RE — Régimen Especial',
  RMT: 'RMT — Régimen MYPE Tributario',
  RG: 'RG — Régimen General',
  '4TA': 'Renta 4ta Categoría',
  '1RA': '1ra Categoría',
  SIN_REGIMEN: 'Sin Régimen',
};

export const PLAME_MODE_LABELS: Readonly<Record<PlameMode, string>> = {
  NO: 'No afecto',
  PLAME: 'PLAME',
  PLAME_AFP: 'PLAME + AFP',
  PLAME_RXH: 'PLAME (RxH 4ta)',
};

export const PDT_710_LABELS: Readonly<
  Record<'NO_APLICA' | 'PENDIENTE' | 'PRESENTADO' | 'EXONERADO', string>
> = {
  NO_APLICA: 'No aplica',
  PENDIENTE: 'Pendiente',
  PRESENTADO: 'Presentado',
  EXONERADO: 'Exonerado',
};

export const NOTE_TYPE_LABELS: Readonly<
  Record<'EXCEL_COMMENT' | 'OPERATIONAL' | 'LIFECYCLE' | 'TAX_ALERT', string>
> = {
  EXCEL_COMMENT: 'Comentario Excel',
  OPERATIONAL: 'Nota Operativa',
  LIFECYCLE: 'Movimiento de Estado',
  TAX_ALERT: 'Alerta Tributaria',
};

export const FINDING_STATUS_LABELS: Readonly<Record<FindingStatus, string>> = {
  ABIERTO: 'Abierto',
  EN_TRIAJE_CONTADOR: 'En Revisión de Contador',
  ESCALADO_JEFE: 'Escalado a Gerencia',
  RESUELTO: 'Resuelto',
  CERRADO: 'Cerrado',
};

export const COLOR_FAMILY_LABELS: Readonly<Record<string, string>> = {
  YELLOW: 'Amarillo',
  RED: 'Rojo',
  GREEN: 'Verde',
  BLUE: 'Azul',
  ORANGE: 'Naranja',
  GRAY: 'Gris',
  NONE: 'Sin relleno',
  OTHER: 'Otro tono',
};

export const VAULT_PORTAL_LABELS: Readonly<Record<VaultPortalCode, string>> = {
  SUNAT_SOL: 'SUNAT SOL',
  SUNAT_DNI: 'SUNAT DNI',
  AFPNET: 'AFPnet',
  ONP: 'ONP',
  DETRACCIONES_BN: 'Banco de la Nación Detracciones',
  SUNAFIL: 'SUNAFIL',
  RNP_OSCE: 'RNP / OSCE',
  SENCICO: 'SENCICO',
  EMAIL_CLIENTE: 'Correo del Cliente',
  CUSTOM: 'Portal Personalizado',
};

/** Traduce el rol técnico a su etiqueta oficial de estudio contable peruano. */
export function formatUserRoleLabel(role: string): string {
  return (USER_ROLE_LABELS as Readonly<Record<string, string>>)[role] ?? role;
}

/** Traduce el alcance de acceso a claves a español contable claro. */
export function formatSecretScopeLabel(scope: string): string {
  return (SECRET_SCOPE_LABELS as Readonly<Record<string, string>>)[scope] ?? scope;
}

/** Traduce la política de trabajo sin conexión a español contable claro. */
export function formatOfflineCachePolicyLabel(policy: string): string {
  return (OFFLINE_CACHE_POLICY_LABELS as Readonly<Record<string, string>>)[policy] ?? policy;
}

/** Traduce el alcance de cartera de Contador de Cartera a español contable sin códigos internos. */
export function formatPortfolioScopeLabel(scope?: string | null): string {
  return scope === 'ASSIGNED_ONLY'
    ? PORTFOLIO_SCOPE_BADGE_LABELS.ASSIGNED_ONLY
    : PORTFOLIO_SCOPE_BADGE_LABELS.ALL_CLIENTS;
}

/** Etiqueta descriptiva para selector de alcance de cartera. */
export function formatPortfolioScopeOptionLabel(scope: PortfolioScope): string {
  return PORTFOLIO_SCOPE_GUIDANCE[scope].label;
}

const PERU_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const PERU_DATE_ONLY_FORMATTER = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** Formatea fecha ISO UTC a zona horaria de Perú (America/Lima). */
export function formatPeruDateTime(isoUtc: string | null | undefined): string {
  if (!isoUtc) return '—';
  const ms = Date.parse(isoUtc);
  if (!Number.isFinite(ms)) return '—';
  return `${PERU_DATE_TIME_FORMATTER.format(new Date(ms))} (Hora Perú)`;
}

/** Formatea fecha SQLite `YYYY-MM-DD` o ISO UTC en formato peruano `dd/mm/aaaa` sin desfase UTC. */
export function formatPeruShortDate(
  isoDate: string | null | undefined,
  fallback = 'No registrada',
): string {
  const raw = (isoDate ?? '').trim();
  if (!raw) return fallback;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  const ms = Date.parse(raw);
  if (Number.isFinite(ms)) return PERU_DATE_ONLY_FORMATTER.format(new Date(ms));
  const prefix = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  return prefix ? `${prefix[3]}/${prefix[2]}/${prefix[1]}` : raw;
}

/** Traduce el rol de nodo de red a lenguaje natural de oficina contable. */
export function formatNodeRoleLabel(nodeRole: string): string {
  return (NODE_ROLE_LABELS as Readonly<Record<string, string>>)[nodeRole] ?? nodeRole;
}

/** Traduce el nivel de plan comercial. */
export function formatPlanTierLabel(tier: string): string {
  return (PLAN_TIER_LABELS as Readonly<Record<string, string>>)[tier] ?? tier;
}

/** Traduce el estado del ciclo de vida de licencia. */
export function formatLicenseStateLabel(state: string): string {
  return (LICENSE_STATE_LABELS as Readonly<Record<string, string>>)[state] ?? state;
}

/** Formatea plan y estado evitando redundancias como PILOT_OPEN (PILOT_OPEN). */
export function formatLicenseBadgeLabel(tier: string, state: string): string {
  if (tier === 'PILOT_OPEN' && state === 'PILOT_OPEN') {
    return 'Plan Piloto Abierto (Activo)';
  }
  return `${formatPlanTierLabel(tier)} (${formatLicenseStateLabel(state)})`;
}

/** Traduce el estado tributario/operativo de una empresa cliente. */
export function formatClientStatusLabel(status: string): string {
  return (CLIENT_STATUS_LABELS as Readonly<Record<string, string>>)[status] ?? status;
}

/** Traduce el régimen tributario para visualización en pantallas e importador. */
export function formatTaxRegimeLabel(regime: string): string {
  return (TAX_REGIME_LABELS as Readonly<Record<string, string>>)[regime] ?? regime;
}

/** Traduce el régimen tributario con nombre descriptivo completo para desplegables (<select>). */
export function formatTaxRegimeOptionLabel(regime: string): string {
  return (TAX_REGIME_OPTION_LABELS as Readonly<Record<string, string>>)[regime] ?? regime;
}

/** Traduce la modalidad PLAME interna a etiqueta legible en español contable. */
export function formatPlameModeLabel(mode: string): string {
  return (PLAME_MODE_LABELS as Readonly<Record<string, string>>)[mode] ?? mode;
}

/** Traduce el estado de PDT 710 Renta Anual a español contable claro. */
export function formatPdt710Label(state: string | null | undefined): string {
  if (!state) return PDT_710_LABELS.NO_APLICA;
  return (PDT_710_LABELS as Readonly<Record<string, string>>)[state] ?? state;
}

/** Traduce el tipo técnico de nota en Ficha 360° a etiqueta clara en español. */
export function formatNoteTypeLabel(noteType: string): string {
  return (NOTE_TYPE_LABELS as Readonly<Record<string, string>>)[noteType] ?? noteType;
}

/** Traduce códigos de portal oficiales (SUNAT/externos) o bóveda a nombre legible. */
export function formatOfficialPortalLabel(portalCode: string): string {
  const official = OFFICIAL_PORTALS_CATALOG.find((p) => p.portalCode === portalCode);
  if (official) return official.displayName;
  return formatVaultPortalLabel(portalCode);
}

/** Traduce el estado de triaje de hallazgos tributarios. */
export function formatFindingStatusLabel(status: string): string {
  return (FINDING_STATUS_LABELS as Readonly<Record<string, string>>)[status] ?? status;
}

/** Traduce la familia de color detectada en reglas visuales del importador Excel. */
export function formatColorFamilyLabel(family: string): string {
  return COLOR_FAMILY_LABELS[family] ?? 'Otro tono';
}

/** Traduce códigos internos de portal en credenciales a nombres legibles en español. */
export function formatVaultPortalLabel(portalCode: string): string {
  return (VAULT_PORTAL_LABELS as Readonly<Record<string, string>>)[portalCode] ?? portalCode;
}

export interface OfficialLaunchTarget {
  portalCode: OfficialPortalCode;
  preferAlternative?: boolean;
  dualChoice?: 'RNP_OSCE' | 'SENCICO';
}

const VAULT_TO_OFFICIAL_PORTAL: Readonly<Record<VaultPortalCode, OfficialLaunchTarget | null>> = {
  SUNAT_SOL: { portalCode: 'SUNAT_SOL_BUZON' },
  SUNAT_DNI: { portalCode: 'SUNAT_SOL_BUZON', preferAlternative: true },
  AFPNET: { portalCode: 'EXT_AFPNET' },
  ONP: { portalCode: 'EXT_ONP' },
  DETRACCIONES_BN: { portalCode: 'EXT_BN_DETRACCIONES' },
  SUNAFIL: { portalCode: 'EXT_SUNAFIL', preferAlternative: true },
  RNP_OSCE: { portalCode: 'EXT_RNP_OSCE_SENCICO', dualChoice: 'RNP_OSCE' },
  SENCICO: { portalCode: 'EXT_RNP_OSCE_SENCICO', dualChoice: 'SENCICO' },
  EMAIL_CLIENTE: { portalCode: 'EXT_EMAIL_CLIENTE' },
  CUSTOM: null,
};

/** Resuelve el portal oficial y opciones de lanzamiento que corresponden a un codigo de boveda. */
export function resolveOfficialPortalForVaultEntry(
  portalCode: VaultPortalCode,
): OfficialLaunchTarget | null {
  return VAULT_TO_OFFICIAL_PORTAL[portalCode] ?? null;
}

export interface VaultUsernameFieldMeta {
  label: string;
  placeholder: string;
  optional: boolean;
  helpText: string;
}

const VAULT_USERNAME_META: Readonly<Record<VaultPortalCode, VaultUsernameFieldMeta>> = {
  SUNAT_SOL: {
    label: 'Usuario SOL',
    placeholder: 'Ej. JPEREZ20',
    optional: false,
    helpText: 'Usuario secundario o principal generado en SUNAT Operaciones en Línea.',
  },
  SUNAT_DNI: {
    label: 'N° de DNI (opcional)',
    placeholder: '8 dígitos, ej. 40123456',
    optional: true,
    helpText: 'Para contribuyentes de 4ta Categoría que ingresan por la pestaña DNI de SUNAT.',
  },
  AFPNET: {
    label: 'Usuario AFPnet',
    placeholder: 'Usuario asignado en AFPnet',
    optional: false,
    helpText: 'Identificador del empleador para presentar planillas AFPnet.',
  },
  ONP: {
    label: 'Usuario / N° Documento ONP',
    placeholder: 'N° de documento o usuario ONP',
    optional: false,
    helpText: 'Acceso al portal Tu Zona Segura ONP.',
  },
  DETRACCIONES_BN: {
    label: 'Usuario / N° Cuenta BN (opcional)',
    placeholder: 'Ej. usuario o N° cuenta 00-...',
    optional: true,
    helpText: 'Usuario del Banco de la Nación o referencia de cuenta de detracciones.',
  },
  SUNAFIL: {
    label: 'Usuario Casilla SUNAFIL (opcional)',
    placeholder: 'Dejar vacío si usa SSO Clave SOL',
    optional: true,
    helpText: 'Si la casilla entra con Clave SOL, puedes dejar este campo vacío.',
  },
  RNP_OSCE: {
    label: 'RUC / Usuario RNP - OSCE',
    placeholder: 'RUC de 11 dígitos o usuario RNP',
    optional: false,
    helpText: 'Identificador para el Registro Nacional de Proveedores (OSCE).',
  },
  SENCICO: {
    label: 'Usuario SENCICO',
    placeholder: 'RUC o usuario SENCICO',
    optional: false,
    helpText: 'Identificador para declaraciones ante SENCICO.',
  },
  EMAIL_CLIENTE: {
    label: 'Correo electrónico del cliente',
    placeholder: 'Ej. gerencia@empresa.pe',
    optional: false,
    helpText: 'Dirección completa del correo web del cliente.',
  },
  CUSTOM: {
    label: 'Usuario o identificador (opcional)',
    placeholder: 'Usuario, correo o código de acceso',
    optional: true,
    helpText: 'Identificador requerido por el portal externo personalizado.',
  },
};

/** Devuelve etiqueta, placeholder y ayuda contextual por tipo de portal en bóveda. */
export function getVaultUsernameFieldMeta(portalCode: VaultPortalCode): VaultUsernameFieldMeta {
  return VAULT_USERNAME_META[portalCode] ?? VAULT_USERNAME_META.CUSTOM;
}

/** Formatea el usuario visible de una credencial evitando mostrar `---`. */
export function formatVaultUsernameDisplay(
  portalCode: VaultPortalCode,
  usernamePlain?: string | null,
  usernameMasked?: string | null,
): string {
  const plain = (usernamePlain ?? '').trim();
  if (plain) return plain;
  const masked = (usernameMasked ?? '').trim();
  if (masked) return masked;
  return VAULT_USERNAME_META[portalCode]?.optional ? 'No requerido' : 'Sin usuario';
}

/** Formatea conteo de filas en singular/plural correcto en español. */
export function formatRowCount(count: number): string {
  return count === 1 ? '1 fila' : `${count} filas`;
}

const SPANISH_MONTH_LABELS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const SUNAT_SCHEDULE_TYPE_LABELS = {
  GENERAL: 'Cronograma General Mensual SUNAT',
  BUENOS_CONTRIBUYENTES: 'Buenos Contribuyentes',
  PLAME: 'PLAME',
  SIRE: 'SIRE',
  RENTA_ANUAL: 'Renta Anual',
} as const;

/** Formatea períodos YYYY-MM en español claro para contadores (ej. 'Diciembre 2026 (2026-12)'). */
export function formatPeriodYmLabel(periodYm: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(periodYm.trim());
  if (!match) return periodYm || '—';
  const year = match[1]!;
  const monthIdx = Number(match[2]) - 1;
  const monthName = SPANISH_MONTH_LABELS[monthIdx];
  return monthName ? `${monthName} ${year} (${year}-${match[2]})` : periodYm;
}

/** Traduce códigos técnicos de cronogramas SUNAT a etiquetas claras en español. */
export function formatSunatScheduleTypeLabel(scheduleType: string): string {
  return (
    (SUNAT_SCHEDULE_TYPE_LABELS as Readonly<Record<string, string>>)[scheduleType] ?? scheduleType
  );
}

/** Formatea en singular/plural correcto el botón de columnas vacías del Paso 3. */
export function formatEmptyColumnsToggleLabel(count: number, expanded: boolean): string {
  const noun = count === 1 ? '1 columna vacía' : `${count} columnas vacías`;
  return expanded ? `Ocultar ${noun} sin datos` : `Mostrar ${noun} sin datos`;
}

const EXACT_HEX_COLOR_LABELS: Readonly<Record<string, string>> = {
  FFFF00: 'Amarillo',
  FFF2CC: 'Amarillo suave',
  FFFFCC: 'Amarillo claro',
  FFE699: 'Amarillo cálido',
  FF0000: 'Rojo',
  F4CCCC: 'Rojo suave',
  FADBD8: 'Rojo claro',
  E2EFD9: 'Verde claro',
  E2EFDA: 'Verde claro',
  D9EAD3: 'Verde menta',
  C6E0B4: 'Verde medio',
  A9D08E: 'Verde oliva',
  '00B050': 'Verde intenso',
  '66FF66': 'Verde intenso',
  D9E1F2: 'Celeste',
  DDEBF7: 'Celeste',
  B4C6E7: 'Azul suave',
  '8EA9DB': 'Azul medio',
  '0070C0': 'Azul intenso',
  FCE4D6: 'Naranja suave',
  F8CBAD: 'Naranja suave',
  F4B084: 'Naranja medio',
  F79646: 'Naranja',
  D9D9D9: 'Gris',
  DADADA: 'Gris',
  EDEDED: 'Gris',
  BFBFBF: 'Gris medio',
  A6A6A6: 'Gris oscuro',
};

/** Resuelve un nombre legible y diferenciado en español para un color hexadecimal de Excel. */
export function resolveHexColorLabel(
  hex: string | null | undefined,
  family?: string | null,
): string {
  const clean = (hex ?? '').replace(/^#/, '').trim().toUpperCase();
  if (/^[0-9A-F]{6}$/.test(clean)) {
    const exact = EXACT_HEX_COLOR_LABELS[clean];
    if (exact) return exact;
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    if (r >= 248 && g >= 248 && b >= 248) return 'Sin relleno';
    if (Math.max(r, g, b) - Math.min(r, g, b) <= 16) {
      const avg = (r + g + b) / 3;
      return avg >= 220 ? 'Gris claro' : avg >= 170 ? 'Gris' : 'Gris oscuro';
    }
    if (r >= 170 && g <= 95 && b <= 95 && r - g >= 75) return 'Rojo';
    if (r >= 200 && r - g >= 25 && Math.abs(g - b) <= 22 && b >= g - 12) return 'Rojo suave';
    if (r >= 200 && g >= 100 && g < 165 && b <= 95) return 'Naranja';
    if (r >= 220 && g >= 145 && g < 235 && b >= 105 && r - b >= 30 && r - g >= (g - b) * 0.7) {
      return 'Naranja suave';
    }
    if (g >= 140 && g > r + 6 && g > b + 10) {
      if (r >= 210) return 'Verde claro';
      if (r >= 180) return 'Verde medio';
      if (g - r >= 70 && b <= 115) return 'Verde intenso';
      return 'Verde';
    }
    if (r >= 190 && g >= 165 && b <= 170 && r >= g - 6) return 'Amarillo';
    if (r >= 220 && g >= 205 && b <= 220 && g - b >= 18 && r >= g - 6) return 'Amarillo suave';
    if (b >= 150 && b > r + 18 && b >= g) {
      return (r + g) / 2 >= 205 ? 'Celeste' : 'Azul';
    }
    if (r > g + 18 && b > g + 18) {
      return (r + b) / 2 >= 205 ? 'Lila suave' : 'Morado';
    }
    const avg = (r + g + b) / 3;
    return avg >= 215 ? 'Tono claro suave' : avg >= 155 ? 'Tono medio suave' : 'Tono oscuro';
  }
  if (family && COLOR_FAMILY_LABELS[family]) return COLOR_FAMILY_LABELS[family]!;
  return 'Tono claro suave';
}

/** Construye etiquetas humanas únicas para cada tono de una paleta Excel sin exponer códigos hex. */
export function buildPaletteColorLabels(
  items: ReadonlyArray<{ hex: string; family?: string | null }>,
): Record<string, string> {
  const baseLabels = items.map((item) => ({
    hex: item.hex,
    label: resolveHexColorLabel(item.hex, item.family),
  }));
  const counts = new Map<string, number>();
  for (const item of baseLabels) {
    counts.set(item.label, (counts.get(item.label) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const out: Record<string, string> = {};
  for (const item of baseLabels) {
    if ((counts.get(item.label) ?? 0) <= 1) {
      out[item.hex] = item.label;
      continue;
    }
    const idx = (seen.get(item.label) ?? 0) + 1;
    seen.set(item.label, idx);
    out[item.hex] = idx === 1 ? item.label : `${item.label} (tono ${idx})`;
  }
  return out;
}
