import { useState, type FormEvent } from 'react';

export interface RestoreCcbakModalProps {
  busy: boolean;
  onCancel: () => void;
  onBrowseCcbak?: () => Promise<string | null>;
  onConfirm: (input: { ccbakPath: string; recoveryKey: string; verifySha256: boolean }) => void;
}

/** Modal protegido por OverlayOcclusionProvider para restaurar un respaldo cifrado .ccbak. */
export function RestoreCcbakModal({
  busy,
  onCancel,
  onBrowseCcbak,
  onConfirm,
}: RestoreCcbakModalProps) {
  const [ccbakPath, setCcbakPath] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [verifySha256, setVerifySha256] = useState(true);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onConfirm({ ccbakPath, recoveryKey, verifySha256 });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="admin-restore-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <form
        onSubmit={handleSubmit}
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
              onChange={(e) => setCcbakPath(e.target.value)}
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
                    if (p) setCcbakPath(p);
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
        <div className="mt-4 flex justify-end gap-2">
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
