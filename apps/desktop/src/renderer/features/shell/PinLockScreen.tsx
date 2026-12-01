import { useState, type FormEvent } from 'react';
import { AlertTriangle, Lock, ShieldCheck } from 'lucide-react';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import { PasswordInput } from '../../components/PasswordInput';

export interface PinLockScreenProps {
  open: boolean;
  currentUser: AuthUserProfile;
  failedAttempts: number;
  requiresMasterPassword: boolean;
  onVerifyUnlock: (secretOrPin: string, asMasterPassword: boolean) => Promise<{ ok: boolean }>;
  onRecordFailure: () => void;
  onUnlocked: () => void;
}

/** Pantalla de bloqueo rapido Ctrl+L inmune a tecla Esc, con fallback a Contrasena Maestra tras 5 fallos. */
export function PinLockScreen({
  open,
  currentUser,
  failedAttempts,
  requiresMasterPassword,
  onVerifyUnlock,
  onRecordFailure,
  onUnlocked,
}: PinLockScreenProps) {
  const [credential, setCredential] = useState('');
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setErrorMsg(null);
    try {
      const result = await onVerifyUnlock(credential, requiresMasterPassword);
      if (result.ok) {
        setCredential('');
        onUnlocked();
        return;
      }
      onRecordFailure();
      const remaining = Math.max(0, 5 - (failedAttempts + 1));
      setErrorMsg(
        requiresMasterPassword
          ? 'Contraseña maestra incorrecta.'
          : remaining > 0
            ? `PIN incorrecto. Intentos restantes antes de solicitar contraseña maestra: ${remaining}.`
            : 'Se superaron 5 intentos de PIN. Ingrese su Contraseña Maestra.',
      );
      setCredential('');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-6"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bloqueo Rápido de Sesión"
        data-testid="pin-lock-screen"
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-white p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white">
            <Lock className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Sesión Bloqueada por Seguridad</h2>
            <p className="text-xs text-slate-600">
              {currentUser.fullName} ({currentUser.username}) · Portales pausados por seguridad
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block text-xs font-medium text-slate-700">
            {requiresMasterPassword ? 'Contraseña Maestra de Cuenta' : 'PIN Rápido (4 a 6 dígitos)'}
            <PasswordInput
              autoFocus
              required
              testId="pin-lock-input"
              toggleTestId="pin-lock-toggle-visibility"
              inputMode={requiresMasterPassword ? 'text' : 'numeric'}
              maxLength={requiresMasterPassword ? 128 : 6}
              value={credential}
              onChange={(e) =>
                setCredential(
                  requiresMasterPassword
                    ? e.target.value
                    : e.target.value.replace(/\D/g, '').slice(0, 6),
                )
              }
              placeholder={requiresMasterPassword ? 'Contraseña maestra...' : '****'}
              inputClassName="tabular-fiscal w-full rounded-md border border-slate-300 px-3 py-2 pr-9 text-center text-base font-bold tracking-widest text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand"
              showLabel={
                requiresMasterPassword ? 'Mostrar contraseña maestra' : 'Mostrar PIN rápido'
              }
              hideLabel={
                requiresMasterPassword ? 'Ocultar contraseña maestra' : 'Ocultar PIN rápido'
              }
            />
          </label>

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={checking}
            data-testid="pin-lock-submit-btn"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
            <span>{checking ? 'Validando...' : 'Desbloquear Sesión'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
