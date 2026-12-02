import {
  AlertTriangle,
  FolderDown,
  RefreshCw,
  ScanEye,
  ShieldAlert,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import type { PortalSessionTab } from '../../hooks/useWorkspaceStore';

export interface PortalContextBannerProps {
  tab: PortalSessionTab;
  onReportRejectedKey: () => void;
  onRetryLoad?: () => void;
  onOpenVault360?: () => void;
}

/** Franja fija (36 px) fuera de portalViewportRect: sesion aislada, CAPTCHA, clave rechazada/faltante y descarga. */
export function PortalContextBanner({
  tab,
  onReportRejectedKey,
  onRetryLoad,
  onOpenVault360,
}: PortalContextBannerProps) {
  return (
    <div
      data-testid="portal-context-banner"
      className="flex min-h-[36px] flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="tabular-fiscal inline-flex items-center gap-1.5 font-semibold text-slate-800">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" strokeWidth={1.75} />
          <span>Sesión aislada segura · {tab.ruc ? `RUC ${tab.ruc}` : 'Cliente sin RUC'}</span>
        </span>

        {tab.tempPassExpiresAt && (
          <span className="tabular-fiscal inline-flex items-center gap-1 rounded bg-brand-soft px-2 py-0.5 font-semibold text-brand-text">
            <Timer className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Pase Temporal Activo</span>
          </span>
        )}

        {tab.captchaRequired && (
          <span
            data-testid="portal-captcha-banner"
            className="inline-flex items-center gap-1.5 rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-950"
          >
            <ScanEye className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Complete el CAPTCHA y pulse Ingresar en la página</span>
          </span>
        )}

        {tab.keyRejected && (
          <span
            data-testid="portal-key-rejected-banner"
            className="inline-flex items-center gap-1.5 rounded bg-red-100 px-2 py-0.5 font-semibold text-red-900"
          >
            <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Credencial rechazada por portal</span>
            {onOpenVault360 && (
              <button
                type="button"
                data-testid="portal-banner-update-vault"
                onClick={onOpenVault360}
                className="ml-1 rounded bg-white px-1.5 py-0.5 text-[11px] font-bold text-red-900 underline hover:bg-red-50"
              >
                Actualizar clave en Ficha 360°
              </button>
            )}
            <button
              type="button"
              onClick={onReportRejectedKey}
              className="ml-1 underline hover:text-red-950"
            >
              Reportar
            </button>
          </span>
        )}

        {tab.missingCredential && !tab.keyRejected && (
          <span
            data-testid="portal-missing-cred-banner"
            className="inline-flex items-center gap-1.5 rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-950"
          >
            <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Sin credencial registrada en bóveda</span>
            {onOpenVault360 && (
              <button
                type="button"
                data-testid="portal-banner-register-vault"
                onClick={onOpenVault360}
                className="ml-1 rounded bg-white px-1.5 py-0.5 text-[11px] font-bold text-amber-950 underline hover:bg-amber-50"
              >
                Registrar clave en Ficha 360°
              </button>
            )}
          </span>
        )}

        {tab.errorMessage && !tab.keyRejected && !tab.missingCredential && (
          <span className="inline-flex items-center gap-1.5 rounded bg-red-50 px-2 py-0.5 font-semibold text-red-800">
            <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{tab.errorMessage}</span>
            {onRetryLoad && (
              <button
                type="button"
                onClick={onRetryLoad}
                className="inline-flex items-center gap-1 underline"
              >
                <RefreshCw className="h-3 w-3" /> Reintentar
              </button>
            )}
          </span>
        )}
      </div>

      {tab.lastDownload && (
        <span
          data-testid="portal-download-banner"
          className="tabular-fiscal inline-flex items-center gap-1.5 rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-900"
        >
          <FolderDown className="h-3.5 w-3.5 text-emerald-700" strokeWidth={1.75} />
          <span>Archivado en Carpeta_Estudio: {tab.lastDownload.relativePath}</span>
        </span>
      )}
    </div>
  );
}
