import type { PlanTier } from '@contabcore/shared';
import type { LicenseStatusSnapshot } from '@contabcore/shared/contracts/license';

export const PLAN_MAX_DEVICES: Record<PlanTier, number> = {
  PILOT_OPEN: 25,
  TRIAL: 3,
  INICIAL: 3,
  ESTUDIO_PRO: 12,
  CORPORATIVA: 35,
  FUNDADOR: 25,
};

export interface LicenseBannerDescriptor {
  tid: string;
  role: 'status' | 'alert';
  cls: string;
  kind: 'readonly' | 'hardware' | 'clock';
  text: string;
}

export async function readLicFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo .lic.'));
    reader.readAsText(file);
  });
}

export function resolveLicenseCardTone(lifecycle: string): string {
  if (lifecycle === 'EXPIRED_READONLY') return 'border-amber-400 bg-amber-50 text-amber-950';
  if (lifecycle === 'COMMERCIAL_OFFLINE_GRACE' || lifecycle === 'EXPIRING_SOON') {
    return 'border-amber-300 bg-amber-50/70 text-slate-900';
  }
  return 'border-emerald-300 bg-emerald-50 text-emerald-950';
}

export function buildLicenseBanners(
  license: LicenseStatusSnapshot | null,
  isExpiredReadOnly: boolean,
): LicenseBannerDescriptor[] {
  const list: LicenseBannerDescriptor[] = [];
  if (isExpiredReadOnly) {
    list.push({
      tid: 'license-expired-readonly-banner',
      role: 'status',
      cls: 'border-amber-400 bg-white text-amber-950',
      kind: 'readonly',
      text: 'Modo Solo Lectura Etico (EXPIRED_READONLY): consultas, exportaciones, respaldos .ccbak y boveda siguen operativos. Cargue un archivo .lic para renovar.',
    });
  }
  if (license?.hardwareMismatchWarning) {
    list.push({
      tid: 'license-hardware-warning',
      role: 'alert',
      cls: 'border-amber-400 bg-white text-amber-900',
      kind: 'hardware',
      text: 'Ventana de recuperacion de hardware activa (168 h / 7 dias). Solicite reemision gratuita.',
    });
  }
  if (license?.clockTamperDetected) {
    list.push({
      tid: 'license-clock-tamper-alert',
      role: 'alert',
      cls: 'border-red-400 bg-red-50 font-semibold text-red-900',
      kind: 'clock',
      text: 'Fecha anterior al ultimo registro verificado. Ajuste la fecha o cargue una licencia vigente.',
    });
  }
  return list;
}
