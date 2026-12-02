import { useEffect, useRef, useState, type FormEvent } from 'react';
import { KeyRound, X } from 'lucide-react';
import { VAULT_PORTAL_CODES, type VaultPortalCode } from '@contabcore/shared';
import { PasswordInput } from '../../components/PasswordInput';
import type { VaultEntryMetadata } from '../../hooks/useWorkspaceStore';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { formatUiErrorMessage } from '../../services/error-messages';
import { VAULT_PORTAL_LABELS } from '../../services/ui-labels';
import { useOptionalOverlayOcclusion } from '../shell/OverlayOcclusionProvider';

export interface VaultEntryFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialEntry?: VaultEntryMetadata | null;
  existingCodes: readonly VaultPortalCode[];
  isContingencyOffline: boolean;
  onCancel: () => void;
  onSubmit: (payload: {
    portalCode: VaultPortalCode;
    label: string;
    usernamePlain: string | null;
    plaintextSecret: string;
  }) => Promise<void>;
}

const INPUT_CLS =
  'mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-brand focus:outline-none';

/** Modal Agregar/Editar Credencial de Boveda 360 con OverlayOcclusionProvider seguro. */
export function VaultEntryFormModal({
  open,
  mode,
  initialEntry,
  existingCodes,
  isContingencyOffline,
  onCancel,
  onSubmit,
}: VaultEntryFormModalProps) {
  const occlusion = useOptionalOverlayOcclusion();
  const occlusionRef = useRef(occlusion);
  occlusionRef.current = occlusion;
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  const firstFreePortal =
    VAULT_PORTAL_CODES.find((code) => !existingCodes.includes(code)) ?? 'SUNAT_SOL';

  const [portalCode, setPortalCode] = useState<VaultPortalCode>(
    initialEntry?.portalCode ?? firstFreePortal,
  );
  const [usernamePlain, setUsernamePlain] = useState(
    initialEntry?.usernamePlain ?? initialEntry?.usernameMasked ?? '',
  );
  const [label, setLabel] = useState(initialEntry?.label ?? '');
  const [plaintextSecret, setPlaintextSecret] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPortalCode(initialEntry?.portalCode ?? firstFreePortal);
    setUsernamePlain(initialEntry?.usernamePlain ?? initialEntry?.usernameMasked ?? '');
    const baseLabel = initialEntry?.label ?? '';
    setLabel(
      initialEntry && baseLabel === VAULT_PORTAL_LABELS[initialEntry.portalCode] ? '' : baseLabel,
    );
    setPlaintextSecret('');
    setFormError(null);
  }, [firstFreePortal, initialEntry, open]);

  useEffect(() => {
    if (!open || !occlusionRef.current) return;
    void occlusionRef.current.acquireOcclusion({
      id: 'vault-entry-form-modal',
      reason: 'vault-entry-form-modal',
      closeOnEsc: true,
      onEscClose: () => onCancelRef.current(),
    });
    return () => {
      void occlusionRef.current?.releaseOcclusion('vault-entry-form-modal');
    };
  }, [open]);

  if (!open) return null;
  if (occlusion && !occlusion.isOverlayReady('vault-entry-form-modal')) return null;

  const mutGuard = getMutationGuardProps(isContingencyOffline);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || mutGuard.disabled) return;
    if (mode === 'create' && !plaintextSecret.trim()) {
      setFormError('Ingrese la clave secreta para guardar la credencial.');
      return;
    }
    const cleanLabel = label.trim() || VAULT_PORTAL_LABELS[portalCode];
    setSaving(true);
    setFormError(null);
    try {
      await onSubmit({
        portalCode,
        label: cleanLabel,
        usernamePlain: usernamePlain.trim() || null,
        plaintextSecret,
      });
    } catch (err) {
      setFormError(formatUiErrorMessage(err, 'No se pudo guardar la credencial en bóveda.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        data-testid="vault-entry-form-modal"
        className="animate-modal-enter w-full max-w-md space-y-4 rounded-xl border border-slate-300 bg-white p-5 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <h3 className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
            <KeyRound className="h-4 w-4 text-brand" strokeWidth={1.75} />
            <span>
              {mode === 'edit' ? 'Editar Clave en Bóveda' : 'Agregar Credencial a Bóveda'}
            </span>
          </h3>
          <button type="button" onClick={onCancel} aria-label="Cerrar formulario de bóveda">
            <X className="h-4 w-4 text-slate-500" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <label className="block text-xs font-medium text-slate-700">
            Portal
            <select
              data-testid="vault-form-portal"
              disabled={mode === 'edit'}
              value={portalCode}
              onChange={(e) => setPortalCode(e.target.value as VaultPortalCode)}
              className={`${INPUT_CLS} disabled:bg-slate-100`}
            >
              {VAULT_PORTAL_CODES.map((code) => {
                const taken =
                  mode === 'create' && code !== 'CUSTOM' && existingCodes.includes(code);
                return (
                  <option key={code} value={code}>
                    {VAULT_PORTAL_LABELS[code]}
                    {taken ? ' (Ya registrado)' : ''}
                  </option>
                );
              })}
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-700">
            Usuario o Correo de acceso
            <input
              type="text"
              data-testid="vault-form-username"
              value={usernamePlain}
              onChange={(e) => setUsernamePlain(e.target.value)}
              placeholder="USUARIO_SOL o correo@empresa.pe"
              className={INPUT_CLS}
            />
          </label>

          <label className="block text-xs font-medium text-slate-700">
            Etiqueta descriptiva (opcional)
            <input
              type="text"
              data-testid="vault-form-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={VAULT_PORTAL_LABELS[portalCode]}
              className={INPUT_CLS}
            />
          </label>

          <label className="block text-xs font-medium text-slate-700">
            {mode === 'edit'
              ? 'Nueva clave secreta (opcional si solo actualiza usuario)'
              : 'Clave secreta'}
            <PasswordInput
              testId="vault-form-secret"
              toggleTestId="vault-form-secret-toggle"
              required={mode === 'create'}
              value={plaintextSecret}
              onChange={(e) => setPlaintextSecret(e.target.value)}
              placeholder={mode === 'edit' ? 'Ingrese nueva clave para reemplazar' : '••••••••'}
              inputClassName={`pr-9 ${INPUT_CLS}`}
            />
          </label>

          {formError && (
            <p
              data-testid="vault-form-error"
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
            >
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              data-testid="vault-form-submit"
              disabled={saving || mutGuard.disabled}
              title={mutGuard.title}
              className="cc-btn-press rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Guardando...' : mode === 'edit' ? 'Guardar Cambios' : 'Guardar Credencial'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
