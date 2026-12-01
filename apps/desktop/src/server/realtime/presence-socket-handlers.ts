import {
  PresenceJoinPayloadSchema,
  PresenceLeavePayloadSchema,
  RealtimeEventPayloadsSchema,
  type ActivePresenceSessionDto,
  type UserRole,
} from '@contabcore/shared';
import type { Server as SocketIoServer, Socket } from 'socket.io';
import type { PresenceTracker } from './presence-tracker';

const OP_ROLES: readonly UserRole[] = [
  'SUPERADMIN',
  'OPERATIONAL_ADMIN',
  'TRUSTED_REMOTE_ADMIN',
  'ACCOUNTANT_WORKER',
];

function broadcastPresence(
  io: SocketIoServer,
  event: 'presence:join' | 'presence:leave',
  payload: unknown,
): void {
  let chain = io.to(`role:${OP_ROLES[0]}`);
  for (let i = 1; i < OP_ROLES.length; i++) chain = chain.to(`role:${OP_ROLES[i]}`);
  chain.emit(event, payload);
}

function emitLeaveIfCleared(
  io: SocketIoServer,
  removed: ActivePresenceSessionDto | null,
  stillActive: boolean,
): void {
  if (!removed || stillActive) return;
  broadcastPresence(
    io,
    'presence:leave',
    RealtimeEventPayloadsSchema.parse({
      event: 'presence:leave',
      clientId: removed.clientId,
      portalCode: removed.portalCode,
      userId: removed.userId,
    }),
  );
}

/** Enlaza listeners autenticados presence:join, presence:leave y disconnect sobre Socket.IO. */
export function attachPresenceSocketHandlers(
  io: SocketIoServer,
  socket: Socket,
  actor: { userId: string; fullName?: string; role: UserRole },
  tracker: PresenceTracker,
  nowProvider: () => Date,
): void {
  const displayName = actor.fullName ?? actor.userId;

  socket.on('presence:join', (raw: unknown, ack?: (res: unknown) => void) => {
    if (actor.role === 'TECH_SUPPORT') return void ack?.({ ok: false, error: 'FORBIDDEN_ROLE' });
    const parsed = PresenceJoinPayloadSchema.safeParse(raw);
    if (!parsed.success) return void ack?.({ ok: false, error: 'VALIDATION_ERROR' });
    const { clientId, portalCode } = parsed.data;
    const joined = tracker.joinSession({
      socketId: socket.id,
      userId: actor.userId,
      userDisplayName: displayName,
      role: actor.role,
      clientId,
      portalCode,
      startedAt: nowProvider().toISOString(),
    });
    broadcastPresence(
      io,
      'presence:join',
      RealtimeEventPayloadsSchema.parse({
        event: 'presence:join',
        clientId,
        portalCode,
        userId: actor.userId,
        userFullName: displayName,
      }),
    );
    for (const conflict of joined.conflictingUsers) {
      const base = {
        event: 'presence:collision_warn' as const,
        clientId,
        portalCode,
        incomingUserId: actor.userId,
        incomingUserFullName: displayName,
      };
      io.to(`user:${actor.userId}`).emit(
        'presence:collision_warn',
        RealtimeEventPayloadsSchema.parse({
          ...base,
          activeUserFullName: conflict.userDisplayName,
          activeUserId: conflict.userId,
          startedAt: conflict.startedAt,
        }),
      );
      io.to(`user:${conflict.userId}`).emit(
        'presence:collision_warn',
        RealtimeEventPayloadsSchema.parse({
          ...base,
          activeUserFullName: displayName,
          activeUserId: actor.userId,
          startedAt: joined.session.startedAt,
        }),
      );
    }
    ack?.({ ok: true, ...joined });
  });

  socket.on('presence:leave', (raw: unknown, ack?: (res: unknown) => void) => {
    const parsed = PresenceLeavePayloadSchema.safeParse(raw);
    if (!parsed.success) return void ack?.({ ok: false, error: 'VALIDATION_ERROR' });
    const res = tracker.leaveSession(socket.id, parsed.data.clientId, parsed.data.portalCode);
    emitLeaveIfCleared(io, res.removed, res.userStillActiveOnKey);
    ack?.({ ok: true });
  });

  socket.on('disconnect', () => {
    for (const res of tracker.handleSocketDisconnect(socket.id)) {
      emitLeaveIfCleared(io, res.removed, res.userStillActiveOnKey);
    }
  });
}
