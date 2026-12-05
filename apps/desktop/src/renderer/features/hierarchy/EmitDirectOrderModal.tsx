import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Megaphone, X } from 'lucide-react';
import {
  DIRECT_ORDER_PRIORITIES,
  type CreateDirectOrderRequest,
  type DirectOrderPriority,
} from '@contabcore/shared';
import { ModalDraftFooter } from '../../components/ModalDraftFooter';
import { useBackdropClose } from '../../components/useBackdropClose';
import { useModalDraftStore } from '../../hooks/useModalDraftStore';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';
import { getMutationGuardProps } from '../../services/contingency-guard';
import type { HierarchyUserSummaryDto } from '../../services/hierarchy-types';
import { formatUserRoleLabel } from '../../services/ui-labels';
import { localDateTimeToPeruIso } from './hierarchy-helpers';

const MODAL_ID = 'emit-order';

const PRIORITY_LABELS: Record<DirectOrderPriority, string> = {
  CRITICA: 'Crítica',
  URGENTE: 'Urgente',
  NORMAL: 'Normal',
};

export interface EmitDirectOrderModalProps {
  clients: readonly BoardClientItem[];
  users: readonly HierarchyUserSummaryDto[];
  currentUserId?: string;
  busy: boolean;
  isContingencyOffline: boolean;
  onConfirm: (input: CreateDirectOrderRequest) => Promise<void>;
  onCancel: () => void;
}

/** Modal exclusivo SUPERADMIN bajo OverlayOcclusionProvider para emitir Orden Directa prioritaria. */
export function EmitDirectOrderModal({
  clients,
  users,
  currentUserId,
  busy,
  isContingencyOffline,
  onConfirm,
  onCancel,
}: EmitDirectOrderModalProps) {
  const recipients = useMemo(
    () => users.filter((u) => u.isActive && u.role !== 'TECH_SUPPORT' && u.id !== currentUserId),
    [users, currentUserId],
  );
  const defaultAssignee = recipients[0]?.id ?? '';
  const defaultClientId = clients[0]?.id ?? '';
  const initialDraft = useRef(
    useModalDraftStore.getState().getDraft<{
      assignedTo?: string;
      clientId?: string;
      priority?: DirectOrderPriority;
      dueAt?: string;
      title?: string;
      instructions?: string;
    }>(MODAL_ID),
  ).current;
  const [assignedTo, setAssignedTo] = useState(initialDraft?.assignedTo ?? defaultAssignee);
  const [clientId, setClientId] = useState(initialDraft?.clientId ?? defaultClientId);
  const [priority, setPriority] = useState<DirectOrderPriority>(
    initialDraft?.priority ?? 'URGENTE',
  );
  const [dueAt, setDueAt] = useState(initialDraft?.dueAt ?? '');
  const [dueAtError, setDueAtError] = useState<string | null>(null);
  const [title, setTitle] = useState(initialDraft?.title ?? '');
  const [instructions, setInstructions] = useState(initialDraft?.instructions ?? '');
  const guard = getMutationGuardProps(isContingencyOffline);
  const backdropProps = useBackdropClose(onCancel, !busy);

  useEffect(() => {
    useModalDraftStore.getState().markModalOpen(MODAL_ID);
    return () => useModalDraftStore.getState().markModalClosed(MODAL_ID);
  }, []);

  const syncDraft = (next: {
    assignedTo: string;
    clientId: string;
    priority: DirectOrderPriority;
    dueAt: string;
    title: string;
    instructions: string;
  }) => {
    const isClean =
      next.assignedTo === defaultAssignee &&
      next.clientId === defaultClientId &&
      next.priority === 'URGENTE' &&
      next.dueAt === '' &&
      next.title === '' &&
      next.instructions === '';
    if (isClean) {
      useModalDraftStore.getState().clearDraft(MODAL_ID);
    } else {
      useModalDraftStore.getState().saveDraft(MODAL_ID, next);
    }
  };

  const handleClearForm = () => {
    setAssignedTo(defaultAssignee);
    setClientId(defaultClientId);
    setPriority('URGENTE');
    setDueAt('');
    setDueAtError(null);
    setTitle('');
    setInstructions('');
    useModalDraftStore.getState().clearDraft(MODAL_ID);
  };

  const activeAssignee = assignedTo || recipients[0]?.id || '';
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeAssignee || title.trim().length < 3 || instructions.trim().length < 5) return;
    let convertedDueAt: string | null = null;
    if (dueAt.trim().length > 0) {
      convertedDueAt = localDateTimeToPeruIso(dueAt);
      if (!convertedDueAt) {
        setDueAtError('Ingrese fecha y hora válidas para América/Lima.');
        return;
      }
    }
    setDueAtError(null);
    try {
      await onConfirm({
        assignedTo: activeAssignee,
        clientId: clientId || null,
        priority,
        dueAt: convertedDueAt,
        title: title.trim(),
        instructions: instructions.trim(),
      });
      useModalDraftStore.getState().clearDraft(MODAL_ID);
    } catch {
      // Mantiene el borrador si falla el envio
    }
  };

  return createPortal(
    <div
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
    >
      <form
        role="dialog"
        aria-modal="true"
        data-testid="hierarchy-emit-order-modal"
        onSubmit={(e) => void handleSubmit(e)}
        className="animate-modal-enter w-full max-w-lg space-y-3 rounded-xl border border-slate-300 bg-white p-5 text-xs shadow-2xl"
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

        {recipients.length === 0 && (
          <div
            role="alert"
            data-testid="emit-order-no-recipients-alert"
            className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-amber-950"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" strokeWidth={1.75} />
            <div>
              <p className="font-bold">No hay destinatarios disponibles para asignar esta orden.</p>
              <p className="mt-0.5 text-[11px]">
                Registre primero a sus contadores o supervisores activos en{' '}
                <strong>Administración → Usuarios y Roles</strong>.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="block font-medium text-slate-700">
            Destinatario
            <select
              data-testid="emit-order-assignee-select"
              value={activeAssignee}
              disabled={recipients.length === 0}
              onChange={(e) => {
                setAssignedTo(e.target.value);
                syncDraft({
                  assignedTo: e.target.value,
                  clientId,
                  priority,
                  dueAt,
                  title,
                  instructions,
                });
              }}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 disabled:bg-slate-100 disabled:text-slate-500"
            >
              {recipients.length === 0 ? (
                <option value="">-- Sin equipo registrado --</option>
              ) : (
                recipients.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({formatUserRoleLabel(u.role)})
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="block font-medium text-slate-700">
            Prioridad
            <select
              data-testid="emit-order-priority-select"
              value={priority}
              onChange={(e) => {
                const next = e.target.value as DirectOrderPriority;
                setPriority(next);
                syncDraft({ assignedTo, clientId, priority: next, dueAt, title, instructions });
              }}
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
              onChange={(e) => {
                setClientId(e.target.value);
                syncDraft({
                  assignedTo,
                  clientId: e.target.value,
                  priority,
                  dueAt,
                  title,
                  instructions,
                });
              }}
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
            Fecha / Hora límite (Hora Perú, opcional)
            <input
              type="datetime-local"
              data-testid="emit-order-due-input"
              value={dueAt}
              onChange={(e) => {
                setDueAt(e.target.value);
                if (dueAtError) setDueAtError(null);
                syncDraft({
                  assignedTo,
                  clientId,
                  priority,
                  dueAt: e.target.value,
                  title,
                  instructions,
                });
              }}
              className="tabular-fiscal mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5"
            />
            <span className="mt-0.5 block text-[10px] font-normal text-slate-500">
              Zona horaria fija: America/Lima (UTC-5)
            </span>
            {dueAtError && (
              <span className="mt-0.5 block text-[10px] font-semibold text-red-700">
                {dueAtError}
              </span>
            )}
          </label>
        </div>

        <label className="block font-medium text-slate-700">
          Título de la Orden
          <input
            type="text"
            required
            data-testid="emit-order-title-input"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              syncDraft({
                assignedTo,
                clientId,
                priority,
                dueAt,
                title: e.target.value,
                instructions,
              });
            }}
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
            onChange={(e) => {
              setInstructions(e.target.value);
              syncDraft({
                assignedTo,
                clientId,
                priority,
                dueAt,
                title,
                instructions: e.target.value,
              });
            }}
            placeholder="Indique acción requerida y constancia esperada de cierre..."
            className="mt-1 w-full rounded-md border border-slate-300 p-2"
          />
        </label>

        <ModalDraftFooter onClear={handleClearForm} disabled={busy} />

        <div className="flex justify-end gap-2 pt-1">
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
            className="cc-btn-press rounded-lg bg-brand px-3.5 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {busy ? 'Emitiendo...' : 'Emitir Orden Directa'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
