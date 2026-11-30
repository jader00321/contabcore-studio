import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import {
  isPathStrictlyInsideRoot,
  isSafeUpdateInstallerFilename,
  parseLatestYml,
  type ParsedLatestYmlManifest,
} from '@contabcore/shared';
import { computeFileSha512Base64, verifyFileSha512 } from '../../server/crypto/file-digest';
import { createPinnedHttpsAgent, type PinnedTlsAgentConfig } from '../security/tls-pinning-agent';

export const HEALTHY_BOOT_WINDOW_MS = 30_000;
export const MAX_CANARY_BOOT_FAILURES = 2;

export type LanUpdaterErrorCode =
  | 'INVALID_LATEST_YML'
  | 'UPDATE_DOWNLOAD_FAILED'
  | 'UPDATE_SHA512_MISMATCH'
  | 'INVALID_TARGET_PATH';

export class LanUpdaterError extends Error {
  readonly code: LanUpdaterErrorCode;
  constructor(code: LanUpdaterErrorCode, message: string) {
    super(message);
    this.name = 'LanUpdaterError';
    this.code = code;
  }
}

export interface BootCanaryRecord {
  schemaVersion: 1;
  targetVersion: string;
  previousVersion: string;
  previousInstallerPath: string | null;
  status: 'PENDING_VERIFICATION' | 'HEALTHY' | 'ROLLBACK_TRIGGERED';
  consecutiveFailures: number;
  armedAt: string;
  lastAttemptMs: number | null;
  lastAttemptAt: string | null;
  healthyAt: string | null;
}

export interface BootCanaryRollbackContext {
  targetVersion: string;
  previousVersion: string;
  previousInstallerPath: string | null;
  consecutiveFailures: number;
}

export interface BootCanaryManagerOptions {
  canaryFilePath: string;
  nowProvider?: () => number;
  healthyWindowMs?: number;
  maxFailures?: number;
  onRollbackRequired?: (ctx: BootCanaryRollbackContext) => Promise<void> | void;
}

function compareSemver(a: string, b: string): number {
  const pa = a
    .split('-')[0]!
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const pb = b
    .split('-')[0]!
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function openPinnedGetStream(
  urlStr: string,
  agent: https.Agent | undefined,
  timeoutMs: number,
): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(urlStr);
    const isHttps = parsedUrl.protocol === 'https:';
    const isLoopback = parsedUrl.hostname === '127.0.0.1' || parsedUrl.hostname === 'localhost';
    if (!isHttps && !(parsedUrl.protocol === 'http:' && isLoopback)) {
      reject(
        new LanUpdaterError('UPDATE_DOWNLOAD_FAILED', 'Solo se permite HTTPS con TLS Pinning.'),
      );
      return;
    }
    const fail = (err: unknown) =>
      reject(
        err instanceof LanUpdaterError
          ? err
          : new LanUpdaterError(
              'UPDATE_DOWNLOAD_FAILED',
              String(err instanceof Error ? err.message : err),
            ),
      );
    const req = isHttps
      ? https.get(parsedUrl, { agent, timeout: timeoutMs })
      : http.get(parsedUrl, { timeout: timeoutMs });
    req.once('timeout', () =>
      req.destroy(new LanUpdaterError('UPDATE_DOWNLOAD_FAILED', `Timeout ${urlStr}`)),
    );
    req.once('error', fail);
    req.once('response', (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(
          new LanUpdaterError('UPDATE_DOWNLOAD_FAILED', `HTTP ${res.statusCode} en ${urlStr}`),
        );
        return;
      }
      resolve(res);
    });
  });
}

async function downloadStream(
  urlStr: string,
  agent: https.Agent | undefined,
  timeoutMs: number,
  destPath?: string,
): Promise<string> {
  const res = await openPinnedGetStream(urlStr, agent, timeoutMs);
  if (!destPath) {
    const chunks: Buffer[] = [];
    for await (const chunk of res) chunks.push(Buffer.from(chunk as Uint8Array));
    return Buffer.concat(chunks).toString('utf8');
  }
  await new Promise<void>((resolve, reject) => {
    const writer = fs.createWriteStream(destPath);
    writer.once('error', (err) =>
      reject(new LanUpdaterError('UPDATE_DOWNLOAD_FAILED', err.message)),
    );
    writer.once('finish', resolve);
    res.once('error', (err) => {
      writer.destroy();
      reject(new LanUpdaterError('UPDATE_DOWNLOAD_FAILED', err.message));
    });
    res.pipe(writer);
  });
  return '';
}

/** Descarga latest.yml + instalador LAN bajo TLS Pinning, valida SHA-512 y elimina temporales invalidos. */
export async function downloadAndVerifyLanUpdate(params: {
  baseUrl: string;
  targetDir: string;
  httpsAgent?: https.Agent;
  pinnedTlsConfig?: PinnedTlsAgentConfig;
  currentVersion?: string;
  timeoutMs?: number;
}): Promise<{
  status: 'DOWNLOADED' | 'UP_TO_DATE';
  version: string;
  fileName: string;
  installerPath: string | null;
  sha512: string;
}> {
  const timeoutMs = params.timeoutMs ?? 15_000;
  const baseUrl = params.baseUrl.replace(/\/+$/, '');
  const agent =
    params.httpsAgent ??
    (params.pinnedTlsConfig ? createPinnedHttpsAgent(params.pinnedTlsConfig) : undefined);

  const ymlText = await downloadStream(`${baseUrl}/updates/latest.yml`, agent, timeoutMs);
  let manifest: ParsedLatestYmlManifest;
  try {
    manifest = parseLatestYml(ymlText);
  } catch (err) {
    throw new LanUpdaterError(
      'INVALID_LATEST_YML',
      err instanceof Error ? err.message : 'Manifiesto latest.yml invalido.',
    );
  }

  if (params.currentVersion && compareSemver(manifest.version, params.currentVersion) <= 0) {
    return {
      status: 'UP_TO_DATE',
      version: manifest.version,
      fileName: manifest.path,
      installerPath: null,
      sha512: manifest.sha512,
    };
  }
  if (!isSafeUpdateInstallerFilename(manifest.path)) {
    throw new LanUpdaterError('INVALID_TARGET_PATH', `Nombre invalido: ${manifest.path}`);
  }

  const resolvedDir = path.resolve(params.targetDir);
  fs.mkdirSync(resolvedDir, { recursive: true });
  const finalPath = path.resolve(resolvedDir, manifest.path);
  const tempPath = path.resolve(resolvedDir, `${manifest.path}.download-${Date.now()}`);
  if (
    !isPathStrictlyInsideRoot(resolvedDir, finalPath) ||
    !isPathStrictlyInsideRoot(resolvedDir, tempPath)
  ) {
    throw new LanUpdaterError('INVALID_TARGET_PATH', 'Ruta destino fuera de targetDir.');
  }

  try {
    await downloadStream(
      `${baseUrl}/updates/${encodeURIComponent(manifest.path)}`,
      agent,
      timeoutMs,
      tempPath,
    );
    if (!(await verifyFileSha512(tempPath, manifest.sha512))) {
      const actual = await computeFileSha512Base64(tempPath);
      fs.rmSync(tempPath, { force: true });
      throw new LanUpdaterError(
        'UPDATE_SHA512_MISMATCH',
        `UPDATE_SHA512_MISMATCH: esperado=${manifest.sha512} actual=${actual}`,
      );
    }
    fs.rmSync(finalPath, { force: true });
    fs.renameSync(tempPath, finalPath);
    return {
      status: 'DOWNLOADED',
      version: manifest.version,
      fileName: manifest.path,
      installerPath: finalPath,
      sha512: manifest.sha512,
    };
  } catch (err) {
    fs.rmSync(tempPath, { force: true });
    throw err;
  }
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.rmSync(filePath, { force: true });
  fs.renameSync(tmpPath, filePath);
}

/** Gestiona boot_canary.json y dispara rollback tras 2 fallos consecutivos en menos de 30 s. */
export class BootCanaryManager {
  private readonly canaryFilePath: string;

  constructor(private readonly opts: BootCanaryManagerOptions) {
    this.canaryFilePath = path.resolve(opts.canaryFilePath);
  }

  private nowMs(): number {
    return (this.opts.nowProvider ?? Date.now)();
  }

  readState(): BootCanaryRecord | null {
    if (!fs.existsSync(this.canaryFilePath)) return null;
    try {
      return JSON.parse(fs.readFileSync(this.canaryFilePath, 'utf8')) as BootCanaryRecord;
    } catch {
      return null;
    }
  }

  armUpdateCandidate(input: {
    targetVersion: string;
    previousVersion: string;
    previousInstallerPath: string | null;
  }): BootCanaryRecord {
    const record: BootCanaryRecord = {
      schemaVersion: 1,
      ...input,
      status: 'PENDING_VERIFICATION',
      consecutiveFailures: 0,
      armedAt: new Date(this.nowMs()).toISOString(),
      lastAttemptMs: null,
      lastAttemptAt: null,
      healthyAt: null,
    };
    writeJsonAtomic(this.canaryFilePath, record);
    return record;
  }

  async recordStartupAttempt(): Promise<{
    status: BootCanaryRecord['status'] | 'NONE';
    rollbackTriggered: boolean;
    canary: BootCanaryRecord | null;
  }> {
    const canary = this.readState();
    if (!canary) return { status: 'NONE', rollbackTriggered: false, canary: null };
    if (canary.status !== 'PENDING_VERIFICATION') {
      return { status: canary.status, rollbackTriggered: false, canary };
    }

    const nowMs = this.nowMs();
    const healthyWindowMs = this.opts.healthyWindowMs ?? HEALTHY_BOOT_WINDOW_MS;
    const maxFailures = this.opts.maxFailures ?? MAX_CANARY_BOOT_FAILURES;
    if (canary.lastAttemptMs !== null) {
      const elapsed = Math.max(0, nowMs - canary.lastAttemptMs);
      canary.consecutiveFailures = elapsed < healthyWindowMs ? canary.consecutiveFailures + 1 : 0;
    }
    canary.lastAttemptMs = nowMs;
    canary.lastAttemptAt = new Date(nowMs).toISOString();

    if (canary.consecutiveFailures >= maxFailures) {
      canary.status = 'ROLLBACK_TRIGGERED';
      writeJsonAtomic(this.canaryFilePath, canary);
      await this.opts.onRollbackRequired?.({
        targetVersion: canary.targetVersion,
        previousVersion: canary.previousVersion,
        previousInstallerPath: canary.previousInstallerPath,
        consecutiveFailures: canary.consecutiveFailures,
      });
      return { status: 'ROLLBACK_TRIGGERED', rollbackTriggered: true, canary };
    }

    writeJsonAtomic(this.canaryFilePath, canary);
    return { status: 'PENDING_VERIFICATION', rollbackTriggered: false, canary };
  }

  markBootHealthy(): BootCanaryRecord | null {
    const canary = this.readState();
    if (!canary) return null;
    const healthy: BootCanaryRecord = {
      ...canary,
      status: 'HEALTHY',
      consecutiveFailures: 0,
      lastAttemptMs: null,
      healthyAt: new Date(this.nowMs()).toISOString(),
    };
    writeJsonAtomic(this.canaryFilePath, healthy);
    return healthy;
  }
}

/** Configura electron-updater en modo generic apuntando al endpoint LAN/Tailscale activo. */
export async function configureLanElectronUpdater(options: {
  serverBaseUrl: string;
  autoDownload?: boolean;
}): Promise<{ feedUrl: string; quitAndInstall: () => void }> {
  const { autoUpdater } = await import('electron-updater');
  const feedUrl = `${options.serverBaseUrl.replace(/\/+$/, '')}/updates`;
  autoUpdater.autoDownload = options.autoDownload ?? false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });
  return { feedUrl, quitAndInstall: () => autoUpdater.quitAndInstall(false, true) };
}

export { computeFileSha512Base64, parseLatestYml, verifyFileSha512 };
