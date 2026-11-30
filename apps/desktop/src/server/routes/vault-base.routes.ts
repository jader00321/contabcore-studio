import crypto from 'node:crypto';
import {
  VAULT_PORTAL_CODES,
  VaultEntrySummarySchema,
  VaultRevealRequestSchema,
  type VaultPortalCode,
} from '@contabcore/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { appendAuditEvent } from '../audit/audit-service';
import {
  canAccessClient,
  canRevealVaultEntry,
  gateAuth,
  nextSyncSeq,
  parseOr400,
  type AuthenticatedActor,
  type ServerRuntimeContext,
} from '../auth/auth-middleware';
import {
  readDecryptedVaultEntry,
  saveEncryptedVaultEntry,
  wipeBuffer,
} from '../crypto/vault-cipher';
import { runImmediateTransaction } from '../db/connection';

const SaveVaultEntryRequestSchema = z.object({
  id: z.string().uuid().optional(),
  portalCode: z.enum(VAULT_PORTAL_CODES),
  label: z.string().trim().min(1),
  usernamePlain: z.string().nullable().default(null),
  plaintextSecret: z.string().min(1),
  healthStatus: z.enum(['OK', 'RECHAZADA', 'SIN_VERIFICAR']).default('SIN_VERIFICAR'),
});

interface VaultMetadataRow {
  id: string;
  client_id: string;
  portal_code: VaultPortalCode;
  label: string;
  username_plain: string | null;
  health_status: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR';
  last_login_at: string | null;
  key_version: number;
}

const mapVaultMetadata = (row: VaultMetadataRow) => ({
  ...VaultEntrySummarySchema.parse({
    id: row.id,
    clientId: row.client_id,
    portalCode: row.portal_code,
    label: row.label,
    usernameMasked: row.username_plain,
    healthStatus: row.health_status,
    lastLoginAt: row.last_login_at,
  }),
  usernamePlain: row.username_plain,
  keyVersion: row.key_version,
});

/** Registra rutas base Zero-Trust de boveda (metadatos sin secretos, guardado cifrado y reveal auditado). */
export async function registerVaultBaseRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  app.get('/api/v1/vault/client/:id/entries', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;

    const { id: clientId } = req.params as { id: string };
    if (!canAccessClient(ctx.db, actor, clientId)) {
      return reply.code(403).send({ error: 'FORBIDDEN_VAULT_ACCESS' });
    }

    const sql =
      'SELECT id, client_id, portal_code, label, username_plain, health_status, last_login_at, key_version FROM vault_entries WHERE client_id = ? ORDER BY portal_code ASC, label ASC';
    const rows = ctx.db.prepare(sql).all(clientId) as VaultMetadataRow[];
    return { items: rows.map(mapVaultMetadata) };
  });

  const handleSaveEntry = async (
    clientId: string,
    forcedEntryId: string | undefined,
    body: unknown,
    actor: AuthenticatedActor,
    reply: FastifyReply,
  ) => {
    if (!ctx.db.prepare('SELECT id FROM clients WHERE id = ? AND is_deleted = 0').get(clientId)) {
      return reply.code(404).send({ error: 'CLIENT_NOT_FOUND' });
    }
    const d = await parseOr400(SaveVaultEntryRequestSchema, body, reply);
    if (!d) return;

    const entryId = forcedEntryId ?? d.id ?? crypto.randomUUID();
    const nowIso = ctx.now().toISOString();
    const saved = runImmediateTransaction(ctx.db, () => {
      const row = saveEncryptedVaultEntry(ctx.db, ctx.vmk, {
        id: entryId,
        clientId,
        portalCode: d.portalCode,
        label: d.label,
        usernamePlain: d.usernamePlain,
        plaintextSecret: d.plaintextSecret,
        healthStatus: d.healthStatus,
        updatedBy: actor.userId,
        nowIso,
      });
      ctx.db
        .prepare('UPDATE vault_entries SET sync_seq = ? WHERE id = ?')
        .run(nextSyncSeq(ctx.db), entryId);
      return row;
    });

    appendAuditEvent(ctx.db, {
      eventType: 'VAULT_ENTRY_SAVED',
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      clientId,
      entityType: 'vault_entries',
      entityId: entryId,
      summary: `Credencial cifrada guardada para ${d.portalCode}`,
      metadata: { portalCode: d.portalCode, keyVersion: saved.key_version },
      createdAt: nowIso,
    });

    return reply.code(forcedEntryId ? 200 : 201).send(
      mapVaultMetadata({
        id: saved.id,
        client_id: saved.client_id,
        portal_code: saved.portal_code,
        label: saved.label,
        username_plain: saved.username_plain,
        health_status: saved.health_status,
        last_login_at: saved.last_login_at,
        key_version: saved.key_version,
      }),
    );
  };

  app.post('/api/v1/vault/client/:id/entries', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    const { id: clientId } = req.params as { id: string };
    return handleSaveEntry(clientId, undefined, req.body, actor, reply);
  });

  app.put('/api/v1/vault/client/:id/entries/:entryId', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply, ['SUPERADMIN', 'OPERATIONAL_ADMIN']);
    if (!actor) return;
    const { id: clientId, entryId } = req.params as { id: string; entryId: string };
    return handleSaveEntry(clientId, entryId, req.body, actor, reply);
  });

  app.post('/api/v1/vault/client/:id/reveal', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    const { id: clientId } = req.params as { id: string };
    const nowIso = ctx.now().toISOString();

    if (actor.role === 'TECH_SUPPORT' || !canAccessClient(ctx.db, actor, clientId)) {
      appendAuditEvent(ctx.db, {
        eventType: 'VAULT_REVEAL_DENIED',
        actorUserId: actor.userId,
        actorRole: actor.role,
        deviceId: actor.deviceId,
        clientId,
        entityType: 'vault_entries',
        summary: `Intento bloqueado de revelacion de boveda por rol ${actor.role}`,
        metadata: { reason: 'FORBIDDEN_CLIENT_OR_ROLE' },
        createdAt: nowIso,
      });
      return reply.code(403).send({ error: 'FORBIDDEN_VAULT_REVEAL' });
    }

    const parsed = await parseOr400(VaultRevealRequestSchema, req.body, reply);
    if (!parsed) return;
    const { vaultEntryId } = parsed;
    const meta = ctx.db
      .prepare('SELECT id, client_id FROM vault_entries WHERE id = ?')
      .get(vaultEntryId) as { id: string; client_id: string } | undefined;
    if (!meta || meta.client_id !== clientId) {
      return reply.code(404).send({ error: 'VAULT_ENTRY_NOT_FOUND' });
    }

    ctx.expireDuePasses?.();

    if (!canRevealVaultEntry(ctx.db, actor, clientId, vaultEntryId, nowIso)) {
      appendAuditEvent(ctx.db, {
        eventType: 'VAULT_REVEAL_DENIED',
        actorUserId: actor.userId,
        actorRole: actor.role,
        deviceId: actor.deviceId,
        clientId,
        entityType: 'vault_entries',
        entityId: vaultEntryId,
        summary: `Revelacion directa denegada para rol ${actor.role} sin Pase Temporal vigente`,
        metadata: { reason: 'REQUIRES_TEMP_PASS_OR_SCOPE' },
        createdAt: nowIso,
      });
      return reply.code(403).send({ error: 'FORBIDDEN_VAULT_REVEAL' });
    }

    const decrypted = readDecryptedVaultEntry(ctx.db, ctx.vmk, vaultEntryId);
    let secretPlain: string;
    try {
      secretPlain = decrypted.secretBuffer.toString('utf8');
    } finally {
      wipeBuffer(decrypted.secretBuffer);
    }

    appendAuditEvent(ctx.db, {
      eventType: 'VAULT_SECRET_REVEALED',
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      clientId,
      entityType: 'vault_entries',
      entityId: vaultEntryId,
      summary: `Secreto de boveda descifrado en memoria para ${decrypted.entry.portal_code}`,
      metadata: { portalCode: decrypted.entry.portal_code },
      createdAt: nowIso,
    });

    return {
      vaultEntryId: decrypted.entry.id,
      clientId: decrypted.entry.client_id,
      portalCode: decrypted.entry.portal_code,
      usernamePlain: decrypted.entry.username_plain,
      secretPlain,
    };
  });
}
