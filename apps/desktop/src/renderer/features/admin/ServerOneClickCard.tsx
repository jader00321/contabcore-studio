import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Laptop,
  Loader2,
  Network,
  Power,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { pushToast } from '../../hooks/useToastStore';
import type { AdminNodeRole, ServerAdminStatusDto } from '../../services/admin-bridge';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { formatNodeRoleLabel } from '../../services/ui-labels';

export interface ServerOneClickCardProps {
  status: ServerAdminStatusDto | null;
  nodeRole: AdminNodeRole;
  canToggleServer: boolean;
  isContingencyOffline: boolean;
  toggling: boolean;
  error: string | null;
  onToggleServer: (nextAction: 'START' | 'STOP') => Promise<void>;
}

/** Tarjeta 1-Clic de estado de servidor LAN/Tailscale WAL (solo operable por SUPERADMIN en SERVER_MAIN). */
export function ServerOneClickCard({
  status,
  nodeRole,
  canToggleServer,
  isContingencyOffline,
  toggling,
  error,
  onToggleServer,
}: ServerOneClickCardProps) {
  const isMainServer = nodeRole === 'SERVER_MAIN';
  const isRunning = status?.serverState === 'RUNNING';
  const guard = getMutationGuardProps(
    isContingencyOffline,
    isRunning ? 'Detener servidor local con apagado limpio' : 'Iniciar servidor local PC Principal',
  );
  const toggleDisabled = !isMainServer || guard.disabled || toggling;
  const toggleTitle = !isMainServer ? 'Operación exclusiva de la PC Principal' : guard.title;
  const [copiedField, setCopiedField] = useState<'lan' | 'tailscale' | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const handleCopyIp = (field: 'lan' | 'tailscale', ip: string | null | undefined) => {
    if (!ip) return;
    void navigator.clipboard?.writeText(ip);
    setCopiedField(field);
    pushToast({
      tone: 'success',
      title: field === 'lan' ? 'IP LAN copiada' : 'IP Tailscale copiada',
      description: ip,
    });
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedField(null), 2000);
  };

  return (
    <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <Server className="h-4 w-4 text-brand" strokeWidth={1.75} />
          <div>
            <h3 className="text-sm font-bold text-slate-900">Estado del Servidor (PC Principal)</h3>
            <p className="text-xs text-slate-600">
              Puerto :{status?.port ?? 4820} · Conexión cifrada · Modo:{' '}
              {formatNodeRoleLabel(nodeRole)}
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
            isRunning
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-slate-300 bg-slate-100 text-slate-700'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
          {isRunning ? 'ACTIVO' : 'DETENIDO'}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1 font-medium text-slate-600">
              <Network className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
              IP LAN Oficina
            </p>
            <button
              type="button"
              data-testid="admin-copy-lan-ip-btn"
              disabled={!status?.lanIp}
              onClick={() => handleCopyIp('lan', status?.lanIp)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copiedField === 'lan' ? (
                <>
                  <Check className="h-3 w-3 text-emerald-700" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copiar</span>
                </>
              )}
            </button>
          </div>
          <p className="tabular-fiscal mt-1 font-mono font-semibold text-slate-900">
            {status?.lanIp ?? 'No detectada'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1 font-medium text-slate-600">
              <Network className="h-3.5 w-3.5 text-teal-700" strokeWidth={1.75} />
              IP Tailscale ($0/mes)
            </p>
            <button
              type="button"
              data-testid="admin-copy-tailscale-ip-btn"
              disabled={!status?.tailscaleIp}
              onClick={() => handleCopyIp('tailscale', status?.tailscaleIp)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copiedField === 'tailscale' ? (
                <>
                  <Check className="h-3 w-3 text-emerald-700" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copiar</span>
                </>
              )}
            </button>
          </div>
          <p className="tabular-fiscal mt-1 font-mono font-semibold text-slate-900">
            {status?.tailscaleIp ?? 'Sin interfaz 100.x'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
          <p className="flex items-center gap-1 font-medium text-slate-600">
            <Laptop className="h-3.5 w-3.5 text-slate-700" strokeWidth={1.75} />
            Equipos Conectados
          </p>
          <p className="tabular-fiscal mt-1 font-mono text-sm font-bold text-slate-900">
            {status?.connectedClientsCount ?? 0}
          </p>
        </div>
      </div>

      {canToggleServer && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            data-testid="admin-server-toggle-btn"
            disabled={toggleDisabled}
            title={toggleTitle}
            onClick={() => void onToggleServer(isRunning ? 'STOP' : 'START')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${
              isRunning ? 'bg-red-700 hover:bg-red-800' : 'bg-brand hover:bg-brand-hover'
            }`}
          >
            {toggling ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Power className="h-3.5 w-3.5" />
            )}
            {isRunning ? 'Detener Servidor (Apagado Limpio)' : 'Iniciar Servidor Local'}
          </button>
          {!isMainServer && (
            <span className="text-[11px] text-amber-800">
              Control deshabilitado en estación cliente ({formatNodeRoleLabel(nodeRole)}).
            </span>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>
            {error.includes('EADDRINUSE')
              ? `El puerto ${status?.port ?? 4820} está ocupado por otra instancia en ejecución (${error}).`
              : error}
          </span>
        </div>
      )}
    </section>
  );
}
