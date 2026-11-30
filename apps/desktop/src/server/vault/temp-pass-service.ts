import crypto from 'node:crypto';
import {
  ROLE_CAPABILITIES,
  calculateTempPassExpiresAtUtc,
  type RequestTempPassRequest,
  type TempPassDuration,
  type TempPassStatus,
  type TempPassSummary,
} from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { appendAuditEvent } from '../audit/audit-service';
import {
  hasActiveClientAssignment,
  nextSyncSeq,
  type AuthenticatedActor,
} from '../auth/auth-middleware';
import { runImmediateTransaction } from '../db/connection';
import type { SocketHub } from '../realtime/socket-hub';

const MAX_TIMEOUT_MS = 2_147_483_647;
const JITTER_MS = 50;

export class TempPassServiceError extends Error {
  constructor(
    public readonly statusCode: 400 | 403 | 404 | 409,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'TempPassServiceError';
  }
}

export interface TempPassServiceOptions {
  nowProvider?: () => Date;
  durationMsOverrides?: Partial<Record<TempPassDuration, number>>;
}

export interface ResolveTempPassInput {
  decision: 'APROBADO' | 'RECHAZADO' | 'APPROVE' | 'REJECT';
  durationPreset?: TempPassDuration;
  decisionNote?: string | null;
}

export interface ListTempPassesFilter {
  status?: TempPassStatus;
  clientId?: string;
  vaultEntryId?: string;
  workerUserId?: string;
  limit?: number;
  offset?: number;
}

interface CorePassRow {
  id: string;
  worker_user_id: string;
  client_id: string;
  vault_entry_id: string;
  duration_preset: TempPassDuration;
  status: TempPassStatus;
  expires_at: string | null;
}

const SQL = {
  JOIN: 'SELECT p.id, p.worker_user_id AS workerUserId, wu.full_name AS workerFullName, p.approver_user_id AS approverUserId, p.client_id AS clientId, c.ruc AS clientRuc, c.razon_social AS clientRazonSocial, p.vault_entry_id AS vaultEntryId, v.portal_code AS vaultPortalCode, v.label AS vaultLabel, p.reason, p.duration_preset AS durationPreset, p.status, p.decision_note AS decisionNote, p.requested_at AS requestedAt, p.decided_at AS decidedAt, p.expires_at AS expiresAt, p.revoked_at AS revokedAt, p.revoked_by AS revokedBy, p.updated_at AS updatedAt FROM temp_access_passes p JOIN users wu ON wu.id=p.worker_user_id JOIN clients c ON c.id=p.client_id JOIN vault_entries v ON v.id=p.vault_entry_id',
  CORE: 'SELECT id, worker_user_id, client_id, vault_entry_id, duration_preset, status, expires_at FROM temp_access_passes WHERE id=?',
  DUE: "SELECT id, worker_user_id, client_id, vault_entry_id, duration_preset, status, expires_at FROM temp_access_passes WHERE status='APROBADO' AND expires_at IS NOT NULL",
  INSERT:
    "INSERT INTO temp_access_passes (id, worker_user_id, approver_user_id, client_id, vault_entry_id, reason, duration_preset, status, decision_note, requested_at, decided_at, expires_at, revoked_at, revoked_by, updated_at, sync_seq) VALUES (?, ?, NULL, ?, ?, ?, ?, 'PENDIENTE', NULL, ?, NULL, NULL, NULL, NULL, ?, ?)",
  RESOLVE:
    "UPDATE temp_access_passes SET status=?, approver_user_id=?, duration_preset=?, decision_note=?, decided_at=?, expires_at=?, updated_at=?, sync_seq=? WHERE id=? AND status='PENDIENTE'",
  REVOKE:
    "UPDATE temp_access_passes SET status='REVOCADO', revoked_at=?, revoked_by=?, decision_note=COALESCE(?, decision_note), updated_at=?, sync_seq=? WHERE id=? AND status='APROBADO'",
  EXPIRE:
    "UPDATE temp_access_passes SET status='EXPIRADO', updated_at=?, sync_seq=? WHERE id=? AND status='APROBADO'",
} as const;

const err = (status: 400 | 403 | 404 | 409, code: string, msg: string) =>
  new TempPassServiceError(status, code, msg);

/** Servicio de Pases Temporales (DOC-03 §5.2) con reloj servidor, auditoria SHA-256 y Socket.IO. */
export class TempPassService {
  private readonly now: () => Date;
  private readonly durationMsOverrides?: Partial<Record<TempPassDuration, number>>;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly db: Database.Database,
    private readonly socketHub: SocketHub,
    options?: TempPassServiceOptions,
  ) {
    this.now = options?.nowProvider ?? (() => new Date());
    this.durationMsOverrides = options?.durationMsOverrides;
  }

  private getById = (id: string): TempPassSummary =>
    this.db.prepare(`${SQL.JOIN} WHERE p.id = ?`).get(id) as TempPassSummary;

  private getCoreOrThrow(id: string): CorePassRow {
    const row = this.db.prepare(SQL.CORE).get(id) as CorePassRow | undefined;
    if (!row) throw err(404, 'PASS_NOT_FOUND', 'Pase no encontrado.');
    return row;
  }

  private assertApprover(actor: AuthenticatedActor): void {
    if (!ROLE_CAPABILITIES[actor.role].canApproveTempPasses) {
      throw err(403, 'FORBIDDEN_ROLE', `Rol ${actor.role} no autorizado.`);
    }
  }

  private clearTimer(passId: string): void {
    const t = this.timers.get(passId);
    if (t !== undefined) {
      clearTimeout(t);
      this.timers.delete(passId);
    }
  }

  private scheduleExpirationTimer(passId: string, expiresAtMs: number): void {
    this.clearTimer(passId);
    if (!Number.isFinite(expiresAtMs)) return;
    const rawDelay = Math.max(0, expiresAtMs - this.now().getTime());
    const timer = setTimeout(
      () => {
        this.timers.delete(passId);
        const rem = expiresAtMs - this.now().getTime();
        if ((rem > 0 && rem <= JITTER_MS) || (rawDelay >= MAX_TIMEOUT_MS && rem > JITTER_MS)) {
          return this.scheduleExpirationTimer(passId, expiresAtMs);
        }
        this.expireDuePasses();
      },
      Math.min(rawDelay, MAX_TIMEOUT_MS),
    );
    this.timers.set(passId, timer);
  }

  private computeExpiresAt(now: Date, preset: TempPassDuration): string {
    const ov = this.durationMsOverrides?.[preset];
    if (typeof ov === 'number' && Number.isFinite(ov) && ov >= 0) {
      return new Date(now.getTime() + ov).toISOString();
    }
    const cfg = this.db
      .prepare("SELECT shift_end_time_pet FROM studio_settings WHERE id='default'")
      .get() as { shift_end_time_pet?: string } | undefined;
    return calculateTempPassExpiresAtUtc(now, preset, cfg?.shift_end_time_pet ?? '19:00');
  }

  private writeAudit(
    ev: string,
    row: { id: string; client_id: string; worker_user_id?: string; vault_entry_id?: string },
    summary: string,
    at: string,
    who: { userId: string | null; role: string; deviceId: string | null },
    extra?: Record<string, unknown>,
  ): void {
    const metadata = {
      ...(row.worker_user_id ? { workerUserId: row.worker_user_id } : {}),
      ...(row.vault_entry_id ? { vaultEntryId: row.vault_entry_id } : {}),
      ...extra,
    };
    const base = {
      eventType: ev,
      actorUserId: who.userId,
      actorRole: who.role,
      deviceId: who.deviceId,
    };
    appendAuditEvent(this.db, {
      ...base,
      clientId: row.client_id,
      entityType: 'temp_access_passes',
      entityId: row.id,
      summary,
      metadata,
      createdAt: at,
    });
  }

  /** Crea solicitud PENDIENTE validando rol, asignacion activa, entrada y motivo >= 5 chars. */
  requestTempPass(actor: AuthenticatedActor, input: RequestTempPassRequest): TempPassSummary {
    const canReq =
      ROLE_CAPABILITIES[actor.role].canRequestTempPasses ||
      (actor.role !== 'TECH_SUPPORT' &&
        (!actor.canViewSecretsDirect || actor.secretScope === 'NONE'));
    if (!canReq) throw err(403, 'FORBIDDEN_ROLE', 'Rol no autorizado para solicitar pases.');

    const reason = input.reason.trim();
    if (reason.length < 5) throw err(400, 'VALIDATION_ERROR', 'Motivo minimo 5 caracteres.');
    if (
      actor.role !== 'OPERATIONAL_ADMIN' &&
      !hasActiveClientAssignment(this.db, actor.userId, input.clientId)
    ) {
      throw err(403, 'FORBIDDEN_CLIENT_SCOPE', 'Empresa fuera de cartera asignada.');
    }
    const cli = this.db
      .prepare('SELECT id, is_deleted FROM clients WHERE id=?')
      .get(input.clientId) as { id: string; is_deleted: number } | undefined;
    if (!cli || cli.is_deleted === 1)
      throw err(404, 'CLIENT_NOT_FOUND', 'Contribuyente no existe.');
    const vault = this.db
      .prepare('SELECT id, client_id, portal_code FROM vault_entries WHERE id=?')
      .get(input.vaultEntryId) as
      { id: string; client_id: string; portal_code: string } | undefined;
    if (!vault || vault.client_id !== input.clientId)
      throw err(404, 'VAULT_ENTRY_NOT_FOUND', 'Credencial invalida.');

    const id = crypto.randomUUID();
    const at = this.now().toISOString();
    runImmediateTransaction(this.db, () => {
      const a = [id, actor.userId, input.clientId, input.vaultEntryId, reason];
      this.db.prepare(SQL.INSERT).run(...a, input.durationPreset, at, at, nextSyncSeq(this.db));
    });
    const rowRef = { id, client_id: input.clientId, vault_entry_id: input.vaultEntryId };
    this.writeAudit('PASS_REQUESTED', rowRef, `Pase ${vault.portal_code}`, at, actor, {
      durationPreset: input.durationPreset,
    });
    this.socketHub.emitPassRequested({
      passId: id,
      workerUserId: actor.userId,
      clientId: input.clientId,
      durationPreset: input.durationPreset,
    });
    return this.getById(id);
  }

  /** Resuelve solicitud PENDIENTE (SUPERADMIN / OPERATIONAL_ADMIN) calculando expires_at en servidor. */
  resolveTempPass(
    actor: AuthenticatedActor,
    id: string,
    input: ResolveTempPassInput,
  ): TempPassSummary {
    this.assertApprover(actor);
    const approved = input.decision === 'APROBADO' || input.decision === 'APPROVE';
    const status: 'APROBADO' | 'RECHAZADO' = approved ? 'APROBADO' : 'RECHAZADO';
    const note = input.decisionNote?.trim() || null;
    const now = this.now();
    const at = now.toISOString();

    const out = runImmediateTransaction(this.db, () => {
      const ex = this.getCoreOrThrow(id);
      if (ex.worker_user_id === actor.userId)
        throw err(403, 'SELF_APPROVAL_FORBIDDEN', 'Auto-aprobacion prohibida.');
      if (ex.status !== 'PENDIENTE')
        throw err(409, 'PASS_ALREADY_RESOLVED', `Pase ya ${ex.status}.`);
      const preset = input.durationPreset ?? ex.duration_preset;
      const expiresAt = approved ? this.computeExpiresAt(now, preset) : null;
      const args = [status, actor.userId, preset, note, at, expiresAt, at];
      if (this.db.prepare(SQL.RESOLVE).run(...args, nextSyncSeq(this.db), id).changes !== 1) {
        throw err(409, 'PASS_ALREADY_RESOLVED', 'Resolucion concurrente.');
      }
      return { ex, preset, expiresAt };
    });

    const ev = approved ? 'PASS_APPROVED' : 'PASS_REJECTED';
    const summary = approved ? `Aprobado (${out.preset})` : 'Rechazado';
    this.writeAudit(ev, out.ex, summary, at, actor, { expiresAt: out.expiresAt });
    if (approved && out.expiresAt) this.scheduleExpirationTimer(id, Date.parse(out.expiresAt));
    this.socketHub.emitPassResolved(out.ex.worker_user_id, {
      passId: id,
      status,
      expiresAt: out.expiresAt,
    });
    return this.getById(id);
  }

  /** Revoca manualmente un pase APROBADO y difunde pass:revoked en < 1 s. */
  revokeTempPass(actor: AuthenticatedActor, id: string, note?: string): TempPassSummary {
    this.assertApprover(actor);
    this.expireDuePasses();
    const cleanNote = note?.trim() || null;
    const at = this.now().toISOString();

    const row = runImmediateTransaction(this.db, () => {
      const ex = this.getCoreOrThrow(id);
      if (ex.status !== 'APROBADO')
        throw err(409, 'PASS_NOT_ACTIVE', `Estado invalido: ${ex.status}.`);
      const ch = this.db
        .prepare(SQL.REVOKE)
        .run(at, actor.userId, cleanNote, at, nextSyncSeq(this.db), id).changes;
      if (ch !== 1) throw err(409, 'PASS_NOT_ACTIVE', 'El pase ya no esta activo.');
      return ex;
    });

    this.clearTimer(id);
    this.writeAudit('PASS_REVOKED', row, 'Pase revocado', at, actor, { note: cleanNote });
    this.socketHub.emitPassRevoked(row.worker_user_id, { passId: id, reason: 'MANUAL_REVOCATION' });
    return this.getById(id);
  }

  /** Marca EXPIRADO cualquier pase vencido, asienta PASS_EXPIRED y emite pass:revoked en < 1 s. */
  expireDuePasses(): string[] {
    const nowMs = this.now().getTime();
    const at = new Date(nowMs).toISOString();

    const expired = runImmediateTransaction(this.db, () => {
      const rows = this.db.prepare(SQL.DUE).all() as CorePassRow[];
      const due = rows.filter((r) => r.expires_at !== null && Date.parse(r.expires_at) <= nowMs);
      const stmt = this.db.prepare(SQL.EXPIRE);
      return due.filter((r) => {
        this.clearTimer(r.id);
        return stmt.run(at, nextSyncSeq(this.db), r.id).changes === 1;
      });
    });

    const sys = { userId: null, role: 'SYSTEM', deviceId: null };
    for (const r of expired) {
      this.writeAudit('PASS_EXPIRED', r, 'Pase expirado', at, sys, { expiresAt: r.expires_at });
      this.socketHub.emitPassRevoked(r.worker_user_id, { passId: r.id, reason: 'EXPIRED' });
    }
    return expired.map((r) => r.id);
  }

  /** Rehidrata timers activos al iniciar servidor tras limpiar pases vencidos durante caida. */
  rehydrateActiveTimers(): void {
    this.dispose();
    this.expireDuePasses();
    const rows = this.db.prepare(SQL.DUE).all() as CorePassRow[];
    for (const r of rows)
      if (r.expires_at) this.scheduleExpirationTimer(r.id, Date.parse(r.expires_at));
  }

  /** Lista pases temporales filtrados por RBAC (trabajador solo propios, admins bandeja completa). */
  listTempPasses(actor: AuthenticatedActor, filters?: ListTempPassesFilter): TempPassSummary[] {
    if (actor.role === 'TECH_SUPPORT') throw err(403, 'FORBIDDEN_ROLE', 'Acceso denegado.');
    this.expireDuePasses();
    const isAdmin = actor.role === 'SUPERADMIN' || actor.role === 'OPERATIONAL_ADMIN';
    const rawPairs: [string, string | undefined][] = [
      ['p.worker_user_id', isAdmin ? filters?.workerUserId : actor.userId],
      ['p.status', filters?.status],
      ['p.client_id', filters?.clientId],
      ['p.vault_entry_id', filters?.vaultEntryId],
    ];
    const pairs = rawPairs.filter((e): e is [string, string] => Boolean(e[1]));
    const where = pairs.length > 0 ? `WHERE ${pairs.map(([c]) => `${c} = ?`).join(' AND ')}` : '';
    const limit = Math.min(Math.max(filters?.limit ?? 100, 1), 500);
    const offset = Math.max(filters?.offset ?? 0, 0);
    return this.db
      .prepare(`${SQL.JOIN} ${where} ORDER BY p.requested_at DESC LIMIT ? OFFSET ?`)
      .all(...pairs.map(([, v]) => v), limit, offset) as TempPassSummary[];
  }

  /** Cancela todos los timers activos para graceful shutdown sin fugas de memoria. */
  dispose(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }
}
