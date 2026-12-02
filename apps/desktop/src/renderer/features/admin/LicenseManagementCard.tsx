import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Clock,
  FileKey2,
  Loader2,
  Play,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type { UserRole } from '@contabcore/shared';
import type { LicenseStatusSnapshot } from '@contabcore/shared/contracts/license';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { formatLicenseBadgeLabel } from '../../services/ui-labels';
import {
  buildLicenseBanners,
  PLAN_MAX_DEVICES,
  readLicFileText,
  resolveLicenseCardTone,
} from './license-card-helpers';

export interface LicenseManagementCardProps {
  userRole: UserRole;
  license: LicenseStatusSnapshot | null;
  isContingencyOffline: boolean;
  maxPairedDevices?: number;
  onActivateLicense: (licContentOrPath: string) => Promise<void>;
  onStartTrial?: (durationDays?: 15 | 30) => Promise<void>;
}

/** Tarjeta comercial de estado y activacion 1-clic de licencias .lic Ed25519 / TRIAL (solo SUPERADMIN). */
export function LicenseManagementCard({
  userRole,
  license,
  isContingencyOffline,
  maxPairedDevices,
  onActivateLicense,
  onStartTrial,
}: LicenseManagementCardProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [licContent, setLicContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (userRole !== 'SUPERADMIN') return null;

  const lifecycleState = license?.lifecycleState ?? 'PILOT_OPEN';
  const planTier = license?.planTier ?? 'PILOT_OPEN';
  const deviceLimit = maxPairedDevices ?? PLAN_MAX_DEVICES[planTier] ?? 3;
  const guard = getMutationGuardProps(isContingencyOffline, 'Activar o iniciar licencia');
  const showStartTrial =
    Boolean(onStartTrial) &&
    lifecycleState !== 'PILOT_OPEN' &&
    lifecycleState !== 'ACTIVE' &&
    lifecycleState !== 'TRIAL';
  const banners = buildLicenseBanners(license, lifecycleState === 'EXPIRED_READONLY');

  const onFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedName(file.name);
    setError(null);
    setNotice(null);
    try {
      setLicContent(await readLicFileText(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error leyendo archivo .lic.');
    }
  };

  const runAction = async (fn: () => Promise<void>, okMsg: string, failMsg: string) => {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(okMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : failMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const onActivate = async () => {
    if (guard.disabled || submitting) return;
    const file = fileRef.current?.files?.[0];
    const payload = licContent.trim() || (file ? (await readLicTextSafe(file)).trim() : '');
    if (!payload) return setError('Seleccione un archivo .lic válido antes de activar.');
    await runAction(
      async () => {
        await onActivateLicense(payload);
        setLicContent('');
        setSelectedName(null);
        if (fileRef.current) fileRef.current.value = '';
      },
      'Licencia comercial verificada y activada.',
      'No se pudo activar la licencia .lic.',
    );
  };

  const readLicTextSafe = (file: File) => readLicFileText(file);

  return (
    <section
      data-testid="license-management-card"
      className={`rounded-xl border p-4 shadow-sm ${resolveLicenseCardTone(lifecycleState)}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-2.5">
        <div className="flex items-center gap-2">
          <BadgeCheck className="h-4 w-4 shrink-0" strokeWidth={2} />
          <h3 className="text-sm font-bold">
            Licencia del Estudio — {formatLicenseBadgeLabel(planTier, lifecycleState)}
          </h3>
        </div>
        <span className="tabular-fiscal text-xs font-semibold">
          {license?.mode === 'COMMERCIAL_SIGNED'
            ? 'Licencia Comercial'
            : license?.mode === 'COMMERCIAL_OFFLINE_GRACE'
              ? 'Periodo de Gracia'
              : 'Edición Piloto'}{' '}
          · Límite: {deviceLimit} PCs
        </span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
          Días restantes: {license?.daysRemaining ?? 'Sin límite'}
        </span>
        <span>Gracia restante: {license?.graceDaysRemaining ?? 0} d</span>
        {license?.studioName && <span>Titular: {license.studioName}</span>}
      </div>
      {banners.map((b) => (
        <div
          key={b.tid}
          role={b.role}
          data-testid={b.tid}
          className={`mt-2 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${b.cls}`}
        >
          {b.kind === 'hardware' && <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={2} />}
          {b.kind === 'clock' && <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={2} />}
          <span>{b.text}</span>
        </div>
      ))}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-400 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50">
          <FileKey2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>{selectedName ?? 'Seleccionar archivo .lic'}</span>
          <input
            ref={fileRef}
            type="file"
            accept=".lic,.json"
            data-testid="license-file-input"
            disabled={guard.disabled || submitting}
            onChange={(e) => void onFilePick(e)}
            className="sr-only"
          />
        </label>
        <button
          type="button"
          data-testid="license-activate-btn"
          disabled={guard.disabled || submitting}
          title={guard.title}
          onClick={() => void onActivate()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          Activar Licencia (.lic)
        </button>
        {showStartTrial && (
          <button
            type="button"
            data-testid="license-start-trial-btn"
            disabled={guard.disabled || submitting}
            title={guard.title}
            onClick={() =>
              void runAction(
                () => onStartTrial!(15),
                'Periodo de prueba iniciado.',
                'No se pudo iniciar el periodo de prueba.',
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
            Iniciar Evaluación Gratuita
          </button>
        )}
      </div>
      {error && (
        <p role="alert" data-testid="license-action-error" className="mt-2 text-xs text-red-700">
          {error}
        </p>
      )}
      {notice && (
        <p
          data-testid="license-action-notice"
          className="mt-2 text-xs font-medium text-emerald-800"
        >
          {notice}
        </p>
      )}
    </section>
  );
}
