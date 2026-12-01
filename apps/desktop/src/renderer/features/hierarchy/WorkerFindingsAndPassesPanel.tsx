import { useState, type FormEvent } from 'react';
import { CheckCircle2, Flag } from 'lucide-react';
import {
  FINDING_CATEGORIES,
  FINDING_SEVERITIES,
  type CreateFindingRequest,
  type FindingCategory,
  type FindingDetailDto,
  type FindingSeverity,
} from '@contabcore/shared';
import type { TempPassSummary } from '@contabcore/shared/contracts/api';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { formatFindingStatusLabel } from '../../services/ui-labels';
import { TempPassCountdownBadge } from '../vault/TempPassCountdownBadge';
import { FINDING_CATEGORY_LABELS, SEVERITY_CLS } from './hierarchy-helpers';

export interface WorkerFindingsAndPassesPanelProps {
  clients: readonly BoardClientItem[];
  findings: readonly FindingDetailDto[];
  tempPasses: readonly TempPassSummary[];
  isContingencyOffline: boolean;
  busyKey: string | null;
  onCreateFinding: (input: CreateFindingRequest) => Promise<void>;
}

/** Panel derecho Vista 6A: Hallazgos enviados (sin notas BOSS_ESCALATION_NOTE) y Mis Pases. */
export function WorkerFindingsAndPassesPanel({
  clients,
  findings,
  tempPasses,
  isContingencyOffline,
  busyKey,
  onCreateFinding,
}: WorkerFindingsAndPassesPanelProps) {
  const [clientId, setClientId] = useState(clients[0]?.id ?? '');
  const [category, setCategory] = useState<FindingCategory>('MULTA_TRIBUTARIA');
  const [severity, setSeverity] = useState<FindingSeverity>('MEDIA');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  const activeClientId = clientId || clients[0]?.id || '';
  const guard = getMutationGuardProps(isContingencyOffline);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeClientId || title.trim().length < 3 || description.trim().length < 5) return;
    await onCreateFinding({
      clientId: activeClientId,
      category,
      severity,
      title: title.trim(),
      description: description.trim(),
    });
    setTitle('');
    setDescription('');
  };

  return (
    <div className="space-y-4 xl:col-span-6">
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
          <Flag className="h-4 w-4 text-amber-700" strokeWidth={1.75} />
          <h2 className="text-sm font-bold text-slate-900">
            Mis Hallazgos Enviados ({findings.length})
          </h2>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2"
        >
          <select
            aria-label="Cliente del hallazgo"
            data-testid="worker-finding-client-select"
            value={activeClientId}
            onChange={(e) => setClientId(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5 sm:col-span-2"
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.ruc ?? 'SIN RUC'} · {c.razonSocial}
              </option>
            ))}
          </select>
          <select
            aria-label="Categoría hallazgo"
            value={category}
            onChange={(e) => setCategory(e.target.value as FindingCategory)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5"
          >
            {FINDING_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {FINDING_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
          <select
            aria-label="Severidad hallazgo"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as FindingSeverity)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5"
          >
            {FINDING_SEVERITIES.map((sev) => (
              <option key={sev} value={sev}>
                {sev}
              </option>
            ))}
          </select>
          <input
            type="text"
            data-testid="worker-finding-title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Título breve del hallazgo..."
            className="rounded border border-slate-300 bg-white px-2 py-1.5 sm:col-span-2"
          />
          <textarea
            rows={2}
            data-testid="worker-finding-desc-input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Detalle operativo para revisión del Contador Principal..."
            className="rounded border border-slate-300 bg-white p-2 sm:col-span-2"
          />
          <button
            type="submit"
            data-testid="hierarchy-worker-create-finding-btn"
            disabled={
              guard.disabled ||
              busyKey === 'create-finding' ||
              !activeClientId ||
              title.trim().length < 3 ||
              description.trim().length < 5
            }
            title={guard.title}
            className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50 sm:col-span-2"
          >
            Enviar Hallazgo a Revisión
          </button>
        </form>

        <div className="max-h-56 space-y-2 overflow-y-auto">
          {findings.map((f) => {
            const visibleComments = f.comments.filter(
              (cm) => cm.visibilityScope !== 'BOSS_ESCALATION_NOTE',
            );
            return (
              <div key={f.id} className="rounded-lg border border-slate-200 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${SEVERITY_CLS[f.severity]}`}
                  >
                    {f.severity}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-600">
                    {formatFindingStatusLabel(f.status)}
                  </span>
                </div>
                <p className="mt-1 font-semibold text-slate-900">{f.title}</p>
                <p className="text-[11px] text-slate-600">
                  {f.clientRazonSocial} · {FINDING_CATEGORY_LABELS[f.category]}
                </p>
                {visibleComments.length > 0 && (
                  <p className="mt-1 text-[11px] text-slate-700">
                    {visibleComments[visibleComments.length - 1]!.body}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-xs">
        <h3 className="text-sm font-bold text-slate-900">
          Mis Pases Temporales ({tempPasses.length})
        </h3>
        {tempPasses.length === 0 ? (
          <p className="flex items-center gap-2 text-slate-600">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
            Sin Pases Temporales registrados.
          </p>
        ) : (
          <div className="space-y-1.5">
            {tempPasses.map((tp) => (
              <div
                key={tp.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-2.5 py-2"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    {tp.clientRazonSocial ?? tp.clientId} · {tp.vaultPortalCode ?? tp.vaultLabel}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Estado: {tp.status} · {tp.reason}
                  </p>
                </div>
                {tp.status === 'APROBADO' && tp.expiresAt && (
                  <TempPassCountdownBadge
                    expiresAt={tp.expiresAt}
                    testId={`worker-pass-countdown-${tp.id}`}
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
