import crypto from 'node:crypto';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type {
  ILicenseManager,
  PortalsConfigManifest,
  ServerStatusResponse,
  TempPassDuration,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { Bonjour, type Service as BonjourService } from 'bonjour-service';
import type { FastifyInstance } from 'fastify';
import fastify from 'fastify';
import { Server as SocketIoServer } from 'socket.io';
import { authenticateToken, type ServerRuntimeContext } from './auth/auth-middleware';
import { ensureVmkRecoveryWrapFile } from './crypto/recovery-wrap-store';
import {
  loadWrappedRecoveryKey,
  saveWrappedRecoveryKey,
  type DpapiBackend,
} from '../main/security/dpapi-vmk-store';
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
import { createLicenseProvider } from './licensing/provider-factory';
import { PresenceTracker } from './realtime/presence-tracker';
import { SocketHub } from './realtime/socket-hub';
import {
  buildLiveServerStatusSnapshot,
  detectFirstIpv4,
  isTailscaleCgnatIp,
} from './routes/network-status-helpers';
import { registerAllServerRoutes } from './routes/register-routes';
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
  licenseManager?: ILicenseManager;
  licenseManagerFactory?: (db: Database.Database) => ILicenseManager;
  licenseMode?: string;
  vendorPublicKeySpkiPem?: string | crypto.KeyObject;
  keysDir?: string;
  hardwareFingerprint?: string;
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
  readonly presenceTracker: PresenceTracker;
  readonly tempPassService: TempPassService;
  readonly licenseManager: ILicenseManager;
  readonly db: Awaited<ReturnType<typeof initializeServerDatabase>>['db'];
  readonly tlsIdentity: ServerTlsIdentity;
  getLiveNetworkStatus: () => ServerStatusResponse;
  start: () => Promise<EmbeddedServerStartResult>;
  stop: () => Promise<void>;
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
    const licenseManager =
      options.licenseManager ??
      options.licenseManagerFactory?.(db) ??
      createLicenseProvider({
        db,
        licenseMode: options.licenseMode,
        vendorPublicKeySpkiPem: options.vendorPublicKeySpkiPem,
        nowProvider,
        keysDir: options.keysDir,
        dpapiBackend: options.dpapiBackend,
        hardwareFingerprint: options.hardwareFingerprint,
      });
    const appVersion = options.appVersion ?? '0.1.0';
    const host = options.host ?? '127.0.0.1';
    const requestedPort = options.port ?? DEFAULT_SERVER_PORT;

    const app = fastify({
      https: { key: tlsIdentity.tlsKeyPem, cert: tlsIdentity.tlsCertPem },
      bodyLimit: 40 * 1024 * 1024,
      logger: false,
    });

    const io = new SocketIoServer(app.server, { cors: { origin: false } });
    const presenceTracker = new PresenceTracker();
    const socketHub = new SocketHub(io, presenceTracker, nowProvider);
    const tempPassService = new TempPassService(db, socketHub, {
      nowProvider,
      durationMsOverrides: options.tempPassDurationOverridesMs,
    });
    let boundPort = requestedPort;
    let isStarted = false;
    let isStopping = false;
    let bonjour: Bonjour | null = null;
    let mdnsService: BonjourService | null = null;
    let stopPromise: Promise<void> | null = null;

    const resolveHost = (override: string | null | undefined, pred: (ip: string) => boolean) =>
      override !== undefined ? override : detectFirstIpv4(pred);
    const getEndpoints = () => {
      const lanH =
        options.lanHostOverride !== undefined
          ? options.lanHostOverride
          : host !== '0.0.0.0' && host !== '::'
            ? host
            : (detectFirstIpv4((ip) => !isTailscaleCgnatIp(ip)) ?? '127.0.0.1');
      const tsH = resolveHost(options.tailscaleHostOverride, isTailscaleCgnatIp);
      return signNetworkEndpoints(
        lanH ? `https://${lanH}:${boundPort}` : null,
        tsH ? `https://${tsH}:${boundPort}` : null,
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
    const recoveryKeyPath = options.keysDir
      ? path.join(options.keysDir, 'recovery_key.dpapi')
      : null;
    const canUseDpapiRecovery = Boolean(
      recoveryKeyPath && options.dpapiBackend?.isEncryptionAvailable(),
    );
    let serverRecoveryKey = options.backupRecoveryKey;
    if (!serverRecoveryKey && canUseDpapiRecovery && recoveryKeyPath && options.dpapiBackend) {
      serverRecoveryKey =
        loadWrappedRecoveryKey(recoveryKeyPath, options.dpapiBackend) ?? undefined;
    }
    const generatedFallback = !serverRecoveryKey;
    serverRecoveryKey ??= generateRecoveryKey();
    if (
      canUseDpapiRecovery &&
      recoveryKeyPath &&
      options.dpapiBackend &&
      (options.backupRecoveryKey || generatedFallback)
    ) {
      saveWrappedRecoveryKey(recoveryKeyPath, serverRecoveryKey, options.dpapiBackend);
    }
    if (options.keysDir && serverRecoveryKey) {
      ensureVmkRecoveryWrapFile(options.keysDir, vmkCopy, serverRecoveryKey);
    }
    const getLiveNetworkStatus = (): ServerStatusResponse =>
      buildLiveServerStatusSnapshot({
        db,
        serverState: isStopping || !isStarted ? 'STOPPED' : 'RUNNING',
        port: boundPort,
        connectedClientsCount: socketHub.getConnectedDevicesCount(),
        lanHostOverride: options.lanHostOverride,
        tailscaleHostOverride: options.tailscaleHostOverride,
      });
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
      dbPath: options.dbPath,
      vmk: vmkCopy,
      keysDir: options.keysDir,
      tlsIdentity,
      licenseProvider: licenseManager,
      licenseManager,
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
      presenceTracker,
      expireDuePasses: () => tempPassService.expireDuePasses(),
      getActivePortalsManifest: () => activePortalsManifest,
      setActivePortalsManifest: (manifest) => {
        activePortalsManifest = manifest;
      },
      getEndpoints,
      getLiveNetworkStatus,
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

    await registerAllServerRoutes(app, ctx, tempPassService);

    const start = async (): Promise<EmbeddedServerStartResult> => {
      licenseManager.getStatus();
      tempPassService.rehydrateActiveTimers();
      await app.listen({ host, port: requestedPort });
      isStarted = true;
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
        isStarted = false;
        isStopping = true;
        tempPassService.dispose();
        presenceTracker.clear();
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

    return {
      app,
      io,
      socketHub,
      presenceTracker,
      tempPassService,
      licenseManager,
      db,
      tlsIdentity,
      getLiveNetworkStatus,
      start,
      stop,
    };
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
