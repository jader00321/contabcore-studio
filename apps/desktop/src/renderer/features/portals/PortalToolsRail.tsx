import {
  CircleSlash,
  Eye,
  FileDown,
  Flag,
  FolderOpen,
  KeyRound,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
} from 'lucide-react';
import {
  OFFICIAL_PORTALS_CATALOG,
  resolveVaultCodeForPortal,
  type OfficialPortalCode,
  type VaultPortalCode,
} from '@contabcore/shared';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { PortalSessionTab } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import { DualPortalSelector16 } from './DualPortalSelector16';

export interface PortalToolsRailProps {
  currentUser: AuthUserProfile;
  activeTab: PortalSessionTab;
  collapsed: boolean;
  isContingencyOffline: boolean;
  availableVaultCodes?: readonly VaultPortalCode[];
  onToggleCollapse: () => void;
  onSelectPortal: (portalCode: OfficialPortalCode, dualChoice?: 'RNP_OSCE' | 'SENCICO') => void;
  onReinject: () => void;
  onArchivePdf: () => void;
  onOpenFolder: () => void;
  onReportIssue: () => void;
  onRequestTempPass: () => void;
  onOpenMemoryVault: () => void;
}

const PORTAL_GROUPS: ReadonlyArray<{
  label: string;
  items: ReadonlyArray<(typeof OFFICIAL_PORTALS_CATALOG)[number]>;
}> = [
  {
    label: 'SUNAT SOL (01-06)',
    items: OFFICIAL_PORTALS_CATALOG.filter((p) => p.category === 'SUNAT_SOL'),
  },
  {
    label: 'Nueva Plataforma (07-11)',
    items: OFFICIAL_PORTALS_CATALOG.filter((p) => p.category === 'SUNAT_NUEVA_PLATAFORMA'),
  },
  {
    label: 'Externos (12-18)',
    items: OFFICIAL_PORTALS_CATALOG.filter(
      (p) => p.category === 'EXTERNO' || p.category === 'CONSULTA_PUBLICA',
    ),
  },
];

/** Rail lateral plegable (308 px / 40 px) con los 18 portales, selector dual #16 y acciones RBAC. */
export function PortalToolsRail({
  currentUser,
  activeTab,
  collapsed,
  isContingencyOffline,
  availableVaultCodes,
  onToggleCollapse,
  onSelectPortal,
  onReinject,
  onArchivePdf,
  onOpenFolder,
  onReportIssue,
  onRequestTempPass,
  onOpenMemoryVault,
}: PortalToolsRailProps) {
  const isWorker = currentUser.role === 'ACCOUNTANT_WORKER';
  const canUseMemoryVault =
    !isWorker &&
    currentUser.role !== 'TECH_SUPPORT' &&
    currentUser.canViewSecretsDirect &&
    currentUser.secretScope !== 'NONE';
  const blindDisabled = isContingencyOffline && isWorker;
  const dualChoice16 = activeTab.dualChoice16 ?? 'RNP_OSCE';

  if (collapsed) {
    return (
      <aside
        data-testid="portal-tools-rail"
        className="flex w-[40px] shrink-0 flex-col items-center border-l border-slate-300 bg-slate-100 py-2"
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expandir rail de herramientas (Ctrl+B)"
          aria-label="Expandir rail de herramientas"
          className="rounded p-1.5 text-slate-700 hover:bg-slate-200"
        >
          <PanelRightOpen className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </aside>
    );
  }

  return (
    <aside
      data-testid="portal-tools-rail"
      className="flex w-[308px] shrink-0 flex-col justify-between overflow-y-auto border-l border-slate-300 bg-slate-100 p-2.5"
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between border-b border-slate-300 pb-2">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-800">
            Lanzador 18 Portales
          </span>
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Plegar rail (Ctrl+B)"
            aria-label="Plegar rail de herramientas"
            className="rounded p-1 text-slate-600 hover:bg-slate-200"
          >
            <PanelRightClose className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <p
          data-testid="portal-rail-guide"
          className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] leading-snug text-slate-600"
        >
          Cada empresa abre en una sesión aislada. Use las acciones 1-clic para re-inyectar o
          archivar constancias.
        </p>

        <div className="space-y-2.5">
          {PORTAL_GROUPS.map((group) => (
            <div key={group.label} className="space-y-1">
              <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                {group.label}
              </p>
              <div className="space-y-1">
                {group.items.map((portal) => {
                  const isActive = activeTab.portalCode === portal.portalCode;
                  const resolvedVault = availableVaultCodes
                    ? resolveVaultCodeForPortal(portal.portalCode, {
                        dualChoice: portal.isDualSelector ? dualChoice16 : undefined,
                        availableVaultCodes,
                      })
                    : portal.primaryVaultCode;
                  const missingCred = Boolean(
                    availableVaultCodes && portal.requiresCredentials && resolvedVault === null,
                  );

                  const fullTitle = `[${String(portal.sortOrder).padStart(2, '0')}] ${portal.displayName}`;

                  return (
                    <div key={portal.portalCode} className="space-y-1">
                      <button
                        type="button"
                        disabled={blindDisabled}
                        title={fullTitle}
                        data-testid={`portal-item-${portal.portalCode}`}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSelectPortal(
                            portal.portalCode,
                            portal.isDualSelector ? dualChoice16 : undefined,
                          );
                        }}
                        className={`flex w-full items-center justify-between gap-1.5 rounded-md border px-2 py-1.5 text-left text-[11px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 ${
                          isActive
                            ? 'border-brand bg-brand text-white'
                            : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400 hover:bg-brand-soft/60'
                        } disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        <span className="line-clamp-2 leading-tight">{fullTitle}</span>
                        {missingCred && (
                          <span
                            title="Sin credencial configurada en bóveda"
                            className="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-slate-500"
                          >
                            <CircleSlash className="h-3 w-3" strokeWidth={1.75} />
                          </span>
                        )}
                      </button>

                      {portal.portalCode === 'EXT_RNP_OSCE_SENCICO' && isActive && (
                        <DualPortalSelector16
                          value={dualChoice16}
                          disabled={blindDisabled}
                          onChange={(choice) => onSelectPortal('EXT_RNP_OSCE_SENCICO', choice)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 space-y-1.5 border-t border-slate-300 pt-2.5">
        <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-600">
          Acciones 1-Clic
        </p>

        <button
          type="button"
          disabled={blindDisabled}
          data-testid="portal-btn-reinject"
          onClick={onReinject}
          className="flex w-full items-center justify-between rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
        >
          <span className="inline-flex items-center gap-1.5">
            <RefreshCw className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
            <span>Re-inyectar credenciales</span>
          </span>
          <kbd className="font-mono text-[10px] text-slate-500">Ctrl+Shift+R</kbd>
        </button>

        <button
          type="button"
          data-testid="portal-btn-archive-pdf"
          onClick={onArchivePdf}
          className="flex w-full items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <FileDown className="h-3.5 w-3.5 text-emerald-700" strokeWidth={1.75} />
          <span>Archivar PDF en Expediente</span>
        </button>

        <button
          type="button"
          data-testid="portal-btn-open-folder"
          onClick={onOpenFolder}
          className="flex w-full items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <FolderOpen className="h-3.5 w-3.5 text-amber-700" strokeWidth={1.75} />
          <span>Abrir Carpeta del Cliente</span>
        </button>

        <button
          type="button"
          disabled={isContingencyOffline}
          title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
          data-testid="portal-btn-report-issue"
          onClick={onReportIssue}
          className="flex w-full items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
        >
          <Flag className="h-3.5 w-3.5 text-red-700" strokeWidth={1.75} />
          <span>Reportar Clave Inválida / Hallazgo</span>
        </button>

        {isWorker && (
          <button
            type="button"
            disabled={isContingencyOffline}
            title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
            data-testid="portal-btn-request-pass"
            onClick={onRequestTempPass}
            className="flex w-full items-center gap-1.5 rounded-md bg-brand px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Solicitar Pase Temporal</span>
          </button>
        )}

        {canUseMemoryVault && (
          <button
            type="button"
            data-testid="portal-btn-memory-vault"
            onClick={onOpenMemoryVault}
            className="flex w-full items-center gap-1.5 rounded-md border border-brand-border bg-brand-soft px-2.5 py-1.5 text-xs font-semibold text-brand-text hover:bg-brand-soft-hover"
          >
            <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Ver Credenciales en Memoria</span>
          </button>
        )}
      </div>
    </aside>
  );
}
