import crypto from 'node:crypto';
import {
  BatchClientLifecycleRequestSchema,
  BatchClientTagsRequestSchema,
  CreateClientRequestSchema,
  ROLE_CAPABILITIES,
  UpdateClientLifecycleRequestSchema,
  type ClientLifecycleStatus,
} from '@contabcore/shared';
import type { FastifyInstance } from 'fastify';
import {
  canAccessClient,
  gateAuth,
  nextSyncSeq,
  parseOr400,
  type ServerRuntimeContext,
} from '../auth/auth-middleware';
import {
  AssignClientsSchema,
  applyClientPatchTx,
  buildClientWhereFilters,
  CLIENT_SQL,
  ClientNoteSchema,
  ClientTagSchema,
  CustomFieldDefSchema,
  enrichClientListRows,
  executeBatchLifecycle,
  executeBatchTags,
  executeClientsAssign,
  logClientAudit,
  PatchClientSchema,
  sanitizeBodyRuc,
  type ClientListQuery,
} from '../db/client-queries';
import { runImmediateTransaction } from '../db/connection';
import { requireLicenseWriteAccess } from '../middleware/license-guards';

/** Registra rutas CRUD de clientes, ciclo de vida, asignaciones, notas, etiquetas y campos dinamicos. */
export async function registerClientsRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  app.get('/api/v1/clients', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    const q = (req.query ?? {}) as ClientListQuery;
    const f = buildClientWhereFilters(actor, q);
    if ('err' in f) return reply.code(400).send({ error: f.err });
    const limit = Math.min(Math.max(Number(q.limit) || 100, 1), 500);
    const offset = Math.max(Number(q.offset) || 0, 0);
    const { total } = ctx.db
      .prepare(`SELECT COUNT(*) AS total FROM clients c WHERE ${f.where}`)
      .get(...f.params) as { total: number };
    const sql = `SELECT c.* FROM clients c WHERE ${f.where} ORDER BY c.razon_social COLLATE NOCASE ASC LIMIT ? OFFSET ?`;
    const rows = ctx.db.prepare(sql).all(...f.params, limit, offset) as Record<string, unknown>[];
    return {
      items: enrichClientListRows(ctx.db, actor.userId, rows, ctx.now().getTime()),
      total,
      limit,
      offset,
    };
  });

  app.post('/api/v1/clients', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const d = await parseOr400(CreateClientRequestSchema, sanitizeBodyRuc(req.body), reply);
    if (!d) return;
    if (d.ruc !== null && ctx.db.prepare('SELECT id FROM clients WHERE ruc = ?').get(d.ruc)) {
      return reply.code(409).send({ error: 'CLIENT_RUC_DUPLICATE' });
    }
    const nowIso = ctx.now().toISOString();
    const id = crypto.randomUUID();
    runImmediateTransaction(ctx.db, () => {
      ctx.db
        .prepare(CLIENT_SQL.INSERT)
        .run(
          id,
          d.ruc,
          d.razonSocial,
          d.nombreComercial ?? null,
          d.dniTitular ?? null,
          d.lifecycleStatus,
          d.posibleRetorno ? 1 : 0,
          d.regimen,
          d.plameMode,
          d.sireAfecto ? 1 : 0,
          d.esPrico ? 1 : 0,
          d.direccion ?? null,
          d.telefono ?? null,
          nowIso,
          nowIso,
          nextSyncSeq(ctx.db),
        );
      ctx.db
        .prepare(CLIENT_SQL.INSERT_HISTORY)
        .run(
          crypto.randomUUID(),
          id,
          null,
          d.lifecycleStatus,
          d.posibleRetorno ? 1 : 0,
          'Alta inicial',
          actor.userId,
          nowIso,
          nextSyncSeq(ctx.db),
        );
    });
    logClientAudit(
      ctx,
      actor,
      'CLIENT_CREATED',
      id,
      `Cliente creado: ${d.razonSocial}`,
      nowIso,
      id,
      {
        ruc: d.ruc,
        lifecycleStatus: d.lifecycleStatus,
      },
    );
    return reply.code(201).send(ctx.db.prepare('SELECT * FROM clients WHERE id = ?').get(id));
  });

  app.get('/api/v1/clients/:id', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    const { id } = req.params as { id: string };
    const client = ctx.db.prepare('SELECT * FROM clients WHERE id = ? AND is_deleted = 0').get(id);
    if (!client) return reply.code(404).send({ error: 'CLIENT_NOT_FOUND' });
    if (!canAccessClient(ctx.db, actor, id)) {
      return reply.code(403).send({ error: 'FORBIDDEN_CLIENT_SCOPE' });
    }
    const qAll = (sql: string) => ctx.db.prepare(sql).all(id);
    return {
      client,
      notes: qAll('SELECT * FROM client_notes WHERE client_id = ? ORDER BY created_at DESC'),
      tags: qAll(CLIENT_SQL.TAGS_BY_CLIENT),
      customValues: qAll(CLIENT_SQL.CUSTOM_VALS_BY_CLIENT),
      lifecycleHistory: qAll(
        'SELECT * FROM client_lifecycle_history WHERE client_id = ? ORDER BY changed_at DESC',
      ),
    };
  });

  app.patch('/api/v1/clients/:id', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const { id } = req.params as { id: string };
    const d = await parseOr400(PatchClientSchema, sanitizeBodyRuc(req.body), reply);
    if (!d) return;
    const ex = ctx.db.prepare('SELECT * FROM clients WHERE id = ?').get(id) as
      Record<string, unknown> | undefined;
    if (!ex) return reply.code(404).send({ error: 'CLIENT_NOT_FOUND' });
    if (d.ruc !== undefined && d.ruc !== null && d.ruc !== ex.ruc) {
      if (ctx.db.prepare('SELECT id FROM clients WHERE ruc = ? AND id != ?').get(d.ruc, id)) {
        return reply.code(409).send({ error: 'CLIENT_RUC_DUPLICATE' });
      }
    }
    const pick = <T>(v: T | undefined, fb: unknown) => (v !== undefined ? v : fb);
    const nextRuc = pick(d.ruc, ex.ruc) as string | null;
    if (d.activateFromTramite && !nextRuc) {
      return reply.code(400).send({
        error: 'RUC_REQUIRED_FOR_ACTIVE',
        message: 'Asigne un RUC válido de 11 dígitos antes de activar al contribuyente.',
      });
    }
    if (d.activateFromTramite && ROLE_CAPABILITIES[actor.role].canManageLifecycle === 'NONE') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    }
    const shouldActivate =
      Boolean(d.activateFromTramite) && ex.lifecycle_status === 'EN_TRAMITE' && Boolean(nextRuc);
    const assignedNewRuc = d.ruc !== undefined && d.ruc !== null && d.ruc !== ex.ruc;
    const nowIso = ctx.now().toISOString();
    runImmediateTransaction(ctx.db, () =>
      applyClientPatchTx(ctx.db, actor.userId, id, ex, d, nextRuc, shouldActivate, nowIso),
    );
    logClientAudit(
      ctx,
      actor,
      assignedNewRuc ? 'CLIENT_RUC_ASSIGNED' : 'CLIENT_UPDATED',
      id,
      assignedNewRuc ? `RUC asignado: ${nextRuc}` : 'Datos actualizados',
      nowIso,
      id,
      assignedNewRuc ? { ruc: nextRuc, activated: shouldActivate } : undefined,
    );
    return ctx.db.prepare('SELECT * FROM clients WHERE id = ?').get(id);
  });

  app.patch('/api/v1/clients/:id/lifecycle', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (ROLE_CAPABILITIES[actor.role].canManageLifecycle === 'NONE') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    }
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const d = await parseOr400(UpdateClientLifecycleRequestSchema, req.body, reply);
    if (!d) return;
    const { id } = req.params as { id: string };
    const ex = ctx.db.prepare('SELECT id, lifecycle_status FROM clients WHERE id = ?').get(id) as
      { id: string; lifecycle_status: string } | undefined;
    if (!ex) return reply.code(404).send({ error: 'CLIENT_NOT_FOUND' });

    const ret = d.newStatus === 'SUSPENDIDO_TEMPORAL' && d.posibleRetorno ? 1 : 0;
    const nowIso = ctx.now().toISOString();
    runImmediateTransaction(ctx.db, () => {
      ctx.db
        .prepare(
          'UPDATE clients SET lifecycle_status=?, posible_retorno=?, updated_at=?, sync_seq=? WHERE id=?',
        )
        .run(d.newStatus, ret, nowIso, nextSyncSeq(ctx.db), id);
      ctx.db
        .prepare(CLIENT_SQL.INSERT_HISTORY)
        .run(
          crypto.randomUUID(),
          id,
          ex.lifecycle_status,
          d.newStatus,
          ret,
          d.reason,
          actor.userId,
          nowIso,
          nextSyncSeq(ctx.db),
        );
    });
    logClientAudit(
      ctx,
      actor,
      'CLIENT_LIFECYCLE_CHANGED',
      id,
      `${ex.lifecycle_status}->${d.newStatus}`,
      nowIso,
      id,
      {
        previousStatus: ex.lifecycle_status,
        newStatus: d.newStatus,
        posibleRetorno: ret === 1,
      },
    );
    return ctx.db.prepare('SELECT * FROM clients WHERE id = ?').get(id);
  });

  app.post('/api/v1/clients/assign', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (!ROLE_CAPABILITIES[actor.role].canAssignPortfolios) {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    }
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const d = await parseOr400(AssignClientsSchema, req.body, reply);
    if (!d) return;
    const target = ctx.db.prepare('SELECT id, is_active FROM users WHERE id = ?').get(d.userId) as
      { id: string; is_active: number } | undefined;
    if (!target || target.is_active !== 1)
      return reply.code(404).send({ error: 'ASSIGNEE_NOT_FOUND' });

    const nowIso = ctx.now().toISOString();
    const assignedCount = runImmediateTransaction(ctx.db, () =>
      executeClientsAssign(ctx.db, actor.userId, d, nowIso),
    );
    logClientAudit(
      ctx,
      actor,
      'PORTFOLIO_ASSIGNED',
      d.userId,
      `Asignadas ${assignedCount} empresas`,
      nowIso,
    );
    return {
      assignedCount,
      userId: d.userId,
      assignmentRole: d.assignmentRole,
    };
  });

  app.post('/api/v1/clients/batch-lifecycle', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    const cap = ROLE_CAPABILITIES[actor.role].canManageLifecycle;
    if (cap === 'NONE') return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const d = await parseOr400(BatchClientLifecycleRequestSchema, req.body, reply);
    if (!d) return;
    if ((d.newStatus === 'BAJA_DEFINITIVA' || d.newStatus === 'BAJA_OFICIO') && cap !== 'FULL') {
      return reply.code(403).send({
        error: 'FORBIDDEN_ROLE',
        message: 'La baja definitiva o de oficio requiere autorización del Jefe del Estudio.',
      });
    }
    const ph = d.clientIds.map(() => '?').join(',');
    const targets = ctx.db
      .prepare(
        `SELECT id, ruc, lifecycle_status FROM clients WHERE id IN (${ph}) AND is_deleted = 0`,
      )
      .all(...d.clientIds) as Array<{
      id: string;
      ruc: string | null;
      lifecycle_status: ClientLifecycleStatus;
    }>;
    if (targets.length === 0) return reply.code(404).send({ error: 'CLIENT_NOT_FOUND' });
    if (d.newStatus === 'ACTIVO' && targets.some((t) => !t.ruc)) {
      return reply.code(400).send({
        error: 'RUC_REQUIRED_FOR_ACTIVE',
        message:
          'Uno o más contribuyentes seleccionados no tienen RUC. Use Asignar RUC antes de pasarlos a Activo.',
      });
    }
    const nowIso = ctx.now().toISOString();
    runImmediateTransaction(ctx.db, () =>
      executeBatchLifecycle(
        ctx.db,
        actor.userId,
        targets,
        d.newStatus,
        d.posibleRetorno,
        d.reason,
        nowIso,
      ),
    );
    const updatedIds = targets.map((t) => t.id);
    logClientAudit(
      ctx,
      actor,
      'CLIENT_BATCH_LIFECYCLE_CHANGED',
      d.newStatus,
      `Cambio masivo (${updatedIds.length} empresas -> ${d.newStatus})`,
      nowIso,
      undefined,
      { clientIds: updatedIds, newStatus: d.newStatus, posibleRetorno: d.posibleRetorno },
    );
    return {
      updatedCount: updatedIds.length,
      newStatus: d.newStatus,
      posibleRetorno: d.newStatus === 'SUSPENDIDO_TEMPORAL' && d.posibleRetorno,
      updatedClientIds: updatedIds,
    };
  });

  app.post('/api/v1/clients/batch-tags', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const d = await parseOr400(BatchClientTagsRequestSchema, req.body, reply);
    if (!d) return;
    const ph = d.clientIds.map(() => '?').join(',');
    const valid = ctx.db
      .prepare(`SELECT id FROM clients WHERE id IN (${ph}) AND is_deleted = 0`)
      .all(...d.clientIds) as Array<{ id: string }>;
    if (valid.length === 0) return reply.code(404).send({ error: 'CLIENT_NOT_FOUND' });
    const validIds = valid.map((v) => v.id);
    const nowIso = ctx.now().toISOString();
    const tag = runImmediateTransaction(ctx.db, () =>
      executeBatchTags(ctx.db, actor.userId, validIds, d.tagName, d.colorHex, nowIso),
    );
    logClientAudit(
      ctx,
      actor,
      'CLIENT_BATCH_TAG_ADDED',
      tag.id,
      `Etiqueta "${tag.name}" asignada a ${validIds.length} empresas`,
      nowIso,
      undefined,
      { tagId: tag.id, tagName: tag.name, clientIds: validIds },
      'client_tags',
    );
    return { tag, taggedCount: validIds.length, clientIds: validIds };
  });

  app.post('/api/v1/clients/:id/notes', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    const { id } = req.params as { id: string };
    if (!canAccessClient(ctx.db, actor, id)) return reply.code(403).send({ error: 'FORBIDDEN' });
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const d = await parseOr400(ClientNoteSchema, req.body, reply);
    if (!d) return;
    const nid = crypto.randomUUID();
    const now = ctx.now().toISOString();
    const sql =
      'INSERT INTO client_notes (id, client_id, note_type, origin_sheet, origin_cell, content, created_by, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
    runImmediateTransaction(ctx.db, () => {
      ctx.db
        .prepare(sql)
        .run(
          nid,
          id,
          d.noteType,
          d.originSheet ?? null,
          d.originCell ?? null,
          d.content,
          actor.userId,
          now,
          now,
          nextSyncSeq(ctx.db),
        );
    });
    return reply.code(201).send(ctx.db.prepare('SELECT * FROM client_notes WHERE id = ?').get(nid));
  });

  app.get('/api/v1/tags', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    const rows = ctx.db
      .prepare(
        'SELECT id, name, color_hex, description FROM client_tags ORDER BY name COLLATE NOCASE ASC',
      )
      .all() as Array<{
      id: string;
      name: string;
      color_hex: string;
      description: string | null;
    }>;
    return {
      items: rows.map((t) => ({
        id: t.id,
        name: t.name,
        colorHex: t.color_hex,
        description: t.description,
      })),
    };
  });

  app.post('/api/v1/tags', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const d = await parseOr400(ClientTagSchema, req.body, reply);
    if (!d) return;
    const tid = crypto.randomUUID();
    const now = ctx.now().toISOString();
    const sql =
      'INSERT INTO client_tags (id, name, color_hex, description, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?)';
    runImmediateTransaction(ctx.db, () => {
      ctx.db
        .prepare(sql)
        .run(tid, d.name, d.colorHex, d.description ?? null, now, now, nextSyncSeq(ctx.db));
    });
    return reply.code(201).send(ctx.db.prepare('SELECT * FROM client_tags WHERE id = ?').get(tid));
  });

  app.put('/api/v1/clients/:id/tags', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const { id } = req.params as { id: string };
    const { tagIds } = (req.body ?? {}) as { tagIds?: string[] };
    if (!Array.isArray(tagIds)) return reply.code(400).send({ error: 'VALIDATION_ERROR' });
    const now = ctx.now().toISOString();
    runImmediateTransaction(ctx.db, () => {
      ctx.db.prepare('DELETE FROM client_tag_links WHERE client_id = ?').run(id);
      const ins = ctx.db.prepare(
        'INSERT INTO client_tag_links (client_id, tag_id, assigned_at, assigned_by) VALUES (?, ?, ?, ?)',
      );
      for (const tid of tagIds) ins.run(id, tid, now, actor.userId);
    });
    return { clientId: id, tagCount: tagIds.length };
  });

  app.post('/api/v1/custom-fields', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const d = await parseOr400(CustomFieldDefSchema, req.body, reply);
    if (!d) return;
    const did = crypto.randomUUID();
    const now = ctx.now().toISOString();
    const sql =
      'INSERT INTO custom_field_defs (id, field_key, label, field_type, options_json, is_required, display_order, is_active, created_at, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)';
    runImmediateTransaction(ctx.db, () => {
      ctx.db
        .prepare(sql)
        .run(
          did,
          d.fieldKey,
          d.label,
          d.fieldType,
          d.optionsJson ?? null,
          d.isRequired ? 1 : 0,
          d.displayOrder,
          now,
          now,
          nextSyncSeq(ctx.db),
        );
    });
    return reply
      .code(201)
      .send(ctx.db.prepare('SELECT * FROM custom_field_defs WHERE id = ?').get(did));
  });

  app.put('/api/v1/clients/:id/custom-values', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    if (!requireLicenseWriteAccess(ctx, reply)) return;
    const { id } = req.params as { id: string };
    const { fieldDefId, valueText } = (req.body ?? {}) as {
      fieldDefId?: string;
      valueText?: string | null;
    };
    if (!fieldDefId) return reply.code(400).send({ error: 'VALIDATION_ERROR' });
    const now = ctx.now().toISOString();
    const sql =
      'INSERT INTO client_custom_values (id, client_id, field_def_id, value_text, updated_at, updated_by, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(client_id, field_def_id) DO UPDATE SET value_text=excluded.value_text, updated_at=excluded.updated_at, updated_by=excluded.updated_by, sync_seq=excluded.sync_seq';
    runImmediateTransaction(ctx.db, () => {
      ctx.db
        .prepare(sql)
        .run(
          crypto.randomUUID(),
          id,
          fieldDefId,
          valueText ?? null,
          now,
          actor.userId,
          nextSyncSeq(ctx.db),
        );
    });
    return { clientId: id, fieldDefId, saved: true };
  });
}
