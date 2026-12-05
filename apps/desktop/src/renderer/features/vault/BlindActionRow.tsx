import { AlertTriangle, Clock3, EyeOff, KeyRound, Lock } from 'lucide-react';
import type { ActiveTempPassRecord, VaultEntryMetadata } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import {
  formatVaultPortalLabel,
  resolveOfficialPortalForVaultEntry,
} from '../../services/ui-labels';
import { VaultHealthBadge } from './VaultHealthBadge';

export function resolveVaultHeaderDisplay(
  portalCode: VaultEntryMetadata['portalCode'],
  rawLabel: string,
): { title: string; customSubtitle: string | null } {
  const title = formatVaultPortalLabel(portalCode);
  const norm = (v: string) =>
    v
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  const trimmed = rawLabel.trim();
  const isDuplicate =
    !trimmed || norm(trimmed) === norm(portalCode) || norm(trimmed) === norm(title);
  return { title, customSubtitle: isDuplicate ? null : trimmed };
}

export interface BlindActionRowProps {
  entry: VaultEntryMetadata;
  pendingPass: ActiveTempPassRecord | null;
  isContingencyOffline: boolean;
  onLaunchBlind: (entry: VaultEntryMetadata) => void;
  onOpenRequestPass: (entry: VaultEntryMetadata) => void;
}

function maskUsernameForBlind(raw: string | null): string {
  if (!raw || !raw.trim()) return 'Protegido (Acceso Ciego)';
  const clean = raw.trim();
  return clean.length <= 3 ? '***' : `${clean.slice(0, 3)}***`;
}

/**
 * Fila exclusiva de Acceso Ciego para Trabajador Contable sin Pase Temporal vigente.
 * Garantia Zero-Leak DOM: jamas recibe secretos ni renderiza botones Revelar/Copiar.
 */
export function BlindActionRow({
  entry,
  pendingPass,
  isContingencyOffline,
  onLaunchBlind,
  onOpenRequestPass,
}: BlindActionRowProps) {
  const isPending = pendingPass?.status === 'PENDIENTE';
  const header = resolveVaultHeaderDisplay(entry.portalCode, entry.label);
  const canLaunchOfficial = Boolean(resolveOfficialPortalForVaultEntry(entry.portalCode));

  return (
    <div
      data-testid={`vault-blind-row-${entry.portalCode}`}
      className="space-y-2 rounded-lg border border-slate-300 bg-slate-50 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
          <Lock className="h-3.5 w-3.5 text-slate-700" strokeWidth={1.75} />
          <span>{header.title}</span>
          {header.customSubtitle && (
            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
              {header.customSubtitle}
            </span>
          )}
        </span>
        <VaultHealthBadge status={entry.healthStatus} />
      </div>

      {entry.healthStatus === 'RECHAZADA' && (
        <div
          data-testid="vault-blind-rejected-note"
          className="flex items-center gap-1.5 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-900"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          <span>
            Clave marcada rechazada por el portal; solicite actualización al Contador Principal.
          </span>
        </div>
      )}

      <div className="grid gap-2 text-xs text-slate-700 sm:grid-cols-2">
        <div>
          <span className="font-medium text-slate-500">Usuario: </span>
          <span className="tabular-fiscal font-semibold text-slate-800">
            {maskUsernameForBlind(entry.usernameMasked)}
          </span>
        </div>
        <div>
          <span className="font-medium text-slate-500">Clave: </span>
          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
            [Protegida - Acceso Ciego]
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          disabled={isContingencyOffline || !canLaunchOfficial}
          title={
            isContingencyOffline
              ? OFFLINE_READONLY_TOOLTIP
              : !canLaunchOfficial
                ? 'Portal personalizado sin apertura directa en catálogo'
                : 'Abrir portal en Acceso Ciego'
          }
          data-testid="vault-blind-launch-btn"
          onClick={() => onLaunchBlind(entry)}
          className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Abrir en Acceso Ciego</span>
        </button>

        {isPending ? (
          <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
            <Clock3 className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Pase Temporal Pendiente</span>
          </span>
        ) : (
          <button
            type="button"
            disabled={isContingencyOffline}
            title={
              isContingencyOffline
                ? OFFLINE_READONLY_TOOLTIP
                : 'Solicitar autorización temporal al Contador Principal'
            }
            data-testid="vault-request-pass-btn"
            onClick={() => onOpenRequestPass(entry)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <KeyRound className="h-3.5 w-3.5 text-amber-700" strokeWidth={1.75} />
            <span>Solicitar Pase Temporal</span>
          </button>
        )}
      </div>
    </div>
  );
}
