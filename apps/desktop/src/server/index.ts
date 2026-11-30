import crypto from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { PortalsConfigManifest, TempPassDuration } from '@contabcore/shared';
import { Bonjour, type Service as BonjourService } from 'bonjour-service';
import fastify, { type FastifyInstance } from 'fastify';
import { Server as SocketIoServer } from 'socket.io';
import { authenticateToken, type ServerRuntimeContext } from './auth/auth-middleware';
import type { DpapiBackend } from '../main/security/dpapi-vmk-store';
import { GoogleDriveBackupClient, type DriveFetchLike } from './backups/google-drive-client';
import { generateRecoveryKey } from './crypto/recovery-key';
import {
  loadOrCreateServerTlsIdentity,
  signNetworkEndpoints,
  type SecretWrapAdapter,
  type ServerTlsIdentity,
} from './crypto/tls-identity';
import { wipeBuffer } from './crypto/vault-cipher';
import { closeDatabaseCleanly } from './db/connection';
import { initializeServerDatabase } from './db/migrator';
import { PilotOpenLicenseProvider } from './licensing/pilot-open-provider';
import { SocketHub } from './realtime/socket-hub';
import { registerAuthPairingRoutes } from './routes/auth-pairing.routes';
import { registerBackupsRoutes } from './routes/backups.routes';
import { registerClientsRoutes } from './routes/clients.routes';
import { registerImporterRoutes } from './routes/importer.routes';
import { registerPassesRoutes } from './routes/passes.routes';
import { registerPortalsDownloadsRoutes } from './routes/portals-downloads.routes';
import { registerStudioUsersRoutes } from './routes/studio-users.routes';
import { registerSyncRoutes } from './routes/sync.routes';
import { registerUpdatesRoutes } from './routes/updates.routes';
import { registerVaultBaseRoutes } from './routes/vault-base.routes';
import { TempPassService } from './vault/temp-pass-service';

export const DEFAULT_SERVER_PORT = 4820;

export interface EmbeddedServerOptions {
  dbPath: string;
  identityDir: string;
  migrationsDir?: string;
  backupDir?: string;
  updatesDir?: string;
  initialPortalsManifest?: PortalsConfigManifest | null;
  host?: string;
  port?: number;
  vmk?: Buffer;
  appVersion?: string;
  lanHostOverride?: string | null;
  tailscaleHostOverride?: string | null;
  extraSanIps?: readonly string[];
  secretWrapper?: SecretWrapAdapter;
  dpapiBackend?: DpapiBackend;
  backupRecoveryKey?: string;
  driveClient?: GoogleDriveBackupClient;
  driveFetchImpl?: DriveFetchLike;
  enableMdns?: boolean;
  nowProvider?: () => Date;
  tempPassDurationOverridesMs?: Partial<Record<TempPassDuration, number>>;
}

export interface EmbeddedServerStartResult {
  port: number;
  host: string;
  lanEndpoint: string | null;
  tailscaleEndpoint: string | null;
  pinnedCertSha256: string;
  certificatePem: string;
  serverIdentityPubPem: string;
}

export interface EmbeddedServerHandle {
  readonly app: FastifyInstance;
  readonly io: SocketIoServer;
  readonly socketHub: SocketHub;
  readonly tempPassService: TempPassService;
  readonly db: Awaited<ReturnType<typeof initializeServerDatabase>>['db'];
  readonly tlsIdentity: ServerTlsIdentity;
  start: () => Promise<EmbeddedServerStartResult>;
  stop: () => Promise<void>;
}

function detectFirstIpv4(predicate: (ip: string) => boolean): string | null {
  const ifaces = os.networkInterfaces();
  for (const addrs of Object.values(ifaces)) {
    for (const addr of addrs ?? []) {
      if (
        addr.family === 'IPv4' &&
        !addr.internal &&
        net.isIPv4(addr.address) &&
        predicate(addr.address)
      ) {
        return addr.address;
      }
    }
  }
  return null;
}

function isTailscaleCgnatIp(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  return parts[0] === 100 && (parts[1] ?? 0) >= 64 && (parts[1] ?? 0) <= 127;
}

/** Construye la instancia testable del servidor HTTPS embebido (Fastify + Socket.IO + SQLite WAL). */
export async function createEmbeddedServer(
  options: EmbeddedServerOptions,
): Promise<EmbeddedServerHandle> {
  const nowProvider = options.nowProvider ?? (() => new Date());
  const nowIso = nowProvider().toISOString();
  const dbInit = await initializeServerDatabase({
    dbPath: options.dbPath,
    migrationsDir: options.migrationsDir,
    backupDir: options.backupDir,
    nowIso,
  });
  const db = dbInit.db;
  const vmkCopy = options.vmk ? Buffer.from(options.vmk) : crypto.randomBytes(32);

  try {
    const tlsIdentity = loadOrCreateServerTlsIdentity(options.identityDir, {
      extraSanIps: options.extraSanIps,
      secretWrapper: options.secretWrapper,
    });
    const licenseProvider = new PilotOpenLicenseProvider(db);
    const appVersion = options.appVersion ?? '0.1.0';
    const host = options.host ?? '127.0.0.1';
    const requestedPort = options.port ?? DEFAULT_SERVER_PORT;

    const app = fastify({
      https: { key: tlsIdentity.tlsKeyPem, cert: tlsIdentity.tlsCertPem },
      bodyLimit: 32 * 1024 * 1024,
      logger: false,
    });

    const io = new SocketIoServer(app.server, { cors: { origin: false } });
    const socketHub = new SocketHub(io);
    const tempPassService = new TempPassService(db, socketHub, {
      nowProvider,
      durationMsOverrides: options.tempPassDurationOverridesMs,
    });
    let boundPort = requestedPort;
    let isStopping = false;
    let bonjour: Bonjour | null = null;
    let mdnsService: BonjourService | null = null;
    let stopPromise: Promise<void> | null = null;

    const resolveLanHost = (): string | null => {
      if (options.lanHostOverride !== undefined) return options.lanHostOverride;
      if (host !== '0.0.0.0' && host !== '::') return host;
      return detectFirstIpv4((ip) => !isTailscaleCgnatIp(ip)) ?? '127.0.0.1';
    };

    const resolveTailscaleHost = (): string | null => {
      if (options.tailscaleHostOverride !== undefined) return options.tailscaleHostOverride;
      return detectFirstIpv4(isTailscaleCgnatIp);
    };

    const getEndpoints = () => {
      const lanH = resolveLanHost();
      const tsH = resolveTailscaleHost();
      const lanEndpoint = lanH ? `https://${lanH}:${boundPort}` : null;
      const tailscaleEndpoint = tsH ? `https://${tsH}:${boundPort}` : null;
      return signNetworkEndpoints(
        lanEndpoint,
        tailscaleEndpoint,
        tlsIdentity.serverIdentityPrivPem,
        nowProvider().toISOString(),
      );
    };

    let activePortalsManifest: PortalsConfigManifest | null =
      options.initialPortalsManifest ?? null;
    const backupDir =
      options.backupDir ??
      (options.dbPath !== ':memory:'
        ? path.join(path.dirname(options.dbPath), 'backups')
        : undefined);
    const serverRecoveryKey = options.backupRecoveryKey ?? generateRecoveryKey();
    const driveClient =
      options.driveClient ??
      new GoogleDriveBackupClient({
        db,
        vmk: vmkCopy,
        tokenStorePath: path.join(options.identityDir, 'drive-oauth-tokens.enc.json'),
        fetchImpl: options.driveFetchImpl,
        now: nowProvider,
      });

    const ctx: ServerRuntimeContext = {
      db,
      vmk: vmkCopy,
      tlsIdentity,
      licenseProvider,
      appVersion,
      backupDir,
      updatesDir:
        options.updatesDir ??
        (options.dbPath !== ':memory:'
          ? path.join(path.dirname(options.dbPath), 'updates')
          : undefined),
      dpapiBackend: options.dpapiBackend,
      getBackupRecoveryKey: () => serverRecoveryKey,
      driveClient,
      io,
      socketHub,
      expireDuePasses: () => tempPassService.expireDuePasses(),
      getActivePortalsManifest: () => activePortalsManifest,
      setActivePortalsManifest: (manifest) => {
        activePortalsManifest = manifest;
      },
      getEndpoints,
      now: nowProvider,
      isShuttingDown: () => isStopping,
    };

    app.addHook('onRequest', async (req, reply) => {
      if (isStopping && req.method !== 'GET' && req.method !== 'HEAD') {
        return reply.code(503).send({ error: 'SERVER_STOPPING', message: 'Servidor apagandose.' });
      }
      return undefined;
    });

    app.setErrorHandler((err, _req, reply) => {
      const statusCode =
        typeof (err as { statusCode?: unknown }).statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
      return reply.code(statusCode).send({
        error: statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR',
        message: statusCode >= 500 ? 'Error interno del servidor.' : 'Solicitud invalida.',
      });
    });

    socketHub.attachConnectionHandlers((rawToken) =>
      authenticateToken(db, rawToken, tlsIdentity.serverIdentityPubPem, nowProvider()),
    );

    for (const register of [
      registerAuthPairingRoutes,
      registerStudioUsersRoutes,
      registerClientsRoutes,
      registerVaultBaseRoutes,
      (instance: FastifyInstance, c: ServerRuntimeContext) =>
        registerPassesRoutes(instance, c, tempPassService),
      registerImporterRoutes,
      registerPortalsDownloadsRoutes,
      registerUpdatesRoutes,
      registerSyncRoutes,
      registerBackupsRoutes,
    ]) {
      await app.register(async (instance) => register(instance, ctx));
    }

    const start = async (): Promise<EmbeddedServerStartResult> => {
      tempPassService.rehydrateActiveTimers();
      await app.listen({ host, port: requestedPort });
      const addr = app.server.address() as AddressInfo | null;
      if (addr && typeof addr.port === 'number') boundPort = addr.port;

      if (options.enableMdns !== false) {
        bonjour = new Bonjour({}, () => {
          // Fallos pasivos mDNS no bloquean arranque HTTP/TLS local
        });
        mdnsService = bonjour.publish({
          name: `ContabCore-${boundPort}`,
          type: 'contabcore',
          protocol: 'tcp',
          port: boundPort,
          txt: {
            version: appVersion,
            certSha256Prefix: tlsIdentity.pinnedCertSha256.slice(0, 16),
          },
        });
        mdnsService.on('error', () => {
          // Ignorar errores de interfaz UDP en nodos aislados
        });
      }

      const signed = getEndpoints();
      return {
        port: boundPort,
        host,
        lanEndpoint: signed.lanEndpoint,
        tailscaleEndpoint: signed.tailscaleEndpoint,
        pinnedCertSha256: tlsIdentity.pinnedCertSha256,
        certificatePem: tlsIdentity.tlsCertPem,
        serverIdentityPubPem: tlsIdentity.serverIdentityPubPem,
      };
    };

    const stop = async (): Promise<void> => {
      if (stopPromise) return stopPromise;
      stopPromise = (async () => {
        isStopping = true;
        tempPassService.dispose();
        try {
          socketHub.emitServerStopping(nowProvider().toISOString());
          if (bonjour) {
            await new Promise<void>((resolve) => {
              const timer = setTimeout(resolve, 400);
              bonjour?.unpublishAll(() => {
                bonjour?.destroy(() => {
                  clearTimeout(timer);
                  resolve();
                });
              });
            });
            bonjour = null;
            mdnsService = null;
          }
          await Promise.race([
            Promise.all([new Promise<void>((resolve) => io.close(() => resolve())), app.close()]),
            new Promise<void>((resolve) => setTimeout(resolve, 4500)),
          ]);
        } finally {
          closeDatabaseCleanly(db);
          wipeBuffer(vmkCopy);
        }
      })();
      return stopPromise;
    };

    return { app, io, socketHub, tempPassService, db, tlsIdentity, start, stop };
  } catch (err) {
    closeDatabaseCleanly(db);
    wipeBuffer(vmkCopy);
    throw err;
  }
}

interface UtilityParentPortLike {
  on: (event: 'message', listener: (evt: { data?: unknown }) => void) => void;
  postMessage: (message: unknown) => void;
}

/** Punto de entrada silencioso para Electron UtilityProcess recibiendo VMK por MessagePort. */
export function startUtilityProcessBootstrap(): void {
  const parentPort = (process as unknown as { parentPort?: UtilityParentPortLike }).parentPort;
  if (!parentPort) return;

  let serverHandle: EmbeddedServerHandle | null = null;
  const shutdown = async () => {
    if (serverHandle) await serverHandle.stop();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());

  parentPort.on('message', (evt) => {
    const msg = evt.data as
      | { type: 'bootstrap:vmk'; vmk?: Uint8Array; config?: Omit<EmbeddedServerOptions, 'vmk'> }
      | { type: 'system:stop' }
      | undefined;
    if (!msg) return;
    if (msg.type === 'system:stop') {
      void shutdown();
      return;
    }
    if (msg.type === 'bootstrap:vmk' && msg.vmk && msg.config) {
      const vmkBuf = Buffer.from(msg.vmk);
      msg.vmk.fill(0);
      parentPort.postMessage({ type: 'bootstrap:ack' });
      void createEmbeddedServer({ ...msg.config, vmk: vmkBuf })
        .then(async (handle) => {
          serverHandle = handle;
          const started = await handle.start();
          parentPort.postMessage({ type: 'server:ready', ...started });
        })
        .catch(() => {
          wipeBuffer(vmkBuf);
          process.exit(1);
        })
        .finally(() => wipeBuffer(vmkBuf));
    }
  });
}

if (process.env.CONTABCORE_SERVER_UTILITY === '1') {
  startUtilityProcessBootstrap();
}
