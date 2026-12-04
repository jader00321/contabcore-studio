import crypto from 'node:crypto';
import type { RestoreCcbakMode, UserRole } from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { appendAuditEvent } from '../audit/audit-service';
import { runImmediateTransaction } from '../db/connection';
import type { BackupTriggerMode } from './ccbak-types';

export type BackupTargetType = 'LOCAL' | 'USB' | 'GOOGLE_DRIVE';
export type BackupHistoryStatus = 'EXITOSO' | 'FALLIDO' | 'VERIFICADO';

export const LocalBackupBodySchema = z
  .object({
    recoveryKey: z.string().min(16).optional(),
    reason: z.string().trim().min(1).max(60).optional(),
    triggerMode: z
      .enum(['AUTO_SCHEDULED', 'PRE_IMPORT', 'PRE_RESTORE', 'MANUAL_SUPERADMIN'])
      .optional(),
    superadminApprovalToken: z.string().min(10).optional(),
  })
  .default({});

export const HistoryQuerySchema = z.object({
  targetType: z.enum(['LOCAL', 'USB', 'GOOGLE_DRIVE']).optional(),
  status: z.enum(['EXITOSO', 'FALLIDO', 'VERIFICADO']).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const DriveAuthUrlBodySchema = z
  .object({
    redirectPort: z.number().int().min(1024).max(65535).optional(),
    state: z.string().min(8).optional(),
  })
  .default({});

export const DriveCallbackBodySchema = z.object({
  code: z.string().min(1),
  state: z.string().optional(),
  codeVerifier: z.string().optional(),
  redirectUri: z.string().url().optional(),
});

export const DriveUploadBodySchema = z
  .object({ ccbakPath: z.string().min(1).optional(), recoveryKey: z.string().min(16).optional() })
  .default({});

export const RestoreBackupBodySchema = z
  .object({
    ccbakPath: z.string().min(1),
    mode: z.enum(['RECOVERY_KEY', 'ADMIN_PASSWORD']).optional(),
    recoveryKey: z.string().min(1).optional(),
    adminUsername: z.string().trim().min(1).optional(),
    adminPassword: z.string().min(1).optional(),
    expectedSha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .optional(),
    targetDbPath: z.string().min(1).optional(),
    targetVmkDpapiPath: z.string().min(1).optional(),
    preRestoreBackupDir: z.string().min(1).optional(),
  })
  .superRefine((val, ctx) => {
    const mode: RestoreCcbakMode = val.mode ?? 'RECOVERY_KEY';
    if (mode === 'RECOVERY_KEY') {
      if (!val.recoveryKey?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['recoveryKey'],
          message: 'recoveryKey requerido para restaurar con Hoja de Resguardo.',
        });
      }
      return;
    }
    if (!val.adminUsername?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['adminUsername'],
        message: 'adminUsername requerido para restaurar con Contraseña Maestra.',
      });
    }
    if (!val.adminPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['adminPassword'],
        message: 'adminPassword requerido para restaurar con Contraseña Maestra.',
      });
    }
  });

export interface RecordBackupEventInput {
  targetType: BackupTargetType;
  fileName: string;
  destinationPathOrId: string;
  sizeBytes: number;
  sha256: string;
  status: BackupHistoryStatus;
  triggerMode: BackupTriggerMode;
  usbDeviceId?: string | null;
  triggeredBy?: string | null;
  actorRole?: UserRole | null;
  originDeviceId: string;
  errorMessage?: string | null;
  eventType: string;
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt?: string;
}

export interface BackupHistoryRow {
  id: string;
  target_type: BackupTargetType;
  file_name: string;
  destination_path_or_id: string;
  size_bytes: number;
  sha256: string;
  status: BackupHistoryStatus;
  trigger_mode: BackupTriggerMode;
  usb_device_id: string | null;
  triggered_by: string | null;
  origin_device_id: string;
  error_message: string | null;
  created_at: string;
}

const INSERT_BACKUP_HISTORY_SQL =
  'INSERT INTO backup_history (id, target_type, file_name, destination_path_or_id, size_bytes, sha256, status, trigger_mode, usb_device_id, triggered_by, origin_device_id, error_message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';

/** Registra atomicamente una entrada en backup_history y su asiento inmutable en audit_logs. */
export function recordBackupHistoryAndAudit(
  db: Database.Database,
  input: RecordBackupEventInput,
  options?: { recordAudit?: boolean; onInsideTransaction?: () => void },
): string {
  const id = crypto.randomUUID();
  const createdAt = input.createdAt ?? new Date().toISOString();
  runImmediateTransaction(db, () => {
    options?.onInsideTransaction?.();
    db.prepare(INSERT_BACKUP_HISTORY_SQL).run(
      id,
      input.targetType,
      input.fileName,
      input.destinationPathOrId,
      input.sizeBytes,
      input.sha256,
      input.status,
      input.triggerMode,
      input.usbDeviceId ?? null,
      input.triggeredBy ?? null,
      input.originDeviceId,
      input.errorMessage ?? null,
      createdAt,
    );
    if (options?.recordAudit !== false) {
      appendAuditEvent(db, {
        eventType: input.eventType,
        actorUserId: input.triggeredBy ?? null,
        actorRole: input.actorRole ?? null,
        deviceId: input.originDeviceId,
        entityType: 'backup_history',
        entityId: id,
        summary: input.summary,
        metadata: input.metadata,
        createdAt,
      });
    }
  });
  return id;
}

/** Mapea una fila de backup_history a objeto camelCase de API REST. */
export const mapBackupHistoryDto = (r: BackupHistoryRow) => ({
  id: r.id,
  targetType: r.target_type,
  fileName: r.file_name,
  destinationPathOrId: r.destination_path_or_id,
  sizeBytes: r.size_bytes,
  sha256: r.sha256,
  status: r.status,
  triggerMode: r.trigger_mode,
  usbDeviceId: r.usb_device_id,
  triggeredBy: r.triggered_by,
  originDeviceId: r.origin_device_id,
  errorMessage: r.error_message,
  createdAt: r.created_at,
});

/** Mapea una fila de authorized_usb_devices a DTO camelCase con isActive e isRevoked. */
export const mapUsbDeviceDto = (r: Record<string, unknown>) => ({
  id: r.id as string,
  hardwareSerial: r.hardware_serial as string,
  volumeSerial: r.volume_serial as string,
  label: r.label as string,
  authorizedBy: r.authorized_by as string,
  isActive: r.is_active === 1,
  isRevoked: r.is_active === 0,
  lastSyncAt: (r.last_sync_at as string | null) ?? null,
  createdAt: r.created_at as string,
  updatedAt: r.updated_at as string,
});

/** Consulta historial de respaldos con filtros opcionales por destino y estado. */
export function queryBackupHistory(
  db: Database.Database,
  filter?: {
    targetType?: BackupTargetType;
    status?: BackupHistoryStatus;
    limit?: number;
    offset?: number;
  },
): BackupHistoryRow[] {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filter?.targetType) {
    clauses.push('target_type = ?');
    params.push(filter.targetType);
  }
  if (filter?.status) {
    clauses.push('status = ?');
    params.push(filter.status);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = Math.min(Math.max(filter?.limit ?? 100, 1), 500);
  const offset = Math.max(filter?.offset ?? 0, 0);
  return db
    .prepare(`SELECT * FROM backup_history ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as BackupHistoryRow[];
}

/** Registra o reactiva una USB autorizada por serial fisico y de volumen y asienta auditoria. */
export function registerAuthorizedUsbDevice(
  db: Database.Database,
  input: {
    hardwareSerial: string;
    volumeSerial: string;
    label: string;
    actorUserId: string;
    actorRole: UserRole;
    deviceId: string;
    nowIso: string;
  },
) {
  const hw = input.hardwareSerial.trim().toUpperCase();
  const vol = input.volumeSerial.trim().toUpperCase();
  const existing = db
    .prepare(
      'SELECT id, is_active FROM authorized_usb_devices WHERE UPPER(TRIM(hardware_serial)) = ? AND UPPER(TRIM(volume_serial)) = ?',
    )
    .get(hw, vol) as { id: string; is_active: number } | undefined;
  if (existing && existing.is_active === 1) return { conflict: true as const };

  const usbId = existing?.id ?? crypto.randomUUID();
  runImmediateTransaction(db, () => {
    if (existing) {
      db.prepare(
        'UPDATE authorized_usb_devices SET label = ?, authorized_by = ?, is_active = 1, updated_at = ? WHERE id = ?',
      ).run(input.label, input.actorUserId, input.nowIso, usbId);
    } else {
      db.prepare(
        'INSERT INTO authorized_usb_devices (id, hardware_serial, volume_serial, label, authorized_by, is_active, last_sync_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, NULL, ?, ?)',
      ).run(usbId, hw, vol, input.label, input.actorUserId, input.nowIso, input.nowIso);
    }
    appendAuditEvent(db, {
      eventType: 'USB_DEVICE_AUTHORIZED',
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      deviceId: input.deviceId,
      entityType: 'authorized_usb_devices',
      entityId: usbId,
      summary: `USB autorizada registrada: ${input.label}`,
      metadata: { hardwareSerial: hw, volumeSerial: vol },
      createdAt: input.nowIso,
    });
  });
  const row = db.prepare('SELECT * FROM authorized_usb_devices WHERE id = ?').get(usbId) as Record<
    string,
    unknown
  >;
  return { conflict: false as const, device: mapUsbDeviceDto(row) };
}

/** Revoca una USB autorizada en SQLite e inserta asiento inmutable de auditoria. */
export function revokeAuthorizedUsbDevice(
  db: Database.Database,
  input: { id: string; actorUserId: string; actorRole: UserRole; deviceId: string; nowIso: string },
): boolean {
  const existing = db
    .prepare('SELECT id, label FROM authorized_usb_devices WHERE id = ?')
    .get(input.id) as { id: string; label: string } | undefined;
  if (!existing) return false;
  runImmediateTransaction(db, () => {
    db.prepare('UPDATE authorized_usb_devices SET is_active = 0, updated_at = ? WHERE id = ?').run(
      input.nowIso,
      input.id,
    );
    appendAuditEvent(db, {
      eventType: 'USB_DEVICE_REVOKED',
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      deviceId: input.deviceId,
      entityType: 'authorized_usb_devices',
      entityId: input.id,
      summary: `USB revocada: ${existing.label}`,
      metadata: { usbDeviceId: input.id },
      createdAt: input.nowIso,
    });
  });
  return true;
}
