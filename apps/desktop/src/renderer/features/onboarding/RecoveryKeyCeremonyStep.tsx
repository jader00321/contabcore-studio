import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, Printer, ShieldCheck } from 'lucide-react';

export interface RecoveryKeyCeremonyStepProps {
  recoveryKey: string;
  onPrint?: () => void;
  onCopySecret?: (secretText: string) => Promise<void>;
  onWipeSecret?: () => Promise<void>;
  onCompleteCeremony: () => void;
}

/** Paso 3 de Rama A: Exhibicion de Recovery Key 256-bit, copia con wipe 30s y compuerta 4 chars. */
export function RecoveryKeyCeremonyStep({
  recoveryKey,
  onPrint,
  onCopySecret,
  onWipeSecret,
  onCompleteCeremony,
}: RecoveryKeyCeremonyStepProps) {
  const [copied, setCopied] = useState(false);
  const [confirmedSaved, setConfirmedSaved] = useState(false);
  const [lastFourInput, setLastFourInput] = useState('');
  const wipeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const normalizedKey = recoveryKey.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const expectedLast4 = normalizedKey.slice(-4);
  const hyphenParts = recoveryKey
    .split('-')
    .map((part) => part.trim())
    .filter(Boolean);
  const groups =
    hyphenParts.length > 1 && hyphenParts.every((p) => p.length === 4)
      ? hyphenParts
      : (normalizedKey.match(/.{1,4}/g) ?? hyphenParts);
  const lastFourMatches =
    lastFourInput.trim().toUpperCase() === expectedLast4 && expectedLast4.length === 4;
  const canProceed = confirmedSaved && lastFourMatches;

  useEffect(() => {
    return () => {
      if (wipeTimerRef.current !== null) clearTimeout(wipeTimerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    try {
      if (onCopySecret) {
        await onCopySecret(recoveryKey);
      } else {
        await navigator.clipboard?.writeText(recoveryKey);
      }
      setCopied(true);
      if (wipeTimerRef.current !== null) clearTimeout(wipeTimerRef.current);
      wipeTimerRef.current = setTimeout(() => {
        if (onWipeSecret) {
          void onWipeSecret().catch(() => undefined);
        } else {
          void navigator.clipboard?.writeText('').catch(() => undefined);
        }
        setCopied(false);
      }, 30_000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" strokeWidth={1.75} />
        <div>
          <p className="font-semibold">
            Ceremonia Obligatoria de Llave de Recuperación Física (256 bits)
          </p>
          <p className="mt-0.5">
            La llave maestra de la bóveda quedó protegida en este equipo Windows. Guarde esta llave
            fuera del equipo para recuperar el estudio si el disco falla.
          </p>
        </div>
      </div>

      <div
        data-testid="onboarding-recovery-key-blocks"
        className="tabular-fiscal grid grid-cols-2 gap-2 rounded-xl border border-slate-300 bg-slate-900 p-4 text-center text-sm font-semibold tracking-wider text-emerald-300 sm:grid-cols-4"
      >
        {groups.map((group, idx) => (
          <div key={`${group}-${idx}`} className="rounded bg-slate-800 px-2 py-2">
            {group}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => (onPrint ? onPrint() : window.print())}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <Printer className="h-4 w-4" strokeWidth={1.75} />
          Imprimir Hoja de Resguardo
        </button>

        <button
          type="button"
          data-testid="onboarding-recovery-copy-btn"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          {copied ? (
            <>
              <Check className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
              Copiada (se limpia en 30 s)
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" strokeWidth={1.75} />
              Copiar (autolimpieza 30 s)
            </>
          )}
        </button>
      </div>

      <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-800">
          <input
            type="checkbox"
            data-testid="onboarding-recovery-checkbox"
            checked={confirmedSaved}
            onChange={(e) => setConfirmedSaved(e.target.checked)}
            className="h-4 w-4 rounded border-slate-400 accent-brand text-brand"
          />
          <span>Confirmo que guardé la Llave de Recuperación fuera de esta PC</span>
        </label>

        <label className="block text-xs font-medium text-slate-700">
          Verificación obligatoria: ingrese los últimos 4 caracteres de su Llave de Recuperación
          <input
            type="text"
            maxLength={4}
            data-testid="onboarding-recovery-confirm-input"
            value={lastFourInput}
            onChange={(e) => setLastFourInput(e.target.value.toUpperCase())}
            placeholder="XXXX"
            className="tabular-fiscal mt-1 block w-40 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </label>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={!canProceed}
          data-testid="onboarding-recovery-finish-btn"
          onClick={onCompleteCeremony}
          className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
          Confirmar y Activar Servidor
        </button>
      </div>
    </div>
  );
}
