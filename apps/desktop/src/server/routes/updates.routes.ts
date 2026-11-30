import fs from 'node:fs';
import path from 'node:path';
import {
  PortalsConfigManifestSchema,
  isPathStrictlyInsideRoot,
  isSafeUpdateInstallerFilename,
  parseLatestYml,
  type PortalsConfigManifest,
} from '@contabcore/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { appendAuditEvent } from '../audit/audit-service';
import { gateAuth, nextSyncSeq, type ServerRuntimeContext } from '../auth/auth-middleware';
import { computeFileSha512Base64, verifyFileSha512 } from '../crypto/file-digest';
import { runImmediateTransaction } from '../db/connection';
import { verifyPortalsConfigSignature } from '../portals/default-portals-config';

const AnnounceUpdateBodySchema = z
  .object({
    version: z.string().trim().min(1).optional(),
    releaseNotes: z.string().trim().max(500).optional(),
  })
  .optional();

const ALLOWED_STATIC_UPDATE_EXT_RE = /^[A-Za-z0-9._-]+\.(?:exe|blockmap)$/i;

function isSafeStaticUpdateFilename(rawName: string): boolean {
  if (!rawName || rawName.length > 180) return false;
  if (rawName.startsWith('.')) return false;
  if (
    rawName.includes('..') ||
    rawName.includes('/') ||
    rawName.includes('\\') ||
    rawName.includes('\0')
  ) {
    return false;
  }
  return rawName === 'latest.yml' || ALLOWED_STATIC_UPDATE_EXT_RE.test(rawName);
}

function hasRawUrlTraversal(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  const pathOnly = rawUrl.split('?')[0] ?? '';
  const tail = pathOnly.startsWith('/updates/') ? pathOnly.slice('/updates/'.length) : '';
  return /(?:%2f|%5c|%00|\.\.|\\|\0|\/)/i.test(tail);
}

function buildSelectorsJson(portal: PortalsConfigManifest['portals'][number]): string {
  return JSON.stringify({
    allowedDomains: portal.allowedDomains,
    frameTarget: portal.frameTarget,
    authMode: portal.authMode,
    loginSteps: portal.loginSteps,
    captchaSelectors: portal.captchaSelectors,
    errorSelectors: portal.errorSelectors,
    successIndicator: portal.successIndicator,
    postLoginNavigation: portal.postLoginNavigation,
  });
}

function persistPortalsManifestToDb(
  ctx: ServerRuntimeContext,
  manifest: PortalsConfigManifest,
  nowIso: string,
): void {
  runImmediateTransaction(ctx.db, () => {
    const updateStmt = ctx.db.prepare(
      'UPDATE portal_definitions SET display_name = ?, category = ?, launch_url = ?, credential_kind = ?, selectors_json = ?, config_version = ?, updated_at = ?, sync_seq = ? WHERE portal_code = ?',
    );
    const insertStmt = ctx.db.prepare(
      'INSERT INTO portal_definitions (portal_code, display_name, category, launch_url, requires_credentials, credential_kind, selectors_json, config_version, sort_order, is_active, updated_at, sync_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)',
    );
    manifest.portals.forEach((portal, index) => {
      const selectorsJson = buildSelectorsJson(portal);
      const seq = nextSyncSeq(ctx.db);
      const res = updateStmt.run(
        portal.displayName,
        portal.category,
        portal.launchUrl,
        portal.credentialKind,
        selectorsJson,
        manifest.configVersion,
        nowIso,
        seq,
        portal.portalCode,
      );
      if (res.changes === 0) {
        insertStmt.run(
          portal.portalCode,
          portal.displayName,
          portal.category,
          portal.launchUrl,
          portal.authMode === 'PUBLIC_RUC' ? 0 : 1,
          portal.credentialKind,
          selectorsJson,
          manifest.configVersion,
          index + 1,
          nowIso,
          seq,
        );
      }
    });
  });
}

/** Registra servido LAN seguro /updates/*, anuncio SHA-512 y hot-reload firmado de portales. */
export async function registerUpdatesRoutes(
  app: FastifyInstance,
  ctx: ServerRuntimeContext,
): Promise<void> {
  app.get('/updates/*', async (req, reply) => {
    const rawFile = (req.params as { '*': string })['*'] ?? '';
    if (
      hasRawUrlTraversal(req.raw.url) ||
      !rawFile ||
      rawFile.includes('/') ||
      rawFile.includes('\\') ||
      rawFile.includes('..') ||
      rawFile.includes('\0')
    ) {
      return reply.code(400).send({ error: 'INVALID_UPDATE_PATH' });
    }
    if (!isSafeStaticUpdateFilename(rawFile)) {
      return reply.code(403).send({ error: 'FORBIDDEN_UPDATE_FILE' });
    }
    if (!ctx.updatesDir) {
      return reply.code(404).send({ error: 'UPDATES_DIR_UNAVAILABLE' });
    }
    const rootDir = path.resolve(ctx.updatesDir);
    const targetPath = path.resolve(rootDir, rawFile);
    if (!isPathStrictlyInsideRoot(rootDir, targetPath)) {
      return reply.code(403).send({ error: 'FORBIDDEN_UPDATE_PATH' });
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(targetPath);
    } catch {
      return reply.code(404).send({ error: 'UPDATE_FILE_NOT_FOUND' });
    }
    if (!stat.isFile()) {
      return reply.code(404).send({ error: 'UPDATE_FILE_NOT_FOUND' });
    }

    const contentType =
      rawFile === 'latest.yml' ? 'text/yaml; charset=utf-8' : 'application/octet-stream';
    reply.header('Cache-Control', 'no-store');
    reply.header('Content-Type', contentType);
    reply.header('Content-Length', String(stat.size));
    return reply.send(fs.createReadStream(targetPath));
  });

  app.post('/api/v1/updates/announce', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role !== 'SUPERADMIN') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    }

    const parsedBody = AnnounceUpdateBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        issues: parsedBody.error.issues,
      });
    }

    if (!ctx.updatesDir) {
      return reply.code(400).send({ error: 'UPDATES_MANIFEST_MISSING' });
    }
    const updatesRoot = path.resolve(ctx.updatesDir);
    const ymlPath = path.resolve(updatesRoot, 'latest.yml');
    if (!isPathStrictlyInsideRoot(updatesRoot, ymlPath) || !fs.existsSync(ymlPath)) {
      return reply.code(400).send({ error: 'UPDATES_MANIFEST_MISSING' });
    }

    let manifest: ReturnType<typeof parseLatestYml>;
    try {
      manifest = parseLatestYml(fs.readFileSync(ymlPath, 'utf8'));
    } catch (err) {
      return reply.code(400).send({
        error: 'UPDATE_INTEGRITY_MISMATCH',
        message: err instanceof Error ? err.message : 'latest.yml invalido.',
      });
    }

    if (parsedBody.data?.version && parsedBody.data.version !== manifest.version) {
      return reply.code(400).send({
        error: 'UPDATE_INTEGRITY_MISMATCH',
        message: 'La version solicitada no coincide con latest.yml.',
      });
    }
    if (!isSafeUpdateInstallerFilename(manifest.path)) {
      return reply.code(400).send({ error: 'UPDATE_INTEGRITY_MISMATCH' });
    }

    const installerPath = path.resolve(updatesRoot, manifest.path);
    if (!isPathStrictlyInsideRoot(updatesRoot, installerPath) || !fs.existsSync(installerPath)) {
      return reply.code(400).send({
        error: 'UPDATE_INTEGRITY_MISMATCH',
        message: `Instalador referenciado no encontrado: ${manifest.path}`,
      });
    }

    const hashMatches = await verifyFileSha512(installerPath, manifest.sha512);
    if (!hashMatches) {
      const actualSha512 = await computeFileSha512Base64(installerPath);
      return reply.code(400).send({
        error: 'UPDATE_INTEGRITY_MISMATCH',
        message: 'El hash SHA-512 real del instalador difiere de latest.yml.',
        expectedSha512: manifest.sha512,
        actualSha512,
      });
    }

    const nowIso = ctx.now().toISOString();
    const releaseNotes = parsedBody.data?.releaseNotes;
    appendAuditEvent(ctx.db, {
      eventType: 'SYSTEM_UPDATE_PUBLISHED',
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      entityType: 'system_updates',
      entityId: manifest.version,
      summary: `Publicada actualizacion LAN v${manifest.version} (${manifest.path})`,
      metadata: {
        version: manifest.version,
        fileName: manifest.path,
        sha512: manifest.sha512,
        releaseNotes: releaseNotes ?? null,
      },
      createdAt: nowIso,
    });

    ctx.socketHub.emitUpdateAvailable({
      version: manifest.version,
      fileName: manifest.path,
      sha512: manifest.sha512,
      ...(releaseNotes ? { releaseNotes } : {}),
    });

    return {
      ok: true,
      version: manifest.version,
      fileName: manifest.path,
      sha512: manifest.sha512,
    };
  });

  app.put('/api/v1/portals/config', async (req, reply) => {
    const actor = await gateAuth(ctx, req, reply);
    if (!actor) return;
    if (actor.role !== 'SUPERADMIN') {
      return reply.code(403).send({ error: 'FORBIDDEN_ROLE' });
    }

    const nowIso = ctx.now().toISOString();
    const parsed = PortalsConfigManifestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'INVALID_PORTALS_MANIFEST',
        issues: parsed.error.issues,
      });
    }

    const candidateManifest: PortalsConfigManifest = parsed.data;
    const candidateVersion = candidateManifest.configVersion;

    if (!verifyPortalsConfigSignature(candidateManifest, ctx.tlsIdentity.serverIdentityPubPem)) {
      appendAuditEvent(ctx.db, {
        eventType: 'PORTALS_CONFIG_REJECTED',
        actorUserId: actor.userId,
        actorRole: actor.role,
        deviceId: actor.deviceId,
        entityType: 'portal_definitions',
        entityId: candidateVersion,
        summary: 'Rechazo de portals.config.json por firma Ed25519 invalida',
        metadata: { configVersion: candidateVersion },
        createdAt: nowIso,
      });
      return reply.code(400).send({
        error: 'INVALID_PORTALS_SIGNATURE',
        message: 'La firma Ed25519 del manifiesto de portales es invalida.',
      });
    }

    persistPortalsManifestToDb(ctx, candidateManifest, nowIso);
    ctx.setActivePortalsManifest?.(candidateManifest);

    appendAuditEvent(ctx.db, {
      eventType: 'PORTALS_CONFIG_UPDATED',
      actorUserId: actor.userId,
      actorRole: actor.role,
      deviceId: actor.deviceId,
      entityType: 'portal_definitions',
      entityId: candidateVersion,
      summary: `Manifiesto portals.config.json actualizado a v${candidateVersion}`,
      metadata: {
        configVersion: candidateVersion,
        portalsCount: candidateManifest.portals.length,
      },
      createdAt: nowIso,
    });

    ctx.socketHub.emitPortalsConfigUpdated({ configVersion: candidateVersion });

    return {
      ok: true,
      configVersion: candidateVersion,
      portalsCount: candidateManifest.portals.length,
    };
  });
}
