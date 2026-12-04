import {
  AdminUserDtoSchema,
  StudioSettingsPublicSchema,
  type AdminUserDto,
  type UserRole,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import type { FastifyReply } from 'fastify';
import { appendAuditEvent } from '../audit/audit-service';
import type { ServerRuntimeContext } from '../auth/auth-middleware';
import { requireLicenseWriteAccess, resolveLicenseManager } from '../middleware/license-guards';

export const SAFE_USER_COLS =
  'id, username, full_name, role, CASE WHEN pin_hash IS NOT NULL THEN 1 ELSE 0 END AS has_pin, pin_failed_attempts, pin_locked_until, can_view_secrets_direct, secret_scope, offline_cache_policy, portfolio_scope, is_active, created_at, updated_at';

export const nowMsFromIso = (iso: string): number => Date.parse(iso);

/** Proyecta una fila segura de SQLite `users` hacia `AdminUserDto` sin exponer hashes. */
export function mapUser(u: Record<string, unknown>, nowMs = Date.now()): AdminUserDto {
  const lockedUntilRaw = typeof u.pin_locked_until === 'string' ? u.pin_locked_until : null;
  const lockedMs = lockedUntilRaw ? Date.parse(lockedUntilRaw) : Number.NaN;
  const pinLocked = Number.isFinite(lockedMs) && lockedMs > nowMs;
  return AdminUserDtoSchema.parse({
    id: u.id,
    username: u.username,
    fullName: u.full_name,
    role: u.role,
    canViewSecretsDirect: u.can_view_secrets_direct === 1,
    secretScope: u.secret_scope,
    offlineCachePolicy: u.offline_cache_policy,
    portfolioScope: (u.portfolio_scope as string | undefined) ?? 'ALL_CLIENTS',
    isActive: u.is_active === 1,
    hasPin: u.has_pin === 1,
    pinLocked,
    pinLockedUntil: pinLocked ? lockedUntilRaw : null,
    pinFailedAttempts: Number(u.pin_failed_attempts ?? 0),
    createdAt: u.created_at as string,
    updatedAt: u.updated_at as string,
  });
}

/** Recupera una fila segura de usuario por ID. */
export function fetchUser(db: Database.Database, id: string): Record<string, unknown> {
  return db.prepare(`SELECT ${SAFE_USER_COLS} FROM users WHERE id = ?`).get(id) as Record<
    string,
    unknown
  >;
}

/** Proyecta la configuracion publica del estudio contable desde SQLite. */
export function mapStudio(r: Record<string, unknown>) {
  return StudioSettingsPublicSchema.parse({
    studioName: r.studio_name,
    studioRuc: r.studio_ruc,
    commercialBrand: r.commercial_brand,
    logoPath: r.logo_path,
    brandAccentHex:
      typeof r.brand_accent_hex === 'string' && r.brand_accent_hex ? r.brand_accent_hex : '#1E40AF',
    downloadsRootPath: r.downloads_root_path,
    shiftEndTimePet: r.shift_end_time_pet,
    backupRetentionLocal: r.backup_retention_local,
    offlineCacheTtlHours: r.offline_cache_ttl_hours,
    sqliteSyncMode: r.sqlite_sync_mode,
    enTramiteAlertDays: r.en_tramite_alert_days,
  });
}

/** Registra eventos inmutables de estudio o usuarios en `audit_logs`. */
export function auditStudioEvent(
  ctx: ServerRuntimeContext,
  who: { userId: string; role: UserRole; deviceId: string },
  ev: string,
  id: string,
  summary: string,
  meta?: Record<string, unknown>,
) {
  return appendAuditEvent(ctx.db, {
    eventType: ev,
    actorUserId: who.userId,
    actorRole: who.role,
    deviceId: who.deviceId,
    entityType: ev.startsWith('STUDIO') ? 'studio_settings' : 'users',
    entityId: id,
    summary,
    metadata: meta,
    createdAt: ctx.now().toISOString(),
  });
}

/** Bloquea que la sesion activa se desactive o degrade su propio rol por accidente. */
export function assertNotSelfDestructiveChange(
  actorUserId: string,
  targetId: string,
  currentRole: UserRole,
  nextRole: UserRole,
  nextIsActive: number,
  reply: FastifyReply,
): boolean {
  if (actorUserId !== targetId) return true;
  if (nextIsActive === 0) {
    void reply.code(409).send({
      error: 'SELF_DEACTIVATION_FORBIDDEN',
      message: 'No puede desactivar su propia cuenta mientras mantiene la sesión activa.',
    });
    return false;
  }
  if (nextRole !== currentRole) {
    void reply.code(409).send({
      error: 'SELF_ROLE_DOWNGRADE_FORBIDDEN',
      message: 'No puede cambiar o degradar su propio rol desde la sesión actual.',
    });
    return false;
  }
  return true;
}

/** Impide desactivar o cambiar el rol del ultimo SUPERADMIN activo del estudio. */
export function assertNotLastActiveSuperadmin(
  db: Database.Database,
  currentRole: UserRole,
  currentIsActive: number,
  nextRole: UserRole,
  nextIsActive: number,
  reply: FastifyReply,
): boolean {
  if (currentRole !== 'SUPERADMIN' || currentIsActive !== 1) return true;
  if (nextIsActive === 1 && nextRole === 'SUPERADMIN') return true;
  const { cnt } = db
    .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'SUPERADMIN' AND is_active = 1")
    .get() as { cnt: number };
  if (cnt <= 1) {
    void reply.code(409).send({
      error: 'LAST_SUPERADMIN_PROTECTED',
      message: 'No se puede desactivar ni cambiar el rol del último Jefe del Estudio activo.',
    });
    return false;
  }
  return true;
}

/** Aplica guardia de licencia permitiendo configuracion inicial previa a la primera activacion. */
export function requireUserLicenseWriteAccess(
  ctx: ServerRuntimeContext,
  reply: FastifyReply,
): boolean {
  const status = resolveLicenseManager(ctx).getStatus();
  const isPreActivation =
    status.mode === 'COMMERCIAL_SIGNED' &&
    status.licenseId === null &&
    status.expiresAt === null &&
    !status.clockTamperDetected;
  return isPreActivation ? true : requireLicenseWriteAccess(ctx, reply);
}
