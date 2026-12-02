import {
  Board09QuerySchema,
  BulkImportSchedulesRequestSchema,
  CampaignItemsQuerySchema,
  CampaignStatusSchema,
  CampaignTypeSchema,
  CreateCampaignRequestSchema,
  ImportSchedulesCsvRequestSchema,
  isValidPeriodYm,
  LinkCampaignEvidenceRequestSchema,
  SunatScheduleTypeSchema,
  UpdateCampaignItemStatusSchema,
} from '@contabcore/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { gateAuth, parseOr400, type ServerRuntimeContext } from '../auth/auth-middleware';
import { requireLicenseWriteAccess } from '../middleware/license-guards';
import {
  createCampaignWithUniverse,
  getCampaignMatrix,
  getCampaignUniversePreview,
  getDailyBoard09Summary,
  linkEvidenceAndPresent,
  listCampaigns,
  OperationsServiceError,
  updateCampaignItemStatus,
} from '../operations/campaigns-service';
import {
  listSchedulesByYear,
  parseSchedulesCsv,
  upsertSchedulesBulk,
} from '../operations/sunat-schedules-repo';

const SchedulesQuerySchema = z.object({
  scheduleType: SunatScheduleTypeSchema.optional(),
  periodYm: z.string().trim().refine(isValidPeriodYm, 'Periodo invalido.').optional(),
});

const CampaignsQuerySchema = z.object({
  periodYm: z.string().trim().refine(isValidPeriodYm, 'Periodo invalido.').optional(),
  campaignType: CampaignTypeSchema.optional(),
  status: CampaignStatusSchema.optional(),
});

const CampaignUniversePreviewQuerySchema = z.object({
  campaignType: CampaignTypeSchema,
});

function parseYearOr400(rawYear: string, reply: FastifyReply): number | null {
  if (!/^\d{4}$/.test(rawYear)) {
    void reply.code(400).send({ error: 'INVALID_FISCAL_YEAR', message: 'Ano fiscal invalido.' });
    return null;
  }
  const year = Number(rawYear);
  if (year < 2020 || year > 2100) {
    void reply
      .code(400)
      .send({ error: 'INVALID_FISCAL_YEAR', message: 'Ano fuera de rango 2020..2100.' });
    return null;
  }
  return year;
}

function handleOperationsError(err: unknown, reply: FastifyReply) {
  if (err instanceof OperationsServiceError) {
    return reply.code(err.statusCode).send({
      error: err.code,
      message: err.message,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
  }
  throw err;
}

/** Registra las rutas REST v1 de tablero 0-9, cronogramas SUNAT y campanas con evidencias. */
export async function registerOperationsCampaignsRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  app.addContentTypeParser('text/csv', { parseAs: 'string' }, (_req, body, done) => {
    done(null, body);
  });

  app.get('/api/v1/operations/board-0-9', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE', message: 'Rol no autorizado.' });
    }
    const query = await parseOr400(Board09QuerySchema, req.query ?? {}, reply);
    if (!query) return;
    try {
      return getDailyBoard09Summary(ctx.db, actor, { ...query, nowUtc: ctx.now() });
    } catch (err) {
      return handleOperationsError(err, reply);
    }
  });

  app.get('/api/v1/schedules/:year', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE', message: 'Rol no autorizado.' });
    }
    const { year: rawYear } = req.params as { year: string };
    const fiscalYear = parseYearOr400(rawYear, reply);
    if (fiscalYear === null) return;
    const query = await parseOr400(SchedulesQuerySchema, req.query ?? {}, reply);
    if (!query) return;
    try {
      return { fiscalYear, items: listSchedulesByYear(ctx.db, fiscalYear, query) };
    } catch (err) {
      return handleOperationsError(err, reply);
    }
  });

  app.put('/api/v1/schedules/:year', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const { year: rawYear } = req.params as { year: string };
    const fiscalYear = parseYearOr400(rawYear, reply);
    if (fiscalYear === null) return;
    const body = await parseOr400(BulkImportSchedulesRequestSchema, req.body, reply);
    if (!body) return;

    const mismatch = body.entries.find(
      (e) => e.fiscalYear !== undefined && e.fiscalYear !== fiscalYear,
    );
    if (mismatch) {
      return reply.code(400).send({
        error: 'FISCAL_YEAR_MISMATCH',
        message: `El registro tiene fiscalYear=${mismatch.fiscalYear} distinto a ruta ${fiscalYear}.`,
      });
    }

    const normalized = body.entries.map((e) => ({ ...e, fiscalYear }));
    try {
      const now = ctx.now();
      const result = upsertSchedulesBulk(ctx.db, actor, normalized, now, 'BULK_JSON');
      ctx.socketHub.emitSyncDelta({
        entity: 'sunat_schedules',
        entityId: String(fiscalYear),
        updatedAt: now.toISOString(),
      });
      return { fiscalYear, ...result };
    } catch (err) {
      return handleOperationsError(err, reply);
    }
  });

  app.post('/api/v1/schedules/:year/import-csv', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const { year: rawYear } = req.params as { year: string };
    const fiscalYear = parseYearOr400(rawYear, reply);
    if (fiscalYear === null) return;
    const rawBody = typeof req.body === 'string' ? { csvText: req.body } : req.body;
    const body = await parseOr400(ImportSchedulesCsvRequestSchema, rawBody, reply);
    if (!body) return;

    try {
      const entries = parseSchedulesCsv(body.csvText, fiscalYear);
      const now = ctx.now();
      const result = upsertSchedulesBulk(ctx.db, actor, entries, now, 'CSV_IMPORT');
      ctx.socketHub.emitSyncDelta({
        entity: 'sunat_schedules',
        entityId: String(fiscalYear),
        updatedAt: now.toISOString(),
      });
      return { fiscalYear, ...result };
    } catch (err) {
      return handleOperationsError(err, reply);
    }
  });

  app.get('/api/v1/campaigns', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE', message: 'Rol no autorizado.' });
    }
    const query = await parseOr400(CampaignsQuerySchema, req.query ?? {}, reply);
    if (!query) return;
    try {
      return { items: listCampaigns(ctx.db, actor, query, ctx.now()) };
    } catch (err) {
      return handleOperationsError(err, reply);
    }
  });

  app.get('/api/v1/campaigns/universe-preview', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    const query = await parseOr400(CampaignUniversePreviewQuerySchema, req.query ?? {}, reply);
    if (!query) return;
    try {
      return getCampaignUniversePreview(ctx.db, actor, query.campaignType);
    } catch (err) {
      return handleOperationsError(err, reply);
    }
  });

  app.get('/api/v1/campaigns/:id/items', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE', message: 'Rol no autorizado.' });
    }
    const { id } = req.params as { id: string };
    const query = await parseOr400(CampaignItemsQuerySchema, req.query ?? {}, reply);
    if (!query) return;
    try {
      return getCampaignMatrix(ctx.db, actor, id, query, ctx.now());
    } catch (err) {
      return handleOperationsError(err, reply);
    }
  });

  app.post('/api/v1/campaigns', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const body = await parseOr400(CreateCampaignRequestSchema, req.body, reply);
    if (!body) return;
    try {
      const now = ctx.now();
      const created = createCampaignWithUniverse(ctx.db, actor, body, now);
      ctx.socketHub.emitSyncDelta({
        entity: 'campaigns',
        entityId: created.campaign.id,
        updatedAt: now.toISOString(),
      });
      return reply.code(201).send(created);
    } catch (err) {
      return handleOperationsError(err, reply);
    }
  });

  app.post('/api/v1/campaigns/:id/items/:itemId/link-evidence', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE', message: 'Rol no autorizado.' });
    }
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const { id, itemId } = req.params as { id: string; itemId: string };
    const body = await parseOr400(LinkCampaignEvidenceRequestSchema, req.body ?? {}, reply);
    if (!body) return;
    try {
      const now = ctx.now();
      const updated = linkEvidenceAndPresent(
        ctx.db,
        actor,
        { campaignId: id, itemId, ...body },
        now,
      );
      ctx.socketHub.emitSyncDelta({
        entity: 'campaign_items',
        entityId: itemId,
        clientId: updated.clientId,
        updatedAt: now.toISOString(),
      });
      return updated;
    } catch (err) {
      return handleOperationsError(err, reply);
    }
  });

  app.patch('/api/v1/campaigns/:id/items/:itemId/status', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const { id, itemId } = req.params as { id: string; itemId: string };
    const body = await parseOr400(UpdateCampaignItemStatusSchema, req.body, reply);
    if (!body) return;
    try {
      const now = ctx.now();
      const updated = updateCampaignItemStatus(
        ctx.db,
        actor,
        { campaignId: id, itemId, ...body },
        now,
      );
      ctx.socketHub.emitSyncDelta({
        entity: 'campaign_items',
        entityId: itemId,
        clientId: updated.clientId,
        updatedAt: now.toISOString(),
      });
      return updated;
    } catch (err) {
      return handleOperationsError(err, reply);
    }
  });
}
