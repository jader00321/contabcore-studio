import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  KeyRound,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { isBrandAccentWcagCompliant } from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BootstrapResponse } from '@contabcore/shared/contracts/ipc';
import { PasswordInput } from '../../components/PasswordInput';
import type { DesktopBridge } from '../../services/desktop-bridge';
import { formatUiErrorMessage } from '../../services/error-messages';
import { formatNodeRoleLabel } from '../../services/ui-labels';
import { applyBrandAccentTheme } from '../../styles/brand-theme';
import { SuperadminRecoveryModal } from './SuperadminRecoveryModal';

const LAST_USERNAME_KEY = 'contabcore.last_username';

function readStoredUsername(): string {
  try {
    return typeof localStorage !== 'undefined'
      ? (localStorage.getItem(LAST_USERNAME_KEY) ?? '')
      : '';
  } catch {
    return '';
  }
}

function saveStoredUsername(username: string): void {
  try {
    if (typeof localStorage !== 'undefined' && username.trim()) {
      localStorage.setItem(LAST_USERNAME_KEY, username.trim());
    }
  } catch {
    // Entorno sin almacenamiento persistente
  }
}

export interface LoginScreenProps {
  bridge: DesktopBridge;
  bootstrap: BootstrapResponse;
  onAuthenticated: (res: { user: AuthUserProfile; bootstrap: BootstrapResponse }) => void;
  onBootstrapRefreshed: (nextBootstrap: BootstrapResponse) => void;
}

const CLS_INPUT =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-brand focus:outline-none';
const CLS_RETRY =
  'inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-400 bg-white px-3 py-1.5 font-semibold text-red-900 hover:bg-red-100 disabled:opacity-50';

/** Compuerta de inicio de sesion cuando el nodo ya esta configurado (`requiresLogin: true`). */
export function LoginScreen({
  bridge,
  bootstrap,
  onAuthenticated,
  onBootstrapRefreshed,
}: LoginScreenProps) {
  const [username, setUsername] = useState<string>(() => readStoredUsername());
  const [secret, setSecret] = useState('');
  const [authMode, setAuthMode] = useState<'password' | 'pin'>('password');
  const [recoveryHelpOpen, setRecoveryHelpOpen] = useState(false);
  const [recoveryModalOpen, setRecoveryModalOpen] = useState(false);
  const [recoverySuccessMsg, setRecoverySuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorSeq, setErrorSeq] = useState(0);
  const secretInputRef = useRef<HTMLInputElement | null>(null);

  const showError = (msg: string) => {
    setErrorMsg(msg);
    setErrorSeq((s) => s + 1);
  };

  const settings = bootstrap.studioSettingsPublic;
  const brandName = settings?.commercialBrand || settings?.studioName || 'ContabCore Studio';
  const rawAccent = settings?.brandAccentHex;
  const accentColor = rawAccent && isBrandAccentWcagCompliant(rawAccent) ? rawAccent : '#1E40AF';
  const serverDown = bootstrap.nodeRole === 'SERVER_MAIN' && bootstrap.serverState !== 'RUNNING';
  const portBusy =
    Boolean(bootstrap.serverError?.includes('EADDRINUSE')) || bootstrap.serverState === 'ERROR';

  useEffect(() => {
    applyBrandAccentTheme(accentColor);
  }, [accentColor]);

  const handleRetryServer = async () => {
    setRetrying(true);
    setErrorMsg(null);
    try {
      onBootstrapRefreshed(await bridge.retryServerStart());
    } catch (err) {
      setErrorMsg(formatUiErrorMessage(err, 'No se pudo reiniciar el servidor.'));
    } finally {
      setRetrying(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || serverDown) return;
    const u = username.trim();
    const s = authMode === 'pin' ? secret.replace(/\D/g, '').slice(0, 6) : secret.trim();
    if (!u || !s) return showError('Ingrese su usuario y credencial de acceso.');
    if (authMode === 'pin' && !/^\d{4,6}$/.test(s)) {
      return showError('El PIN rápido debe contener entre 4 y 6 dígitos numéricos.');
    }
    setSubmitting(true);
    setErrorMsg(null);
    setRecoverySuccessMsg(null);
    try {
      const res = await bridge.loginWithCredentials({
        username: u,
        ...(authMode === 'pin' ? { pin: s } : { password: s }),
      });
      saveStoredUsername(res.user.username || u);
      setSecret('');
      onAuthenticated(res);
    } catch (err) {
      showError(formatUiErrorMessage(err, 'Credenciales inválidas o acceso bloqueado.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main
      data-testid="login-screen"
      className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-slate-900"
    >
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-slate-300 bg-white p-6 shadow-md">
        <header className="flex items-center gap-3 border-b border-slate-200 pb-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand text-white">
            <Building2 className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold text-slate-900">{brandName}</h1>
            <p className="text-xs text-slate-600">
              {bootstrap.nodeRole === 'SERVER_MAIN'
                ? `PC Principal · Puerto :${bootstrap.serverPort}`
                : `${formatNodeRoleLabel(bootstrap.nodeRole)} · Conexión cifrada verificada`}
            </p>
          </div>
        </header>

        {serverDown && (
          <div
            data-testid="login-server-error-banner"
            role="alert"
            className="space-y-2 rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-950"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" strokeWidth={1.75} />
              <div className="space-y-1">
                <p className="font-bold">
                  {portBusy
                    ? `El puerto local ${bootstrap.serverPort} está ocupado por otra aplicación`
                    : 'Servidor local detenido'}
                </p>
                <p className="text-red-900">
                  {bootstrap.serverError ??
                    'Libere el puerto ocupado o reintente el arranque del servidor.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="login-retry-server-btn"
              disabled={retrying}
              onClick={() => void handleRetryServer()}
              className={CLS_RETRY}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
              <span>{retrying ? 'Reintentando...' : 'Reintentar Arranque Servidor'}</span>
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs">
            {(['password', 'pin'] as const).map((m) => (
              <button
                key={m}
                type="button"
                data-testid={m === 'password' ? 'login-mode-password-btn' : 'login-mode-pin-btn'}
                onClick={() => {
                  setAuthMode(m);
                  setSecret('');
                  setErrorMsg(null);
                  queueMicrotask(() => secretInputRef.current?.focus());
                }}
                className={`rounded-md py-1.5 font-semibold transition-all duration-150 ${authMode === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {m === 'password' ? 'Contraseña' : 'PIN Rápido'}
              </button>
            ))}
          </div>
          <label className="block text-xs font-medium text-slate-700">
            Usuario
            <input
              type="text"
              data-testid="login-username-input"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              className={`mt-1 ${CLS_INPUT}`}
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            {authMode === 'pin' ? 'PIN (4 a 6 dígitos)' : 'Contraseña'}
            <PasswordInput
              inputRef={secretInputRef}
              testId="login-secret-input"
              toggleTestId="login-secret-toggle-visibility"
              autoComplete="current-password"
              required
              inputMode={authMode === 'pin' ? 'numeric' : 'text'}
              maxLength={authMode === 'pin' ? 6 : undefined}
              value={secret}
              onChange={(e) =>
                setSecret(
                  authMode === 'pin'
                    ? e.target.value.replace(/\D/g, '').slice(0, 6)
                    : e.target.value,
                )
              }
              placeholder={authMode === 'pin' ? '••••' : '••••••••'}
              inputClassName={`pr-9 ${CLS_INPUT}`}
              showLabel={authMode === 'pin' ? 'Mostrar PIN' : 'Mostrar contraseña'}
              hideLabel={authMode === 'pin' ? 'Ocultar PIN' : 'Ocultar contraseña'}
            />
          </label>
          {recoverySuccessMsg && (
            <p
              data-testid="login-recovery-success-banner"
              role="status"
              className="animate-view-enter flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>{recoverySuccessMsg}</span>
            </p>
          )}
          {errorMsg && (
            <p
              key={errorSeq}
              data-testid="login-error-alert"
              role="alert"
              className="animate-shake rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {errorMsg}
            </p>
          )}
          <button
            type="submit"
            data-testid="login-submit-btn"
            disabled={submitting || serverDown}
            className="cc-btn-press inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
            <span>{submitting ? 'Validando sesión...' : 'Iniciar Sesión Segura'}</span>
          </button>
        </form>

        <div className="border-t border-slate-200 pt-3 text-center">
          <button
            type="button"
            data-testid="login-recovery-help-btn"
            aria-expanded={recoveryHelpOpen}
            onClick={() => setRecoveryHelpOpen((prev) => !prev)}
            className="text-xs font-medium text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-brand"
          >
            ¿Olvidó su contraseña o PIN?
          </button>
          {recoveryHelpOpen && (
            <div
              data-testid="login-recovery-help-box"
              className="animate-view-enter mt-2.5 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-left text-[11px] text-slate-700"
            >
              <p>
                <strong>Contadores y usuarios del estudio:</strong> solicite el restablecimiento al
                Jefe del Estudio desde <strong>Administración → Usuarios y Roles</strong>.
              </p>
              <p>
                <strong>Si es el Jefe del Estudio:</strong> recupere el acceso aquí mismo sin perder
                datos usando su <strong>Hoja de Resguardo de 256 bits</strong>
                {bootstrap.nodeRole !== 'SERVER_MAIN'
                  ? ' directamente desde la PC Principal.'
                  : '.'}
              </p>
              {bootstrap.nodeRole === 'SERVER_MAIN' && (
                <button
                  type="button"
                  data-testid="login-open-superadmin-recovery-btn"
                  onClick={() => {
                    setErrorMsg(null);
                    setRecoveryModalOpen(true);
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-text hover:bg-brand-soft-hover"
                >
                  <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Recuperar acceso con mi Hoja de Resguardo</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <SuperadminRecoveryModal
        open={recoveryModalOpen}
        onClose={() => setRecoveryModalOpen(false)}
        onVerifyKey={async (recoveryKey) => {
          const res = await bridge.recoverSuperadmin!({ mode: 'VERIFY', recoveryKey });
          if (res.mode !== 'VERIFY') {
            throw new Error('Respuesta inesperada al validar Hoja de Resguardo.');
          }
          return {
            superadminUsername: res.superadminUsername,
            superadminFullName: res.superadminFullName,
          };
        }}
        onResetCredentials={async (input) => {
          const res = await bridge.recoverSuperadmin!({
            mode: 'RESET',
            recoveryKey: input.recoveryKey,
            newPassword: input.newPassword,
            ...(input.newPin ? { newPin: input.newPin } : {}),
          });
          if (res.mode !== 'RESET') {
            throw new Error('Respuesta inesperada al restablecer credenciales.');
          }
          return { username: res.username };
        }}
        onRecovered={(recoveredUsername) => {
          saveStoredUsername(recoveredUsername);
          setUsername(recoveredUsername);
          setSecret('');
          setErrorMsg(null);
          setRecoveryModalOpen(false);
          setRecoveryHelpOpen(false);
          setRecoverySuccessMsg(
            `Clave restablecida para @${recoveredUsername}. Ingrese ahora su nueva credencial.`,
          );
          queueMicrotask(() => secretInputRef.current?.focus());
        }}
      />
    </main>
  );
}
