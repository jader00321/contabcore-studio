import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { UserRole } from '@contabcore/shared';
import type { AppRouteId } from '../../hooks/useAuthSessionStore';
import { getVisibleNavItemsForRole } from './role-navigation';

export interface SidebarNavProps {
  userRole: UserRole;
  activeRoute: AppRouteId;
  collapsed: boolean;
  onSelectRoute: (route: AppRouteId) => void;
  onToggleCollapse: () => void;
}

/** Barra lateral colapsable (64px / 228px) filtrada estrictamente por rol (DOC-05 §3.2). */
export function SidebarNav({
  userRole,
  activeRoute,
  collapsed,
  onSelectRoute,
  onToggleCollapse,
}: SidebarNavProps) {
  const visibleItems = getVisibleNavItemsForRole(userRole);

  return (
    <aside
      data-testid="shell-sidebar-nav"
      className={`flex shrink-0 flex-col justify-between border-r border-slate-300 bg-slate-100 transition-all duration-150 ${
        collapsed ? 'w-[64px]' : 'w-[228px]'
      }`}
    >
      <nav aria-label="Navegacion Principal" className="space-y-1 p-2">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`sidebar-nav-${item.id}`}
              title={item.label}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectRoute(item.id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                isActive
                  ? 'bg-blue-800 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-300 p-2">
        <button
          type="button"
          data-testid="sidebar-toggle-btn"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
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
