import {
  Activity,
  CheckCircle2,
  Download,
  HardDrive,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type {
  SanitizedLogsExportDto,
  SqliteDiagnosticCommandName,
  SqliteDiagnosticRunResultDto,
  SqliteDiagnosticsStatusDto,
} from '@contabcore/shared/contracts/api';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { ExternalSqlitePathCard } from './ExternalSqlitePathCard';
import { TechSupportLoginGate } from './TechSupportLoginGate';

export interface SqliteMaintenanceConsoleProps {
  status: SqliteDiagnosticsStatusDto | null;
  loadingStatus: boolean;
  isTechAuthenticated: boolean;
  techUsername: string | null;
  authSubmitting: boolean;
  authError: string | null;
  isContingencyOffline: boolean;
  runningCommand: SqliteDiagnosticCommandName | 'export-logs' | null;
  lastCommandResult: SqliteDiagnosticRunResultDto | null;
  exportResult: SanitizedLogsExportDto | null;
  error: string | null;
  onRefreshStatus: () => void;
  onAuthenticateTech: (creds: { username: string; technicalKey: string }) => Promise<void>;
  onLockTechSession?: () => void;
  onRunCommand: (command: SqliteDiagnosticCommandName) => Promise<void>;
  onExportSanitizedLogs: () => Promise<void>;
}

const OPS: readonly [SqliteDiagnosticCommandName, string, string, string][] = [
  ['quick_check', 'sqlite-btn-quick-check', 'PRAGMA quick_check', 'Revision B-Tree.'],
  ['integrity_check', 'sqlite-btn-integrity-check', 'PRAGMA integrity_check', 'Chequeo integral.'],
  ['wal_checkpoint_truncate', 'sqlite-btn-wal-checkpoint', 'WAL Checkpoint', 'Consolida WAL.'],
  ['vacuum', 'sqlite-btn-vacuum', 'VACUUM + Backup', 'Respaldo previo.'],
];

const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
const OP_BTN =
  'flex flex-col items-start gap-1 rounded-lg border border-slate-300 bg-slate-50 p-3 text-left hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50';

/** Consola de diagnostico SQLite de lista blanca cerrada para TECH_SUPPORT (Pantalla 8B). */
export function SqliteMaintenanceConsole(p: SqliteMaintenanceConsoleProps) {
  const expGuard = getMutationGuardProps(p.isContingencyOffline, 'Exportar logs sanitizados');
  const cards = p.status
    ? ([
        ['Journal Mode', p.status.journalMode.toUpperCase(), Activity, 'text-emerald-700'],
        ['Tamano Base', kb(p.status.dbSizeBytes), HardDrive, 'text-blue-700'],
        ['Archivo WAL', kb(p.status.walSizeBytes), Sparkles, 'text-amber-700'],
        ['Schema SQLite', `v${p.status.schemaVersion}`, ShieldCheck, 'text-slate-700'],
      ] as const)
    : [];

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white p-3 shadow-sm">
        <div className="flex items-center gap-2">
          <Wrench className="h-4 w-4 text-slate-700" strokeWidth={1.75} />
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Consola Tecnica SQLite WAL (Lista Blanca)
            </h2>
            <p className="text-xs text-slate-600">
              Operaciones cerradas pre-autorizadas con auditoria SHA-256.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {p.isTechAuthenticated && p.onLockTechSession && p.techUsername && (
            <button
              type="button"
              onClick={p.onLockTechSession}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900"
            >
              <Lock className="h-3.5 w-3.5" strokeWidth={1.75} /> Cerrar sesion ({p.techUsername})
            </button>
          )}
          <button
            type="button"
            onClick={p.onRefreshStatus}
            disabled={p.loadingStatus}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${p.loadingStatus ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
            Refrescar salud
          </button>
        </div>
      </div>

      {p.status && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {cards.map(([label, val, Icon, tint]) => (
              <div key={label} className="rounded-xl border border-slate-300 bg-white p-3">
                <p className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                  <Icon className={`h-3.5 w-3.5 ${tint}`} strokeWidth={1.75} /> {label}
                </p>
                <p className="tabular-fiscal mt-1 font-mono text-sm font-bold text-slate-900">
                  {val}
                </p>
              </div>
            ))}
          </div>
          <ExternalSqlitePathCard status={p.status} />
        </>
      )}

      {!p.isTechAuthenticated ? (
        <TechSupportLoginGate
          isContingencyOffline={p.isContingencyOffline}
          submitting={p.authSubmitting}
          error={p.authError}
          onAuthenticate={p.onAuthenticateTech}
        />
      ) : (
        <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900">
            Operaciones aprobadas (TECH_SUPPORT)
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {OPS.map(([cmd, testId, label, desc]) => {
              const g = getMutationGuardProps(p.isContingencyOffline, desc);
              return (
                <button
                  key={cmd}
                  type="button"
                  data-testid={testId}
                  disabled={g.disabled || p.runningCommand !== null}
                  title={g.title}
                  onClick={() => void p.onRunCommand(cmd)}
                  className={OP_BTN}
                >
                  <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    {p.runningCommand === cmd && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {label}
                  </span>
                  <span className="text-[11px] text-slate-600">{desc}</span>
                </button>
              );
            })}
            <button
              type="button"
              data-testid="sqlite-btn-export-logs"
              disabled={expGuard.disabled || p.runningCommand !== null}
              title={expGuard.title}
              onClick={() => void p.onExportSanitizedLogs()}
              className="flex flex-col items-start gap-1 rounded-lg border border-blue-300 bg-blue-50 p-3 text-left hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex items-center gap-1.5 text-xs font-bold text-blue-950">
                {p.runningCommand === 'export-logs' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Exportar Logs Sanitizados
              </span>
              <span className="text-[11px] text-blue-800">
                Redacta RUCs, DNIs, correos y llaves.
              </span>
            </button>
          </div>
        </section>
      )}

      {p.error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {p.error}
        </div>
      )}

      {p.lastCommandResult && (
        <div
          data-testid="sqlite-command-result"
          className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950"
        >
          <p className="flex items-center gap-1.5 font-bold">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" strokeWidth={2} />
            {p.lastCommandResult.summary} ({p.lastCommandResult.durationMs} ms)
          </p>
          <p className="mt-1 font-mono text-[11px]">{p.lastCommandResult.details}</p>
          {p.lastCommandResult.preMaintenanceBackupPath && (
            <p className="mt-1 font-mono text-[11px]">
              Respaldo ({p.lastCommandResult.backupTriggerReason}):{' '}
              {p.lastCommandResult.preMaintenanceBackupPath}
            </p>
          )}
        </div>
      )}

      {p.exportResult && (
        <div
          data-testid="sqlite-export-logs-result"
          className="rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs text-slate-900"
        >
          <p className="font-semibold">
            Reporte sanitizado: {p.exportResult.fileName} ({p.exportResult.redactedItemsCount} datos
            redactados)
          </p>
          <pre className="mt-2 max-h-40 overflow-auto rounded-md border border-slate-200 bg-white p-2 font-mono text-[11px]">
            {p.exportResult.sanitizedContent}
          </pre>
        </div>
      )}
    </div>
  );
}
