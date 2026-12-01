import { useState } from 'react';
import { CheckCircle2, KeyRound, ShieldAlert, XCircle } from 'lucide-react';
import type { TempPassDuration } from '@contabcore/shared';
import type { TempPassSummary } from '@contabcore/shared/contracts/api';
import { getMutationGuardProps } from '../../services/contingency-guard';
import type { ResolveTempPassInput } from '../../services/hierarchy-types';
import { TempPassCountdownBadge } from '../vault/TempPassCountdownBadge';

export interface TempPassApprovalQueueProps {
  passes: readonly TempPassSummary[];
  loading: boolean;
  busyPassId: string | null;
  conflictNotice: string | null;
  isContingencyOffline: boolean;
  onDismissConflict: () => void;
  onResolvePass: (input: ResolveTempPassInput) => Promise<void>;
  onRevokePass: (passId: string) => Promise<void>;
}

const DURATION_OPTIONS: readonly { preset: TempPassDuration; label: string; testId?: string }[] = [
  { preset: '15_MIN', label: '15 min', testId: 'hierarchy-pass-approve-15m' },
  { preset: '30_MIN', label: '30 min' },
  { preset: '2_HOURS', label: '2 h' },
  { preset: 'END_OF_SHIFT', label: 'Fin de turno' },
];

/** Cola prioritaria de Pases Temporales (1-clic 15m/30m/2h/Fin turno + Revocar Ahora). */
export function TempPassApprovalQueue({
  passes,
  loading,
  busyPassId,
  conflictNotice,
  isContingencyOffline,
  onDismissConflict,
  onResolvePass,
  onRevokePass,
}: TempPassApprovalQueueProps) {
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const guard = getMutationGuardProps(isContingencyOffline);

  const pending = passes.filter((p) => p.status === 'PENDIENTE');
  const active = passes.filter((p) => p.status === 'APROBADO' && Boolean(p.expiresAt));

  return (
    <section
      data-testid="hierarchy-pass-queue-panel"
      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs"
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
          <KeyRound className="h-4 w-4 text-blue-800" strokeWidth={1.75} />
          Solicitudes de Pases Temporales ({pending.length})
        </span>
      </div>

      {conflictNotice && (
        <div
          role="alert"
          data-testid="hierarchy-pass-conflict-notice"
          className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {conflictNotice}
          </span>
          <button
            type="button"
            onClick={onDismissConflict}
            className="rounded border border-amber-300 bg-white px-2 py-0.5 font-semibold"
          >
            Entendido
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-2">
          <div className="h-14 animate-pulse rounded bg-slate-200/70" />
          <div className="h-14 animate-pulse rounded bg-slate-200/70" />
        </div>
      ) : pending.length === 0 ? (
        <p className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-slate-600">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
          Sin Pases Temporales pendientes.
        </p>
      ) : (
        <div className="space-y-2.5">
          {pending.map((tp) => {
            const busy = busyPassId === tp.id;
            return (
              <div
                key={tp.id}
                data-testid={`pass-pending-card-${tp.id}`}
                className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {tp.workerFullName ?? tp.workerUserId} ·{' '}
                    <span className="tabular-fiscal font-mono">{tp.clientRuc ?? ''}</span>{' '}
                    {tp.clientRazonSocial ?? tp.clientId}
                  </span>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                    {tp.vaultLabel ?? tp.vaultPortalCode ?? 'Portal'}
                  </span>
                </div>
                <p className="text-slate-700">Motivo: &ldquo;{tp.reason}&rdquo;</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.preset}
                      type="button"
                      data-testid={opt.testId}
                      disabled={guard.disabled || busy}
                      title={guard.title}
                      onClick={() =>
                        void onResolvePass({
                          passId: tp.id,
                          decision: 'APROBADO',
                          durationPreset: opt.preset,
                        })
                      }
                      className="rounded-md bg-blue-800 px-2.5 py-1 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {opt.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={guard.disabled || busy}
                    title={guard.title}
                    onClick={() => {
                      setRejectingId(rejectingId === tp.id ? null : tp.id);
                      setRejectNote('');
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Rechazar</span>
                  </button>
                </div>

                {rejectingId === tp.id && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={rejectNote}
                      onChange={(e) => setRejectNote(e.target.value)}
                      placeholder="Motivo breve de rechazo..."
                      className="min-w-[180px] flex-1 rounded border border-slate-300 bg-white px-2 py-1"
                    />
                    <button
                      type="button"
                      disabled={guard.disabled || busy || rejectNote.trim().length < 3}
                      title={guard.title}
                      onClick={() => {
                        void onResolvePass({
                          passId: tp.id,
                          decision: 'RECHAZADO',
                          decisionNote: rejectNote.trim(),
                        });
                        setRejectingId(null);
                      }}
                      className="rounded bg-red-700 px-2.5 py-1 font-semibold text-white disabled:opacity-50"
                    >
                      Confirmar Rechazo
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="border-t border-slate-200 pt-3">
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-700">
          Pases Activos Vigentes ({active.length})
        </h3>
        {active.length === 0 ? (
          <p className="text-slate-500">Ningun pase temporal activo en curso.</p>
        ) : (
          <div className="space-y-1.5">
            {active.map((tp) => (
              <div
                key={tp.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">
                    {tp.workerFullName ?? tp.workerUserId} · {tp.clientRazonSocial ?? tp.clientId}
                  </span>
                  {tp.expiresAt && (
                    <TempPassCountdownBadge
                      expiresAt={tp.expiresAt}
                      testId={`queue-active-pass-${tp.id}`}
                    />
                  )}
                </div>
                <button
                  type="button"
                  data-testid="hierarchy-pass-revoke-btn"
                  disabled={guard.disabled || busyPassId === tp.id}
                  title={guard.title}
                  onClick={() => void onRevokePass(tp.id)}
                  className="rounded-md bg-red-700 px-2.5 py-1 font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  Revocar Ahora
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
