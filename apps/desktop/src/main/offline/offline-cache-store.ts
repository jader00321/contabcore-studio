import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  OfflineCachePolicy,
  SyncDeltaPayload,
  SyncRevocationCheckResult,
  SyncSnapshotPayload,
  UserRole,
} from '@contabcore/shared';
import { createElectronDpapiBackend, type DpapiBackend } from '../security/dpapi-vmk-store';

export const DEFAULT_OFFLINE_TTL_HOURS = 72;
export const DEFAULT_PBKDF2_ITERATIONS = 600_000;
export const MAX_CLOCK_ROLLBACK_MS = 5 * 60 * 1000;

export type OfflineCacheErrorCode =
  | 'WORKER_SECRET_CACHE_FORBIDDEN'
  | 'CACHE_NOT_FOUND'
  | 'CACHE_TTL_EXPIRED'
  | 'CACHE_CLOCK_ROLLBACK'
  | 'CACHE_AUTH_FAILED'
  | 'CACHE_REVOKED'
  | 'CACHE_DISABLED';

export class OfflineCacheError extends Error {
  constructor(
    public readonly code: OfflineCacheErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'OfflineCacheError';
  }
}

export interface OfflineCacheStoreOptions {
  cacheFilePath: string;
  dpapiBackend?: DpapiBackend;
  nowProvider?: () => Date;
  pbkdf2Iterations?: number;
}

export interface OfflineCacheCredentials {
  pinOrPassword?: string;
}

interface CacheBundle {
  snapshot: SyncSnapshotPayload;
  meta: { issuedAtMs: number; ttlHours: number; lastSeenMonotonicMs: number };
}

interface PersistedEnvelope {
  version: 1;
  userId: string;
  role: UserRole;
  cachePolicy: OfflineCachePolicy;
  kdfIterations: number;
  kdfSaltB64: string;
  dpapiBlobB64: string;
  ivB64: string;
  authTagB64: string;
  ciphertextB64: string;
}

const cacheErr = (code: OfflineCacheErrorCode, msg: string) => new OfflineCacheError(code, msg);
const buildAad = (uid: string, role: UserRole, pol: OfflineCachePolicy) =>
  Buffer.from(`1|${uid}|${role}|${pol}`, 'utf8');

function deepFreeze<T>(value: T): Readonly<T> {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const p of Object.values(value as Record<string, unknown>)) deepFreeze(p);
  }
  return value as Readonly<T>;
}

function assertPolicyAllowed(role: UserRole, policy: OfflineCachePolicy, vaultCount: number): void {
  if (role === 'TECH_SUPPORT' || policy === 'DISABLED') {
    throw cacheErr('CACHE_DISABLED', 'Cache offline deshabilitado para este rol.');
  }
  if (role === 'ACCOUNTANT_WORKER' && (policy === 'FULL_READONLY' || vaultCount > 0)) {
    throw cacheErr('WORKER_SECRET_CACHE_FORBIDDEN', 'RN-13: Trabajador Contable sin secretos.');
  }
  if (policy !== 'FULL_READONLY' && vaultCount > 0) {
    throw cacheErr('WORKER_SECRET_CACHE_FORBIDDEN', 'DIRECTORY_ONLY prohibe credenciales.');
  }
}

function shredAndUnlink(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  if (stat.isFile() && stat.size > 0) {
    const fd = fs.openSync(filePath, 'r+');
    try {
      const zero = Buffer.alloc(Math.min(stat.size, 65_536), 0);
      for (let off = 0, rem = stat.size; rem > 0;) {
        const len = Math.min(rem, zero.length);
        fs.writeSync(fd, zero, 0, len, off);
        off += len;
        rem -= len;
      }
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  }
  fs.unlinkSync(filePath);
  return true;
}

/** Almacen de Cache Offline estrictamente read-only cifrado con DPAPI + PBKDF2 y TTL 72 h. */
export class OfflineCacheStore {
  private readonly cacheFilePath: string;
  private readonly dpapi: DpapiBackend;
  private readonly now: () => Date;
  private readonly iterations: number;

  constructor(options: OfflineCacheStoreOptions) {
    this.cacheFilePath = path.resolve(options.cacheFilePath);
    this.dpapi = options.dpapiBackend ?? createElectronDpapiBackend();
    this.now = options.nowProvider ?? (() => new Date());
    this.iterations = options.pbkdf2Iterations ?? DEFAULT_PBKDF2_ITERATIONS;
  }

  private deriveKey(
    dpapiSecret: Buffer,
    salt: Buffer,
    policy: OfflineCachePolicy,
    iters: number,
    creds?: OfflineCacheCredentials,
  ): Buffer {
    if (policy !== 'FULL_READONLY') {
      const info = Buffer.from('contabcore-offline-cache-dir-v1', 'utf8');
      return Buffer.from(crypto.hkdfSync('sha256', dpapiSecret, salt, info, 32));
    }
    const pin = creds?.pinOrPassword ?? '';
    if (!pin) throw cacheErr('CACHE_AUTH_FAILED', 'PIN o contrasena requerido.');
    const pbk = crypto.pbkdf2Sync(pin, salt, iters, 32, 'sha256');
    const ikm = Buffer.concat([dpapiSecret, pbk]);
    try {
      const info = Buffer.from('contabcore-offline-cache-full-v1', 'utf8');
      return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, 32));
    } finally {
      pbk.fill(0);
      ikm.fill(0);
    }
  }

  private writeBundle(bundle: CacheBundle, creds?: OfflineCacheCredentials): void {
    if (!this.dpapi.isEncryptionAvailable()) throw cacheErr('CACHE_AUTH_FAILED', 'DPAPI ausente.');
    const dpapiSec = crypto.randomBytes(32);
    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    let key: Buffer | null = null;
    const tmp = `${this.cacheFilePath}.${crypto.randomUUID()}.tmp`;
    try {
      const { userId, role, cachePolicy } = bundle.snapshot;
      key = this.deriveKey(dpapiSec, salt, cachePolicy, this.iterations, creds);
      const dpapiBlob = this.dpapi.encryptString(dpapiSec.toString('hex'));
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
      cipher.setAAD(buildAad(userId, role, cachePolicy));
      const plain = Buffer.from(JSON.stringify(bundle), 'utf8');
      const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
      plain.fill(0);
      const env: PersistedEnvelope = {
        version: 1,
        userId,
        role,
        cachePolicy,
        kdfIterations: this.iterations,
        kdfSaltB64: salt.toString('base64'),
        dpapiBlobB64: dpapiBlob.toString('base64'),
        ivB64: iv.toString('base64'),
        authTagB64: cipher.getAuthTag().toString('base64'),
        ciphertextB64: ct.toString('base64'),
      };
      fs.mkdirSync(path.dirname(this.cacheFilePath), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(env), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, this.cacheFilePath);
    } catch (err) {
      if (fs.existsSync(tmp)) fs.rmSync(tmp, { force: true });
      throw err;
    } finally {
      dpapiSec.fill(0);
      key?.fill(0);
    }
  }

  private decryptEnv(env: PersistedEnvelope, creds?: OfflineCacheCredentials): CacheBundle {
    if (!this.dpapi.isEncryptionAvailable()) throw cacheErr('CACHE_AUTH_FAILED', 'DPAPI ausente.');
    let dpapiSec: Buffer | null = null;
    let key: Buffer | null = null;
    try {
      const hex = this.dpapi.decryptString(Buffer.from(env.dpapiBlobB64, 'base64')).trim();
      if (!/^[a-f0-9]{64}$/i.test(hex)) throw cacheErr('CACHE_AUTH_FAILED', 'DPAPI corrupto.');
      dpapiSec = Buffer.from(hex, 'hex');
      key = this.deriveKey(
        dpapiSec,
        Buffer.from(env.kdfSaltB64, 'base64'),
        env.cachePolicy,
        env.kdfIterations,
        creds,
      );
      const dec = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.ivB64, 'base64'), {
        authTagLength: 16,
      });
      dec.setAAD(buildAad(env.userId, env.role, env.cachePolicy));
      dec.setAuthTag(Buffer.from(env.authTagB64, 'base64'));
      const plain = Buffer.concat([
        dec.update(Buffer.from(env.ciphertextB64, 'base64')),
        dec.final(),
      ]);
      const parsed = JSON.parse(plain.toString('utf8')) as CacheBundle;
      plain.fill(0);
      return parsed;
    } catch (err) {
      if (err instanceof OfflineCacheError) throw err;
      throw cacheErr('CACHE_AUTH_FAILED', 'Fallo de descifrado DPAPI/PBKDF2 en cache offline.');
    } finally {
      dpapiSec?.fill(0);
      key?.fill(0);
    }
  }

  hasCache(): boolean {
    return fs.existsSync(this.cacheFilePath);
  }

  /** Persiste snapshot completo verificando RN-13 y cifrado doble factor DPAPI + PBKDF2. */
  saveSnapshot(
    snapshot: SyncSnapshotPayload,
    creds?: OfflineCacheCredentials,
  ): Readonly<SyncSnapshotPayload> {
    assertPolicyAllowed(snapshot.role, snapshot.cachePolicy, snapshot.vaultEntries.length);
    const nowMs = this.now().getTime();
    const parsedIssued = Date.parse(snapshot.issuedAt);
    const issuedAtMs = Number.isFinite(parsedIssued) ? parsedIssued : nowMs;
    const ttlHours = snapshot.ttlHours > 0 ? snapshot.ttlHours : DEFAULT_OFFLINE_TTL_HOURS;
    const clean: SyncSnapshotPayload = {
      ...snapshot,
      ttlHours,
      notes: snapshot.role === 'ACCOUNTANT_WORKER' ? [] : snapshot.notes,
      vaultEntries: snapshot.cachePolicy === 'FULL_READONLY' ? snapshot.vaultEntries : [],
    };
    this.writeBundle(
      {
        snapshot: clean,
        meta: { issuedAtMs, ttlHours, lastSeenMonotonicMs: Math.max(nowMs, issuedAtMs) },
      },
      creds,
    );
    return deepFreeze(structuredClone(clean));
  }

  /** Lee copia inmutable validando integridad GCM, retroceso de reloj y TTL de 72 h. */
  readCache(creds?: OfflineCacheCredentials): Readonly<SyncSnapshotPayload> {
    if (!fs.existsSync(this.cacheFilePath)) throw cacheErr('CACHE_NOT_FOUND', 'Sin cache offline.');
    let env: PersistedEnvelope;
    try {
      env = JSON.parse(fs.readFileSync(this.cacheFilePath, 'utf8')) as PersistedEnvelope;
    } catch {
      this.purgeCache();
      throw cacheErr('CACHE_AUTH_FAILED', 'Archivo cache offline corrupto.');
    }
    const bundle = this.decryptEnv(env, creds);
    try {
      assertPolicyAllowed(
        bundle.snapshot.role,
        bundle.snapshot.cachePolicy,
        bundle.snapshot.vaultEntries.length,
      );
    } catch (err) {
      this.purgeCache();
      throw err;
    }
    const nowMs = this.now().getTime();
    if (nowMs < bundle.meta.lastSeenMonotonicMs - MAX_CLOCK_ROLLBACK_MS) {
      this.purgeCache();
      throw cacheErr('CACHE_CLOCK_ROLLBACK', 'Retroceso de reloj detectado; cache purgado.');
    }
    if (nowMs - bundle.meta.issuedAtMs > bundle.meta.ttlHours * 3_600_000) {
      this.purgeCache();
      throw cacheErr('CACHE_TTL_EXPIRED', 'TTL maximo (72 h) expirado; cache purgado.');
    }
    if (nowMs > bundle.meta.lastSeenMonotonicMs) {
      bundle.meta.lastSeenMonotonicMs = nowMs;
      this.writeBundle(bundle, creds);
    }
    return deepFreeze(bundle.snapshot);
  }

  /** Aplica delta unidireccional Servidor -> Cliente purgando clientes en revokedClientIds. */
  applyServerDelta(
    delta: SyncDeltaPayload,
    creds?: OfflineCacheCredentials,
  ): Readonly<SyncSnapshotPayload> {
    const cur = this.readCache(creds);
    assertPolicyAllowed(cur.role, delta.cachePolicy, delta.vaultEntries.length);
    const rev = new Set(delta.revokedClientIds);
    const clients = new Map(cur.clients.filter((c) => !rev.has(c.id)).map((c) => [c.id, c]));
    for (const c of delta.clients) {
      if (c.isDeleted || rev.has(c.id)) {
        rev.add(c.id);
        clients.delete(c.id);
      } else {
        clients.set(c.id, c);
      }
    }
    const notes = new Map(cur.notes.filter((n) => !rev.has(n.clientId)).map((n) => [n.id, n]));
    for (const n of delta.notes) if (!rev.has(n.clientId)) notes.set(n.id, n);
    const vaults = new Map(
      cur.vaultEntries.filter((v) => !rev.has(v.clientId)).map((v) => [v.id, v]),
    );
    for (const v of delta.vaultEntries) if (!rev.has(v.clientId)) vaults.set(v.id, v);

    return this.saveSnapshot(
      {
        ...cur,
        cachePolicy: delta.cachePolicy,
        syncSeq: Math.max(cur.syncSeq, delta.latestSyncSeq),
        issuedAt: delta.issuedAt,
        clients: [...clients.values()],
        notes: cur.role === 'ACCOUNTANT_WORKER' ? [] : [...notes.values()],
        vaultEntries: delta.cachePolicy === 'FULL_READONLY' ? [...vaults.values()] : [],
      },
      creds,
    );
  }

  /** Evalua revocacion al reconectar o ante sync:device_revoked y purga fisicamente si aplica. */
  reconcileOnReconnect(check: Pick<SyncRevocationCheckResult, 'revoked' | 'reason'>) {
    if (!check.revoked) return { purged: false };
    this.purgeCache();
    return { purged: true, reason: check.reason ?? 'REVOKED' };
  }

  /** Sobrescribe los bytes del cache en disco con 0x00 antes de eliminarlo. */
  purgeCache(): boolean {
    const dir = path.dirname(this.cacheFilePath);
    const base = path.basename(this.cacheFilePath);
    if (fs.existsSync(dir)) {
      for (const e of fs.readdirSync(dir)) {
        if (e.startsWith(`${base}.`) && e.endsWith('.tmp')) shredAndUnlink(path.join(dir, e));
      }
    }
    return shredAndUnlink(this.cacheFilePath);
  }
}
