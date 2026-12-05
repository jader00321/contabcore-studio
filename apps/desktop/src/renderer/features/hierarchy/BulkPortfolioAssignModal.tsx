import { useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Users, X } from 'lucide-react';
import { useBackdropClose } from '../../components/useBackdropClose';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { formatUserRoleLabel } from '../../services/ui-labels';
import type {
  AssignmentRoleType,
  AssignPortfolioBulkInput,
  HierarchyUserSummaryDto,
} from '../../services/hierarchy-types';
import { selectClientsForBulkAssign } from './hierarchy-helpers';

export interface BulkPortfolioAssignModalProps {
  clients: readonly BoardClientItem[];
  users: readonly HierarchyUserSummaryDto[];
  busy: boolean;
  isContingencyOffline: boolean;
  onConfirm: (input: AssignPortfolioBulkInput) => Promise<void>;
  onCancel: () => void;
}

const MODES = [
  ['TAG', 'Por Etiqueta'],
  ['DIGIT', 'Por Dígito 0-9'],
  ['MANUAL', 'Selección Manual'],
] as const;

/** Modal protegido por OverlayOcclusionProvider para Asignacion Masiva por etiqueta, digito o seleccion. */
export function BulkPortfolioAssignModal(p: BulkPortfolioAssignModalProps) {
  const eligibleUsers = useMemo(
    () => p.users.filter((u) => u.isActive && u.role !== 'TECH_SUPPORT'),
    [p.users],
  );
  const availableTags = useMemo(
    () => Array.from(new Set(p.clients.flatMap((c) => c.tags))).sort(),
    [p.clients],
  );

  const [userId, setUserId] = useState(eligibleUsers[0]?.id ?? '');
  const [assignmentRole, setAssignmentRole] = useState<AssignmentRoleType>('PRIMARY_ACCOUNTANT');
  const [mode, setMode] = useState<'TAG' | 'DIGIT' | 'MANUAL'>('TAG');
  const [tagText, setTagText] = useState(availableTags[0] ?? 'OMNILIFE');
  const [digit, setDigit] = useState(0);
  const [manualIds, setManualIds] = useState<Set<string>>(() => new Set());

  const activeUserId = userId || eligibleUsers[0]?.id || '';
  const targets = useMemo(
    () => selectClientsForBulkAssign(p.clients, mode, digit, tagText, manualIds),
    [p.clients, digit, manualIds, mode, tagText],
  );
  const guard = getMutationGuardProps(p.isContingencyOffline);
  const backdropProps = useBackdropClose(p.onCancel, !p.busy);

  const toggleManual = (id: string) =>
    setManualIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!activeUserId || targets.length === 0) return;
    void p.onConfirm({
      userId: activeUserId,
      clientIds: targets.map((t) => t.id),
      assignmentRole,
      mode,
      ...(mode === 'DIGIT' ? { digit } : {}),
      ...(mode === 'TAG' ? { tag: tagText.trim() } : {}),
    });
  };

  return createPortal(
    <div
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
    >
      <form
        role="dialog"
        aria-modal="true"
        data-testid="hierarchy-bulk-assign-modal"
        onSubmit={handleSubmit}
        className="animate-modal-enter w-full max-w-lg space-y-3 rounded-xl border border-slate-300 bg-white p-5 text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
            <Users className="h-4 w-4 text-brand" strokeWidth={1.75} />
            Asignación Masiva de Carteras
          </span>
          <button
            type="button"
            aria-label="Cerrar asignación masiva"
            onClick={p.onCancel}
            className="rounded p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block font-medium text-slate-700">
            Responsable Destino
            <select
              data-testid="bulk-assign-user-select"
              value={activeUserId}
              onChange={(e) => setUserId(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
            >
              {eligibleUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({formatUserRoleLabel(u.role)})
                </option>
              ))}
            </select>
          </label>
          <label className="block font-medium text-slate-700">
            Rol de Cartera
            <select
              value={assignmentRole}
              onChange={(e) => setAssignmentRole(e.target.value as AssignmentRoleType)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
            >
              <option value="PRIMARY_ACCOUNTANT">Contador Responsable</option>
              <option value="BACKUP_SUPPORT">Contador de Apoyo</option>
              <option value="TRUSTED_ADMIN_SCOPE">Alcance de Supervisión</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {MODES.map(([m, lbl]) => (
            <button
              key={m}
              type="button"
              data-testid={`bulk-assign-mode-${m}`}
              onClick={() => setMode(m)}
              className={`rounded-lg border px-3 py-1 font-semibold ${mode === m ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-slate-50 text-slate-800'}`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {mode === 'TAG' && (
          <label className="block font-medium text-slate-700">
            Etiqueta de grupo (ej. OMNILIFE)
            <input
              type="text"
              data-testid="bulk-assign-tag-input"
              value={tagText}
              onChange={(e) => setTagText(e.target.value)}
              list="bulk-assign-tags-list"
              className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5"
            />
            <datalist id="bulk-assign-tags-list">
              {availableTags.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>
        )}

        {mode === 'DIGIT' && (
          <label className="block font-medium text-slate-700">
            Último Dígito SUNAT (0-9)
            <select
              data-testid="bulk-assign-digit-select"
              value={digit}
              onChange={(e) => setDigit(Number(e.target.value))}
              className="tabular-fiscal mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
            >
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                <option key={d} value={d}>
                  Dígito {d}
                </option>
              ))}
            </select>
          </label>
        )}

        {mode === 'MANUAL' && (
          <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2">
            {p.clients.map((c) => (
              <label key={c.id} className="flex items-center gap-2 rounded bg-white px-2 py-1">
                <input
                  type="checkbox"
                  checked={manualIds.has(c.id)}
                  onChange={() => toggleManual(c.id)}
                />
                <span className="tabular-fiscal font-mono">{c.ruc ?? 'SIN RUC'}</span>
                <span className="truncate font-medium">{c.razonSocial}</span>
              </label>
            ))}
          </div>
        )}

        <div
          data-testid="bulk-assign-preview-count"
          className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 font-semibold text-sky-900"
        >
          Vista previa: {targets.length} empresa(s) seleccionada(s)
          {targets.length > 0 &&
            ` (${targets
              .slice(0, 2)
              .map((t) => t.razonSocial)
              .join(', ')})`}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={p.onCancel}
            className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700"
          >
            Cancelar
          </button>
          <button
            type="submit"
            data-testid="hierarchy-bulk-assign-submit-btn"
            disabled={guard.disabled || p.busy || !activeUserId || targets.length === 0}
            title={guard.title}
            className="rounded-lg bg-brand px-3.5 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {p.busy ? 'Asignando...' : 'Confirmar Asignación'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
