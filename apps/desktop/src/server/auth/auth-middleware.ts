import crypto from 'node:crypto';
import {
  canRevealSecretWithoutPass,
  type ILicenseManager,
  type OfflineCachePolicy,
  type PortfolioScope,
  type PortalsConfigManifest,
  type SecretScope,
  type ServerStatusResponse,
  type UserRole,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Server as SocketIoServer } from 'socket.io';
import type { DpapiBackend } from '../../main/security/dpapi-vmk-store';
import type { GoogleDriveBackupClient } from '../backups/google-drive-client';
import {
  signOpaqueSessionToken,
  verifyOpaqueSessionTokenSignature,
  type ServerTlsIdentity,
  type SignedNetworkEndpointsPayload,
} from '../crypto/tls-identity';
import { runImmediateTransaction } from '../db/connection';
import type { PresenceTracker } from '../realtime/presence-tracker';
import type { SocketHub } from '../realtime/socket-hub';

const SYNC_SEQ_TABLES = (
  'studio_settings,license_state,users,paired_devices,clients,client_tags,client_assignments,' +
  'client_notes,client_lifecycle_history,custom_field_defs,client_custom_values,portal_definitions,' +
  'vault_entries,temp_access_passes,client_downloads,sunat_schedules,campaigns,campaign_items,findings,direct_orders'
).split(',');

export interface ServerRuntimeContext {
  db: Database.Database;
  dbPath?: string;
  vmk: Buffer;
  keysDir?: string;
  tlsIdentity: ServerTlsIdentity;
  licenseProvider: ILicenseManager;
  licenseManager: ILicenseManager;
  appVersion: string;
  backupDir?: string;
  updatesDir?: string;
  dpapiBackend?: DpapiBackend;
  getBackupRecoveryKey?: () => string;
  driveClient?: GoogleDriveBackupClient;
  io: SocketIoServer;
  socketHub: SocketHub;
  presenceTracker?: PresenceTracker;
  expireDuePasses?: () => void;
  getActivePortalsManifest?: () => PortalsConfigManifest | null;
  setActivePortalsManifest?: (manifest: PortalsConfigManifest) => void;
  getEndpoints: () => SignedNetworkEndpointsPayload;
  getLiveNetworkStatus?: () => ServerStatusResponse;
  now: () => Date;
  isShuttingDown: () => boolean;
}

const dbSyncSeqMap = new WeakMap<Database.Database, number>();

/** Devuelve el ultimo sync_seq global conocido sin incrementar el contador. */
export function getCurrentSyncSeq(db: Database.Database): number {
  const cached = dbSyncSeqMap.get(db);
  if (cached !== undefined) return cached;
  let maxVal = 0;
  for (const table of SYNC_SEQ_TABLES) {
    const row = db.prepare(`SELECT COALESCE(MAX(sync_seq), 0) AS m FROM ${table}`).get() as {
      m: number;
    };
    if (row.m > maxVal) maxVal = row.m;
  }
  return maxVal;
}

/** Inicializa y entrega un contador monotónico global sync_seq por instancia SQLite WAL. */
export function nextSyncSeq(db: Database.Database): number {
  const current = dbSyncSeqMap.get(db) ?? getCurrentSyncSeq(db);
  const next = current + 1;
  dbSyncSeqMap.set(db, next);
  return next;
}

export interface AuthenticatedActor {
  sessionId: string;
  userId: string;
  username: string;
  fullName: string;
  role: UserRole;
  canViewSecretsDirect: boolean;
  secretScope: SecretScope;
  offlineCachePolicy: OfflineCachePolicy;
  portfolioScope?: PortfolioScope;
  pairedDeviceId: string;
  deviceId: string;
  nodeRole: 'SERVER_MAIN' | 'CLIENT_LAN' | 'CLIENT_REMOTE' | 'CLIENT_HYBRID_BOSS';
  transportMode: 'LOCAL_SERVER' | 'LAN' | 'TAILSCALE';
}

interface SessionLookupRow {
  session_id: string;
  expires_at: string;
  revoked_at: string | null;
  transport_mode: AuthenticatedActor['transportMode'];
  user_id: string;
  username: string;
  full_name: string;
  role: UserRole;
  can_view_secrets_direct: number;
  secret_scope: SecretScope;
  offline_cache_policy: OfflineCachePolicy;
  portfolio_scope: PortfolioScope;
  user_is_active: number;
  paired_device_pk: string;
  external_device_id: string;
  node_role: AuthenticatedActor['nodeRole'];
  device_is_revoked: number;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex').toLowerCase();
}

export function issueUserSession(
  db: Database.Database,
  input: {
    userId: string;
    pairedDevicePk: string;
    transportMode: AuthenticatedActor['transportMode'];
    serverIdentityPrivPem: string;
    ttlHours?: number;
    nowUtc?: Date;
  },
): { sessionId: string; token: string; expiresAt: string } {
  const now = input.nowUtc ?? new Date();
  const ttlHours = input.ttlHours ?? 12;
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + ttlHours * 3_600_000).toISOString();
  const sessionId = crypto.randomUUID();
  const token = signOpaqueSessionToken(input.serverIdentityPrivPem);
  const tokenHash = sha256Hex(token);

  runImmediateTransaction(db, () => {
    const sql =
      'INSERT INTO user_sessions (id, user_id, device_id, token_hash_sha256, transport_mode, issued_at, expires_at, revoked_at, last_activity_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)';
    const args = [
      sessionId,
      input.userId,
      input.pairedDevicePk,
      tokenHash,
      input.transportMode,
      nowIso,
      expiresAt,
      nowIso,
    ];
    db.prepare(sql).run(...args);
  });

  return { sessionId, token, expiresAt };
}

const SESSION_LOOKUP_SQL =
  'SELECT s.id AS session_id, s.expires_at, s.revoked_at, s.transport_mode, u.id AS user_id, u.username, u.full_name, u.role, u.can_view_secrets_direct, u.secret_scope, u.offline_cache_policy, u.portfolio_scope, u.is_active AS user_is_active, d.id AS paired_device_pk, d.device_id AS external_device_id, d.node_role, d.is_revoked AS device_is_revoked FROM user_sessions s JOIN users u ON u.id = s.user_id JOIN paired_devices d ON d.id = s.device_id WHERE s.token_hash_sha256 = ?';
const ACTIVE_PASS_SQL =
  "SELECT id, expires_at FROM temp_access_passes WHERE worker_user_id = ? AND client_id = ? AND vault_entry_id = ? AND status = 'APROBADO' AND expires_at IS NOT NULL";

export interface RawSessionInspection {
  sessionId: string;
  userId: string;
  role: UserRole;
  offlineCachePolicy: OfflineCachePolicy;
  userIsActive: boolean;
  deviceIsRevoked: boolean;
  sessionRevoked: boolean;
  sessionExpired: boolean;
}

/** Inspecciona firma Ed25519 del token aunque el usuario/dispositivo/sesion hayan sido revocados. */
export function inspectTokenRevocation(
  db: Database.Database,
  rawToken: string | undefined | null,
  serverIdentityPubPem: string,
  nowUtc = new Date(),
): RawSessionInspection | null {
  if (!rawToken || !verifyOpaqueSessionTokenSignature(rawToken, serverIdentityPubPem)) return null;
  const row = db.prepare(SESSION_LOOKUP_SQL).get(sha256Hex(rawToken)) as
    SessionLookupRow | undefined;
  if (!row) return null;
  return {
    sessionId: row.session_id,
    userId: row.user_id,
    role: row.role,
    offlineCachePolicy: row.offline_cache_policy,
    userIsActive: row.user_is_active === 1,
    deviceIsRevoked: row.device_is_revoked !== 0,
    sessionRevoked: row.revoked_at !== null,
    sessionExpired: Date.parse(row.expires_at) <= nowUtc.getTime(),
  };
}

/** Verifica firma Ed25519 del token opaco y validez activa en user_sessions, users y paired_devices. */
export function authenticateToken(
  db: Database.Database,
  rawToken: string | undefined | null,
  serverIdentityPubPem: string,
  nowUtc = new Date(),
): AuthenticatedActor | null {
  if (!rawToken || !verifyOpaqueSessionTokenSignature(rawToken, serverIdentityPubPem)) return null;
  const row = db.prepare(SESSION_LOOKUP_SQL).get(sha256Hex(rawToken)) as
    SessionLookupRow | undefined;
  const expired = row ? Date.parse(row.expires_at) <= nowUtc.getTime() : true;
  if (
    !row ||
    row.revoked_at !== null ||
    row.user_is_active !== 1 ||
    row.device_is_revoked !== 0 ||
    expired
  ) {
    return null;
  }

  return {
    sessionId: row.session_id,
    userId: row.user_id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    canViewSecretsDirect: row.can_view_secrets_direct === 1,
    secretScope: row.secret_scope,
    offlineCachePolicy: row.offline_cache_policy,
    portfolioScope: row.portfolio_scope ?? 'ALL_CLIENTS',
    pairedDeviceId: row.paired_device_pk,
    deviceId: row.external_device_id,
    nodeRole: row.node_role,
    transportMode: row.transport_mode,
  };
}

export const extractBearerToken = (header: string | undefined): string | null =>
  header ? (/^Bearer\s+(.+)$/i.exec(header.trim())?.[1]?.trim() ?? null) : null;

/** Verifica sesion Bearer Ed25519 y opcionalmente rol permitido, respondiendo 401/403 automatico. */
export async function gateAuth(
  ctx: ServerRuntimeContext,
  req: FastifyRequest,
  reply: FastifyReply,
  allowedRoles?: readonly UserRole[],
): Promise<AuthenticatedActor | null> {
  const token = extractBearerToken(req.headers.authorization);
  const actor = authenticateToken(ctx.db, token, ctx.tlsIdentity.serverIdentityPubPem, ctx.now());
  if (!actor) {
    await reply.code(401).send({ error: 'UNAUTHORIZED', message: 'Sesion invalida o expirada.' });
    return null;
  }
  if (allowedRoles && !allowedRoles.includes(actor.role)) {
    await reply
      .code(403)
      .send({ error: 'FORBIDDEN_ROLE', message: `Rol ${actor.role} no autorizado.` });
    return null;
  }
  return actor;
}

export async function parseOr400<T>(
  schema: {
    safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: unknown };
  },
  raw: unknown,
  reply: FastifyReply,
): Promise<T | null> {
  const res = schema.safeParse(raw);
  if (res.success) return res.data;
  await reply.code(400).send({ error: 'VALIDATION_ERROR', issues: res.error });
  return null;
}

export function hasActiveClientAssignment(
  db: Database.Database,
  userId: string,
  clientId: string,
): boolean {
  const sql =
    'SELECT 1 AS ok FROM client_assignments WHERE client_id = ? AND user_id = ? AND is_active = 1 LIMIT 1';
  return Boolean(db.prepare(sql).get(clientId, userId));
}

export function isPortfolioScopedActor(actor: AuthenticatedActor): boolean {
  if (actor.role === 'ACCOUNTANT_WORKER') return actor.portfolioScope === 'ASSIGNED_ONLY';
  if (actor.role === 'TRUSTED_REMOTE_ADMIN') return actor.secretScope !== 'GLOBAL';
  return false;
}

/** Autoriza acceso a datos generales/metadatos de una empresa segun rol y asignacion (DOC-03 §5.1). */
export function canAccessClient(
  db: Database.Database,
  actor: AuthenticatedActor,
  clientId: string,
): boolean {
  if (actor.role === 'TECH_SUPPORT') return false;
  if (!isPortfolioScopedActor(actor)) return true;
  return hasActiveClientAssignment(db, actor.userId, clientId);
}

/** Autoriza descifrado y revelacion de credencial (directo por matriz RBAC o Pase Temporal APROBADO). */
export function canRevealVaultEntry(
  db: Database.Database,
  actor: AuthenticatedActor,
  clientId: string,
  vaultEntryId: string,
  nowIso: string,
): boolean {
  if (actor.role === 'TECH_SUPPORT') return false;
  const isAssignedClient = hasActiveClientAssignment(db, actor.userId, clientId);
  const directAllowed = canRevealSecretWithoutPass({
    role: actor.role,
    canViewSecretsDirect: actor.canViewSecretsDirect,
    secretScope: actor.secretScope,
    isAssignedClient,
    isSupervisedClient: actor.role === 'OPERATIONAL_ADMIN' ? true : isAssignedClient,
  });
  const nowMs = Date.parse(nowIso);
  const approvedPasses = db.prepare(ACTIVE_PASS_SQL).all(actor.userId, clientId, vaultEntryId) as {
    id: string;
    expires_at: string;
  }[];
  return (
    directAllowed ||
    approvedPasses.some((row) => {
      const expMs = Date.parse(row.expires_at);
      return Number.isFinite(expMs) && expMs > nowMs;
    })
  );
}
