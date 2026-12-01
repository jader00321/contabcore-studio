import { z } from 'zod';
import { TEMP_PASS_DURATIONS } from '../security/roles-matrix';

export const RealtimeEventPayloadsSchema = z.discriminatedUnion('event', [
  z.object({
    event: z.literal('presence:join'),
    clientId: z.string().uuid(),
    portalCode: z.string().min(2),
    userId: z.string().uuid(),
    userFullName: z.string().min(1),
  }),
  z.object({
    event: z.literal('presence:leave'),
    clientId: z.string().uuid(),
    portalCode: z.string().min(2),
    userId: z.string().uuid(),
  }),
  z.object({
    event: z.literal('presence:collision_warn'),
    clientId: z.string().uuid(),
    portalCode: z.string().min(2),
    activeUserFullName: z.string().min(1),
    activeUserId: z.string().uuid().optional(),
    incomingUserId: z.string().uuid().optional(),
    incomingUserFullName: z.string().min(1).optional(),
    startedAt: z.string().datetime({ offset: true }),
  }),
  z.object({
    event: z.literal('pass:requested'),
    passId: z.string().uuid(),
    workerUserId: z.string().uuid(),
    clientId: z.string().uuid(),
    durationPreset: z.enum(TEMP_PASS_DURATIONS),
  }),
  z.object({
    event: z.literal('pass:resolved'),
    passId: z.string().uuid(),
    status: z.enum(['APROBADO', 'RECHAZADO']),
    expiresAt: z.string().datetime({ offset: true }).nullable(),
  }),
  z.object({
    event: z.literal('pass:revoked'),
    passId: z.string().uuid(),
    reason: z.enum(['MANUAL_REVOCATION', 'EXPIRED']),
  }),
  z.object({
    event: z.literal('finding:created'),
    findingId: z.string().uuid(),
    clientId: z.string().uuid(),
    severity: z.enum(['BAJA', 'MEDIA', 'ALTA', 'CRITICA']),
  }),
  z.object({
    event: z.literal('finding:escalated'),
    findingId: z.string().uuid(),
    clientId: z.string().uuid(),
    escalatedByUserId: z.string().uuid(),
  }),
  z.object({
    event: z.literal('finding:updated'),
    findingId: z.string().uuid(),
    clientId: z.string().uuid(),
    status: z.enum(['ABIERTO', 'EN_TRIAJE_CONTADOR', 'ESCALADO_JEFE', 'RESUELTO', 'CERRADO']),
    updatedByUserId: z.string().uuid(),
  }),
  z.object({
    event: z.literal('order:issued'),
    orderId: z.string().uuid(),
    assignedToUserId: z.string().uuid(),
    priority: z.enum(['NORMAL', 'URGENTE', 'CRITICA']),
  }),
  z.object({
    event: z.literal('order:acked'),
    orderId: z.string().uuid(),
    ackedByUserId: z.string().uuid(),
  }),
  z.object({
    event: z.literal('order:updated'),
    orderId: z.string().uuid(),
    assignedToUserId: z.string().uuid(),
    status: z.enum(['EMITIDA', 'LEIDA', 'EN_PROGRESO', 'COMPLETADA', 'CANCELADA']),
    updatedByUserId: z.string().uuid(),
  }),
  z.object({
    event: z.literal('backup:usb_detected'),
    usbDeviceId: z.string().uuid(),
    label: z.string().min(1),
  }),
  z.object({
    event: z.literal('backup:usb_done'),
    usbDeviceId: z.string().uuid(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/i),
    success: z.boolean(),
  }),
  z.object({
    event: z.literal('backup:usb_sync_started'),
    usbDeviceId: z.string().uuid(),
    label: z.string().min(1),
    fileName: z.string().min(1),
  }),
  z.object({
    event: z.literal('backup:usb_sync_completed'),
    usbDeviceId: z.string().uuid(),
    label: z.string().min(1),
    fileName: z.string().min(1),
    sha256: z.string().regex(/^[a-f0-9]{64}$/i),
    sizeBytes: z.number().int().min(0),
  }),
  z.object({
    event: z.literal('backup:usb_sync_failed'),
    usbDeviceId: z.string().uuid(),
    label: z.string().min(1),
    reason: z.string().min(1),
  }),
  z.object({
    event: z.literal('portals:config_updated'),
    configVersion: z.string().min(3),
  }),
  z.object({
    event: z.literal('system:update_available'),
    version: z.string().min(1),
  }),
  z.object({
    event: z.literal('sync:device_revoked'),
    deviceId: z.string().min(8),
  }),
]);

export type RealtimeEventPayload = z.infer<typeof RealtimeEventPayloadsSchema>;
