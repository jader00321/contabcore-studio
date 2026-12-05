import { Download, LayoutGrid, Lock, Plus, RotateCcw, Search, Table2, X } from 'lucide-react';
import {
  PLAME_MODES,
  TAX_REGIMES,
  isWorkerRestrictedPortfolio,
  type PortfolioScope,
  type UserRole,
} from '@contabcore/shared';
import type {
  BoardFiltersState,
  BoardTabId,
  SuspendedSubStatusFilter,
} from '../../hooks/useWorkspaceStore';
import { InfoTip } from '../../components/InfoTip';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import { formatPlameModeLabel, formatTaxRegimeOptionLabel } from '../../services/ui-labels';
import { hasBoardActiveFilters } from './board-filters';

export interface ResponsibleOption {
  id: string;
  label: string;
}

export interface BoardFiltersBarProps {
  userRole: UserRole;
  portfolioScope?: PortfolioScope;
  filters: BoardFiltersState;
  tabCounts: Record<BoardTabId, number>;
  availableTags: readonly string[];
  availableResponsibles: readonly ResponsibleOption[];
  canCreateClient?: boolean;
  createClientDisabled?: boolean;
  exportDisabled?: boolean;
  onOpenCreateClient?: () => void;
  onExportCsv?: () => void;
  onPatchFilters: (patch: Partial<BoardFiltersState>) => void;
  onResetFilters: () => void;
}

const BOARD_TABS: ReadonlyArray<{ id: BoardTabId; label: string; testId: string }> = [
  { id: 'ACTIVOS', label: 'Activos', testId: 'board-tab-activos' },
  { id: 'EN_TRAMITE', label: 'En Trámite', testId: 'board-tab-tramite' },
  { id: 'RENTA_4TA', label: 'Renta 4ta', testId: 'board-tab-4ta' },
  { id: 'SUSPENDIDOS', label: 'Suspendidos y Bajas', testId: 'board-tab-suspendidos' },
];

/** Barra superior de pestanas, toggles de cartera/vista y filtros combinables del Tablero 0-9. */
export function BoardFiltersBar({
  userRole,
  portfolioScope,
  filters,
  tabCounts,
  availableTags,
  availableResponsibles,
  canCreateClient = false,
  createClientDisabled = false,
  exportDisabled = false,
  onOpenCreateClient,
  onExportCsv,
  onPatchFilters,
  onResetFilters,
}: BoardFiltersBarProps) {
  const workerRestricted = isWorkerRestrictedPortfolio(userRole, portfolioScope);
  const effectiveOnlyMine = workerRestricted ? true : filters.onlyMyPortfolio;
  const tagOptions = Array.from(new Set(['OMNILIFE', ...availableTags])).sort();

  const hasSecondaryFilters = hasBoardActiveFilters(filters);

  return (
    <section className="space-y-2.5 rounded-xl border border-slate-300 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
        <div role="tablist" aria-label="Estados de Cartera" className="flex flex-wrap gap-1.5">
          {BOARD_TABS.map((tab) => {
            const active = filters.activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={tab.testId}
                onClick={() => onPatchFilters({ activeTab: tab.id })}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-brand text-white'
                    : 'border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`tabular-fiscal rounded px-1.5 py-0.5 text-[11px] ${
                    active ? 'bg-brand-hover text-white' : 'bg-slate-200 text-slate-800'
                  }`}
                >
                  {tabCounts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1">
            <label
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                workerRestricted
                  ? 'cursor-not-allowed border-slate-300 bg-slate-100 text-slate-700'
                  : 'cursor-pointer border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              <input
                type="checkbox"
                data-testid="filter-only-my-portfolio"
                checked={effectiveOnlyMine}
                disabled={workerRestricted}
                onChange={(e) => {
                  if (!workerRestricted) onPatchFilters({ onlyMyPortfolio: e.target.checked });
                }}
                className="h-3.5 w-3.5 rounded border-slate-400 accent-brand text-brand"
              />
              <span>Solo Mi Cartera</span>
              {workerRestricted && <Lock className="h-3 w-3 text-slate-500" strokeWidth={1.75} />}
            </label>
            <InfoTip
              testId="board-infotip-only-mine"
              align="end"
              label="Ayuda sobre Solo Mi Cartera"
              content="Muestra solo las empresas asignadas a su usuario. Los usuarios con alcance restringido ven únicamente su cartera; Gerencia y contadores con acceso completo pueden alternar para ver toda la cartera."
            />
          </div>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              data-testid="board-view-toggle"
              aria-pressed={filters.viewMode === 'TABLE'}
              onClick={() =>
                onPatchFilters({
                  viewMode: filters.viewMode === 'GROUPS_0_9' ? 'TABLE' : 'GROUPS_0_9',
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              {filters.viewMode === 'GROUPS_0_9' ? (
                <>
                  <LayoutGrid className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
                  <span>Vista: Grupos 0-9</span>
                </>
              ) : (
                <>
                  <Table2 className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
                  <span>Vista: Tabla Dinámica</span>
                </>
              )}
            </button>
            <InfoTip
              testId="board-infotip-view-mode"
              align="end"
              label="Ayuda sobre modos de vista"
              content="Grupos 0-9 organiza por último dígito del RUC con vencimientos SUNAT. Tabla Dinámica permite ordenar columnas y aplicar acciones masivas por lote."
            />
          </div>

          {onExportCsv && (
            <button
              type="button"
              data-testid="board-export-csv-btn"
              disabled={exportDisabled}
              title="Exportar directorio operativo filtrado a CSV (sin claves ni secretos)"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-600" strokeWidth={1.75} />
              <span>Exportar CSV</span>
            </button>
          )}

          {canCreateClient && onOpenCreateClient && (
            <button
              type="button"
              data-testid="board-new-client-btn"
              disabled={createClientDisabled}
              title={createClientDisabled ? OFFLINE_READONLY_TOOLTIP : undefined}
              onClick={onOpenCreateClient}
              className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Nuevo Contribuyente</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500"
            strokeWidth={1.75}
          />
          <input
            type="text"
            data-testid="board-search-input"
            value={filters.search}
            onChange={(e) => onPatchFilters({ search: e.target.value })}
            placeholder="Buscar RUC, Razón Social, DNI, teléfono o etiqueta..."
            className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>

        {filters.activeTab !== 'RENTA_4TA' && (
          <select
            aria-label="Filtrar por Régimen"
            data-testid="filter-regimen"
            value={filters.regimen}
            onChange={(e) =>
              onPatchFilters({ regimen: e.target.value as BoardFiltersState['regimen'] })
            }
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
          >
            <option value="ALL">Régimen: Todos</option>
            {TAX_REGIMES.filter((r) => r !== 'SIN_REGIMEN').map((r) => (
              <option key={r} value={r}>
                {formatTaxRegimeOptionLabel(r)}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Filtrar por PLAME"
          data-testid="filter-plame"
          value={filters.plameFilter}
          onChange={(e) =>
            onPatchFilters({ plameFilter: e.target.value as BoardFiltersState['plameFilter'] })
          }
          className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
        >
          <option value="ALL">PLAME: Todos</option>
          <option value="WITH_PLAME">Afectos a PLAME</option>
          {PLAME_MODES.map((m) => (
            <option key={m} value={m}>
              {formatPlameModeLabel(m)}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por SIRE"
          data-testid="filter-sire"
          value={filters.sireFilter}
          onChange={(e) =>
            onPatchFilters({ sireFilter: e.target.value as BoardFiltersState['sireFilter'] })
          }
          className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
        >
          <option value="ALL">SIRE: Todos</option>
          <option value="SIRE_ONLY">Solo SIRE Afecto</option>
          <option value="NON_SIRE">Sin SIRE</option>
        </select>

        <select
          aria-label="Filtrar por Etiqueta"
          data-testid="filter-tag"
          value={filters.tag}
          onChange={(e) => onPatchFilters({ tag: e.target.value })}
          className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
        >
          <option value="ALL">Etiqueta: Todas</option>
          {tagOptions.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por Responsable"
          data-testid="filter-responsible"
          value={filters.responsibleUserId}
          onChange={(e) => onPatchFilters({ responsibleUserId: e.target.value })}
          className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
        >
          <option value="ALL">Responsable: Todos</option>
          <option value="UNASSIGNED">Sin asignar</option>
          {availableResponsibles.map((resp) => (
            <option key={resp.id} value={resp.id}>
              {resp.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por Clave SOL"
          data-testid="filter-sol-health"
          value={filters.solHealthFilter}
          onChange={(e) =>
            onPatchFilters({
              solHealthFilter: e.target.value as BoardFiltersState['solHealthFilter'],
            })
          }
          className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
        >
          <option value="ALL">Clave SOL: Todas</option>
          <option value="READY">Lista</option>
          <option value="MISSING">Sin clave</option>
          <option value="REJECTED">Rechazada</option>
        </select>

        {filters.activeTab === 'SUSPENDIDOS' && (
          <>
            <select
              aria-label="Filtrar por sub-estado"
              data-testid="filter-suspended-substatus"
              value={filters.suspendedSubStatus}
              onChange={(e) =>
                onPatchFilters({
                  suspendedSubStatus: e.target.value as SuspendedSubStatusFilter,
                })
              }
              className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
            >
              <option value="ALL">Estado: Todos</option>
              <option value="SUSPENDIDO_TEMPORAL">Suspendido Temporal</option>
              <option value="BAJA_DEFINITIVA">Baja Definitiva</option>
              <option value="BAJA_OFICIO">Baja de Oficio</option>
            </select>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                data-testid="filter-posible-retorno"
                aria-pressed={filters.posibleRetornoOnly}
                onClick={() => onPatchFilters({ posibleRetornoOnly: !filters.posibleRetornoOnly })}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold ${
                  filters.posibleRetornoOnly
                    ? 'border-amber-600 bg-amber-100 text-amber-950'
                    : 'border-dashed border-amber-500 bg-amber-50 text-amber-900 hover:bg-amber-100'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Posible Retorno</span>
              </button>
              <InfoTip
                testId="board-infotip-posible-retorno"
                align="end"
                label="Ayuda sobre Posible Retorno"
                content="Marca empresas en suspensión temporal que podrían reactivar actividades próximamente para hacerles seguimiento."
              />
            </div>
          </>
        )}

        {hasSecondaryFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Limpiar</span>
          </button>
        )}
      </div>

      {filters.activeTab === 'ACTIVOS' && (
        <p data-testid="board-activos-guidance" className="text-[11px] text-slate-600">
          Activos reúne la totalidad de contribuyentes activos del estudio; use la pestaña{' '}
          <strong className="font-semibold text-slate-800">Renta 4ta</strong> para filtrar
          específicamente independientes.
        </p>
      )}
    </section>
  );
}
