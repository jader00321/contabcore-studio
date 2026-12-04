import fs from 'node:fs';
import path from 'node:path';
import { AuthorizedUsbCreateSchema, canCreateLocalBackupOnDevice } from '@contabcore/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { createElectronDpapiBackend } from '../../main/security/dpapi-vmk-store';
import { appendAuditEvent } from '../audit/audit-service';
import {
  authenticateToken,
  gateAuth,
  parseOr400,
  type AuthenticatedActor,
  type ServerRuntimeContext,
} from '../auth/auth-middleware';
import {
  DriveAuthUrlBodySchema,
  DriveCallbackBodySchema,
  DriveUploadBodySchema,
  HistoryQuerySchema,
  LocalBackupBodySchema,
  RestoreBackupBodySchema,
  mapBackupHistoryDto,
  mapUsbDeviceDto,
  queryBackupHistory,
  registerAuthorizedUsbDevice,
  revokeAuthorizedUsbDevice,
} from '../backups/backup-history-repo';
import {
  CcbakPackagerError,
  createCcbakBackup,
  findLatestCcbakFile,
} from '../backups/ccbak-packager';
import { DisasterRestoreError, restoreFromCcbak } from '../backups/disaster-restore';
import { GoogleDriveBackupError } from '../backups/google-drive-client';
import { requireLicenseFeature } from '../middleware/license-guards';

function resolveSuperadminApproval(
  ctx: ServerRuntimeContext,
  bodyToken?: string,
  headerToken?: string | string[],
): boolean {
  const raw = bodyToken ?? (typeof headerToken === 'string' ? headerToken : undefined);
  if (!raw) return false;
  const approver = authenticateToken(ctx.db, raw, ctx.tlsIdentity.serverIdentityPubPem, ctx.now());
  return approver?.role === 'SUPERADMIN';
}

function handleDriveError(err: unknown, reply: FastifyReply) {
  if (err instanceof GoogleDriveBackupError || err instanceof CcbakPackagerError) {
    const status = err.code === 'DRIVE_NOT_AUTHENTICATED' ? 401 : 400;
    return reply.code(status).send({ error: err.code, message: err.message });
  }
  throw err;
}

function auditBlockedBackup(
  ctx: ServerRuntimeContext,
  actor: AuthenticatedActor,
  code: string,
  summary: string,
): void {
  appendAuditEvent(ctx.db, {
    eventType: 'BACKUP_LOCAL_BLOCKED',
    actorUserId: actor.userId,
    actorRole: actor.role,
    deviceId: actor.deviceId,
    entityType: 'backup_history',
    summary,
    metadata: { reason: code, nodeRole: actor.nodeRole },
    createdAt: ctx.now().toISOString(),
  });
}

/** Registra las rutas REST v1 de Triple Respaldo (.ccbak Local, USB Autorizadas, Google Drive y Restauracion). */
export async function registerBackupsRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  app.post('/api/v1/backups/local', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role !== 'SUPERADMIN' && actor.role !== 'OPERATIONAL_ADMIN') {
      auditBlockedBackup(ctx, actor, 'FORBIDDEN_ROLE', `Respaldo local denegado a ${actor.role}`);
      return reply
        .code(403)
        .send({ error: 'FORBIDDEN_ROLE', message: `Rol ${actor.role} no autorizado.` });
    }
    const body = await parseOr400(LocalBackupBodySchema, req.body ?? {}, reply);
    if (!body) return;

    const isMainServerDevice = actor.nodeRole === 'SERVER_MAIN';
    const hasApproval = resolveSuperadminApproval(
      ctx,
      body.superadminApprovalToken,
      req.headers['x-superadmin-approval'],
    );
    if (!canCreateLocalBackupOnDevice(actor.role, isMainServerDevice, hasApproval)) {
      auditBlockedBackup(
        ctx,
        actor,
        'LOCAL_BACKUP_PC_MAIN_ONLY',
        `Bloqueado respaldo local en ${actor.nodeRole}`,
      );
      return reply.code(403).send({
        error: 'LOCAL_BACKUP_PC_MAIN_ONLY',
        message: 'RN-14: Los respaldos locales solo pueden generarse en la PC Principal.',
      });
    }
    if (!ctx.backupDir) {
      return reply.code(400).send({ error: 'BACKUP_DIR_UNAVAILABLE' });
    }
    const recoveryKey = body.recoveryKey ?? ctx.getBackupRecoveryKey?.();
    if (!recoveryKey) {
      return reply.code(400).send({ error: 'RECOVERY_KEY_REQUIRED' });
    }
    const receipt = await createCcbakBackup(ctx.db, ctx.vmk, recoveryKey, ctx.backupDir, {
      triggerMode: body.triggerMode ?? 'MANUAL_SUPERADMIN',
      reason: body.reason,
      triggeredBy: actor.userId,
      actorRole: actor.role,
      originDeviceId: actor.deviceId,
      keysDir: ctx.keysDir,
      now: ctx.now(),
    });
    return reply.code(201).send({ ...receipt, targetType: 'LOCAL', status: 'EXITOSO' });
  });

  app.get('/api/v1/backups/history', async (req, reply) => {
    if (!(await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']))) return;
    const query = await parseOr400(HistoryQuerySchema, req.query ?? {}, reply);
    if (!query) return;
    return { items: queryBackupHistory(ctx.db, query).map(mapBackupHistoryDto) };
  });

  app.get('/api/v1/backups/usb-devices', async (req, reply) => {
    if (!(await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']))) return;
    const rows = ctx.db
      .prepare('SELECT * FROM authorized_usb_devices ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    return { items: rows.map(mapUsbDeviceDto) };
  });

  app.post('/api/v1/backups/usb-devices', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;
    const data = await parseOr400(AuthorizedUsbCreateSchema, req.body, reply);
    if (!data) return;
    const res = registerAuthorizedUsbDevice(ctx.db, {
      ...data,
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      nowIso: ctx.now().toISOString(),
    });
    if (res.conflict) return reply.code(409).send({ error: 'USB_DEVICE_ALREADY_REGISTERED' });
    return reply.code(201).send(res.device);
  });

  app.delete('/api/v1/backups/usb-devices/:id', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;
    const { id } = req.params as { id: string };
    const revoked = revokeAuthorizedUsbDevice(ctx.db, {
      id,
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      nowIso: ctx.now().toISOString(),
    });
    if (!revoked) return reply.code(404).send({ error: 'USB_DEVICE_NOT_FOUND' });
    return { revoked: true, id, isActive: false, isRevoked: true };
  });

  app.get('/api/v1/backups/drive/status', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    const status = ctx.driveClient?.getStoredTokensStatus();
    const linked = Boolean(status?.linked);
    const lastUploadAt = ctx.driveClient?.getLastSuccessfulUploadAt() ?? null;
    return {
      linked,
      accountEmail: linked ? 'Cuenta Google Drive vinculada' : null,
      lastUploadAt,
    };
  });

  app.post('/api/v1/backups/drive/auth-url', async (req, reply) => {
    if (!(await gateAuth(ctx, req, reply, ['SUPERADMIN']))) return;
    if (!requireLicenseFeature(ctx, 'googleDriveBackup', reply)) return;
    if (!ctx.driveClient) return reply.code(503).send({ error: 'DRIVE_CLIENT_UNAVAILABLE' });
    const body = await parseOr400(DriveAuthUrlBodySchema, req.body ?? {}, reply);
    if (!body) return;
    const auth = ctx.driveClient.createAuthorizationUrl(body);
    return {
      authUrl: auth.authUrl,
      state: auth.state,
      redirectUri: auth.redirectUri,
      codeChallengeMethod: auth.codeChallengeMethod,
      scope: auth.scope,
    };
  });

  app.post('/api/v1/backups/drive/callback', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;
    if (!requireLicenseFeature(ctx, 'googleDriveBackup', reply)) return;
    if (!ctx.driveClient) return reply.code(503).send({ error: 'DRIVE_CLIENT_UNAVAILABLE' });
    const body = await parseOr400(DriveCallbackBodySchema, req.body, reply);
    if (!body) return;
    try {
      const result = await ctx.driveClient.exchangeAuthorizationCode(body);
      appendAuditEvent(ctx.db, {
        eventType: 'BACKUP_DRIVE_LINKED',
        actorUserId: actor.userId,
        actorRole: actor.role,
        deviceId: actor.deviceId,
        entityType: 'backup_history',
        summary: 'Google Drive OAuth 2.0 PKCE vinculado para respaldos cifrados',
        metadata: { scope: result.scope, expiresAtIso: result.expiresAtIso },
        createdAt: ctx.now().toISOString(),
      });
      return result;
    } catch (err) {
      return handleDriveError(err, reply);
    }
  });

  app.post('/api/v1/backups/drive/upload', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (actor.role === 'OPERATIONAL_ADMIN' && actor.nodeRole !== 'SERVER_MAIN') {
      return reply.code(403).send({ error: 'LOCAL_BACKUP_PC_MAIN_ONLY' });
    }
    if (!requireLicenseFeature(ctx, 'googleDriveBackup', reply)) return;
    if (!ctx.driveClient) return reply.code(503).send({ error: 'DRIVE_CLIENT_UNAVAILABLE' });
    const body = await parseOr400(DriveUploadBodySchema, req.body ?? {}, reply);
    if (!body) return;

    let targetPath = body.ccbakPath
      ? path.resolve(body.ccbakPath)
      : ctx.backupDir
        ? findLatestCcbakFile(ctx.backupDir)
        : null;
    if (!targetPath && ctx.backupDir) {
      const key = body.recoveryKey ?? ctx.getBackupRecoveryKey?.();
      if (key) {
        const created = await createCcbakBackup(ctx.db, ctx.vmk, key, ctx.backupDir, {
          triggeredBy: actor.userId,
          actorRole: actor.role,
          originDeviceId: actor.deviceId,
          keysDir: ctx.keysDir,
          now: ctx.now(),
        });
        targetPath = created.filePath;
      }
    }
    if (!targetPath || !fs.existsSync(targetPath)) {
      return reply.code(400).send({ error: 'CCBAK_NOT_FOUND' });
    }
    try {
      return await ctx.driveClient.uploadCcbakResumable(targetPath, {
        triggeredBy: actor.userId,
        actorRole: actor.role,
        originDeviceId: actor.deviceId,
      });
    } catch (err) {
      return handleDriveError(err, reply);
    }
  });

  app.post('/api/v1/backups/restore', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;
    const body = await parseOr400(RestoreBackupBodySchema, req.body, reply);
    if (!body) return;
    const resolvedCcbak = path.resolve(body.ccbakPath);
    if (!fs.existsSync(resolvedCcbak)) return reply.code(404).send({ error: 'CCBAK_NOT_FOUND' });

    const dpapiBackend = ctx.dpapiBackend ?? createElectronDpapiBackend();
    if (!dpapiBackend.isEncryptionAvailable()) {
      return reply.code(503).send({ error: 'DPAPI_UNAVAILABLE' });
    }

    const activeDb = ctx.db.name && ctx.db.name !== ':memory:' ? path.resolve(ctx.db.name) : null;
    const requested = body.targetDbPath ? path.resolve(body.targetDbPath) : null;
    const baseDir = ctx.backupDir ?? (activeDb ? path.dirname(activeDb) : process.cwd());
    const targetDbPath =
      requested && requested !== activeDb
        ? requested
        : path.join(baseDir, 'restore-staging', `restored-${Date.now()}.sqlite`);
    const targetVmkDpapiPath = body.targetVmkDpapiPath
      ? path.resolve(body.targetVmkDpapiPath)
      : path.join(path.dirname(targetDbPath), 'keys', 'vmk.dpapi');

    const restoreMode = body.mode ?? 'RECOVERY_KEY';
    const restoreCreds =
      restoreMode === 'ADMIN_PASSWORD'
        ? {
            mode: 'ADMIN_PASSWORD' as const,
            adminUsername: body.adminUsername!,
            adminPassword: body.adminPassword!,
          }
        : {
            mode: 'RECOVERY_KEY' as const,
            recoveryKey: body.recoveryKey!,
          };

    try {
      const result = await restoreFromCcbak({
        ...restoreCreds,
        ccbakPath: resolvedCcbak,
        targetDbPath,
        targetVmkDpapiPath,
        dpapiBackend,
        expectedSha256: body.expectedSha256,
        preRestoreBackupDir: body.preRestoreBackupDir ?? ctx.backupDir,
        now: ctx.now(),
      });
      appendAuditEvent(ctx.db, {
        eventType: 'BACKUP_RESTORED',
        actorUserId: actor.userId,
        actorRole: actor.role,
        deviceId: actor.deviceId,
        entityType: 'backup_history',
        summary: `Restauracion verificada desde .ccbak (${path.basename(resolvedCcbak)})`,
        metadata: {
          mode: restoreMode,
          ccbakPath: resolvedCcbak,
          restoredDbPath: result.restoredDbPath,
          clientsCount: result.clientsCount,
          vaultEntriesCount: result.vaultEntriesCount,
        },
        createdAt: ctx.now().toISOString(),
      });
      return { restored: true, ...result };
    } catch (err) {
      if (err instanceof DisasterRestoreError) {
        appendAuditEvent(ctx.db, {
          eventType: 'BACKUP_RESTORE_FAILED',
          actorUserId: actor.userId,
          actorRole: actor.role,
          deviceId: actor.deviceId,
          entityType: 'backup_history',
          summary: `Fallo restauracion .ccbak (${err.code})`,
          metadata: { mode: restoreMode, code: err.code },
          createdAt: ctx.now().toISOString(),
        });
        return reply
          .code(err.code === 'CCBAK_NOT_FOUND' ? 404 : 400)
          .send({ error: err.code, message: err.message });
      }
      throw err;
    }
  });
}
