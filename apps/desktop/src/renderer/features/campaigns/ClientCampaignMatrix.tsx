import { useMemo } from 'react';
import { ExternalLink, FileCheck2, Link2 } from 'lucide-react';
import type { CampaignItemDto, SemaphoreStatus, UserRole } from '@contabcore/shared';
import { getMutationGuardProps, OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import { filterAndSortCampaignItems } from './campaigns-helpers';
import { CampaignMatrixFilters } from './CampaignMatrixFilters';
import { SemaphoreBadge } from './SemaphoreBadge';

export interface ClientCampaignMatrixProps {
  items: readonly CampaignItemDto[];
  loading: boolean;
  userRole: UserRole;
  isContingencyOffline: boolean;
  semaphoreFilter: SemaphoreStatus | 'ALL';
  digitFilter: number | 'ALL';
  responsibleFilter: string;
  searchFilter: string;
  availableResponsibles: readonly { id: string; label: string }[];
  onChangeSemaphoreFilter: (val: SemaphoreStatus | 'ALL') => void;
  onChangeDigitFilter: (val: number | 'ALL') => void;
  onChangeResponsibleFilter: (val: string) => void;
  onChangeSearchFilter: (val: string) => void;
  onOpenLinkEvidence: (item: CampaignItemDto) => void;
  onLaunchPortal?: (item: CampaignItemDto) => void;
}

const thCls = 'border-b border-slate-200 px-3 py-2';

/** Matriz Cliente x Obligacion con orden por riesgo, columna sticky left-0 y filtros. */
export function ClientCampaignMatrix({
  items,
  loading,
  userRole,
  isContingencyOffline,
  semaphoreFilter,
  digitFilter,
  responsibleFilter,
  searchFilter,
  availableResponsibles,
  onChangeSemaphoreFilter,
  onChangeDigitFilter,
  onChangeResponsibleFilter,
  onChangeSearchFilter,
  onOpenLinkEvidence,
  onLaunchPortal,
}: ClientCampaignMatrixProps) {
  const sortedFiltered = useMemo(
    () =>
      filterAndSortCampaignItems(items, {
        semaphore: semaphoreFilter,
        digit: digitFilter,
        responsible: responsibleFilter,
        search: searchFilter,
      }),
    [digitFilter, items, responsibleFilter, searchFilter, semaphoreFilter],
  );
  const linkGuard = getMutationGuardProps(isContingencyOffline, 'Vincular constancia a campaña');
  const launchBlocked = isContingencyOffline && userRole === 'ACCOUNTANT_WORKER';

  return (
    <section className="space-y-3">
      <CampaignMatrixFilters
        userRole={userRole}
        semaphoreFilter={semaphoreFilter}
        digitFilter={digitFilter}
        responsibleFilter={responsibleFilter}
        searchFilter={searchFilter}
        availableResponsibles={availableResponsibles}
        onChangeSemaphoreFilter={onChangeSemaphoreFilter}
        onChangeDigitFilter={onChangeDigitFilter}
        onChangeResponsibleFilter={onChangeResponsibleFilter}
        onChangeSearchFilter={onChangeSearchFilter}
      />

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table
          data-testid="campaigns-matrix-table"
          className="w-full border-collapse text-left text-xs"
        >
          <thead className="bg-slate-100 text-[11px] font-bold uppercase tracking-wide text-slate-700">
            <tr>
              <th className="sticky left-0 z-20 border-b border-r border-slate-200 bg-slate-100 px-3 py-2">
                RUC + Razón Social
              </th>
              <th className={`${thCls} text-center`}>Díg.</th>
              <th className={thCls}>Vencimiento</th>
              <th className={thCls}>Estado Semáforo</th>
              <th className={thCls}>Evidencia / Orden</th>
              <th className={`${thCls} text-right`}>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 5 }, (_, idx) => (
                <tr
                  key={idx}
                  data-testid="campaigns-loading-skeleton"
                  className="border-t border-slate-200"
                >
                  <td colSpan={6} className="px-3 py-2">
                    <div className="h-[26px] animate-pulse rounded bg-slate-200/70" />
                  </td>
                </tr>
              ))
            ) : sortedFiltered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-600">
                  Ningún contribuyente coincide con los filtros de la campaña.
                </td>
              </tr>
            ) : (
              sortedFiltered.map((item) => (
                <tr key={item.id} className="border-t border-slate-200 hover:bg-slate-50">
                  <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="tabular-fiscal font-mono text-[11px] font-semibold text-slate-700">
                        {item.ruc ?? 'SIN RUC'}
                      </span>
                      <span className="font-semibold text-slate-900">{item.razonSocial}</span>
                      {item.esPrico && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                          PRICO
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="tabular-fiscal px-2.5 py-2 text-center font-bold text-slate-800">
                    {item.ultimoDigito ?? '-'}
                  </td>
                  <td className="tabular-fiscal px-3 py-2 text-slate-700">
                    {item.dueDate ?? 'Sin fecha'}
                  </td>
                  <td className="px-3 py-2">
                    <SemaphoreBadge status={item.semaphoreStatus} compact />
                  </td>
                  <td className="px-3 py-2 text-slate-700">
                    {item.downloadRelativePath || item.downloadFileName || item.ordenNumero ? (
                      <div className="flex items-center gap-1.5">
                        <FileCheck2
                          className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                          strokeWidth={1.75}
                        />
                        <span className="tabular-fiscal max-w-[200px] truncate text-[11px]">
                          {item.downloadRelativePath ?? item.downloadFileName ?? 'Cerrado manual'}
                        </span>
                        {item.ordenNumero && (
                          <span className="tabular-fiscal rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold">
                            #{item.ordenNumero}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500">Sin constancia</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center justify-end gap-1.5">
                      {onLaunchPortal && (
                        <button
                          type="button"
                          disabled={launchBlocked}
                          title={launchBlocked ? OFFLINE_READONLY_TOOLTIP : 'Abrir portal'}
                          onClick={() => onLaunchPortal(item)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                          <span>Lanzar</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="campaign-link-evidence-btn"
                        disabled={linkGuard.disabled}
                        title={linkGuard.title}
                        onClick={() => onOpenLinkEvidence(item)}
                        className="inline-flex items-center gap-1 rounded border border-brand-border bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand-text hover:bg-brand-soft-hover disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Link2 className="h-3 w-3" strokeWidth={1.75} />
                        <span>Vincular Constancia</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
