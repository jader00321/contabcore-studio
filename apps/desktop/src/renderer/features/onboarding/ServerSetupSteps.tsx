import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  FolderOpen,
  KeyRound,
  Palette,
  ShieldCheck,
} from 'lucide-react';
import { isValidRucMod11 } from '@contabcore/shared';
import { PasswordInput } from '../../components/PasswordInput';
import type { ServerBootstrapInput } from '../../services/desktop-bridge';
import { applyBrandAccentTheme } from '../../styles/brand-theme';
import { OnboardingConfirmModal } from './OnboardingConfirmModal';

const PALETTES =
  'Azul Institucional:#1E40AF,Índigo Contable:#3730A3,Verde Esmeralda:#047857,Pizarra Carbón:#334155,Borgoña Jurídico:#881337,Petróleo:#0F766E'
    .split(',')
    .map((entry) => entry.split(':') as [string, string]);

function hexContrastWithWhite(hex: string): number | null {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) return null;
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 1.05 / (0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05);
}

function passwordStrength(pw: string): { label: string; cls: string } {
  if (pw.length < 8) return { label: 'Débil (mínimo 8 caracteres)', cls: 'text-red-700 bg-red-50' };
  const ok = pw.length >= 12 && /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /\d/.test(pw);
  return ok
    ? { label: 'Fuerte', cls: 'text-emerald-800 bg-emerald-50' }
    : { label: 'Media', cls: 'text-amber-800 bg-amber-50' };
}

export interface ServerSetupFormDraft {
  studioName: string;
  studioRuc: string;
  commercialBrand: string;
  downloadsRootPath: string;
  brandAccentHex: string;
  fullName: string;
  username: string;
  password: string;
  confirmPassword: string;
  pin: string;
  techSupportPassword: string;
}

export interface ServerSetupStepsProps {
  submitting: boolean;
  errorMessage: string | null;
  defaultDownloadsPath?: string;
  initialDraft?: Partial<ServerSetupFormDraft>;
  onDraftChange?: (draft: ServerSetupFormDraft) => void;
  onSelectDirectory?: (currentPath: string) => Promise<string | null>;
  onClearError?: () => void;
  onBack: () => void;
  onSubmit: (input: ServerBootstrapInput) => Promise<void>;
}

/** Pasos 1 y 2 de Rama A (PC Principal): Identidad del Estudio y Jefe del Estudio con PIN. */
export function ServerSetupSteps(props: ServerSetupStepsProps) {
  const {
    submitting,
    errorMessage,
    defaultDownloadsPath,
    initialDraft,
    onDraftChange,
    onSelectDirectory,
    onClearError,
    onBack,
    onSubmit,
  } = props;
  const [phase, setPhase] = useState<1 | 2>(1);
  const [localError, setLocalError] = useState<string | null>(null);
  const [browsingDir, setBrowsingDir] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<ServerBootstrapInput | null>(null);
  const [f, setF] = useState<ServerSetupFormDraft>(() => ({
    studioName: initialDraft?.studioName ?? '',
    studioRuc: initialDraft?.studioRuc ?? '',
    commercialBrand: initialDraft?.commercialBrand ?? '',
    downloadsRootPath:
      initialDraft?.downloadsRootPath ??
      (defaultDownloadsPath?.trim() || 'C:\\Estudio_Archivos_Tributarios'),
    brandAccentHex: initialDraft?.brandAccentHex ?? '#1E40AF',
    fullName: initialDraft?.fullName ?? '',
    username: initialDraft?.username ?? '',
    password: initialDraft?.password ?? '',
    confirmPassword: initialDraft?.confirmPassword ?? '',
    pin: initialDraft?.pin ?? '',
    techSupportPassword: initialDraft?.techSupportPassword ?? '',
  }));

  const set = <K extends keyof ServerSetupFormDraft>(k: K, val: ServerSetupFormDraft[K]) => {
    if (localError) setLocalError(null);
    onClearError?.();
    setF((p) => ({ ...p, [k]: val }));
  };

  useEffect(() => {
    onDraftChange?.(f);
  }, [f, onDraftChange]);

  useEffect(() => {
    applyBrandAccentTheme(f.brandAccentHex);
  }, [f.brandAccentHex]);

  const rucTrim = f.studioRuc.trim();
  const rucValid = rucTrim === '' ? null : isValidRucMod11(rucTrim);
  const contrastRatio = hexContrastWithWhite(f.brandAccentHex);
  const safePickerHex = /^#[0-9A-Fa-f]{6}$/.test(f.brandAccentHex)
    ? f.brandAccentHex.toLowerCase()
    : '#1e40af';
  const strength = passwordStrength(f.password);
  const passwordChecks = [
    { ok: f.password.length >= 8, label: 'Mínimo 8 caracteres (obligatorio)' },
    { ok: f.password.length >= 12, label: 'Al menos 12 caracteres (recomendado)' },
    { ok: /[A-Z]/.test(f.password) && /[a-z]/.test(f.password), label: 'Mayúsculas y minúsculas' },
    { ok: /\d/.test(f.password), label: 'Incluye al menos un número' },
  ];
  const hasConfirmInput = f.confirmPassword.length > 0;
  const passwordsMatch = f.password === f.confirmPassword;

  const handleBrowseDirectory = async () => {
    if (!onSelectDirectory || browsingDir) return;
    setBrowsingDir(true);
    try {
      const picked = await onSelectDirectory(f.downloadsRootPath);
      if (picked) set('downloadsRootPath', picked);
    } finally {
      setBrowsingDir(false);
    }
  };

  const handlePhase1Next = () => {
    const err =
      f.studioName.trim().length < 2
        ? 'Ingrese la Razón Social del estudio.'
        : rucTrim !== '' && !rucValid
          ? 'El RUC no supera la validación Módulo 11 SUNAT.'
          : f.downloadsRootPath.trim().length < 3
            ? 'Indique una carpeta de descargas válida.'
            : contrastRatio === null || contrastRatio < 4.5
              ? 'El color seleccionado requiere contraste legible (>= 4.5:1).'
              : null;
    if (err) return setLocalError(err);
    setLocalError(null);
    setPhase(2);
  };

  const handleSubmitForm = async (e: FormEvent) => {
    e.preventDefault();
    const techTrim = f.techSupportPassword.trim();
    const err =
      f.fullName.trim().length < 2 || f.username.trim().length < 3
        ? 'Complete nombre y usuario.'
        : f.password.length < 8
          ? 'La contraseña maestra debe tener al menos 8 caracteres.'
          : f.password !== f.confirmPassword
            ? 'Las contraseñas maestras no coinciden.'
            : !/^\d{4,6}$/.test(f.pin.trim())
              ? 'El PIN rápido requiere entre 4 y 6 dígitos numéricos.'
              : techTrim.length > 0 && techTrim.length < 6
                ? 'Si define una clave de Soporte Técnico, debe tener al menos 6 caracteres.'
                : null;
    if (err) return setLocalError(err);
    setLocalError(null);
    setPendingConfirm({
      studioName: f.studioName.trim(),
      studioRuc: rucTrim || null,
      downloadsRootPath: f.downloadsRootPath.trim(),
      commercialBrand: f.commercialBrand.trim() || f.studioName.trim(),
      brandAccentHex: f.brandAccentHex,
      fullName: f.fullName.trim(),
      username: f.username.trim(),
      password: f.password,
      pin: f.pin.trim(),
      ...(techTrim ? { techSupportPassword: techTrim } : {}),
    });
  };

  const inp = (
    label: string,
    key: keyof ServerSetupFormDraft,
    testId: string,
    flags = '',
    placeholder?: string,
  ) => (
    <label className="block text-xs font-medium text-slate-700">
      {label}
      <input
        type="text"
        required={flags.includes('req')}
        maxLength={flags.includes('11') ? 11 : undefined}
        inputMode={flags.includes('num') ? 'numeric' : undefined}
        data-testid={testId}
        placeholder={placeholder}
        value={f[key]}
        className={`${flags.includes('mono') ? 'tabular-fiscal ' : ''}cc-input`}
        onChange={(e) =>
          set(key, flags.includes('num') ? e.target.value.replace(/\D/g, '') : e.target.value)
        }
      />
    </label>
  );

  return (
    <>
      <form onSubmit={(e) => void handleSubmitForm(e)} className="space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div
            data-testid="onboarding-setup-stepper"
            className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-600"
          >
            <span
              className={`whitespace-nowrap ${phase === 1 ? 'rounded bg-brand px-2.5 py-1 text-white' : 'px-2 py-1'}`}
            >
              1. Estudio
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span
              className={`whitespace-nowrap ${phase === 2 ? 'rounded bg-brand px-2.5 py-1 text-white' : 'px-2 py-1'}`}
            >
              2. Jefe del Estudio
            </span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span className="whitespace-nowrap px-2 py-1 text-slate-400">3. Resguardo</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setLocalError(null);
              onClearError?.();
              if (phase === 2) setPhase(1);
              else onBack();
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Volver
          </button>
        </div>
        {(localError || errorMessage) && (
          <div
            role="alert"
            data-testid="onboarding-server-error-alert"
            className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" /> <span>{localError ?? errorMessage}</span>
          </div>
        )}
        {phase === 1 ? (
          <div key="server-phase-1" className="animate-view-enter space-y-4">
            <p className="text-xs text-slate-600">
              Identifique su estudio contable y dónde se guardarán las constancias PDF por RUC.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              {inp(
                'Razón Social del Estudio',
                'studioName',
                'onboarding-studio-name-input',
                'req',
                'Ej.: Estudio Contable Mendoza & Asociados S.A.C.',
              )}
              <div>
                {inp(
                  'RUC (Módulo 11)',
                  'studioRuc',
                  'onboarding-studio-ruc-input',
                  '11,mono,num',
                  'Ej.: 20601234567',
                )}
                {rucValid !== null && (
                  <span
                    className={`mt-1 inline-flex items-center gap-1 text-xs ${rucValid ? 'text-emerald-700' : 'text-red-700'}`}
                  >
                    {rucValid ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    )}
                    {rucValid ? 'RUC Módulo 11 válido' : 'Dígito verificador inválido'}
                  </span>
                )}
              </div>
              {inp(
                'Nombre Comercial',
                'commercialBrand',
                'onboarding-commercial-brand-input',
                '',
                'Ej.: Estudio Mendoza',
              )}
              <label className="block text-xs font-medium text-slate-700">
                Carpeta de Descargas Tributarias
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="text"
                    required
                    data-testid="onboarding-downloads-root-input"
                    title={f.downloadsRootPath}
                    value={f.downloadsRootPath}
                    onChange={(e) => set('downloadsRootPath', e.target.value)}
                    className="tabular-fiscal cc-input mt-0 min-w-0 flex-1 truncate"
                  />
                  {onSelectDirectory && (
                    <button
                      type="button"
                      data-testid="onboarding-downloads-browse-btn"
                      disabled={browsingDir}
                      onClick={() => void handleBrowseDirectory()}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-brand" />
                      Examinar...
                    </button>
                  )}
                </div>
                <span className="mt-1 block text-[11px] font-normal text-slate-500">
                  Aquí se organizarán automáticamente las constancias PDF por empresa
                </span>
              </label>
            </div>
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <span className="inline-flex items-center gap-1">
                  <Palette className="h-3.5 w-3.5" /> Color Marca Blanca (6 paletas de alto
                  contraste)
                </span>
                <span className="tabular-fiscal">
                  Contraste: {contrastRatio ? `${contrastRatio.toFixed(1)}:1` : 'Inválido'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {PALETTES.map(([name, hex]) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => set('brandAccentHex', hex)}
                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-xs ${f.brandAccentHex.toUpperCase() === hex ? 'border-slate-900 bg-white ring-2 ring-brand' : 'border-slate-300 bg-white'}`}
                  >
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: hex }} />{' '}
                    {name}
                  </button>
                ))}
                <div className="inline-flex items-center gap-2 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700">
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <span>Elegir color</span>
                    <input
                      type="color"
                      data-testid="onboarding-brand-color-picker"
                      aria-label="Selector visual de color"
                      value={safePickerHex}
                      onChange={(e) => set('brandAccentHex', e.target.value.toUpperCase())}
                      className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                    />
                  </label>
                  <input
                    type="text"
                    data-testid="onboarding-brand-hex-input"
                    aria-label="Color hexadecimal personalizado"
                    value={f.brandAccentHex}
                    onChange={(e) => set('brandAccentHex', e.target.value)}
                    className="tabular-fiscal w-20 rounded border border-slate-200 px-1.5 py-0.5 text-xs focus:border-brand focus:outline-none"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                data-testid="onboarding-server-step1-next-btn"
                onClick={handlePhase1Next}
                className="cc-btn-press rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-hover"
              >
                Continuar a Cuenta Principal
              </button>
            </div>
          </div>
        ) : (
          <div key="server-phase-2" className="animate-view-enter space-y-4">
            <p className="text-xs text-slate-600">
              Cree la cuenta principal del dueño o gerente del estudio para administrar clientes y
              accesos.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              {inp(
                'Nombre Completo',
                'fullName',
                'onboarding-admin-fullname-input',
                'req',
                'Ej.: José Mendoza Quispe',
              )}
              {inp(
                'Usuario',
                'username',
                'onboarding-admin-username-input',
                'req',
                'Ej.: jmendoza',
              )}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Contraseña Maestra
                  <PasswordInput
                    required
                    testId="onboarding-admin-password-input"
                    autoComplete="new-password"
                    value={f.password}
                    onChange={(e) => set('password', e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                    showLabel="Mostrar contraseña maestra"
                    hideLabel="Ocultar contraseña maestra"
                  />
                </label>
                <div className="space-y-1 rounded-md border border-slate-200 bg-slate-50 p-2">
                  {f.password.length > 0 && (
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${strength.cls}`}
                    >
                      Seguridad: {strength.label}
                    </span>
                  )}
                  <ul
                    data-testid="onboarding-password-checklist"
                    className="grid grid-cols-1 gap-1 text-[11px] sm:grid-cols-2"
                  >
                    {passwordChecks.map((chk) => (
                      <li
                        key={chk.label}
                        className={`flex items-center gap-1 ${chk.ok ? 'font-medium text-emerald-700' : 'text-slate-500'}`}
                      >
                        <Check
                          className={`h-3 w-3 shrink-0 ${chk.ok ? 'text-emerald-700' : 'text-slate-300'}`}
                          strokeWidth={2.25}
                        />
                        <span>{chk.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="space-y-4">
                <label className="block text-xs font-medium text-slate-700">
                  Confirmar Contraseña Maestra
                  <PasswordInput
                    required
                    testId="onboarding-admin-password-confirm-input"
                    autoComplete="new-password"
                    value={f.confirmPassword}
                    onChange={(e) => set('confirmPassword', e.target.value)}
                    placeholder="Repita su contraseña maestra"
                    showLabel="Mostrar confirmación de contraseña"
                    hideLabel="Ocultar confirmación de contraseña"
                  />
                  {hasConfirmInput && (
                    <span
                      data-testid="onboarding-password-match-status"
                      className={`mt-1 inline-flex items-center gap-1 text-xs ${passwordsMatch ? 'text-emerald-700' : 'text-red-700'}`}
                    >
                      {passwordsMatch ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Las contraseñas coinciden
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="h-3.5 w-3.5" /> Las contraseñas no coinciden
                        </>
                      )}
                    </span>
                  )}
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  <span className="flex items-center justify-between">
                    <span>PIN Rápido (4–6 dígitos)</span>
                    <span
                      data-testid="onboarding-pin-counter"
                      className={`tabular-fiscal text-[11px] font-semibold ${
                        f.pin.length >= 4 ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {f.pin.length}/6 dígitos
                    </span>
                  </span>
                  <PasswordInput
                    required
                    testId="onboarding-admin-pin-input"
                    inputMode="numeric"
                    pattern="[0-9]{4,6}"
                    maxLength={6}
                    value={f.pin}
                    onChange={(e) => set('pin', e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Ej. 4820"
                    inputClassName="tabular-fiscal cc-input mt-0 pr-9"
                    showLabel="Mostrar PIN rápido"
                    hideLabel="Ocultar PIN rápido"
                  />
                  <span className="mt-1 block text-[11px] font-normal text-slate-500">
                    Permite bloquear su pantalla en segundos con Ctrl+L o iniciar sesión diaria más
                    rápido
                  </span>
                </label>
              </div>
            </div>
            <label className="block text-xs font-medium text-slate-700">
              Clave de Soporte Técnico (Opcional)
              <PasswordInput
                testId="onboarding-tech-password-input"
                autoComplete="new-password"
                value={f.techSupportPassword}
                onChange={(e) => set('techSupportPassword', e.target.value)}
                placeholder="Opcional — mínimo 6 caracteres si desea activarla ahora"
                showLabel="Mostrar clave de soporte técnico"
                hideLabel="Ocultar clave de soporte técnico"
              />
              <span className="mt-1 block text-[11px] font-normal text-slate-500">
                Opcional: permite acceso de mantenimiento técnico solo con su autorización y sin ver
                claves de clientes. Puede configurarla luego en Administración.
              </span>
            </label>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <KeyRound className="h-3.5 w-3.5" /> Respaldo cifrado inicial en este equipo
              </span>
              <button
                type="submit"
                disabled={submitting}
                data-testid="onboarding-server-submit-btn"
                className="cc-btn-press inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                {submitting ? 'Preparando bóveda cifrada...' : 'Crear Estudio y Llave de Resguardo'}
              </button>
            </div>
          </div>
        )}
      </form>
      <OnboardingConfirmModal
        open={pendingConfirm !== null}
        submitting={submitting}
        draft={pendingConfirm}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={async () => {
          if (!pendingConfirm) return;
          const payload = pendingConfirm;
          setPendingConfirm(null);
          await onSubmit(payload);
        }}
      />
    </>
  );
}
