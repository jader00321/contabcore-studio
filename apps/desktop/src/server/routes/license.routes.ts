import type { LicenseActivationResult } from '@contabcore/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { gateAuth, parseOr400, type ServerRuntimeContext } from '../auth/auth-middleware';
import type { LicenseAuditActor } from '../licensing/ed25519-offline-provider';
import { resolveLicenseManager } from '../middleware/license-guards';

const ActivateLicenseBodySchema = z.union([
  z.object({ licContentOrPath: z.string().trim().min(1) }),
  z.object({ licContent: z.string().trim().min(1) }),
  z.object({ filePath: z.string().trim().min(1) }),
  z.object({ license: z.record(z.string(), z.unknown()) }),
  z.object({ schemaVersion: z.literal(1) }).passthrough(),
]);

const StartTrialBodySchema = z
  .object({
    durationDays: z.union([z.literal(15), z.literal(30)]).default(15),
  })
  .optional();

type AuditableLicenseManager = {
  activateLicense: (
    licContentOrPath: string,
    actor?: LicenseAuditActor,
  ) => Promise<LicenseActivationResult>;
  startTrialIfEligible: (
    durationDays?: 15 | 30,
    actor?: LicenseAuditActor,
  ) => Promise<LicenseActivationResult>;
};

function extractLicInput(body: z.infer<typeof ActivateLicenseBodySchema>): string {
  if ('licContentOrPath' in body && typeof body.licContentOrPath === 'string') {
    return body.licContentOrPath;
  }
  if ('licContent' in body && typeof body.licContent === 'string') {
    return body.licContent;
  }
  if ('filePath' in body && typeof body.filePath === 'string') {
    return body.filePath;
  }
  if ('license' in body && body.license && typeof body.license === 'object') {
    return JSON.stringify(body.license);
  }
  return JSON.stringify(body);
}

function mapActivationErrorStatus(errorCode?: LicenseActivationResult['errorCode']): number {
  if (errorCode === 'CLOCK_ROLLBACK') return 403;
  if (errorCode === 'TRIAL_ALREADY_USED') return 409;
  return 400;
}

/**
 * Registra rutas REST v1 de estado, activacion offline .lic Ed25519 y prueba gratuita TRIAL.
 */
export async function registerLicenseRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  app.get('/api/v1/license/status', async (req, reply) => {
    if (!(await gateAuth(ctx, req, reply))) return;
    return resolveLicenseManager(ctx).getStatus();
  });

  app.post('/api/v1/license/activate', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;

    const parsed = await parseOr400(ActivateLicenseBodySchema, req.body, reply);
    if (!parsed) return;

    const licInput = extractLicInput(parsed);
    const manager = resolveLicenseManager(ctx) as unknown as AuditableLicenseManager;
    const result = await manager.activateLicense(licInput, {
      userId: actor.userId,
      role: actor.role,
      deviceId: actor.deviceId,
    });
    if (!result.success) {
      return reply.code(mapActivationErrorStatus(result.errorCode)).send({
        ...result,
        error: result.errorCode ?? 'LICENSE_ACTIVATION_FAILED',
      });
    }
    return result;
  });

  app.post('/api/v1/license/start-trial', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;

    const parsed = await parseOr400(StartTrialBodySchema, req.body ?? {}, reply);
    if (parsed === null) return;

    const durationDays = parsed?.durationDays ?? 15;
    const manager = resolveLicenseManager(ctx) as unknown as AuditableLicenseManager;
    const result = await manager.startTrialIfEligible(durationDays, {
      userId: actor.userId,
      role: actor.role,
      deviceId: actor.deviceId,
    });
    if (!result.success) {
      return reply.code(mapActivationErrorStatus(result.errorCode)).send({
        ...result,
        error: result.errorCode ?? 'TRIAL_UNAVAILABLE',
      });
    }
    return result;
  });
}
