export const USER_ROLES = [
  'SUPERADMIN',
  'OPERATIONAL_ADMIN',
  'TRUSTED_REMOTE_ADMIN',
  'ACCOUNTANT_WORKER',
  'TECH_SUPPORT',
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const TEMP_PASS_DURATIONS = ['15_MIN', '30_MIN', '2_HOURS', 'END_OF_SHIFT'] as const;
export type TempPassDuration = (typeof TEMP_PASS_DURATIONS)[number];

export const OFFLINE_CACHE_POLICIES = ['FULL_READONLY', 'DIRECTORY_ONLY', 'DISABLED'] as const;
export type OfflineCachePolicy = (typeof OFFLINE_CACHE_POLICIES)[number];

export const SECRET_SCOPES = ['NONE', 'ASSIGNED', 'SUPERVISED', 'GLOBAL'] as const;
export type SecretScope = (typeof SECRET_SCOPES)[number];

export const PORTFOLIO_SCOPES = ['ALL_CLIENTS', 'ASSIGNED_ONLY'] as const;
export type PortfolioScope = (typeof PORTFOLIO_SCOPES)[number];

export interface RoleCapabilitySpec {
  readonly portfolioScope:
    'GLOBAL' | 'SUPERVISED_OR_GLOBAL' | 'ASSIGNED_OR_GLOBAL' | 'ASSIGNED_ONLY' | 'NONE';
  readonly secretVisibility:
    | 'DIRECT_MEMORY'
    | 'CONFIGURABLE_SUPERVISED'
    | 'SCOPED_MEMORY'
    | 'BLIND_OR_TEMP_PASS'
    | 'FORBIDDEN';
  readonly clipboardCopyAllowed: boolean;
  readonly canApproveTempPasses: boolean;
  readonly canRequestTempPasses: boolean;
  readonly allowedOfflinePolicies: readonly OfflineCachePolicy[];
  readonly defaultOfflineCachePolicy: OfflineCachePolicy;
  readonly canManageLifecycle: 'FULL' | 'PROPOSE_OR_TRAMITE' | 'NONE';
  readonly canDeleteClientsPhysically: false;
  readonly canAssignPortfolios: boolean;
  readonly canEmitDirectOrders: boolean;
  readonly canTriageAndEscalateFindings: boolean;
  readonly canReportFindings: boolean;
  readonly backupPrivilege:
    'FULL_ALL_TARGETS' | 'MAIN_SERVER_ONLY' | 'PRE_MAINTENANCE_MAIN_ONLY' | 'FORBIDDEN';
  readonly auditScope:
    'GLOBAL_IMMUTABLE' | 'TEAM_OPERATIONAL' | 'OWN_ACTIVITY' | 'TECHNICAL_SANITIZED';
  readonly sqliteDiagnosticAccess: 'SUPERVISION' | 'PRIMARY_TECH_KEY' | 'NONE';
}

export const ROLE_CAPABILITIES: Readonly<Record<UserRole, RoleCapabilitySpec>> = {
  SUPERADMIN: {
    portfolioScope: 'GLOBAL',
    secretVisibility: 'DIRECT_MEMORY',
    clipboardCopyAllowed: true,
    canApproveTempPasses: true,
    canRequestTempPasses: false,
    allowedOfflinePolicies: ['FULL_READONLY', 'DIRECTORY_ONLY', 'DISABLED'],
    defaultOfflineCachePolicy: 'FULL_READONLY',
    canManageLifecycle: 'FULL',
    canDeleteClientsPhysically: false,
    canAssignPortfolios: true,
    canEmitDirectOrders: true,
    canTriageAndEscalateFindings: true,
    canReportFindings: true,
    backupPrivilege: 'FULL_ALL_TARGETS',
    auditScope: 'GLOBAL_IMMUTABLE',
    sqliteDiagnosticAccess: 'SUPERVISION',
  },
  OPERATIONAL_ADMIN: {
    portfolioScope: 'SUPERVISED_OR_GLOBAL',
    secretVisibility: 'CONFIGURABLE_SUPERVISED',
    clipboardCopyAllowed: true,
    canApproveTempPasses: true,
    canRequestTempPasses: false,
    allowedOfflinePolicies: ['FULL_READONLY', 'DIRECTORY_ONLY', 'DISABLED'],
    defaultOfflineCachePolicy: 'FULL_READONLY',
    canManageLifecycle: 'PROPOSE_OR_TRAMITE',
    canDeleteClientsPhysically: false,
    canAssignPortfolios: true,
    canEmitDirectOrders: false,
    canTriageAndEscalateFindings: true,
    canReportFindings: true,
    backupPrivilege: 'MAIN_SERVER_ONLY',
    auditScope: 'TEAM_OPERATIONAL',
    sqliteDiagnosticAccess: 'NONE',
  },
  TRUSTED_REMOTE_ADMIN: {
    portfolioScope: 'ASSIGNED_OR_GLOBAL',
    secretVisibility: 'SCOPED_MEMORY',
    clipboardCopyAllowed: true,
    canApproveTempPasses: false,
    canRequestTempPasses: false,
    allowedOfflinePolicies: ['FULL_READONLY', 'DIRECTORY_ONLY', 'DISABLED'],
    defaultOfflineCachePolicy: 'FULL_READONLY',
    canManageLifecycle: 'NONE',
    canDeleteClientsPhysically: false,
    canAssignPortfolios: false,
    canEmitDirectOrders: false,
    canTriageAndEscalateFindings: false,
    canReportFindings: true,
    backupPrivilege: 'FORBIDDEN',
    auditScope: 'OWN_ACTIVITY',
    sqliteDiagnosticAccess: 'NONE',
  },
  ACCOUNTANT_WORKER: {
    portfolioScope: 'ASSIGNED_OR_GLOBAL',
    secretVisibility: 'BLIND_OR_TEMP_PASS',
    clipboardCopyAllowed: false,
    canApproveTempPasses: false,
    canRequestTempPasses: true,
    allowedOfflinePolicies: ['DIRECTORY_ONLY', 'DISABLED'],
    defaultOfflineCachePolicy: 'DIRECTORY_ONLY',
    canManageLifecycle: 'NONE',
    canDeleteClientsPhysically: false,
    canAssignPortfolios: false,
    canEmitDirectOrders: false,
    canTriageAndEscalateFindings: false,
    canReportFindings: true,
    backupPrivilege: 'FORBIDDEN',
    auditScope: 'OWN_ACTIVITY',
    sqliteDiagnosticAccess: 'NONE',
  },
  TECH_SUPPORT: {
    portfolioScope: 'NONE',
    secretVisibility: 'FORBIDDEN',
    clipboardCopyAllowed: false,
    canApproveTempPasses: false,
    canRequestTempPasses: false,
    allowedOfflinePolicies: ['DISABLED'],
    defaultOfflineCachePolicy: 'DISABLED',
    canManageLifecycle: 'NONE',
    canDeleteClientsPhysically: false,
    canAssignPortfolios: false,
    canEmitDirectOrders: false,
    canTriageAndEscalateFindings: false,
    canReportFindings: false,
    backupPrivilege: 'PRE_MAINTENANCE_MAIN_ONLY',
    auditScope: 'TECHNICAL_SANITIZED',
    sqliteDiagnosticAccess: 'PRIMARY_TECH_KEY',
  },
} as const;

export interface UserSecretAccessContext {
  role: UserRole;
  canViewSecretsDirect: boolean;
  secretScope: SecretScope;
  isAssignedClient: boolean;
  isSupervisedClient?: boolean;
}

/**
 * Valida la combinacion de flags de seguridad del usuario segun constraints de DOC-03 y DOC-01.
 */
export function isRolePolicyCombinationValid(
  role: UserRole,
  canViewSecretsDirect: boolean,
  secretScope: SecretScope,
  offlineCachePolicy: OfflineCachePolicy,
): boolean {
  if (role === 'ACCOUNTANT_WORKER') {
    return (
      !canViewSecretsDirect && secretScope === 'NONE' && offlineCachePolicy !== 'FULL_READONLY'
    );
  }

  if (role === 'TECH_SUPPORT') {
    return !canViewSecretsDirect && secretScope === 'NONE' && offlineCachePolicy === 'DISABLED';
  }

  if (canViewSecretsDirect && secretScope === 'NONE') {
    return false;
  }

  if (role === 'TRUSTED_REMOTE_ADMIN') {
    if (secretScope === 'SUPERVISED') {
      return false;
    }
    if (canViewSecretsDirect) {
      return secretScope === 'ASSIGNED' || secretScope === 'GLOBAL';
    }
  }

  return true;
}

/**
 * Determina si un usuario puede descifrar en memoria una credencial sin Pase Temporal.
 */
export function canRevealSecretWithoutPass(userContext: UserSecretAccessContext): boolean {
  if (
    userContext.role === 'ACCOUNTANT_WORKER' ||
    userContext.role === 'TECH_SUPPORT' ||
    !userContext.canViewSecretsDirect
  ) {
    return false;
  }

  switch (userContext.secretScope) {
    case 'NONE':
      return false;
    case 'GLOBAL':
      return true;
    case 'ASSIGNED':
      return userContext.isAssignedClient;
    case 'SUPERVISED':
      return Boolean(userContext.isSupervisedClient ?? userContext.isAssignedClient);
    default:
      return false;
  }
}

/**
 * Aplica RN-14: exclusividad de respaldos locales en PC Principal salvo autorizacion SUPERADMIN.
 */
export function canCreateLocalBackupOnDevice(
  role: UserRole,
  isMainServerNode: boolean,
  hasFreshSuperadminApproval: boolean,
): boolean {
  if (role === 'SUPERADMIN') {
    return isMainServerNode || hasFreshSuperadminApproval;
  }
  if (role === 'OPERATIONAL_ADMIN') {
    return isMainServerNode || hasFreshSuperadminApproval;
  }
  if (role === 'TECH_SUPPORT') {
    return isMainServerNode;
  }
  return false;
}

export function isWorkerRestrictedPortfolio(
  role: UserRole,
  portfolioScope?: PortfolioScope | null,
): boolean {
  return role === 'ACCOUNTANT_WORKER' && portfolioScope === 'ASSIGNED_ONLY';
}
