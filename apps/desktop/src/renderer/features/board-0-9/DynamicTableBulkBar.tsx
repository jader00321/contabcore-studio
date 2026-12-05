import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Tag, UserCheck, X } from 'lucide-react';
import type { ClientLifecycleStatus, UserRole } from '@contabcore/shared';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import { formatUserRoleLabel } from '../../services/ui-labels';

export interface AssignableUserOption {
  id: string;
  fullName: string;
  role?: string;
}

export interface DynamicTableBulkBarProps {
  selectedCount: number;
  userRole: UserRole;
  isContingencyOffline: boolean;
  assignableUsers: readonly AssignableUserOption[];
  availableTags: readonly string[];
  busy: boolean;
  errorMessage: string | null;
  onAssignResponsible: (userId: string) => Promise<void>;
  onChangeLifecycle: (payload: {
    newStatus: ClientLifecycleStatus;
    posibleRetorno: boolean;
    reason: string;
  }) => Promise<void>;
  onAddTag: (tagName: string) => Promise<void>;
  onClearSelection: () => void;
}

/** Barra contextual de acciones masivas en Tabla Dinamica para SUPERADMIN y OPERATIONAL_ADMIN. */
export function DynamicTableBulkBar({
  selectedCount,
  userRole,
  isContingencyOffline,
  assignableUsers,
  availableTags,
  busy,
  errorMessage,
  onAssignResponsible,
  onChangeLifecycle,
  onAddTag,
  onClearSelection,
}: DynamicTableBulkBarProps) {
  const [selectedUserId, setSelectedUserId] = useState(assignableUsers[0]?.id ?? '');
  const [targetStatus, setTargetStatus] = useState<ClientLifecycleStatus>('SUSPENDIDO_TEMPORAL');
  const [posibleRetorno, setPosibleRetorno] = useState(false);
  const [reason, setReason] = useState('');
  const [tagName, setTagName] = useState('');

  useEffect(() => {
    if (!selectedUserId && assignableUsers.length > 0) {
      setSelectedUserId(assignableUsers[0]!.id);
    }
  }, [assignableUsers, selectedUserId]);

  const isSuperadmin = userRole === 'SUPERADMIN';
  const guardTitle = isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined;
  const actionsDisabled = isContingencyOffline || busy;
  const canApplyStatus =
    !actionsDisabled &&
    reason.trim().length >= 3 &&
    (isSuperadmin || (targetStatus !== 'BAJA_DEFINITIVA' && targetStatus !== 'BAJA_OFICIO'));

  return (
    <div
      data-testid="dynamic-bulk-bar"
      className="sticky bottom-4 z-20 mx-3 my-3 space-y-2 rounded-lg border border-brand-border bg-brand-soft px-3 py-2 text-xs text-brand-text shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold">
          {selectedCount}{' '}
          {selectedCount === 1 ? 'contribuyente seleccionado' : 'contribuyentes seleccionados'}
        </span>
        <button
          type="button"
          data-testid="bulk-clear-selection-btn"
          onClick={onClearSelection}
          className="inline-flex items-center gap-1 rounded border border-brand-border bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
        >
          <X className="h-3 w-3" /> Deseleccionar
        </button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          data-testid="bulk-action-error"
          className="flex items-center gap-1.5 rounded border border-red-300 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-900"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Seleccionar responsable masivo"
            data-testid="bulk-assign-responsible-select"
            disabled={actionsDisabled}
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
          >
            {assignableUsers.length === 0 ? (
              <option value="">Sin usuarios activos</option>
            ) : (
              assignableUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                  {u.role ? ` (${formatUserRoleLabel(u.role)})` : ''}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            data-testid="bulk-assign-responsible-btn"
            disabled={actionsDisabled || !selectedUserId}
            title={guardTitle}
            onClick={() => void onAssignResponsible(selectedUserId)}
            className="inline-flex items-center gap-1 rounded bg-brand px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <UserCheck className="h-3.5 w-3.5" />
            <span>Asignar responsable</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-l border-brand-border/50 pl-3">
          <select
            aria-label="Seleccionar estado masivo"
            data-testid="bulk-lifecycle-status-select"
            disabled={actionsDisabled}
            value={targetStatus}
            onChange={(e) => {
              const next = e.target.value as ClientLifecycleStatus;
              setTargetStatus(next);
              if (next !== 'SUSPENDIDO_TEMPORAL') setPosibleRetorno(false);
            }}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
          >
            <option value="ACTIVO">Activo</option>
            <option value="SUSPENDIDO_TEMPORAL">Suspendido Temporal</option>
            <option value="BAJA_DEFINITIVA" disabled={!isSuperadmin}>
              {isSuperadmin ? 'Baja Definitiva' : 'Baja Definitiva (Solo Jefe del Estudio)'}
            </option>
            <option value="BAJA_OFICIO" disabled={!isSuperadmin}>
              {isSuperadmin ? 'Baja de Oficio' : 'Baja de Oficio (Solo Jefe del Estudio)'}
            </option>
          </select>
          {targetStatus === 'SUSPENDIDO_TEMPORAL' && (
            <label className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-800">
              <input
                type="checkbox"
                data-testid="bulk-lifecycle-retorno-checkbox"
                disabled={actionsDisabled}
                checked={posibleRetorno}
                onChange={(e) => setPosibleRetorno(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-400"
              />
              <span>Posible retorno</span>
            </label>
          )}
          <input
            type="text"
            data-testid="bulk-lifecycle-reason-input"
            disabled={actionsDisabled}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Motivo del cambio (mín. 3 car.)"
            className="w-44 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
          />
          <button
            type="button"
            data-testid="bulk-lifecycle-apply-btn"
            disabled={!canApplyStatus}
            title={guardTitle}
            onClick={() =>
              void onChangeLifecycle({
                newStatus: targetStatus,
                posibleRetorno,
                reason: reason.trim(),
              }).then(() => setReason(''))
            }
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Cambiar estado</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-l border-brand-border/50 pl-3">
          <input
            type="text"
            data-testid="bulk-tag-input"
            list="bulk-board-tags-list"
            disabled={actionsDisabled}
            value={tagName}
            onChange={(e) => setTagName(e.target.value)}
            placeholder="Etiqueta (ej. OMNILIFE)"
            className="w-36 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
          />
          <datalist id="bulk-board-tags-list">
            {availableTags.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <button
            type="button"
            data-testid="bulk-tag-apply-btn"
            disabled={actionsDisabled || tagName.trim().length === 0}
            title={guardTitle}
            onClick={() =>
              void onAddTag(tagName.trim()).then(() => {
                setTagName('');
              })
            }
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Tag className="h-3.5 w-3.5" />
            <span>Agregar etiqueta</span>
          </button>
        </div>
      </div>
    </div>
  );
}
