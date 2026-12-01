import { useEffect, useState } from 'react';
import { Clock, KeyRound, Laptop, Link2, Loader2, ShieldOff } from 'lucide-react';
import type { PairedDeviceDto, PairingCodeDto } from '../../services/admin-bridge';
import { getMutationGuardProps } from '../../services/contingency-guard';

export interface PairingAndDevicesPanelProps {
  pairingCode: PairingCodeDto | null;
  devices: PairedDeviceDto[];
  loadingDevices: boolean;
  generatingCode: boolean;
  revokingDeviceId: string | null;
  canRevokeDevices: boolean;
  isContingencyOffline: boolean;
  onGenerateCode: () => Promise<void>;
  onRevokeDevice: (deviceId: string) => Promise<void>;
}

const ROLE_LABELS: Record<string, string> = {
  SERVER_MAIN: 'PC Principal',
  CLIENT_LAN: 'LAN',
  CLIENT_REMOTE: 'Remoto',
  CLIENT_HYBRID_BOSS: 'Hibrida',
};

function formatRemaining(expiresAtIso: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.parse(expiresAtIso) - nowMs) / 1000));
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Panel de codigo de emparejamiento 6 digitos (TTL 05:00) y offboarding 1-clic de paired_devices. */
export function PairingAndDevicesPanel({
  pairingCode,
  devices,
  loadingDevices,
  generatingCode,
  revokingDeviceId,
  canRevokeDevices,
  isContingencyOffline,
  onGenerateCode,
  onRevokeDevice,
}: PairingAndDevicesPanelProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const genGuard = getMutationGuardProps(
    isContingencyOffline,
    'Generar codigo de emparejamiento 6 digitos',
  );
  const revGuard = getMutationGuardProps(
    isContingencyOffline,
    'Revocar equipo emparejado inmediatamente',
  );

  useEffect(() => {
    if (!pairingCode) return undefined;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [pairingCode]);

  const firstActiveDevice = devices.find((d) => !d.isRevoked && d.nodeRole !== 'SERVER_MAIN');

  return (
    <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-brand" strokeWidth={1.75} />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Emparejamiento y Equipos Autorizados
            </h3>
            <p className="text-xs text-slate-600">
              Codigos efimeros de 6 digitos (05:00) y offboarding inmediato con purga remota.
            </p>
          </div>
        </div>
        <button
          type="button"
          data-testid="admin-pairing-generate-btn"
          disabled={genGuard.disabled || generatingCode}
          title={genGuard.title}
          onClick={() => void onGenerateCode()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {generatingCode ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <KeyRound className="h-3.5 w-3.5" />
          )}
          Generar Nuevo Codigo 6 Digitos
        </button>
      </div>

      {pairingCode && (
        <div
          data-testid="admin-pairing-code-display"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-border bg-brand-soft px-3.5 py-2.5"
        >
          <div>
            <p className="text-[11px] font-medium text-brand-text">
              Codigo de vinculacion vigente:
            </p>
            <p className="tabular-fiscal font-mono text-lg font-bold tracking-widest text-brand-text">
              {pairingCode.code.slice(0, 3)} {pairingCode.code.slice(3)}
            </p>
          </div>
          <span className="tabular-fiscal inline-flex items-center gap-1 rounded-md border border-brand-border bg-white px-2.5 py-1 font-mono text-xs font-semibold text-brand-text">
            <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
            Expira en {formatRemaining(pairingCode.expiresAt, nowMs)}
          </span>
        </div>
      )}

      <div className="mt-3">
        <p className="mb-2 text-xs font-semibold text-slate-700">
          Equipos registrados (paired_devices)
        </p>
        {loadingDevices && devices.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">Cargando equipos emparejados...</p>
        ) : devices.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 py-4 text-center text-xs text-slate-500">
            Sin terminales cliente registradas todavia.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
            {devices.map((d) => {
              const revocable = !d.isRevoked && d.nodeRole !== 'SERVER_MAIN';
              const testId =
                firstActiveDevice?.id === d.id
                  ? 'admin-device-revoke-btn'
                  : `admin-device-revoke-btn-${d.deviceId}`;
              return (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Laptop className="h-3.5 w-3.5 text-slate-600" strokeWidth={1.75} />
                    <div>
                      <p className="font-semibold text-slate-900">
                        {d.deviceName}{' '}
                        <span className="font-mono text-[11px] font-normal text-slate-500">
                          ({d.deviceId})
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Rol: {ROLE_LABELS[d.nodeRole] ?? d.nodeRole} ·{' '}
                        {d.isRevoked ? 'Revocado' : 'Activo'}
                      </p>
                    </div>
                  </div>
                  {canRevokeDevices && revocable && (
                    <button
                      type="button"
                      data-testid={testId}
                      disabled={revGuard.disabled || revokingDeviceId === d.deviceId}
                      title={revGuard.title}
                      onClick={() => void onRevokeDevice(d.deviceId)}
                      className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {revokingDeviceId === d.deviceId ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <ShieldOff className="h-3 w-3" strokeWidth={1.75} />
                      )}
                      Revocar Equipo
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
