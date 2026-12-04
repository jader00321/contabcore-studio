import {
  OFFLINE_CACHE_POLICIES,
  ROLE_CAPABILITIES,
  SECRET_SCOPES,
  isRolePolicyCombinationValid,
  type OfflineCachePolicy,
  type PortfolioScope,
  type SecretScope,
  type UserRole,
} from './roles-matrix';

export interface RolePolicyValues {
  canViewSecretsDirect: boolean;
  secretScope: SecretScope;
  offlineCachePolicy: OfflineCachePolicy;
  portfolioScope?: PortfolioScope;
}

export interface RoleGuidanceSpec {
  readonly role: UserRole;
  readonly label: string;
  readonly summary: string;
  readonly modules: readonly string[];
  readonly capabilities: readonly string[];
  readonly restrictions: readonly string[];
  readonly defaults: RolePolicyValues;
  readonly allowsDirectSecretsToggle: boolean;
  readonly allowedSecretScopes: readonly SecretScope[];
  readonly allowedOfflinePolicies: readonly OfflineCachePolicy[];
}

export interface PolicyOptionGuidanceSpec<T extends string = string> {
  readonly code: T;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly securityNote: string;
}
export type SecretScopeGuidanceSpec = PolicyOptionGuidanceSpec<SecretScope>;
export type OfflinePolicyGuidanceSpec = PolicyOptionGuidanceSpec<OfflineCachePolicy>;

export interface DisabledPolicyOptions {
  readonly canViewSecretsDisabled: boolean;
  readonly canViewSecretsReason: string | null;
  readonly disabledSecretScopes: Readonly<Partial<Record<SecretScope, string>>>;
  readonly disabledOfflinePolicies: Readonly<Partial<Record<OfflineCachePolicy, string>>>;
}

export interface LiveRoleGuidance {
  readonly roleLabel: string;
  readonly roleSummary: string;
  readonly modules: readonly string[];
  readonly canDo: readonly string[];
  readonly restricted: readonly string[];
  readonly warnings: readonly string[];
  readonly isValid: boolean;
}

const mkRole = (
  role: UserRole,
  label: string,
  summary: string,
  modulesPipe: string,
  capabilitiesPipe: string,
  restrictionsPipe: string,
  defaults: RolePolicyValues,
  allowsDirectSecretsToggle: boolean,
  allowedSecretScopes: readonly SecretScope[],
): RoleGuidanceSpec => ({
  role,
  label,
  summary,
  modules: modulesPipe.split('|'),
  capabilities: capabilitiesPipe.split('|'),
  restrictions: restrictionsPipe.split('|'),
  defaults,
  allowsDirectSecretsToggle,
  allowedSecretScopes,
  allowedOfflinePolicies: ROLE_CAPABILITIES[role].allowedOfflinePolicies,
});

export const ROLE_GUIDANCE_CATALOG: Readonly<Record<UserRole, RoleGuidanceSpec>> = {
  SUPERADMIN: mkRole(
    'SUPERADMIN',
    'Jefe del Estudio',
    'Dirección total del estudio, bóveda, usuarios, respaldos y decisiones finales.',
    'Tablero 0-9|Multi-Sesión|Campañas y Semáforo|Centro Jerárquico|Importador Excel|Administración y Respaldos|Auditoría Inmutable|Mantenimiento Técnico (solo lectura)',
    'Acceso completo a la totalidad de empresas y gestión integral de su estado tributario.|Crear y editar usuarios, roles, Marca Blanca, licencia y equipos autorizados.|Aprobar o revocar Pases Temporales, emitir Órdenes Directas y decidir hallazgos escalados.|Ejecutar respaldos (equipo principal, memoria USB y Google Drive) y restaurar copias de respaldo.|Consultar la bitácora completa y ejecutar la verificación de integridad de la bitácora.',
    'Ningún rol puede eliminar empresas físicamente de la base de datos.|No ejecuta comandos técnicos de mantenimiento de base de datos (exclusivos de Soporte Técnico).|No solicita Pases Temporales porque cuenta con acceso administrativo directo.|No puede desactivar ni rebajar su propia cuenta si es el último Jefe del Estudio activo.',
    { canViewSecretsDirect: true, secretScope: 'GLOBAL', offlineCachePolicy: 'FULL_READONLY' },
    true,
    ['ASSIGNED', 'SUPERVISED', 'GLOBAL', 'NONE'],
  ),
  OPERATIONAL_ADMIN: mkRole(
    'OPERATIONAL_ADMIN',
    'Contador Principal',
    'Supervisión operativa de cartera, campañas, importación Excel, pases y revisión de hallazgos.',
    'Tablero 0-9|Multi-Sesión|Campañas y Semáforo|Centro Jerárquico|Importador Excel|Administración (Red y Respaldo en equipo principal)|Auditoría Inmutable (operativa)',
    'Acceso operativo completo a empresas, alta/edición, importación Excel y asignación de carteras.|Gestionar campañas mensuales, cronogramas SUNAT y aprobar o revocar Pases Temporales.|Revisar hallazgos del equipo, escalarlos al Jefe del Estudio y consultar reportes ejecutivos.|Generar códigos de vinculación, desbloquear PIN de usuarios y respaldar desde la PC Principal.',
    'No crea ni edita usuarios/roles, Marca Blanca, licencia ni revoca equipos o memorias USB.|No restaura copias de respaldo del estudio ni emite Órdenes Directas.|No cierra en última instancia hallazgos escalados al Jefe ni accede a mantenimiento técnico.|En Auditoría no ve eventos reservados ni verifica integridad; respaldos bloqueados fuera de PC Principal.',
    { canViewSecretsDirect: true, secretScope: 'SUPERVISED', offlineCachePolicy: 'FULL_READONLY' },
    true,
    ['SUPERVISED', 'GLOBAL', 'ASSIGNED', 'NONE'],
  ),
  TRUSTED_REMOTE_ADMIN: mkRole(
    'TRUSTED_REMOTE_ADMIN',
    'Supervisor Remoto',
    'Supervisor de confianza desde estación remota o cartera asignada sin facultades administrativas.',
    'Tablero 0-9|Multi-Sesión|Campañas y Semáforo|Centro Jerárquico',
    'Trabajar portales SUNAT y plataformas externas sobre su cartera asignada (o la totalidad del estudio si tiene alcance completo).|Ver y copiar contraseñas de su alcance si tiene acceso directo, o solicitar Pases Temporales si opera sin clave visible.|Reportar hallazgos tributarios y atender Órdenes Directas asignadas.',
    'Sin acceso a Importador Excel, Administración, Respaldos, Auditoría ni Mantenimiento Técnico.|No crea ni edita empresas, no cambia estados tributarios ni asigna carteras.|No aprueba Pases Temporales, no realiza triaje de hallazgos ni emite Órdenes Directas.|Prohibido realizar copias de respaldo locales, en memoria USB o en Google Drive.',
    { canViewSecretsDirect: true, secretScope: 'ASSIGNED', offlineCachePolicy: 'FULL_READONLY' },
    true,
    ['ASSIGNED', 'GLOBAL', 'NONE'],
  ),
  ACCOUNTANT_WORKER: mkRole(
    'ACCOUNTANT_WORKER',
    'Contador de Cartera',
    'Especialista contable que declara y archiva constancias bajo Cero Confianza. Accede por defecto a toda la cartera; opcionalmente puede limitarse a empresas asignadas.',
    'Tablero 0-9 (toda la cartera o solo asignadas)|Multi-Sesión|Campañas y Semáforo|Centro Jerárquico',
    'Consultar fichas, notas e historial de todas las empresas del estudio por defecto (o solo empresas asignadas si está restringido).|Usar ingreso automático seguro sin ver la contraseña para declarar y archivar constancias.|Solicitar Pases Temporales justificados cuando requiera consultar una clave puntual.|Reportar hallazgos tributarios y cumplir Órdenes Directas recibidas.',
    'Prohibido ver o copiar contraseñas directamente sin un Pase Temporal aprobado.|Prohibida la copia completa sin conexión con notas o contraseñas en su equipo.|Sin acceso a alta/edición de clientes, carteras, Importador, Administración ni Auditoría.',
    { canViewSecretsDirect: false, secretScope: 'NONE', offlineCachePolicy: 'DIRECTORY_ONLY' },
    false,
    ['NONE'],
  ),
  TECH_SUPPORT: mkRole(
    'TECH_SUPPORT',
    'Soporte Técnico',
    'Técnico autorizado únicamente para diagnóstico y mantenimiento seguro de la base de datos sin ver clientes.',
    'Mantenimiento Técnico (acceso con clave técnica)',
    'Consultar métricas técnicas de salud y tamaño de la base de datos.|Ejecutar operaciones seguras preautorizadas (con respaldo preventivo automático previo al compactar).|Exportar registros técnicos depurados sin datos fiscales ni contraseñas.',
    'Acceso bloqueado por completo a clientes, bóveda, portales, campañas, tablero, jerarquía y bitácora.|Prohibido ver contraseñas, solicitar Pases Temporales o guardar datos para trabajo sin conexión.|Prohibido ejecutar consultas libres sobre la base de datos o restaurar copias de respaldo.',
    { canViewSecretsDirect: false, secretScope: 'NONE', offlineCachePolicy: 'DISABLED' },
    false,
    ['NONE'],
  ),
};

const parseOptionMap = <T extends string>(
  rows: readonly string[],
): Readonly<Record<T, PolicyOptionGuidanceSpec<T>>> =>
  Object.fromEntries(
    rows.map((row) => {
      const [code, label, shortLabel, description, securityNote] = row.split('|') as [
        T,
        string,
        string,
        string,
        string,
      ];
      return [code, { code, label, shortLabel, description, securityNote }];
    }),
  ) as Readonly<Record<T, PolicyOptionGuidanceSpec<T>>>;

export const SECRET_SCOPE_GUIDANCE = parseOptionMap<SecretScope>([
  'NONE|Sin acceso directo (Solo ingreso automático seguro / Pase Temporal)|Sin acceso directo|Nunca ve contraseñas por su cuenta; ingresa con auto-relleno seguro y puede pedir Pase Temporal si su rol lo permite.|Obligatorio para Contador de Cartera y Soporte Técnico.',
  'ASSIGNED|Solo clientes de su cartera asignada|Solo cartera asignada|Permite ver y copiar temporalmente solo las claves de empresas asignadas activamente al usuario.|Requiere activar la opción de ver claves sin Pase Temporal.',
  'SUPERVISED|Cartera supervisada del equipo (Estudio operativo)|Cartera supervisada|Habilita acceso directo a las contraseñas de la cartera operativa supervisada del estudio.|Disponible únicamente para Contador Principal y Jefe del Estudio.',
  'GLOBAL|Estudio completo (Todas las empresas)|Estudio completo|Permite consultar claves de todas las empresas registradas dejando registro obligatorio en Auditoría.|Nivel máximo de acceso; recomendado únicamente para Gerencia o supervisión autorizada.',
]);

export const OFFLINE_POLICY_GUIDANCE = parseOptionMap<OfflineCachePolicy>([
  'FULL_READONLY|Copia completa cifrada en equipo (Solo lectura)|Copia completa cifrada|Si se corta internet o la red, conserva copia cifrada protegida en Windows en solo lectura con clientes, notas y claves según su alcance.|Bloqueado por seguridad para Contador de Cartera y Soporte Técnico.',
  'DIRECTORY_ONLY|Solo directorio básico de clientes (Sin notas ni claves)|Solo directorio básico|Ante un corte de red, solo consulta datos básicos de identificación de su cartera permitida sin notas internas ni contraseñas.|Opción recomendada para Contadores de Cartera.',
  'DISABLED|Sin acceso sin conexión (Solo en línea)|Solo en línea|No guarda datos locales sin red; si cae la conexión con la PC Principal debe restablecerla para operar.|Obligatorio para Soporte Técnico; ideal en equipos compartidos.',
]);

export const PORTFOLIO_SCOPE_GUIDANCE = parseOptionMap<PortfolioScope>([
  'ALL_CLIENTS|Todas las empresas del estudio (por defecto)|Toda la cartera|Consulta fichas, notas y opera con ingreso automático en todas las empresas del estudio sin requerir asignación previa.|Mantiene Cero Confianza: sin acceso directo a contraseñas ni respaldo completo sin conexión.',
  'ASSIGNED_ONLY|Solo empresas asignadas específicamente|Solo asignadas|Restringe su visibilidad operativa exclusivamente a las empresas asignadas a su cartera por el Jefe del Estudio o Contador Principal.|Útil para especialistas dedicados únicamente a una subcartera específica.',
]);

export const getRecommendedPolicyForRole = (role: UserRole): RolePolicyValues => ({
  ...ROLE_GUIDANCE_CATALOG[role].defaults,
});
export const reconcilePolicyOnRoleChange = (role: UserRole): RolePolicyValues =>
  getRecommendedPolicyForRole(role);

/** Retorna las opciones bloqueadas por seguridad y su motivo en espanol contable por rol. */
export function getDisabledPolicyOptionsForRole(role: UserRole): DisabledPolicyOptions {
  const spec = ROLE_GUIDANCE_CATALOG[role];
  const disabledSecretScopes: Partial<Record<SecretScope, string>> = {};
  for (const sc of SECRET_SCOPES) {
    if (!spec.allowedSecretScopes.includes(sc)) {
      disabledSecretScopes[sc] = `No disponible para el rol ${spec.label}.`;
    }
  }
  const disabledOfflinePolicies: Partial<Record<OfflineCachePolicy, string>> = {};
  for (const pol of OFFLINE_CACHE_POLICIES) {
    if (!spec.allowedOfflinePolicies.includes(pol)) {
      disabledOfflinePolicies[pol] = `Bloqueado automáticamente por seguridad para ${spec.label}.`;
    }
  }
  const canViewSecretsReason = spec.allowsDirectSecretsToggle
    ? null
    : role === 'TECH_SUPPORT'
      ? 'Bloqueado por seguridad: Soporte Técnico no accede a clientes ni a la bóveda de claves.'
      : 'Bloqueado por seguridad: Contador de Cartera usa ingreso automático seguro y solo puede ver claves con Pase Temporal aprobado.';
  return {
    canViewSecretsDisabled: !spec.allowsDirectSecretsToggle,
    canViewSecretsReason,
    disabledSecretScopes,
    disabledOfflinePolicies,
  };
}

/** Construye el resumen vivo en espanol contable de capacidades, bloqueos y advertencias de la combinacion elegida. */
export function buildLiveRoleGuidance(role: UserRole, policy: RolePolicyValues): LiveRoleGuidance {
  const spec = ROLE_GUIDANCE_CATALOG[role];
  const valid = isRolePolicyCombinationValid(
    role,
    policy.canViewSecretsDirect,
    policy.secretScope,
    policy.offlineCachePolicy,
  );
  const warnings = valid
    ? []
    : [
        policy.canViewSecretsDirect && policy.secretScope === 'NONE'
          ? 'Si habilita ver claves sin Pase Temporal, debe elegir un alcance distinto a Sin acceso directo.'
          : `La combinación elegida no está permitida por seguridad para el rol ${spec.label}.`,
      ];
  const secretLine =
    role === 'TECH_SUPPORT'
      ? 'Acceso nulo a la bóveda de claves y portales tributarios.'
      : policy.canViewSecretsDirect
        ? `Visibilidad directa de contraseñas: ${SECRET_SCOPE_GUIDANCE[policy.secretScope].shortLabel} (copia protegida con limpieza automática en 30 segundos).`
        : 'Ingreso automático seguro sin mostrar contraseñas; requiere Pase Temporal aprobado si necesita ver una clave.';
  const portfolioLine =
    role === 'ACCOUNTANT_WORKER'
      ? [
          `Alcance de cartera: ${PORTFOLIO_SCOPE_GUIDANCE[policy.portfolioScope === 'ASSIGNED_ONLY' ? 'ASSIGNED_ONLY' : 'ALL_CLIENTS'].label}.`,
        ]
      : [];
  return {
    roleLabel: spec.label,
    roleSummary: spec.summary,
    modules: spec.modules,
    canDo: [
      ...spec.capabilities,
      ...portfolioLine,
      secretLine,
      `Sin conexión: ${OFFLINE_POLICY_GUIDANCE[policy.offlineCachePolicy].shortLabel}.`,
    ],
    restricted: spec.restrictions,
    warnings,
    isValid: valid,
  };
}
