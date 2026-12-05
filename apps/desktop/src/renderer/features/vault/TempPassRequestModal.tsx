import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, KeyRound, X } from 'lucide-react';
import { TEMP_PASS_DURATIONS, type TempPassDuration } from '@contabcore/shared';
import { useBackdropClose } from '../../components/useBackdropClose';
import { formatVaultPortalLabel } from '../../services/ui-labels';
import { useOptionalOverlayOcclusion } from '../shell/OverlayOcclusionProvider';

export interface TempPassRequestModalProps {
  open: boolean;
  entryLabel: string;
  portalCode: string;
  isContingencyOffline?: boolean;
  initialDuration?: TempPassDuration;
  onCancel: () => void;
  onSubmit: (payload: { durationPreset: TempPassDuration; reason: string }) => Promise<void> | void;
}

const DURATION_OPTIONS: Readonly<Record<TempPassDuration, string>> = {
  '15_MIN': '15 min',
  '30_MIN': '30 min',
  '2_HOURS': '2 h',
  END_OF_SHIFT: 'Fin de turno (19:00 Lima)',
};

const OVERLAY_ID = 'temp-pass-request-modal';

/**
 * Modal de solicitud de Pase Temporal protegido por OverlayOcclusionProvider (DOC-05 §5.3).
 */
export function TempPassRequestModal({
  open,
  entryLabel,
  portalCode,
  isContingencyOffline = false,
  initialDuration = '15_MIN',
  onCancel,
  onSubmit,
}: TempPassRequestModalProps) {
  const occlusion = useOptionalOverlayOcclusion();
  const [durationPreset, setDurationPreset] = useState<TempPassDuration>(initialDuration);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const backdropProps = useBackdropClose(onCancel, !submitting);

  const occlusionRef = useRef(occlusion);
  occlusionRef.current = occlusion;
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const hasOcclusion = Boolean(occlusion);

  useEffect(() => {
    const guard = occlusionRef.current;
    if (!open || !guard) return;
    void guard.acquireOcclusion({
      id: OVERLAY_ID,
      reason: OVERLAY_ID,
      closeOnEsc: true,
      onEscClose: () => onCancelRef.current(),
    });
    return () => {
      void occlusionRef.current?.releaseOcclusion(OVERLAY_ID);
    };
  }, [open, hasOcclusion]);

  useEffect(() => {
    if (!open || occlusion) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancelRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, occlusion]);

  useEffect(() => {
    if (open) {
      setDurationPreset(initialDuration);
      setErrorMsg(null);
    }
  }, [open, initialDuration]);

  if (!open) return null;
  if (occlusion && !occlusion.isOverlayReady(OVERLAY_ID)) return null;

  const trimmedReason = reason.trim();
  const reasonValid = trimmedReason.length >= 5;
  const submitDisabled = submitting || isContingencyOffline || !reasonValid;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitDisabled) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onSubmit({ durationPreset, reason: trimmedReason });
      setReason('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo enviar la solicitud de Pase Temporal.',
      );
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
        aria-label={`Solicitar Pase Temporal para ${entryLabel}`}
        data-testid="temp-pass-request-modal"
        className="animate-modal-enter w-full max-w-md rounded-xl border border-slate-300 bg-white p-5 shadow-xl"
      >
        <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2">
          <h3 className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
            <KeyRound className="h-4 w-4 text-amber-700" strokeWidth={1.75} />
            <span>Solicitar Pase Temporal — {entryLabel}</span>
          </h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            aria-label="Cerrar solicitud"
            className="rounded p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          data-testid={`vault-pass-request-form-${portalCode}`}
          className="space-y-3 text-xs"
        >
          <p className="rounded bg-slate-100 px-3 py-2 text-slate-700">
            Portal objetivo:{' '}
            <strong className="tabular-fiscal">{formatVaultPortalLabel(portalCode)}</strong>. El
            Contador Principal o Jefe del Estudio aprobará la ventana exacta en reloj del servidor.
          </p>

          <label className="block font-medium text-slate-800">
            Duración sugerida
            <select
              value={durationPreset}
              data-testid="temp-pass-duration-select"
              disabled={submitting}
              onChange={(e) => setDurationPreset(e.target.value as TempPassDuration)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            >
              {TEMP_PASS_DURATIONS.map((preset) => (
                <option key={preset} value={preset}>
                  {DURATION_OPTIONS[preset]}
                </option>
              ))}
            </select>
          </label>

          <label className="block font-medium text-slate-800">
            Motivo obligatorio (mínimo 5 caracteres)
            <textarea
              required
              minLength={5}
              rows={3}
              data-testid="temp-pass-reason-input"
              disabled={submitting}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej. Pago urgente SPOT solicitado por el cliente"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white p-2 text-xs text-slate-900"
            />
            <span className="mt-1 block text-[11px] text-slate-500">
              {reasonValid
                ? 'Motivo válido para auditoría.'
                : `Faltan ${Math.max(0, 5 - trimmedReason.length)} caracteres mínimo.`}
            </span>
          </label>

          {errorMsg && (
            <div
              data-testid="temp-pass-error-alert"
              className="flex items-center gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-900"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              data-testid="temp-pass-cancel-btn"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitDisabled}
              data-testid="temp-pass-submit-btn"
              className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Enviando...' : 'Enviar Solicitud'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
