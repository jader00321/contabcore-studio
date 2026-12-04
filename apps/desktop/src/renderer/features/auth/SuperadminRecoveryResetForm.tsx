import type { FormEvent, ReactNode } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { PasswordInput } from '../../components/PasswordInput';

export interface SuperadminRecoveryResetFormProps {
  verified: { username: string; fullName: string } | null;
  newPassword: string;
  confirmPassword: string;
  newPin: string;
  busy: boolean;
  errorBox: ReactNode;
  onChangePassword: (v: string) => void;
  onChangeConfirmPassword: (v: string) => void;
  onChangePin: (v: string) => void;
  onCancel: () => void;
  onSubmit: (e: FormEvent) => void;
}

const CANCEL_BTN =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50';
const SUBMIT_BTN =
  'cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50';

/** Paso 2 de SuperadminRecoveryModal: nueva contraseña maestra obligatoria y PIN opcional. */
export function SuperadminRecoveryResetForm(p: SuperadminRecoveryResetFormProps) {
  return (
    <form onSubmit={p.onSubmit} className="space-y-3">
      {p.verified && (
        <div
          data-testid="recovery-verified-username"
          className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>
            Cuenta identificada: <strong>{p.verified.fullName}</strong> (usuario:{' '}
            <code className="font-mono font-bold">@{p.verified.username}</code>)
          </span>
        </div>
      )}
      <label className="block text-xs font-medium text-slate-700">
        Nueva Contraseña Maestra
        <PasswordInput
          required
          autoFocus
          testId="recovery-new-password-input"
          autoComplete="new-password"
          value={p.newPassword}
          onChange={(e) => p.onChangePassword(e.target.value)}
          placeholder="Mínimo 8 caracteres"
        />
      </label>
      <label className="block text-xs font-medium text-slate-700">
        Confirmar Nueva Contraseña
        <PasswordInput
          required
          testId="recovery-confirm-password-input"
          autoComplete="new-password"
          value={p.confirmPassword}
          onChange={(e) => p.onChangeConfirmPassword(e.target.value)}
          placeholder="Repita la contraseña"
        />
      </label>
      <label className="block text-xs font-medium text-slate-700">
        Nuevo PIN Rápido (opcional, 4–6 dígitos)
        <PasswordInput
          testId="recovery-new-pin-input"
          inputMode="numeric"
          maxLength={6}
          value={p.newPin}
          onChange={(e) => p.onChangePin(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder="Dejar vacío para conservar PIN actual"
          inputClassName="tabular-fiscal cc-input mt-0 pr-9"
        />
        <span className="mt-1 block text-[11px] font-normal text-slate-500">
          Opcional: déjelo vacío para conservar su PIN actual (desbloqueado), o escriba 4–6 dígitos
          para cambiarlo.
        </span>
      </label>
      {p.errorBox}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" disabled={p.busy} onClick={p.onCancel} className={CANCEL_BTN}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={p.busy}
          data-testid="recovery-reset-submit-btn"
          className={SUBMIT_BTN}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          {p.busy ? 'Guardando...' : 'Guardar Nueva Clave'}
        </button>
      </div>
    </form>
  );
}
