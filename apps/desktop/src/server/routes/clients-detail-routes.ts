import crypto from 'node:crypto';
import { ROLE_CAPABILITIES } from '@contabcore/shared';
import type { FastifyInstance } from 'fastify';
import {
  canAccessClient,
  gateAuth,
  nextSyncSeq,
  parseOr400,
  type ServerRuntimeContext,
} from '../auth/auth-middleware';
import {
  applyClientPatchTx,
  CLIENT_SQL,
  ClientNoteSchema,
  enrichClientListRows,
  logClientAudit,
  PatchClientSchema,
  sanitizeBodyRuc,
} from '../db/client-queries';
import { runImmediateTransaction } from '../db/connection';
import { requireLicenseWriteAccess } from '../middleware/license-guards';

/** Registra rutas de detalle 360°, edicion integral, notas, etiquetas y valores dinamicos por cliente. */
export async function registerClientDetailRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  app.get('/api/v1/clients/:id', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    const { id } = req.params as { id: string };
    const clientRow = ctx.db
      .prepare('SELECT * FROM clients WHERE id = ? AND is_deleted = 0')
      .get(id) as Record<string, unknown> | undefined;
    if (!clientRow) return reply.code(404).send({ error: 'CLIENT_NOT_FOUND' });
    if (!canAccessClient(ctx.db, actor, id)) {
      return reply.code(403).send({ error: 'FORBIDDEN_CLIENT_SCOPE' });
    }
    const enrichedClient =
      enrichClientListRows(ctx.db, actor.userId, [clientRow], ctx.now().getTime())[0] ?? clientRow;
    const qAll = (sql: string) => ctx.db.prepare(sql).all(id);
    return {
      client: enrichedClient,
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
    if (d.assignedUserId !== undefined && !ROLE_CAPABILITIES[actor.role].canAssignPortfolios) {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    }
    const ex = ctx.db.prepare('SELECT * FROM clients WHERE id = ? AND is_deleted = 0').get(id) as
      Record<string, unknown> | undefined;
    if (!ex) return reply.code(404).send({ error: 'CLIENT_NOT_FOUND' });
    if (d.ruc !== undefined && d.ruc !== null && d.ruc !== ex.ruc) {
      if (ctx.db.prepare('SELECT id FROM clients WHERE ruc = ? AND id != ?').get(d.ruc, id)) {
        return reply.code(409).send({ error: 'CLIENT_RUC_DUPLICATE' });
      }
    }
    if (d.assignedUserId) {
      const assignee = ctx.db
        .prepare('SELECT id, is_active FROM users WHERE id = ?')
        .get(d.assignedUserId) as { id: string; is_active: number } | undefined;
      if (!assignee || assignee.is_active !== 1) {
        return reply.code(404).send({ error: 'ASSIGNEE_NOT_FOUND' });
      }
    }
    const nextRuc = (d.ruc !== undefined ? d.ruc : ex.ruc) as string | null;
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
    ctx.io.emit('sync:delta', { entity: 'clients', entityId: id, clientId: id, updatedAt: nowIso });
    const updatedRow = ctx.db.prepare('SELECT * FROM clients WHERE id = ?').get(id) as Record<
      string,
      unknown
    >;
    return (
      enrichClientListRows(ctx.db, actor.userId, [updatedRow], ctx.now().getTime())[0] ?? updatedRow
    );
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
