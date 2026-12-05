import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Building2, CheckCircle2, PanelRightOpen, Plus, X } from 'lucide-react';
import {
  CLIENT_LIFECYCLE_STATUSES,
  PLAME_MODES,
  TAX_REGIMES,
  type ClientLifecycleStatus,
  type PlameMode,
  type TaxRegime,
} from '@contabcore/shared';
import type { CreateClientRequest } from '@contabcore/shared/contracts/api';
import { ModalDraftFooter } from '../../components/ModalDraftFooter';
import { useBackdropClose } from '../../components/useBackdropClose';
import { useModalDraftStore } from '../../hooks/useModalDraftStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import {
  formatClientStatusLabel,
  formatPlameModeLabel,
  formatTaxRegimeOptionLabel,
} from '../../services/ui-labels';
import {
  CREATE_CLIENT_MODAL_ID,
  DEFAULT_CREATE_CLIENT_DRAFT,
  computeCreateRucInsights,
  extractDniFromNaturalRuc,
  syncCreateClientDraft,
  validateAndBuildCreatePayload,
  type CreateClientDraft,
  type CreateClientExtras,
  type InitialSolCredentials,
} from './create-client-helpers';
import { CreateClientExtraFields } from './CreateClientExtraFields';
import type { AssignableUserOption } from './DynamicTableBulkBar';

export type { CreateClientExtras, InitialSolCredentials };

export interface CreateClientModalProps {
  isOffline: boolean;
  busy: boolean;
  errorMessage: string | null;
  assignableUsers?: readonly AssignableUserOption[];
  availableTags?: readonly string[];
  onSubmit: (
    payload: CreateClientRequest,
    initialSolCredentials?: InitialSolCredentials,
    extras?: CreateClientExtras,
  ) => Promise<boolean | void>;
  onCancel: () => void;
}

/** Modal de alta manual de contribuyente en portal con borrador 5 min Zero-Trust (excluye solSecret). */
export function CreateClientModal({
  isOffline,
  busy,
  errorMessage,
  assignableUsers = [],
  availableTags = [],
  onSubmit,
  onCancel,
}: CreateClientModalProps) {
  const [form, setForm] = useState<CreateClientDraft>(() => {
    const saved = useModalDraftStore
      .getState()
      .getDraft<Partial<CreateClientDraft>>(CREATE_CLIENT_MODAL_ID);
    return saved ? { ...DEFAULT_CREATE_CLIENT_DRAFT, ...saved } : DEFAULT_CREATE_CLIENT_DRAFT;
  });
  const [solSecret, setSolSecret] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const backdropProps = useBackdropClose(onCancel, !busy);

  useEffect(() => {
    useModalDraftStore.getState().markModalOpen(CREATE_CLIENT_MODAL_ID);
    return () => useModalDraftStore.getState().markModalClosed(CREATE_CLIENT_MODAL_ID);
  }, []);

  const patchForm = (patch: Partial<CreateClientDraft>) => {
    setForm((prev) => {
      const next = { ...prev, ...patch };
      syncCreateClientDraft(next);
      return next;
    });
  };

  const handleClearForm = () => {
    setForm(DEFAULT_CREATE_CLIENT_DRAFT);
    setSolSecret('');
    setLocalError(null);
    useModalDraftStore.getState().clearDraft(CREATE_CLIENT_MODAL_ID);
  };

  const { rucValid, derivedNaturalDni, showUseDerivedDniBtn, statusText, canSave } =
    computeCreateRucInsights(form);
  const canSubmit = !isOffline && !busy && canSave;

  const handleToggleTramite = (checked: boolean) => {
    setLocalError(null);
    if (checked) {
      setSolSecret('');
      patchForm({
        enTramite: true,
        ruc: '',
        lifecycleStatus: 'EN_TRAMITE',
        posibleRetorno: false,
        solOpen: false,
        solUsername: '',
      });
    } else {
      patchForm({
        enTramite: false,
        ...(form.lifecycleStatus === 'EN_TRAMITE' ? { lifecycleStatus: 'ACTIVO' } : {}),
      });
    }
  };

  const submitForm = async (open360AfterSave: boolean) => {
    if (isOffline || busy) return;
    const built = validateAndBuildCreatePayload(form, solSecret, open360AfterSave);
    if ('error' in built) {
      setLocalError(built.error);
      return;
    }
    setLocalError(null);
    const hasExtras = Boolean(
      built.extras.assignedUserId || built.extras.initialTag || built.extras.open360AfterSave,
    );
    const result = await onSubmit(
      built.payload,
      built.initialSol,
      hasExtras ? built.extras : undefined,
    );
    if (result !== false) {
      useModalDraftStore.getState().clearDraft(CREATE_CLIENT_MODAL_ID);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitForm(false);
  };

  const displayError = localError ?? errorMessage;
  const clsField =
    'mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-brand focus:outline-none';

  return createPortal(
    <div
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Registrar Contribuyente"
        data-testid="board-create-client-modal"
        onSubmit={(e) => void handleSubmit(e)}
        className="animate-modal-enter max-h-[90vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-xl border border-slate-300 bg-white p-5 text-xs shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <h3 className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
            <Building2 className="h-4 w-4 text-brand" strokeWidth={1.75} />
            Registrar Nuevo Contribuyente
          </h3>
          <button
            type="button"
            aria-label="Cerrar ventana"
            onClick={onCancel}
            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {displayError && (
          <div
            role="alert"
            data-testid="create-client-error-alert"
            className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" /> <span>{displayError}</span>
          </div>
        )}

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 font-medium text-amber-950">
          <input
            type="checkbox"
            data-testid="create-client-entramite-checkbox"
            checked={form.enTramite}
            onChange={(e) => handleToggleTramite(e.target.checked)}
            className="h-4 w-4 rounded border-slate-400 accent-brand"
          />
          <span>En Trámite (contribuyente aún sin RUC asignado)</span>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block font-medium text-slate-700">
              RUC (11 dígitos)
              <input
                type="text"
                inputMode="numeric"
                maxLength={11}
                disabled={form.enTramite}
                required={!form.enTramite}
                data-testid="create-client-ruc-input"
                value={form.ruc}
                onChange={(e) => {
                  setLocalError(null);
                  const nextRuc = e.target.value.replace(/\D/g, '').slice(0, 11);
                  const autoDni = extractDniFromNaturalRuc(nextRuc);
                  patchForm({
                    ruc: nextRuc,
                    ...(autoDni && form.dniTitular.trim() === '' ? { dniTitular: autoDni } : {}),
                  });
                }}
                placeholder={
                  form.enTramite ? 'Se asignará al finalizar trámite' : 'Ej. 20100070970'
                }
                className={`tabular-fiscal ${clsField} disabled:bg-slate-100 disabled:text-slate-500`}
              />
            </label>
            {!form.enTramite && form.ruc.length > 0 && (
              <span
                data-testid="create-client-ruc-status"
                className={`mt-1 inline-flex items-center gap-1 text-[11px] font-medium ${rucValid ? 'text-emerald-700' : 'text-red-700'}`}
              >
                {rucValid ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{statusText}</span>
              </span>
            )}
          </div>

          <div>
            <label className="block font-medium text-slate-700">
              DNI del Titular (opcional)
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                data-testid="create-client-dni-input"
                value={form.dniTitular}
                onChange={(e) => {
                  setLocalError(null);
                  patchForm({ dniTitular: e.target.value.replace(/\D/g, '').slice(0, 8) });
                }}
                placeholder="8 dígitos numéricos"
                className={`tabular-fiscal ${clsField}`}
              />
            </label>
            {showUseDerivedDniBtn && derivedNaturalDni && (
              <button
                type="button"
                data-testid="create-client-use-ruc-dni-btn"
                onClick={() => patchForm({ dniTitular: derivedNaturalDni })}
                className="mt-1 text-[11px] font-semibold text-brand hover:underline"
              >
                Usar DNI {derivedNaturalDni}
              </button>
            )}
          </div>

          <label className="block font-medium text-slate-700 sm:col-span-2">
            Razón Social / Apellidos y Nombres
            <input
              type="text"
              required
              data-testid="create-client-razon-input"
              value={form.razonSocial}
              onChange={(e) => {
                setLocalError(null);
                patchForm({ razonSocial: e.target.value });
              }}
              placeholder="Ej. COMERCIAL ANDINA S.A.C."
              className={clsField}
            />
          </label>

          <label className="block font-medium text-slate-700">
            Nombre Comercial (opcional)
            <input
              type="text"
              data-testid="create-client-comercial-input"
              value={form.nombreComercial}
              onChange={(e) => patchForm({ nombreComercial: e.target.value })}
              className={clsField}
            />
          </label>

          <label className="block font-medium text-slate-700">
            Régimen Tributario
            <select
              data-testid="create-client-regimen-select"
              value={form.regimen}
              onChange={(e) => patchForm({ regimen: e.target.value as TaxRegime })}
              className={clsField}
            >
              {TAX_REGIMES.map((r) => (
                <option key={r} value={r}>
                  {formatTaxRegimeOptionLabel(r)}
                </option>
              ))}
            </select>
          </label>

          <div>
            <label className="block font-medium text-slate-700">
              Estado Inicial
              <select
                data-testid="create-client-status-select"
                disabled={form.enTramite}
                value={form.enTramite ? 'EN_TRAMITE' : form.lifecycleStatus}
                onChange={(e) => {
                  const next = e.target.value as ClientLifecycleStatus;
                  patchForm({
                    lifecycleStatus: next,
                    ...(next !== 'SUSPENDIDO_TEMPORAL' ? { posibleRetorno: false } : {}),
                  });
                }}
                className={`${clsField} disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600`}
              >
                {CLIENT_LIFECYCLE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {formatClientStatusLabel(st)}
                  </option>
                ))}
              </select>
            </label>
            {form.enTramite && (
              <span
                data-testid="create-client-status-locked-hint"
                className="mt-1 block text-[11px] font-medium text-amber-800"
              >
                Bloqueado en En Trámite mientras esté marcado sin RUC.
              </span>
            )}
          </div>

          <label className="block font-medium text-slate-700">
            Modalidad PLAME
            <select
              data-testid="create-client-plame-select"
              value={form.plameMode}
              onChange={(e) => patchForm({ plameMode: e.target.value as PlameMode })}
              className={clsField}
            >
              {PLAME_MODES.map((m) => (
                <option key={m} value={m}>
                  {formatPlameModeLabel(m)}
                </option>
              ))}
            </select>
          </label>

          <label className="block font-medium text-slate-700">
            Teléfono de Contacto (opcional)
            <input
              type="text"
              data-testid="create-client-telefono-input"
              value={form.telefono}
              onChange={(e) => patchForm({ telefono: e.target.value })}
              placeholder="Ej. 999888777"
              className={`tabular-fiscal ${clsField}`}
            />
          </label>

          <label className="block font-medium text-slate-700">
            Dirección Fiscal (opcional)
            <input
              type="text"
              data-testid="create-client-direccion-input"
              value={form.direccion}
              onChange={(e) => patchForm({ direccion: e.target.value })}
              className={clsField}
            />
          </label>
        </div>

        <CreateClientExtraFields
          form={form}
          solSecret={solSecret}
          assignableUsers={assignableUsers}
          availableTags={availableTags}
          fieldClassName={clsField}
          onPatchForm={(patch) => {
            setLocalError(null);
            patchForm(patch);
          }}
          onChangeSolSecret={(val) => {
            setLocalError(null);
            setSolSecret(val);
          }}
        />

        <ModalDraftFooter onClear={handleClearForm} disabled={busy} />

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button
            type="button"
            data-testid="create-client-cancel-btn"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            title={isOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
            data-testid="create-client-save-open-360-btn"
            onClick={() => void submitForm(true)}
            className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3.5 py-2 text-xs font-semibold text-brand-text hover:bg-brand/15 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PanelRightOpen className="h-3.5 w-3.5" />
            Guardar y Abrir 360°
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            title={isOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
            data-testid="create-client-submit-btn"
            className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            {busy ? 'Registrando...' : 'Guardar Contribuyente'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
