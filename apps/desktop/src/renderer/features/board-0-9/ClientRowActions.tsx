import { useEffect, useId, useRef } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  IdCard,
  PanelRightOpen,
  RotateCcw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type { OfficialPortalCode, UserRole } from '@contabcore/shared';
import { useActivePopoverStore } from '../../hooks/useActivePopoverStore';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';
import { getDefaultPortalForClient } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import { resolveSolHealthMeta } from './board-filters';
import { PortalLaunchMenu } from './PortalLaunchMenu';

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
  onQuickActivate?: (client: BoardClientItem) => void;
  onQuickReactivate?: (client: BoardClientItem) => void;
}

/** Acciones rapidas por fila: presencia, salud SOL, Activar/Reactivar, menu 18 portales y Ficha 360. */
export function ClientRowActions({
  client,
  userRole,
  isContingencyOffline,
  onLaunchPortal,
  onOpenClient360,
  onReportRejectedKey,
  onAssignRuc,
  onQuickActivate,
  onQuickReactivate,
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
          className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-brand-border bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-text hover:bg-brand/15 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <IdCard className="h-3 w-3 shrink-0" strokeWidth={1.75} />
          <span>Asignar RUC</span>
        </button>
      )}

      {hasRuc && client.lifecycleStatus === 'EN_TRAMITE' && canManageClients && onQuickActivate && (
        <button
          type="button"
          disabled={isContingencyOffline}
          title={
            isContingencyOffline
              ? OFFLINE_READONLY_TOOLTIP
              : 'Activar contribuyente con RUC y mover a Activos'
          }
          data-testid={`client-activate-btn-${rowSuffix}`}
          onClick={() => onQuickActivate(client)}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CheckCircle2 className="h-3 w-3 shrink-0" strokeWidth={1.75} />
          <span>Activar</span>
        </button>
      )}

      {client.lifecycleStatus === 'SUSPENDIDO_TEMPORAL' &&
        canManageClients &&
        onQuickReactivate && (
          <button
            type="button"
            disabled={isContingencyOffline}
            title={
              isContingencyOffline
                ? OFFLINE_READONLY_TOOLTIP
                : 'Reactivar contribuyente ante SUNAT con motivo auditado'
            }
            data-testid={`client-reactivate-btn-${rowSuffix}`}
            onClick={() => onQuickReactivate(client)}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3 shrink-0" strokeWidth={1.75} />
            <span>Reactivar</span>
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
        <PortalLaunchMenu
          client={client}
          menuRef={menuRef}
          triggerRef={triggerRef}
          onClose={() => closePopover(popoverId)}
          onLaunchPortal={onLaunchPortal}
        />
      )}
    </div>
  );
}
