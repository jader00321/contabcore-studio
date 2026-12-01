import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, BadgeCheck, Loader2, Palette, Save } from 'lucide-react';
import { isValidRucMod11 } from '@contabcore/shared';
import type { StudioSettingsPublic } from '@contabcore/shared/contracts/api';
import type { LicenseStatusSnapshot } from '@contabcore/shared/contracts/license';
import { getMutationGuardProps } from '../../services/contingency-guard';

export interface WhiteLabelSettingsFormProps {
  settings: StudioSettingsPublic | null;
  license: LicenseStatusSnapshot | null;
  isContingencyOffline: boolean;
  onSave: (patch: Partial<StudioSettingsPublic>) => Promise<void>;
}

const ACCENT_PRESETS: readonly [string, string][] = [
  ['#1E40AF', 'Azul Fiscal (8.7:1)'],
  ['#0F766E', 'Esmeralda Sobrio (5.5:1)'],
  ['#334155', 'Pizarra Ejecutivo (10.3:1)'],
  ['#7C2D12', 'Terracota Formal (9.4:1)'],
];

function contrastOnWhite(hex: string): number {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) return 0;
  const ch = [0, 2, 4].map((i) => {
    const v = parseInt(hex.slice(i + 1, i + 3), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * (ch[0] ?? 0) + 0.7152 * (ch[1] ?? 0) + 0.0722 * (ch[2] ?? 0) + 0.05);
}

/** Configuracion Marca Blanca studio_settings con validacion RUC Modulo 11 y contraste WCAG. */
export function WhiteLabelSettingsForm({
  settings,
  license,
  isContingencyOffline,
  onSave,
}: WhiteLabelSettingsFormProps) {
  const [form, setForm] = useState({
    studioName: settings?.studioName ?? '',
    studioRuc: settings?.studioRuc ?? '',
    commercialBrand: settings?.commercialBrand ?? '',
    logoPath: settings?.logoPath ?? '',
    downloadsRootPath: settings?.downloadsRootPath ?? '',
    shiftEndTimePet: settings?.shiftEndTimePet ?? '19:00',
    brandAccentHex: settings?.brandAccentHex ?? '#1E40AF',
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
  const ratio = contrastOnWhite(form.brandAccentHex);
  const contrastOk = ratio >= 4.5;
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
        brandAccentHex: form.brandAccentHex,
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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950">
        <div className="flex items-center gap-2">
          <BadgeCheck className="h-4 w-4 text-emerald-700" strokeWidth={2} />
          <span className="font-bold">
            Licencia: {license?.mode ?? 'PILOT_OPEN'} — Sin limites de piloto
          </span>
        </div>
        <span>Interfaz ILicenseManager desacoplada ($0/mes).</span>
      </div>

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

        <div className="mt-3">
          <p className="text-xs font-medium text-slate-700">
            Paleta de Acento (WCAG &gt;= 4.5:1 — actual {ratio.toFixed(1)}:1)
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {ACCENT_PRESETS.map(([hex, label]) => (
              <button
                key={hex}
                type="button"
                onClick={() => setForm({ ...form, brandAccentHex: hex })}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                  form.brandAccentHex === hex
                    ? 'border-slate-900 bg-slate-100'
                    : 'border-slate-300 bg-white'
                }`}
              >
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: hex }} />
                {label}
              </button>
            ))}
          </div>
        </div>

        {(rucInvalid || !contrastOk) && (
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
            disabled={rucInvalid || !contrastOk || guard.disabled || saving}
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
