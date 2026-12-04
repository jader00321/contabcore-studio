import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, KeyRound, X } from 'lucide-react';
import { formatUiErrorMessage } from '../../services/error-messages';
import { formatRecoveryKeyInput } from '../../services/recovery-key-format';
import { SuperadminRecoveryResetForm } from './SuperadminRecoveryResetForm';
import { SuperadminRecoveryVerifyForm } from './SuperadminRecoveryVerifyForm';

export interface SuperadminRecoveryModalProps {
  open: boolean;
  onClose: () => void;
  onVerifyKey: (k: string) => Promise<{ superadminUsername: string; superadminFullName: string }>;
  onResetCredentials: (i: {
    recoveryKey: string;
    newPassword: string;
    newPin?: string;
  }) => Promise<{ username: string }>;
  onRecovered: (username: string) => void;
}

const ERR_CLS =
  'flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800';

/** Modal independiente (fuera de AppShell) para recuperación in-place del Jefe en PC Principal. */
export function SuperadminRecoveryModal(p: SuperadminRecoveryModalProps) {
  const { open, onClose, onVerifyKey, onResetCredentials, onRecovered } = p;
  const [step, setStep] = useState<1 | 2>(1);
  const [recoveryKey, setRecoveryKey] = useState('');
  const [verified, setVerified] = useState<{ username: string; fullName: string } | null>(null);
  const [creds, setCreds] = useState({ pw: '', confirm: '', pin: '' });
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setStep(1);
      setRecoveryKey('');
      setVerified(null);
      setCreds({ pw: '', confirm: '', pin: '' });
      setErrorMsg(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose, open]);

  if (!open) return null;
  const hexCount = recoveryKey.replace(/[^0-9A-Fa-f]/g, '').length;

  const submitVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const formatted = formatRecoveryKeyInput(recoveryKey);
    if (formatted.replace(/-/g, '').length !== 64) {
      return setErrorMsg('Ingrese los 64 caracteres hexadecimales (16 bloques) completos.');
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const info = await onVerifyKey(formatted);
      setRecoveryKey(formatted);
      setVerified({ username: info.superadminUsername, fullName: info.superadminFullName });
      setStep(2);
    } catch (err) {
      setErrorMsg(
        formatUiErrorMessage(err, 'No se pudo validar su Hoja de Resguardo de 256 bits.'),
      );
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const pin = creds.pin.replace(/\D/g, '').slice(0, 6);
    if (creds.pw.length < 8) {
      return setErrorMsg('La nueva contraseña debe tener al menos 8 caracteres.');
    }
    if (creds.pw !== creds.confirm) return setErrorMsg('Las contraseñas nuevas no coinciden.');
    if (pin.length > 0 && !/^\d{4,6}$/.test(pin)) {
      return setErrorMsg('El nuevo PIN rápido debe tener 4–6 dígitos.');
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await onResetCredentials({
        recoveryKey,
        newPassword: creds.pw,
        ...(pin ? { newPin: pin } : {}),
      });
      onRecovered(res.username);
    } catch (err) {
      setErrorMsg(formatUiErrorMessage(err, 'No se pudo restablecer la contraseña del Jefe.'));
    } finally {
      setBusy(false);
    }
  };

  const errBox = errorMsg && (
    <p role="alert" data-testid="recovery-modal-error" className={ERR_CLS}>
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span>{errorMsg}</span>
    </p>
  );

  const setCred = (k: 'pw' | 'confirm' | 'pin', v: string) => {
    setErrorMsg(null);
    setCreds((c) => ({ ...c, [k]: v }));
  };

  const modalNode = (
    <div
      data-testid="superadmin-recovery-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="superadmin-recovery-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
    >
      <div className="animate-modal-enter w-full max-w-md space-y-4 rounded-2xl border border-slate-300 bg-white p-5 text-slate-900 shadow-xl">
        <header className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <KeyRound className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div>
              <h2 id="superadmin-recovery-title" className="text-sm font-bold text-slate-900">
                Recuperar Acceso del Jefe del Estudio
              </h2>
              <p className="text-[11px] text-slate-600">
                {step === 1
                  ? 'Paso 1 de 2 — Valide su Hoja de Resguardo de 256 bits'
                  : 'Paso 2 de 2 — Defina nueva contraseña sin perder datos'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            data-testid="recovery-modal-close-btn"
            aria-label="Cerrar recuperación"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        {step === 1 ? (
          <SuperadminRecoveryVerifyForm
            recoveryKey={recoveryKey}
            hexCount={hexCount}
            busy={busy}
            errorBox={errBox}
            onChangeKey={(v) => {
              setErrorMsg(null);
              setRecoveryKey(formatRecoveryKeyInput(v));
            }}
            onCancel={onClose}
            onSubmit={(e) => void submitVerify(e)}
          />
        ) : (
          <SuperadminRecoveryResetForm
            verified={verified}
            newPassword={creds.pw}
            confirmPassword={creds.confirm}
            newPin={creds.pin}
            busy={busy}
            errorBox={errBox}
            onChangePassword={(v) => setCred('pw', v)}
            onChangeConfirmPassword={(v) => setCred('confirm', v)}
            onChangePin={(v) => setCred('pin', v)}
            onCancel={onClose}
            onSubmit={(e) => void submitReset(e)}
          />
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
