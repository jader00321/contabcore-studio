import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Loader2, Palette, Save } from 'lucide-react';
import { isBrandAccentWcagCompliant, isValidRucMod11, type UserRole } from '@contabcore/shared';
import type { StudioSettingsPublic } from '@contabcore/shared/contracts/api';
import type { LicenseStatusSnapshot } from '@contabcore/shared/contracts/license';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { BrandAccentSelector } from './BrandAccentSelector';
import { LicenseManagementCard } from './LicenseManagementCard';

export interface WhiteLabelSettingsFormProps {
  userRole?: UserRole;
  settings: StudioSettingsPublic | null;
  license: LicenseStatusSnapshot | null;
  isContingencyOffline: boolean;
  onSave: (patch: Partial<StudioSettingsPublic>) => Promise<void>;
  onActivateLicense?: (licContentOrPath: string) => Promise<void>;
  onStartTrial?: (durationDays?: 15 | 30) => Promise<void>;
}

/** Configuracion Marca Blanca studio_settings con validacion RUC Modulo 11, WCAG y licencia 1-clic. */
export function WhiteLabelSettingsForm({
  userRole = 'SUPERADMIN',
  settings,
  license,
  isContingencyOffline,
  onSave,
  onActivateLicense,
  onStartTrial,
}: WhiteLabelSettingsFormProps) {
  const hydrated = Boolean(settings);
  const [form, setForm] = useState({
    studioName: settings?.studioName ?? '',
    studioRuc: settings?.studioRuc ?? '',
    commercialBrand: settings?.commercialBrand ?? '',
    logoPath: settings?.logoPath ?? '',
    downloadsRootPath: settings?.downloadsRootPath ?? '',
    shiftEndTimePet: settings?.shiftEndTimePet ?? '19:00',
    brandAccentHex: settings?.brandAccentHex ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setForm({
      studioName: settings.studioName,
      studioRuc: settings.studioRuc ?? '',
      commercialBrand: settings.commercialBrand,
      logoPath: settings.logoPath ?? '',
      downloadsRootPath: settings.downloadsRootPath,
      shiftEndTimePet: settings.shiftEndTimePet,
      brandAccentHex: settings.brandAccentHex,
    });
  }, [settings]);

  const rucTrim = form.studioRuc.trim();
  const rucInvalid = rucTrim.length > 0 && !isValidRucMod11(rucTrim);
  const contrastOk = isBrandAccentWcagCompliant(form.brandAccentHex);
  const guard = getMutationGuardProps(isContingencyOffline, 'Guardar configuracion Marca Blanca');

  const handleSubmit = async (evt: FormEvent<HTMLFormElement>) => {
    evt.preventDefault();
    if (rucInvalid || !contrastOk || guard.disabled || saving) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await onSave({
        studioName: form.studioName.trim(),
        studioRuc: rucTrim || null,
        commercialBrand: form.commercialBrand.trim(),
        logoPath: form.logoPath.trim() || null,
        downloadsRootPath: form.downloadsRootPath.trim(),
        shiftEndTimePet: form.shiftEndTimePet,
        brandAccentHex: form.brandAccentHex.trim(),
      });
      setNotice('Configuracion Marca Blanca guardada correctamente.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando configuracion.');
    } finally {
      setSaving(false);
    }
  };

  const fields = [
    ['studioName', 'Razon Social Estudio', 'text', true, 'admin-whitelabel-name-input'],
    ['studioRuc', 'RUC Estudio (Modulo 11)', 'text', false, 'admin-whitelabel-ruc-input'],
    ['commercialBrand', 'Nombre Comercial', 'text', true, undefined],
    ['downloadsRootPath', 'Ruta Raiz Descargas (Carpeta_Estudio)', 'text', true, undefined],
    ['logoPath', 'Logo Corporativo (Ruta local)', 'text', false, undefined],
    ['shiftEndTimePet', 'Fin de Turno (America/Lima PET)', 'time', true, undefined],
  ] as const;

  return (
    <div className="flex flex-col gap-3">
      <LicenseManagementCard
        userRole={userRole}
        license={license}
        isContingencyOffline={isContingencyOffline}
        onActivateLicense={
          onActivateLicense ??
          (async () => {
            throw new Error('Activacion no conectada.');
          })
        }
        onStartTrial={onStartTrial}
      />

      <form
        data-testid="admin-whitelabel-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5">
          <Palette className="h-4 w-4 text-blue-800" strokeWidth={1.75} />
          <h3 className="text-sm font-bold text-slate-900">
            Identidad del Estudio (studio_settings)
          </h3>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {fields.map(([key, label, type, req, tid]) => (
            <label key={key} className="text-xs font-medium text-slate-700">
              {label}
              <input
                type={type}
                data-testid={tid}
                value={form[key]}
                required={req}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                className="tabular-fiscal mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
              />
            </label>
          ))}
        </div>

        {!hydrated && (
          <p
            data-testid="whitelabel-loading-notice"
            className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600"
          >
            Cargando Marca Blanca desde SQLite...
          </p>
        )}

        <BrandAccentSelector
          value={form.brandAccentHex}
          hydrated={hydrated}
          disabled={guard.disabled || !hydrated}
          onChange={(brandAccentHex) => setForm({ ...form, brandAccentHex })}
        />

        {hydrated && (rucInvalid || !contrastOk) && (
          <div
            role="alert"
            data-testid="admin-whitelabel-validation-error"
            className="mt-3 flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {rucInvalid
              ? 'El RUC ingresado no cumple el digito verificador Modulo 11 SUNAT.'
              : 'Contraste menor a WCAG 4.5:1.'}
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 text-xs text-red-700">
            {error}
          </p>
        )}
        {notice && <p className="mt-2 text-xs font-medium text-emerald-700">{notice}</p>}

        <div className="mt-3 flex justify-end">
          <button
            type="submit"
            data-testid="admin-whitelabel-save-btn"
            disabled={!hydrated || rucInvalid || !contrastOk || guard.disabled || saving}
            title={guard.title}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Guardar Marca Blanca
          </button>
        </div>
      </form>
    </div>
  );
}
