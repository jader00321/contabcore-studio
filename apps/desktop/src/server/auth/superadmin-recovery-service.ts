import crypto from 'node:crypto';
import { RecoverSuperadminRequestSchema, type RecoverSuperadminResponse } from '@contabcore/shared';
import type { FastifyReply } from 'fastify';
import { appendAuditEvent } from '../audit/audit-service';
import { nextSyncSeq, parseOr400, type ServerRuntimeContext } from './auth-middleware';
import { hashPassword, hashPin } from '../crypto/password-hasher';
import { saveVmkAdminPasswordWrapFile } from '../crypto/admin-password-wrap';
import { normalizeRecoveryKey, unwrapVmkWithRecoveryKey } from '../crypto/recovery-key';
import { readVmkRecoveryWrapFile } from '../crypto/recovery-wrap-store';
import { wipeBuffer } from '../crypto/vault-cipher';
import { runImmediateTransaction } from '../db/connection';

export const RECOVERY_RATE_WINDOW_MS = 5 * 60 * 1000;
export const RECOVERY_MAX_ATTEMPTS = 5;
const HEX_64_RE = /^[0-9A-F]{64}$/;
const BUCKET_KEY = 'superadmin_recovery_loopback';

export interface RecoveryAttemptBucket {
  failures: number;
  windowStartMs: number;
  lockedUntilMs: number;
}

export function isLoopbackIp(ip: string | undefined): boolean {
  const norm = (ip ?? '').trim().toLowerCase();
  return norm === '127.0.0.1' || norm === '::1' || norm === '::ffff:127.0.0.1';
}

function verifyKeyAgainstVault(ctx: ServerRuntimeContext, rawKey: string): boolean {
  let norm: string;
  try {
    norm = normalizeRecoveryKey(rawKey);
  } catch {
    return false;
  }
  if (!HEX_64_RE.test(norm)) return false;

  const wrap = ctx.keysDir ? readVmkRecoveryWrapFile(ctx.keysDir) : null;
  if (wrap) {
    let unwrapped: Buffer | null = null;
    try {
      unwrapped = unwrapVmkWithRecoveryKey(wrap, norm);
      return unwrapped.length === ctx.vmk.length && crypto.timingSafeEqual(unwrapped, ctx.vmk);
    } catch {
      return false;
    } finally {
      if (unwrapped) wipeBuffer(unwrapped);
    }
  }

  const backupKey = ctx.getBackupRecoveryKey?.();
  if (!backupKey) return false;
  try {
    const a = crypto.createHash('sha256').update(norm, 'utf8').digest();
    const b = crypto.createHash('sha256').update(normalizeRecoveryKey(backupKey), 'utf8').digest();
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function failBucket(buckets: Map<string, RecoveryAttemptBucket>, nowMs: number) {
  const prev = buckets.get(BUCKET_KEY);
  const b: RecoveryAttemptBucket =
    !prev || nowMs - prev.windowStartMs > RECOVERY_RATE_WINDOW_MS
      ? { failures: 0, windowStartMs: nowMs, lockedUntilMs: 0 }
      : { ...prev };
  b.failures += 1;
  if (b.failures >= RECOVERY_MAX_ATTEMPTS) b.lockedUntilMs = nowMs + RECOVERY_RATE_WINDOW_MS;
  buckets.set(BUCKET_KEY, b);
  return b;
}

/** Recupera acceso in-place del SUPERADMIN con Hoja de Resguardo 256-bit (solo PC Principal). */
export async function handleRecoverSuperadminRoute(input: {
  ctx: ServerRuntimeContext;
  rawBody: unknown;
  clientIp: string | undefined;
  buckets: Map<string, RecoveryAttemptBucket>;
  reply: FastifyReply;
}): Promise<RecoverSuperadminResponse | unknown> {
  const { ctx, rawBody, clientIp, buckets, reply } = input;
  if (!isLoopbackIp(clientIp)) {
    return reply.code(403).send({
      error: 'RECOVERY_NOT_ALLOWED_REMOTE',
      message: 'La recuperación con Hoja de Resguardo solo se permite en la PC Principal.',
    });
  }

  const now = ctx.now();
  const [nowMs, nowIso] = [now.getTime(), now.toISOString()];
  const cur = buckets.get(BUCKET_KEY);
  if (cur && cur.lockedUntilMs > nowMs) {
    return reply.code(429).send({
      error: 'RECOVERY_RATE_LIMITED',
      message: 'Demasiados intentos con Hoja de Resguardo. Espere 5 minutos.',
    });
  }

  const data = await parseOr400(RecoverSuperadminRequestSchema, rawBody, reply);
  if (!data) return;

  if (!verifyKeyAgainstVault(ctx, data.recoveryKey)) {
    const upd = failBucket(buckets, nowMs);
    appendAuditEvent(ctx.db, {
      eventType: 'AUTH_LOGIN_FAILED',
      entityType: 'user_sessions',
      summary: 'Intento fallido de recuperación del Jefe con Hoja de Resguardo',
      metadata: { recoveryAttemptFailureCount: upd.failures },
      createdAt: nowIso,
    });
    const limited = upd.lockedUntilMs > nowMs;
    return reply.code(limited ? 429 : 403).send({
      error: limited ? 'RECOVERY_RATE_LIMITED' : 'INVALID_RECOVERY_KEY',
      message: limited
        ? 'Demasiados intentos fallidos con Hoja de Resguardo. Espere 5 minutos.'
        : 'La Hoja de Resguardo ingresada no coincide con la bóveda de este estudio.',
    });
  }

  const adminSql =
    "SELECT id, username, full_name FROM users WHERE role='SUPERADMIN' AND is_active=1 ORDER BY created_at ASC LIMIT 1";
  const admin = ctx.db.prepare(adminSql).get() as
    { id: string; username: string; full_name: string } | undefined;
  if (!admin) {
    return reply.code(404).send({
      error: 'SUPERADMIN_NOT_FOUND',
      message: 'No existe un Jefe del Estudio activo en la base de datos.',
    });
  }

  buckets.delete(BUCKET_KEY);
  if (data.mode === 'VERIFY') {
    return {
      ok: true,
      mode: 'VERIFY',
      verified: true,
      superadminUsername: admin.username,
      superadminFullName: admin.full_name,
    } satisfies RecoverSuperadminResponse;
  }

  const pwHash = await hashPassword(data.newPassword);
  const rawPin = typeof data.newPin === 'string' ? data.newPin.trim() : '';
  const pinHash = rawPin.length > 0 ? await hashPin(rawPin) : null;

  runImmediateTransaction(ctx.db, () => {
    const seq = nextSyncSeq(ctx.db);
    if (pinHash) {
      const sql =
        'UPDATE users SET password_hash=?, pin_hash=?, pin_failed_attempts=0, pin_locked_until=NULL, is_active=1, updated_at=?, sync_seq=? WHERE id=?';
      ctx.db.prepare(sql).run(pwHash, pinHash, nowIso, seq, admin.id);
    } else {
      const sql =
        'UPDATE users SET password_hash=?, pin_failed_attempts=0, pin_locked_until=NULL, is_active=1, updated_at=?, sync_seq=? WHERE id=?';
      ctx.db.prepare(sql).run(pwHash, nowIso, seq, admin.id);
    }
    const revSql = 'UPDATE user_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL';
    const rev = ctx.db.prepare(revSql).run(nowIso, admin.id);
    appendAuditEvent(ctx.db, {
      eventType: 'SUPERADMIN_RECOVERY_KEY_RESET',
      actorUserId: admin.id,
      actorRole: 'SUPERADMIN',
      entityType: 'user_sessions',
      entityId: admin.id,
      summary: `Acceso del Jefe restablecido con Hoja de Resguardo (${admin.username})`,
      metadata: { updatedPin: Boolean(pinHash), revokedPriorSessions: rev.changes },
      createdAt: nowIso,
    });
  });

  if (ctx.keysDir) {
    saveVmkAdminPasswordWrapFile(ctx.keysDir, ctx.vmk, admin.username, data.newPassword, nowIso);
  }

  return { ok: true, mode: 'RESET', recovered: true, username: admin.username };
}
