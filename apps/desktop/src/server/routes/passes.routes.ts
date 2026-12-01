import {
  RequestTempPassRequestSchema,
  ResolveTempPassRequestSchema,
  RevokeTempPassRequestSchema,
  TEMP_PASS_STATUSES,
} from '@contabcore/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { gateAuth, parseOr400, type ServerRuntimeContext } from '../auth/auth-middleware';
import { requireLicenseFeature, requireLicenseWriteAccess } from '../middleware/license-guards';
import { TempPassServiceError, type TempPassService } from '../vault/temp-pass-service';

const ListTempPassesQuerySchema = z.object({
  status: z.enum(TEMP_PASS_STATUSES).optional(),
  clientId: z.string().uuid().optional(),
  vaultEntryId: z.string().uuid().optional(),
  workerUserId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

function handleServiceError(err: unknown, reply: FastifyReply) {
  if (err instanceof TempPassServiceError) {
    return reply.code(err.statusCode).send({ error: err.code, message: err.message });
  }
  throw err;
}

/** Registra las rutas REST v1 de Pases Temporales (/api/v1/passes/*). */
export async function registerPassesRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
  tempPassService: TempPassService,
): Promise<void> {
  app.post('/api/v1/passes/request', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE', message: 'Rol no autorizado.' });
    }
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    if (!requireLicenseFeature(ctx, 'tempAccessPasses', reply)) return;
    const body = await parseOr400(RequestTempPassRequestSchema, req.body, reply);
    if (!body) return;
    try {
      const created = tempPassService.requestTempPass(actor, body);
      return reply.code(201).send(created);
    } catch (err) {
      return handleServiceError(err, reply);
    }
  });

  app.get('/api/v1/passes', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE', message: 'Rol no autorizado.' });
    }
    const query = await parseOr400(ListTempPassesQuerySchema, req.query ?? {}, reply);
    if (!query) return;
    try {
      return { items: tempPassService.listTempPasses(actor, query) };
    } catch (err) {
      return handleServiceError(err, reply);
    }
  });

  app.patch('/api/v1/passes/:id/resolve', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    if (!requireLicenseFeature(ctx, 'tempAccessPasses', reply)) return;
    const { id } = req.params as { id: string };
    const body = await parseOr400(ResolveTempPassRequestSchema, req.body, reply);
    if (!body) return;
    try {
      return tempPassService.resolveTempPass(actor, id, body);
    } catch (err) {
      return handleServiceError(err, reply);
    }
  });

  app.post('/api/v1/passes/:id/revoke', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    if (!requireLicenseFeature(ctx, 'tempAccessPasses', reply)) return;
    const { id } = req.params as { id: string };
    const body = await parseOr400(RevokeTempPassRequestSchema, req.body ?? {}, reply);
    if (!body) return;
    try {
      return tempPassService.revokeTempPass(actor, id, body.note ?? body.reason);
    } catch (err) {
      return handleServiceError(err, reply);
    }
  });
}
