import { useState } from 'react';
import { ChevronDown, ChevronRight, HardDrive, ShieldCheck } from 'lucide-react';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import type {
  DryRunReport,
  DuplicateResolutionDecision,
  RucPendingResolution,
} from './importer-ui-types';
import { buildStep4SummaryModel } from './importer-wizard-helpers';
import { DuplicateConsoleSideBySide } from './DuplicateConsoleSideBySide';
import { MissingRucAndDniTray } from './MissingRucAndDniTray';

export interface Step4DryRunSummaryProps {
  report: DryRunReport;
  duplicateDecisions: Record<string, DuplicateResolutionDecision>;
  rucResolutions: Record<string, RucPendingResolution>;
  dniFixConfirmations: Record<string, boolean>;
  unresolvedDuplicatesCount: number;
  unresolvedRucsCount: number;
  canCommit: boolean;
  isOffline: boolean;
  isCommitting: boolean;
  onDecideDuplicate: (groupKey: string, decision: DuplicateResolutionDecision) => void;
  onDecideDuplicatesBatch?: (decisions: Record<string, DuplicateResolutionDecision>) => void;
  onResolveRuc: (rowKey: string, resolution: RucPendingResolution) => void;
  onResolveRucsBatch?: (resolutions: Record<string, RucPendingResolution>) => void;
  onConfirmDniFix: (warningKey: string, confirmed: boolean) => void;
  onPrev: () => void;
  onCommit: () => void;
}

/** Paso 4: 3 tarjetas resumen limpias, detalle desplegable, duplicados, bandeja RUC y Respaldo Preventivo. */
export function Step4DryRunSummary(p: Step4DryRunSummaryProps) {
  const [tab, setTab] = useState<'dups' | 'rucs'>(
    p.unresolvedDuplicatesCount > 0 ? 'dups' : 'rucs',
  );
  const [showAutoCleanDetails, setShowAutoCleanDetails] = useState(false);
  const summary = buildStep4SummaryModel(
    p.report,
    p.unresolvedDuplicatesCount,
    p.unresolvedRucsCount,
  );
  const pendingTabCount =
    p.unresolvedRucsCount + summary.dniAlertsCount + summary.formulaAlertsCount;
  const commitDisabled =
    !p.canCommit ||
    p.unresolvedDuplicatesCount > 0 ||
    p.unresolvedRucsCount > 0 ||
    p.isOffline ||
    p.isCommitting;

  return (
    <div data-testid="importer-step-4" className="min-w-0 space-y-4">
      <p
        data-testid="importer-step-guide"
        className="min-w-0 break-words rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
      >
        Paso 4 de 4: Revisa el resumen, decide los duplicados y completa las filas sin RUC para
        confirmar la importación.
      </p>

      <div className="grid min-w-0 gap-3 md:grid-cols-3">
        <div
          data-testid="importer-step4-card-ready"
          className="min-w-0 space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs"
        >
          <p className="font-bold text-emerald-950">Listas para guardar</p>
          <p className="tabular-fiscal text-2xl font-bold text-emerald-900">
            {summary.readyTotalCount}
          </p>
          <p className="tabular-fiscal text-[11px] font-medium text-emerald-900">
            +{summary.newClientsCount} nuevas · ~{summary.updateClientsCount} por actualizar
          </p>
          <button
            type="button"
            data-testid="importer-autoclean-details-toggle"
            aria-expanded={showAutoCleanDetails}
            onClick={() => setShowAutoCleanDetails((v) => !v)}
            className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-semibold text-emerald-900 underline-offset-2 hover:underline"
          >
            {showAutoCleanDetails ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            Ver detalle de limpieza automática ({summary.autoCleanTotalCount})
          </button>
          {showAutoCleanDetails && (
            <ul
              data-testid="importer-autoclean-details-box"
              className="mt-1 space-y-0.5 rounded-lg border border-emerald-200 bg-white/90 px-2.5 py-2 text-[11px] text-slate-700"
            >
              {summary.autoCleanItems.map((item) => (
                <li key={item.label} className="tabular-fiscal flex justify-between gap-2">
                  <span>{item.label}</span>
                  <span className="font-semibold text-slate-900">{item.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div
          data-testid="importer-step4-card-duplicates"
          className={`min-w-0 space-y-1.5 rounded-xl border p-3.5 text-xs ${
            summary.unresolvedDuplicatesCount > 0
              ? 'border-amber-300 bg-amber-50/70 text-amber-950'
              : 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
          }`}
        >
          <p className="font-bold">Duplicados por decidir</p>
          <p className="tabular-fiscal text-xl font-bold">
            {summary.unresolvedDuplicatesCount > 0
              ? `${summary.unresolvedDuplicatesCount} pendientes`
              : 'Todos resueltos'}
          </p>
          <p className="text-[11px] opacity-90">
            {summary.duplicatesDetected === 0
              ? 'Sin RUC repetidos en este archivo ni en el estudio.'
              : `${summary.duplicatesDetected} grupos detectados para comparar.`}
          </p>
        </div>

        <div
          data-testid="importer-step4-card-rucs"
          className={`min-w-0 space-y-1.5 rounded-xl border p-3.5 text-xs ${
            summary.unresolvedRucsCount > 0
              ? 'border-amber-300 bg-amber-50/70 text-amber-950'
              : 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
          }`}
        >
          <p className="font-bold">Filas sin RUC o con RUC errado</p>
          <p className="tabular-fiscal text-xl font-bold">
            {summary.unresolvedRucsCount > 0
              ? `${summary.unresolvedRucsCount} pendientes`
              : 'Todas resueltas'}
          </p>
          <p className="text-[11px] opacity-90">
            {summary.dniAlertsCount + summary.formulaAlertsCount > 0
              ? `Además: ${summary.dniAlertsCount} alertas de DNI · ${summary.formulaAlertsCount} fórmulas limpiadas.`
              : `${summary.pendingRucTotal} filas observadas en esta revisión.`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          data-testid="importer-tab-duplicates"
          onClick={() => setTab('dups')}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === 'dups' ? 'bg-brand text-white' : 'border border-slate-300 bg-white text-slate-700'}`}
        >
          Consola de Duplicados ({p.report.duplicateGroups.length})
        </button>
        <button
          type="button"
          data-testid="importer-tab-pending-ruc"
          onClick={() => setTab('rucs')}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === 'rucs' ? 'bg-brand text-white' : 'border border-slate-300 bg-white text-slate-700'}`}
        >
          Observaciones ({pendingTabCount}: {p.unresolvedRucsCount} RUC · {summary.dniAlertsCount}{' '}
          DNI · {summary.formulaAlertsCount} Fórmulas)
        </button>
      </div>

      {tab === 'dups' ? (
        <DuplicateConsoleSideBySide
          groups={p.report.duplicateGroups}
          decisions={p.duplicateDecisions}
          onDecide={p.onDecideDuplicate}
          onDecideMany={p.onDecideDuplicatesBatch}
        />
      ) : (
        <MissingRucAndDniTray
          pendingRucRows={p.report.pendingRucRows}
          rucResolutions={p.rucResolutions}
          warnings={p.report.warnings}
          dniFixConfirmations={p.dniFixConfirmations}
          omittedTitleSeparators={p.report.omittedTitleSeparators}
          onResolveRuc={p.onResolveRuc}
          onResolveRucsBatch={p.onResolveRucsBatch}
          onConfirmDniFix={p.onConfirmDniFix}
        />
      )}

      <div
        data-testid="importer-pre-import-notice"
        className="flex min-w-0 items-start gap-2 rounded-lg border border-brand-border bg-brand-soft px-3 py-2.5 text-xs text-brand-text"
      >
        <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={1.75} />
        <div className="min-w-0 space-y-0.5 break-words">
          <p className="font-semibold">
            Respaldo Preventivo obligatorio antes de guardar los clientes y sus claves cifradas.
          </p>
          <p className="text-[11px] opacity-90">
            Así podrás restaurar el estudio al estado previo en cualquier momento si necesitas
            deshacer esta importación.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 pb-2">
        <button
          type="button"
          data-testid="importer-prev-btn"
          onClick={p.onPrev}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          ← Volver al Paso 3
        </button>
        <button
          type="button"
          data-testid="importer-commit-btn"
          disabled={commitDisabled}
          title={p.isOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
          onClick={p.onCommit}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ShieldCheck className="h-4 w-4" />
          {p.isCommitting ? 'Creando respaldo preventivo e importando...' : 'Confirmar Importación'}
        </button>
      </div>
    </div>
  );
}
