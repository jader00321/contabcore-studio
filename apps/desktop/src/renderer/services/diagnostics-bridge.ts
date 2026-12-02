import type { AuditEventCategory, UserRole } from '@contabcore/shared';
import type {
  AuditChainVerifyResultDto,
  AuditLogsListResponse,
  AuthUserProfile,
  SanitizedLogsExportDto,
  SqliteDiagnosticCommandName,
  SqliteDiagnosticRunResultDto,
  SqliteDiagnosticsStatusDto,
} from '@contabcore/shared/contracts/api';
import { createBridgeTransport } from './bridge-transport';

export interface AuditLogsQueryInput {
  from?: string;
  to?: string;
  actorUserId?: string;
  eventType?: string;
  eventCategory?: AuditEventCategory;
  clientId?: string;
  limit?: number;
  offset?: number;
}

export interface AuditActorOptionDto {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
}

export interface TechSupportAuthSession {
  accessToken: string;
  user: AuthUserProfile;
}

export interface DiagnosticsBridge {
  listAuditLogs: (query?: AuditLogsQueryInput) => Promise<AuditLogsListResponse>;
  listAuditActorOptions?: () => Promise<AuditActorOptionDto[]>;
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

/** Construye adaptador IPC/HTTP de Diagnostico SQLite y Auditoria SHA-256 (sin mocks en Electron). */
export function createDiagnosticsBridge(
  overrides?: Partial<DiagnosticsBridge>,
  options?: DiagnosticsBridgeOptions,
): DiagnosticsBridge {
  const transport = createBridgeTransport(options);

  const defaults: DiagnosticsBridge = {
    listAuditLogs: async (q = {}) => {
      if (transport.isLiveMode) {
        return transport.request('GET', '/api/v1/audit/logs', undefined, { query: q });
      }
      return { total: 0, limit: q.limit ?? 50, offset: q.offset ?? 0, items: [] };
    },
    listAuditActorOptions: async () => {
      if (!transport.isLiveMode) return [];
      try {
        const res = await transport.request<{ items?: AuditActorOptionDto[] }>(
          'GET',
          '/api/v1/users',
        );
        return res.items ?? [];
      } catch {
        return [];
      }
    },
    verifyAuditChain: async () =>
      transport.isLiveMode
        ? transport.request('POST', '/api/v1/audit/verify-chain', {})
        : {
            valid: true,
            totalEntries: 0,
            brokenAtSeq: null,
            reason: null,
            verifiedAt: new Date().toISOString(),
          },
    getSqliteStatus: async (techToken) =>
      transport.isLiveMode
        ? transport.request('GET', '/api/v1/diagnostics/sqlite/status', undefined, {
            overrideToken: techToken ?? undefined,
          })
        : {
            journalMode: 'wal',
            dbSizeBytes: 0,
            walSizeBytes: 0,
            schemaVersion: '001',
            dbLocalPath: 'contabcore.sqlite',
            readOnlyUri: 'file:contabcore.sqlite?mode=ro',
            vaultEncryptionNote: 'Cifrado de seguridad activo en bóveda.',
          },
    authenticateTechSupport: async ({ username, technicalKey, deviceId }) => {
      if (!transport.isLiveMode) {
        if (technicalKey.trim().length < 6) throw new Error('Llave técnica inválida.');
        return {
          accessToken: 'local-tech-session-token',
          user: {
            id: '00000000-0000-4000-8000-000000000099',
            username: username.trim() || 'tech',
            fullName: 'Soporte Técnico',
            role: 'TECH_SUPPORT',
            canViewSecretsDirect: false,
            secretScope: 'NONE',
            offlineCachePolicy: 'DISABLED',
          },
        };
      }
      const res = await transport.request<{
        token?: string;
        accessToken?: string;
        user: AuthUserProfile;
      }>('POST', '/api/v1/auth/login', {
        username: username.trim(),
        password: technicalKey,
        deviceId: deviceId ?? 'LOCAL-SERVER-MAIN',
      });
      const accessToken = res.accessToken ?? res.token ?? '';
      if (res.user.role !== 'TECH_SUPPORT' || !accessToken) {
        throw new Error('La credencial no corresponde al rol Soporte Técnico.');
      }
      return { accessToken, user: res.user };
    },
    runSqliteCommand: async (command, techToken) =>
      transport.isLiveMode
        ? transport.request(
            'POST',
            '/api/v1/diagnostics/sqlite/run',
            { command },
            { overrideToken: techToken ?? undefined },
          )
        : {
            command,
            ok: true,
            durationMs: 4,
            executedAt: new Date().toISOString(),
            summary: `${command} ok`,
            details: 'ok',
          },
    exportSanitizedLogs: async (techToken) =>
      transport.isLiveMode
        ? transport.request('POST', '/api/v1/diagnostics/logs/export-sanitized', undefined, {
            overrideToken: techToken ?? undefined,
          })
        : {
            fileName: 'contabcore_sanitized_logs.json',
            sanitizedContent: '{}',
            redactedItemsCount: 0,
            exportedAt: new Date().toISOString(),
          },
  };

  return { ...defaults, ...overrides };
}
