import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, KeyRound, ShieldCheck } from 'lucide-react';
import type { RestoreCcbakMode } from '@contabcore/shared/contracts/ipc';
import { ModalDraftFooter } from '../../components/ModalDraftFooter';
import { PasswordInput } from '../../components/PasswordInput';
import { useBackdropClose } from '../../components/useBackdropClose';
import { useModalDraftStore } from '../../hooks/useModalDraftStore';
import type { AdminRestoreCcbakInput } from '../../services/admin-types';
import { RECOVERY_KEY_PLACEHOLDER_16 } from '../../services/recovery-key-format';

const MODAL_ID = 'restore-ccbak';

export interface RestoreCcbakModalProps {
  busy: boolean;
  errorMessage?: string | null;
  onClearError?: () => void;
  onCancel: () => void;
  onBrowseCcbak?: () => Promise<string | null>;
  onConfirm: (input: AdminRestoreCcbakInput) => Promise<boolean | void> | void;
}

/** Modal con borrador 5 min Zero-Trust (conserva solo filePath, excluye credenciales/llaves). */
export function RestoreCcbakModal({
  busy,
  errorMessage,
  onClearError,
  onCancel,
  onBrowseCcbak,
  onConfirm,
}: RestoreCcbakModalProps) {
  const initialDraft = useRef(
    useModalDraftStore.getState().getDraft<{ filePath?: string }>(MODAL_ID),
  ).current;
  const [ccbakPath, setCcbakPath] = useState(initialDraft?.filePath ?? '');
  const [mode, setMode] = useState<RestoreCcbakMode>('ADMIN_PASSWORD');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [verifySha256, setVerifySha256] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);
  const backdropProps = useBackdropClose(onCancel, !busy);

  useEffect(() => {
    useModalDraftStore.getState().markModalOpen(MODAL_ID);
    return () => useModalDraftStore.getState().markModalClosed(MODAL_ID);
  }, []);

  const clearFeedback = () => {
    setLocalError(null);
    onClearError?.();
  };

  const updateCcbakPath = (nextPath: string) => {
    clearFeedback();
    setCcbakPath(nextPath);
    if (nextPath.length > 0) {
      useModalDraftStore.getState().saveDraft(MODAL_ID, { filePath: nextPath });
    } else {
      useModalDraftStore.getState().clearDraft(MODAL_ID);
    }
  };

  const handleClearForm = () => {
    clearFeedback();
    setCcbakPath('');
    setAdminUsername('');
    setAdminPassword('');
    setRecoveryKey('');
    setVerifySha256(true);
    useModalDraftStore.getState().clearDraft(MODAL_ID);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const cleanPath = ccbakPath.trim();
    if (!cleanPath) {
      return setLocalError('Indique la ruta del archivo .ccbak.');
    }
    let payload: AdminRestoreCcbakInput;
    if (mode === 'ADMIN_PASSWORD') {
      if (!adminUsername.trim() || !adminPassword) {
        return setLocalError('Ingrese el usuario y la contraseña maestra del Jefe.');
      }
      payload = {
        mode: 'ADMIN_PASSWORD',
        ccbakPath: cleanPath,
        adminUsername: adminUsername.trim(),
        adminPassword,
        verifySha256,
      };
    } else {
      if (!recoveryKey.trim()) {
        return setLocalError('Ingrese su Hoja de Resguardo de 16 códigos.');
      }
      payload = {
        mode: 'RECOVERY_KEY',
        ccbakPath: cleanPath,
        recoveryKey,
        verifySha256,
      };
    }
    const res = await onConfirm(payload);
    if (res !== false) {
      useModalDraftStore.getState().clearDraft(MODAL_ID);
    }
  };

  const visibleError = localError ?? errorMessage ?? null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      data-testid="admin-restore-modal"
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="animate-modal-enter w-full max-w-lg rounded-xl border border-slate-300 bg-white p-4 shadow-xl"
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
              placeholder="C:\Backups\contabcore.ccbak"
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

        <div role="tablist" className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'ADMIN_PASSWORD'}
            data-testid="admin-restore-tab-admin"
            onClick={() => {
              clearFeedback();
              setMode('ADMIN_PASSWORD');
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
              mode === 'ADMIN_PASSWORD'
                ? 'border-brand bg-brand text-white'
                : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            Con Contraseña Maestra del Jefe
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'RECOVERY_KEY'}
            data-testid="admin-restore-tab-key"
            onClick={() => {
              clearFeedback();
              setMode('RECOVERY_KEY');
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
              mode === 'RECOVERY_KEY'
                ? 'border-brand bg-brand text-white'
                : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5 shrink-0" />
            Con Hoja de Resguardo (16 códigos)
          </button>
        </div>

        {mode === 'ADMIN_PASSWORD' ? (
          <div className="mt-2.5 space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            <p className="text-[11px] text-slate-600">
              Usa el usuario y la contraseña maestra del contador jefe (SUPERADMIN) que estaban
              activos al crear este respaldo.
            </p>
            <label className="block text-xs font-medium text-slate-700">
              Usuario del Jefe (SUPERADMIN)
              <input
                type="text"
                data-testid="admin-restore-username-input"
                autoComplete="username"
                value={adminUsername}
                onChange={(e) => {
                  clearFeedback();
                  setAdminUsername(e.target.value);
                }}
                required
                placeholder="Ej.: admin"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Contraseña Maestra
              <PasswordInput
                required
                testId="admin-restore-password-input"
                toggleTestId="admin-restore-password-toggle"
                autoComplete="current-password"
                value={adminPassword}
                onChange={(e) => {
                  clearFeedback();
                  setAdminPassword(e.target.value);
                }}
                placeholder="Contraseña maestra del Jefe"
                inputClassName="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 pr-9 text-xs"
                showLabel="Mostrar contraseña maestra"
                hideLabel="Ocultar contraseña maestra"
              />
            </label>
          </div>
        ) : (
          <div className="mt-2.5 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            <p className="text-[11px] text-slate-600">
              Usa tu hoja física impresa de 16 bloques si olvidaste la contraseña maestra o
              restauras un respaldo antiguo.
            </p>
            <label className="block text-xs font-medium text-slate-700">
              Llave de Recuperación Maestra
              <PasswordInput
                required
                testId="admin-restore-key-input"
                toggleTestId="admin-restore-key-toggle"
                autoComplete="off"
                placeholder={`Ej.: ${RECOVERY_KEY_PLACEHOLDER_16.slice(0, 14)}... (16 bloques / 64 hex)`}
                value={recoveryKey}
                onChange={(e) => {
                  clearFeedback();
                  setRecoveryKey(e.target.value);
                }}
                inputClassName="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 pr-9 font-mono text-xs"
                showLabel="Mostrar llave de recuperación"
                hideLabel="Ocultar llave de recuperación"
              />
            </label>
          </div>
        )}

        <label className="mt-2.5 flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={verifySha256}
            onChange={(e) => setVerifySha256(e.target.checked)}
          />
          Exigir verificación de integridad y respaldo preventivo antes de restaurar
        </label>

        {visibleError && (
          <p
            role="alert"
            data-testid="admin-restore-error"
            className="mt-2.5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
            <span>{visibleError}</span>
          </p>
        )}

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
            {busy ? 'Restaurando...' : 'Ejecutar Restauración'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
