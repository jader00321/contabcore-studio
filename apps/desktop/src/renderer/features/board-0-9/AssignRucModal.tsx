import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, IdCard, X } from 'lucide-react';
import { computeRucCheckDigit, isValidRucMod11 } from '@contabcore/shared';
import { ModalDraftFooter } from '../../components/ModalDraftFooter';
import { useBackdropClose } from '../../components/useBackdropClose';
import { useModalDraftStore } from '../../hooks/useModalDraftStore';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import { formatClientStatusLabel } from '../../services/ui-labels';
import { useOptionalOverlayOcclusion } from '../shell/OverlayOcclusionProvider';

const MODAL_ID = 'assign-ruc';

export interface AssignRucModalProps {
  client: BoardClientItem;
  isOffline: boolean;
  busy: boolean;
  errorMessage: string | null;
  onSubmit: (payload: { ruc: string; activateFromTramite: boolean }) => Promise<boolean | void>;
  onCancel: () => void;
}

/** Modal protegido por OverlayOcclusionProvider para asignar RUC Modulo 11 a filas SIN RUC. */
export function AssignRucModal({
  client,
  isOffline,
  busy,
  errorMessage,
  onSubmit,
  onCancel,
}: AssignRucModalProps) {
  const occlusion = useOptionalOverlayOcclusion();
  const occlusionRef = useRef(occlusion);
  occlusionRef.current = occlusion;
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  const isTramite = client.lifecycleStatus === 'EN_TRAMITE';
  const initialDraft = useRef(
    useModalDraftStore
      .getState()
      .getDraft<{ ruc?: string; activateFromTramite?: boolean }>(MODAL_ID, client.id),
  ).current;
  const [ruc, setRuc] = useState(initialDraft?.ruc ?? '');
  const [activateFromTramite, setActivateFromTramite] = useState(
    initialDraft?.activateFromTramite ?? isTramite,
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const backdropProps = useBackdropClose(onCancel, !busy);

  useEffect(() => {
    useModalDraftStore.getState().markModalOpen(MODAL_ID, client.id);
    return () => useModalDraftStore.getState().markModalClosed(MODAL_ID);
  }, [client.id]);

  const syncDraft = (nextRuc: string, nextActivate: boolean) => {
    if (nextRuc === '' && nextActivate === isTramite) {
      useModalDraftStore.getState().clearDraft(MODAL_ID);
    } else {
      useModalDraftStore
        .getState()
        .saveDraft(MODAL_ID, { ruc: nextRuc, activateFromTramite: nextActivate }, client.id);
    }
  };

  const handleClearForm = () => {
    setRuc('');
    setActivateFromTramite(isTramite);
    setLocalError(null);
    useModalDraftStore.getState().clearDraft(MODAL_ID);
  };

  useEffect(() => {
    const guard = occlusionRef.current;
    if (!guard) return;
    void guard.acquireOcclusion({
      id: 'board-assign-ruc',
      reason: 'board-assign-ruc',
      closeOnEsc: true,
      onEscClose: () => onCancelRef.current(),
    });
    return () => {
      void occlusionRef.current?.releaseOcclusion('board-assign-ruc');
    };
  }, []);

  if (occlusion && !occlusion.isOverlayReady('board-assign-ruc')) return null;

  const rucValid = isValidRucMod11(ruc);
  const expectedDigit =
    ruc.length >= 10 && /^\d{10,11}$/.test(ruc) ? computeRucCheckDigit(ruc.slice(0, 10)) : null;
  const canSubmit = !isOffline && !busy && rucValid;
  const displayError = localError ?? errorMessage;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isOffline || busy) return;
    if (!rucValid) {
      setLocalError('Ingrese un RUC válido de 11 dígitos (Módulo 11 SUNAT).');
      return;
    }
    setLocalError(null);
    const result = await onSubmit({
      ruc: ruc.trim(),
      activateFromTramite: isTramite ? activateFromTramite : false,
    });
    if (result !== false) {
      useModalDraftStore.getState().clearDraft(MODAL_ID);
    }
  };

  return createPortal(
    <div
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Asignar RUC al Contribuyente"
        data-testid="board-assign-ruc-modal"
        onSubmit={(e) => void handleSubmit(e)}
        className="animate-modal-enter w-full max-w-md space-y-3 rounded-xl border border-slate-300 bg-white p-5 text-xs shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <h3 className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
            <IdCard className="h-4 w-4 text-brand" strokeWidth={1.75} />
            <span>Asignar RUC SUNAT</span>
          </h3>
          <button
            type="button"
            aria-label="Cerrar ventana"
            onClick={onCancel}
            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <p className="font-bold text-slate-900">{client.razonSocial}</p>
          <p className="mt-0.5 text-[11px] text-slate-600">
            Estado actual: <strong>{formatClientStatusLabel(client.lifecycleStatus)}</strong>
          </p>
        </div>

        {displayError && (
          <div
            role="alert"
            data-testid="assign-ruc-error-alert"
            className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{displayError}</span>
          </div>
        )}

        <div>
          <label className="block font-medium text-slate-700">
            Nuevo RUC (11 dígitos)
            <input
              type="text"
              inputMode="numeric"
              maxLength={11}
              autoFocus
              required
              data-testid="assign-ruc-input"
              value={ruc}
              onChange={(e) => {
                setLocalError(null);
                const next = e.target.value.replace(/\D/g, '').slice(0, 11);
                setRuc(next);
                syncDraft(next, activateFromTramite);
              }}
              placeholder="Ej. 20601234561"
              className="tabular-fiscal mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-brand focus:outline-none"
            />
          </label>
          {ruc.length > 0 && (
            <span
              data-testid="assign-ruc-status"
              className={`mt-1 inline-flex items-center gap-1 text-[11px] font-medium ${rucValid ? 'text-emerald-700' : 'text-red-700'}`}
            >
              {rucValid ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" /> RUC válido SUNAT (Dígito {ruc[10]})
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3.5 w-3.5" />{' '}
                  {ruc.length < 11
                    ? `${ruc.length}/11 dígitos`
                    : `Dígito verificador inválido (esperado: ${expectedDigit})`}
                </>
              )}
            </span>
          )}
        </div>

        {isTramite && (
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 font-medium text-emerald-950">
            <input
              type="checkbox"
              data-testid="assign-ruc-activate-checkbox"
              checked={activateFromTramite}
              onChange={(e) => {
                setActivateFromTramite(e.target.checked);
                syncDraft(ruc, e.target.checked);
              }}
              className="h-4 w-4 rounded border-slate-400 accent-brand"
            />
            <span>Activar contribuyente ahora (mover a Activos)</span>
          </label>
        )}

        <ModalDraftFooter onClear={handleClearForm} disabled={busy} />

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            data-testid="assign-ruc-cancel-btn"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            title={isOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
            data-testid="assign-ruc-submit-btn"
            className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Guardando...' : 'Guardar RUC'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
