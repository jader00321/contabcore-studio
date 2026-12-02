import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Crown } from 'lucide-react';
import type {
  ExecutiveReportDto,
  FindingDetailDto,
  ResolveFindingRequest,
} from '@contabcore/shared';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { formatFindingStatusLabel } from '../../services/ui-labels';

export interface BossExecutiveDashboardProps {
  report: ExecutiveReportDto;
  escalatedFindings: readonly FindingDetailDto[];
  busyFindingId: string | null;
  isContingencyOffline: boolean;
  onDecideFinding: (findingId: string, input: ResolveFindingRequest) => Promise<void>;
}

/** Vista 6C exclusiva SUPERADMIN: KPIs ejecutivos, Centro de Decisiones Finales y Alertas EN_TRAMITE. */
export function BossExecutiveDashboard({
  report,
  escalatedFindings,
  busyFindingId,
  isContingencyOffline,
  onDecideFinding,
}: BossExecutiveDashboardProps) {
  const [summaries, setSummaries] = useState<Record<string, string>>({});
  const guard = getMutationGuardProps(isContingencyOffline);
  const onlyEscalated = escalatedFindings.filter((f) => f.status === 'ESCALADO_JEFE');

  const handleDecide = async (findingId: string) => {
    const text = (summaries[findingId] ?? '').trim();
    if (text.length < 5) return;
    await onDecideFinding(findingId, { resolutionSummary: text, finalStatus: 'CERRADO' });
    setSummaries((prev) => ({ ...prev, [findingId]: '' }));
  };

  const hasDigitData = report.byDigit.length > 0 && report.byDigit.some((d) => d.summary.total > 0);

  return (
    <div data-testid="hierarchy-boss-dashboard" className="space-y-4 text-xs">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-[11px] text-slate-600">Avance Global Mes</p>
            <p className="tabular-fiscal text-base font-bold text-slate-900">
              {Math.round(report.globalSemaphore.completionPercent)}%
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-[11px] text-slate-600">Pases Pendientes</p>
            <p className="tabular-fiscal text-base font-bold text-amber-800">
              {report.pendingTempPassesCount}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-[11px] text-slate-600">Escalados al Jefe</p>
            <p className="tabular-fiscal text-base font-bold text-orange-800">
              {onlyEscalated.length}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-[11px] text-slate-600">
              Alertas En Trámite (&gt;{report.enTramiteThresholdDays}d)
            </p>
            <p className="tabular-fiscal text-base font-bold text-sky-900">
              {report.enTramiteAlerts.length}
            </p>
          </div>
        </div>
      </div>

      <section
        data-testid="boss-final-decisions-panel"
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
      >
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
          <Crown className="h-4 w-4 text-brand" strokeWidth={1.75} />
          <h2 className="text-sm font-bold text-slate-900">
            Centro de Decisiones Finales ({onlyEscalated.length} Escalados a Gerencia)
          </h2>
        </div>

        {onlyEscalated.length === 0 ? (
          <p className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-5 text-slate-600">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
            Sin hallazgos escalados al Jefe.
          </p>
        ) : (
          <div className="space-y-3">
            {onlyEscalated.map((f) => {
              const bossNote = f.comments.find((c) => c.visibilityScope === 'BOSS_ESCALATION_NOTE');
              const draft = summaries[f.id] ?? '';
              return (
                <article
                  key={f.id}
                  data-testid={`boss-escalated-card-${f.id}`}
                  className="space-y-2 rounded-lg border border-orange-200 bg-orange-50/40 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {f.clientRuc ?? 'SIN RUC'} · {f.clientRazonSocial} — {f.title}
                    </span>
                    <span className="rounded bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-900">
                      {formatFindingStatusLabel(f.status)}
                    </span>
                  </div>
                  <p className="text-slate-700">{f.description}</p>
                  {bossNote && (
                    <p className="rounded border border-purple-200 bg-purple-50 px-2.5 py-1.5 text-purple-950">
                      <strong>Nota CPA ({bossNote.authorFullName}):</strong> {bossNote.body}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <input
                      type="text"
                      data-testid={`boss-decision-input-${f.id}`}
                      value={draft}
                      onChange={(e) => setSummaries((p) => ({ ...p, [f.id]: e.target.value }))}
                      placeholder="Resolución gerencial definitiva (mín. 5 caracteres)..."
                      className="min-w-[240px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                    />
                    <button
                      type="button"
                      data-testid="hierarchy-boss-decide-btn"
                      disabled={guard.disabled || busyFindingId === f.id || draft.trim().length < 5}
                      title={guard.title}
                      onClick={() => void handleDecide(f.id)}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      Decidir y Cerrar
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-900">Avance por Trabajador</h3>
          {report.byWorker.length === 0 ? (
            <p className="text-slate-500">Sin datos de avance por responsable en este periodo.</p>
          ) : (
            <div className="space-y-2">
              {report.byWorker.map((w) => {
                const pct = Math.round(w.summary.completionPercent);
                return (
                  <div key={w.userId ?? w.fullName} className="space-y-1">
                    <div className="flex justify-between font-medium">
                      <span>{w.fullName}</span>
                      <span className="tabular-fiscal font-bold">{pct}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                      <div
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        className="h-full bg-brand"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-900">
            Avance por Dígito 0-9 y Alertas En Trámite
          </h3>
          {!hasDigitData ? (
            <p
              data-testid="boss-digit-empty-state"
              className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-600"
            >
              Aún no hay campañas ni empresas activas asignadas para calcular el avance por dígito
              0–9.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {report.byDigit.map((d) => (
                <span
                  key={d.digit}
                  className="tabular-fiscal rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold"
                >
                  D{d.digit}: {Math.round(d.summary.completionPercent)}% · {d.summary.presentado}/
                  {d.summary.total}
                </span>
              ))}
            </div>
          )}
          {report.enTramiteAlerts.length === 0 ? (
            <p
              data-testid="boss-tramite-empty-state"
              className="rounded-lg bg-emerald-50/70 px-3 py-2 text-[11px] font-medium text-emerald-900"
            >
              Sin empresas En Trámite que superen el umbral de {report.enTramiteThresholdDays} días.
            </p>
          ) : (
            <div className="space-y-1 border-t border-slate-100 pt-2">
              {report.enTramiteAlerts.map((al) => (
                <p
                  key={al.clientId}
                  className="flex items-center gap-1.5 rounded bg-amber-50 px-2.5 py-1 text-[11px] text-amber-950"
                >
                  <AlertTriangle
                    className="h-3.5 w-3.5 shrink-0 text-amber-700"
                    strokeWidth={1.75}
                  />
                  <span>
                    <strong>{al.razonSocial}</strong>: {al.ageDays}d en trámite (umbral{' '}
                    {al.thresholdDays}d)
                  </span>
                </p>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
