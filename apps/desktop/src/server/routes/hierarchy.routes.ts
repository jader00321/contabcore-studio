import {
  AckDirectOrderRequestSchema,
  AddFindingCommentRequestSchema,
  CreateDirectOrderRequestSchema,
  CreateFindingRequestSchema,
  DirectOrderPrioritySchema,
  DirectOrderStatusSchema,
  ExecutiveReportQuerySchema,
  FindingSeveritySchema,
  FindingStatusSchema,
  ResolveFindingRequestSchema,
  TriageFindingRequestSchema,
  type CompleteDirectOrderRequest,
  type EscalateFindingRequest,
} from '@contabcore/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { gateAuth, parseOr400, type ServerRuntimeContext } from '../auth/auth-middleware';
import { requireLicenseFeature, requireLicenseWriteAccess } from '../middleware/license-guards';
import {
  acknowledgeDirectOrder,
  addFindingComment,
  buildExecutiveReport,
  completeDirectOrder,
  createFinding,
  decideEscalatedFinding,
  escalateFindingToBoss,
  HierarchyServiceError,
  issueDirectOrder,
  listDirectOrders,
  listFindings,
  triageOrClarifyFinding,
} from '../hierarchy/findings-orders-service';

const PresenceQuerySchema = z.object({
  clientId: z.string().uuid().optional(),
  portalCode: z.string().trim().min(2).max(80).optional(),
  userId: z.string().uuid().optional(),
});

const FindingsQuerySchema = z.object({
  status: FindingStatusSchema.optional(),
  severity: FindingSeveritySchema.optional(),
  clientId: z.string().trim().min(1).optional(),
  includeAll: z.enum(['0', '1', 'true', 'false']).optional(),
});

const OrdersQuerySchema = z.object({
  assignedTo: z.string().trim().min(1).optional(),
  status: DirectOrderStatusSchema.optional(),
  priority: DirectOrderPrioritySchema.optional(),
  clientId: z.string().trim().min(1).optional(),
});

function handleHierarchyError(err: unknown, reply: FastifyReply) {
  if (err instanceof HierarchyServiceError) {
    return reply.code(err.statusCode).send({
      error: err.code,
      message: err.message,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
  }
  throw err;
}

/** Registra rutas REST v1 de Presencia anti-colision, Hallazgos, Ordenes Directas y Reporte Ejecutivo. */
export async function registerHierarchyRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  app.get('/api/v1/presence/active', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE', message: 'Rol sin acceso.' });
    }
    const q = await parseOr400(PresenceQuerySchema, req.query ?? {}, reply);
    if (!q) return;

    const tracker = ctx.presenceTracker ?? ctx.socketHub.presenceTracker;
    const isScoped =
      actor.role === 'ACCOUNTANT_WORKER' ||
      (actor.role === 'TRUSTED_REMOTE_ADMIN' && actor.secretScope !== 'GLOBAL');
    let allowedClientIds: Set<string> | undefined;
    if (isScoped) {
      const rows = ctx.db
        .prepare('SELECT client_id FROM client_assignments WHERE user_id = ? AND is_active = 1')
        .all(actor.userId) as Array<{ client_id: string }>;
      allowedClientIds = new Set(rows.map((r) => r.client_id));
    }

    const items = tracker.listActivePresence({ ...q, allowedClientIds });
    const collision =
      q.clientId && q.portalCode && (!allowedClientIds || allowedClientIds.has(q.clientId))
        ? tracker.checkCollision(q.clientId, q.portalCode, actor.userId)
        : undefined;
    return { items, ...(collision ? { collision } : {}) };
  });

  app.get('/api/v1/findings', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    const q = await parseOr400(FindingsQuerySchema, req.query ?? {}, reply);
    if (!q) return;
    try {
      const includeAll = q.includeAll === '1' || q.includeAll === 'true';
      return { items: listFindings(ctx.db, actor, { ...q, includeAll }) };
    } catch (err) {
      return handleHierarchyError(err, reply);
    }
  });

  app.post('/api/v1/findings', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE', message: 'Rol no autorizado.' });
    }
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    if (!requireLicenseFeature(ctx, 'hierarchyWorkflow', reply)) return;
    const body = await parseOr400(CreateFindingRequestSchema, req.body, reply);
    if (!body) return;
    try {
      const now = ctx.now();
      const created = createFinding(ctx.db, ctx.socketHub, actor, body, now);
      ctx.socketHub.emitSyncDelta({
        entity: 'findings',
        entityId: created.id,
        clientId: created.clientId,
        updatedAt: now.toISOString(),
      });
      return reply.code(201).send(created);
    } catch (err) {
      return handleHierarchyError(err, reply);
    }
  });

  app.post('/api/v1/findings/:id/comments', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    if (!requireLicenseFeature(ctx, 'hierarchyWorkflow', reply)) return;
    const { id } = req.params as { id: string };
    const body = await parseOr400(AddFindingCommentRequestSchema, req.body, reply);
    if (!body) return;
    try {
      const now = ctx.now();
      const updated = addFindingComment(ctx.db, actor, id, body, now);
      ctx.socketHub.emitSyncDelta({
        entity: 'findings',
        entityId: updated.id,
        clientId: updated.clientId,
        updatedAt: now.toISOString(),
      });
      return reply.code(201).send(updated);
    } catch (err) {
      return handleHierarchyError(err, reply);
    }
  });

  app.patch('/api/v1/findings/:id/triage', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    if (!requireLicenseFeature(ctx, 'hierarchyWorkflow', reply)) return;
    const { id } = req.params as { id: string };
    const body = await parseOr400(TriageFindingRequestSchema, req.body, reply);
    if (!body) return;
    try {
      const now = ctx.now();
      const updated = triageOrClarifyFinding(ctx.db, ctx.socketHub, actor, id, body, now);
      ctx.socketHub.emitSyncDelta({
        entity: 'findings',
        entityId: updated.id,
        clientId: updated.clientId,
        updatedAt: now.toISOString(),
      });
      return updated;
    } catch (err) {
      return handleHierarchyError(err, reply);
    }
  });

  app.post('/api/v1/findings/:id/escalate', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    if (!requireLicenseFeature(ctx, 'hierarchyWorkflow', reply)) return;
    const { id } = req.params as { id: string };
    try {
      const now = ctx.now();
      const body = (req.body ?? {}) as EscalateFindingRequest;
      const updated = escalateFindingToBoss(ctx.db, ctx.socketHub, actor, id, body, now);
      ctx.socketHub.emitSyncDelta({
        entity: 'findings',
        entityId: updated.id,
        clientId: updated.clientId,
        updatedAt: now.toISOString(),
      });
      return updated;
    } catch (err) {
      return handleHierarchyError(err, reply);
    }
  });

  app.post('/api/v1/findings/:id/decide', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    if (!requireLicenseFeature(ctx, 'hierarchyWorkflow', reply)) return;
    const { id } = req.params as { id: string };
    const body = await parseOr400(ResolveFindingRequestSchema, req.body, reply);
    if (!body) return;
    try {
      const now = ctx.now();
      const updated = decideEscalatedFinding(ctx.db, ctx.socketHub, actor, id, body, now);
      ctx.socketHub.emitSyncDelta({
        entity: 'findings',
        entityId: updated.id,
        clientId: updated.clientId,
        updatedAt: now.toISOString(),
      });
      return updated;
    } catch (err) {
      return handleHierarchyError(err, reply);
    }
  });

  app.get('/api/v1/orders', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    const q = await parseOr400(OrdersQuerySchema, req.query ?? {}, reply);
    if (!q) return;
    try {
      return { items: listDirectOrders(ctx.db, actor, q) };
    } catch (err) {
      return handleHierarchyError(err, reply);
    }
  });

  app.post('/api/v1/orders', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    if (!requireLicenseFeature(ctx, 'hierarchyWorkflow', reply)) return;
    const body = await parseOr400(CreateDirectOrderRequestSchema, req.body, reply);
    if (!body) return;
    try {
      const now = ctx.now();
      const res = issueDirectOrder(ctx.db, ctx.socketHub, actor, body, now);
      ctx.socketHub.emitSyncDelta({
        entity: 'direct_orders',
        entityId: res.primaryOrder.id,
        clientId: res.primaryOrder.clientId ?? undefined,
        updatedAt: now.toISOString(),
      });
      return reply
        .code(201)
        .send(
          res.createdOrders.length > 1
            ? { ...res.primaryOrder, orders: res.createdOrders }
            : res.primaryOrder,
        );
    } catch (err) {
      return handleHierarchyError(err, reply);
    }
  });

  app.post('/api/v1/orders/:id/ack', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    if (!requireLicenseFeature(ctx, 'hierarchyWorkflow', reply)) return;
    const { id } = req.params as { id: string };
    const body = await parseOr400(AckDirectOrderRequestSchema, req.body ?? {}, reply);
    if (!body) return;
    try {
      const now = ctx.now();
      const updated = acknowledgeDirectOrder(ctx.db, ctx.socketHub, actor, id, body, now);
      ctx.socketHub.emitSyncDelta({
        entity: 'direct_orders',
        entityId: updated.id,
        clientId: updated.clientId ?? undefined,
        updatedAt: now.toISOString(),
      });
      return updated;
    } catch (err) {
      return handleHierarchyError(err, reply);
    }
  });

  app.post('/api/v1/orders/:id/complete', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    if (!requireLicenseFeature(ctx, 'hierarchyWorkflow', reply)) return;
    const { id } = req.params as { id: string };
    try {
      const now = ctx.now();
      const body = (req.body ?? {}) as CompleteDirectOrderRequest;
      const updated = completeDirectOrder(ctx.db, ctx.socketHub, actor, id, body, now);
      ctx.socketHub.emitSyncDelta({
        entity: 'direct_orders',
        entityId: updated.id,
        clientId: updated.clientId ?? undefined,
        updatedAt: now.toISOString(),
      });
      return updated;
    } catch (err) {
      return handleHierarchyError(err, reply);
    }
  });

  app.get('/api/v1/reports/executive', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    const q = await parseOr400(ExecutiveReportQuerySchema, req.query ?? {}, reply);
    if (!q) return;
    try {
      return buildExecutiveReport(ctx.db, actor, q, ctx.now());
    } catch (err) {
      return handleHierarchyError(err, reply);
    }
  });
}
