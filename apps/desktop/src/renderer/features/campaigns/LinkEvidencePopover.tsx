import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, FolderDown, MinusCircle, X } from 'lucide-react';
import type { CampaignItemDto, UserRole } from '@contabcore/shared';
import { useBackdropClose } from '../../components/useBackdropClose';
import { getMutationGuardProps } from '../../services/contingency-guard';
import type { ClientDownloadListItemDto } from '../../services/operations-bridge';

export interface LinkEvidencePopoverProps {
  item: CampaignItemDto;
  periodYm: string;
  userRole: UserRole;
  downloads: readonly ClientDownloadListItemDto[];
  loadingDownloads: boolean;
  saving: boolean;
  errorMessage: string | null;
  isContingencyOffline: boolean;
  onConfirmLink: (input: { downloadId?: string; orderNumber?: string; note?: string }) => void;
  onMarkNoAplica: (note?: string) => void;
  onClose: () => void;
}

/** Popover protegido por OverlayOcclusionProvider para vincular constancia client_downloads a un item. */
export function LinkEvidencePopover({
  item,
  periodYm,
  userRole,
  downloads,
  loadingDownloads,
  saving,
  errorMessage,
  isContingencyOffline,
  onConfirmLink,
  onMarkNoAplica,
  onClose,
}: LinkEvidencePopoverProps) {
  const [selectedId, setSelectedId] = useState(item.downloadId ?? '');
  const [orderNumber, setOrderNumber] = useState(item.ordenNumero ?? '');
  const [note, setNote] = useState(item.note ?? '');

  useEffect(() => {
    if (!selectedId && downloads.length > 0) setSelectedId(downloads[0]!.id);
  }, [downloads, selectedId]);

  const isAdmin = userRole === 'SUPERADMIN' || userRole === 'OPERATIONAL_ADMIN';
  const guard = getMutationGuardProps(isContingencyOffline, 'Guardar y marcar Presentado');
  const backdropProps = useBackdropClose(onClose, !saving);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onConfirmLink({
      ...(selectedId ? { downloadId: selectedId } : {}),
      ...(orderNumber.trim() ? { orderNumber: orderNumber.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  };

  return createPortal(
    <div
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="campaign-link-evidence-popover"
        className="animate-popover-enter w-full max-w-lg rounded-xl border border-slate-300 bg-white p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Vincular Constancia de Campaña</h3>
            <p className="mt-0.5 text-xs text-slate-600">
              <span className="tabular-fiscal font-mono font-semibold">
                {item.ruc ?? 'SIN RUC'}
              </span>{' '}
              · {item.razonSocial} · {periodYm}
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar popover de evidencia"
            onClick={onClose}
            className="rounded p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3 text-xs">
          <div>
            <p className="mb-1.5 font-semibold text-slate-800">
              Descargas recientes ({downloads.length})
            </p>
            {loadingDownloads ? (
              <p className="rounded border border-slate-200 bg-slate-50 p-3 text-slate-600">
                Consultando descargas...
              </p>
            ) : downloads.length === 0 ? (
              <p className="rounded border border-slate-200 bg-slate-50 p-3 text-slate-600">
                Sin descargas para {periodYm}. Puede ingresar número de orden o nota.
              </p>
            ) : (
              <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2">
                {downloads.map((d) => (
                  <label
                    key={d.id}
                    data-testid={`evidence-download-option-${d.id}`}
                    className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 ${
                      selectedId === d.id
                        ? 'border-brand bg-brand-soft text-brand-text'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="selectedDownloadId"
                      value={d.id}
                      checked={selectedId === d.id}
                      onChange={() => setSelectedId(d.id)}
                      className="mt-0.5"
                    />
                    <FolderDown
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand"
                      strokeWidth={1.75}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="tabular-fiscal truncate font-semibold">{d.relativePath}</p>
                      <p className="text-[11px] text-slate-600">
                        {d.portalCode} · {d.fileName}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block font-medium text-slate-700">
              Número de Orden (opcional)
              <input
                type="text"
                data-testid="evidence-order-number-input"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="Ej. 492102"
                className="tabular-fiscal mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5"
              />
            </label>
            <label className="block font-medium text-slate-700">
              Nota operativa (opcional)
              <input
                type="text"
                data-testid="evidence-note-input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Observación"
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5"
              />
            </label>
          </div>

          {errorMessage && (
            <p
              role="alert"
              className="rounded border border-red-300 bg-red-50 px-3 py-2 text-red-800"
            >
              {errorMessage}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
            {isAdmin ? (
              <button
                type="button"
                data-testid="evidence-mark-no-aplica-btn"
                disabled={guard.disabled || saving}
                title={guard.title}
                onClick={() => onMarkNoAplica(note.trim() || undefined)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-200 disabled:opacity-50"
              >
                <MinusCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Marcar como No Aplica</span>
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                data-testid="evidence-submit-btn"
                disabled={guard.disabled || saving}
                title={guard.title}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{saving ? 'Guardando...' : 'Guardar y Presentado'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
