import { PortableSchedulesBundleSchema, PortableTemplatesBundleSchema } from '@contabcore/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { gateAuth, parseOr400, type ServerRuntimeContext } from '../auth/auth-middleware';
import { requireLicenseWriteAccess } from '../middleware/license-guards';
import { OperationsServiceError } from '../operations/operations-error';
import {
  exportImportTemplatesBundle,
  exportSunatSchedulesBundle,
  importPortableSchedulesBundle,
  importPortableTemplatesBundle,
  PortabilityServiceError,
} from '../portability/templates-schedules-portability';

function parseFiscalYearOr400(rawYear: string, reply: FastifyReply): number | null {
  if (!/^\d{4}$/.test(rawYear)) {
    void reply.code(400).send({ error: 'INVALID_FISCAL_YEAR', message: 'Ano fiscal invalido.' });
    return null;
  }
  const year = Number(rawYear);
  if (year < 2020 || year > 2100) {
    void reply
      .code(400)
      .send({ error: 'INVALID_FISCAL_YEAR', message: 'Ano fiscal fuera de rango 2020..2100.' });
    return null;
  }
  return year;
}

function handlePortabilityError(err: unknown, reply: FastifyReply) {
  if (err instanceof PortabilityServiceError || err instanceof OperationsServiceError) {
    return reply.code(err.statusCode).send({ error: err.code, message: err.message });
  }
  throw err;
}

/** Registra rutas REST v1 de exportacion/importacion portable .cctpl y .ccsched entre estudios. */
export async function registerPortabilityRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  app.get('/api/v1/portability/templates/export', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    try {
      return exportImportTemplatesBundle(ctx.db, ctx.now());
    } catch (err) {
      return handlePortabilityError(err, reply);
    }
  });

  app.post('/api/v1/portability/templates/import', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const bundle = await parseOr400(PortableTemplatesBundleSchema, req.body, reply);
    if (!bundle) return;
    try {
      return importPortableTemplatesBundle(ctx.db, actor, bundle, ctx.now());
    } catch (err) {
      return handlePortabilityError(err, reply);
    }
  });

  app.get('/api/v1/portability/schedules/:year/export', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    const { year } = req.params as { year: string };
    const fiscalYear = parseFiscalYearOr400(year, reply);
    if (fiscalYear === null) return;
    try {
      return exportSunatSchedulesBundle(ctx.db, fiscalYear, ctx.now());
    } catch (err) {
      return handlePortabilityError(err, reply);
    }
  });

  app.post('/api/v1/portability/schedules/import', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const bundle = await parseOr400(PortableSchedulesBundleSchema, req.body, reply);
    if (!bundle) return;
    try {
      return importPortableSchedulesBundle(ctx.db, actor, bundle, ctx.now());
    } catch (err) {
      return handlePortabilityError(err, reply);
    }
  });
}
