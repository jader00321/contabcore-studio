import { Search } from 'lucide-react';
import { SEMAPHORE_STATUSES, type SemaphoreStatus, type UserRole } from '@contabcore/shared';
import { SEMAPHORE_VISUAL_CATALOG } from './SemaphoreBadge';

export interface CampaignMatrixFiltersProps {
  userRole: UserRole;
  semaphoreFilter: SemaphoreStatus | 'ALL';
  digitFilter: number | 'ALL';
  responsibleFilter: string;
  searchFilter: string;
  availableResponsibles: readonly { id: string; label: string }[];
  onChangeSemaphoreFilter: (val: SemaphoreStatus | 'ALL') => void;
  onChangeDigitFilter: (val: number | 'ALL') => void;
  onChangeResponsibleFilter: (val: string) => void;
  onChangeSearchFilter: (val: string) => void;
}

const selCls = 'rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium';

/** Barra de filtros combinables para la matriz Cliente x Obligacion (Pantalla 5). */
export function CampaignMatrixFilters({
  userRole,
  semaphoreFilter,
  digitFilter,
  responsibleFilter,
  searchFilter,
  availableResponsibles,
  onChangeSemaphoreFilter,
  onChangeDigitFilter,
  onChangeResponsibleFilter,
  onChangeSearchFilter,
}: CampaignMatrixFiltersProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
      <select
        aria-label="Filtrar por estado de semáforo"
        data-testid="campaigns-filter-semaphore"
        value={semaphoreFilter}
        onChange={(e) => onChangeSemaphoreFilter(e.target.value as SemaphoreStatus | 'ALL')}
        className={selCls}
      >
        <option value="ALL">Todos los estados</option>
        {SEMAPHORE_STATUSES.map((st) => (
          <option key={st} value={st}>
            {SEMAPHORE_VISUAL_CATALOG[st].label}
          </option>
        ))}
      </select>

      <select
        aria-label="Filtrar por último dígito"
        data-testid="campaigns-filter-digit"
        value={digitFilter === 'ALL' ? 'ALL' : String(digitFilter)}
        onChange={(e) =>
          onChangeDigitFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
        }
        className={`tabular-fiscal ${selCls}`}
      >
        <option value="ALL">Dígito 0-9 (Todos)</option>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
          <option key={d} value={d}>
            Dígito {d}
          </option>
        ))}
      </select>

      {userRole !== 'ACCOUNTANT_WORKER' && (
        <select
          aria-label="Filtrar por responsable"
          data-testid="campaigns-filter-responsible"
          value={responsibleFilter}
          onChange={(e) => onChangeResponsibleFilter(e.target.value)}
          className={selCls}
        >
          <option value="ALL">Todos los responsables</option>
          {availableResponsibles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      )}

      <label className="relative min-w-[200px] flex-1">
        <Search
          className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400"
          strokeWidth={1.75}
        />
        <input
          type="search"
          aria-label="Buscar contribuyente en campaña"
          data-testid="campaigns-filter-search"
          value={searchFilter}
          onChange={(e) => onChangeSearchFilter(e.target.value)}
          placeholder="Buscar RUC o razón social..."
          className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs"
        />
      </label>
    </div>
  );
}
