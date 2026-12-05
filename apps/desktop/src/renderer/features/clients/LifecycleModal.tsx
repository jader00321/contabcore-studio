import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import type { ClientLifecycleStatus, UserRole } from '@contabcore/shared';
import { useBackdropClose } from '../../components/useBackdropClose';
import { formatClientStatusLabel } from '../../services/ui-labels';

export interface LifecycleModalProps {
  open: boolean;
  userRole: UserRole;
  currentStatus: ClientLifecycleStatus;
  targetStatus: ClientLifecycleStatus;
  initialPosibleRetorno: boolean;
  initialReason?: string;
  clientName?: string;
  onCancel: () => void;
  onConfirm: (payload: {
    newStatus: ClientLifecycleStatus;
    posibleRetorno: boolean;
    reason: string;
  }) => Promise<void> | void;
}

/** Modal de confirmacion de cambio de ciclo de vida con motivo obligatorio (RF-08, DOC-01 §4.2). */
export function LifecycleModal({
  open,
  userRole,
  currentStatus,
  targetStatus,
  initialPosibleRetorno,
  initialReason = '',
  clientName,
  onCancel,
  onConfirm,
}: LifecycleModalProps) {
  const [reason, setReason] = useState(initialReason);
  const [posibleRetorno, setPosibleRetorno] = useState(
    targetStatus === 'SUSPENDIDO_TEMPORAL' ? initialPosibleRetorno : false,
  );
  const [submitting, setSubmitting] = useState(false);
  const backdropProps = useBackdropClose(onCancel, !submitting);

  useEffect(() => {
    if (!open) return;
    setReason(initialReason);
    setPosibleRetorno(targetStatus === 'SUSPENDIDO_TEMPORAL' ? initialPosibleRetorno : false);
  }, [initialPosibleRetorno, initialReason, open, targetStatus]);

  if (!open) return null;

  const isPermanentBaja = targetStatus === 'BAJA_DEFINITIVA' || targetStatus === 'BAJA_OFICIO';
  const requiresBossApproval = isPermanentBaja && userRole !== 'SUPERADMIN';
  const reasonValid = reason.trim().length >= 3;
  const canConfirm = reasonValid && !requiresBossApproval && !submitting;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canConfirm) return;
    setSubmitting(true);
    try {
      await onConfirm({
        newStatus: targetStatus,
        posibleRetorno: targetStatus === 'SUSPENDIDO_TEMPORAL' ? posibleRetorno : false,
        reason: reason.trim(),
      });
      setReason('');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="client-lifecycle-modal"
        className="animate-modal-enter w-full max-w-md rounded-xl border border-slate-300 bg-white p-5 shadow-xl"
      >
        <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2">
          <h3 className="text-sm font-bold text-slate-900">Confirmar Cambio de Ciclo de Vida</h3>
          <button type="button" onClick={onCancel} aria-label="Cancelar cambio">
            <X className="h-4 w-4 text-slate-500" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {clientName && <p className="truncate font-semibold text-slate-800">{clientName}</p>}
          <p className="rounded bg-slate-100 px-3 py-2 font-medium text-slate-800">
            Transición: <strong>{formatClientStatusLabel(currentStatus)}</strong> a{' '}
            <strong>{formatClientStatusLabel(targetStatus)}</strong>
          </p>

          {requiresBossApproval && (
            <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-2.5 text-red-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>
                Baja definitiva o de oficio requiere aprobación exclusiva del Jefe del Estudio.
              </span>
            </div>
          )}

          {targetStatus === 'SUSPENDIDO_TEMPORAL' && (
            <label className="flex cursor-pointer items-center gap-2 rounded border border-amber-300 bg-amber-50 p-2.5 font-semibold text-amber-950">
              <input
                type="checkbox"
                data-testid="lifecycle-modal-posible-retorno"
                checked={posibleRetorno}
                onChange={(e) => setPosibleRetorno(e.target.checked)}
                className="h-4 w-4 rounded border-slate-400"
              />
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Marcar como Posible Retorno (seguimiento comercial)</span>
            </label>
          )}

          <label className="block font-medium text-slate-700">
            Motivo obligatorio del cambio (mínimo 3 caracteres)
            <textarea
              required
              minLength={3}
              rows={3}
              data-testid="lifecycle-reason-input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej. Suspensión temporal solicitada en ficha RUC"
              className="mt-1 w-full rounded-md border border-slate-300 p-2 text-xs text-slate-900"
            />
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!canConfirm}
              data-testid="lifecycle-confirm-btn"
              className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Guardando...' : 'Confirmar Cambio'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
