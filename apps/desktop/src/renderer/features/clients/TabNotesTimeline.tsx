import { useState, type FormEvent } from 'react';
import { FileSpreadsheet, History, MessageSquarePlus } from 'lucide-react';
import type { UserRole } from '@contabcore/shared';
import { useDrawerDraftStore } from '../../hooks/useDrawerDraftStore';
import type { ClientLifecycleHistoryEntry, ClientNoteEntry } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import { formatClientStatusLabel, formatNoteTypeLabel } from '../../services/ui-labels';

export interface TabNotesTimelineProps {
  clientId: string;
  notes: readonly ClientNoteEntry[];
  history: readonly ClientLifecycleHistoryEntry[];
  userRole: UserRole;
  isContingencyOffline: boolean;
  onAddNote: (content: string, noteType: 'OPERATIONAL' | 'TAX_ALERT') => void;
}

/** Pestana 3 de Ficha 360: Comentarios rescatados Excel (Hoja!Celda), notas y linea de tiempo. */
export function TabNotesTimeline({
  clientId,
  notes,
  history,
  userRole,
  isContingencyOffline,
  onAddNote,
}: TabNotesTimelineProps) {
  const initialNote = useDrawerDraftStore.getState().getClientDraft(clientId)?.note;
  const [content, setContent] = useState(initialNote?.content ?? '');
  const [noteType, setNoteType] = useState<'OPERATIONAL' | 'TAX_ALERT'>(
    initialNote?.noteType === 'TAX_ALERT' ? 'TAX_ALERT' : 'OPERATIONAL',
  );

  const canCompose = userRole !== 'TECH_SUPPORT' && !isContingencyOffline;

  const syncDraft = (nextContent: string, nextType: 'OPERATIONAL' | 'TAX_ALERT') => {
    if (!nextContent.trim()) {
      useDrawerDraftStore.getState().clearSectionDraft(clientId, 'note');
      return;
    }
    useDrawerDraftStore
      .getState()
      .saveSectionDraft(clientId, 'note', { content: nextContent, noteType: nextType });
  };

  const submitNote = () => {
    if (!canCompose || content.trim().length === 0) return;
    onAddNote(content.trim(), noteType);
    setContent('');
    useDrawerDraftStore.getState().clearSectionDraft(clientId, 'note');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitNote();
  };

  return (
    <div data-testid="client-360-panel-notes" className="space-y-4">
      {userRole !== 'TECH_SUPPORT' && (
        <form
          onSubmit={handleSubmit}
          className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
              <MessageSquarePlus className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
              Nueva Nota Operativa
            </span>
            <select
              value={noteType}
              disabled={!canCompose}
              title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
              onChange={(e) => {
                const nextType = e.target.value as 'OPERATIONAL' | 'TAX_ALERT';
                setNoteType(nextType);
                syncDraft(content, nextType);
              }}
              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] disabled:cursor-not-allowed disabled:bg-slate-100"
            >
              <option value="OPERATIONAL">Nota Operativa</option>
              <option value="TAX_ALERT">Alerta Tributaria</option>
            </select>
          </div>
          <textarea
            rows={2}
            data-testid="client-note-input"
            disabled={!canCompose}
            title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              syncDraft(e.target.value, noteType);
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                submitNote();
              }
            }}
            placeholder={
              isContingencyOffline
                ? 'Escritura bloqueada en Modo Contingencia — Solo Lectura'
                : 'Registrar observación del contribuyente...'
            }
            className="w-full rounded border border-slate-300 bg-white p-2 text-xs disabled:cursor-not-allowed disabled:bg-slate-100"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {canCompose ? 'Atajo: Ctrl+Enter para guardar' : ''}
            </span>
            <button
              type="submit"
              data-testid="client-note-submit-btn"
              disabled={!canCompose || content.trim().length === 0}
              title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
              className="rounded bg-brand px-3 py-1 font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              Guardar Nota
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Notas y Comentarios Rescatados ({notes.length})
        </h3>
        {notes.length === 0 ? (
          <p className="rounded border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
            Sin notas registradas para este contribuyente.
          </p>
        ) : (
          <ul className="space-y-2">
            {notes.map((n) => (
              <li
                key={n.id}
                className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs shadow-xs"
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-800">
                      {formatNoteTypeLabel(n.noteType)}
                    </span>
                    {n.originSheet && n.originCell && (
                      <span
                        data-testid={`note-excel-origin-${n.originSheet}-${n.originCell}`}
                        className="tabular-fiscal inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950"
                      >
                        <FileSpreadsheet className="h-3 w-3" strokeWidth={1.75} />
                        Origen: {n.originSheet}!{n.originCell}
                      </span>
                    )}
                  </div>
                  <span className="tabular-fiscal text-[10px] text-slate-500">{n.createdAt}</span>
                </div>
                <p className="text-slate-800">{n.content}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
          <History className="h-3.5 w-3.5" strokeWidth={1.75} />
          Línea de Tiempo Gerencial ({history.length})
        </h3>
        {history.length === 0 ? (
          <p className="rounded border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
            Sin movimientos de ciclo de vida registrados.
          </p>
        ) : (
          <ul className="space-y-1.5 border-l-2 border-slate-300 pl-3 text-xs">
            {history.map((h) => (
              <li key={h.id} className="rounded border border-slate-200 bg-white p-2">
                <div className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                  <span>
                    {h.previousStatus ? formatClientStatusLabel(h.previousStatus) : 'Inicio'} -&gt;{' '}
                    {formatClientStatusLabel(h.newStatus)}
                  </span>
                  <span className="tabular-fiscal text-[10px] text-slate-500">{h.changedAt}</span>
                </div>
                <p className="text-slate-700">{h.reason}</p>
                <p className="text-[10px] text-slate-500">Por: {h.changedByName}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
