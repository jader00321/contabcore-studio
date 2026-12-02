import {
  AuditEventCategorySchema,
  getAuditEventCategoryOptionsForRole,
  getEventTypesForAuditCategory,
  SqliteDiagnosticCommandSchema,
  type AuditChainVerifyResultDto,
  type AuditLogsListResponse,
  type SanitizedLogsExportDto,
  type SqliteDiagnosticRunResultDto,
} from '@contabcore/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  appendAuditEvent,
  countAuditEvents,
  queryAuditEvents,
  verifyAuditChain,
} from '../audit/audit-service';
import {
  detectForbiddenSqlSnippet,
  executeWhitelistedSqliteOp,
  mapAuditRowToDto,
  OP_ADMIN_AUDIT_SCOPE,
  readSqliteStatus,
  runPreVacuumBackup,
  sanitizeDiagnosticText,
} from '../audit/sqlite-diagnostics-service';
import { gateAuth, parseOr400, type ServerRuntimeContext } from '../auth/auth-middleware';

const AuditLogsQuerySchema = z.object({
  from: z.string().trim().min(4).max(64).optional(),
  to: z.string().trim().min(4).max(64).optional(),
  actorUserId: z.string().trim().min(1).max(128).optional(),
  eventType: z.string().trim().min(1).max(96).optional(),
  eventCategory: AuditEventCategorySchema.optional(),
  clientId: z.string().trim().min(1).max(128).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).max(50_000).optional(),
});

/** Registra endpoints de Auditoria Inmutable (8A) y Consola SQLite TECH_SUPPORT (8B). */
export async function registerDiagnosticsRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  app.get('/api/v1/audit/logs', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    const q = await parseOr400(AuditLogsQuerySchema, req.query ?? {}, reply);
    if (!q) return;

    const { eventCategory, ...baseQuery } = q;
    let eventTypes: readonly string[] | undefined;
    if (eventCategory) {
      const visibleCategories = new Set(
        getAuditEventCategoryOptionsForRole(actor.role).map((opt) => opt.value),
      );
      if (!visibleCategories.has(eventCategory)) {
        return {
          total: 0,
          limit: q.limit ?? 50,
          offset: q.offset ?? 0,
          items: [],
        } satisfies AuditLogsListResponse;
      }
      eventTypes = getEventTypesForAuditCategory(eventCategory);
    }

    const filter = {
      ...baseQuery,
      ...(eventTypes ? { eventTypes } : {}),
      limit: q.limit ?? 50,
      offset: q.offset ?? 0,
      ...(actor.role === 'OPERATIONAL_ADMIN' ? OP_ADMIN_AUDIT_SCOPE : {}),
    };
    const items = queryAuditEvents(ctx.db, filter).map(mapAuditRowToDto);
    const total = countAuditEvents(ctx.db, filter);
    return {
      total,
      limit: filter.limit,
      offset: filter.offset,
      items,
    } satisfies AuditLogsListResponse;
  });

  app.post('/api/v1/audit/verify-chain', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN']);
    if (!actor) return;
    const verification = verifyAuditChain(ctx.db);
    return {
      valid: verification.valid,
      totalEntries: verification.totalEntries,
      brokenAtSeq: verification.brokenAtSeq,
      reason: verification.reason ?? null,
      verifiedAt: ctx.now().toISOString(),
    } satisfies AuditChainVerifyResultDto;
  });

  app.get('/api/v1/diagnostics/sqlite/status', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['TECH_SUPPORT', 'SUPERADMIN']);
    if (!actor) return;
    return readSqliteStatus(ctx);
  });

  app.post('/api/v1/diagnostics/sqlite/run', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['TECH_SUPPORT']);
    if (!actor) return;

    const forbidden = detectForbiddenSqlSnippet(req.body);
    const parsed = SqliteDiagnosticCommandSchema.safeParse(req.body);
    if (forbidden || !parsed.success) {
      appendAuditEvent(ctx.db, {
        eventType: 'TECH_SQLITE_COMMAND_REJECTED',
        actorUserId: actor.userId,
        actorRole: actor.role,
        deviceId: actor.deviceId,
        entityType: 'database_maintenance',
        summary: 'Comando SQLite rechazado fuera de lista blanca cerrada',
        metadata: { reason: forbidden ?? 'SCHEMA_MISMATCH' },
        createdAt: ctx.now().toISOString(),
      });
      return reply.code(400).send({
        error: 'SQLITE_COMMAND_NOT_WHITELISTED',
        message: 'Comando rechazado: solo se admiten operaciones seguras en lista blanca cerrada.',
      });
    }

    const startMs = Date.now();
    const nowIso = ctx.now().toISOString();
    let backupInfo: { backupPath: string; backupId: string } | null = null;
    if (parsed.data.command === 'vacuum') {
      try {
        backupInfo = await runPreVacuumBackup(ctx, actor.userId, actor.deviceId, nowIso);
      } catch {
        return reply.code(500).send({
          error: 'BACKUP_BEFORE_VACUUM_FAILED',
          message: 'No se pudo generar el respaldo preventivo antes de VACUUM; operacion abortada.',
        });
      }
    }

    const opResult = executeWhitelistedSqliteOp(ctx, parsed.data.command);
    const durationMs = Math.max(0, Date.now() - startMs);
    const executedAt = ctx.now().toISOString();
    appendAuditEvent(ctx.db, {
      eventType: 'TECH_SQLITE_DIAGNOSTIC',
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      entityType: 'database_maintenance',
      entityId: parsed.data.command,
      summary: opResult.summary,
      metadata: {
        command: parsed.data.command,
        ok: opResult.ok,
        durationMs,
        preMaintenanceBackupId: backupInfo?.backupId ?? null,
        backupTriggerReason: backupInfo ? 'PRE_MAINTENANCE' : null,
      },
      createdAt: executedAt,
    });

    return {
      command: parsed.data.command,
      ok: opResult.ok,
      durationMs,
      executedAt,
      summary: opResult.summary,
      details: opResult.details,
      ...(backupInfo
        ? {
            preMaintenanceBackupPath: backupInfo.backupPath,
            backupTriggerReason: 'PRE_MAINTENANCE' as const,
          }
        : {}),
    } satisfies SqliteDiagnosticRunResultDto;
  });

  app.post('/api/v1/diagnostics/logs/export-sanitized', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['TECH_SUPPORT']);
    if (!actor) return;

    const nowIso = ctx.now().toISOString();
    const status = readSqliteStatus(ctx);
    const recentAuditRows = queryAuditEvents(ctx.db, {
      limit: 50,
      offset: 0,
      excludeEntityTypes: ['vault_entries'],
    });
    const recentBackups = ctx.db
      .prepare(
        'SELECT target_type, status, trigger_mode, size_bytes, created_at FROM backup_history ORDER BY created_at DESC LIMIT 20',
      )
      .all();

    const rawReport = JSON.stringify(
      {
        exportedAt: nowIso,
        sqliteStatus: status,
        recentAuditEvents: recentAuditRows.map((row) => ({
          seq: row.seq,
          eventType: row.event_type,
          actorRole: row.actor_role,
          entityType: row.entity_type,
          summary: row.summary,
          metadata: (() => {
            try {
              return JSON.parse(row.metadata_json) as unknown;
            } catch {
              return row.metadata_json;
            }
          })(),
          createdAt: row.created_at,
        })),
        recentBackups,
      },
      null,
      2,
    );

    const { sanitizedContent, redactedItemsCount } = sanitizeDiagnosticText(rawReport);
    const stamp = nowIso
      .replace(/[-:]/g, '')
      .replace(/\.\d+Z$/, '')
      .replace('T', '_');
    const fileName = `contabcore_sanitized_logs_${stamp}.json`;

    appendAuditEvent(ctx.db, {
      eventType: 'TECH_LOGS_EXPORTED',
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      entityType: 'diagnostic_logs',
      summary: `Logs sanitizados exportados (${redactedItemsCount} elementos redactados)`,
      metadata: { fileName, redactedItemsCount },
      createdAt: nowIso,
    });

    return {
      fileName,
      sanitizedContent,
      redactedItemsCount,
      exportedAt: nowIso,
    } satisfies SanitizedLogsExportDto;
  });
}
