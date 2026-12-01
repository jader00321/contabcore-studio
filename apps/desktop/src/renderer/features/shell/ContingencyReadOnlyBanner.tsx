import { RefreshCw, ShieldAlert, WifiOff } from 'lucide-react';
import {
  formatCacheValidityRemaining,
  formatLastSyncRelative,
} from '../../services/contingency-guard';
import type { CachePurgeNotice } from '../../hooks/useAuthSessionStore';

export interface ContingencyReadOnlyBannerProps {
  isOffline: boolean;
  lastSyncAt: string | null;
  cacheExpiresAt: string | null;
  purgeNotice: CachePurgeNotice | null;
  retrying?: boolean;
  onRetryConnection: () => void;
  onDismissPurgeNotice?: () => void;
}

/** Banner persistente de Modo Contingencia (DOC-05 §4.2) y alerta bloqueante de purga de cache. */
export function ContingencyReadOnlyBanner({
  isOffline,
  lastSyncAt,
  cacheExpiresAt,
  purgeNotice,
  retrying = false,
  onRetryConnection,
  onDismissPurgeNotice,
}: ContingencyReadOnlyBannerProps) {
  return (
    <>
      {isOffline && (
        <div
          role="status"
          data-testid="contingency-readonly-banner"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-100 px-4 py-2 text-xs font-semibold text-amber-950"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <WifiOff className="h-4 w-4 text-amber-800" strokeWidth={1.75} />
              <span>MODO CONTINGENCIA — SOLO LECTURA</span>
            </span>
            <span className="text-amber-800">|</span>
            <span className="tabular-fiscal font-medium text-amber-900">
              Última sincronización: {formatLastSyncRelative(lastSyncAt)}
            </span>
            <span className="text-amber-800">|</span>
            <span className="tabular-fiscal font-medium text-amber-900">
              Respaldo temporal válido: {formatCacheValidityRemaining(cacheExpiresAt)}
            </span>
          </div>

          <button
            type="button"
            disabled={retrying}
            data-testid="contingency-retry-btn"
            onClick={onRetryConnection}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-400 bg-white px-2.5 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
            <span>{retrying ? 'Reconectando...' : 'Reintentar Conexión'}</span>
          </button>
        </div>
      )}

      {purgeNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Caché Local Purgado"
            data-testid="contingency-purge-modal"
            className="w-full max-w-md space-y-3 rounded-xl border border-red-300 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center gap-2 text-red-900">
              <ShieldAlert className="h-5 w-5 shrink-0" strokeWidth={1.75} />
              <h3 className="text-sm font-bold">Caché Local Purgado por Seguridad</h3>
            </div>
            <p className="text-xs text-slate-700">{purgeNotice.message}</p>
            <p className="tabular-fiscal rounded bg-red-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-red-900">
              Código de control: {purgeNotice.code}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                data-testid="contingency-purge-dismiss-btn"
                onClick={() => onDismissPurgeNotice?.()}
                className="rounded-lg bg-red-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
              >
                Cerrar y Re-autenticar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
