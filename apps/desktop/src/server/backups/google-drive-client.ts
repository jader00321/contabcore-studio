import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { UserRole } from '@contabcore/shared';
import type Database from 'better-sqlite3';
import { recordBackupHistoryAndAudit } from './backup-history-repo';
import { computeFileSha256Hex, inspectCcbakHeader, type BackupTriggerMode } from './ccbak-packager';
import {
  buildDrivePkceAuthParams,
  DEFAULT_DRIVE_DAILY_KEEP,
  DEFAULT_DRIVE_WEEKLY_KEEP,
  DRIVE_FILES_URL,
  DRIVE_UPLOAD_URL,
  enforceDriveRetention,
  GOOGLE_DRIVE_BACKUP_FOLDER,
  GOOGLE_DRIVE_SCOPE,
  GoogleDriveBackupError,
  loadEncryptedDriveTokens,
  OAUTH_TOKEN_URL,
  saveEncryptedDriveTokens,
  type DriveBackupFileRef,
  type DriveRetentionPlan,
  type StoredDriveTokens,
} from './drive-token-store';

export * from './drive-token-store';

export type DriveFetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface GoogleDriveClientOptions {
  db: Database.Database;
  vmk: Buffer;
  tokenStorePath: string;
  clientId?: string;
  clientSecret?: string;
  fetchImpl?: DriveFetchLike;
  now?: () => Date;
}

/** Cliente Google Drive API v3 con OAuth 2.0 PKCE, almacen cifrado por VMK y carga resumible. */
export class GoogleDriveBackupClient {
  private readonly fetchImpl: DriveFetchLike;
  private readonly clientId: string;
  private readonly pendingPkce = new Map<string, { codeVerifier: string; redirectUri: string }>();
  private cachedFolderId: string | null = null;

  constructor(private readonly options: GoogleDriveClientOptions) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.clientId = options.clientId ?? 'contabcore-studio-desktop-pkce';
  }

  /** Retorna estado de vinculacion Drive sin exponer tokens en claro. */
  getStoredTokensStatus(): { linked: boolean; expiresAtIso: string | null; scope: string | null } {
    const tokens = loadEncryptedDriveTokens(this.options.tokenStorePath, this.options.vmk);
    return tokens
      ? { linked: true, expiresAtIso: tokens.expiresAtIso, scope: tokens.scope }
      : { linked: false, expiresAtIso: null, scope: null };
  }

  /** Retorna fecha ISO del ultimo respaldo GOOGLE_DRIVE exitoso o null si no existe. */
  getLastSuccessfulUploadAt(): string | null {
    const row = this.options.db
      .prepare(
        "SELECT created_at FROM backup_history WHERE target_type = 'GOOGLE_DRIVE' AND status IN ('EXITOSO', 'VERIFICADO') ORDER BY created_at DESC LIMIT 1",
      )
      .get() as { created_at?: string } | undefined;
    return row?.created_at ?? null;
  }

  /** Genera URL OAuth 2.0 PKCE S256 para loopback http://127.0.0.1:<port>/callback con scope drive.file. */
  createAuthorizationUrl(params?: { redirectPort?: number; state?: string }) {
    const pkce = buildDrivePkceAuthParams(this.clientId, params);
    this.pendingPkce.set(pkce.state, {
      codeVerifier: pkce.codeVerifier,
      redirectUri: pkce.redirectUri,
    });
    return pkce;
  }

  private async requestToken(params: Record<string, string>) {
    const body = new URLSearchParams({
      client_id: this.clientId,
      ...(this.options.clientSecret ? { client_secret: this.options.clientSecret } : {}),
      ...params,
    });
    const resp = await this.fetchImpl(OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!resp.ok)
      throw new GoogleDriveBackupError('DRIVE_OAUTH_FAILED', `OAuth error (${resp.status}).`);
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      token_type?: string;
      scope?: string;
    };
    if (!data.access_token)
      throw new GoogleDriveBackupError('DRIVE_OAUTH_FAILED', 'Respuesta sin access_token.');
    return data;
  }

  private async driveRequest(
    url: string,
    init: RequestInit,
    actionLabel: string,
  ): Promise<Response> {
    const resp = await this.fetchImpl(url, init);
    if (!resp.ok)
      throw new GoogleDriveBackupError('DRIVE_API_ERROR', `Error ${actionLabel} (${resp.status}).`);
    return resp;
  }

  /** Intercambia authorization code PKCE por tokens y los persiste cifrados con AES-256-GCM. */
  async exchangeAuthorizationCode(input: {
    code: string;
    state?: string;
    codeVerifier?: string;
    redirectUri?: string;
  }): Promise<{ linked: true; expiresAtIso: string; scope: string }> {
    const pending = input.state ? this.pendingPkce.get(input.state) : undefined;
    if (input.state && !pending && !input.codeVerifier) {
      throw new GoogleDriveBackupError('DRIVE_INVALID_STATE', 'Estado OAuth PKCE invalido.');
    }
    const codeVerifier = input.codeVerifier ?? pending?.codeVerifier;
    const redirectUri = input.redirectUri ?? pending?.redirectUri;
    if (!codeVerifier || !redirectUri) {
      throw new GoogleDriveBackupError(
        'DRIVE_OAUTH_FAILED',
        'Faltan codeVerifier o redirectUri PKCE.',
      );
    }
    if (input.state) this.pendingPkce.delete(input.state);

    const data = await this.requestToken({
      grant_type: 'authorization_code',
      code: input.code,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
    });
    const nowMs = (this.options.now?.() ?? new Date()).getTime();
    const expiresAtIso = new Date(nowMs + (data.expires_in ?? 3600) * 1000).toISOString();
    const scope = data.scope ?? GOOGLE_DRIVE_SCOPE;
    saveEncryptedDriveTokens(this.options.tokenStorePath, this.options.vmk, {
      accessToken: data.access_token!,
      refreshToken: data.refresh_token ?? null,
      tokenType: data.token_type ?? 'Bearer',
      scope,
      expiresAtIso,
    });
    return { linked: true, expiresAtIso, scope };
  }

  private async getValidAccessToken(): Promise<string> {
    const tokens = loadEncryptedDriveTokens(this.options.tokenStorePath, this.options.vmk);
    if (!tokens) throw new GoogleDriveBackupError('DRIVE_NOT_AUTHENTICATED', 'Drive no vinculado.');
    const nowMs = (this.options.now?.() ?? new Date()).getTime();
    if (Date.parse(tokens.expiresAtIso) > nowMs + 30_000) return tokens.accessToken;
    if (!tokens.refreshToken)
      throw new GoogleDriveBackupError('DRIVE_NOT_AUTHENTICATED', 'Sin refresh_token.');

    const refreshed = await this.requestToken({
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
    });
    const next: StoredDriveTokens = {
      ...tokens,
      accessToken: refreshed.access_token!,
      expiresAtIso: new Date(nowMs + (refreshed.expires_in ?? 3600) * 1000).toISOString(),
    };
    saveEncryptedDriveTokens(this.options.tokenStorePath, this.options.vmk, next);
    return next.accessToken;
  }

  /** Localiza o crea la carpeta ContabCore_Backups en Google Drive v3. */
  async ensureBackupFolder(): Promise<string> {
    if (this.cachedFolderId) return this.cachedFolderId;
    const token = await this.getValidAccessToken();
    const q = `name = '${GOOGLE_DRIVE_BACKUP_FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
    const searchResp = await this.driveRequest(
      `${DRIVE_FILES_URL}?q=${encodeURIComponent(q)}&fields=files(id,name)`,
      { method: 'GET', headers: { authorization: `Bearer ${token}` } },
      'buscando carpeta Drive',
    );
    const found = (await searchResp.json()) as { files?: Array<{ id: string }> };
    if (found.files?.[0]?.id) return (this.cachedFolderId = found.files[0].id);

    const createResp = await this.driveRequest(
      DRIVE_FILES_URL,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify({
          name: GOOGLE_DRIVE_BACKUP_FOLDER,
          mimeType: 'application/vnd.google-apps.folder',
        }),
      },
      'creando carpeta Drive',
    );
    const created = (await createResp.json()) as { id?: string };
    if (!created.id)
      throw new GoogleDriveBackupError('DRIVE_API_ERROR', 'Drive no devolvio id de carpeta.');
    return (this.cachedFolderId = created.id);
  }

  /** Sube un paquete .ccbak cifrado mediante sesion uploadType=resumable, registra historial y audita. */
  async uploadCcbakResumable(
    ccbakPath: string,
    metadata?: {
      triggerMode?: BackupTriggerMode;
      triggeredBy?: string | null;
      actorRole?: UserRole | null;
      originDeviceId?: string;
    },
  ) {
    const resolvedPath = path.resolve(ccbakPath);
    const inspected = inspectCcbakHeader(resolvedPath);
    const sha256 = computeFileSha256Hex(resolvedPath);
    const payloadBytes = fs.readFileSync(resolvedPath);
    const fileName = path.basename(resolvedPath);
    const sizeBytes = payloadBytes.length;
    const token = await this.getValidAccessToken();
    const folderId = await this.ensureBackupFolder();

    const initResp = await this.driveRequest(
      `${DRIVE_UPLOAD_URL}?uploadType=resumable`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json; charset=UTF-8',
          'x-upload-content-type': 'application/octet-stream',
          'x-upload-content-length': String(sizeBytes),
        },
        body: JSON.stringify({
          name: fileName,
          parents: [folderId],
          appProperties: { sha256, schemaVersion: inspected.header.schemaVersion },
        }),
      },
      'iniciando carga resumable',
    );
    const sessionUri = initResp.headers.get('location');
    if (!sessionUri)
      throw new GoogleDriveBackupError('DRIVE_API_ERROR', 'Drive no devolvio URI resumable.');

    const uploadResp = await this.driveRequest(
      sessionUri,
      {
        method: 'PUT',
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(sizeBytes),
        },
        body: new Uint8Array(payloadBytes),
      },
      'subiendo .ccbak',
    );
    const uploaded = (await uploadResp.json()) as { id?: string };
    const driveFileId = uploaded.id ?? `drive-${crypto.randomUUID()}`;
    const nowIso = (this.options.now?.() ?? new Date()).toISOString();
    const triggerMode: BackupTriggerMode = metadata?.triggerMode ?? 'MANUAL_SUPERADMIN';
    const originDeviceId = metadata?.originDeviceId ?? 'SERVER_MAIN';

    const historyId = recordBackupHistoryAndAudit(this.options.db, {
      targetType: 'GOOGLE_DRIVE',
      fileName,
      destinationPathOrId: driveFileId,
      sizeBytes,
      sha256,
      status: 'EXITOSO',
      triggerMode,
      triggeredBy: metadata?.triggeredBy,
      actorRole: metadata?.actorRole,
      originDeviceId,
      eventType: 'BACKUP_DRIVE_UPLOADED',
      summary: `Respaldo cifrado subido a Google Drive (${fileName})`,
      metadata: { driveFileId, fileName, sha256, sizeBytes, folderId },
      createdAt: nowIso,
    });
    return { historyId, driveFileId, fileName, sha256, sizeBytes };
  }

  /** Ejecuta retencion remota en Drive segun studio_settings (14 diarios / 4 semanales por defecto). */
  async pruneRemoteDriveBackups(overridePolicy?: {
    dailyKeep?: number;
    weeklyKeep?: number;
  }): Promise<DriveRetentionPlan> {
    const token = await this.getValidAccessToken();
    const folderId = await this.ensureBackupFolder();
    const row = this.options.db
      .prepare(
        "SELECT backup_retention_drive_daily, backup_retention_drive_weekly FROM studio_settings WHERE id = 'default'",
      )
      .get() as
      { backup_retention_drive_daily?: number; backup_retention_drive_weekly?: number } | undefined;
    const policy = {
      dailyKeep:
        overridePolicy?.dailyKeep ?? row?.backup_retention_drive_daily ?? DEFAULT_DRIVE_DAILY_KEEP,
      weeklyKeep:
        overridePolicy?.weeklyKeep ??
        row?.backup_retention_drive_weekly ??
        DEFAULT_DRIVE_WEEKLY_KEEP,
    };
    const q = `'${folderId}' in parents and trashed = false`;
    const listResp = await this.driveRequest(
      `${DRIVE_FILES_URL}?q=${encodeURIComponent(q)}&fields=files(id,name,createdTime)&orderBy=createdTime desc`,
      { method: 'GET', headers: { authorization: `Bearer ${token}` } },
      'listando Drive',
    );
    const listData = (await listResp.json()) as { files?: DriveBackupFileRef[] };
    const plan = enforceDriveRetention(listData.files ?? [], policy);
    for (const id of plan.deleteIds) {
      await this.driveRequest(
        `${DRIVE_FILES_URL}/${encodeURIComponent(id)}`,
        { method: 'DELETE', headers: { authorization: `Bearer ${token}` } },
        'eliminando excedente Drive',
      );
    }
    return plan;
  }
}
