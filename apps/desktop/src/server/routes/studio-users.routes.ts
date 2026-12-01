import crypto from 'node:crypto';
import {
  AuthUserProfileSchema,
  BootstrapStudioRequestSchema,
  isBrandAccentWcagCompliant,
  isRolePolicyCombinationValid,
  OFFLINE_CACHE_POLICIES,
  SECRET_SCOPES,
  StudioSettingsPublicSchema,
  UpdateStudioSettingsRequestSchema,
  USER_ROLES,
  type OfflineCachePolicy,
  type SecretScope,
  type UserRole,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { appendAuditEvent } from '../audit/audit-service';
import {
  gateAuth,
  issueUserSession,
  nextSyncSeq,
  parseOr400,
  type ServerRuntimeContext,
} from '../auth/auth-middleware';
import { hashPassword, hashPin, resetUserPinLockout } from '../crypto/password-hasher';
import { runImmediateTransaction } from '../db/connection';
import { requireLicenseWriteAccess } from '../middleware/license-guards';

const CreateUserSchema = z.object({
  username: z.string().trim().min(3),
  fullName: z.string().trim().min(2),
  role: z.enum(USER_ROLES),
  password: z.string().min(8),
  pin: z
    .string()
    .regex(/^\d{4,6}$/)
    .nullable()
    .optional(),
  canViewSecretsDirect: z.boolean(),
  secretScope: z.enum(SECRET_SCOPES),
  offlineCachePolicy: z.enum(OFFLINE_CACHE_POLICIES),
});

const PatchUserSchema = CreateUserSchema.omit({ username: true, password: true, pin: true })
  .partial()
  .extend({ isActive: z.boolean().optional() });

const SAFE_USER_COLS =
  'id, username, full_name, role, can_view_secrets_direct, secret_scope, offline_cache_policy, is_active, pin_locked_until, created_at, updated_at';
const INSERT_STUDIO_SQL =
  "INSERT INTO studio_settings (id, studio_name, studio_ruc, commercial_brand, brand_accent_hex, downloads_root_path, updated_at, updated_by, sync_seq) VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?)";
const UPDATE_STUDIO_SQL =
  "UPDATE studio_settings SET studio_name=?, studio_ruc=?, commercial_brand=?, logo_path=?, brand_accent_hex=?, downloads_root_path=?, shift_end_time_pet=?, backup_retention_local=?, offline_cache_ttl_hours=?, sqlite_sync_mode=?, en_tramite_alert_days=?, updated_at=?, updated_by=?, sync_seq=? WHERE id='default'";
const INSERT_USER_SQL =
  'INSERT INTO users (id, username, full_name, role, password_hash, pin_hash, can_view_secrets_direct, secret_scope, offline_cache_policy, is_active, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)';
const INSERT_DEV_SQL =
  "INSERT INTO paired_devices (id, device_id, device_name, node_role, public_key_ed25519, is_revoked, last_seen_at, app_version, created_at, updated_at, sync_seq) VALUES (?, ?, ?, 'SERVER_MAIN', ?, 0, ?, ?, ?, ?, ?)";

const mapUser = (u: Record<string, unknown>, nowMs = Date.now()) => ({
  ...AuthUserProfileSchema.parse({
    id: u.id,
    username: u.username,
    fullName: u.full_name,
    role: u.role,
    canViewSecretsDirect: u.can_view_secrets_direct === 1,
    secretScope: u.secret_scope,
    offlineCachePolicy: u.offline_cache_policy,
  }),
  isActive: u.is_active === 1,
  pinLocked:
    typeof u.pin_locked_until === 'string' &&
    Number.isFinite(Date.parse(u.pin_locked_until)) &&
    Date.parse(u.pin_locked_until) > nowMs,
  createdAt: u.created_at as string,
  updatedAt: u.updated_at as string,
});

const fetchUser = (db: Database.Database, id: string) =>
  db.prepare(`SELECT ${SAFE_USER_COLS} FROM users WHERE id = ?`).get(id) as Record<string, unknown>;

const mapStudio = (r: Record<string, unknown>) =>
  StudioSettingsPublicSchema.parse({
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

/** Registra rutas de bootstrap inicial, configuracion de estudio, licencia y CRUD de usuarios RBAC. */
export async function registerStudioUsersRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  const auditS = (
    who: { userId: string; role: UserRole; deviceId: string },
    ev: string,
    id: string,
    summary: string,
    meta?: Record<string, unknown>,
  ) =>
    appendAuditEvent(ctx.db, {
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

  app.post('/api/v1/studio/bootstrap', async (req, reply) => {
    const data = await parseOr400(BootstrapStudioRequestSchema, req.body, reply);
    if (!data) return;
    if ((ctx.db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number }).cnt > 0) {
      return reply.code(409).send({ error: 'ALREADY_BOOTSTRAPPED' });
    }
    if (data.brandAccentHex !== undefined && !isBrandAccentWcagCompliant(data.brandAccentHex)) {
      return reply.code(400).send({
        error: 'INVALID_BRAND_ACCENT_CONTRAST',
        message: 'El color de acento requiere contraste WCAG >= 4.5:1 sobre fondo blanco.',
      });
    }
    const { studioName, downloadsRootPath, admin, serverDevice: dev } = data;
    const commercialBrand = data.commercialBrand ?? 'ContabCore Studio';
    const brandAccentHex = data.brandAccentHex ?? '#1E40AF';
    const passHash = await hashPassword(admin.password);
    const pinHash = admin.pin ? await hashPin(admin.pin) : null;
    const techPassHash = data.techSupportPassword
      ? await hashPassword(data.techSupportPassword)
      : null;
    const now = ctx.now();
    const nowIso = now.toISOString();
    const userId = crypto.randomUUID();
    const techUserId = techPassHash ? crypto.randomUUID() : null;
    const devPk = crypto.randomUUID();

    runImmediateTransaction(ctx.db, () => {
      const s = [
        studioName,
        data.studioRuc ?? null,
        commercialBrand,
        brandAccentHex,
        downloadsRootPath,
        nowIso,
        userId,
      ];
      ctx.db.prepare(INSERT_STUDIO_SQL).run(...s, nextSyncSeq(ctx.db));
      const u1 = [userId, admin.username, admin.fullName, 'SUPERADMIN', passHash, pinHash];
      const u2 = [1, 'GLOBAL', 'FULL_READONLY', nowIso, nowIso, nextSyncSeq(ctx.db)];
      ctx.db.prepare(INSERT_USER_SQL).run(...u1, ...u2);
      if (techUserId && techPassHash) {
        if (admin.username.trim().toLowerCase() === 'tech') {
          throw new Error('RESERVADO_TECH_USERNAME');
        }
        const tu1 = [techUserId, 'tech', 'Soporte Tecnico', 'TECH_SUPPORT', techPassHash, null];
        const tu2 = [0, 'NONE', 'DISABLED', nowIso, nowIso, nextSyncSeq(ctx.db)];
        ctx.db.prepare(INSERT_USER_SQL).run(...tu1, ...tu2);
      }
      const d1 = [devPk, dev.deviceId, dev.deviceName, dev.publicKeyEd25519, nowIso];
      ctx.db
        .prepare(INSERT_DEV_SQL)
        .run(...d1, ctx.appVersion, nowIso, nowIso, nextSyncSeq(ctx.db));
    });

    const session = issueUserSession(ctx.db, {
      userId,
      pairedDevicePk: devPk,
      transportMode: 'LOCAL_SERVER',
      serverIdentityPrivPem: ctx.tlsIdentity.serverIdentityPrivPem,
      nowUtc: now,
    });
    const who = { userId, role: 'SUPERADMIN' as UserRole, deviceId: dev.deviceId };
    auditS(who, 'STUDIO_BOOTSTRAPPED', 'default', `Estudio: ${studioName}`, {
      username: admin.username,
      commercialBrand,
      brandAccentHex,
    });
    if (techUserId) {
      auditS(who, 'USER_CREATED', techUserId, 'Usuario tecnico inicial: tech', {
        role: 'TECH_SUPPORT',
        secretScope: 'NONE',
      });
    }
    return reply.code(201).send({
      bootstrapped: true,
      userId,
      ...(techUserId ? { techSupportUserId: techUserId } : {}),
      pairedDevicePk: devPk,
      session,
      user: AuthUserProfileSchema.parse({
        id: userId,
        username: admin.username,
        fullName: admin.fullName,
        role: 'SUPERADMIN',
        canViewSecretsDirect: true,
        secretScope: 'GLOBAL',
        offlineCachePolicy: 'FULL_READONLY',
      }),
      studioSettingsPublic: {
        studioName,
        commercialBrand,
        logoPath: null,
        brandAccentHex,
      },
    });
  });

  app.get('/api/v1/studio/settings', async (req, reply) => {
    if (!(await gateAuth(ctx, req, reply))) return;
    const row = ctx.db.prepare("SELECT * FROM studio_settings WHERE id='default'").get() as
      Record<string, unknown> | undefined;
    return row ? mapStudio(row) : reply.code(404).send({ error: 'STUDIO_NOT_INITIALIZED' });
  });

  app.put('/api/v1/studio/settings', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const d = await parseOr400(UpdateStudioSettingsRequestSchema, req.body, reply);
    if (!d) return;
    if (d.brandAccentHex !== undefined && !isBrandAccentWcagCompliant(d.brandAccentHex)) {
      return reply.code(400).send({
        error: 'INVALID_BRAND_ACCENT_CONTRAST',
        message: 'El color de acento requiere contraste WCAG >= 4.5:1 sobre fondo blanco.',
      });
    }
    const ex = ctx.db.prepare("SELECT * FROM studio_settings WHERE id='default'").get() as
      Record<string, unknown> | undefined;
    if (!ex) return reply.code(404).send({ error: 'STUDIO_NOT_INITIALIZED' });

    const nowIso = ctx.now().toISOString();
    const p = <T>(v: T | undefined, fb: unknown) => (v !== undefined ? v : fb);
    const v1 = [
      d.studioName ?? ex.studio_name,
      p(d.studioRuc, ex.studio_ruc),
      d.commercialBrand ?? ex.commercial_brand,
    ];
    const v2 = [
      p(d.logoPath, ex.logo_path),
      d.brandAccentHex ?? ex.brand_accent_hex ?? '#1E40AF',
      d.downloadsRootPath ?? ex.downloads_root_path,
      d.shiftEndTimePet ?? ex.shift_end_time_pet,
    ];
    const v3 = [
      d.backupRetentionLocal ?? ex.backup_retention_local,
      d.offlineCacheTtlHours ?? ex.offline_cache_ttl_hours,
    ];
    const v4 = [
      d.sqliteSyncMode ?? ex.sqlite_sync_mode,
      d.enTramiteAlertDays ?? ex.en_tramite_alert_days,
      nowIso,
      actor.userId,
    ];
    runImmediateTransaction(ctx.db, () => {
      ctx.db.prepare(UPDATE_STUDIO_SQL).run(...v1, ...v2, ...v3, ...v4, nextSyncSeq(ctx.db));
    });
    auditS(actor, 'STUDIO_SETTINGS_UPDATED', 'default', 'Configuracion del estudio actualizada');
    return mapStudio(
      ctx.db.prepare("SELECT * FROM studio_settings WHERE id='default'").get() as Record<
        string,
        unknown
      >,
    );
  });

  app.get('/api/v1/users', async (req, reply) => {
    if (!(await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']))) return;
    const rows = ctx.db
      .prepare(`SELECT ${SAFE_USER_COLS} FROM users ORDER BY created_at ASC`)
      .all() as Record<string, unknown>[];
    const nowMs = ctx.now().getTime();
    return { items: rows.map((row) => mapUser(row, nowMs)) };
  });

  app.post('/api/v1/users', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;
    const d = await parseOr400(CreateUserSchema, req.body, reply);
    if (!d) return;
    if (
      !isRolePolicyCombinationValid(
        d.role,
        d.canViewSecretsDirect,
        d.secretScope,
        d.offlineCachePolicy,
      )
    ) {
      return reply.code(400).send({ error: 'INVALID_ROLE_POLICY' });
    }
    if (ctx.db.prepare('SELECT id FROM users WHERE username = ?').get(d.username)) {
      return reply.code(409).send({ error: 'USERNAME_EXISTS' });
    }

    const passHash = await hashPassword(d.password);
    const pinHash = d.pin ? await hashPin(d.pin) : null;
    const nowIso = ctx.now().toISOString();
    const id = crypto.randomUUID();
    runImmediateTransaction(ctx.db, () => {
      const a = [id, d.username, d.fullName, d.role, passHash, pinHash];
      const b = [
        d.canViewSecretsDirect ? 1 : 0,
        d.secretScope,
        d.offlineCachePolicy,
        nowIso,
        nowIso,
        nextSyncSeq(ctx.db),
      ];
      ctx.db.prepare(INSERT_USER_SQL).run(...a, ...b);
    });
    auditS(actor, 'USER_CREATED', id, `Usuario: ${d.username}`, {
      role: d.role,
      secretScope: d.secretScope,
    });
    return reply.code(201).send(mapUser(fetchUser(ctx.db, id)));
  });

  app.patch('/api/v1/users/:id', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;
    const { id } = req.params as { id: string };
    const d = await parseOr400(PatchUserSchema, req.body, reply);
    if (!d) return;
    const ex = ctx.db.prepare(`SELECT ${SAFE_USER_COLS} FROM users WHERE id = ?`).get(id) as
      Record<string, unknown> | undefined;
    if (!ex) return reply.code(404).send({ error: 'USER_NOT_FOUND' });

    const role = (d.role ?? ex.role) as UserRole;
    const canView = d.canViewSecretsDirect ?? ex.can_view_secrets_direct === 1;
    const scope = (d.secretScope ?? ex.secret_scope) as SecretScope;
    const offline = (d.offlineCachePolicy ?? ex.offline_cache_policy) as OfflineCachePolicy;
    if (!isRolePolicyCombinationValid(role, canView, scope, offline)) {
      return reply.code(400).send({ error: 'INVALID_ROLE_POLICY' });
    }

    const nowIso = ctx.now().toISOString();
    const isActive = d.isActive !== undefined ? (d.isActive ? 1 : 0) : Number(ex.is_active);
    runImmediateTransaction(ctx.db, () => {
      const sql =
        'UPDATE users SET full_name=?, role=?, can_view_secrets_direct=?, secret_scope=?, offline_cache_policy=?, is_active=?, updated_at=?, sync_seq=? WHERE id=?';
      const u1 = [d.fullName ?? ex.full_name, role, canView ? 1 : 0, scope, offline];
      ctx.db.prepare(sql).run(...u1, isActive, nowIso, nextSyncSeq(ctx.db), id);
      if (isActive === 0)
        ctx.db
          .prepare('UPDATE user_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL')
          .run(nowIso, id);
    });
    auditS(actor, 'USER_UPDATED', id, `Usuario: ${String(ex.username)}`, { role, isActive });
    return mapUser(fetchUser(ctx.db, id), nowMsFromIso(nowIso));
  });

  app.post('/api/v1/users/:id/unlock-pin', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    const { id } = req.params as { id: string };
    const ex = ctx.db.prepare(`SELECT ${SAFE_USER_COLS} FROM users WHERE id = ?`).get(id) as
      Record<string, unknown> | undefined;
    if (!ex) return reply.code(404).send({ error: 'USER_NOT_FOUND' });
    const nowIso = ctx.now().toISOString();
    resetUserPinLockout(ctx.db, id, nowIso);
    runImmediateTransaction(ctx.db, () => {
      ctx.db.prepare('UPDATE users SET sync_seq = ? WHERE id = ?').run(nextSyncSeq(ctx.db), id);
    });
    auditS(actor, 'USER_PIN_UNLOCKED', id, `PIN desbloqueado para ${String(ex.username)}`, {
      unlockedBy: actor.userId,
    });
    return { unlocked: true, userId: id };
  });
}

const nowMsFromIso = (iso: string): number => Date.parse(iso);
