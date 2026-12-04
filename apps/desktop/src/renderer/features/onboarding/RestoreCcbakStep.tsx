import { useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, FolderOpen, Info, RotateCcw } from 'lucide-react';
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

export interface RestoreCcbakStepProps {
  onBack: () => void;
  onBrowseCcbak: () => Promise<string | null>;
  onRestore: (filePath: string, recoveryKey: string) => Promise<{ ok: boolean; message: string }>;
}

/** Etapa de Onboarding para restaurar un estudio desde respaldo cifrado .ccbak y llave 256-bit. */
export function RestoreCcbakStep({ onBack, onBrowseCcbak, onRestore }: RestoreCcbakStepProps) {
  const [path, setPath] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState<'browse' | 'restore' | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const hexCount = key.replace(/[^0-9A-Fa-f]/g, '').length;
  const submitting = busy === 'restore';
  const canSubmit = !submitting && path.trim().length > 0 && hexCount > 0;
  const setField = (fn: (v: string) => void, val: string) => {
    setFeedback(null);
    fn(val);
  };
  const runTask = async (kind: 'browse' | 'restore', fn: () => Promise<void>, msg: string) => {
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
  const pickFile = async () => {
    const picked = await onBrowseCcbak();
    if (picked) setPath(picked);
  };
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanPath = path.trim();
    const formattedKey = formatRecoveryKeyInput(key);
    if (!cleanPath || formattedKey.replace(/-/g, '').length !== 64) {
      return setFeedback({
        ok: false,
        text: !cleanPath
          ? 'Indique la ruta del archivo .ccbak.'
          : 'Ingrese los 64 caracteres hexadecimales completos (16 bloques de 4) de su Hoja de Resguardo.',
      });
    }
    const execRestore = async () => {
      const r = await onRestore(cleanPath, formattedKey);
      const msg = r.ok ? r.message : formatUiErrorMessage(r.message, 'No se pudo restaurar.');
      setFeedback({ ok: r.ok, text: msg });
    };
    void runTask('restore', execRestore, 'No se pudo restaurar el respaldo .ccbak.');
  };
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
          Úselo solo si formateó la PC o migró a un equipo nuevo y cuenta con su Hoja de Resguardo
          impresa.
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
                void runTask('browse', pickFile, 'No se pudo abrir el archivo .ccbak.')
              }
              className={CLS_BROWSE}
            >
              <FolderOpen className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} /> Examinar archivo
              .ccbak...
            </button>
          </div>
        </label>
      </div>
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-brand-text">
          Paso 2 de 2 — Ingrese los 16 bloques de su Hoja de Resguardo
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
