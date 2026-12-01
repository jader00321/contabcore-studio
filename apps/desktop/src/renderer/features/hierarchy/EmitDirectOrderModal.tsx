import { useMemo, useState, type FormEvent } from 'react';
import { Megaphone, X } from 'lucide-react';
import {
  DIRECT_ORDER_PRIORITIES,
  type CreateDirectOrderRequest,
  type DirectOrderPriority,
} from '@contabcore/shared';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';
import { getMutationGuardProps } from '../../services/contingency-guard';
import type { HierarchyUserSummaryDto } from '../../services/hierarchy-types';
import { formatUserRoleLabel } from '../../services/ui-labels';

const PRIORITY_LABELS: Record<DirectOrderPriority, string> = {
  CRITICA: 'Crítica',
  URGENTE: 'Urgente',
  NORMAL: 'Normal',
};

export interface EmitDirectOrderModalProps {
  clients: readonly BoardClientItem[];
  users: readonly HierarchyUserSummaryDto[];
  busy: boolean;
  isContingencyOffline: boolean;
  onConfirm: (input: CreateDirectOrderRequest) => Promise<void>;
  onCancel: () => void;
}

/** Modal exclusivo SUPERADMIN bajo OverlayOcclusionProvider para emitir Orden Directa prioritaria. */
export function EmitDirectOrderModal({
  clients,
  users,
  busy,
  isContingencyOffline,
  onConfirm,
  onCancel,
}: EmitDirectOrderModalProps) {
  const recipients = useMemo(
    () => users.filter((u) => u.isActive && u.role !== 'TECH_SUPPORT'),
    [users],
  );
  const [assignedTo, setAssignedTo] = useState(recipients[0]?.id ?? '');
  const [clientId, setClientId] = useState(clients[0]?.id ?? '');
  const [priority, setPriority] = useState<DirectOrderPriority>('URGENTE');
  const [dueAt, setDueAt] = useState('');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const guard = getMutationGuardProps(isContingencyOffline);

  const activeAssignee = assignedTo || recipients[0]?.id || '';
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!activeAssignee || title.trim().length < 3 || instructions.trim().length < 5) return;
    void onConfirm({
      assignedTo: activeAssignee,
      clientId: clientId || null,
      priority,
      dueAt: dueAt.trim() || null,
      title: title.trim(),
      instructions: instructions.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
      <form
        role="dialog"
        aria-modal="true"
        data-testid="hierarchy-emit-order-modal"
        onSubmit={handleSubmit}
        className="w-full max-w-lg space-y-3 rounded-xl border border-slate-300 bg-white p-5 text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
            <Megaphone className="h-4 w-4 text-brand" strokeWidth={1.75} />
            Emitir Orden Directa del Jefe
          </span>
          <button
            type="button"
            aria-label="Cerrar emitir orden"
            onClick={onCancel}
            className="rounded p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="block font-medium text-slate-700">
            Destinatario
            <select
              data-testid="emit-order-assignee-select"
              value={activeAssignee}
              onChange={(e) => setAssignedTo(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
            >
              {recipients.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({formatUserRoleLabel(u.role)})
                </option>
              ))}
            </select>
          </label>

          <label className="block font-medium text-slate-700">
            Prioridad
            <select
              data-testid="emit-order-priority-select"
              value={priority}
              onChange={(e) => setPriority(e.target.value as DirectOrderPriority)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
            >
              {DIRECT_ORDER_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </option>
              ))}
            </select>
          </label>

          <label className="block font-medium text-slate-700">
            Empresa vinculada (opcional)
            <select
              data-testid="emit-order-client-select"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
            >
              <option value="">-- Orden operativa general --</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.ruc ?? 'SIN RUC'} · {c.razonSocial}
                </option>
              ))}
            </select>
          </label>

          <label className="block font-medium text-slate-700">
            Fecha / Hora límite (opcional)
            <input
              type="text"
              data-testid="emit-order-due-input"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              placeholder="2026-12-05T18:00:00-05:00"
              className="tabular-fiscal mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5"
            />
          </label>
        </div>

        <label className="block font-medium text-slate-700">
          Título de la Orden
          <input
            type="text"
            required
            data-testid="emit-order-title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Presentar rectificatoria PDT 621"
            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5"
          />
        </label>

        <label className="block font-medium text-slate-700">
          Instrucciones específicas
          <textarea
            rows={3}
            required
            data-testid="emit-order-instructions-input"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Indique acción requerida y constancia esperada de cierre..."
            className="mt-1 w-full rounded-md border border-slate-300 p-2"
          />
        </label>

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700"
          >
            Cancelar
          </button>
          <button
            type="submit"
            data-testid="hierarchy-emit-order-submit-btn"
            disabled={
              guard.disabled ||
              busy ||
              !activeAssignee ||
              title.trim().length < 3 ||
              instructions.trim().length < 5
            }
            title={guard.title}
            className="rounded-lg bg-brand px-3.5 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {busy ? 'Emitiendo...' : 'Emitir Orden Directa'}
          </button>
        </div>
      </form>
    </div>
  );
}
