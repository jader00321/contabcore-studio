import { useState } from 'react';
import { CheckCircle2, ClipboardCheck, Megaphone } from 'lucide-react';
import type {
  CompleteDirectOrderRequest,
  CreateFindingRequest,
  DirectOrderDto,
  FindingDetailDto,
} from '@contabcore/shared';
import type { TempPassSummary } from '@contabcore/shared/contracts/api';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';
import { getMutationGuardProps } from '../../services/contingency-guard';
import type { ClientDownloadListItemDto } from '../../services/operations-types';
import { ORDER_PRIORITY_STYLE, sortOrdersByPriority } from './hierarchy-helpers';
import { WorkerFindingsAndPassesPanel } from './WorkerFindingsAndPassesPanel';

export interface WorkerOrdersAndFindingsViewProps {
  clients: readonly BoardClientItem[];
  orders: readonly DirectOrderDto[];
  findings: readonly FindingDetailDto[];
  tempPasses: readonly TempPassSummary[];
  isContingencyOffline: boolean;
  busyKey: string | null;
  onAckOrder: (orderId: string) => Promise<void>;
  onLoadClientDownloads: (clientId: string) => Promise<ClientDownloadListItemDto[]>;
  onCompleteOrder: (orderId: string, input: CompleteDirectOrderRequest) => Promise<void>;
  onCreateFinding: (input: CreateFindingRequest) => Promise<void>;
}

/** Vista 6A (Trabajador Contable / Remoto): Ordenes Directas, Hallazgos propios y Pases Temporales. */
export function WorkerOrdersAndFindingsView(p: WorkerOrdersAndFindingsViewProps) {
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [downloads, setDownloads] = useState<ClientDownloadListItemDto[]>([]);
  const [selectedDlId, setSelectedDlId] = useState('');
  const [compNote, setCompNote] = useState('');

  const guard = getMutationGuardProps(p.isContingencyOffline);
  const sortedOrders = sortOrdersByPriority(p.orders);

  const openCompletePanel = async (order: DirectOrderDto) => {
    setCompletingId(order.id);
    setCompNote('');
    setSelectedDlId('');
    setDownloads([]);
    if (order.clientId) {
      const list = await p.onLoadClientDownloads(order.clientId).catch(() => []);
      setDownloads(list);
      if (list[0]) setSelectedDlId(list[0].id);
    }
  };

  const submitComplete = async (orderId: string) => {
    if (!selectedDlId && compNote.trim().length < 5) return;
    await p.onCompleteOrder(orderId, {
      ...(selectedDlId ? { downloadId: selectedDlId } : {}),
      ...(compNote.trim().length >= 5 ? { completionNote: compNote.trim() } : {}),
    });
    setCompletingId(null);
  };

  return (
    <div data-testid="hierarchy-worker-view" className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 xl:col-span-6">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
          <Megaphone className="h-4 w-4 text-blue-800" strokeWidth={1.75} />
          <h2 className="text-sm font-bold text-slate-900">
            Mis Ordenes Directas ({sortedOrders.length})
          </h2>
        </div>

        {sortedOrders.length === 0 ? (
          <p className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-6 text-xs text-slate-600">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
            Sin Ordenes Directas pendientes.
          </p>
        ) : (
          <div className="space-y-2.5">
            {sortedOrders.map((ord) => {
              const pri = ORDER_PRIORITY_STYLE[ord.priority];
              const isOpen = completingId === ord.id;
              const isDone = ord.status === 'COMPLETADA' || ord.status === 'CANCELADA';
              return (
                <article
                  key={ord.id}
                  data-testid={`worker-order-card-${ord.id}`}
                  className="rounded-lg border border-slate-200 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      style={{ color: pri.text, backgroundColor: pri.bg, borderColor: pri.border }}
                      className="rounded border px-2 py-0.5 text-[11px] font-bold"
                    >
                      {pri.label}
                    </span>
                    <span className="tabular-fiscal text-[11px] font-semibold text-slate-600">
                      Estado: {ord.status}
                    </span>
                  </div>
                  <p className="mt-1.5 font-bold text-slate-900">{ord.title}</p>
                  <p className="mt-0.5 text-slate-700">{ord.instructions}</p>
                  {ord.clientRazonSocial && (
                    <p className="tabular-fiscal mt-1 text-[11px] text-slate-600">
                      Cliente: {ord.clientRuc ?? 'SIN RUC'} · {ord.clientRazonSocial}
                    </p>
                  )}

                  {!isDone && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {!ord.ackedAt && ord.status === 'EMITIDA' && (
                        <button
                          type="button"
                          data-testid="hierarchy-worker-ack-order-btn"
                          disabled={guard.disabled || p.busyKey === `ack-${ord.id}`}
                          title={guard.title}
                          onClick={() => void p.onAckOrder(ord.id)}
                          className="rounded-md bg-blue-800 px-2.5 py-1 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                          Acusar Lectura
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="hierarchy-worker-complete-open-btn"
                        disabled={guard.disabled}
                        title={guard.title}
                        onClick={() => void openCompletePanel(ord)}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-700 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Completar con Evidencia</span>
                      </button>
                    </div>
                  )}

                  {isOpen && (
                    <div className="mt-3 space-y-2 rounded-md border border-slate-200 bg-slate-50 p-2.5">
                      {downloads.length > 0 && (
                        <select
                          aria-label="Seleccionar constancia de evidencia"
                          data-testid="worker-order-download-select"
                          value={selectedDlId}
                          onChange={(e) => setSelectedDlId(e.target.value)}
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="">-- Sin constancia adjunta (usar nota) --</option>
                          {downloads.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.relativePath} ({d.fileName})
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        data-testid="worker-order-complete-note-input"
                        value={compNote}
                        onChange={(e) => setCompNote(e.target.value)}
                        placeholder="Nota de cierre (min. 5 caracteres si no adjunta archivo)..."
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setCompletingId(null)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          data-testid="worker-order-complete-submit-btn"
                          disabled={
                            guard.disabled ||
                            (!selectedDlId && compNote.trim().length < 5) ||
                            p.busyKey === `complete-${ord.id}`
                          }
                          title={guard.title}
                          onClick={() => void submitComplete(ord.id)}
                          className="rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white disabled:opacity-50"
                        >
                          Enviar Evidencia
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <WorkerFindingsAndPassesPanel
        clients={p.clients}
        findings={p.findings}
        tempPasses={p.tempPasses}
        isContingencyOffline={p.isContingencyOffline}
        busyKey={p.busyKey}
        onCreateFinding={p.onCreateFinding}
      />
    </div>
  );
}
