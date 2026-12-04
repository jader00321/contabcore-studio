import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ModalDraftFooter } from '../../components/ModalDraftFooter';
import { useBackdropClose } from '../../components/useBackdropClose';
import { useModalDraftStore } from '../../hooks/useModalDraftStore';

const MODAL_ID = 'restore-ccbak';

export interface RestoreCcbakModalProps {
  busy: boolean;
  onCancel: () => void;
  onBrowseCcbak?: () => Promise<string | null>;
  onConfirm: (input: {
    ccbakPath: string;
    recoveryKey: string;
    verifySha256: boolean;
  }) => Promise<boolean | void> | void;
}

/** Modal con borrador 5 min Zero-Trust (conserva solo filePath, excluye recoveryKey). */
export function RestoreCcbakModal({
  busy,
  onCancel,
  onBrowseCcbak,
  onConfirm,
}: RestoreCcbakModalProps) {
  const initialDraft = useRef(
    useModalDraftStore.getState().getDraft<{ filePath?: string }>(MODAL_ID),
  ).current;
  const [ccbakPath, setCcbakPath] = useState(initialDraft?.filePath ?? '');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [verifySha256, setVerifySha256] = useState(true);
  const backdropProps = useBackdropClose(onCancel, !busy);

  useEffect(() => {
    useModalDraftStore.getState().markModalOpen(MODAL_ID);
    return () => useModalDraftStore.getState().markModalClosed(MODAL_ID);
  }, []);

  const updateCcbakPath = (nextPath: string) => {
    setCcbakPath(nextPath);
    if (nextPath.length > 0) {
      useModalDraftStore.getState().saveDraft(MODAL_ID, { filePath: nextPath });
    } else {
      useModalDraftStore.getState().clearDraft(MODAL_ID);
    }
  };

  const handleClearForm = () => {
    setCcbakPath('');
    setRecoveryKey('');
    setVerifySha256(true);
    useModalDraftStore.getState().clearDraft(MODAL_ID);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await onConfirm({ ccbakPath, recoveryKey, verifySha256 });
    if (res !== false) {
      useModalDraftStore.getState().clearDraft(MODAL_ID);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="admin-restore-modal"
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="animate-modal-enter w-full max-w-md rounded-xl border border-slate-300 bg-white p-4 shadow-xl"
      >
        <h4 className="text-sm font-bold text-slate-900">
          Restauración Verificada (.ccbak &lt; 15 min)
        </h4>
        <label className="mt-3 block text-xs font-medium text-slate-700">
          Ruta archivo .ccbak
          <div className="mt-1 flex gap-1.5">
            <input
              type="text"
              data-testid="admin-restore-path-input"
              value={ccbakPath}
              onChange={(e) => updateCcbakPath(e.target.value)}
              required
              placeholder="C:\\Backups\\contabcore.ccbak"
              className="w-full flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
            />
            {onBrowseCcbak && (
              <button
                type="button"
                data-testid="admin-restore-browse-btn"
                disabled={busy}
                onClick={() =>
                  void onBrowseCcbak().then((p) => {
                    if (p) updateCcbakPath(p);
                  })
                }
                className="shrink-0 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
              >
                Examinar archivo .ccbak...
              </button>
            )}
          </div>
        </label>
        <label className="mt-2.5 block text-xs font-medium text-slate-700">
          Llave de Recuperación Maestra
          <input
            type="password"
            data-testid="admin-restore-key-input"
            placeholder="Ej.: XXXX-XXXX-... (16 bloques / 64 hex)"
            value={recoveryKey}
            onChange={(e) => setRecoveryKey(e.target.value)}
            required
            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
          />
        </label>
        <label className="mt-2.5 flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={verifySha256}
            onChange={(e) => setVerifySha256(e.target.checked)}
          />
          Exigir verificación de integridad y respaldo preventivo antes de restaurar
        </label>
        <div className="mt-3">
          <ModalDraftFooter onClear={handleClearForm} disabled={busy} />
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            Cancelar
          </button>
          <button
            type="submit"
            data-testid="admin-restore-confirm-btn"
            disabled={busy}
            className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            Ejecutar Restauración
          </button>
        </div>
      </form>
    </div>
  );
}
