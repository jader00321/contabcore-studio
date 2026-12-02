import { useMemo, useState, type KeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, RotateCcw } from 'lucide-react';
import type { ClientLifecycleStatus, OfficialPortalCode, UserRole } from '@contabcore/shared';
import { getDefaultPortalForClient, type BoardClientItem } from '../../hooks/useWorkspaceStore';
import {
  formatClientStatusLabel,
  formatPlameModeLabel,
  formatTaxRegimeLabel,
} from '../../services/ui-labels';
import { getClientRowTestId, getLifecycleBadgeClass } from './board-filters';
import { ClientRowActions } from './ClientRowActions';
import { DynamicTableBulkBar, type AssignableUserOption } from './DynamicTableBulkBar';

type SortField =
  'ultimoDigito' | 'ruc' | 'razonSocial' | 'regimen' | 'lifecycleStatus' | 'assignedUserName';

export interface DynamicClientsTableProps {
  clients: readonly BoardClientItem[];
  userRole: UserRole;
  isContingencyOffline: boolean;
  showDniColumn: boolean;
  assignableUsers?: readonly AssignableUserOption[];
  availableTags?: readonly string[];
  bulkBusy?: boolean;
  bulkError?: string | null;
  onLaunchPortal: (
    client: BoardClientItem,
    portalCode: OfficialPortalCode,
    dualChoice?: 'RNP_OSCE' | 'SENCICO',
  ) => void;
  onOpenClient360: (client: BoardClientItem) => void;
  onReportRejectedKey: (client: BoardClientItem) => void;
  onAssignRuc?: (client: BoardClientItem) => void;
  onBulkAssign?: (clientIds: string[], userId: string) => Promise<boolean>;
  onBulkLifecycle?: (
    clientIds: string[],
    payload: { newStatus: ClientLifecycleStatus; posibleRetorno: boolean; reason: string },
  ) => Promise<boolean>;
  onBulkAddTag?: (clientIds: string[], tagName: string) => Promise<boolean>;
}

/** Vista Tabla Dinamica plana ordenable con columnas clave y seleccion multiple para Admins. */
export function DynamicClientsTable({
  clients,
  userRole,
  isContingencyOffline,
  showDniColumn,
  assignableUsers = [],
  availableTags = [],
  bulkBusy = false,
  bulkError = null,
  onLaunchPortal,
  onOpenClient360,
  onReportRejectedKey,
  onAssignRuc,
  onBulkAssign,
  onBulkLifecycle,
  onBulkAddTag,
}: DynamicClientsTableProps) {
  const [sortField, setSortField] = useState<SortField>('ultimoDigito');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());

  const canMultiSelect = userRole === 'SUPERADMIN' || userRole === 'OPERATIONAL_ADMIN';
  const visibleIdsSet = useMemo(() => new Set(clients.map((c) => c.id)), [clients]);
  const activeSelectedIds = useMemo(
    () => Array.from(selectedIds).filter((id) => visibleIdsSet.has(id)),
    [selectedIds, visibleIdsSet],
  );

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
              : sortField === 'lifecycleStatus'
                ? a.lifecycleStatus.localeCompare(b.lifecycleStatus)
                : sortField === 'assignedUserName'
                  ? (a.assignedUserName ?? '').localeCompare(b.assignedUserName ?? '')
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
      if (client.ruc && !(isContingencyOffline && userRole === 'ACCOUNTANT_WORKER')) {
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
      {canMultiSelect && activeSelectedIds.length > 0 && (
        <DynamicTableBulkBar
          selectedCount={activeSelectedIds.length}
          userRole={userRole}
          isContingencyOffline={isContingencyOffline}
          assignableUsers={assignableUsers}
          availableTags={availableTags}
          busy={bulkBusy}
          errorMessage={bulkError}
          onClearSelection={() => setSelectedIds(new Set())}
          onAssignResponsible={async (userId) => {
            if (await onBulkAssign?.(activeSelectedIds, userId)) setSelectedIds(new Set());
          }}
          onChangeLifecycle={async (payload) => {
            if (await onBulkLifecycle?.(activeSelectedIds, payload)) setSelectedIds(new Set());
          }}
          onAddTag={async (tagName) => {
            if (await onBulkAddTag?.(activeSelectedIds, tagName)) setSelectedIds(new Set());
          }}
        />
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-slate-100 text-[11px] font-bold uppercase text-slate-700">
            <tr>
              {canMultiSelect && (
                <th className="w-8 px-2 py-2">
                  <input
                    type="checkbox"
                    aria-label="Seleccionar todos"
                    checked={
                      sortedClients.length > 0 && activeSelectedIds.length === sortedClients.length
                    }
                    onChange={() =>
                      setSelectedIds(
                        activeSelectedIds.length === sortedClients.length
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
              <th className="px-2 py-2">{renderSortButton('lifecycleStatus', 'Estado')}</th>
              <th className="px-2 py-2">PLAME / SIRE</th>
              <th className="px-2 py-2">{renderSortButton('assignedUserName', 'Responsable')}</th>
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
                  if (client.ruc && !(isContingencyOffline && userRole === 'ACCOUNTANT_WORKER')) {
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
                  {client.ruc ?? (
                    <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                      SIN RUC
                    </span>
                  )}
                </td>
                {showDniColumn && (
                  <td className="tabular-fiscal px-2 text-slate-700">
                    {client.dniTitular ?? <span className="text-slate-400">—</span>}
                  </td>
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
                  <span
                    className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getLifecycleBadgeClass(client.lifecycleStatus)}`}
                  >
                    {formatClientStatusLabel(client.lifecycleStatus)}
                  </span>
                </td>
                <td className="px-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {client.plameMode !== 'NO' && (
                      <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800">
                        {formatPlameModeLabel(client.plameMode)}
                      </span>
                    )}
                    {client.sireAfecto && (
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                        SIRE
                      </span>
                    )}
                    {client.plameMode === 'NO' && !client.sireAfecto && (
                      <span className="text-slate-400">—</span>
                    )}
                  </div>
                </td>
                <td className="px-2 text-slate-700">
                  {client.assignedUserName ?? <span className="text-slate-400">Sin asignar</span>}
                </td>
                <td className="px-2">
                  <ClientRowActions
                    client={client}
                    userRole={userRole}
                    isContingencyOffline={isContingencyOffline}
                    onLaunchPortal={onLaunchPortal}
                    onOpenClient360={onOpenClient360}
                    onReportRejectedKey={onReportRejectedKey}
                    onAssignRuc={onAssignRuc}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
