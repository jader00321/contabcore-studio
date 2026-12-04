import type { FormEvent, ReactNode } from 'react';
import { PasswordInput } from '../../components/PasswordInput';
import { RECOVERY_KEY_PLACEHOLDER_16 } from '../../services/recovery-key-format';

export interface SuperadminRecoveryVerifyFormProps {
  recoveryKey: string;
  hexCount: number;
  busy: boolean;
  errorBox: ReactNode;
  onChangeKey: (val: string) => void;
  onCancel: () => void;
  onSubmit: (e: FormEvent) => void;
}

const CANCEL_BTN =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50';
const SUBMIT_BTN =
  'cc-btn-press rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50';

/** Paso 1 de SuperadminRecoveryModal: ingreso y validación de Hoja de Resguardo 256-bit. */
export function SuperadminRecoveryVerifyForm(p: SuperadminRecoveryVerifyFormProps) {
  return (
    <form onSubmit={p.onSubmit} className="space-y-3.5">
      <p className="rounded-lg border border-amber-200 bg-amber-50/75 px-3 py-2 text-xs text-amber-950">
        No perderá empresas ni constancias guardadas. Ingrese los 16 bloques impresos en su Hoja de
        Resguardo física.
      </p>
      <label className="block text-xs font-medium text-slate-700">
        <span className="flex items-center justify-between gap-2">
          <span>Llave de Recuperación (256 bits)</span>
          <span className="tabular-fiscal text-[11px] font-semibold text-slate-500">
            {p.hexCount}/64 hex
          </span>
        </span>
        <PasswordInput
          required
          autoFocus
          testId="recovery-modal-key-input"
          toggleTestId="recovery-modal-key-toggle"
          value={p.recoveryKey}
          onChange={(e) => p.onChangeKey(e.target.value)}
          placeholder={RECOVERY_KEY_PLACEHOLDER_16}
          inputClassName="tabular-fiscal cc-input mt-0 pr-9 text-xs"
          showLabel="Mostrar llave"
          hideLabel="Ocultar llave"
        />
      </label>
      {p.errorBox}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={p.busy} onClick={p.onCancel} className={CANCEL_BTN}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={p.busy || p.hexCount !== 64}
          data-testid="recovery-verify-btn"
          className={SUBMIT_BTN}
        >
          {p.busy ? 'Validando llave...' : 'Verificar Hoja de Resguardo'}
        </button>
      </div>
    </form>
  );
}
