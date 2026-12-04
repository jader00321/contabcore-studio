import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  FolderOpen,
  Info,
  KeyRound,
  Printer,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type {
  BackupRestoreIpcRequest,
  BackupRestoreIpcResult,
  RestoreCcbakMode,
} from '@contabcore/shared/contracts/ipc';
import { PasswordInput } from '../../components/PasswordInput';
import { formatUiErrorMessage } from '../../services/error-messages';
import {
  formatRecoveryKeyInput,
  RECOVERY_KEY_PLACEHOLDER_16,
} from '../../services/recovery-key-format';

export { formatRecoveryKeyInput };
const CLS_BROWSE =
  'inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50';
const CLS_SUBMIT =
  'rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50';
const CLS_NOTE =
  'flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950';
const CLS_FB = 'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium';

function splitBlocks4(rawKey: string): string[] {
  const parts = rawKey
    .split('-')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1 && parts.every((p) => p.length === 4)) return parts;
  const clean = rawKey.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return clean.match(/.{1,4}/g) ?? parts;
}

export interface RestoreCcbakStepProps {
  onBack: () => void;
  onBrowseCcbak: () => Promise<string | null>;
  onRestore: (payload: BackupRestoreIpcRequest) => Promise<BackupRestoreIpcResult>;
  onContinueAfterGeneratedKey?: () => Promise<void> | void;
  onCopySecret?: (secretText: string) => Promise<void>;
  onWipeSecret?: () => Promise<void>;
}

/** Etapa de Onboarding para restaurar desde .ccbak (Contraseña Maestra o 16 códigos). */
export function RestoreCcbakStep({
  onBack,
  onBrowseCcbak,
  onRestore,
  onContinueAfterGeneratedKey,
  onCopySecret,
  onWipeSecret,
}: RestoreCcbakStepProps) {
  const [path, setPath] = useState('');
  const [mode, setMode] = useState<RestoreCcbakMode>('ADMIN_PASSWORD');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState<'browse' | 'restore' | 'continue' | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const wipeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (wipeTimerRef.current !== null) clearTimeout(wipeTimerRef.current);
    },
    [],
  );

  const hexCount = key.replace(/[^0-9A-Fa-f]/g, '').length;
  const submitting = busy === 'restore';
  const canSubmit =
    !submitting &&
    path.trim().length > 0 &&
    (mode === 'ADMIN_PASSWORD'
      ? adminUsername.trim().length > 0 && adminPassword.length > 0
      : hexCount > 0);

  const setField = (fn: (v: string) => void, val: string) => {
    setFeedback(null);
    fn(val);
  };

  const runTask = async (
    kind: 'browse' | 'restore' | 'continue',
    fn: () => Promise<void>,
    msg: string,
  ) => {
    setBusy(kind);
    setFeedback(null);
    try {
      await fn();
    } catch (err) {
      setFeedback({ ok: false, text: formatUiErrorMessage(err, msg) });
    } finally {
      setBusy(null);
    }
  };

  const handleCopyGenerated = async () => {
    if (!generatedKey) return;
    try {
      if (onCopySecret) {
        await onCopySecret(generatedKey);
      } else {
        await navigator.clipboard?.writeText(generatedKey);
      }
      setCopiedKey(true);
      if (wipeTimerRef.current !== null) clearTimeout(wipeTimerRef.current);
      wipeTimerRef.current = setTimeout(() => {
        if (onWipeSecret) {
          void onWipeSecret().catch(() => undefined);
        } else {
          void navigator.clipboard?.writeText('').catch(() => undefined);
        }
        setCopiedKey(false);
      }, 30_000);
    } catch {
      setCopiedKey(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanPath = path.trim();
    if (!cleanPath) {
      return setFeedback({ ok: false, text: 'Indique la ruta del archivo .ccbak.' });
    }
    let payload: BackupRestoreIpcRequest;
    if (mode === 'ADMIN_PASSWORD') {
      if (!adminUsername.trim() || !adminPassword) {
        return setFeedback({
          ok: false,
          text: 'Ingrese el usuario y la contraseña maestra del Jefe del Estudio.',
        });
      }
      payload = {
        mode: 'ADMIN_PASSWORD',
        filePath: cleanPath,
        adminUsername: adminUsername.trim(),
        adminPassword,
      };
    } else {
      const formattedKey = formatRecoveryKeyInput(key);
      if (formattedKey.replace(/-/g, '').length !== 64) {
        return setFeedback({
          ok: false,
          text: 'Ingrese los 64 caracteres hexadecimales completos (16 bloques de 4) de su Hoja de Resguardo.',
        });
      }
      payload = { mode: 'RECOVERY_KEY', filePath: cleanPath, recoveryKey: formattedKey };
    }

    void runTask(
      'restore',
      async () => {
        const r = await onRestore(payload);
        if (!r.ok) {
          const formatted = formatUiErrorMessage(
            r.error ? { code: r.error, message: r.message } : r.message,
            'No se pudo restaurar el respaldo .ccbak.',
          );
          setFeedback({ ok: false, text: formatted });
          return;
        }
        setAdminPassword('');
        setKey('');
        if (r.generatedRecoveryKey) {
          setGeneratedKey(r.generatedRecoveryKey);
        }
        setFeedback({ ok: true, text: r.message });
      },
      'No se pudo restaurar el respaldo .ccbak.',
    );
  };

  if (generatedKey) {
    const blocks = splitBlocks4(generatedKey);
    return (
      <section data-testid="onboarding-restore-generated-key-panel" className="space-y-4">
        <div className="cc-print-hide space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <h2 className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
              Estudio restaurado — Nueva Hoja de Resguardo Generada
            </h2>
            <span className="rounded bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900">
              Llave 256 bits emitida
            </span>
          </div>
          <div className={CLS_NOTE}>
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" strokeWidth={1.75} />
            <p>
              Su bóveda fue restaurada con la Contraseña Maestra del Jefe. Generamos esta nueva Hoja
              de Resguardo de <strong>16 códigos</strong> para este equipo;{' '}
              <strong>imprímala o guárdela fuera de esta PC</strong> antes de iniciar sesión.
            </p>
          </div>
          <div
            data-testid="onboarding-restore-generated-key-blocks"
            className="tabular-fiscal grid grid-cols-2 gap-1.5 rounded-xl border border-slate-300 bg-slate-900 p-3 text-center text-sm font-semibold tracking-wider text-emerald-300 sm:grid-cols-4"
          >
            {blocks.map((group, idx) => (
              <div key={`${group}-${idx}`} className="rounded bg-slate-800 px-2 py-1.5">
                {group}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="onboarding-restore-print-key-btn"
                onClick={() => window.print()}
                className={CLS_BROWSE}
              >
                <Printer className="h-4 w-4" strokeWidth={1.75} />
                Imprimir Hoja
              </button>
              <button
                type="button"
                data-testid="onboarding-restore-copy-key-btn"
                onClick={() => void handleCopyGenerated()}
                className={CLS_BROWSE}
              >
                {copiedKey ? (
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
            <button
              type="button"
              data-testid="onboarding-restore-continue-login-btn"
              disabled={busy === 'continue'}
              onClick={() =>
                void runTask(
                  'continue',
                  async () => {
                    await onContinueAfterGeneratedKey?.();
                  },
                  'No se pudo avanzar al inicio de sesión.',
                )
              }
              className={CLS_SUBMIT}
            >
              Continuar al Inicio de Sesión
            </button>
          </div>
        </div>
        <section
          data-testid="onboarding-restore-print-sheet"
          className="cc-print-sheet hidden space-y-4 rounded-xl border border-slate-900 bg-white p-6 text-slate-900"
        >
          <div className="border-b border-slate-300 pb-3">
            <h2 className="text-lg font-bold">Hoja de Resguardo Regenerada — ContabCore Studio</h2>
            <p className="text-xs text-slate-700">
              Emitida tras restauración con Contraseña Maestra ·{' '}
              {new Date().toLocaleDateString('es-PE')}
            </p>
          </div>
          <div className="tabular-fiscal grid grid-cols-4 gap-3 pt-2 text-center text-base font-bold tracking-widest">
            {blocks.map((group, idx) => (
              <div key={`p-${group}-${idx}`} className="rounded border border-slate-900 p-3">
                {group}
              </div>
            ))}
          </div>
        </section>
      </section>
    );
  }

  const counterCls = `tabular-fiscal text-[11px] font-semibold ${hexCount === 64 ? 'text-emerald-700' : 'text-slate-500'}`;
  const FbIcon = feedback?.ok ? CheckCircle2 : AlertTriangle;

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
          <RotateCcw className="h-4 w-4 text-brand" strokeWidth={1.75} />
          Restaurar Estudio desde Respaldo Cifrado (.ccbak)
        </h2>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Volver
        </button>
      </div>
      <div data-testid="onboarding-restore-usage-note" className={CLS_NOTE}>
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" strokeWidth={1.75} />
        <p>
          Un archivo <strong>.ccbak</strong> contiene todas sus empresas, usuarios y bóveda cifrada.
          Úselo solo si formateó la PC o migró a un equipo nuevo con su Contraseña Maestra del Jefe
          o su Hoja de Resguardo impresa.
        </p>
      </div>
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-brand-text">
          Paso 1 de 2 — Seleccione su archivo de respaldo (.ccbak)
        </p>
        <label className="block text-xs font-medium text-slate-700">
          Archivo de Respaldo (.ccbak)
          <div className="mt-1 flex items-center gap-2">
            <input
              type="text"
              required
              data-testid="onboarding-restore-path-input"
              title={path}
              value={path}
              onChange={(e) => setField(setPath, e.target.value)}
              placeholder="Ej.: D:\ContabCore_Respaldo\estudio-backup.ccbak"
              className="tabular-fiscal cc-input mt-0 min-w-0 flex-1 text-xs"
            />
            <button
              type="button"
              data-testid="onboarding-restore-browse-btn"
              disabled={busy !== null}
              onClick={() =>
                void runTask(
                  'browse',
                  async () => {
                    const picked = await onBrowseCcbak();
                    if (picked) setPath(picked);
                  },
                  'No se pudo abrir el archivo .ccbak.',
                )
              }
              className={CLS_BROWSE}
            >
              <FolderOpen className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} /> Examinar archivo
              .ccbak...
            </button>
          </div>
        </label>
      </div>
      <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
        <p className="text-[11px] font-bold uppercase tracking-wide text-brand-text">
          Paso 2 de 2 — Elija cómo descifrar este respaldo
        </p>
        <div role="tablist" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'ADMIN_PASSWORD'}
            data-testid="onboarding-restore-tab-admin"
            onClick={() => {
              setFeedback(null);
              setMode('ADMIN_PASSWORD');
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              mode === 'ADMIN_PASSWORD'
                ? 'border-brand bg-brand text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            Con Contraseña Maestra del Jefe
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'RECOVERY_KEY'}
            data-testid="onboarding-restore-tab-key"
            onClick={() => {
              setFeedback(null);
              setMode('RECOVERY_KEY');
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              mode === 'RECOVERY_KEY'
                ? 'border-brand bg-brand text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            Con Hoja de Resguardo (16 códigos)
          </button>
        </div>

        {mode === 'ADMIN_PASSWORD' ? (
          <div className="space-y-2.5 pt-1">
            <p className="text-[11px] text-slate-600">
              Usa el usuario y la contraseña maestra del contador jefe (SUPERADMIN) que estaban
              activos al crear este respaldo.
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="block text-xs font-medium text-slate-700">
                Usuario del Jefe (SUPERADMIN)
                <input
                  type="text"
                  required
                  data-testid="onboarding-restore-admin-username-input"
                  autoComplete="username"
                  value={adminUsername}
                  onChange={(e) => setField(setAdminUsername, e.target.value)}
                  placeholder="Ej.: admin"
                  className="cc-input mt-1 text-xs"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Contraseña Maestra
                <PasswordInput
                  required
                  testId="onboarding-restore-admin-password-input"
                  toggleTestId="onboarding-restore-admin-password-toggle"
                  autoComplete="current-password"
                  value={adminPassword}
                  onChange={(e) => setField(setAdminPassword, e.target.value)}
                  placeholder="Contraseña maestra del Jefe"
                  inputClassName="cc-input mt-0 pr-9 text-xs"
                  showLabel="Mostrar contraseña maestra"
                  hideLabel="Ocultar contraseña maestra"
                />
              </label>
            </div>
          </div>
        ) : (
          <div className="space-y-2 pt-1">
            <p className="text-[11px] text-slate-600">
              Usa tu hoja física impresa de 16 bloques si olvidaste la contraseña maestra o
              restauras un respaldo antiguo.
            </p>
            <label className="block text-xs font-medium text-slate-700">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span>Llave de Recuperación Física (256 bits)</span>
                <span data-testid="onboarding-restore-key-counter" className={counterCls}>
                  {hexCount}/64 caracteres hex (16 bloques)
                </span>
              </span>
              <PasswordInput
                required
                testId="onboarding-restore-key-input"
                toggleTestId="onboarding-restore-key-toggle"
                autoComplete="off"
                value={key}
                onChange={(e) => setField(setKey, formatRecoveryKeyInput(e.target.value))}
                placeholder={RECOVERY_KEY_PLACEHOLDER_16}
                inputClassName="tabular-fiscal cc-input mt-0 pr-9 text-xs"
                showLabel="Mostrar llave de recuperación"
                hideLabel="Ocultar llave de recuperación"
              />
              <span className="mt-1 block text-[11px] font-normal text-slate-500">
                Puede pegar los 16 bloques con guiones o espacios; se normalizan automáticamente.
              </span>
            </label>
          </div>
        )}
      </div>
      {feedback && (
        <p
          role={feedback.ok ? 'status' : 'alert'}
          data-testid={feedback.ok ? 'onboarding-restore-success' : 'onboarding-restore-error'}
          className={`${CLS_FB} ${feedback.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`}
        >
          <FbIcon className={`h-4 w-4 shrink-0 ${feedback.ok ? 'text-emerald-700' : ''}`} />
          {feedback.text}
        </p>
      )}
      <div className="flex justify-end">
        <button
          type="submit"
          data-testid="onboarding-restore-submit-btn"
          disabled={!canSubmit}
          className={CLS_SUBMIT}
        >
          {submitting ? 'Validando y restaurando...' : 'Validar y Restaurar Bóveda'}
        </button>
      </div>
    </form>
  );
}
