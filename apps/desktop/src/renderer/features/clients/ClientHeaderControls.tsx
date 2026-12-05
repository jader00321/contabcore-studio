import { useState } from 'react';
import { AppWindow, Check, Copy, Maximize2, Minimize2, RotateCcw, X } from 'lucide-react';
import {
  CLIENT_LIFECYCLE_STATUSES,
  ROLE_CAPABILITIES,
  type ClientLifecycleStatus,
} from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import { formatClientStatusLabel } from '../../services/ui-labels';

export interface ClientHeaderControlsProps {
  client: BoardClientItem;
  currentUser: AuthUserProfile;
  isContingencyOffline: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onClose: () => void;
  onLaunchWorkspace: () => void;
  onRequestLifecycleChange: (nextStatus: ClientLifecycleStatus) => void;
  onTogglePosibleRetorno: (nextValue: boolean) => void;
}

/** Cabecera fija del Drawer 360 con RUC, ultimo_digito, selector de ciclo y posible_retorno. */
export function ClientHeaderControls({
  client,
  currentUser,
  isContingencyOffline,
  expanded,
  onToggleExpand,
  onClose,
  onLaunchWorkspace,
  onRequestLifecycleChange,
  onTogglePosibleRetorno,
}: ClientHeaderControlsProps) {
  const [copiedRuc, setCopiedRuc] = useState(false);

  const lifecycleCap = ROLE_CAPABILITIES[currentUser.role].canManageLifecycle;
  const canEditLifecycle = lifecycleCap !== 'NONE' && !isContingencyOffline;
  const isSuspended = client.lifecycleStatus === 'SUSPENDIDO_TEMPORAL';
  const launchDisabled = isContingencyOffline && currentUser.role === 'ACCOUNTANT_WORKER';

  const handleCopyRuc = () => {
    if (!client.ruc) return;
    void navigator.clipboard?.writeText(client.ruc).catch(() => undefined);
    setCopiedRuc(true);
    setTimeout(() => setCopiedRuc(false), 1500);
  };

  return (
    <header className="space-y-3 border-b border-slate-200 bg-slate-50 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand">
            Ficha Integral 360
          </p>
          <h2 className="truncate text-sm font-bold text-slate-900">{client.razonSocial}</h2>
          {client.nombreComercial &&
            client.nombreComercial.trim() !== client.razonSocial.trim() && (
              <p className="truncate text-[11px] font-medium text-slate-600">
                Nombre comercial: {client.nombreComercial}
              </p>
            )}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-700">
            <span className="tabular-fiscal inline-flex items-center gap-1 font-semibold">
              RUC: {client.ruc ?? 'SIN RUC'}
              {client.ruc && (
                <button
                  type="button"
                  onClick={handleCopyRuc}
                  aria-label="Copiar RUC"
                  className="rounded border border-slate-300 bg-white p-0.5 hover:bg-slate-100"
                >
                  {copiedRuc ? (
                    <Check className="h-3 w-3 text-emerald-700" strokeWidth={1.75} />
                  ) : (
                    <Copy className="h-3 w-3 text-slate-600" strokeWidth={1.75} />
                  )}
                </button>
              )}
            </span>
            <span className="tabular-fiscal rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-bold text-slate-800">
              Dígito: {client.ultimoDigito ?? '-'}
            </span>
            {client.assignedUserName && (
              <span className="text-[11px] text-slate-600">
                Resp: <strong>{client.assignedUserName}</strong>
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={launchDisabled}
            title={
              launchDisabled ? OFFLINE_READONLY_TOOLTIP : 'Abrir portal en espacio multi-sesión'
            }
            onClick={onLaunchWorkspace}
            className="inline-flex items-center gap-1 rounded-md bg-brand px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <AppWindow className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Multi-Sesión</span>
          </button>
          <button
            type="button"
            onClick={onToggleExpand}
            aria-label={expanded ? 'Contraer a drawer 560 px' : 'Expandir a vista completa'}
            className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
          >
            {expanded ? (
              <Minimize2 className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <Maximize2 className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>
          <button
            type="button"
            data-testid="client-360-close-btn"
            onClick={onClose}
            aria-label="Cerrar Ficha 360"
            className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="inline-flex items-center gap-1.5 font-medium text-slate-700">
          <span>Estado:</span>
          <select
            data-testid="client-lifecycle-select"
            disabled={!canEditLifecycle}
            title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
            value={client.lifecycleStatus}
            onChange={(e) => onRequestLifecycleChange(e.target.value as ClientLifecycleStatus)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
          >
            {CLIENT_LIFECYCLE_STATUSES.map((st) => (
              <option key={st} value={st}>
                {formatClientStatusLabel(st)}
              </option>
            ))}
          </select>
        </label>

        <label
          className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-xs font-medium ${
            isSuspended && canEditLifecycle
              ? 'border-amber-400 bg-amber-50 text-amber-950'
              : 'border-slate-200 bg-slate-100 text-slate-500'
          }`}
        >
          <input
            type="checkbox"
            data-testid="client-posible-retorno-checkbox"
            checked={isSuspended && client.posibleRetorno}
            disabled={!isSuspended || !canEditLifecycle}
            title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
            onChange={(e) => onTogglePosibleRetorno(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-400"
          />
          <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
          <span>Posible Retorno</span>
        </label>

        <div className="flex flex-wrap gap-1">
          {client.tags.map((tag) => (
            <span
              key={tag}
              className="rounded border border-brand-border bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-text"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    </header>
  );
}
