import { useEffect, useId, useRef } from 'react';
import {
  ChevronDown,
  ExternalLink,
  IdCard,
  PanelRightOpen,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  OFFICIAL_PORTALS_CATALOG,
  type OfficialPortalCode,
  type UserRole,
} from '@contabcore/shared';
import { useActivePopoverStore } from '../../hooks/useActivePopoverStore';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';
import { getDefaultPortalForClient } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';

export interface ClientRowActionsProps {
  client: BoardClientItem;
  userRole: UserRole;
  isContingencyOffline: boolean;
  onLaunchPortal: (
    client: BoardClientItem,
    portalCode: OfficialPortalCode,
    dualChoice?: 'RNP_OSCE' | 'SENCICO',
  ) => void;
  onOpenClient360: (client: BoardClientItem) => void;
  onReportRejectedKey: (client: BoardClientItem) => void;
  onAssignRuc?: (client: BoardClientItem) => void;
}

function resolveSolHealthMeta(client: BoardClientItem): { colorCls: string; title: string } {
  if (!client.ruc) {
    return {
      colorCls: 'bg-slate-300',
      title: 'Sin RUC asignado: registre el RUC para habilitar portales SUNAT',
    };
  }
  const rejected =
    client.sunatSolHealth === 'RECHAZADA' ||
    (client.sunatSolHealth === undefined && client.vaultHealthStatus === 'RECHAZADA');
  if (rejected) {
    return {
      colorCls: 'bg-red-600',
      title: 'Clave SOL rechazada por SUNAT: actualice en Ficha 360°',
    };
  }
  const hasCode =
    client.regimen === '4TA'
      ? Boolean(client.availableVaultCodes?.some((c) => c === 'SUNAT_SOL' || c === 'SUNAT_DNI'))
      : Boolean(client.availableVaultCodes?.includes('SUNAT_SOL'));
  const ready =
    client.hasSunatSol === true ||
    hasCode ||
    (client.hasSunatSol === undefined && client.vaultHealthStatus === 'OK');
  if (ready) {
    return { colorCls: 'bg-emerald-600', title: 'Clave SOL guardada y lista' };
  }
  return { colorCls: 'bg-amber-400', title: 'Sin Clave SOL registrada en bóveda' };
}

const PORTAL_MENU_SECTIONS: ReadonlyArray<{
  key: string;
  label: string;
  match: (category: (typeof OFFICIAL_PORTALS_CATALOG)[number]['category']) => boolean;
}> = [
  { key: 'SOL', label: 'SUNAT SOL', match: (cat) => cat === 'SUNAT_SOL' },
  {
    key: 'NP',
    label: 'Nueva Plataforma SUNAT',
    match: (cat) => cat === 'SUNAT_NUEVA_PLATAFORMA',
  },
  {
    key: 'EXT',
    label: 'Portales Externos',
    match: (cat) => cat === 'EXTERNO' || cat === 'CONSULTA_PUBLICA',
  },
];

/** Acciones rapidas por fila: presencia, salud SOL, alerta RECHAZADA, Asignar RUC, menu 18 portales y Ficha 360. */
export function ClientRowActions({
  client,
  userRole,
  isContingencyOffline,
  onLaunchPortal,
  onOpenClient360,
  onReportRejectedKey,
  onAssignRuc,
}: ClientRowActionsProps) {
  const reactId = useId();
  const popoverId = `row-portals-menu:${client.id}:${reactId}`;
  const menuOpen = useActivePopoverStore((s) => s.activePopoverId === popoverId);
  const togglePopover = useActivePopoverStore((s) => s.togglePopover);
  const closePopover = useActivePopoverStore((s) => s.closePopover);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => () => useActivePopoverStore.getState().closePopover(popoverId), [popoverId]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePopover(popoverId);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && !menuRef.current?.contains(target) && !triggerRef.current?.contains(target)) {
        closePopover(popoverId);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [closePopover, menuOpen, popoverId]);
  const keyRejected =
    client.sunatSolHealth === 'RECHAZADA' || client.vaultHealthStatus === 'RECHAZADA';
  const hasRuc = Boolean(client.ruc && client.ruc.trim().length > 0);
  const canManageClients = userRole === 'SUPERADMIN' || userRole === 'OPERATIONAL_ADMIN';
  const blindDisabledInOffline = isContingencyOffline && userRole === 'ACCOUNTANT_WORKER';
  const launchDisabled = blindDisabledInOffline || !hasRuc;
  const defaultPortal = getDefaultPortalForClient(client.regimen);
  const rowSuffix = client.ruc ?? client.id;
  const solMeta = resolveSolHealthMeta(client);

  return (
    <div
      className="relative flex items-center justify-end gap-1.5"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {client.activePresence && (
        <span
          title={`${client.activePresence.userFullName} en ${client.activePresence.portalCode}`}
          className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-900"
        >
          <Users className="h-3 w-3 shrink-0" strokeWidth={1.75} />
          <span className="max-w-[110px] truncate">{client.activePresence.userFullName}</span>
        </span>
      )}

      {keyRejected && (
        <button
          type="button"
          data-testid={`client-rejected-alert-${rowSuffix}`}
          title="Clave rechazada por portal: evitar reintento ciego repetitivo"
          onClick={() => onReportRejectedKey(client)}
          className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-800 hover:bg-red-100"
        >
          <ShieldAlert className="h-3 w-3 shrink-0" strokeWidth={1.75} />
          <span>Clave Rechazada</span>
        </button>
      )}

      {!hasRuc && canManageClients && onAssignRuc && (
        <button
          type="button"
          disabled={isContingencyOffline}
          title={
            isContingencyOffline
              ? OFFLINE_READONLY_TOOLTIP
              : 'Asignar RUC de 11 dígitos y activar contribuyente'
          }
          data-testid={`client-assign-ruc-btn-${rowSuffix}`}
          onClick={() => onAssignRuc(client)}
          className="inline-flex items-center gap-1 rounded border border-brand-border bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-text hover:bg-brand/15 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <IdCard className="h-3 w-3 shrink-0" strokeWidth={1.75} />
          <span>Asignar RUC</span>
        </button>
      )}

      <span
        data-testid={`client-sol-health-${rowSuffix}`}
        title={solMeta.title}
        aria-label={solMeta.title}
        className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-slate-300 ${solMeta.colorCls}`}
      />

      <div className="inline-flex items-center rounded border border-slate-300 bg-white">
        <button
          type="button"
          disabled={launchDisabled}
          title={
            !hasRuc
              ? 'Asigne primero el RUC de 11 dígitos para abrir portales SUNAT'
              : blindDisabledInOffline
                ? OFFLINE_READONLY_TOOLTIP
                : keyRejected
                  ? 'Clave marcada como RECHAZADA: revise antes de reintentar'
                  : 'Abre el portal con inicio de sesión automático sin mostrar la clave (Enter / Doble clic)'
          }
          data-testid={`client-launch-btn-${rowSuffix}`}
          onClick={() => onLaunchPortal(client, defaultPortal)}
          className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold ${
            launchDisabled
              ? 'cursor-not-allowed text-slate-400'
              : keyRejected
                ? 'text-amber-800 hover:bg-amber-50'
                : 'text-brand hover:bg-brand-soft'
          }`}
        >
          <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
          <span>Lanzar</span>
        </button>

        <button
          ref={triggerRef}
          type="button"
          disabled={launchDisabled}
          aria-label={`Menú 18 portales para ${client.razonSocial}`}
          aria-expanded={menuOpen}
          title={
            !hasRuc
              ? 'Asigne primero el RUC de 11 dígitos para abrir portales SUNAT'
              : blindDisabledInOffline
                ? OFFLINE_READONLY_TOOLTIP
                : undefined
          }
          data-testid={`client-portals-menu-btn-${rowSuffix}`}
          onClick={() => togglePopover(popoverId)}
          className="border-l border-slate-300 px-1 py-0.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400"
        >
          <ChevronDown className="h-3 w-3" strokeWidth={1.75} />
        </button>
      </div>

      <button
        type="button"
        title="Abre la ficha integral, bóveda cifrada, notas y constancias (Shift+Enter)"
        data-testid={`client-360-btn-${rowSuffix}`}
        onClick={() => onOpenClient360(client)}
        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
      >
        <PanelRightOpen className="h-3 w-3" strokeWidth={1.75} />
        <span>360</span>
      </button>

      {menuOpen && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Portales para ${client.razonSocial}`}
          className="animate-popover-enter absolute right-0 top-7 z-30 max-h-72 w-72 overflow-y-auto rounded-lg border border-slate-300 bg-white p-1.5 text-left shadow-xl"
        >
          {PORTAL_MENU_SECTIONS.map((section) => {
            const sectionPortals = OFFICIAL_PORTALS_CATALOG.filter((portal) =>
              section.match(portal.category),
            );
            if (sectionPortals.length === 0) return null;
            return (
              <div
                key={section.key}
                className="border-t border-slate-100 pt-1 first:border-t-0 first:pt-0"
              >
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {section.label}
                </div>
                {sectionPortals.map((portal) =>
                  portal.portalCode === 'EXT_RNP_OSCE_SENCICO' ? (
                    <div
                      key={portal.portalCode}
                      className="flex items-center justify-between rounded px-2 py-1 text-[11px] text-slate-800 hover:bg-slate-50"
                    >
                      <span className="truncate font-medium">
                        [{String(portal.sortOrder).padStart(2, '0')}] RNP / SENCICO
                      </span>
                      <span className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            closePopover(popoverId);
                            onLaunchPortal(client, portal.portalCode, 'RNP_OSCE');
                          }}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-brand hover:bg-brand-soft"
                        >
                          RNP / OSCE
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            closePopover(popoverId);
                            onLaunchPortal(client, portal.portalCode, 'SENCICO');
                          }}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-teal-800 hover:bg-teal-50"
                        >
                          SENCICO
                        </button>
                      </span>
                    </div>
                  ) : (
                    <button
                      key={portal.portalCode}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closePopover(popoverId);
                        onLaunchPortal(client, portal.portalCode);
                      }}
                      className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] text-slate-800 hover:bg-brand-soft"
                    >
                      <span className="truncate">
                        [{String(portal.sortOrder).padStart(2, '0')}] {portal.displayName}
                      </span>
                    </button>
                  ),
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
