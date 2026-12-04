import crypto from 'node:crypto';
import {
  AuthUserProfileSchema,
  BootstrapStudioRequestSchema,
  CreateUserRequestSchema,
  UpdateStudioSettingsRequestSchema,
  UpdateUserRequestSchema,
  isBrandAccentWcagCompliant,
  isRolePolicyCombinationValid,
  type OfflineCachePolicy,
  type PortfolioScope,
  type SecretScope,
  type UserRole,
} from '@contabcore/shared';
import type { FastifyInstance } from 'fastify';
import {
  gateAuth,
  issueUserSession,
  nextSyncSeq,
  parseOr400,
  type ServerRuntimeContext,
} from '../auth/auth-middleware';
import {
  readVmkAdminPasswordWrapFile,
  saveVmkAdminPasswordWrapFile,
} from '../crypto/admin-password-wrap';
import { hashPassword, hashPin, resetUserPinLockout } from '../crypto/password-hasher';
import { runImmediateTransaction } from '../db/connection';
import { requireLicenseWriteAccess } from '../middleware/license-guards';
import {
  SAFE_USER_COLS,
  assertNotLastActiveSuperadmin,
  assertNotSelfDestructiveChange,
  auditStudioEvent,
  fetchUser,
  mapStudio,
  mapUser,
  nowMsFromIso,
  requireUserLicenseWriteAccess,
} from './studio-users-helpers';

const INSERT_STUDIO_SQL =
  "INSERT INTO studio_settings (id, studio_name, studio_ruc, commercial_brand, brand_accent_hex, downloads_root_path, updated_at, updated_by, sync_seq) VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?)";
const UPDATE_STUDIO_SQL =
  "UPDATE studio_settings SET studio_name=?, studio_ruc=?, commercial_brand=?, logo_path=?, brand_accent_hex=?, downloads_root_path=?, shift_end_time_pet=?, backup_retention_local=?, offline_cache_ttl_hours=?, sqlite_sync_mode=?, en_tramite_alert_days=?, updated_at=?, updated_by=?, sync_seq=? WHERE id='default'";
const INSERT_USER_SQL =
  'INSERT INTO users (id, username, full_name, role, password_hash, pin_hash, can_view_secrets_direct, secret_scope, offline_cache_policy, portfolio_scope, is_active, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)';
const INSERT_DEV_SQL =
  "INSERT INTO paired_devices (id, device_id, device_name, node_role, public_key_ed25519, is_revoked, last_seen_at, app_version, created_at, updated_at, sync_seq) VALUES (?, ?, ?, 'SERVER_MAIN', ?, 0, ?, ?, ?, ?, ?)";

/** Registra rutas de bootstrap inicial, configuracion de estudio, licencia y CRUD de usuarios RBAC. */
export async function registerStudioUsersRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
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
      const u2 = [1, 'GLOBAL', 'FULL_READONLY', 'ALL_CLIENTS', nowIso, nowIso, nextSyncSeq(ctx.db)];
      ctx.db.prepare(INSERT_USER_SQL).run(...u1, ...u2);
      if (techUserId && techPassHash) {
        if (admin.username.trim().toLowerCase() === 'tech') {
          throw new Error('RESERVADO_TECH_USERNAME');
        }
        const tu1 = [techUserId, 'tech', 'Soporte Tecnico', 'TECH_SUPPORT', techPassHash, null];
        const tu2 = [0, 'NONE', 'DISABLED', 'ALL_CLIENTS', nowIso, nowIso, nextSyncSeq(ctx.db)];
        ctx.db.prepare(INSERT_USER_SQL).run(...tu1, ...tu2);
      }
      const d1 = [devPk, dev.deviceId, dev.deviceName, dev.publicKeyEd25519, nowIso];
      ctx.db
        .prepare(INSERT_DEV_SQL)
        .run(...d1, ctx.appVersion, nowIso, nowIso, nextSyncSeq(ctx.db));
    });

    if (ctx.keysDir) {
      saveVmkAdminPasswordWrapFile(ctx.keysDir, ctx.vmk, admin.username, admin.password, nowIso);
    }

    const session = issueUserSession(ctx.db, {
      userId,
      pairedDevicePk: devPk,
      transportMode: 'LOCAL_SERVER',
      serverIdentityPrivPem: ctx.tlsIdentity.serverIdentityPrivPem,
      nowUtc: now,
    });
    const who = { userId, role: 'SUPERADMIN' as UserRole, deviceId: dev.deviceId };
    auditStudioEvent(ctx, who, 'STUDIO_BOOTSTRAPPED', 'default', `Estudio: ${studioName}`, {
      username: admin.username,
      commercialBrand,
      brandAccentHex,
    });
    if (techUserId) {
      auditStudioEvent(ctx, who, 'USER_CREATED', techUserId, 'Usuario tecnico inicial: tech', {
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
        portfolioScope: 'ALL_CLIENTS',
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
    auditStudioEvent(
      ctx,
      actor,
      'STUDIO_SETTINGS_UPDATED',
      'default',
      'Configuracion del estudio actualizada',
    );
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
    if (!requireUserLicenseWriteAccess(ctx, reply)) return;
    const d = await parseOr400(CreateUserRequestSchema, req.body, reply);
    if (!d) return;
    if (
      !isRolePolicyCombinationValid(
        d.role,
        d.canViewSecretsDirect,
        d.secretScope,
        d.offlineCachePolicy,
      )
    ) {
      return reply.code(400).send({
        error: 'INVALID_ROLE_POLICY',
        message: 'Combinación de rol, alcance de secretos y política sin conexión no permitida.',
      });
    }
    if (ctx.db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(d.username)) {
      return reply.code(409).send({
        error: 'USERNAME_EXISTS',
        message: 'Ya existe un usuario registrado con ese nombre de acceso.',
      });
    }

    const passHash = await hashPassword(d.password);
    const pinHash = d.pin ? await hashPin(d.pin) : null;
    const now = ctx.now();
    const portfolioScope: PortfolioScope =
      d.role === 'ACCOUNTANT_WORKER' ? (d.portfolioScope ?? 'ALL_CLIENTS') : 'ALL_CLIENTS';
    const nowIso = now.toISOString();
    const id = crypto.randomUUID();
    runImmediateTransaction(ctx.db, () => {
      const a = [id, d.username, d.fullName, d.role, passHash, pinHash];
      const b = [
        d.canViewSecretsDirect ? 1 : 0,
        d.secretScope,
        d.offlineCachePolicy,
        portfolioScope,
        nowIso,
        nowIso,
        nextSyncSeq(ctx.db),
      ];
      ctx.db.prepare(INSERT_USER_SQL).run(...a, ...b);
    });
    if (
      d.role === 'SUPERADMIN' &&
      ctx.keysDir &&
      readVmkAdminPasswordWrapFile(ctx.keysDir) === null
    ) {
      saveVmkAdminPasswordWrapFile(ctx.keysDir, ctx.vmk, d.username, d.password, nowIso);
    }
    auditStudioEvent(ctx, actor, 'USER_CREATED', id, `Usuario: ${d.username}`, {
      role: d.role,
      secretScope: d.secretScope,
      offlineCachePolicy: d.offlineCachePolicy,
      portfolioScope,
      hasPin: Boolean(d.pin),
    });
    return reply.code(201).send(mapUser(fetchUser(ctx.db, id), now.getTime()));
  });

  app.patch('/api/v1/users/:id', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;
    if (!requireUserLicenseWriteAccess(ctx, reply)) return;
    const { id } = req.params as { id: string };
    const d = await parseOr400(UpdateUserRequestSchema, req.body, reply);
    if (!d) return;
    const ex = ctx.db.prepare(`SELECT ${SAFE_USER_COLS} FROM users WHERE id = ?`).get(id) as
      Record<string, unknown> | undefined;
    if (!ex)
      return reply.code(404).send({ error: 'USER_NOT_FOUND', message: 'Usuario no encontrado.' });

    const role = (d.role ?? ex.role) as UserRole;
    const canView = d.canViewSecretsDirect ?? ex.can_view_secrets_direct === 1;
    const scope = (d.secretScope ?? ex.secret_scope) as SecretScope;
    const offline = (d.offlineCachePolicy ?? ex.offline_cache_policy) as OfflineCachePolicy;
    const prevPortfolio = (ex.portfolio_scope as PortfolioScope | undefined) ?? 'ALL_CLIENTS';
    const portfolioScope: PortfolioScope =
      role === 'ACCOUNTANT_WORKER' ? (d.portfolioScope ?? prevPortfolio) : 'ALL_CLIENTS';
    if (!isRolePolicyCombinationValid(role, canView, scope, offline)) {
      return reply.code(400).send({
        error: 'INVALID_ROLE_POLICY',
        message: 'Combinación de rol, alcance de secretos y política sin conexión no permitida.',
      });
    }

    const isActive = d.isActive !== undefined ? (d.isActive ? 1 : 0) : Number(ex.is_active);
    if (
      !assertNotLastActiveSuperadmin(
        ctx.db,
        ex.role as UserRole,
        Number(ex.is_active),
        role,
        isActive,
        reply,
      )
    ) {
      return;
    }
    if (
      !assertNotSelfDestructiveChange(actor.userId, id, ex.role as UserRole, role, isActive, reply)
    ) {
      return;
    }

    const nextPasswordHash = d.password !== undefined ? await hashPassword(d.password) : null;
    const hasNewPin = typeof d.pin === 'string' && d.pin.length > 0;
    const shouldClearPin = !hasNewPin && (d.clearPin === true || d.pin === null);
    const nextPinHash = hasNewPin ? await hashPin(d.pin!) : null;
    const fullNameChanged = d.fullName !== undefined && d.fullName !== ex.full_name;
    const policyChanged =
      role !== ex.role ||
      canView !== (ex.can_view_secrets_direct === 1) ||
      scope !== ex.secret_scope ||
      offline !== ex.offline_cache_policy ||
      portfolioScope !== prevPortfolio;
    const passwordReset = nextPasswordHash !== null;
    const shouldRevokeSessions =
      isActive === 0 || (id !== actor.userId && (role !== ex.role || passwordReset));

    const nowIso = ctx.now().toISOString();
    runImmediateTransaction(ctx.db, () => {
      const setClauses = [
        'full_name=?',
        'role=?',
        'can_view_secrets_direct=?',
        'secret_scope=?',
        'offline_cache_policy=?',
        'portfolio_scope=?',
        'is_active=?',
        'updated_at=?',
        'sync_seq=?',
      ];
      const params: unknown[] = [
        d.fullName ?? ex.full_name,
        role,
        canView ? 1 : 0,
        scope,
        offline,
        portfolioScope,
        isActive,
        nowIso,
        nextSyncSeq(ctx.db),
      ];
      if (nextPasswordHash !== null) {
        setClauses.push('password_hash=?');
        params.push(nextPasswordHash);
      }
      if (nextPinHash !== null) {
        setClauses.push('pin_hash=?', 'pin_failed_attempts=0', 'pin_locked_until=NULL');
        params.push(nextPinHash);
      } else if (shouldClearPin) {
        setClauses.push('pin_hash=NULL', 'pin_failed_attempts=0', 'pin_locked_until=NULL');
      }
      params.push(id);
      ctx.db.prepare(`UPDATE users SET ${setClauses.join(', ')} WHERE id=?`).run(...params);
      if (shouldRevokeSessions) {
        ctx.db
          .prepare('UPDATE user_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL')
          .run(nowIso, id);
      }
    });

    if (role === 'SUPERADMIN' && isActive === 1 && d.password !== undefined && ctx.keysDir) {
      saveVmkAdminPasswordWrapFile(ctx.keysDir, ctx.vmk, String(ex.username), d.password, nowIso);
    }

    auditStudioEvent(
      ctx,
      actor,
      'USER_UPDATED',
      id,
      `Usuario actualizado: ${String(ex.username)}`,
      {
        previousRole: ex.role,
        newRole: role,
        previousIsActive: ex.is_active === 1,
        newIsActive: isActive === 1,
        fullNameChanged,
        policyChanged,
        previousPortfolioScope: prevPortfolio,
        newPortfolioScope: portfolioScope,
        passwordReset,
        pinReset: hasNewPin,
        pinCleared: shouldClearPin,
        sessionsRevoked: shouldRevokeSessions,
      },
    );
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
    auditStudioEvent(
      ctx,
      actor,
      'USER_PIN_UNLOCKED',
      id,
      `PIN desbloqueado para ${String(ex.username)}`,
      {
        unlockedBy: actor.userId,
      },
    );
    return { unlocked: true, userId: id };
  });
}
