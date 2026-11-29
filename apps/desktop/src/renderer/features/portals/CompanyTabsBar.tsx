import { AlertTriangle, Moon, Plus, X } from 'lucide-react';
import type { PortalSessionTab } from '../../hooks/useWorkspaceStore';

export interface CompanyTabsBarProps {
  tabs: readonly PortalSessionTab[];
  activeTabId: string | null;
  memoryLimitWarning: boolean;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onOpenRucModal: () => void;
  onHibernateIdleTabs: () => void;
}

/** Barra de pestanas paralelas (40 px) con indicador Moon en hibernadas y aviso > 8 pestanas. */
export function CompanyTabsBar({
  tabs,
  activeTabId,
  memoryLimitWarning,
  onSelectTab,
  onCloseTab,
  onOpenRucModal,
  onHibernateIdleTabs,
}: CompanyTabsBarProps) {
  return (
    <div className="space-y-1">
      <div
        data-testid="portal-tabs-strip"
        role="tablist"
        aria-label="Pestanas Multi-Sesion"
        className="flex min-h-[40px] items-center justify-between gap-2 border-b border-slate-300 bg-slate-100 px-2 py-1"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {tabs.map((tab, idx) => {
            const active = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={active}
                data-testid={`portal-tab-${tab.id}`}
                className={`group flex max-w-[230px] shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-blue-700 bg-white text-blue-950 shadow-sm'
                    : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  title={`${tab.razonSocial} (${tab.portalCode}) - Ctrl+${idx < 8 ? idx + 1 : 9}`}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  <span className="tabular-fiscal rounded bg-slate-200 px-1 py-0.5 text-[10px] font-bold text-slate-800">
                    [{tab.ultimoDigito ?? '-'}]
                  </span>
                  {tab.isHibernated && (
                    <Moon
                      data-testid={`portal-tab-hibernated-${tab.id}`}
                      aria-label="Pestana hibernada"
                      className="h-3.5 w-3.5 shrink-0 text-indigo-700"
                      strokeWidth={1.75}
                    />
                  )}
                  <span className="truncate">{tab.razonSocial}</span>
                </button>
                <button
                  type="button"
                  data-testid={`portal-tab-close-${tab.id}`}
                  aria-label={`Cerrar pestana ${tab.razonSocial}`}
                  onClick={() => onCloseTab(tab.id)}
                  className="rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                >
                  <X className="h-3 w-3" strokeWidth={1.75} />
                </button>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          data-testid="portal-open-ruc-btn"
          onClick={onOpenRucModal}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <Plus className="h-3.5 w-3.5 text-blue-800" strokeWidth={1.75} />
          <span>Abrir RUC</span>
          <kbd className="rounded border border-slate-200 bg-slate-50 px-1 font-mono text-[10px]">
            Ctrl+K
          </kbd>
        </button>
      </div>

      {memoryLimitWarning && (
        <div
          data-testid="portal-memory-limit-warning"
          className="flex items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-950"
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" strokeWidth={1.75} />
            Mas de 8 pestanas abiertas ({tabs.length}): cierre o hiberne pestanas ociosas para
            proteger la memoria del equipo.
          </span>
          <button
            type="button"
            onClick={onHibernateIdleTabs}
            className="shrink-0 rounded border border-amber-400 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
          >
            Hibernar ociosas
          </button>
        </div>
      )}
    </div>
  );
}
