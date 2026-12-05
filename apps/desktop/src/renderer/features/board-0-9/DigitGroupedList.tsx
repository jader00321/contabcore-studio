import { useState, type KeyboardEvent } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Clock3, Copy, RotateCcw } from 'lucide-react';
import type { OfficialPortalCode, UserRole } from '@contabcore/shared';
import {
  getDefaultPortalForClient,
  type BoardClientItem,
  type BoardTabId,
} from '../../hooks/useWorkspaceStore';
import {
  formatClientStatusLabel,
  formatPlameModeLabel,
  formatTaxRegimeLabel,
} from '../../services/ui-labels';
import {
  copyClientRucToClipboard,
  formatOfficialDueDateIso,
  getClientRowTestId,
  getLifecycleBadgeClass,
} from './board-filters';
import { ClientRowActions } from './ClientRowActions';

export interface DigitGroupedListProps {
  clients: readonly BoardClientItem[];
  activeTab: BoardTabId;
  dueDatesByDigit?: Readonly<Record<number, string | null | undefined>>;
  userRole: UserRole;
  isContingencyOffline: boolean;
  showDniColumn: boolean;
  digitFilter?: number | 'ALL';
  hasActiveFilters?: boolean;
  digitCounts?: Readonly<Record<number, number>>;
  activeClientIdFor360?: string | null;
  onChangeDigitFilter?: (digit: number | 'ALL') => void;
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
  onNavigateToCampaigns?: () => void;
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/** Lista operativa agrupada en bloques colapsables 0..9 con salto rapido, copia 1-clic y Ficha 360. */
export function DigitGroupedList({
  clients,
  activeTab,
  dueDatesByDigit,
  userRole,
  isContingencyOffline,
  showDniColumn,
  digitFilter = 'ALL',
  hasActiveFilters = false,
  digitCounts,
  activeClientIdFor360 = null,
  onChangeDigitFilter,
  onLaunchPortal,
  onOpenClient360,
  onReportRejectedKey,
  onAssignRuc,
  onQuickActivate,
  onQuickReactivate,
  onNavigateToCampaigns,
}: DigitGroupedListProps) {
  const [collapsedDigits, setCollapsedDigits] = useState<Record<string, boolean>>({});

  const clientsWithoutDigit = clients.filter((c) => c.ultimoDigito === null);
  const showDueDates = activeTab !== 'SUSPENDIDOS';
  const hasAnySchedule = Object.keys(dueDatesByDigit ?? {}).length > 0;
  const showNoScheduleBanner = showDueDates && !hasAnySchedule;
  const hideEmptyGroups = hasActiveFilters || activeTab === 'RENTA_4TA';

  const visibleDigitSpecs = DIGITS.map((digit) => ({
    digit,
    key: String(digit),
    groupClients: clients.filter((c) => c.ultimoDigito === digit),
  })).filter((item) => !hideEmptyGroups || item.groupClients.length > 0);

  const toggleableKeys = [
    ...(clientsWithoutDigit.length > 0 ? ['no-ruc'] : []),
    ...visibleDigitSpecs.filter((d) => d.groupClients.length > 0).map((d) => d.key),
  ];
  const allExpandedCollapsed =
    toggleableKeys.length > 0 && toggleableKeys.every((k) => collapsedDigits[k] === true);

  const toggleAllGroups = () => {
    const nextVal = !allExpandedCollapsed;
    const nextState: Record<string, boolean> = {};
    for (const k of toggleableKeys) nextState[k] = nextVal;
    setCollapsedDigits(nextState);
  };

  const toggleDigit = (key: string) => {
    setCollapsedDigits((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleRowKeyDown = (e: KeyboardEvent<HTMLDivElement>, client: BoardClientItem) => {
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      onOpenClient360(client);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (client.ruc && !(isContingencyOffline && userRole === 'ACCOUNTANT_WORKER')) {
        onLaunchPortal(client, getDefaultPortalForClient(client.regimen));
      }
    }
  };

  const renderClientRow = (client: BoardClientItem) => {
    const testId = getClientRowTestId(client);
    const rowSuffix = client.ruc ?? client.id;
    const defaultPortal = getDefaultPortalForClient(client.regimen);
    const showOver30 = client.lifecycleStatus === 'EN_TRAMITE' && (client.daysInTramite ?? 0) > 30;
    const showLifecycleBadge = activeTab === 'SUSPENDIDOS' || client.lifecycleStatus !== 'ACTIVO';
    const isActive360 = activeClientIdFor360 === client.id;
    const lifecycleText =
      client.lifecycleStatus === 'EN_TRAMITE' && typeof client.daysInTramite === 'number'
        ? `En Trámite · ${client.daysInTramite} d`
        : formatClientStatusLabel(client.lifecycleStatus);

    return (
      <div
        key={client.id}
        role="row"
        tabIndex={0}
        data-testid={testId}
        data-active-360={isActive360 ? 'true' : undefined}
        onDoubleClick={() => {
          if (client.ruc && !(isContingencyOffline && userRole === 'ACCOUNTANT_WORKER')) {
            onLaunchPortal(client, defaultPortal);
          }
        }}
        onKeyDown={(e) => handleRowKeyDown(e, client)}
        className={`cc-row-compact flex items-center justify-between gap-2 border-t border-slate-200 transition-colors focus:bg-brand-soft focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand ${
          isActive360
            ? 'bg-brand-soft ring-1 ring-inset ring-brand/60'
            : 'bg-white hover:bg-brand-soft'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="tabular-fiscal w-5 shrink-0 text-center font-bold text-slate-700">
            {client.ultimoDigito ?? '-'}
          </span>
          {client.ruc ? (
            <button
              type="button"
              data-testid={`copy-ruc-btn-${client.ruc}`}
              title={`Copiar RUC ${client.ruc}`}
              onClick={(e) => {
                e.stopPropagation();
                copyClientRucToClipboard(client.ruc, client.razonSocial);
              }}
              className="tabular-fiscal inline-flex w-28 shrink-0 items-center gap-1 rounded px-1 py-0.5 text-left font-semibold text-slate-900 hover:bg-slate-200/70"
            >
              <span>{client.ruc}</span>
              <Copy className="h-3 w-3 shrink-0 text-slate-400" strokeWidth={1.75} />
            </button>
          ) : (
            <span className="w-28 shrink-0">
              <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                SIN RUC
              </span>
            </span>
          )}
          <span className="truncate font-semibold text-slate-900">{client.razonSocial}</span>
          {showDniColumn && client.dniTitular && (
            <span className="tabular-fiscal shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
              <span>DNI: </span>
              <span>{client.dniTitular}</span>
            </span>
          )}
          <span className="shrink-0 whitespace-nowrap rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-800">
            {formatTaxRegimeLabel(client.regimen)}
          </span>
          {showLifecycleBadge && (
            <span
              data-testid={`client-lifecycle-badge-${rowSuffix}`}
              className={`shrink-0 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getLifecycleBadgeClass(client.lifecycleStatus)}`}
            >
              {lifecycleText}
            </span>
          )}
          {client.sireAfecto && (
            <span className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
              SIRE
            </span>
          )}
          {client.plameMode !== 'NO' && (
            <span className="shrink-0 rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800">
              {formatPlameModeLabel(client.plameMode)}
            </span>
          )}
          {showOver30 && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
              <Clock3 className="h-3 w-3" strokeWidth={1.75} />
              &gt; 30d
            </span>
          )}
          {client.posibleRetorno && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-dashed border-amber-500 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              Posible Retorno
            </span>
          )}
          {client.tags.map((tag) => (
            <span
              key={tag}
              className="shrink-0 rounded border border-brand-border bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-text"
            >
              {tag}
            </span>
          ))}
        </div>

        <ClientRowActions
          client={client}
          userRole={userRole}
          isContingencyOffline={isContingencyOffline}
          onLaunchPortal={onLaunchPortal}
          onOpenClient360={onOpenClient360}
          onReportRejectedKey={onReportRejectedKey}
          onAssignRuc={onAssignRuc}
          onQuickActivate={onQuickActivate}
          onQuickReactivate={onQuickReactivate}
        />
      </div>
    );
  };

  return (
    <div data-testid="board-digit-groups" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[11px] font-semibold text-slate-600">Salto por dígito:</span>
          <button
            type="button"
            data-testid="board-digit-jump-ALL"
            aria-pressed={digitFilter === 'ALL'}
            onClick={() => onChangeDigitFilter?.('ALL')}
            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
              digitFilter === 'ALL'
                ? 'border-brand bg-brand text-white'
                : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            Todos
          </button>
          {DIGITS.map((d) => {
            const count = digitCounts?.[d];
            const active = digitFilter === d;
            return (
              <button
                key={d}
                type="button"
                data-testid={`board-digit-jump-${d}`}
                aria-pressed={active}
                onClick={() => onChangeDigitFilter?.(active ? 'ALL' : d)}
                className={`tabular-fiscal rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                  active
                    ? 'border-brand bg-brand text-white'
                    : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {d}
                {typeof count === 'number' ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          data-testid="board-toggle-all-digits-btn"
          disabled={toggleableKeys.length === 0}
          onClick={toggleAllGroups}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {allExpandedCollapsed ? 'Expandir todos' : 'Contraer todos'}
        </button>
      </div>

      {showNoScheduleBanner && (
        <div
          data-testid="board-no-schedule-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950"
        >
          <span>Sin cronograma SUNAT cargado para el periodo actual.</span>
          {onNavigateToCampaigns && (
            <button
              type="button"
              data-testid="board-no-schedule-go-campaigns"
              onClick={onNavigateToCampaigns}
              className="rounded border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand hover:bg-brand-soft"
            >
              Campañas y Semáforo
            </button>
          )}
        </div>
      )}

      {clientsWithoutDigit.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-sky-300 bg-white">
          <button
            type="button"
            onClick={() => toggleDigit('no-ruc')}
            className="flex w-full items-center justify-between bg-sky-50 px-3 py-1.5 text-left text-xs font-bold text-sky-950"
          >
            <span className="inline-flex items-center gap-2">
              {collapsedDigits['no-ruc'] ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
              <span>EN TRÁMITE SIN RUC</span>
            </span>
            <span className="tabular-fiscal text-[11px] font-medium">
              {clientsWithoutDigit.length}{' '}
              {clientsWithoutDigit.length === 1 ? 'empresa' : 'empresas'}
            </span>
          </button>
          {!collapsedDigits['no-ruc'] && clientsWithoutDigit.map(renderClientRow)}
        </div>
      )}

      {visibleDigitSpecs.map(({ digit, key, groupClients }) => {
        const isCollapsed = collapsedDigits[key] ?? groupClients.length === 0;
        const presented = groupClients.filter((c) => c.semaphoreStatus === 'PRESENTADO').length;
        const officialDueLabel = showDueDates
          ? formatOfficialDueDateIso(dueDatesByDigit?.[digit])
          : null;

        return (
          <div
            key={digit}
            data-testid={`board-digit-group-${digit}`}
            className="overflow-hidden rounded-lg border border-slate-300 bg-white"
          >
            <div className="flex w-full items-center justify-between gap-2 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-900 hover:bg-slate-200/70">
              <button
                type="button"
                onClick={() => toggleDigit(key)}
                aria-expanded={!isCollapsed}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                {isCollapsed ? (
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" strokeWidth={1.75} />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-600" strokeWidth={1.75} />
                )}
                <span>DÍGITO {digit}</span>
                {showDueDates && officialDueLabel && (
                  <span
                    data-testid={`digit-due-date-${digit}`}
                    className="tabular-fiscal font-medium text-slate-600"
                  >
                    Vence: {officialDueLabel}
                  </span>
                )}
              </button>

              <div className="flex shrink-0 items-center gap-2">
                <span className="tabular-fiscal inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700">
                  <span>
                    {groupClients.length} {groupClients.length === 1 ? 'empresa' : 'empresas'}
                  </span>
                  {groupClients.length > 0 && presented === groupClients.length && (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} /> Al día
                    </span>
                  )}
                </span>
              </div>
            </div>
            {!isCollapsed && groupClients.map(renderClientRow)}
          </div>
        );
      })}
    </div>
  );
}
