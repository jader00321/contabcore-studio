import crypto from 'node:crypto';
import {
  OFFICIAL_PORTALS_CATALOG,
  PortalsConfigManifestSchema,
  RegisterDownloadRequestSchema,
  resolveVaultCodeForPortal,
  type OfficialPortalCode,
  type PortalDefinitionConfig,
  type PortalsConfigManifest,
  type VaultPortalCode,
} from '@contabcore/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { appendAuditEvent } from '../audit/audit-service';
import {
  canAccessClient,
  gateAuth,
  nextSyncSeq,
  parseOr400,
  type ServerRuntimeContext,
} from '../auth/auth-middleware';
import { runImmediateTransaction } from '../db/connection';
import { readDecryptedVaultEntry, wipeBuffer } from '../crypto/vault-cipher';
import {
  buildDefaultPortalConfigs,
  DEFAULT_PORTALS_CONFIG_VERSION,
  signPortalsManifest,
} from '../portals/default-portals-config';

const officialPortalCodes = OFFICIAL_PORTALS_CATALOG.map((p) => p.portalCode) as [
  OfficialPortalCode,
  ...OfficialPortalCode[],
];

const InjectPayloadSchema = z.object({
  portalCode: z.enum(officialPortalCodes),
  dualChoice: z.enum(['RNP_OSCE', 'SENCICO']).optional(),
  preferAlternative: z.boolean().default(false),
  forceReinject: z.boolean().default(false),
  isReinject: z.boolean().default(false),
  reinjectReason: z.string().trim().min(3).max(240).optional(),
});

const PatchHealthSchema = z.object({
  healthStatus: z.enum(['OK', 'RECHAZADA', 'SIN_VERIFICAR']),
  updateLastLogin: z.boolean().default(false),
  reason: z.string().trim().max(240).optional(),
});

interface ClientLookupRow {
  id: string;
  ruc: string | null;
  razon_social: string;
  dni_titular: string | null;
  lifecycle_status: string;
  is_deleted: number;
}

interface VaultLookupRow {
  id: string;
  client_id: string;
  portal_code: VaultPortalCode;
  username_plain: string | null;
  health_status: 'OK' | 'RECHAZADA' | 'SIN_VERIFICAR';
}

interface PersistedPortalDefRow {
  portal_code: string;
  display_name: string;
  category: PortalDefinitionConfig['category'];
  launch_url: string;
  credential_kind: PortalDefinitionConfig['credentialKind'];
  selectors_json: string;
  config_version: string;
}

function loadPersistedPortalsManifestOrNull(
  ctx: ServerRuntimeContext,
): PortalsConfigManifest | null {
  try {
    const rows = ctx.db
      .prepare(
        'SELECT portal_code, display_name, category, launch_url, credential_kind, selectors_json, config_version FROM portal_definitions WHERE is_active = 1 ORDER BY sort_order ASC',
      )
      .all() as PersistedPortalDefRow[];
    if (rows.length === 0) return null;
    const defaultByCode = new Map(buildDefaultPortalConfigs().map((p) => [p.portalCode, p]));
    const configVersion =
      rows
        .find((r) => typeof r.config_version === 'string' && r.config_version.trim().length >= 3)
        ?.config_version?.trim() ?? DEFAULT_PORTALS_CONFIG_VERSION;
    const portals: PortalDefinitionConfig[] = rows.map((row) => {
      const fallback = defaultByCode.get(row.portal_code);
      const parsedSel = JSON.parse(row.selectors_json || '{}') as Partial<PortalDefinitionConfig>;
      return {
        portalCode: row.portal_code,
        displayName: row.display_name,
        category: row.category,
        credentialKind: row.credential_kind,
        vaultCode: fallback?.vaultCode ?? null,
        alternativeVaultCode: fallback?.alternativeVaultCode ?? null,
        launchUrl: row.launch_url,
        allowedDomains: parsedSel.allowedDomains ?? fallback?.allowedDomains ?? ['sunat.gob.pe'],
        frameTarget: parsedSel.frameTarget ??
          fallback?.frameTarget ?? { mode: 'MAIN_FRAME', urlContains: ['sunat.gob.pe'] },
        authMode: parsedSel.authMode ?? fallback?.authMode ?? 'RUC_USER_PASS',
        loginSteps: parsedSel.loginSteps ?? fallback?.loginSteps ?? [],
        captchaSelectors: parsedSel.captchaSelectors ?? fallback?.captchaSelectors ?? [],
        errorSelectors: parsedSel.errorSelectors ?? fallback?.errorSelectors ?? [],
        successIndicator: parsedSel.successIndicator ??
          fallback?.successIndicator ?? { urlContains: [], domSelectors: [] },
        postLoginNavigation: parsedSel.postLoginNavigation ??
          fallback?.postLoginNavigation ?? { menuClickSequence: [] },
      };
    });
    const signed = signPortalsManifest(ctx.tlsIdentity.serverIdentityPrivPem, {
      portals,
      configVersion,
      issuedAt: ctx.now().toISOString(),
    });
    return PortalsConfigManifestSchema.parse(signed);
  } catch {
    return null;
  }
}

/** Registra rutas REST para manifiesto firmado de los 18 portales, inyeccion ciega, salud y descargas. */
export async function registerPortalsDownloadsRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  app.get('/api/v1/portals/config', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    }
    const activeManifest = ctx.getActivePortalsManifest?.();
    if (activeManifest) {
      return activeManifest;
    }
    const persisted = loadPersistedPortalsManifestOrNull(ctx);
    if (persisted) {
      return persisted;
    }
    return signPortalsManifest(ctx.tlsIdentity.serverIdentityPrivPem, {
      issuedAt: ctx.now().toISOString(),
    });
  });

  app.post('/api/v1/vault/client/:id/inject-payload', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    const { id: clientId } = req.params as { id: string };
    const nowIso = ctx.now().toISOString();

    if (actor.role === 'TECH_SUPPORT' || !canAccessClient(ctx.db, actor, clientId)) {
      appendAuditEvent(ctx.db, {
        eventType: 'BLIND_LOGIN_DENIED',
        actorUserId: actor.userId,
        actorRole: actor.role,
        deviceId: actor.deviceId,
        clientId,
        entityType: 'vault_entries',
        summary: `Acceso denegado a inyeccion ciega para rol ${actor.role}`,
        metadata: { reason: 'FORBIDDEN_CLIENT_OR_ROLE' },
        createdAt: nowIso,
      });
      return reply.code(403).send({ error: 'FORBIDDEN_CLIENT_OR_ROLE' });
    }

    const body = await parseOr400(InjectPayloadSchema, req.body, reply);
    if (!body) return;

    const client = ctx.db
      .prepare(
        'SELECT id, ruc, razon_social, dni_titular, lifecycle_status, is_deleted FROM clients WHERE id = ?',
      )
      .get(clientId) as ClientLookupRow | undefined;
    if (!client || client.is_deleted === 1) {
      return reply.code(404).send({ error: 'CLIENT_NOT_FOUND' });
    }

    const catalogItem = OFFICIAL_PORTALS_CATALOG.find((p) => p.portalCode === body.portalCode);
    if (!catalogItem) {
      return reply.code(404).send({ error: 'PORTAL_NOT_FOUND' });
    }

    if (!catalogItem.requiresCredentials) {
      appendAuditEvent(ctx.db, {
        eventType: body.isReinject ? 'BLIND_REINJECT' : 'BLIND_LOGIN_REQUESTED',
        actorUserId: actor.userId,
        actorRole: actor.role,
        deviceId: actor.deviceId,
        clientId,
        entityType: 'portal_definitions',
        entityId: body.portalCode,
        summary: `Apertura de consulta publica ${body.portalCode}`,
        metadata: { portalCode: body.portalCode, requiresCredentials: false },
        createdAt: nowIso,
      });
      return {
        clientId,
        ruc: client.ruc,
        razonSocial: client.razon_social,
        dniTitular: client.dni_titular,
        portalCode: body.portalCode,
        requiresCredentials: false,
        resolvedVaultCode: null,
        vaultEntryId: null,
        healthStatus: 'OK' as const,
        usernamePlain: null,
        secretPlain: null,
      };
    }

    const allVaultRows = ctx.db
      .prepare(
        'SELECT id, client_id, portal_code, username_plain, health_status FROM vault_entries WHERE client_id = ?',
      )
      .all(clientId) as VaultLookupRow[];
    const availableCodes = allVaultRows.map((v) => v.portal_code);
    const resolvedVaultCode = resolveVaultCodeForPortal(body.portalCode, {
      dualChoice: body.dualChoice,
      preferAlternative: body.preferAlternative,
      availableVaultCodes: availableCodes,
    });

    const vaultRow = resolvedVaultCode
      ? allVaultRows.find((v) => v.portal_code === resolvedVaultCode)
      : undefined;
    if (!resolvedVaultCode || !vaultRow) {
      return reply.code(404).send({
        error: 'VAULT_ENTRY_NOT_FOUND',
        portalCode: body.portalCode,
        dualChoice: body.dualChoice ?? null,
      });
    }

    const canOverrideRejected =
      body.forceReinject && (actor.role === 'SUPERADMIN' || actor.role === 'OPERATIONAL_ADMIN');
    if (vaultRow.health_status === 'RECHAZADA' && !canOverrideRejected) {
      return reply.code(423).send({
        error: 'VAULT_CREDENTIAL_REJECTED',
        vaultEntryId: vaultRow.id,
        resolvedVaultCode,
        healthStatus: 'RECHAZADA',
      });
    }

    const decrypted = readDecryptedVaultEntry(ctx.db, ctx.vmk, vaultRow.id);
    let secretPlain: string;
    try {
      secretPlain = decrypted.secretBuffer.toString('utf8');
    } finally {
      wipeBuffer(decrypted.secretBuffer);
    }

    const isReinject = body.isReinject || body.forceReinject;
    appendAuditEvent(ctx.db, {
      eventType: isReinject ? 'BLIND_REINJECT' : 'BLIND_LOGIN_REQUESTED',
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      clientId,
      entityType: 'vault_entries',
      entityId: vaultRow.id,
      summary: `${isReinject ? 'Re-inyeccion' : 'Acceso ciego'} solicitado para ${body.portalCode}`,
      metadata: {
        portalCode: body.portalCode,
        resolvedVaultCode,
        dualChoice: body.dualChoice ?? null,
        reason: body.reinjectReason ?? null,
      },
      createdAt: nowIso,
    });

    return {
      clientId,
      ruc: client.ruc,
      razonSocial: client.razon_social,
      dniTitular: client.dni_titular,
      portalCode: body.portalCode,
      requiresCredentials: true,
      resolvedVaultCode,
      vaultEntryId: vaultRow.id,
      healthStatus: vaultRow.health_status,
      usernamePlain: vaultRow.username_plain,
      secretPlain,
    };
  });

  app.patch('/api/v1/vault/entries/:id/health', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    }
    const { id: vaultEntryId } = req.params as { id: string };
    const existing = ctx.db
      .prepare('SELECT id, client_id, portal_code, health_status FROM vault_entries WHERE id = ?')
      .get(vaultEntryId) as VaultLookupRow | undefined;
    if (!existing) {
      return reply.code(404).send({ error: 'VAULT_ENTRY_NOT_FOUND' });
    }
    if (!canAccessClient(ctx.db, actor, existing.client_id)) {
      return reply.code(403).send({ error: 'FORBIDDEN_CLIENT' });
    }

    const body = await parseOr400(PatchHealthSchema, req.body, reply);
    if (!body) return;
    if (
      existing.health_status === 'RECHAZADA' &&
      body.healthStatus !== 'RECHAZADA' &&
      actor.role !== 'SUPERADMIN' &&
      actor.role !== 'OPERATIONAL_ADMIN'
    ) {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    }
    const nowIso = ctx.now().toISOString();
    const shouldStampLogin = body.updateLastLogin || body.healthStatus === 'OK';

    runImmediateTransaction(ctx.db, () => {
      ctx.db
        .prepare(
          'UPDATE vault_entries SET health_status=?, last_login_at=COALESCE(?, last_login_at), updated_at=?, updated_by=?, sync_seq=? WHERE id=?',
        )
        .run(
          body.healthStatus,
          shouldStampLogin ? nowIso : null,
          nowIso,
          actor.userId,
          nextSyncSeq(ctx.db),
          vaultEntryId,
        );
    });

    appendAuditEvent(ctx.db, {
      eventType: 'VAULT_HEALTH_UPDATED',
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      clientId: existing.client_id,
      entityType: 'vault_entries',
      entityId: vaultEntryId,
      summary: `Salud credencial ${existing.portal_code}: ${existing.health_status} -> ${body.healthStatus}`,
      metadata: {
        previousHealth: existing.health_status,
        newHealth: body.healthStatus,
        reason: body.reason ?? null,
      },
      createdAt: nowIso,
    });

    ctx.io.emit('sync:delta', {
      entity: 'vault_entries',
      entityId: vaultEntryId,
      clientId: existing.client_id,
      updatedAt: nowIso,
    });

    return {
      vaultEntryId,
      clientId: existing.client_id,
      portalCode: existing.portal_code,
      healthStatus: body.healthStatus,
      updatedAt: nowIso,
    };
  });

  app.post('/api/v1/downloads/register', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role === 'TECH_SUPPORT') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    }
    const body = await parseOr400(RegisterDownloadRequestSchema, req.body, reply);
    if (!body) return;
    if (!canAccessClient(ctx.db, actor, body.clientId)) {
      return reply.code(403).send({ error: 'FORBIDDEN_CLIENT' });
    }
    const client = ctx.db
      .prepare('SELECT id, is_deleted FROM clients WHERE id = ?')
      .get(body.clientId) as { id: string; is_deleted: number } | undefined;
    if (!client || client.is_deleted === 1) {
      return reply.code(404).send({ error: 'CLIENT_NOT_FOUND' });
    }

    const downloadId = crypto.randomUUID();
    const nowIso = ctx.now().toISOString();
    const shaLower = body.sha256.toLowerCase();
    runImmediateTransaction(ctx.db, () => {
      ctx.db
        .prepare(
          'INSERT INTO client_downloads (id, client_id, portal_code, period_ym, file_name, relative_path, full_path, file_size_bytes, sha256, downloaded_by, downloaded_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          downloadId,
          body.clientId,
          body.portalCode,
          body.periodYm,
          body.fileName,
          body.relativePath,
          body.fullPath,
          body.fileSizeBytes,
          shaLower,
          actor.userId,
          nowIso,
          nextSyncSeq(ctx.db),
        );
    });

    appendAuditEvent(ctx.db, {
      eventType: 'DOWNLOAD_ARCHIVED',
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      clientId: body.clientId,
      entityType: 'client_downloads',
      entityId: downloadId,
      summary: `Descarga archivada: ${body.relativePath}`,
      metadata: { portalCode: body.portalCode, periodYm: body.periodYm, sha256: shaLower },
      createdAt: nowIso,
    });

    ctx.io.emit('sync:delta', {
      entity: 'client_downloads',
      entityId: downloadId,
      clientId: body.clientId,
      updatedAt: nowIso,
    });

    return reply.code(201).send({
      id: downloadId,
      clientId: body.clientId,
      portalCode: body.portalCode,
      periodYm: body.periodYm,
      fileName: body.fileName,
      relativePath: body.relativePath,
      fullPath: body.fullPath,
      fileSizeBytes: body.fileSizeBytes,
      sha256: shaLower,
      downloadedBy: actor.userId,
      downloadedAt: nowIso,
    });
  });

  app.get('/api/v1/downloads/client/:id', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    const { id: clientId } = req.params as { id: string };
    if (actor.role === 'TECH_SUPPORT' || !canAccessClient(ctx.db, actor, clientId)) {
      return reply.code(403).send({ error: 'FORBIDDEN_CLIENT' });
    }
    const q = (req.query ?? {}) as { periodYm?: string; portalCode?: string };
    const clauses = ['client_id = ?'];
    const params: unknown[] = [clientId];
    if (q.periodYm) {
      clauses.push('period_ym = ?');
      params.push(q.periodYm);
    }
    if (q.portalCode) {
      clauses.push('portal_code = ?');
      params.push(q.portalCode);
    }
    const rows = ctx.db
      .prepare(
        `SELECT * FROM client_downloads WHERE ${clauses.join(' AND ')} ORDER BY downloaded_at DESC, sync_seq DESC`,
      )
      .all(...params);
    return { items: rows };
  });
}
