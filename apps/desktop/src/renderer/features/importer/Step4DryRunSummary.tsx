import { useState } from 'react';
import { HardDrive, ShieldCheck } from 'lucide-react';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import type {
  DryRunReport,
  DuplicateResolutionDecision,
  RucPendingResolution,
} from './importer-ui-types';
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

/** Paso 4: metricas Dry-Run, consola de duplicados, sub-bandeja RUC/DNI y compuerta PRE_IMPORT. */
export function Step4DryRunSummary(p: Step4DryRunSummaryProps) {
  const [tab, setTab] = useState<'dups' | 'rucs'>(
    p.unresolvedDuplicatesCount > 0 ? 'dups' : 'rucs',
  );
  const m = p.report.metrics;
  const formulaCount = p.report.warnings.filter((w) => w.code === 'FORMULA_ERROR_DISCARDED').length;
  const dniCount = p.report.warnings.filter((w) => w.code === 'DNI_MISSING_LEADING_ZERO_7').length;
  const pendingTabCount = p.unresolvedRucsCount + dniCount + formulaCount;
  const commitDisabled =
    !p.canCommit ||
    p.unresolvedDuplicatesCount > 0 ||
    p.unresolvedRucsCount > 0 ||
    p.isOffline ||
    p.isCommitting;

  const chips: Array<[string, string]> = [
    [`+${m.newClientsCount} Nuevos`, 'bg-emerald-50 text-emerald-900 border-emerald-200'],
    [
      `~${m.updateClientsCount} Por actualizar`,
      'bg-brand-soft text-brand-text border-brand-border',
    ],
    [`${m.commentsRescued} Comentarios Rescatados`, 'bg-slate-100 text-slate-800 border-slate-200'],
    [`${m.spacesTrimmed} Espacios Limpios`, 'bg-slate-100 text-slate-800 border-slate-200'],
    [`${m.formulasHandled} Fórmulas corregidas`, 'bg-slate-100 text-slate-800 border-slate-200'],
    [`${m.rucErrorsFixed} Dígitos Corregidos`, 'bg-slate-100 text-slate-800 border-slate-200'],
    [
      `${p.unresolvedDuplicatesCount} Duplicados Pend.`,
      p.unresolvedDuplicatesCount > 0
        ? 'bg-amber-100 text-amber-950 border-amber-300'
        : 'bg-emerald-50 text-emerald-800 border-emerald-200',
    ],
    [
      `${p.unresolvedRucsCount} RUC Pendientes (Bloqueante)`,
      p.unresolvedRucsCount > 0
        ? 'bg-amber-100 text-amber-950 border-amber-300'
        : 'bg-emerald-50 text-emerald-800 border-emerald-200',
    ],
    ...(dniCount + formulaCount > 0
      ? [
          [
            `${dniCount} DNI · ${formulaCount} Fórmulas (Alertas informativas)`,
            'bg-slate-100 text-slate-800 border-slate-200',
          ] as [string, string],
        ]
      : []),
  ];

  return (
    <div data-testid="importer-step-4" className="space-y-4">
      <p
        data-testid="importer-step-guide"
        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
      >
        Paso 4 de 4: Resuelve los registros duplicados y los RUC observados para habilitar la
        importación.
      </p>
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <p className="mb-2 text-[11px] font-bold uppercase text-slate-700">
          Resumen de Revisión y Limpieza Automática
        </p>
        <div className="flex flex-wrap gap-1.5">
          {chips.map(([label, cls]) => (
            <span
              key={label}
              className={`tabular-fiscal rounded border px-2 py-1 text-[11px] font-semibold ${cls}`}
            >
              {label}
            </span>
          ))}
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
          Observaciones ({pendingTabCount}: {p.unresolvedRucsCount} RUC · {dniCount} DNI ·{' '}
          {formulaCount} Fórmulas)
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
        className="flex items-center gap-2 rounded-lg border border-brand-border bg-brand-soft px-3 py-2 text-xs font-medium text-brand-text"
      >
        <HardDrive className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.75} />
        <span>
          Al confirmar se creará automáticamente un Respaldo Preventivo obligatorio antes de guardar
          los clientes en la base de datos y en la bóveda cifrada.
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
        <button
          type="button"
          data-testid="importer-prev-btn"
          onClick={p.onPrev}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
        >
          Paso 3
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
