import {
  OFFLINE_POLICY_GUIDANCE,
  OFFICIAL_PORTALS_CATALOG,
  PORTFOLIO_SCOPE_GUIDANCE,
  SECRET_SCOPE_GUIDANCE,
  type ClientLifecycleStatus,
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

/** Formatea una fecha ISO UTC a zona horaria de Perú (America/Lima). */
export function formatPeruDateTime(isoUtc: string | null | undefined): string {
  if (!isoUtc) return '—';
  const ms = Date.parse(isoUtc);
  if (!Number.isFinite(ms)) return '—';
  return `${PERU_DATE_TIME_FORMATTER.format(new Date(ms))} (Hora Perú)`;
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
  return expanded ? `Ocultar ${noun} sin datos` : `Mostrar ${noun} sin datos (COL_XX)`;
}

/** Resuelve un nombre legible en español para un color hexadecimal de Excel. */
export function resolveHexColorLabel(
  hex: string | null | undefined,
  family?: string | null,
): string {
  if (family && family !== 'OTHER' && COLOR_FAMILY_LABELS[family]) {
    if (family !== 'NONE' || !hex) return COLOR_FAMILY_LABELS[family]!;
  }
  const clean = (hex ?? '').replace(/^#/, '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 'Otro tono';
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (r >= 245 && g >= 245 && b >= 245) return 'Sin relleno';
  if (Math.max(r, g, b) - Math.min(r, g, b) <= 18) return 'Gris';
  if (r > 180 && g < 110 && b < 110) return 'Rojo';
  if (r > 200 && g > 185 && b < 145) return 'Amarillo';
  if (r > 200 && g >= 110 && g <= 185 && b < 110) return 'Naranja';
  if (g >= r && g >= b && g > 120) return 'Verde';
  if (b > r + 20 && b > 130) return 'Azul';
  return 'Otro tono';
}
