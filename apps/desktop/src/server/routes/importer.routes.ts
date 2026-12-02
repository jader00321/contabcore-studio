import { PLAME_MODES, TAX_REGIMES, VAULT_PORTAL_CODES } from '@contabcore/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { appendAuditEvent } from '../audit/audit-service';
import { gateAuth, parseOr400, type ServerRuntimeContext } from '../auth/auth-middleware';
import { requireLicenseWriteAccess } from '../middleware/license-guards';
import {
  buildImportDryRunPlan,
  type DuplicateResolutionDecision,
  type RucPendingResolution,
} from '../importer/duplicates-resolver';
import {
  ExcelInspectorError,
  inspectExcelWorkbook,
  inspectLoadedWorkbook,
  loadWorkbookSafe,
  type ColumnMappingRule,
  type SheetProfile,
} from '../importer/excel-inspector';
import { runForensicSanitization } from '../importer/forensic-sanitizer';
import type { HeaderOverrideSpec, SheetOverrideConfig } from '../importer/importer-types';
import {
  commitExcelImport,
  deleteImportTemplate,
  getImportTemplateById,
  ImportCommitError,
  ImportTemplateError,
  listImportTemplates,
  saveImportTemplate,
} from '../importer/import-committer';
import crypto from 'node:crypto';

const SheetProfileEnum = z.enum([
  'PRINCIPAL_ACTIVOS_BAJA',
  'EN_TRAMITE',
  'RTA_4TA',
  'ESTUDIO_EXTERNO',
  'IGNORAR',
]);
const ColorActionEnum = z.enum([
  'ACTIVO',
  'EN_TRAMITE',
  'SUSPENDIDO_TEMPORAL',
  'IGNORAR_SEPARADOR',
  'NONE',
]);
const HeaderOverrideSchema = z.object({
  headerRowIndex: z.number().int().min(1),
  subHeaderRowIndex: z.number().int().min(1).nullable(),
});
const ColumnRuleSchema = z.object({
  columnIndex: z.number().int().min(1),
  columnLetter: z.string().optional(),
  rawHeader: z.string(),
  normalizedHeader: z.string(),
  target: z.string().min(1) as z.ZodType<ColumnMappingRule['target']>,
  confidence: z.number().min(0).max(1),
  sampleValue: z.string().nullable().optional(),
  customFieldLabel: z.string().optional(),
  customFieldType: z.enum(['TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'SELECT']).optional(),
});
const SheetConfigSchema = z.object({
  sheetName: z.string().min(1),
  profile: SheetProfileEnum.optional(),
  useColorRules: z.boolean().optional(),
  headerRowIndex: z.number().int().min(1).optional(),
  subHeaderRowIndex: z.number().int().min(1).nullable().optional(),
  colorActions: z.record(z.string(), ColorActionEnum).optional(),
  extraDividerRule: z
    .object({
      text: z.string().trim().min(1).max(160),
      targetStatus: z.enum(['SUSPENDIDO_TEMPORAL', 'BAJA_DEFINITIVA', 'BAJA_OFICIO']),
    })
    .nullable()
    .optional(),
  columns: z.array(ColumnRuleSchema).optional(),
});
const DupDecisionSchema = z.object({
  action: z.enum([
    'CONSERVAR_A',
    'CONSERVAR_B',
    'FUSIONAR_INTELIGENTE',
    'UPSERT_ACTUALIZAR_EXISTENTE',
    'OMITIR_AMBAS',
  ]),
  mergeMode: z.enum(['FILL_EMPTY', 'OVERWRITE_SELECTED', 'OVERWRITE_ALL']).optional(),
  overwriteFields: z.array(z.string()).optional(),
});
const RucResolutionSchema = z.union([
  z.object({ action: z.literal('FIX_RUC'), fixedRuc: z.string().length(11) }),
  z.object({ action: z.literal('IMPORT_AS_EN_TRAMITE') }),
  z.object({ action: z.literal('SKIP') }),
]);

const InspectBodySchema = z.object({
  fileName: z.string().trim().min(1).max(240),
  fileBase64: z.string().min(4),
  headerOverrides: z.record(z.string(), HeaderOverrideSchema).optional(),
});

const DryRunOrCommitSchema = InspectBodySchema.extend({
  templateId: z.string().uuid().nullable().optional(),
  sheetConfigs: z.array(SheetConfigSchema).optional(),
  duplicateDecisions: z.record(z.string(), DupDecisionSchema).optional(),
  rucResolutions: z.record(z.string(), RucResolutionSchema).optional(),
  dniFixConfirmations: z.record(z.string(), z.boolean()).optional(),
});

const SaveTemplateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().nullable().optional(),
  sheetRules: z.record(
    z.string(),
    z.object({ profile: SheetProfileEnum, useColorRules: z.boolean().optional() }),
  ),
  columnMappings: z.record(z.string(), z.array(ColumnRuleSchema)),
  isDefault: z.boolean().default(false),
});

function decodeWorkbookBuffer(base64: string): Buffer {
  const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
  return Buffer.from(clean.trim(), 'base64');
}

function mergeSheetConfigsWithTemplate(
  ctx: ServerRuntimeContext,
  templateId: string | null | undefined,
  explicit?: SheetOverrideConfig[],
): SheetOverrideConfig[] | { notFound: true } {
  if (!templateId) return explicit ?? [];
  const tpl = getImportTemplateById(ctx.db, templateId);
  if (!tpl) return { notFound: true };
  const bySheet = new Map<string, SheetOverrideConfig>();
  for (const [sheetName, rule] of Object.entries(tpl.sheetRules)) {
    bySheet.set(sheetName, {
      sheetName,
      profile: rule.profile as SheetProfile,
      useColorRules: rule.useColorRules ?? true,
      columns: tpl.columnMappings[sheetName],
    });
  }
  for (const ov of explicit ?? []) {
    const prev = bySheet.get(ov.sheetName);
    bySheet.set(ov.sheetName, { ...prev, ...ov });
  }
  return Array.from(bySheet.values());
}

function buildHeaderOverrides(
  configs: SheetOverrideConfig[],
): Record<string, HeaderOverrideSpec> | undefined {
  const out: Record<string, HeaderOverrideSpec> = {};
  for (const cfg of configs) {
    if (cfg.headerRowIndex !== undefined) {
      out[cfg.sheetName] = {
        headerRowIndex: cfg.headerRowIndex,
        subHeaderRowIndex: cfg.subHeaderRowIndex ?? null,
      };
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function handleImporterError(err: unknown, reply: import('fastify').FastifyReply) {
  if (err instanceof ExcelInspectorError) {
    const code = err.code === 'LEGACY_XLS_DETECTED' ? 422 : 400;
    return reply
      .code(code)
      .send({ error: err.code, message: err.message, conversionGuide: err.conversionGuide });
  }
  if (err instanceof ImportTemplateError) {
    return reply.code(409).send({ error: err.code, message: err.message });
  }
  if (err instanceof ImportCommitError) {
    const code = err.code === 'UNRESOLVED_IMPORT_CONFLICTS' ? 409 : 500;
    return reply.code(code).send({ error: err.code, message: err.message });
  }
  throw err;
}

/** Registra rutas REST del importador universal ExcelJS con acceso exclusivo SUPERADMIN y OPERATIONAL_ADMIN. */
export async function registerImporterRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  const ALLOWED = ['SUPERADMIN', 'OPERATIONAL_ADMIN'] as const;
  void TAX_REGIMES;
  void PLAME_MODES;
  void VAULT_PORTAL_CODES;

  app.post('/api/v1/importer/inspect', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ALLOWED);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const body = await parseOr400(InspectBodySchema, req.body, reply);
    if (!body) return;
    try {
      return await inspectExcelWorkbook(decodeWorkbookBuffer(body.fileBase64), body.fileName, {
        headerOverrides: body.headerOverrides,
      });
    } catch (err) {
      return handleImporterError(err, reply);
    }
  });

  app.post('/api/v1/importer/dry-run', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ALLOWED);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const body = await parseOr400(DryRunOrCommitSchema, req.body, reply);
    if (!body) return;
    const mergedConfigs = mergeSheetConfigsWithTemplate(ctx, body.templateId, body.sheetConfigs);
    if ('notFound' in mergedConfigs) return reply.code(404).send({ error: 'TEMPLATE_NOT_FOUND' });
    try {
      const buf = decodeWorkbookBuffer(body.fileBase64);
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      const wb = await loadWorkbookSafe(buf);
      const inspection = inspectLoadedWorkbook(wb, body.fileName, sha, {
        headerOverrides: buildHeaderOverrides(mergedConfigs),
      });
      const sanitized = runForensicSanitization(wb, inspection, {
        sheetConfigs: mergedConfigs,
        dniFixConfirmations: body.dniFixConfirmations,
      });
      const plan = buildImportDryRunPlan(ctx.db, sanitized, {
        duplicateDecisions: body.duplicateDecisions as
          Record<string, DuplicateResolutionDecision> | undefined,
        rucResolutions: body.rucResolutions as Record<string, RucPendingResolution> | undefined,
      });
      return { fileName: body.fileName, fileSha256: sha, inspection, ...plan.report };
    } catch (err) {
      return handleImporterError(err, reply);
    }
  });

  app.post('/api/v1/importer/commit', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ALLOWED);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const body = await parseOr400(DryRunOrCommitSchema, req.body, reply);
    if (!body) return;
    const mergedConfigs = mergeSheetConfigsWithTemplate(ctx, body.templateId, body.sheetConfigs);
    if ('notFound' in mergedConfigs) return reply.code(404).send({ error: 'TEMPLATE_NOT_FOUND' });
    try {
      const buf = decodeWorkbookBuffer(body.fileBase64);
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      const wb = await loadWorkbookSafe(buf);
      const inspection = inspectLoadedWorkbook(wb, body.fileName, sha, {
        headerOverrides: buildHeaderOverrides(mergedConfigs),
      });
      const sanitized = runForensicSanitization(wb, inspection, {
        sheetConfigs: mergedConfigs,
        dniFixConfirmations: body.dniFixConfirmations,
      });
      const plan = buildImportDryRunPlan(ctx.db, sanitized, {
        duplicateDecisions: body.duplicateDecisions as
          Record<string, DuplicateResolutionDecision> | undefined,
        rucResolutions: body.rucResolutions as Record<string, RucPendingResolution> | undefined,
      });
      const receipt = await commitExcelImport(ctx.db, ctx.vmk, actor, plan, {
        sourceFilename: body.fileName,
        sourceSha256: sha,
        templateId: body.templateId ?? null,
        backupDir: ctx.backupDir,
        nowIso: ctx.now().toISOString(),
      });
      ctx.io.emit('sync:delta', {
        entity: 'clients',
        batchId: receipt.batchId,
        updatedAt: ctx.now().toISOString(),
      });
      return reply.code(201).send(receipt);
    } catch (err) {
      return handleImporterError(err, reply);
    }
  });

  app.get('/api/v1/importer/templates', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ALLOWED);
    if (!actor) return;
    return { items: listImportTemplates(ctx.db) };
  });

  app.post('/api/v1/importer/templates', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ALLOWED);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const body = await parseOr400(SaveTemplateSchema, req.body, reply);
    if (!body) return;
    try {
      const tpl = saveImportTemplate(ctx.db, actor.userId, {
        ...body,
        nowIso: ctx.now().toISOString(),
      });
      appendAuditEvent(ctx.db, {
        eventType: 'IMPORT_TEMPLATE_SAVED',
        actorUserId: actor.userId,
        actorRole: actor.role,
        deviceId: actor.deviceId,
        entityType: 'import_templates',
        entityId: tpl.id,
        summary: `Plantilla importador guardada: ${tpl.name}`,
        createdAt: ctx.now().toISOString(),
      });
      return reply.code(201).send(tpl);
    } catch (err) {
      return handleImporterError(err, reply);
    }
  });

  app.delete('/api/v1/importer/templates/:id', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ALLOWED);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const { id } = req.params as { id: string };
    try {
      if (!deleteImportTemplate(ctx.db, id)) {
        return reply.code(404).send({ error: 'TEMPLATE_NOT_FOUND' });
      }
    } catch (err) {
      return handleImporterError(err, reply);
    }
    appendAuditEvent(ctx.db, {
      eventType: 'IMPORT_TEMPLATE_DELETED',
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      entityType: 'import_templates',
      entityId: id,
      summary: `Plantilla importador eliminada (${id})`,
      createdAt: ctx.now().toISOString(),
    });
    return { deleted: true, id };
  });
}
