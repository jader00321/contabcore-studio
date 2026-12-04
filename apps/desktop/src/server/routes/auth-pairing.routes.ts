import crypto from 'node:crypto';
import {
  AuthLoginRequestSchema,
  AuthUserProfileSchema,
  AuthVerifyUnlockRequestSchema,
  HealthResponseSchema,
  NetworkEndpointsResponseSchema,
  PairedDeviceSummarySchema,
  PairingCodeResponseSchema,
  PairingCompleteRequestSchema,
  ServerStatusResponseSchema,
  type OfflineCachePolicy,
  type PortfolioScope,
  type SecretScope,
  type UserRole,
} from '@contabcore/shared';
import type { FastifyInstance } from 'fastify';
import { appendAuditEvent } from '../audit/audit-service';
import {
  extractBearerToken,
  gateAuth,
  issueUserSession,
  nextSyncSeq,
  parseOr400,
  sha256Hex,
  type ServerRuntimeContext,
} from '../auth/auth-middleware';
import {
  handleRecoverSuperadminRoute,
  type RecoveryAttemptBucket,
} from '../auth/superadmin-recovery-service';
import { ensureAdminPasswordWrapOnLogin } from '../crypto/admin-password-wrap';
import {
  resetUserPinLockout,
  verifyPassword,
  verifyUserPinWithLockout,
} from '../crypto/password-hasher';
import { runImmediateTransaction } from '../db/connection';
import { requirePairingNodeSlot } from '../middleware/license-guards';
import { buildLiveServerStatusSnapshot } from './network-status-helpers';

const PAIRING_TTL_MS = 5 * 60 * 1000;
const MAX_PAIRING_ATTEMPTS_PER_IP = 3;
const MAX_LOGIN_ATTEMPTS_PER_WINDOW = 5;

interface ActivePairingRecord {
  codeHash: Buffer;
  expiresAtMs: number;
  used: boolean;
  blocked: boolean;
  failuresByIp: Map<string, number>;
}

interface LoginAttemptBucket {
  failures: number;
  windowStartMs: number;
  lockedUntilMs: number;
}

interface UserAuthRow {
  id: string;
  username: string;
  full_name: string;
  role: UserRole;
  password_hash: string;
  can_view_secrets_direct: number;
  secret_scope: SecretScope;
  offline_cache_policy: OfflineCachePolicy;
  portfolio_scope?: PortfolioScope;
  is_active: number;
}

interface PairedDeviceRow {
  id: string;
  device_id: string;
  node_role: 'SERVER_MAIN' | 'CLIENT_LAN' | 'CLIENT_REMOTE' | 'CLIENT_HYBRID_BOSS';
  is_revoked: number;
}

const UPSERT_PAIRED_UPDATE_SQL =
  'UPDATE paired_devices SET device_name=?, node_role=?, public_key_ed25519=?, is_revoked=0, revoked_at=NULL, revoked_by=NULL, last_seen_at=?, updated_at=?, sync_seq=? WHERE id=?';
const INSERT_PAIRED_SQL =
  'INSERT INTO paired_devices (id, device_id, device_name, node_role, public_key_ed25519, is_revoked, last_seen_at, app_version, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)';

const resolveLockDurationMs = (f: number): number =>
  f >= 10 ? 900_000 : f >= 7 ? 300_000 : 60_000;

/** Registra rutas de salud, descubrimiento firmado, emparejamiento 6 digitos y sesiones Ed25519. */
export async function registerAuthPairingRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  let activePairing: ActivePairingRecord | null = null;
  const loginBuckets = new Map<string, LoginAttemptBucket>();
  const recoveryBuckets = new Map<string, RecoveryAttemptBucket>();
  const logEvt = (
    eventType: string,
    entityType: 'paired_devices' | 'user_sessions',
    summary: string,
    createdAt: string,
    opts?: {
      userId?: string;
      role?: UserRole;
      deviceId?: string;
      entityId?: string;
      meta?: Record<string, unknown>;
    },
  ) =>
    appendAuditEvent(ctx.db, {
      eventType,
      actorUserId: opts?.userId ?? null,
      actorRole: opts?.role ?? null,
      deviceId: opts?.deviceId ?? null,
      entityType,
      entityId: opts?.entityId ?? null,
      summary,
      metadata: opts?.meta,
      createdAt,
    });

  app.get('/api/v1/health', async () => {
    const wal = ctx.db.pragma('journal_mode', { simple: true }) as string;
    return HealthResponseSchema.parse({
      status: 'ok',
      service: 'contabcore-server',
      version: ctx.appVersion,
      serverTimeUtc: ctx.now().toISOString(),
      walMode: wal === 'wal' ? 'wal' : 'wal',
    });
  });

  app.get('/api/v1/network/endpoints', async () =>
    NetworkEndpointsResponseSchema.parse(ctx.getEndpoints()),
  );

  app.get('/api/v1/server/status', async (req, reply) => {
    if (!(await gateAuth(ctx, req, reply))) return;
    const status =
      ctx.getLiveNetworkStatus?.() ??
      buildLiveServerStatusSnapshot({
        db: ctx.db,
        serverState: ctx.isShuttingDown() ? 'STOPPED' : 'RUNNING',
        port: req.socket.localPort ?? 4820,
        connectedClientsCount: ctx.socketHub.getConnectedDevicesCount(),
      });
    return ServerStatusResponseSchema.parse(status);
  });

  app.get('/api/v1/pairing/devices', async (req, reply) => {
    if (!(await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']))) return;
    const rows = ctx.db
      .prepare(
        'SELECT id, device_id, device_name, node_role, is_revoked, last_seen_at, app_version FROM paired_devices ORDER BY created_at ASC',
      )
      .all() as Array<{
      id: string;
      device_id: string;
      device_name: string;
      node_role: 'SERVER_MAIN' | 'CLIENT_LAN' | 'CLIENT_REMOTE' | 'CLIENT_HYBRID_BOSS';
      is_revoked: number;
      last_seen_at: string | null;
      app_version: string | null;
    }>;
    return {
      items: rows.map((row) =>
        PairedDeviceSummarySchema.parse({
          id: row.id,
          deviceId: row.device_id,
          deviceName: row.device_name,
          nodeRole: row.node_role,
          isRevoked: row.is_revoked === 1,
          lastSeenAt: row.last_seen_at,
          appVersion: row.app_version,
        }),
      ),
    };
  });

  app.post('/api/v1/pairing/code', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requirePairingNodeSlot(ctx, reply)) return;

    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const now = ctx.now();
    const expiresAtMs = now.getTime() + PAIRING_TTL_MS;
    const expiresAt = new Date(expiresAtMs).toISOString();
    activePairing = {
      codeHash: crypto.createHash('sha256').update(code, 'utf8').digest(),
      expiresAtMs,
      used: false,
      blocked: false,
      failuresByIp: new Map(),
    };
    logEvt(
      'PAIRING_CODE_ISSUED',
      'paired_devices',
      'Codigo de 6 digitos generado',
      now.toISOString(),
      {
        userId: actor.userId,
        role: actor.role,
        deviceId: actor.deviceId,
        meta: { expiresAt },
      },
    );
    return PairingCodeResponseSchema.parse({ code, expiresAt });
  });

  app.post('/api/v1/pairing/complete', async (req, reply) => {
    const data = await parseOr400(PairingCompleteRequestSchema, req.body, reply);
    if (!data) return;
    const now = ctx.now();
    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    const clientIp = req.ip || 'unknown';
    const record = activePairing;

    if (!record || record.used || record.blocked || nowMs >= record.expiresAtMs) {
      return reply.code(403).send({ error: 'PAIRING_CODE_INVALID' });
    }
    const priorFails = record.failuresByIp.get(clientIp) ?? 0;
    if (priorFails >= MAX_PAIRING_ATTEMPTS_PER_IP)
      return reply.code(429).send({ error: 'PAIRING_LOCKED' });

    const providedHash = crypto.createHash('sha256').update(data.pairingCode, 'utf8').digest();
    const matches =
      providedHash.length === record.codeHash.length &&
      crypto.timingSafeEqual(providedHash, record.codeHash);
    if (!matches) {
      const nextFails = priorFails + 1;
      record.failuresByIp.set(clientIp, nextFails);
      if (nextFails >= MAX_PAIRING_ATTEMPTS_PER_IP) record.blocked = true;
      const meta = { ip: clientIp, attempts: nextFails, locked: record.blocked };
      logEvt(
        record.blocked ? 'PAIRING_CODE_LOCKED' : 'PAIRING_FAILED',
        'paired_devices',
        'Fallo pairing',
        nowIso,
        { deviceId: data.deviceId, meta },
      );
      return reply
        .code(record.blocked ? 429 : 403)
        .send({ error: record.blocked ? 'PAIRING_LOCKED' : 'PAIRING_CODE_MISMATCH' });
    }

    const existingDev = ctx.db
      .prepare('SELECT id, is_revoked FROM paired_devices WHERE device_id = ?')
      .get(data.deviceId) as { id: string; is_revoked: number } | undefined;
    if (!existingDev || existingDev.is_revoked !== 0) {
      if (!requirePairingNodeSlot(ctx, reply)) return;
    }

    record.used = true;
    const { deviceId, deviceName, nodeRole, publicKeyEd25519 } = data;
    const savedPk = runImmediateTransaction(ctx.db, () => {
      const ex = ctx.db.prepare('SELECT id FROM paired_devices WHERE device_id=?').get(deviceId) as
        { id: string } | undefined;
      const pk = ex?.id ?? crypto.randomUUID();
      const seq = nextSyncSeq(ctx.db);
      if (ex) {
        ctx.db
          .prepare(UPSERT_PAIRED_UPDATE_SQL)
          .run(deviceName, nodeRole, publicKeyEd25519, nowIso, nowIso, seq, pk);
      } else {
        const a = [pk, deviceId, deviceName, nodeRole, publicKeyEd25519];
        ctx.db.prepare(INSERT_PAIRED_SQL).run(...a, nowIso, ctx.appVersion, nowIso, nowIso, seq);
      }
      return pk;
    });

    const pMeta = { deviceId, entityId: savedPk, meta: { deviceId, nodeRole } };
    logEvt('DEVICE_PAIRED', 'paired_devices', `Emparejado: ${deviceName}`, nowIso, pMeta);
    return {
      paired: true,
      device: { id: savedPk, deviceId, deviceName, nodeRole },
      certificatePem: ctx.tlsIdentity.tlsCertPem,
      pinnedCertSha256: ctx.tlsIdentity.pinnedCertSha256,
      serverIdentityPubPem: ctx.tlsIdentity.serverIdentityPubPem,
      endpoints: ctx.getEndpoints(),
    };
  });

  app.delete('/api/v1/pairing/devices/:id', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    const { id } = req.params as { id: string };
    const nowIso = ctx.now().toISOString();
    const target = ctx.db
      .prepare('SELECT id, device_id FROM paired_devices WHERE id=? OR device_id=?')
      .get(id, id) as { id: string; device_id: string } | undefined;
    if (!target) return reply.code(404).send({ error: 'DEVICE_NOT_FOUND' });

    runImmediateTransaction(ctx.db, () => {
      const sql =
        'UPDATE paired_devices SET is_revoked=1, revoked_at=?, revoked_by=?, updated_at=?, sync_seq=? WHERE id=?';
      ctx.db.prepare(sql).run(nowIso, actor.userId, nowIso, nextSyncSeq(ctx.db), target.id);
      ctx.db
        .prepare('UPDATE user_sessions SET revoked_at=? WHERE device_id=? AND revoked_at IS NULL')
        .run(nowIso, target.id);
    });
    const revMeta = {
      userId: actor.userId,
      role: actor.role,
      deviceId: actor.deviceId,
      entityId: target.id,
      meta: { revokedDeviceId: target.device_id },
    };
    logEvt('DEVICE_REVOKED', 'paired_devices', `Revocado: ${target.device_id}`, nowIso, revMeta);
    ctx.io.emit('sync:device_revoked', {
      event: 'sync:device_revoked',
      deviceId: target.device_id,
    });
    return { revoked: true, deviceId: target.device_id };
  });

  app.post('/api/v1/auth/login', async (req, reply) => {
    const raw = (req.body ?? {}) as {
      username?: unknown;
      password?: unknown;
      pin?: unknown;
      deviceId?: unknown;
    };
    const isPinMode = typeof raw.pin === 'string' && raw.password === undefined;
    if (!isPinMode) {
      if (!(await parseOr400(AuthLoginRequestSchema, raw, reply))) return;
    } else if (typeof raw.username !== 'string' || typeof raw.deviceId !== 'string') {
      return reply.code(400).send({ error: 'VALIDATION_ERROR' });
    }

    const username = String(raw.username).trim();
    const deviceId = String(raw.deviceId).trim();
    const now = ctx.now();
    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    const bucketKey = `${req.ip || 'unknown'}|${username.toLowerCase()}`;
    const bucket = loginBuckets.get(bucketKey);
    if (bucket && bucket.lockedUntilMs > nowMs)
      return reply.code(429).send({ error: 'AUTH_RATE_LIMITED' });

    const user = ctx.db
      .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1')
      .get(username) as UserAuthRow | undefined;
    const devSql =
      'SELECT id, device_id, node_role, is_revoked FROM paired_devices WHERE device_id = ?';
    const device = ctx.db.prepare(devSql).get(deviceId) as PairedDeviceRow | undefined;
    if (!user || user.is_active !== 1 || !device || device.is_revoked !== 0) {
      logEvt('AUTH_LOGIN_FAILED', 'user_sessions', `Login rechazado: ${username}`, nowIso, {
        deviceId,
      });
      return reply.code(401).send({ error: 'INVALID_CREDENTIALS' });
    }

    let authOk = false;
    if (isPinMode) {
      const pinRes = await verifyUserPinWithLockout(ctx.db, user.id, String(raw.pin), now);
      if (pinRes.status === 'NO_PIN_CONFIGURED') {
        return reply.code(401).send({
          error: 'NO_PIN_CONFIGURED',
          message:
            'Este usuario no tiene un PIN rápido configurado. Inicie sesión con su contraseña.',
        });
      }
      if (pinRes.status === 'LOCKED')
        return reply.code(423).send({ error: 'PIN_LOCKED', pinLockedUntil: pinRes.pinLockedUntil });
      authOk = pinRes.status === 'UNLOCKED';
    } else {
      authOk = await verifyPassword(String(raw.password), user.password_hash);
    }

    if (!authOk) {
      const b =
        bucket && nowMs - bucket.windowStartMs <= 60_000
          ? bucket
          : { failures: 0, windowStartMs: nowMs, lockedUntilMs: 0 };
      b.failures += 1;
      if (b.failures >= MAX_LOGIN_ATTEMPTS_PER_WINDOW)
        b.lockedUntilMs = nowMs + resolveLockDurationMs(b.failures);
      loginBuckets.set(bucketKey, b);
      logEvt('AUTH_LOGIN_FAILED', 'user_sessions', `Credencial invalida: ${username}`, nowIso, {
        userId: user.id,
        role: user.role,
        deviceId,
      });
      return reply.code(401).send({ error: 'INVALID_CREDENTIALS' });
    }

    loginBuckets.delete(bucketKey);
    ensureAdminPasswordWrapOnLogin({
      keysDir: ctx.keysDir,
      vmk: ctx.vmk,
      role: user.role,
      isPinMode,
      username: user.username,
      password: isPinMode ? undefined : String(raw.password),
      nowIso,
    });
    const transportMode =
      device.node_role === 'SERVER_MAIN'
        ? 'LOCAL_SERVER'
        : device.node_role === 'CLIENT_REMOTE'
          ? 'TAILSCALE'
          : 'LAN';
    const session = issueUserSession(ctx.db, {
      userId: user.id,
      pairedDevicePk: device.id,
      transportMode,
      serverIdentityPrivPem: ctx.tlsIdentity.serverIdentityPrivPem,
      nowUtc: now,
    });
    logEvt('AUTH_LOGIN_SUCCESS', 'user_sessions', `Sesion iniciada: ${user.username}`, nowIso, {
      userId: user.id,
      role: user.role,
      deviceId,
      entityId: session.sessionId,
      meta: { isPinMode, transportMode },
    });
    (ctx.licenseManager ?? ctx.licenseProvider).getStatus();
    const profile = AuthUserProfileSchema.parse({
      id: user.id,
      username: user.username,
      fullName: user.full_name,
      role: user.role,
      canViewSecretsDirect: user.can_view_secrets_direct === 1,
      secretScope: user.secret_scope,
      offlineCachePolicy: user.offline_cache_policy,
      portfolioScope: user.portfolio_scope ?? 'ALL_CLIENTS',
    });
    return { token: session.token, expiresAt: session.expiresAt, user: profile };
  });

  app.post('/api/v1/auth/logout', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    const nowIso = ctx.now().toISOString();
    const token = extractBearerToken(req.headers.authorization) ?? '';
    runImmediateTransaction(ctx.db, () => {
      ctx.db
        .prepare('UPDATE user_sessions SET revoked_at=? WHERE token_hash_sha256=?')
        .run(nowIso, sha256Hex(token));
    });
    logEvt('AUTH_LOGOUT', 'user_sessions', `Logout: ${actor.username}`, nowIso, {
      userId: actor.userId,
      role: actor.role,
      deviceId: actor.deviceId,
      entityId: actor.sessionId,
    });
    return { loggedOut: true };
  });

  app.post('/api/v1/auth/verify-unlock', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    const data = await parseOr400(AuthVerifyUnlockRequestSchema, req.body, reply);
    if (!data) return;
    const row = ctx.db
      .prepare('SELECT id, password_hash, is_active FROM users WHERE id = ?')
      .get(actor.userId) as { id: string; password_hash: string; is_active: number } | undefined;
    if (!row || row.is_active !== 1) {
      return reply.code(401).send({ ok: false, error: 'INVALID_CREDENTIALS' });
    }
    const now = ctx.now();
    const nowIso = now.toISOString();
    if (data.asMasterPassword) {
      const ok = await verifyPassword(data.secretOrPin, row.password_hash);
      if (!ok) {
        logEvt(
          'AUTH_PIN_UNLOCK_FAILED',
          'user_sessions',
          `Unlock fallido: ${actor.username}`,
          nowIso,
          {
            userId: actor.userId,
            role: actor.role,
            deviceId: actor.deviceId,
          },
        );
        return reply.code(401).send({ ok: false, error: 'INVALID_CREDENTIALS' });
      }
      resetUserPinLockout(ctx.db, actor.userId, nowIso);
      logEvt(
        'AUTH_PIN_UNLOCK_SUCCESS',
        'user_sessions',
        `Unlock master: ${actor.username}`,
        nowIso,
        {
          userId: actor.userId,
          role: actor.role,
          deviceId: actor.deviceId,
        },
      );
      return { ok: true };
    }
    const pinRes = await verifyUserPinWithLockout(ctx.db, actor.userId, data.secretOrPin, now);
    if (pinRes.status === 'LOCKED') {
      return reply
        .code(423)
        .send({ ok: false, error: 'PIN_LOCKED', pinLockedUntil: pinRes.pinLockedUntil });
    }
    if (pinRes.status === 'NO_PIN_CONFIGURED') {
      return reply.code(400).send({ ok: false, error: 'NO_PIN_CONFIGURED' });
    }
    if (pinRes.status !== 'UNLOCKED') {
      return reply
        .code(401)
        .send({ ok: false, error: 'INVALID_PIN', failedAttempts: pinRes.failedAttempts });
    }
    logEvt('AUTH_PIN_UNLOCK_SUCCESS', 'user_sessions', `Unlock PIN: ${actor.username}`, nowIso, {
      userId: actor.userId,
      role: actor.role,
      deviceId: actor.deviceId,
    });
    return { ok: true };
  });

  app.post('/api/v1/auth/recover-superadmin', async (req, reply) =>
    handleRecoverSuperadminRoute({
      ctx,
      rawBody: req.body,
      clientIp: req.ip,
      buckets: recoveryBuckets,
      reply,
    }),
  );
}
