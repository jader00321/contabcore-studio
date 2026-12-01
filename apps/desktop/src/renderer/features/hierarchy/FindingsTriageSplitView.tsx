import { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Flag, MessageSquareWarning } from 'lucide-react';
import type { FindingDetailDto, UserRole } from '@contabcore/shared';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { formatFindingStatusLabel } from '../../services/ui-labels';
import { FINDING_CATEGORY_LABELS, SEVERITY_CLS } from './hierarchy-helpers';

export interface FindingsTriageSplitViewProps {
  findings: readonly FindingDetailDto[];
  userRole: UserRole;
  loading: boolean;
  busyFindingId: string | null;
  isContingencyOffline: boolean;
  onRequestClarification: (findingId: string, comment: string) => Promise<void>;
  onResolveHere: (findingId: string, summary: string) => Promise<void>;
  onEscalateToBoss: (findingId: string, escalationNote: string) => Promise<void>;
}

/** Split-view de Triaje de Hallazgos (Trabajador -> Contador Principal -> Jefe) con nota filtrada. */
export function FindingsTriageSplitView({
  findings,
  userRole,
  loading,
  busyFindingId,
  isContingencyOffline,
  onRequestClarification,
  onResolveHere,
  onEscalateToBoss,
}: FindingsTriageSplitViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(findings[0]?.id ?? null);
  const [noteText, setNoteText] = useState('');
  const [validationMsg, setValidationMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedId || !findings.some((f) => f.id === selectedId)) {
      setSelectedId(findings[0]?.id ?? null);
    }
  }, [findings, selectedId]);

  const selected = findings.find((f) => f.id === selectedId) ?? null;
  const guard = getMutationGuardProps(isContingencyOffline);
  const canEscalate = userRole === 'OPERATIONAL_ADMIN';
  const busy = selected ? busyFindingId === selected.id : false;

  const runAction = async (kind: 'CLARIFY' | 'RESOLVE' | 'ESCALATE') => {
    if (!selected) return;
    const trimmed = noteText.trim();
    const minLen = kind === 'ESCALATE' ? 5 : 3;
    if (trimmed.length < minLen) {
      setValidationMsg(
        kind === 'ESCALATE'
          ? 'Redacte la nota confidencial de escalamiento para el Jefe (mín. 5 caracteres).'
          : 'Ingrese un comentario o resumen de al menos 3 caracteres.',
      );
      return;
    }
    setValidationMsg(null);
    if (kind === 'CLARIFY') await onRequestClarification(selected.id, trimmed);
    else if (kind === 'RESOLVE') await onResolveHere(selected.id, trimmed);
    else await onEscalateToBoss(selected.id, trimmed);
    setNoteText('');
  };

  return (
    <section
      data-testid="hierarchy-triage-panel"
      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs"
    >
      <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
        <Flag className="h-4 w-4 text-orange-700" strokeWidth={1.75} />
        <h2 className="text-sm font-bold text-slate-900">
          Triaje de Hallazgos ({findings.length})
        </h2>
      </div>

      {loading ? (
        <div className="h-32 animate-pulse rounded-lg bg-slate-200/70" />
      ) : findings.length === 0 ? (
        <p className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-6 text-slate-600">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
          Sin hallazgos operativos en triaje.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1 lg:col-span-5">
            {findings.map((f) => {
              const active = f.id === selected?.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  data-testid={`triage-item-${f.id}`}
                  onClick={() => {
                    setSelectedId(f.id);
                    setValidationMsg(null);
                  }}
                  className={`w-full rounded-lg border p-2.5 text-left transition-colors ${
                    active
                      ? 'border-brand bg-brand-soft'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${SEVERITY_CLS[f.severity]}`}
                    >
                      {f.severity}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-600">
                      {formatFindingStatusLabel(f.status)}
                    </span>
                  </div>
                  <p className="mt-1 font-bold text-slate-900">{f.title}</p>
                  <p className="text-[11px] text-slate-600">
                    {f.clientRazonSocial} · Reportó: {f.reporterFullName}
                  </p>
                </button>
              );
            })}
          </div>

          {selected && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">{selected.title}</h3>
                  <span className="rounded bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                    {FINDING_CATEGORY_LABELS[selected.category]}
                  </span>
                </div>
                <p className="mt-1 text-slate-700">{selected.description}</p>
                <p className="tabular-fiscal mt-1 text-[11px] text-slate-500">
                  {selected.clientRuc ?? 'SIN RUC'} · {selected.clientRazonSocial}
                </p>
              </div>

              {selected.comments.length > 0 && (
                <div className="max-h-28 space-y-1 overflow-y-auto rounded border border-slate-200 bg-white p-2">
                  {selected.comments.map((cm) => (
                    <div key={cm.id} className="text-[11px] text-slate-700">
                      <span className="font-bold">{cm.authorFullName}</span>{' '}
                      {cm.visibilityScope === 'BOSS_ESCALATION_NOTE' && (
                        <span className="rounded bg-purple-100 px-1 text-[10px] font-semibold text-purple-900">
                          NOTA JEFE
                        </span>
                      )}
                      : {cm.body}
                    </div>
                  ))}
                </div>
              )}

              {selected.status !== 'RESUELTO' && selected.status !== 'CERRADO' && (
                <div className="space-y-2 border-t border-slate-200 pt-2">
                  <textarea
                    rows={2}
                    data-testid="hierarchy-triage-note-input"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Comentario de aclaración, resumen de resolución o nota para el Jefe..."
                    className="w-full rounded-md border border-slate-300 bg-white p-2"
                  />
                  {validationMsg && (
                    <p
                      role="alert"
                      data-testid="hierarchy-triage-validation-error"
                      className="rounded border border-red-300 bg-red-50 px-2.5 py-1.5 text-red-900"
                    >
                      {validationMsg}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      data-testid="hierarchy-triage-clarify-btn"
                      disabled={guard.disabled || busy}
                      title={guard.title}
                      onClick={() => void runAction('CLARIFY')}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                    >
                      <MessageSquareWarning className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Pedir Aclaración</span>
                    </button>
                    <button
                      type="button"
                      data-testid="hierarchy-triage-resolve-btn"
                      disabled={guard.disabled || busy}
                      title={guard.title}
                      onClick={() => void runAction('RESOLVE')}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Resolver Aquí</span>
                    </button>
                    {canEscalate && (
                      <button
                        type="button"
                        data-testid="hierarchy-triage-escalate-btn"
                        disabled={guard.disabled || busy}
                        title={guard.title}
                        onClick={() => void runAction('ESCALATE')}
                        className="inline-flex items-center gap-1 rounded-md bg-orange-700 px-2.5 py-1.5 font-semibold text-white hover:bg-orange-800 disabled:opacity-50"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Escalar Filtrado al Jefe</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
