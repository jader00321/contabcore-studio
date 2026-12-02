import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Palette,
  Save,
  Trash2,
} from 'lucide-react';
import { isBrandAccentWcagCompliant, isValidRucMod11, type UserRole } from '@contabcore/shared';
import type { StudioSettingsPublic } from '@contabcore/shared/contracts/api';
import type { LicenseStatusSnapshot } from '@contabcore/shared/contracts/license';
import { pushToast } from '../../hooks/useToastStore';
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
  onSelectDirectory?: (currentPath?: string) => Promise<string | null>;
  onSelectLogo?: (currentPath?: string) => Promise<{ filePath: string; dataUrl: string } | null>;
  onReadLogoPreview?: (filePath: string) => Promise<string | null>;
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
  onSelectDirectory,
  onSelectLogo,
  onReadLogoPreview,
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
  const [logoPreviewDataUrl, setLogoPreviewDataUrl] = useState<string | null>(null);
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

  useEffect(() => {
    const savedLogo = settings?.logoPath?.trim() ?? '';
    if (!savedLogo) {
      setLogoPreviewDataUrl(null);
      return;
    }
    if (!onReadLogoPreview) return;
    let cancelled = false;
    void onReadLogoPreview(savedLogo)
      .then((dataUrl) => {
        if (!cancelled && dataUrl?.startsWith('data:image/')) {
          setLogoPreviewDataUrl(dataUrl);
        }
      })
      .catch(() => {
        if (!cancelled) setLogoPreviewDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [onReadLogoPreview, settings?.logoPath]);

  const rucTrim = form.studioRuc.trim();
  const rucInvalid = rucTrim.length > 0 && !isValidRucMod11(rucTrim);
  const contrastOk = isBrandAccentWcagCompliant(form.brandAccentHex);
  const guard = getMutationGuardProps(isContingencyOffline, 'Guardar configuración Marca Blanca');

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
      setNotice('Configuración Marca Blanca guardada correctamente.');
      pushToast({
        tone: 'success',
        title: 'Configuración Marca Blanca guardada',
        description: form.commercialBrand.trim() || form.studioName.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error guardando configuración.');
    } finally {
      setSaving(false);
    }
  };

  const handleBrowseDirectory = async () => {
    if (!onSelectDirectory || guard.disabled) return;
    setError(null);
    try {
      const selected = await onSelectDirectory(form.downloadsRootPath || undefined);
      if (selected) setForm((prev) => ({ ...prev, downloadsRootPath: selected }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo seleccionar la carpeta.');
    }
  };

  const handleSelectLogoFile = async () => {
    if (!onSelectLogo || guard.disabled) return;
    setError(null);
    try {
      const res = await onSelectLogo(form.logoPath || undefined);
      if (res && res.dataUrl.startsWith('data:image/')) {
        setForm((prev) => ({ ...prev, logoPath: res.filePath }));
        setLogoPreviewDataUrl(res.dataUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el archivo de logo.');
    }
  };

  const textFields = [
    ['studioName', 'Razón Social Estudio', 'text', true, 'admin-whitelabel-name-input'],
    ['studioRuc', 'RUC Estudio (Módulo 11)', 'text', false, 'admin-whitelabel-ruc-input'],
    ['commercialBrand', 'Nombre Comercial', 'text', true, undefined],
    ['shiftEndTimePet', 'Fin de Turno (Hora Perú)', 'time', true, undefined],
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
            throw new Error('Activación no conectada.');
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
          <Palette className="h-4 w-4 text-brand" strokeWidth={1.75} />
          <h3 className="text-sm font-bold text-slate-900">Identidad del Estudio</h3>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {textFields.map(([key, label, type, req, tid]) => (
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

          <label className="text-xs font-medium text-slate-700">
            Ruta Raíz Descargas (Carpeta Estudio)
            <div className="mt-1 flex gap-1.5">
              <input
                type="text"
                value={form.downloadsRootPath}
                required
                onChange={(e) => setForm({ ...form, downloadsRootPath: e.target.value })}
                className="tabular-fiscal w-full flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
              />
              {onSelectDirectory && (
                <button
                  type="button"
                  data-testid="admin-whitelabel-browse-downloads-btn"
                  disabled={guard.disabled}
                  title={guard.title}
                  onClick={() => void handleBrowseDirectory()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Examinar...
                </button>
              )}
            </div>
          </label>

          <div className="text-xs font-medium text-slate-700">
            <label>
              Logo Corporativo (PNG, JPG, WEBP o SVG &lt;= 2 MiB)
              <div className="mt-1 flex gap-1.5">
                <input
                  type="text"
                  value={form.logoPath}
                  placeholder="Sin logo personalizado"
                  onChange={(e) => setForm({ ...form, logoPath: e.target.value })}
                  className="w-full flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                />
                {onSelectLogo && (
                  <button
                    type="button"
                    data-testid="admin-whitelabel-select-logo-btn"
                    disabled={guard.disabled}
                    title={guard.title}
                    onClick={() => void handleSelectLogoFile()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    Seleccionar Logo...
                  </button>
                )}
                {form.logoPath.trim() && (
                  <button
                    type="button"
                    data-testid="admin-whitelabel-clear-logo-btn"
                    disabled={guard.disabled}
                    onClick={() => {
                      setForm((prev) => ({ ...prev, logoPath: '' }));
                      setLogoPreviewDataUrl(null);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Quitar
                  </button>
                )}
              </div>
            </label>
          </div>
        </div>

        <div
          data-testid="admin-whitelabel-logo-preview"
          className="mt-3 flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600"
        >
          {logoPreviewDataUrl?.startsWith('data:image/') ? (
            <>
              <img
                src={logoPreviewDataUrl}
                alt="Vista previa del logo corporativo"
                className="h-12 w-12 rounded border border-slate-300 bg-white object-contain p-1"
              />
              <div>
                <p className="font-semibold text-slate-800">Vista previa cargada de forma segura</p>
                <p className="font-mono text-[11px] text-slate-500">{form.logoPath}</p>
              </div>
            </>
          ) : (
            <span>
              {form.logoPath.trim()
                ? 'Logo configurado en ruta local. Seleccione o guarde para regenerar vista previa.'
                : 'Sin logo personalizado (se mostrará el emblema institucional ContabCore Studio).'}
            </span>
          )}
        </div>

        {!hydrated && (
          <p
            data-testid="whitelabel-loading-notice"
            className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600"
          >
            Cargando identidad del estudio...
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
              ? 'El RUC ingresado no cumple el dígito verificador Módulo 11 SUNAT.'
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
            className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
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
