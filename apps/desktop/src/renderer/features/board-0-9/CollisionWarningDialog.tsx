import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Users } from 'lucide-react';
import { useBackdropClose } from '../../components/useBackdropClose';

export interface ConflictingPresenceEntry {
  userId: string;
  userDisplayName: string;
  portalCode?: string;
  startedAt?: string | null;
}

export interface CollisionWarningDialogProps {
  clientName: string;
  clientRuc?: string | null;
  portalCode: string;
  conflictingUsers: readonly ConflictingPresenceEntry[];
  onCancel: () => void;
  onForceOpen: () => void;
}

function formatElapsedMinutes(startedAt?: string | null): string | null {
  if (!startedAt) return null;
  const parsed = Date.parse(startedAt);
  if (!Number.isFinite(parsed)) return null;
  const mins = Math.max(1, Math.floor((Date.now() - parsed) / 60_000));
  return `desde hace ${mins} min`;
}

/** Dialogo modal Anti-Colision en Vivo protegido por OverlayOcclusionProvider (DOC-05 §5.1). */
export function CollisionWarningDialog({
  clientName,
  clientRuc,
  portalCode,
  conflictingUsers,
  onCancel,
  onForceOpen,
}: CollisionWarningDialogProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const backdropProps = useBackdropClose(onCancel);

  useEffect(() => {
    cancelBtnRef.current?.focus();
  }, []);

  const primary = conflictingUsers[0];
  const colleagueName = primary?.userDisplayName ?? 'Otro colega';
  const activePortal = primary?.portalCode ?? portalCode;
  const elapsedLabel = formatElapsedMinutes(primary?.startedAt);

  return createPortal(
    <div
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="collision-dialog-title"
        data-testid="portal-collision-dialog"
        className="animate-modal-enter w-full max-w-md rounded-xl border border-amber-300 bg-white p-5 shadow-2xl"
      >
        <div className="mb-3 flex items-center gap-2 text-amber-900">
          <Users className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <h3 id="collision-dialog-title" className="text-sm font-bold">
            Advertencia Anti-Colisión en Vivo
          </h3>
        </div>

        <p className="text-xs leading-relaxed text-slate-700">
          <strong>{colleagueName}</strong> operando <strong>{activePortal}</strong>
          {elapsedLabel ? ` ${elapsedLabel}` : ''} para <strong>{clientName}</strong>
          {clientRuc ? ` (RUC ${clientRuc})` : ''}.
        </p>

        <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950">
          <AlertTriangle
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700"
            strokeWidth={1.75}
          />
          <span>
            Asumo riesgo de expulsar sesión SUNAT activa o generar conflicto de envío si abre este
            portal ahora.
          </span>
        </div>

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            ref={cancelBtnRef}
            type="button"
            data-testid="collision-cancel-btn"
            onClick={onCancel}
            className="rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover focus:outline-2 focus:outline-offset-2 focus:outline-brand"
          >
            Cancelar y Volver
          </button>
          <button
            type="button"
            data-testid="collision-force-open-btn"
            onClick={onForceOpen}
            className="rounded-lg border border-amber-400 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
          >
            Abrir de Todas Formas
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
