import { createPortal } from 'react-dom';
import { ShieldAlert, X } from 'lucide-react';
import { useBackdropClose } from '../../components/useBackdropClose';
import type { BoardClientItem } from '../../hooks/useWorkspaceStore';

export interface RejectedKeyModalProps {
  client: BoardClientItem;
  onClose: () => void;
  onOpenClient360: (client: BoardClientItem) => void;
}

/** Modal en portal para alertar credencial rechazada y derivar a Ficha 360 sin bucle ciego. */
export function RejectedKeyModal({ client, onClose, onOpenClient360 }: RejectedKeyModalProps) {
  const backdropProps = useBackdropClose(onClose);

  return createPortal(
    <div
      {...backdropProps}
      data-testid="board-rejected-key-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Credencial Rechazada por Portal"
        data-testid="board-rejected-key-modal"
        className="animate-modal-enter w-full max-w-md rounded-xl border border-red-300 bg-white p-5 shadow-xl"
      >
        <div className="mb-3 flex items-center justify-between gap-2 text-red-900">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 shrink-0" strokeWidth={1.75} />
            <h3 className="text-sm font-bold">Credencial Rechazada por Portal</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar alerta de clave rechazada"
            className="rounded p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
        <p className="text-xs text-slate-700">
          La credencial de <strong>{client.razonSocial}</strong> fue rechazada en el último intento.
          Se bloquea el reintento ciego repetitivo para evitar bloqueo en SUNAT.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            Cerrar
          </button>
          <button
            type="button"
            data-testid="board-rejected-go-360-btn"
            onClick={() => {
              onClose();
              onOpenClient360(client);
            }}
            className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
          >
            Ir a Ficha 360 / Actualizar Clave
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
