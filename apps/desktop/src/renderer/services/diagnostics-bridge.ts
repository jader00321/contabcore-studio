import type {
  AuditChainVerifyResultDto,
  AuditLogsListResponse,
  AuthUserProfile,
  SanitizedLogsExportDto,
  SqliteDiagnosticCommandName,
  SqliteDiagnosticRunResultDto,
  SqliteDiagnosticsStatusDto,
} from '@contabcore/shared/contracts/api';

export interface AuditLogsQueryInput {
  from?: string;
  to?: string;
  actorUserId?: string;
  eventType?: string;
  clientId?: string;
  limit?: number;
  offset?: number;
}

export interface TechSupportAuthSession {
  accessToken: string;
  user: AuthUserProfile;
}

export interface DiagnosticsBridge {
  listAuditLogs: (query?: AuditLogsQueryInput) => Promise<AuditLogsListResponse>;
  verifyAuditChain: () => Promise<AuditChainVerifyResultDto>;
  getSqliteStatus: (techToken?: string | null) => Promise<SqliteDiagnosticsStatusDto>;
  authenticateTechSupport: (input: {
    username: string;
    technicalKey: string;
    deviceId?: string;
  }) => Promise<TechSupportAuthSession>;
  runSqliteCommand: (
    command: SqliteDiagnosticCommandName,
    techToken?: string | null,
  ) => Promise<SqliteDiagnosticRunResultDto>;
  exportSanitizedLogs: (techToken?: string | null) => Promise<SanitizedLogsExportDto>;
}

export interface DiagnosticsBridgeOptions {
  baseUrl?: string;
  getAccessToken?: () => string | null;
}

async function reqJson<T>(
  url: string,
  method: 'GET' | 'POST',
  token: string | null | undefined,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
  if (!res.ok) throw new Error(data.message ?? data.error ?? `HTTP ${res.status}`);
  return data as T;
}

/** Construye adaptador HTTP/IPC seguro de Diagnostico SQLite y Auditoria SHA-256 (Pantalla 8). */
export function createDiagnosticsBridge(
  overrides?: Partial<DiagnosticsBridge>,
  options?: DiagnosticsBridgeOptions,
): DiagnosticsBridge {
  const base = options?.baseUrl?.replace(/\/$/, '');
  const tok = (t?: string | null) => t ?? options?.getAccessToken?.() ?? null;
  const defaults: DiagnosticsBridge = {
    listAuditLogs: async (q = {}) => {
      if (!base) return { total: 0, limit: q.limit ?? 50, offset: q.offset ?? 0, items: [] };
      const qs = new URLSearchParams(
        Object.entries(q).flatMap(([k, v]) => (v !== undefined ? [[k, String(v)]] : [])),
      ).toString();
      return reqJson(`${base}/api/v1/audit/logs${qs ? `?${qs}` : ''}`, 'GET', tok());
    },
    verifyAuditChain: async () =>
      base
        ? reqJson(`${base}/api/v1/audit/verify-chain`, 'POST', tok())
        : {
            valid: true,
            totalEntries: 0,
            brokenAtSeq: null,
            reason: null,
            verifiedAt: new Date().toISOString(),
          },
    getSqliteStatus: async (t) =>
      base
        ? reqJson(`${base}/api/v1/diagnostics/sqlite/status`, 'GET', tok(t))
        : {
            journalMode: 'wal',
            dbSizeBytes: 0,
            walSizeBytes: 0,
            schemaVersion: '001',
            dbLocalPath: 'contabcore.sqlite',
            readOnlyUri: 'file:contabcore.sqlite?mode=ro',
            vaultEncryptionNote: 'Cifrado AES-256-GCM activo en vault_entries.',
          },
    authenticateTechSupport: async ({ username, technicalKey, deviceId }) => {
      if (!base) {
        if (technicalKey.trim().length < 6) throw new Error('Llave tecnica invalida.');
        return {
          accessToken: 'local-tech-session-token',
          user: {
            id: '00000000-0000-4000-8000-000000000099',
            username: username.trim() || 'tech',
            fullName: 'Soporte Tecnico',
            role: 'TECH_SUPPORT',
            canViewSecretsDirect: false,
            secretScope: 'NONE',
            offlineCachePolicy: 'DISABLED',
          },
        };
      }
      const res = await reqJson<{ token?: string; accessToken?: string; user: AuthUserProfile }>(
        `${base}/api/v1/auth/login`,
        'POST',
        null,
        {
          username: username.trim(),
          password: technicalKey,
          deviceId: deviceId ?? 'LOCAL-SERVER-MAIN',
        },
      );
      const accessToken = res.accessToken ?? res.token ?? '';
      if (res.user.role !== 'TECH_SUPPORT' || !accessToken) {
        throw new Error('La credencial no corresponde al rol TECH_SUPPORT.');
      }
      return { accessToken, user: res.user };
    },
    runSqliteCommand: async (command, t) =>
      base
        ? reqJson(`${base}/api/v1/diagnostics/sqlite/run`, 'POST', tok(t), { command })
        : {
            command,
            ok: true,
            durationMs: 4,
            executedAt: new Date().toISOString(),
            summary: `${command} ok`,
            details: 'ok',
          },
    exportSanitizedLogs: async (t) =>
      base
        ? reqJson(`${base}/api/v1/diagnostics/logs/export-sanitized`, 'POST', tok(t))
        : {
            fileName: 'contabcore_sanitized_logs.json',
            sanitizedContent: '{}',
            redactedItemsCount: 0,
            exportedAt: new Date().toISOString(),
          },
  };
  return { ...defaults, ...overrides };
}
