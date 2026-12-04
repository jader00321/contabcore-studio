import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Filter, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  formatAuditEventLabel,
  getAuditEventCategoryOptionsForRole,
  isValidIsoCalendarDate,
  type AuditEventCategory,
} from '@contabcore/shared';
import type {
  AuditChainVerifyResultDto,
  AuditLogsListResponse,
  AuthUserProfile,
} from '@contabcore/shared/contracts/api';
import { getMutationGuardProps } from '../../services/contingency-guard';
import type { AuditActorOptionDto, AuditLogsQueryInput } from '../../services/diagnostics-bridge';
import { formatPeruDateTime, formatUserRoleLabel } from '../../services/ui-labels';

export interface AuditChainViewerProps {
  currentUser: AuthUserProfile;
  isContingencyOffline: boolean;
  logsData: AuditLogsListResponse | null;
  actorOptions?: readonly AuditActorOptionDto[];
  loading: boolean;
  error: string | null;
  filters: AuditLogsQueryInput;
  verifyResult: AuditChainVerifyResultDto | null;
  verifying: boolean;
  onFiltersChange: (next: AuditLogsQueryInput) => void;
  onRefresh: () => void;
  onVerifyChain: () => void;
}

function limaDateToUtcBoundary(ymd: string, boundary: 'start' | 'end'): string | undefined {
  const clean = ymd.trim();
  if (!clean || !isValidIsoCalendarDate(clean)) return undefined;
  const suffix = boundary === 'start' ? 'T00:00:00.000-05:00' : 'T23:59:59.999-05:00';
  const parsedMs = Date.parse(`${clean}${suffix}`);
  return Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : undefined;
}

function utcBoundaryToLimaDate(isoUtc: string | undefined): string {
  if (!isoUtc) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoUtc)) return isoUtc;
  const ms = Date.parse(isoUtc);
  if (!Number.isFinite(ms)) return '';
  const shifted = new Date(ms - 5 * 3600_000);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${p2(shifted.getUTCMonth() + 1)}-${p2(shifted.getUTCDate())}`;
}

/** Visor estricto append-only de audit_logs y verificador SHA-256 (sin edicion ni borrado). */
export function AuditChainViewer({
  currentUser,
  isContingencyOffline,
  logsData,
  actorOptions = [],
  loading,
  error,
  filters,
  verifyResult,
  verifying,
  onFiltersChange,
  onRefresh,
  onVerifyChain,
}: AuditChainViewerProps) {
  const isSuperAdmin = currentUser.role === 'SUPERADMIN';
  const verifyGuard = getMutationGuardProps(isContingencyOffline, 'Verificar integridad');
  const items = logsData?.items ?? [];
  const categoryOptions = useMemo(
    () => getAuditEventCategoryOptionsForRole(currentUser.role),
    [currentUser.role],
  );
  const actorNameById = useMemo(
    () => new Map(actorOptions.map((u) => [u.id, u.fullName])),
    [actorOptions],
  );

  return (
    <div className="flex flex-1 flex-col gap-3 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white p-3 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Bitácora de Seguridad Inmutable</h2>
          <p className="text-xs text-slate-600">
            {isSuperAdmin
              ? 'Vista global completa con verificación criptográfica de integridad.'
              : 'Vista operativa de equipo: eventos técnicos, bóveda y acciones del Jefe del Estudio excluidos.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
            Actualizar
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              data-testid="audit-verify-chain-btn"
              disabled={verifyGuard.disabled || verifying}
              title={verifyGuard.title}
              onClick={onVerifyChain}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {verifying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              Verificar cadena SHA-256
            </button>
          )}
        </div>
      </div>

      {verifyResult && (
        <div
          role={verifyResult.valid ? 'status' : 'alert'}
          data-testid={verifyResult.valid ? 'audit-chain-valid-alert' : 'audit-chain-broken-alert'}
          className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs ${
            verifyResult.valid
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-400 bg-red-50 text-red-900'
          }`}
        >
          {verifyResult.valid ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" strokeWidth={2} />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" strokeWidth={2} />
          )}
          <div>
            <p className="font-bold">
              {verifyResult.valid
                ? `Cadena criptográfica íntegra (${verifyResult.totalEntries} asientos verificados)`
                : `ALERTA CRÍTICA: ruptura criptográfica detectada en seq #${verifyResult.brokenAtSeq ?? '?'}`}
            </p>
            <p className="mt-0.5 text-[11px]">
              {verifyResult.valid
                ? `Verificación completada: ${formatPeruDateTime(verifyResult.verifiedAt)}`
                : (verifyResult.reason ?? 'Discrepancia de secuencia o integridad en bitácora.')}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-300 bg-white p-3 sm:grid-cols-5">
        <label className="block text-[11px] font-medium text-slate-700">
          Categoría de Evento
          <select
            data-testid="audit-filter-category-select"
            value={filters.eventCategory ?? ''}
            onChange={(e) =>
              onFiltersChange({
                ...filters,
                eventCategory: (e.target.value || undefined) as AuditEventCategory | undefined,
                eventType: undefined,
                offset: 0,
              })
            }
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
          >
            <option value="">Todas las categorías</option>
            {categoryOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-[11px] font-medium text-slate-700">
          Desde (Hora Perú)
          <input
            type="date"
            data-testid="audit-filter-from-input"
            value={utcBoundaryToLimaDate(filters.from)}
            onChange={(e) =>
              onFiltersChange({
                ...filters,
                from: limaDateToUtcBoundary(e.target.value, 'start'),
                offset: 0,
              })
            }
            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1 text-xs"
          />
        </label>

        <label className="block text-[11px] font-medium text-slate-700">
          Hasta (Hora Perú)
          <input
            type="date"
            data-testid="audit-filter-to-input"
            value={utcBoundaryToLimaDate(filters.to)}
            onChange={(e) =>
              onFiltersChange({
                ...filters,
                to: limaDateToUtcBoundary(e.target.value, 'end'),
                offset: 0,
              })
            }
            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1 text-xs"
          />
        </label>

        <label className="block text-[11px] font-medium text-slate-700">
          Usuario / Actor
          <select
            data-testid="audit-filter-actor-select"
            value={filters.actorUserId ?? ''}
            onChange={(e) =>
              onFiltersChange({
                ...filters,
                actorUserId: e.target.value || undefined,
                offset: 0,
              })
            }
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
          >
            <option value="">Todos los usuarios</option>
            <option value="SYSTEM">Sistema (automático)</option>
            {actorOptions.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName} — {formatUserRoleLabel(u.role)}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-end">
          <button
            type="button"
            data-testid="audit-filter-clear-btn"
            onClick={() => onFiltersChange({ limit: 50, offset: 0 })}
            className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Filter className="h-3.5 w-3.5" strokeWidth={1.75} />
            Limpiar filtros
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {error}
        </div>
      )}

      <div className="flex-1 overflow-auto rounded-xl border border-slate-300 bg-white shadow-sm">
        <table
          data-testid="audit-logs-table"
          className="min-w-full border-collapse text-left text-xs"
        >
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
            <tr>
              <th className="px-3 py-2">Seq</th>
              <th className="px-3 py-2">Fecha (Hora Perú)</th>
              <th className="px-3 py-2">Evento</th>
              <th className="px-3 py-2">Actor / Rol</th>
              <th className="px-3 py-2">Resumen</th>
              <th className="px-3 py-2">Hash SHA-256</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {loading && items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                  Cargando bitácora inmutable...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                  Sin asientos de auditoría para los filtros actuales.
                </td>
              </tr>
            ) : (
              items.map((row) => {
                const actorName = row.actorUserId ? actorNameById.get(row.actorUserId) : null;
                const roleLabel = row.actorRole
                  ? formatUserRoleLabel(row.actorRole)
                  : 'Sistema (automático)';
                return (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="tabular-fiscal whitespace-nowrap px-3 py-2 font-mono font-semibold text-slate-900">
                      #{row.seq}
                    </td>
                    <td className="tabular-fiscal whitespace-nowrap px-3 py-2 text-[11px] text-slate-600">
                      {formatPeruDateTime(row.createdAt)}
                    </td>
                    <td
                      title={row.eventType}
                      className="px-3 py-2 text-xs font-semibold text-brand-text"
                    >
                      {formatAuditEventLabel(row.eventType)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-700">
                      {actorName ? `${actorName} (${roleLabel})` : roleLabel}
                    </td>
                    <td className="px-3 py-2 text-slate-800">{row.summary}</td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-600">
                      {row.entryHash.slice(0, 14)}...
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
