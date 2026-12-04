import { RotateCcw } from 'lucide-react';

export interface ModalDraftFooterProps {
  onClear: () => void;
  disabled?: boolean;
  clearLabel?: string;
  noteText?: string;
}

/** Pie discreto reutilizable con botón Limpiar formulario y política Zero-Trust de 5 minutos. */
export function ModalDraftFooter({
  onClear,
  disabled = false,
  clearLabel = 'Limpiar formulario',
  noteText = 'Si cierra esta ventana, sus datos se conservan 5 min (sin claves)',
}: ModalDraftFooterProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-[11px] text-slate-600">
      <span>{noteText}</span>
      <button
        type="button"
        data-testid="modal-clear-draft-btn"
        disabled={disabled}
        onClick={onClear}
        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
        <span>{clearLabel}</span>
      </button>
    </div>
  );
}
