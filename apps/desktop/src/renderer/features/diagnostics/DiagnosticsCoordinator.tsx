import { useCallback, useEffect, useMemo, useState } from 'react';
import { Database, FileCheck2, ShieldAlert } from 'lucide-react';
import type {
  AuditChainVerifyResultDto,
  AuditLogsListResponse,
  AuthUserProfile,
  SanitizedLogsExportDto,
  SqliteDiagnosticCommandName,
  SqliteDiagnosticRunResultDto,
  SqliteDiagnosticsStatusDto,
} from '@contabcore/shared/contracts/api';
import {
  createDiagnosticsBridge,
  type AuditLogsQueryInput,
  type DiagnosticsBridge,
  type TechSupportAuthSession,
} from '../../services/diagnostics-bridge';
import { AuditChainViewer } from './AuditChainViewer';
import { SqliteMaintenanceConsole } from './SqliteMaintenanceConsole';
import { formatUserRoleLabel } from '../../services/ui-labels';

export interface DiagnosticsCoordinatorProps {
  currentUser: AuthUserProfile;
  activeRoute: 'audit' | 'sqlite-console';
  isContingencyOffline: boolean;
  diagnosticsBridge?: DiagnosticsBridge;
  onNavigateRoute?: (route: 'audit' | 'sqlite-console') => void;
}

/** Coordinador de Pantalla 8: Auditoria Inmutable (8A) y Consola SQLite TECH_SUPPORT (8B). */
export function DiagnosticsCoordinator({
  currentUser,
  activeRoute,
  isContingencyOffline,
  diagnosticsBridge: providedBridge,
  onNavigateRoute,
}: DiagnosticsCoordinatorProps) {
  const bridge = useMemo(() => providedBridge ?? createDiagnosticsBridge(), [providedBridge]);

  const canViewAudit =
    currentUser.role === 'SUPERADMIN' || currentUser.role === 'OPERATIONAL_ADMIN';
  const canViewSqlite = currentUser.role === 'SUPERADMIN' || currentUser.role === 'TECH_SUPPORT';

  const [techSession, setTechSession] = useState<TechSupportAuthSession | null>(null);
  const [filters, setFilters] = useState<AuditLogsQueryInput>({ limit: 50, offset: 0 });
  const [logsData, setLogsData] = useState<AuditLogsListResponse | null>(null);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);
  const [verifyResult, setVerifyResult] = useState<AuditChainVerifyResultDto | null>(null);

  const [sqliteStatus, setSqliteStatus] = useState<SqliteDiagnosticsStatusDto | null>(null);
  const [loadingSqlite, setLoadingSqlite] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [runningCommand, setRunningCommand] = useState<
    SqliteDiagnosticCommandName | 'export-logs' | null
  >(null);
  const [lastCommandResult, setLastCommandResult] = useState<SqliteDiagnosticRunResultDto | null>(
    null,
  );
  const [exportResult, setExportResult] = useState<SanitizedLogsExportDto | null>(null);
  const [sqliteError, setSqliteError] = useState<string | null>(null);

  useEffect(() => {
    setTechSession(null);
    setAuthError(null);
    setLastCommandResult(null);
    setExportResult(null);
  }, [currentUser.id, currentUser.role]);

  const loadAuditLogs = useCallback(async () => {
    if (!canViewAudit || activeRoute !== 'audit') return;
    setLoadingLogs(true);
    setAuditError(null);
    try {
      const data = await bridge.listAuditLogs(filters);
      setLogsData(data);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Error al cargar bitácora de auditoría.');
    } finally {
      setLoadingLogs(false);
    }
  }, [activeRoute, bridge, canViewAudit, filters]);

  const loadSqliteStatus = useCallback(async () => {
    if (!canViewSqlite || activeRoute !== 'sqlite-console') return;
    setLoadingSqlite(true);
    setSqliteError(null);
    try {
      const status = await bridge.getSqliteStatus(techSession?.accessToken);
      setSqliteStatus(status);
    } catch (err) {
      setSqliteError(
        err instanceof Error ? err.message : 'No se pudo consultar el estado de la base de datos.',
      );
    } finally {
      setLoadingSqlite(false);
    }
  }, [activeRoute, bridge, canViewSqlite, techSession?.accessToken]);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  useEffect(() => {
    void loadSqliteStatus();
  }, [loadSqliteStatus]);

  const handleVerifyChain = async () => {
    setVerifyingChain(true);
    setAuditError(null);
    try {
      const result = await bridge.verifyAuditChain();
      setVerifyResult(result);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Error al verificar cadena SHA-256.');
    } finally {
      setVerifyingChain(false);
    }
  };

  const handleAuthenticateTech = async (creds: { username: string; technicalKey: string }) => {
    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const session = await bridge.authenticateTechSupport(creds);
      setTechSession(session);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Credencial de soporte técnico rechazada.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleRunCommand = async (command: SqliteDiagnosticCommandName) => {
    setRunningCommand(command);
    setSqliteError(null);
    try {
      const res = await bridge.runSqliteCommand(command, techSession?.accessToken);
      setLastCommandResult(res);
      await loadSqliteStatus();
    } catch (err) {
      setSqliteError(
        err instanceof Error
          ? err.message
          : 'Operación de mantenimiento rechazada por el servidor.',
      );
    } finally {
      setRunningCommand(null);
    }
  };

  const handleExportLogs = async () => {
    setRunningCommand('export-logs');
    setSqliteError(null);
    try {
      const exported = await bridge.exportSanitizedLogs(techSession?.accessToken);
      setExportResult(exported);
    } catch (err) {
      setSqliteError(err instanceof Error ? err.message : 'Error al exportar logs sanitizados.');
    } finally {
      setRunningCommand(null);
    }
  };

  const isRouteAllowed =
    (activeRoute === 'audit' && canViewAudit) ||
    (activeRoute === 'sqlite-console' && canViewSqlite);

  if (!isRouteAllowed) {
    return (
      <section
        data-testid="diagnostics-access-denied"
        className="flex flex-1 flex-col items-center justify-center rounded-xl border border-red-300 bg-red-50/70 p-8 text-center"
      >
        <ShieldAlert className="mb-3 h-8 w-8 text-red-700" strokeWidth={1.75} />
        <p className="text-sm font-bold text-red-900">
          Acceso restringido para el rol {formatUserRoleLabel(currentUser.role)}
        </p>
        <p className="mt-1 text-xs text-red-800">
          La bitácora de auditoría y la consola técnica requieren privilegios autorizados.
        </p>
      </section>
    );
  }

  const isTechAuthenticated =
    currentUser.role === 'TECH_SUPPORT' || techSession?.user.role === 'TECH_SUPPORT';
  const techUsername =
    currentUser.role === 'TECH_SUPPORT'
      ? currentUser.username
      : (techSession?.user.username ?? null);

  return (
    <div className="flex flex-1 flex-col gap-3">
      {(canViewAudit || canViewSqlite) && (
        <div className="flex flex-wrap items-center gap-2">
          {canViewAudit && (
            <button
              type="button"
              onClick={() => onNavigateRoute?.('audit')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                activeRoute === 'audit'
                  ? 'border-brand bg-brand text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <FileCheck2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              8A Auditoría Inmutable
            </button>
          )}
          {canViewSqlite && (
            <button
              type="button"
              onClick={() => onNavigateRoute?.('sqlite-console')}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                activeRoute === 'sqlite-console'
                  ? 'border-brand bg-brand text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Database className="h-3.5 w-3.5" strokeWidth={1.75} />
              8B Consola Técnica
            </button>
          )}
        </div>
      )}

      {activeRoute === 'audit' ? (
        <AuditChainViewer
          currentUser={currentUser}
          isContingencyOffline={isContingencyOffline}
          logsData={logsData}
          loading={loadingLogs}
          error={auditError}
          filters={filters}
          verifyResult={verifyResult}
          verifying={verifyingChain}
          onFiltersChange={setFilters}
          onRefresh={() => void loadAuditLogs()}
          onVerifyChain={() => void handleVerifyChain()}
        />
      ) : (
        <SqliteMaintenanceConsole
          status={sqliteStatus}
          loadingStatus={loadingSqlite}
          isTechAuthenticated={isTechAuthenticated}
          techUsername={techUsername}
          authSubmitting={authSubmitting}
          authError={authError}
          isContingencyOffline={isContingencyOffline}
          runningCommand={runningCommand}
          lastCommandResult={lastCommandResult}
          exportResult={exportResult}
          error={sqliteError}
          onRefreshStatus={() => void loadSqliteStatus()}
          onAuthenticateTech={handleAuthenticateTech}
          onLockTechSession={techSession ? () => setTechSession(null) : undefined}
          onRunCommand={handleRunCommand}
          onExportSanitizedLogs={handleExportLogs}
        />
      )}
    </div>
  );
}
