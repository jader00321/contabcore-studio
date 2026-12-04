import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, Printer, ShieldCheck } from 'lucide-react';

export interface RecoveryKeyCeremonyStepProps {
  recoveryKey: string;
  studioName?: string;
  onPrint?: () => void;
  onCopySecret?: (secretText: string) => Promise<void>;
  onWipeSecret?: () => Promise<void>;
  onCompleteCeremony: () => void;
}

/** Paso 3 de 3 (PC Principal): Ceremonia de Llave de Recuperación 256-bit y hoja imprimible. */
export function RecoveryKeyCeremonyStep({
  recoveryKey,
  studioName,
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
  const hasFourEntered = lastFourInput.length === 4;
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
    <div className="space-y-3">
      <div className="cc-print-hide space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
          <span
            data-testid="onboarding-step-3-badge"
            className="rounded bg-brand px-2.5 py-1 text-xs font-semibold text-white"
          >
            Paso 3 de 3 — Llave de Recuperación
          </span>
          <span className="text-[11px] font-medium text-slate-600">
            Su estudio y bóveda cifrada ya están activos; guarde estos códigos para finalizar.
          </span>
        </div>

        <div className="space-y-1.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
          <p className="flex items-center gap-2 text-sm font-bold text-amber-950">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" strokeWidth={1.75} />
            Su Seguro Maestro de Bóveda — Guarde estos 16 códigos ahora
          </p>
          <ul className="list-disc space-y-0.5 pl-5 text-[11px] text-amber-900">
            <li>
              Es la única llave física para recuperar acceso si olvida su contraseña o cambia de PC.
            </li>
            <li>No se envía a internet ni podemos recuperarla por usted desde soporte.</li>
            <li>Imprímala o guárdela fuera de este equipo antes de activar su oficina.</li>
          </ul>
        </div>

        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
          1. Imprima o copie estos 16 bloques de seguridad
        </p>

        <div
          data-testid="onboarding-recovery-key-blocks"
          className="tabular-fiscal grid grid-cols-2 gap-1.5 rounded-xl border border-slate-300 bg-slate-900 p-3 text-center text-sm font-semibold tracking-wider text-emerald-300 sm:grid-cols-4"
        >
          {groups.map((group, idx) => (
            <div key={`${group}-${idx}`} className="rounded bg-slate-800 px-2 py-1.5">
              {group}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            data-testid="onboarding-recovery-print-btn"
            onClick={() => (onPrint ? onPrint() : window.print())}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" strokeWidth={1.75} />
            Imprimir Hoja de Resguardo
          </button>

          <button
            type="button"
            data-testid="onboarding-recovery-copy-btn"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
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

        <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            2. Guárdela fuera de esta PC · 3. Confirme los últimos 4 caracteres
          </p>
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
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <input
                type="text"
                maxLength={4}
                data-testid="onboarding-recovery-confirm-input"
                value={lastFourInput}
                onChange={(e) =>
                  setLastFourInput(
                    e.target.value
                      .replace(/[^A-Za-z0-9]/g, '')
                      .toUpperCase()
                      .slice(0, 4),
                  )
                }
                placeholder="XXXX"
                className={`tabular-fiscal block w-40 rounded-md border bg-white px-3 py-2 text-sm uppercase text-slate-900 focus:outline-none focus:ring-2 ${
                  lastFourMatches
                    ? 'border-emerald-500 focus:ring-emerald-500'
                    : hasFourEntered
                      ? 'border-red-500 focus:ring-red-500'
                      : 'border-slate-300 focus:ring-brand'
                }`}
              />
              {lastFourInput.length > 0 && (
                <span
                  data-testid="onboarding-recovery-match-status"
                  className={`inline-flex items-center gap-1 text-xs font-medium ${
                    lastFourMatches
                      ? 'text-emerald-700'
                      : hasFourEntered
                        ? 'text-red-700'
                        : 'text-slate-600'
                  }`}
                >
                  {lastFourMatches ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Últimos 4 caracteres verificados
                    </>
                  ) : hasFourEntered ? (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5" /> No coincide con los últimos 4
                      caracteres
                    </>
                  ) : (
                    `${lastFourInput.length}/4 caracteres`
                  )}
                </span>
              )}
            </div>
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

      <section
        data-testid="onboarding-recovery-print-sheet"
        className="cc-print-sheet hidden space-y-4 rounded-xl border border-slate-900 bg-white p-6 text-slate-900"
      >
        <div className="border-b border-slate-300 pb-3">
          <h2 className="text-lg font-bold">Hoja de Resguardo — Llave de Recuperación</h2>
          <p className="text-xs text-slate-700">
            Estudio: {studioName?.trim() || 'ContabCore Studio'} · Fecha de emisión:{' '}
            {new Date().toLocaleDateString('es-PE')}
          </p>
        </div>
        <p className="text-xs text-slate-800">
          Guarde este documento en un lugar físico seguro fuera de la PC Principal. Es indispensable
          junto a su respaldo cifrado (.ccbak) para recuperar la bóveda de claves ante un cambio de
          equipo o falla de disco.
        </p>
        <div className="tabular-fiscal grid grid-cols-4 gap-3 pt-2 text-center text-base font-bold tracking-widest">
          {groups.map((group, idx) => (
            <div key={`print-${group}-${idx}`} className="rounded border border-slate-900 p-3">
              {group}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
