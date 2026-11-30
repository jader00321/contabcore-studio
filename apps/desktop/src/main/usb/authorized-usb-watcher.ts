import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { recordBackupHistoryAndAudit } from '../../server/backups/backup-history-repo';
import {
  computeFileSha256Hex,
  findLatestCcbakFile,
  inspectCcbakHeader,
  pruneLocalCcbakBackups,
  verifyCcbakSha256,
} from '../../server/backups/ccbak-packager';
import type { SocketHub } from '../../server/realtime/socket-hub';
import {
  WindowsUsbVolumeProvider,
  type RemovableUsbVolume,
  type UsbVolumeProvider,
} from './usb-volume-provider';

export * from './usb-volume-provider';

export const DEFAULT_USB_BACKUP_FOLDER = 'ContabCore_Backups';
export const DEFAULT_USB_RETENTION_COUNT = 30;
const DEFAULT_POLL_INTERVAL_MS = 5000;

export interface UsbSyncStartedPayload {
  usbDeviceId: string;
  label: string;
  mountPath: string;
  fileName: string;
}

export interface UsbSyncCompletedPayload {
  usbDeviceId: string;
  label: string;
  mountPath: string;
  destinationPath: string;
  fileName: string;
  sha256: string;
  sizeBytes: number;
  historyId: string;
}

export interface UsbSyncFailedPayload {
  usbDeviceId: string;
  label: string;
  mountPath: string;
  reason: string;
}

export type UsbSyncOutcome =
  | {
      synced: true;
      usbDeviceId: string;
      destinationPath: string;
      sha256: string;
      sizeBytes: number;
      historyId: string;
    }
  | {
      synced: false;
      reason:
        | 'INVALID_SERIALS'
        | 'UNAUTHORIZED_USB'
        | 'REVOKED_USB'
        | 'NO_BACKUP_AVAILABLE'
        | 'SYNC_FAILED';
      error?: string;
    };

export interface AuthorizedUsbWatcherOptions {
  db: Database.Database;
  backupDir?: string;
  getLatestCcbakPath?: () => Promise<string | null> | string | null;
  volumeProvider?: UsbVolumeProvider;
  socketHub?: Pick<SocketHub, 'emitUsbSyncStarted' | 'emitUsbSyncCompleted' | 'emitUsbSyncFailed'>;
  originDeviceId?: string;
  retentionCount?: number;
  pollIntervalMs?: number;
  now?: () => Date;
  writeCopyFn?: (sourcePath: string, tempDestPath: string) => Promise<void> | void;
  onSyncStarted?: (payload: UsbSyncStartedPayload) => void;
  onSyncCompleted?: (payload: UsbSyncCompletedPayload) => void;
  onSyncFailed?: (payload: UsbSyncFailedPayload) => void;
}

const normalizeSerial = (value: string): string => value.trim().toUpperCase();

/** Observador en segundo plano de USB autorizadas (copia atomica .tmp -> .ccbak y verificacion SHA-256). */
export class AuthorizedUsbWatcher {
  private readonly volumeProvider: UsbVolumeProvider;
  private readonly knownActiveKeys = new Set<string>();
  private readonly inFlightKeys = new Set<string>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;

  constructor(private readonly options: AuthorizedUsbWatcherOptions) {
    this.volumeProvider = options.volumeProvider ?? new WindowsUsbVolumeProvider();
  }

  /** Inicia sondeo acotado de unidades removibles sin mostrar consolas ni requerir admin. */
  start(): void {
    if (this.disposed || this.pollTimer) return;
    const intervalMs = Math.max(250, this.options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS);
    this.pollTimer = setInterval(() => void this.pollOnce(), intervalMs);
    this.pollTimer.unref?.();
  }

  /** Detiene el temporizador de sondeo manteniendo el estado limpio. */
  stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  /** Libera recursos del watcher de forma idempotente. */
  dispose(): void {
    this.disposed = true;
    this.stop();
    this.knownActiveKeys.clear();
    this.inFlightKeys.clear();
  }

  /** Ejecuta un ciclo unico de deteccion y sincronizacion de volumenes recien montados. */
  async pollOnce(): Promise<UsbSyncOutcome[]> {
    if (this.disposed) return [];
    const mounted = await this.volumeProvider.listMountedRemovableVolumes();
    const presentKeys = new Set<string>();
    const outcomes: UsbSyncOutcome[] = [];
    for (const volume of mounted) {
      const key = `${normalizeSerial(volume.hardwareSerial)}|${normalizeSerial(volume.volumeSerial)}`;
      presentKeys.add(key);
      if (this.knownActiveKeys.has(key) || this.inFlightKeys.has(key)) continue;
      this.knownActiveKeys.add(key);
      outcomes.push(await this.handleVolumeMounted(volume));
    }
    for (const existing of [...this.knownActiveKeys]) {
      if (!presentKeys.has(existing)) this.knownActiveKeys.delete(existing);
    }
    return outcomes;
  }

  private findAuthorizedDevice(hw: string, vol: string) {
    return this.options.db
      .prepare(
        'SELECT id, label, is_active FROM authorized_usb_devices WHERE UPPER(TRIM(hardware_serial)) = ? AND UPPER(TRIM(volume_serial)) = ? LIMIT 1',
      )
      .get(hw, vol) as { id: string; label: string; is_active: number } | undefined;
  }

  private async resolveSourceCcbakPath(): Promise<string | null> {
    if (this.options.getLatestCcbakPath) return await this.options.getLatestCcbakPath();
    return this.options.backupDir ? findLatestCcbakFile(this.options.backupDir) : null;
  }

  /** Evalua autorizacion estricta en SQLite y sincroniza atomicamente el ultimo .ccbak con verificacion SHA-256. */
  async handleVolumeMounted(volume: RemovableUsbVolume): Promise<UsbSyncOutcome> {
    const hw = normalizeSerial(volume.hardwareSerial);
    const vol = normalizeSerial(volume.volumeSerial);
    if (!hw || !vol || !volume.mountPath.trim())
      return { synced: false, reason: 'INVALID_SERIALS' };
    const row = this.findAuthorizedDevice(hw, vol);
    if (!row) return { synced: false, reason: 'UNAUTHORIZED_USB' };
    if (row.is_active !== 1) return { synced: false, reason: 'REVOKED_USB' };

    const key = `${hw}|${vol}`;
    this.inFlightKeys.add(key);
    let tempDest: string | null = null;
    let finalDest: string | null = null;
    const originDeviceId = this.options.originDeviceId ?? 'SERVER_MAIN';

    try {
      const sourcePath = await this.resolveSourceCcbakPath();
      if (!sourcePath || !fs.existsSync(sourcePath))
        return { synced: false, reason: 'NO_BACKUP_AVAILABLE' };
      inspectCcbakHeader(sourcePath);
      const sha256 = computeFileSha256Hex(sourcePath);
      const fileName = path.basename(sourcePath);

      this.options.onSyncStarted?.({
        usbDeviceId: row.id,
        label: row.label,
        mountPath: volume.mountPath,
        fileName,
      });
      this.options.socketHub?.emitUsbSyncStarted({
        usbDeviceId: row.id,
        label: row.label,
        fileName,
      });

      const usbDir = path.join(path.resolve(volume.mountPath), DEFAULT_USB_BACKUP_FOLDER);
      fs.mkdirSync(usbDir, { recursive: true });
      tempDest = path.join(usbDir, `${fileName}.${crypto.randomUUID()}.tmp`);
      finalDest = path.join(usbDir, fileName);

      if (this.options.writeCopyFn) await this.options.writeCopyFn(sourcePath, tempDest);
      else fs.copyFileSync(sourcePath, tempDest);
      fs.renameSync(tempDest, finalDest);
      tempDest = null;

      if (!verifyCcbakSha256(finalDest, sha256)) {
        fs.rmSync(finalDest, { force: true });
        throw new Error('USB_SHA256_MISMATCH: discrepancia SHA-256 al re-leer desde USB.');
      }
      inspectCcbakHeader(finalDest);

      const sizeBytes = fs.statSync(finalDest).size;
      pruneLocalCcbakBackups(usbDir, this.options.retentionCount ?? DEFAULT_USB_RETENTION_COUNT);
      const nowIso = (this.options.now?.() ?? new Date()).toISOString();
      const historyId = recordBackupHistoryAndAudit(
        this.options.db,
        {
          targetType: 'USB',
          fileName,
          destinationPathOrId: finalDest,
          sizeBytes,
          sha256,
          status: 'VERIFICADO',
          triggerMode: 'AUTO_USB_INSERT',
          usbDeviceId: row.id,
          originDeviceId,
          eventType: 'BACKUP_USB_VERIFIED',
          summary: `Respaldo USB verificado por SHA-256 en ${row.label}: ${fileName}`,
          metadata: { usbDeviceId: row.id, label: row.label, fileName, sha256, sizeBytes },
          createdAt: nowIso,
        },
        {
          onInsideTransaction: () => {
            this.options.db
              .prepare(
                'UPDATE authorized_usb_devices SET last_sync_at = ?, updated_at = ? WHERE id = ?',
              )
              .run(nowIso, nowIso, row.id);
          },
        },
      );

      this.options.onSyncCompleted?.({
        usbDeviceId: row.id,
        label: row.label,
        mountPath: volume.mountPath,
        destinationPath: finalDest,
        fileName,
        sha256,
        sizeBytes,
        historyId,
      });
      this.options.socketHub?.emitUsbSyncCompleted({
        usbDeviceId: row.id,
        label: row.label,
        fileName,
        sha256,
        sizeBytes,
      });
      return {
        synced: true,
        usbDeviceId: row.id,
        destinationPath: finalDest,
        sha256,
        sizeBytes,
        historyId,
      };
    } catch (err) {
      if (tempDest && fs.existsSync(tempDest)) fs.rmSync(tempDest, { force: true });
      if (finalDest && fs.existsSync(finalDest)) fs.rmSync(finalDest, { force: true });
      const msg = err instanceof Error ? err.message : String(err);
      const nowIso = (this.options.now?.() ?? new Date()).toISOString();
      try {
        recordBackupHistoryAndAudit(this.options.db, {
          targetType: 'USB',
          fileName: 'usb-sync-failed.ccbak',
          destinationPathOrId: finalDest ?? volume.mountPath,
          sizeBytes: 0,
          sha256: '0'.repeat(64),
          status: 'FALLIDO',
          triggerMode: 'AUTO_USB_INSERT',
          usbDeviceId: row.id,
          originDeviceId,
          errorMessage: msg.slice(0, 240),
          eventType: 'BACKUP_USB_FAILED',
          summary: `Fallo sincronizacion USB (${row.label}): ${msg.slice(0, 140)}`,
          metadata: { usbDeviceId: row.id, label: row.label, error: msg },
          createdAt: nowIso,
        });
      } catch {
        /* ignorar si la BD ya fue cerrada */
      }
      this.options.onSyncFailed?.({
        usbDeviceId: row.id,
        label: row.label,
        mountPath: volume.mountPath,
        reason: msg,
      });
      this.options.socketHub?.emitUsbSyncFailed({
        usbDeviceId: row.id,
        label: row.label,
        reason: msg,
      });
      return { synced: false, reason: 'SYNC_FAILED', error: msg };
    } finally {
      this.inFlightKeys.delete(key);
    }
  }
}
