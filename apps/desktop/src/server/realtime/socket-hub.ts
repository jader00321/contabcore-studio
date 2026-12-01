import {
  RealtimeEventPayloadsSchema,
  type DirectOrderPriority,
  type DirectOrderStatus,
  type FindingSeverity,
  type FindingStatus,
  type TempPassDuration,
  type UserRole,
} from '@contabcore/shared';
import type { Server as SocketIoServer, Socket } from 'socket.io';
import { attachPresenceSocketHandlers } from './presence-socket-handlers';
import { PresenceTracker } from './presence-tracker';

export interface SocketActorIdentity {
  userId: string;
  fullName?: string;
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
  if (typeof authToken === 'string' && authToken.trim().length > 0) return authToken.trim();
  const header = socket.handshake.headers.authorization;
  if (typeof header === 'string') return /^Bearer\s+(.+)$/i.exec(header.trim())?.[1]?.trim();
  return undefined;
}

/** Hub modular de Socket.IO para salas autenticadas, Pases Temporales, Presencia, Hallazgos y Ordenes. */
export class SocketHub {
  constructor(
    private readonly io: SocketIoServer,
    readonly presenceTracker: PresenceTracker = new PresenceTracker(),
    private readonly nowProvider: () => Date = () => new Date(),
  ) {}

  attachConnectionHandlers(
    authenticateToken: (rawToken: string | undefined) => SocketActorIdentity | null,
  ): void {
    this.io.use((socket, next) => {
      const actor = authenticateToken(extractHandshakeToken(socket));
      if (!actor) return next(new Error('UNAUTHORIZED'));
      socket.data.actor = actor;
      return next();
    });

    this.io.on('connection', (socket) => {
      const actor = socket.data.actor as SocketActorIdentity | undefined;
      if (actor) {
        this.joinAuthenticatedRooms(socket, actor);
        attachPresenceSocketHandlers(
          this.io,
          socket,
          actor,
          this.presenceTracker,
          this.nowProvider,
        );
      }
    });
  }

  joinAuthenticatedRooms(socket: Socket, actor: SocketActorIdentity): void {
    void socket.join(userRoom(actor.userId));
    void socket.join(roleRoom(actor.role));
    void socket.join(deviceRoom(actor.deviceId));
  }

  /** Devuelve el numero de dispositivos distintos conectados actualmente via Socket.IO. */
  getConnectedDevicesCount(): number {
    const deviceIds = new Set<string>();
    for (const socket of this.io.sockets.sockets.values()) {
      const actor = socket.data?.actor as SocketActorIdentity | undefined;
      deviceIds.add(actor?.deviceId ?? socket.id);
    }
    return deviceIds.size;
  }

  emitPassRequested(payload: PassRequestedEventInput): void {
    const event = RealtimeEventPayloadsSchema.parse({ event: 'pass:requested', ...payload });
    this.io
      .to(roleRoom('OPERATIONAL_ADMIN'))
      .to(roleRoom('SUPERADMIN'))
      .emit('pass:requested', event);
  }

  emitPassResolved(workerUserId: string, payload: PassResolvedEventInput): void {
    const event = RealtimeEventPayloadsSchema.parse({ event: 'pass:resolved', ...payload });
    this.io
      .to(userRoom(workerUserId))
      .to(roleRoom('OPERATIONAL_ADMIN'))
      .to(roleRoom('SUPERADMIN'))
      .emit('pass:resolved', event);
  }

  emitPassRevoked(workerUserId: string, payload: PassRevokedEventInput): void {
    const event = RealtimeEventPayloadsSchema.parse({ event: 'pass:revoked', ...payload });
    this.io
      .to(userRoom(workerUserId))
      .to(roleRoom('OPERATIONAL_ADMIN'))
      .to(roleRoom('SUPERADMIN'))
      .emit('pass:revoked', event);
  }

  emitFindingCreated(payload: {
    findingId: string;
    clientId: string;
    severity: FindingSeverity;
  }): void {
    const event = RealtimeEventPayloadsSchema.parse({ event: 'finding:created', ...payload });
    this.io.to(roleRoom('OPERATIONAL_ADMIN')).emit('finding:created', event);
  }

  emitFindingEscalated(payload: {
    findingId: string;
    clientId: string;
    escalatedByUserId: string;
  }): void {
    const event = RealtimeEventPayloadsSchema.parse({ event: 'finding:escalated', ...payload });
    this.io
      .to(roleRoom('SUPERADMIN'))
      .to(roleRoom('OPERATIONAL_ADMIN'))
      .emit('finding:escalated', event);
  }

  emitFindingUpdated(
    reportedByUserId: string,
    payload: {
      findingId: string;
      clientId: string;
      status: FindingStatus;
      updatedByUserId: string;
    },
  ): void {
    const event = RealtimeEventPayloadsSchema.parse({ event: 'finding:updated', ...payload });
    let chain = this.io.to(userRoom(reportedByUserId)).to(roleRoom('OPERATIONAL_ADMIN'));
    if (payload.status === 'ESCALADO_JEFE' || payload.status === 'CERRADO') {
      chain = chain.to(roleRoom('SUPERADMIN'));
    }
    chain.emit('finding:updated', event);
  }

  emitOrderIssued(payload: {
    orderId: string;
    assignedToUserId: string;
    priority: DirectOrderPriority;
  }): void {
    const event = RealtimeEventPayloadsSchema.parse({ event: 'order:issued', ...payload });
    this.io
      .to(userRoom(payload.assignedToUserId))
      .to(roleRoom('SUPERADMIN'))
      .emit('order:issued', event);
  }

  emitOrderUpdated(payload: {
    orderId: string;
    assignedToUserId: string;
    issuedByUserId?: string;
    status: DirectOrderStatus;
    updatedByUserId: string;
  }): void {
    const event = RealtimeEventPayloadsSchema.parse({
      event: 'order:updated',
      orderId: payload.orderId,
      assignedToUserId: payload.assignedToUserId,
      status: payload.status,
      updatedByUserId: payload.updatedByUserId,
    });
    let chain = this.io.to(roleRoom('SUPERADMIN')).to(userRoom(payload.assignedToUserId));
    if (payload.issuedByUserId) chain = chain.to(userRoom(payload.issuedByUserId));
    chain.emit('order:updated', event);
  }

  emitDeviceRevoked(deviceId: string): void {
    this.io.emit(
      'sync:device_revoked',
      RealtimeEventPayloadsSchema.parse({ event: 'sync:device_revoked', deviceId }),
    );
  }

  emitSyncDelta(payload: SyncDeltaEventInput): void {
    this.io.emit('sync:delta', payload);
  }

  emitServerStopping(serverTimeUtc: string): void {
    this.io.emit('system:server_stopping', { serverTimeUtc });
  }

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

  emitPortalsConfigUpdated(payload: { configVersion: string }): void {
    this.io.emit(
      'portals:config_updated',
      RealtimeEventPayloadsSchema.parse({
        event: 'portals:config_updated',
        configVersion: payload.configVersion,
      }),
    );
  }

  private emitUsbSyncAdmin(eventName: string, rawPayload: Record<string, unknown>): void {
    const event = RealtimeEventPayloadsSchema.parse({ event: eventName, ...rawPayload });
    this.io.to(roleRoom('SUPERADMIN')).to(roleRoom('OPERATIONAL_ADMIN')).emit(eventName, event);
  }

  emitUsbSyncStarted(payload: { usbDeviceId: string; label: string; fileName: string }): void {
    this.emitUsbSyncAdmin('backup:usb_sync_started', payload);
  }

  emitUsbSyncCompleted(payload: {
    usbDeviceId: string;
    label: string;
    fileName: string;
    sha256: string;
    sizeBytes: number;
  }): void {
    this.emitUsbSyncAdmin('backup:usb_sync_completed', payload);
  }

  emitUsbSyncFailed(payload: { usbDeviceId: string; label: string; reason: string }): void {
    this.emitUsbSyncAdmin('backup:usb_sync_failed', payload);
  }
}
