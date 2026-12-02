import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  KeyRound,
  Plus,
  X,
} from 'lucide-react';
import {
  CLIENT_LIFECYCLE_STATUSES,
  PLAME_MODES,
  TAX_REGIMES,
  computeRucCheckDigit,
  isValidRucMod11,
  type ClientLifecycleStatus,
  type PlameMode,
  type TaxRegime,
} from '@contabcore/shared';
import type { CreateClientRequest } from '@contabcore/shared/contracts/api';
import { PasswordInput } from '../../components/PasswordInput';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import {
  formatClientStatusLabel,
  formatPlameModeLabel,
  formatTaxRegimeOptionLabel,
} from '../../services/ui-labels';

export interface InitialSolCredentials {
  usernamePlain: string | null;
  plaintextSecret: string;
}

export interface CreateClientModalProps {
  isOffline: boolean;
  busy: boolean;
  errorMessage: string | null;
  onSubmit: (
    payload: CreateClientRequest,
    initialSolCredentials?: InitialSolCredentials,
  ) => Promise<void>;
  onCancel: () => void;
}

/** Modal de alta manual de contribuyente conectado a POST /api/v1/clients bajo OverlayOcclusionProvider. */
export function CreateClientModal({
  isOffline,
  busy,
  errorMessage,
  onSubmit,
  onCancel,
}: CreateClientModalProps) {
  const [enTramite, setEnTramite] = useState(false);
  const [ruc, setRuc] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [nombreComercial, setNombreComercial] = useState('');
  const [dniTitular, setDniTitular] = useState('');
  const [regimen, setRegimen] = useState<TaxRegime>('RMT');
  const [lifecycleStatus, setLifecycleStatus] = useState<ClientLifecycleStatus>('ACTIVO');
  const [posibleRetorno, setPosibleRetorno] = useState(false);
  const [plameMode, setPlameMode] = useState<PlameMode>('NO');
  const [sireAfecto, setSireAfecto] = useState(false);
  const [esPrico, setEsPrico] = useState(false);
  const [telefono, setTelefono] = useState('');
  const [direccion, setDireccion] = useState('');
  const [solOpen, setSolOpen] = useState(false);
  const [solUsername, setSolUsername] = useState('');
  const [solSecret, setSolSecret] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const rucValid = enTramite ? true : isValidRucMod11(ruc);
  const expectedDigit =
    !enTramite && ruc.length >= 10 && /^\d{10,11}$/.test(ruc)
      ? computeRucCheckDigit(ruc.slice(0, 10))
      : null;
  const dniValid = dniTitular.trim() === '' || /^\d{8}$/.test(dniTitular.trim());
  const canSubmit = !isOffline && !busy && rucValid && razonSocial.trim().length > 0 && dniValid;

  const handleToggleTramite = (checked: boolean) => {
    setLocalError(null);
    setEnTramite(checked);
    if (checked) {
      setRuc('');
      setLifecycleStatus('EN_TRAMITE');
      setPosibleRetorno(false);
      setSolOpen(false);
      setSolUsername('');
      setSolSecret('');
    } else if (lifecycleStatus === 'EN_TRAMITE') {
      setLifecycleStatus('ACTIVO');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isOffline || busy) return;
    if (!enTramite && !isValidRucMod11(ruc)) {
      return setLocalError('Ingrese un RUC válido de 11 dígitos (Módulo 11 SUNAT).');
    }
    if (!razonSocial.trim()) {
      return setLocalError('Ingrese la Razón Social o Apellidos y Nombres.');
    }
    if (dniTitular.trim() && !/^\d{8}$/.test(dniTitular.trim())) {
      return setLocalError('El DNI del titular debe tener exactamente 8 dígitos.');
    }
    const cleanSolUser = solUsername.trim();
    const cleanSolSecret = solSecret.trim();
    if (!enTramite && (cleanSolUser.length > 0 || cleanSolSecret.length > 0) && !cleanSolSecret) {
      return setLocalError(
        'Ingrese la Clave SOL inicial o limpie el Usuario SOL antes de guardar.',
      );
    }
    setLocalError(null);
    const effectiveStatus: ClientLifecycleStatus = enTramite ? 'EN_TRAMITE' : lifecycleStatus;
    const initialSol: InitialSolCredentials | undefined =
      !enTramite && cleanSolSecret
        ? { usernamePlain: cleanSolUser || null, plaintextSecret: cleanSolSecret }
        : undefined;
    await onSubmit(
      {
        ruc: enTramite ? null : ruc.trim(),
        razonSocial: razonSocial.trim(),
        nombreComercial: nombreComercial.trim() || null,
        dniTitular: dniTitular.trim() || null,
        lifecycleStatus: effectiveStatus,
        posibleRetorno: effectiveStatus === 'SUSPENDIDO_TEMPORAL' ? posibleRetorno : false,
        regimen,
        plameMode,
        sireAfecto,
        esPrico,
        telefono: telefono.trim() || null,
        direccion: direccion.trim() || null,
      },
      initialSol,
    );
  };

  const displayError = localError ?? errorMessage;
  const clsField =
    'mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-brand focus:outline-none';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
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
            checked={enTramite}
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
                disabled={enTramite}
                required={!enTramite}
                data-testid="create-client-ruc-input"
                value={ruc}
                onChange={(e) => {
                  setLocalError(null);
                  setRuc(e.target.value.replace(/\D/g, '').slice(0, 11));
                }}
                placeholder={enTramite ? 'Se asignará al finalizar trámite' : 'Ej. 20100070970'}
                className={`tabular-fiscal ${clsField} disabled:bg-slate-100 disabled:text-slate-500`}
              />
            </label>
            {!enTramite && ruc.length > 0 && (
              <span
                data-testid="create-client-ruc-status"
                className={`mt-1 inline-flex items-center gap-1 text-[11px] font-medium ${rucValid ? 'text-emerald-700' : 'text-red-700'}`}
              >
                {rucValid ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> RUC válido SUNAT (Dígito {ruc[10]})
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" />{' '}
                    {ruc.length < 11
                      ? `${ruc.length}/11 dígitos`
                      : `Dígito verificador inválido (esperado: ${expectedDigit})`}
                  </>
                )}
              </span>
            )}
          </div>

          <label className="block font-medium text-slate-700">
            DNI del Titular (opcional)
            <input
              type="text"
              inputMode="numeric"
              maxLength={8}
              data-testid="create-client-dni-input"
              value={dniTitular}
              onChange={(e) => {
                setLocalError(null);
                setDniTitular(e.target.value.replace(/\D/g, '').slice(0, 8));
              }}
              placeholder="8 dígitos numéricos"
              className={`tabular-fiscal ${clsField}`}
            />
          </label>

          <label className="block font-medium text-slate-700 sm:col-span-2">
            Razón Social / Apellidos y Nombres
            <input
              type="text"
              required
              data-testid="create-client-razon-input"
              value={razonSocial}
              onChange={(e) => {
                setLocalError(null);
                setRazonSocial(e.target.value);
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
              value={nombreComercial}
              onChange={(e) => setNombreComercial(e.target.value)}
              className={clsField}
            />
          </label>

          <label className="block font-medium text-slate-700">
            Régimen Tributario
            <select
              data-testid="create-client-regimen-select"
              value={regimen}
              onChange={(e) => setRegimen(e.target.value as TaxRegime)}
              className={clsField}
            >
              {TAX_REGIMES.map((r) => (
                <option key={r} value={r}>
                  {formatTaxRegimeOptionLabel(r)}
                </option>
              ))}
            </select>
          </label>

          <label className="block font-medium text-slate-700">
            Estado Inicial
            <select
              data-testid="create-client-status-select"
              disabled={enTramite}
              value={enTramite ? 'EN_TRAMITE' : lifecycleStatus}
              onChange={(e) => {
                const next = e.target.value as ClientLifecycleStatus;
                setLifecycleStatus(next);
                if (next !== 'SUSPENDIDO_TEMPORAL') setPosibleRetorno(false);
              }}
              className={`${clsField} disabled:bg-slate-100`}
            >
              {CLIENT_LIFECYCLE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {formatClientStatusLabel(st)}
                </option>
              ))}
            </select>
          </label>

          <label className="block font-medium text-slate-700">
            Modalidad PLAME
            <select
              data-testid="create-client-plame-select"
              value={plameMode}
              onChange={(e) => setPlameMode(e.target.value as PlameMode)}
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
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              placeholder="Ej. 999888777"
              className={`tabular-fiscal ${clsField}`}
            />
          </label>

          <label className="block font-medium text-slate-700">
            Dirección Fiscal (opcional)
            <input
              type="text"
              data-testid="create-client-direccion-input"
              value={direccion}
              onChange={(e) => setDireccion(e.target.value)}
              className={clsField}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
            <input
              type="checkbox"
              data-testid="create-client-sire-checkbox"
              checked={sireAfecto}
              onChange={(e) => setSireAfecto(e.target.checked)}
              className="h-3.5 w-3.5 accent-brand"
            />
            SIRE Afecto
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
            <input
              type="checkbox"
              data-testid="create-client-prico-checkbox"
              checked={esPrico}
              onChange={(e) => setEsPrico(e.target.checked)}
              className="h-3.5 w-3.5 accent-brand"
            />
            PRICO
          </label>
          {!enTramite && lifecycleStatus === 'SUSPENDIDO_TEMPORAL' && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-amber-900">
              <input
                type="checkbox"
                data-testid="create-client-retorno-checkbox"
                checked={posibleRetorno}
                onChange={(e) => setPosibleRetorno(e.target.checked)}
                className="h-3.5 w-3.5 accent-brand"
              />
              Posible Retorno
            </label>
          )}
        </div>

        {!enTramite && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5">
            <button
              type="button"
              data-testid="create-client-sol-toggle"
              aria-expanded={solOpen}
              onClick={() => setSolOpen((prev) => !prev)}
              className="flex w-full items-center justify-between text-left font-semibold text-slate-800 hover:text-brand"
            >
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
                Credenciales SUNAT SOL iniciales (opcional)
              </span>
              {solOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
              )}
            </button>
            {solOpen && (
              <div className="mt-2.5 grid gap-3 border-t border-slate-200 pt-2.5 sm:grid-cols-2">
                <label className="block font-medium text-slate-700">
                  Usuario SOL (opcional)
                  <input
                    type="text"
                    autoComplete="off"
                    data-testid="create-client-sol-username"
                    value={solUsername}
                    onChange={(e) => {
                      setLocalError(null);
                      setSolUsername(e.target.value);
                    }}
                    placeholder="Ej. MODDATOS o USUARIO1"
                    className={`tabular-fiscal ${clsField}`}
                  />
                </label>
                <label className="block font-medium text-slate-700">
                  Clave SOL inicial
                  <PasswordInput
                    testId="create-client-sol-secret"
                    toggleTestId="create-client-sol-secret-toggle"
                    autoComplete="new-password"
                    value={solSecret}
                    onChange={(e) => {
                      setLocalError(null);
                      setSolSecret(e.target.value);
                    }}
                    placeholder="Se cifrará al guardar"
                    inputClassName="tabular-fiscal w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 pr-9 text-xs text-slate-900 focus:border-brand focus:outline-none"
                  />
                </label>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            data-testid="create-client-cancel-btn"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancelar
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
    </div>
  );
}
