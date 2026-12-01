import { useState, type FormEvent } from 'react';
import { AlertCircle, KeyRound, Loader2, ShieldAlert } from 'lucide-react';
import { PasswordInput } from '../../components/PasswordInput';
import { getMutationGuardProps } from '../../services/contingency-guard';

export interface TechSupportLoginGateProps {
  isContingencyOffline: boolean;
  submitting: boolean;
  error: string | null;
  onAuthenticate: (credentials: { username: string; technicalKey: string }) => Promise<void>;
}

/** Compuerta de autenticacion tecnica obligatoria (TECH_SUPPORT) para operar consola SQLite. */
export function TechSupportLoginGate({
  isContingencyOffline,
  submitting,
  error,
  onAuthenticate,
}: TechSupportLoginGateProps) {
  const [username, setUsername] = useState('tech');
  const [technicalKey, setTechnicalKey] = useState('');
  const guardProps = getMutationGuardProps(
    isContingencyOffline,
    'Autenticar sesión técnica de Soporte Técnico',
  );

  const handleSubmit = (evt: FormEvent<HTMLFormElement>) => {
    evt.preventDefault();
    if (!technicalKey.trim() || guardProps.disabled || submitting) return;
    void onAuthenticate({ username: username.trim() || 'tech', technicalKey });
  };

  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" strokeWidth={1.75} />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-slate-900">
            Autenticación requerida de Soporte Técnico
          </h3>
          <p className="mt-1 text-xs text-slate-700">
            Incluso el rol Jefe del Estudio visualiza únicamente métricas de solo lectura hasta
            iniciar una sesión técnica autenticada con llave de Soporte Técnico.
          </p>

          <form
            data-testid="tech-login-gate-form"
            onSubmit={handleSubmit}
            className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            <label className="block text-xs font-medium text-slate-700">
              Usuario técnico
              <input
                type="text"
                data-testid="tech-login-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                placeholder="tech"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-brand focus:outline-none"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Llave técnica de mantenimiento
              <PasswordInput
                testId="tech-login-key"
                toggleTestId="tech-login-key-toggle-visibility"
                value={technicalKey}
                onChange={(e) => setTechnicalKey(e.target.value)}
                required
                placeholder="Ingrese clave de Soporte Técnico"
                inputClassName="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 pr-9 text-xs text-slate-900 focus:border-brand focus:outline-none"
                showLabel="Mostrar llave técnica"
                hideLabel="Ocultar llave técnica"
              />
            </label>

            <div className="flex items-end">
              <button
                type="submit"
                data-testid="tech-login-submit"
                disabled={guardProps.disabled || submitting || !technicalKey.trim()}
                title={guardProps.title}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
                ) : (
                  <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                Desbloquear consola SQLite
              </button>
            </div>
          </form>

          {error && (
            <div
              role="alert"
              className="mt-3 flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
