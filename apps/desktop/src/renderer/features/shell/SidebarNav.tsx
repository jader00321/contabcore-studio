import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { UserRole } from '@contabcore/shared';
import type { AppRouteId } from '../../hooks/useAuthSessionStore';
import { getVisibleNavItemsForRole } from './role-navigation';

export interface SidebarNavProps {
  userRole: UserRole;
  activeRoute: AppRouteId;
  collapsed: boolean;
  hasImportDraft?: boolean;
  onSelectRoute: (route: AppRouteId) => void;
  onToggleCollapse: () => void;
}

/** Barra lateral colapsable (64px / 228px) filtrada estrictamente por rol (DOC-05 §3.2). */
export function SidebarNav({
  userRole,
  activeRoute,
  collapsed,
  hasImportDraft = false,
  onSelectRoute,
  onToggleCollapse,
}: SidebarNavProps) {
  const visibleItems = getVisibleNavItemsForRole(userRole);

  return (
    <aside
      data-testid="shell-sidebar-nav"
      className={`flex h-full min-h-0 shrink-0 flex-col justify-between overflow-hidden border-r border-slate-300 bg-slate-100 transition-all duration-150 ${
        collapsed ? 'w-[64px]' : 'w-[228px]'
      }`}
    >
      <nav
        aria-label="Navegación Principal"
        className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2"
      >
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          const draftActive = item.id === 'importer' && hasImportDraft;
          const tooltipText = collapsed
            ? draftActive
              ? `${item.label} — Importación en curso — ${item.description}`
              : `${item.label} — ${item.description}`
            : draftActive
              ? `${item.description} (Importación en curso)`
              : item.description;
          const accessibleLabel = collapsed
            ? draftActive
              ? `${item.label} — Importación en curso — ${item.description}`
              : `${item.label} — ${item.description}`
            : draftActive
              ? `${item.label} (Importación en curso)`
              : item.label;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`sidebar-nav-${item.id}`}
              title={tooltipText}
              aria-label={accessibleLabel}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectRoute(item.id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                isActive
                  ? 'bg-brand text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              <span className="relative shrink-0">
                <Icon className="h-4 w-4" strokeWidth={1.75} />
                {draftActive && collapsed && (
                  <span
                    data-testid="sidebar-importer-draft-dot"
                    aria-hidden="true"
                    className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-amber-500 ring-1 ring-white"
                  />
                )}
              </span>
              {!collapsed && <span className="truncate">{item.label}</span>}
              {!collapsed && draftActive && (
                <span
                  data-testid="sidebar-importer-draft-badge"
                  className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    isActive ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  En curso
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-slate-300 p-2">
        <button
          type="button"
          data-testid="sidebar-toggle-btn"
          onClick={onToggleCollapse}
          title={collapsed ? 'Expandir barra lateral (Ctrl+B)' : 'Colapsar barra lateral (Ctrl+B)'}
          aria-label={
            collapsed ? 'Expandir barra lateral (Ctrl+B)' : 'Colapsar barra lateral (Ctrl+B)'
          }
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <>
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
              <span>Colapsar (Ctrl+B)</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
