import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FolderOpen,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import { isValidRucMod11 } from '@contabcore/shared';
import type { ServerBootstrapInput } from '../../services/desktop-bridge';
import { applyBrandAccentTheme } from '../../styles/brand-theme';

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

export interface ServerSetupStepsProps {
  submitting: boolean;
  errorMessage: string | null;
  onBack: () => void;
  onSubmit: (input: ServerBootstrapInput) => Promise<void>;
}

/** Pasos 1 y 2 de Rama A (SERVER_MAIN): Identidad del Estudio y SUPERADMIN con PIN. */
export function ServerSetupSteps(props: ServerSetupStepsProps) {
  const { submitting, errorMessage, onBack, onSubmit } = props;
  const [phase, setPhase] = useState<1 | 2>(1);
  const [localError, setLocalError] = useState<string | null>(null);
  const [f, setF] = useState({
    studioName: '',
    studioRuc: '',
    commercialBrand: '',
    downloadsRootPath: 'C:\\Estudio_Archivos_Tributarios',
    brandAccentHex: '#1E40AF',
    fullName: '',
    username: '',
    password: '',
    pin: '',
    techSupportPassword: '',
  });
  const set = <K extends keyof typeof f>(k: K, val: (typeof f)[K]) =>
    setF((p) => ({ ...p, [k]: val }));

  useEffect(() => {
    applyBrandAccentTheme(f.brandAccentHex);
  }, [f.brandAccentHex]);
  const rucTrim = f.studioRuc.trim();
  const rucValid = rucTrim === '' ? null : isValidRucMod11(rucTrim);
  const contrastRatio = hexContrastWithWhite(f.brandAccentHex);
  const strength = passwordStrength(f.password);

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
    const err =
      f.fullName.trim().length < 2 || f.username.trim().length < 3
        ? 'Complete nombre y usuario.'
        : f.password.length < 8
          ? 'Contraseña maestra mínima de 8 caracteres.'
          : !/^\d{4,6}$/.test(f.pin.trim())
            ? 'El PIN rápido requiere entre 4 y 6 dígitos.'
            : null;
    if (err) return setLocalError(err);
    setLocalError(null);
    await onSubmit({
      studioName: f.studioName.trim(),
      studioRuc: rucTrim || null,
      downloadsRootPath: f.downloadsRootPath.trim(),
      commercialBrand: f.commercialBrand.trim() || f.studioName.trim(),
      brandAccentHex: f.brandAccentHex,
      fullName: f.fullName.trim(),
      username: f.username.trim(),
      password: f.password,
      pin: f.pin.trim(),
      ...(f.techSupportPassword.trim()
        ? { techSupportPassword: f.techSupportPassword.trim() }
        : {}),
    });
  };

  const inp = (label: string, key: keyof typeof f, testId: string, flags = '') => (
    <label className="block text-xs font-medium text-slate-700">
      {label}
      <input
        type={flags.includes('pw') ? 'password' : 'text'}
        required={flags.includes('req')}
        maxLength={flags.includes('11') ? 11 : flags.includes('6') ? 6 : undefined}
        inputMode={flags.includes('num') ? 'numeric' : undefined}
        data-testid={testId}
        value={f[key]}
        className={`${flags.includes('mono') ? 'tabular-fiscal ' : ''}cc-input`}
        onChange={(e) =>
          set(key, flags.includes('num') ? e.target.value.replace(/\D/g, '') : e.target.value)
        }
      />
    </label>
  );

  return (
    <form onSubmit={handleSubmitForm} className="space-y-4">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          <span className={phase === 1 ? 'rounded bg-brand px-2 py-1 text-white' : 'px-2 py-1'}>
            1. Estudio
          </span>
          <span className={phase === 2 ? 'rounded bg-brand px-2 py-1 text-white' : 'px-2 py-1'}>
            2. Jefe del Estudio
          </span>
        </div>
        <button
          type="button"
          onClick={phase === 2 ? () => setPhase(1) : onBack}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Volver
        </button>
      </div>
      {(localError || errorMessage) && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          <AlertTriangle className="h-4 w-4 shrink-0" /> <span>{localError ?? errorMessage}</span>
        </div>
      )}
      {phase === 1 ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {inp('Razón Social del Estudio', 'studioName', 'onboarding-studio-name-input', 'req')}
            <div>
              {inp('RUC (Módulo 11)', 'studioRuc', 'onboarding-studio-ruc-input', '11,mono')}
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
            {inp('Nombre Comercial', 'commercialBrand', 'onboarding-commercial-brand-input')}
            {inp(
              'Ruta Descargas',
              'downloadsRootPath',
              'onboarding-downloads-root-input',
              'req,mono',
            )}
          </div>
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex justify-between text-xs font-medium text-slate-700">
              <span className="inline-flex items-center gap-1">
                <FolderOpen className="h-3.5 w-3.5" /> Color Marca Blanca (6 paletas de alto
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
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: hex }} /> {name}
                </button>
              ))}
              <input
                type="text"
                aria-label="Color hexadecimal personalizado"
                value={f.brandAccentHex}
                onChange={(e) => set('brandAccentHex', e.target.value)}
                className="tabular-fiscal w-24 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="onboarding-server-step1-next-btn"
              onClick={handlePhase1Next}
              className="rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-hover"
            >
              Continuar a Cuenta Principal
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {inp('Nombre Completo', 'fullName', 'onboarding-admin-fullname-input', 'req')}
            {inp('Usuario', 'username', 'onboarding-admin-username-input', 'req')}
            <div>
              {inp('Contraseña Maestra', 'password', 'onboarding-admin-password-input', 'pw,req')}
              {f.password.length > 0 && (
                <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-xs ${strength.cls}`}>
                  {strength.label}
                </span>
              )}
            </div>
            {inp('PIN (4-6 dígitos)', 'pin', 'onboarding-admin-pin-input', 'pw,req,6,mono,num')}
          </div>
          {inp(
            'Clave de Soporte Técnico',
            'techSupportPassword',
            'onboarding-tech-password-input',
            'pw',
          )}
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <KeyRound className="h-3.5 w-3.5" /> Clave técnica configurable en Administración
            </span>
            <button
              type="submit"
              disabled={submitting}
              data-testid="onboarding-server-submit-btn"
              className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {submitting ? 'Preparando bóveda cifrada...' : 'Crear Estudio y Llave de Resguardo'}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
