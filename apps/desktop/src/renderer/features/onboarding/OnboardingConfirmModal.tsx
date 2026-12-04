import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Info, ShieldCheck, X } from 'lucide-react';
import { useBackdropClose } from '../../components/useBackdropClose';
import type { ServerBootstrapInput } from '../../services/desktop-bridge';

export interface OnboardingConfirmModalProps {
  open: boolean;
  submitting: boolean;
  draft: ServerBootstrapInput | null;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
}

/** Modal de confirmación previa a crear bóveda cifrada y emitir Hoja de Resguardo (Paso 2 -> 3). */
export function OnboardingConfirmModal({
  open,
  submitting,
  draft,
  onCancel,
  onConfirm,
}: OnboardingConfirmModalProps) {
  const backdropProps = useBackdropClose(onCancel, !submitting);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel, open, submitting]);

  if (!open || !draft) return null;

  const modalNode = (
    <div
      data-testid="onboarding-confirm-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-confirm-title"
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
    >
      <div className="animate-modal-enter w-full max-w-lg space-y-4 rounded-2xl border border-slate-300 bg-white p-5 text-slate-900 shadow-xl">
        <header className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <div>
              <h2 id="onboarding-confirm-title" className="text-sm font-bold text-slate-900">
                Confirmar Datos del Estudio Antes de Crear Bóveda
              </h2>
              <p className="text-[11px] text-slate-600">
                Revise el resumen; al confirmar se generará su Hoja de Resguardo de 256 bits.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            aria-label="Cerrar confirmación"
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <dl className="grid gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-2">
          <div>
            <dt className="font-medium text-slate-500">Razón Social</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">{draft.studioName}</dd>
          </div>
          <div>
            <dt className="font-medium text-slate-500">RUC del Estudio</dt>
            <dd className="tabular-fiscal mt-0.5 font-semibold text-slate-900">
              {draft.studioRuc || 'Sin RUC (registrable luego)'}
            </dd>
          </div>
          <div>
            <dt className="font-medium text-slate-500">Nombre Comercial</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">{draft.commercialBrand}</dd>
          </div>
          <div>
            <dt className="font-medium text-slate-500">Jefe del Estudio</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {draft.fullName} (<code className="font-mono">@{draft.username}</code>)
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="font-medium text-slate-500">Carpeta de Descargas Tributarias</dt>
            <dd className="tabular-fiscal mt-0.5 break-words font-semibold text-slate-900">
              {draft.downloadsRootPath}
            </dd>
          </div>
        </dl>

        <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" strokeWidth={1.75} />
          <p>
            Podrá editar nombre comercial, color y carpeta luego en{' '}
            <strong>Administración → Marca Blanca</strong>, y gestionar cuentas o PINs en{' '}
            <strong>Administración → Usuarios y Roles</strong>.
          </p>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            data-testid="onboarding-confirm-cancel-btn"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Revisar Datos
          </button>
          <button
            type="button"
            disabled={submitting}
            data-testid="onboarding-confirm-create-btn"
            onClick={() => void onConfirm()}
            className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
            <span>{submitting ? 'Creando estudio...' : 'Confirmar y Crear Estudio'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
