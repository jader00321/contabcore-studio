import type {
  ActivePresenceSessionDto,
  CollisionCheckResponse,
  UserRole,
} from '@contabcore/shared';

export interface JoinPresenceInput {
  socketId: string;
  userId: string;
  userDisplayName: string;
  role: UserRole;
  clientId: string;
  portalCode: string;
  startedAt?: string;
}

export interface JoinPresenceResult {
  session: ActivePresenceSessionDto;
  activeSessions: ActivePresenceSessionDto[];
  collisionDetected: boolean;
  conflictingUsers: ActivePresenceSessionDto[];
}

export interface PresenceFilter {
  clientId?: string;
  portalCode?: string;
  userId?: string;
  allowedClientIds?: ReadonlySet<string>;
}

const compKey = (clientId: string, portalCode: string) => `${clientId}::${portalCode}`;

function dedupeUsers(sessions: readonly ActivePresenceSessionDto[]): ActivePresenceSessionDto[] {
  const seen = new Set<string>();
  return sessions.filter((s) => (seen.has(s.userId) ? false : Boolean(seen.add(s.userId))));
}

/** Registro en RAM de sesiones activas por RUC + portal para deteccion anti-colision < 5 ms. */
export class PresenceTracker {
  private readonly byKey = new Map<string, Map<string, ActivePresenceSessionDto>>();
  private readonly bySocket = new Map<string, Set<string>>();

  joinSession(input: JoinPresenceInput): JoinPresenceResult {
    const key = compKey(input.clientId, input.portalCode);
    const session: ActivePresenceSessionDto = {
      socketId: input.socketId,
      userId: input.userId,
      userDisplayName: input.userDisplayName,
      role: input.role,
      clientId: input.clientId,
      portalCode: input.portalCode,
      startedAt: input.startedAt ?? new Date().toISOString(),
    };
    const keyBucket = this.byKey.get(key) ?? new Map<string, ActivePresenceSessionDto>();
    keyBucket.set(input.socketId, session);
    this.byKey.set(key, keyBucket);
    const sockKeys = this.bySocket.get(input.socketId) ?? new Set<string>();
    sockKeys.add(key);
    this.bySocket.set(input.socketId, sockKeys);

    const activeSessions = Array.from(keyBucket.values());
    const conflictingUsers = dedupeUsers(activeSessions.filter((s) => s.userId !== input.userId));
    return {
      session,
      activeSessions,
      collisionDetected: conflictingUsers.length > 0,
      conflictingUsers,
    };
  }

  leaveSession(socketId: string, clientId: string, portalCode: string) {
    const key = compKey(clientId, portalCode);
    const bucket = this.byKey.get(key);
    const removed = bucket?.get(socketId) ?? null;
    if (bucket && removed) {
      bucket.delete(socketId);
      if (bucket.size === 0) this.byKey.delete(key);
    }
    const sockKeys = this.bySocket.get(socketId);
    if (sockKeys) {
      sockKeys.delete(key);
      if (sockKeys.size === 0) this.bySocket.delete(socketId);
    }
    const userStillActiveOnKey = Boolean(
      removed && bucket && Array.from(bucket.values()).some((s) => s.userId === removed.userId),
    );
    return { removed, userStillActiveOnKey };
  }

  handleSocketDisconnect(socketId: string) {
    const sockKeys = this.bySocket.get(socketId);
    if (!sockKeys) return [];
    const results: Array<{ removed: ActivePresenceSessionDto; userStillActiveOnKey: boolean }> = [];
    for (const key of Array.from(sockKeys)) {
      const idx = key.indexOf('::');
      if (idx <= 0) continue;
      const res = this.leaveSession(socketId, key.slice(0, idx), key.slice(idx + 2));
      if (res.removed)
        results.push({ removed: res.removed, userStillActiveOnKey: res.userStillActiveOnKey });
    }
    return results;
  }

  checkCollision(clientId: string, portalCode: string, userId: string): CollisionCheckResponse {
    const sessions = Array.from(this.byKey.get(compKey(clientId, portalCode))?.values() ?? []);
    const conflicting = dedupeUsers(sessions.filter((s) => s.userId !== userId));
    return {
      clientId,
      portalCode,
      collisionDetected: conflicting.length > 0,
      conflictingUsers: conflicting.map(({ userId: uid, userDisplayName, role, startedAt }) => ({
        userId: uid,
        userDisplayName,
        role,
        startedAt,
      })),
    };
  }

  listActivePresence(filter?: PresenceFilter): ActivePresenceSessionDto[] {
    const items: ActivePresenceSessionDto[] = [];
    for (const bucket of this.byKey.values()) {
      for (const s of bucket.values()) {
        if (filter?.clientId && s.clientId !== filter.clientId) continue;
        if (filter?.portalCode && s.portalCode !== filter.portalCode) continue;
        if (filter?.userId && s.userId !== filter.userId) continue;
        if (filter?.allowedClientIds && !filter.allowedClientIds.has(s.clientId)) continue;
        items.push(s);
      }
    }
    return items.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  }

  clear(): void {
    this.byKey.clear();
    this.bySocket.clear();
  }
}
