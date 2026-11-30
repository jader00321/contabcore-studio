import {
  RealtimeEventPayloadsSchema,
  type TempPassDuration,
  type UserRole,
} from '@contabcore/shared';
import type { Server as SocketIoServer, Socket } from 'socket.io';

export interface SocketActorIdentity {
  userId: string;
  role: UserRole;
  deviceId: string;
}

export interface PassRequestedEventInput {
  passId: string;
  workerUserId: string;
  clientId: string;
  durationPreset: TempPassDuration;
}

export interface PassResolvedEventInput {
  passId: string;
  status: 'APROBADO' | 'RECHAZADO';
  expiresAt: string | null;
}

export interface PassRevokedEventInput {
  passId: string;
  reason: 'MANUAL_REVOCATION' | 'EXPIRED';
}

export interface SyncDeltaEventInput {
  entity: string;
  entityId: string;
  clientId?: string;
  updatedAt: string;
}

export const userRoom = (userId: string): string => `user:${userId}`;
export const roleRoom = (role: UserRole): string => `role:${role}`;
export const deviceRoom = (deviceId: string): string => `device:${deviceId}`;

function extractHandshakeToken(socket: Socket): string | undefined {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim().length > 0) {
    return authToken.trim();
  }
  const header = socket.handshake.headers.authorization;
  if (typeof header === 'string') {
    return /^Bearer\s+(.+)$/i.exec(header.trim())?.[1]?.trim();
  }
  return undefined;
}

/**
 * Hub modular de Socket.IO para salas autenticadas por usuario/rol/dispositivo y eventos de Pases Temporales.
 */
export class SocketHub {
  constructor(private readonly io: SocketIoServer) {}

  /** Registra middleware de autenticacion Ed25519 y union automatica a salas user/role/device. */
  attachConnectionHandlers(
    authenticateToken: (rawToken: string | undefined) => SocketActorIdentity | null,
  ): void {
    this.io.use((socket, next) => {
      const actor = authenticateToken(extractHandshakeToken(socket));
      if (!actor) {
        return next(new Error('UNAUTHORIZED'));
      }
      socket.data.actor = actor;
      return next();
    });

    this.io.on('connection', (socket) => {
      const actor = socket.data.actor as SocketActorIdentity | undefined;
      if (actor) {
        this.joinAuthenticatedRooms(socket, actor);
      }
    });
  }

  /** Une un socket autenticado a sus salas de usuario, rol y dispositivo. */
  joinAuthenticatedRooms(socket: Socket, actor: SocketActorIdentity): void {
    void socket.join(userRoom(actor.userId));
    void socket.join(roleRoom(actor.role));
    void socket.join(deviceRoom(actor.deviceId));
  }

  /** Emite pass:requested en tiempo real hacia OPERATIONAL_ADMIN y SUPERADMIN. */
  emitPassRequested(payload: PassRequestedEventInput): void {
    const event = RealtimeEventPayloadsSchema.parse({
      event: 'pass:requested',
      passId: payload.passId,
      workerUserId: payload.workerUserId,
      clientId: payload.clientId,
      durationPreset: payload.durationPreset,
    });
    this.io
      .to(roleRoom('OPERATIONAL_ADMIN'))
      .to(roleRoom('SUPERADMIN'))
      .emit('pass:requested', event);
  }

  /** Emite pass:resolved al trabajador solicitante y copia administrativa a Contador Principal y Jefe. */
  emitPassResolved(workerUserId: string, payload: PassResolvedEventInput): void {
    const event = RealtimeEventPayloadsSchema.parse({
      event: 'pass:resolved',
      passId: payload.passId,
      status: payload.status,
      expiresAt: payload.expiresAt,
    });
    this.io
      .to(userRoom(workerUserId))
      .to(roleRoom('OPERATIONAL_ADMIN'))
      .to(roleRoom('SUPERADMIN'))
      .emit('pass:resolved', event);
  }

  /** Emite pass:revoked (manual o por expiracion) al trabajador en < 1 s y actualiza a administradores. */
  emitPassRevoked(workerUserId: string, payload: PassRevokedEventInput): void {
    const event = RealtimeEventPayloadsSchema.parse({
      event: 'pass:revoked',
      passId: payload.passId,
      reason: payload.reason,
    });
    this.io
      .to(userRoom(workerUserId))
      .to(roleRoom('OPERATIONAL_ADMIN'))
      .to(roleRoom('SUPERADMIN'))
      .emit('pass:revoked', event);
  }

  /** Emite aviso de revocacion inmediata de dispositivo emparejado. */
  emitDeviceRevoked(deviceId: string): void {
    const event = RealtimeEventPayloadsSchema.parse({
      event: 'sync:device_revoked',
      deviceId,
    });
    this.io.emit('sync:device_revoked', event);
  }

  /** Emite cambio incremental sync_seq para clientes en linea. */
  emitSyncDelta(payload: SyncDeltaEventInput): void {
    this.io.emit('sync:delta', payload);
  }

  /** Emite notificacion global previa al apagado limpio del servidor. */
  emitServerStopping(serverTimeUtc: string): void {
    this.io.emit('system:server_stopping', { serverTimeUtc });
  }

  /** Emite aviso global de nueva version del binario disponible en servidor LAN. */
  emitUpdateAvailable(payload: {
    version: string;
    fileName?: string;
    sha512?: string;
    releaseNotes?: string;
  }): void {
    const parsed = RealtimeEventPayloadsSchema.parse({
      event: 'system:update_available',
      version: payload.version,
    });
    this.io.emit('system:update_available', {
      ...parsed,
      ...(payload.fileName ? { fileName: payload.fileName } : {}),
      ...(payload.sha512 ? { sha512: payload.sha512 } : {}),
      ...(payload.releaseNotes ? { releaseNotes: payload.releaseNotes } : {}),
    });
  }

  /** Emite aviso global de recarga en caliente firmada para portals.config.json. */
  emitPortalsConfigUpdated(payload: { configVersion: string }): void {
    const event = RealtimeEventPayloadsSchema.parse({
      event: 'portals:config_updated',
      configVersion: payload.configVersion,
    });
    this.io.emit('portals:config_updated', event);
  }

  private emitUsbSyncAdmin(eventName: string, rawPayload: Record<string, unknown>): void {
    const event = RealtimeEventPayloadsSchema.parse({ event: eventName, ...rawPayload });
    this.io.to(roleRoom('SUPERADMIN')).to(roleRoom('OPERATIONAL_ADMIN')).emit(eventName, event);
  }

  /** Emite backup:usb_sync_started cuando una USB autorizada comienza a sincronizarse. */
  emitUsbSyncStarted(payload: { usbDeviceId: string; label: string; fileName: string }): void {
    this.emitUsbSyncAdmin('backup:usb_sync_started', payload);
  }

  /** Emite backup:usb_sync_completed tras validar SHA-256 exacto en la USB destino. */
  emitUsbSyncCompleted(payload: {
    usbDeviceId: string;
    label: string;
    fileName: string;
    sha256: string;
    sizeBytes: number;
  }): void {
    this.emitUsbSyncAdmin('backup:usb_sync_completed', payload);
  }

  /** Emite backup:usb_sync_failed cuando falla la copia o verificacion SHA-256 en USB. */
  emitUsbSyncFailed(payload: { usbDeviceId: string; label: string; reason: string }): void {
    this.emitUsbSyncAdmin('backup:usb_sync_failed', payload);
  }
}
