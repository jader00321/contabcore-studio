import type { FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, Usb } from 'lucide-react';
import type { AuthorizedUsbDeviceDto, DetectedUsbDriveDto } from '../../services/admin-types';

export interface UsbAutoDetectSectionProps {
  usbDevices: AuthorizedUsbDeviceDto[];
  detectedDrives: DetectedUsbDriveDto[];
  detecting: boolean;
  busy: string | null;
  canManage: boolean;
  disabled: boolean;
  disabledTitle?: string;
  onDetectUsbDrives?: () => Promise<void>;
  onAuthorizeDetectedDrive: (drive: DetectedUsbDriveDto) => Promise<void>;
  usbForm: { hardwareSerial: string; volumeSerial: string; label: string };
  onChangeUsbForm: (next: { hardwareSerial: string; volumeSerial: string; label: string }) => void;
  onSubmitManualUsb: (e: FormEvent) => void;
}

const USB_INPUTS = [
  ['hardwareSerial', 'Serial Físico'],
  ['volumeSerial', 'ID de Volumen'],
  ['label', 'Etiqueta (KINGSTON)'],
] as const;

function formatFreeBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return 'Espacio desconocido';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB libres`;
  }
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB libres`;
}

/** Seccion modular de autodeteccion USB 1-clic con respaldo para pendrives sin serial hardware. */
export function UsbAutoDetectSection(p: UsbAutoDetectSectionProps) {
  const findStatus = (d: DetectedUsbDriveDto) => {
    const match = p.usbDevices.find(
      (u) =>
        u.hardwareSerial.toUpperCase() === d.hardwareSerial.toUpperCase() &&
        u.volumeSerial.toUpperCase() === d.volumeSerial.toUpperCase(),
    );
    if (!match) return 'AVAILABLE' as const;
    return match.isRevoked ? ('REVOKED' as const) : ('AUTHORIZED' as const);
  };

  return (
    <div className="mt-3 space-y-2.5">
      {p.canManage && p.onDetectUsbDrives && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
          <span className="text-xs text-slate-700">
            Detecte memorias USB insertadas en esta PC y autorícelas con un solo clic.
          </span>
          <button
            type="button"
            data-testid="admin-usb-detect-btn"
            disabled={p.disabled || p.detecting || p.busy !== null}
            title={p.disabledTitle}
            onClick={() => void p.onDetectUsbDrives?.()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-text hover:bg-brand-soft-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${p.detecting ? 'animate-spin' : ''}`} />
            {p.detecting ? 'Escaneando USBs...' : 'Detectar USBs conectadas ahora'}
          </button>
        </div>
      )}

      {p.detectedDrives.length > 0 && (
        <ul data-testid="admin-usb-detected-list" className="space-y-2">
          {p.detectedDrives.map((d, idx) => {
            const st = findStatus(d);
            const badgeCls =
              st === 'AUTHORIZED'
                ? 'bg-emerald-100 text-emerald-900'
                : st === 'REVOKED'
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-slate-100 text-slate-700';
            const badgeText =
              st === 'AUTHORIZED' ? 'Ya autorizada' : st === 'REVOKED' ? 'Revocada' : 'Disponible';
            return (
              <li
                key={`${d.mountPath}-${d.volumeSerial}`}
                data-testid={`admin-usb-detected-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Usb className="h-3.5 w-3.5 text-emerald-700" strokeWidth={1.75} />
                    <span className="font-bold text-slate-900">
                      {d.mountPath} · {d.suggestedLabel}
                    </span>
                    <span className="text-[11px] text-slate-600">
                      {formatFreeBytes(d.freeSpaceBytes)}
                    </span>
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                      {badgeText}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-slate-500">
                    Serial: {d.hardwareSerial} · Volumen: {d.volumeSerial}
                  </p>
                  {d.hasHardwareSerial === false && (
                    <p
                      data-testid={`admin-usb-generic-warning-${idx}`}
                      className="flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900"
                    >
                      <AlertTriangle className="h-3 w-3 shrink-0 text-amber-700" />
                      Pendrive genérico sin serial físico de fábrica: se identificará de forma
                      segura mediante ID de volumen/puerto USB.
                    </p>
                  )}
                </div>
                {p.canManage &&
                  (st === 'AUTHORIZED' ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Autorizada
                    </span>
                  ) : (
                    <button
                      type="button"
                      data-testid={`admin-usb-authorize-btn-${idx}`}
                      disabled={p.disabled || p.busy !== null}
                      title={p.disabledTitle}
                      onClick={() => void p.onAuthorizeDetectedDrive(d)}
                      className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Autorizar esta USB
                    </button>
                  ))}
              </li>
            );
          })}
        </ul>
      )}

      {p.canManage && (
        <details className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
          <summary className="cursor-pointer font-medium text-slate-700">
            Ingreso manual avanzado (Serial físico e ID de volumen)
          </summary>
          <form
            onSubmit={p.onSubmitManualUsb}
            className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-4"
          >
            {USB_INPUTS.map(([key, ph]) => (
              <input
                key={key}
                type="text"
                placeholder={ph}
                value={p.usbForm[key]}
                onChange={(e) => p.onChangeUsbForm({ ...p.usbForm, [key]: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
            ))}
            <button
              type="submit"
              data-testid="admin-usb-register-btn"
              disabled={p.disabled || p.busy !== null}
              title={p.disabledTitle}
              className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              Registrar USB Autorizada
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
