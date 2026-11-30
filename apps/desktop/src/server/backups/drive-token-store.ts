import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { wipeBuffer } from '../crypto/vault-cipher';

export const GOOGLE_DRIVE_BACKUP_FOLDER = 'ContabCore_Backups';
export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
export const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
export const DEFAULT_DRIVE_DAILY_KEEP = 14;
export const DEFAULT_DRIVE_WEEKLY_KEEP = 4;
const TOKEN_AAD = Buffer.from('contabcore-drive-tokens-v1', 'utf8');
const TOKEN_HKDF_INFO = Buffer.from('contabcore-drive-oauth-v1', 'utf8');

/** Construye parametros PKCE S256 y la URL de autorizacion OAuth 2.0 loopback para Google Drive. */
export function buildDrivePkceAuthParams(
  clientId: string,
  params?: { redirectPort?: number; state?: string },
) {
  const redirectUri = `http://127.0.0.1:${params?.redirectPort ?? 48921}/callback`;
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier, 'ascii')
    .digest('base64url');
  const state = params?.state ?? crypto.randomBytes(16).toString('hex');
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_DRIVE_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
  });
  return {
    authUrl: `${OAUTH_AUTH_URL}?${query.toString()}`,
    state,
    codeVerifier,
    codeChallenge,
    codeChallengeMethod: 'S256' as const,
    redirectUri,
    scope: GOOGLE_DRIVE_SCOPE,
  };
}

export type GoogleDriveErrorCode =
  | 'DRIVE_NOT_AUTHENTICATED'
  | 'DRIVE_OAUTH_FAILED'
  | 'DRIVE_INVALID_STATE'
  | 'DRIVE_API_ERROR'
  | 'DRIVE_TOKEN_CORRUPTED';

/** Error tipado del cliente Google Drive OAuth 2.0 PKCE. */
export class GoogleDriveBackupError extends Error {
  constructor(
    public readonly code: GoogleDriveErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'GoogleDriveBackupError';
  }
}

export interface StoredDriveTokens {
  accessToken: string;
  refreshToken: string | null;
  tokenType: string;
  scope: string;
  expiresAtIso: string;
}

export interface DriveBackupFileRef {
  id: string;
  name: string;
  createdTime: string;
}

export interface DriveRetentionPlan {
  keep: DriveBackupFileRef[];
  remove: DriveBackupFileRef[];
  deleteIds: string[];
}

const deriveTokenKey = (vmk: Buffer): Buffer =>
  Buffer.from(crypto.hkdfSync('sha256', vmk, Buffer.alloc(0), TOKEN_HKDF_INFO, 32));

/** Persiste tokens OAuth cifrados con AES-256-GCM derivado de la VMK mediante escritura atomica. */
export function saveEncryptedDriveTokens(
  tokenStorePath: string,
  vmk: Buffer,
  tokens: StoredDriveTokens,
): void {
  const key = deriveTokenKey(vmk);
  const iv = crypto.randomBytes(12);
  const plainBuf = Buffer.from(JSON.stringify(tokens), 'utf8');
  const resolved = path.resolve(tokenStorePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const tmpPath = `${resolved}.${crypto.randomUUID()}.tmp`;
  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
    cipher.setAAD(TOKEN_AAD);
    const ct = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
    const env = {
      version: 1,
      alg: 'aes-256-gcm',
      ivBase64: iv.toString('base64'),
      authTagBase64: cipher.getAuthTag().toString('base64'),
      ciphertextBase64: ct.toString('base64'),
    };
    fs.writeFileSync(tmpPath, JSON.stringify(env), 'utf8');
    fs.renameSync(tmpPath, resolved);
  } catch (err) {
    if (fs.existsSync(tmpPath)) fs.rmSync(tmpPath, { force: true });
    throw err;
  } finally {
    wipeBuffer(key);
    wipeBuffer(plainBuf);
  }
}

/** Carga y descifra tokens OAuth de Google Drive desde disco verificando AuthTag GCM. */
export function loadEncryptedDriveTokens(
  tokenStorePath: string,
  vmk: Buffer,
): StoredDriveTokens | null {
  const resolved = path.resolve(tokenStorePath);
  if (!fs.existsSync(resolved)) return null;
  const key = deriveTokenKey(vmk);
  let plainBuf: Buffer | undefined;
  try {
    const raw = JSON.parse(fs.readFileSync(resolved, 'utf8')) as Record<string, string>;
    if (!raw.ivBase64 || !raw.authTagBase64 || !raw.ciphertextBase64) {
      throw new GoogleDriveBackupError('DRIVE_TOKEN_CORRUPTED', 'Almacen OAuth invalido.');
    }
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(raw.ivBase64, 'base64'),
      {
        authTagLength: 16,
      },
    );
    decipher.setAAD(TOKEN_AAD);
    decipher.setAuthTag(Buffer.from(raw.authTagBase64, 'base64'));
    plainBuf = Buffer.concat([
      decipher.update(Buffer.from(raw.ciphertextBase64, 'base64')),
      decipher.final(),
    ]);
    return JSON.parse(plainBuf.toString('utf8')) as StoredDriveTokens;
  } catch (err) {
    if (err instanceof GoogleDriveBackupError) throw err;
    throw new GoogleDriveBackupError('DRIVE_TOKEN_CORRUPTED', 'Tokens OAuth de Drive ilegibles.');
  } finally {
    wipeBuffer(key);
    wipeBuffer(plainBuf);
  }
}

function getIsoWeekKey(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  target.setUTCDate(target.getUTCDate() + 4 - (target.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/** Planifica retencion Drive manteniendo copias diarias recientes y cierres semanales (DOC-03 §7.2). */
export function enforceDriveRetention(
  files: readonly DriveBackupFileRef[],
  policy: { dailyKeep: number; weeklyKeep: number } = {
    dailyKeep: DEFAULT_DRIVE_DAILY_KEEP,
    weeklyKeep: DEFAULT_DRIVE_WEEKLY_KEEP,
  },
): DriveRetentionPlan {
  const dailyKeep = Math.max(0, Math.trunc(policy.dailyKeep));
  const weeklyKeep = Math.max(0, Math.trunc(policy.weeklyKeep));
  const sorted = [...files].sort(
    (a, b) => Date.parse(b.createdTime) - Date.parse(a.createdTime) || b.name.localeCompare(a.name),
  );
  const dailyKept = sorted.slice(0, dailyKeep);
  const dailyWeeks = new Set(dailyKept.map((f) => getIsoWeekKey(f.createdTime)));
  const weeklyKept: DriveBackupFileRef[] = [];
  const keptWeeklyWeeks = new Set<string>();
  const remove: DriveBackupFileRef[] = [];

  for (const candidate of sorted.slice(dailyKeep)) {
    const wk = getIsoWeekKey(candidate.createdTime);
    if (weeklyKept.length < weeklyKeep && !dailyWeeks.has(wk) && !keptWeeklyWeeks.has(wk)) {
      weeklyKept.push(candidate);
      keptWeeklyWeeks.add(wk);
    } else {
      remove.push(candidate);
    }
  }
  return { keep: [...dailyKept, ...weeklyKept], remove, deleteIds: remove.map((f) => f.id) };
}
