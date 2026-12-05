import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Building2, CornerDownLeft, Search, X } from 'lucide-react';
import type { UserRole } from '@contabcore/shared';
import { useBackdropClose } from '../../components/useBackdropClose';
import type { AppRouteId, QuickSearchClientItem } from '../../hooks/useAuthSessionStore';
import { getVisibleNavItemsForRole } from './role-navigation';

export interface OmniSearchModalProps {
  open: boolean;
  userRole: UserRole;
  clients: QuickSearchClientItem[];
  onClose: () => void;
  onSelectRoute: (route: AppRouteId) => void;
  onSelectClientPortal: (client: QuickSearchClientItem) => void;
  onSelectClient360: (client: QuickSearchClientItem) => void;
}

type SearchResultEntry =
  | { kind: 'client'; key: string; client: QuickSearchClientItem }
  | { kind: 'route'; key: string; routeId: AppRouteId; label: string; description: string };

/** Buscador Universal Ctrl+K con Z-Order Guard para saltar a clientes o rutas autorizadas. */
export function OmniSearchModal({
  open,
  userRole,
  clients,
  onClose,
  onSelectRoute,
  onSelectClientPortal,
  onSelectClient360,
}: OmniSearchModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const backdropProps = useBackdropClose(onClose);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const results = useMemo<SearchResultEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const matchedClients: SearchResultEntry[] = clients
      .filter((c) => {
        if (!q) return true;
        return (
          c.razonSocial.toLowerCase().includes(q) ||
          (c.ruc ?? '').includes(q) ||
          (c.dniTitular ?? '').includes(q)
        );
      })
      .slice(0, 6)
      .map((client) => ({ kind: 'client', key: `c:${client.id}`, client }));

    const matchedRoutes: SearchResultEntry[] = getVisibleNavItemsForRole(userRole)
      .filter((item) => {
        if (!q) return true;
        return item.label.toLowerCase().includes(q) || item.description.toLowerCase().includes(q);
      })
      .map((item) => ({
        kind: 'route',
        key: `r:${item.id}`,
        routeId: item.id,
        label: item.label,
        description: item.description,
      }));

    return [...matchedClients, ...matchedRoutes];
  }, [clients, query, userRole]);

  if (!open) return null;

  const activateEntry = (entry: SearchResultEntry | undefined, shiftKey: boolean) => {
    if (!entry) return;
    if (entry.kind === 'client') {
      if (shiftKey) {
        onSelectClient360(entry.client);
      } else {
        onSelectClientPortal(entry.client);
      }
    } else {
      onSelectRoute(entry.routeId);
    }
    onClose();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (results.length === 0 ? 0 : (prev + 1) % results.length));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        results.length === 0 ? 0 : (prev - 1 + results.length) % results.length,
      );
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      activateEntry(results[selectedIndex], e.shiftKey);
    }
  };

  return createPortal(
    <div
      {...backdropProps}
      data-testid="omni-search-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onKeyDown={handleKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buscador Universal Omni-Search"
        data-testid="omni-search-modal"
        className="animate-modal-enter w-full max-w-[640px] rounded-xl border border-slate-300 bg-white shadow-xl"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
          <Search className="h-4 w-4 text-slate-500" strokeWidth={1.75} />
          <input
            ref={inputRef}
            type="text"
            data-testid="omni-search-input"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Buscar empresa por RUC, Razón Social, DNI o ir a módulo..."
            className="w-full text-sm text-slate-900 focus:outline-none"
          />
          <button type="button" onClick={onClose} aria-label="Cerrar buscador">
            <X className="h-4 w-4 text-slate-500" />
          </button>
        </div>

        <ul className="max-h-72 overflow-y-auto p-2">
          {results.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-slate-500">
              No se encontraron coincidencias para "{query}".
            </li>
          ) : (
            results.map((entry, idx) => (
              <li key={entry.key}>
                <button
                  type="button"
                  onClick={() => activateEntry(entry, false)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs ${
                    idx === selectedIndex
                      ? 'bg-brand-soft text-brand-text ring-2 ring-brand'
                      : 'text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {entry.kind === 'client' ? (
                    <span className="flex items-center gap-2 truncate">
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-brand" strokeWidth={1.75} />
                      <span className="tabular-fiscal font-semibold">
                        {entry.client.ruc ?? entry.client.dniTitular ?? 'SIN RUC'}
                      </span>
                      <span className="truncate">{entry.client.razonSocial}</span>
                    </span>
                  ) : (
                    <span className="flex flex-col">
                      <span className="font-semibold">{entry.label}</span>
                      <span className="text-[11px] text-slate-600">{entry.description}</span>
                    </span>
                  )}
                  <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              </li>
            ))
          )}
        </ul>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-600">
          <span>Enter: Abrir Portal / Módulo · Shift+Enter: Ficha 360</span>
          <span>Esc: Cerrar</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
