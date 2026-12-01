import { useMemo, useState, type KeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, RotateCcw } from 'lucide-react';
import type { OfficialPortalCode, UserRole } from '@contabcore/shared';
import { getDefaultPortalForClient, type BoardClientItem } from '../../hooks/useWorkspaceStore';
import { formatTaxRegimeLabel } from '../../services/ui-labels';
import { getClientRowTestId } from './board-filters';
import { ClientRowActions } from './ClientRowActions';

type SortField = 'ultimoDigito' | 'ruc' | 'razonSocial' | 'regimen';

export interface DynamicClientsTableProps {
  clients: readonly BoardClientItem[];
  userRole: UserRole;
  isContingencyOffline: boolean;
  showDniColumn: boolean;
  onLaunchPortal: (
    client: BoardClientItem,
    portalCode: OfficialPortalCode,
    dualChoice?: 'RNP_OSCE' | 'SENCICO',
  ) => void;
  onOpenClient360: (client: BoardClientItem) => void;
  onReportRejectedKey: (client: BoardClientItem) => void;
}

/** Vista Tabla Dinamica plana ordenable con seleccion multiple exclusiva de SUPERADMIN/OPERATIONAL_ADMIN. */
export function DynamicClientsTable({
  clients,
  userRole,
  isContingencyOffline,
  showDniColumn,
  onLaunchPortal,
  onOpenClient360,
  onReportRejectedKey,
}: DynamicClientsTableProps) {
  const [sortField, setSortField] = useState<SortField>('ultimoDigito');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());

  const canMultiSelect = userRole === 'SUPERADMIN' || userRole === 'OPERATIONAL_ADMIN';

  const sortedClients = useMemo(() => {
    const copy = [...clients];
    copy.sort((a, b) => {
      const cmp =
        sortField === 'ultimoDigito'
          ? (a.ultimoDigito ?? 99) - (b.ultimoDigito ?? 99)
          : sortField === 'ruc'
            ? (a.ruc ?? '').localeCompare(b.ruc ?? '')
            : sortField === 'regimen'
              ? a.regimen.localeCompare(b.regimen)
              : a.razonSocial.localeCompare(b.razonSocial);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [clients, sortDir, sortField]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir((p) => (p === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const toggleSelect = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleKeyDown = (e: KeyboardEvent<HTMLTableRowElement>, client: BoardClientItem) => {
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      onOpenClient360(client);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!(isContingencyOffline && userRole === 'ACCOUNTANT_WORKER')) {
        onLaunchPortal(client, getDefaultPortalForClient(client.regimen));
      }
    }
  };

  const renderSortButton = (field: SortField, label: string) => (
    <button
      type="button"
      onClick={() => toggleSort(field)}
      className="inline-flex items-center gap-1"
    >
      <span>{label}</span>
      {sortField !== field ? (
        <ArrowUpDown className="h-3 w-3 text-slate-400" />
      ) : sortDir === 'asc' ? (
        <ArrowUp className="h-3 w-3 text-brand" />
      ) : (
        <ArrowDown className="h-3 w-3 text-brand" />
      )}
    </button>
  );

  return (
    <div
      data-testid="board-dynamic-table"
      className="overflow-hidden rounded-lg border border-slate-300 bg-white"
    >
      {canMultiSelect && selectedIds.size > 0 && (
        <div className="flex items-center justify-between border-b border-brand-border bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-text">
          <span>{selectedIds.size} contribuyentes seleccionados</span>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="rounded border border-brand-border bg-white px-2 py-0.5 text-[11px]"
          >
            Deseleccionar
          </button>
        </div>
      )}

      <table className="w-full border-collapse text-left text-xs">
        <thead className="bg-slate-100 text-[11px] font-bold uppercase text-slate-700">
          <tr>
            {canMultiSelect && (
              <th className="w-8 px-2 py-2">
                <input
                  type="checkbox"
                  aria-label="Seleccionar todos"
                  checked={sortedClients.length > 0 && selectedIds.size === sortedClients.length}
                  onChange={() =>
                    setSelectedIds(
                      selectedIds.size === sortedClients.length
                        ? new Set()
                        : new Set(sortedClients.map((c) => c.id)),
                    )
                  }
                  className="h-3.5 w-3.5 rounded border-slate-400"
                />
              </th>
            )}
            <th className="px-2 py-2">{renderSortButton('ultimoDigito', 'Díg')}</th>
            <th className="px-2 py-2">{renderSortButton('ruc', 'RUC')}</th>
            {showDniColumn && <th className="px-2 py-2">DNI Titular</th>}
            <th className="px-2 py-2">
              {renderSortButton('razonSocial', 'Razón Social / Etiquetas')}
            </th>
            <th className="px-2 py-2">{renderSortButton('regimen', 'Régimen')}</th>
            <th className="px-2 py-2 text-right">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {sortedClients.map((client) => (
            <tr
              key={client.id}
              tabIndex={0}
              data-testid={getClientRowTestId(client)}
              onDoubleClick={() => {
                if (!(isContingencyOffline && userRole === 'ACCOUNTANT_WORKER')) {
                  onLaunchPortal(client, getDefaultPortalForClient(client.regimen));
                }
              }}
              onKeyDown={(e) => handleKeyDown(e, client)}
              className="cc-row-compact border-t border-slate-200 hover:bg-brand-soft focus:bg-brand-soft focus:outline-none"
            >
              {canMultiSelect && (
                <td className="px-2" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    aria-label={`Seleccionar ${client.razonSocial}`}
                    checked={selectedIds.has(client.id)}
                    onChange={() => toggleSelect(client.id)}
                    className="h-3.5 w-3.5 rounded border-slate-400"
                  />
                </td>
              )}
              <td className="tabular-fiscal px-2 font-bold text-slate-700">
                {client.ultimoDigito ?? '-'}
              </td>
              <td className="tabular-fiscal px-2 font-semibold text-slate-900">
                {client.ruc ?? 'SIN RUC'}
              </td>
              {showDniColumn && (
                <td className="tabular-fiscal px-2 text-slate-700">{client.dniTitular ?? '---'}</td>
              )}
              <td className="px-2">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-semibold text-slate-900">
                    {client.razonSocial}
                  </span>
                  {client.posibleRetorno && (
                    <span className="inline-flex items-center gap-0.5 rounded border border-dashed border-amber-500 bg-amber-50 px-1 py-0.5 text-[10px] font-semibold text-amber-900">
                      <RotateCcw className="h-2.5 w-2.5" /> Retorno
                    </span>
                  )}
                  {client.tags.map((t) => (
                    <span
                      key={t}
                      className="rounded border border-brand-border bg-brand-soft px-1 py-0.5 text-[10px] font-semibold text-brand-text"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </td>
              <td className="px-2 font-semibold text-slate-800">
                {formatTaxRegimeLabel(client.regimen)}
              </td>
              <td className="px-2">
                <ClientRowActions
                  client={client}
                  userRole={userRole}
                  isContingencyOffline={isContingencyOffline}
                  onLaunchPortal={onLaunchPortal}
                  onOpenClient360={onOpenClient360}
                  onReportRejectedKey={onReportRejectedKey}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
