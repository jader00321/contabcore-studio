import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Copy, Pencil } from 'lucide-react';
import {
  PLAME_MODES,
  TAX_REGIMES,
  formatPenCurrency,
  type PlameMode,
  type TaxRegime,
  type UserRole,
} from '@contabcore/shared';
import type { BoardClientItem, Client360DetailBundle } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import type { UpdateClientSummaryPatch } from '../../services/desktop-bridge';
import { formatUiErrorMessage } from '../../services/error-messages';
import {
  formatPdt710Label,
  formatPlameModeLabel,
  formatTaxRegimeOptionLabel,
} from '../../services/ui-labels';

export interface TabTaxSummaryProps {
  client: BoardClientItem;
  detail: Client360DetailBundle;
  userRole: UserRole;
  isContingencyOffline: boolean;
  onSaveSummary: (patch: UpdateClientSummaryPatch) => Promise<void>;
}

const PDT_710_OPTIONS = ['NO_APLICA', 'PENDIENTE', 'PRESENTADO', 'EXONERADO'] as const;

interface SummaryDraft {
  regimen: TaxRegime;
  plameMode: PlameMode;
  esPrico: boolean;
  sireAfecto: boolean;
  sireAfectoDesde: string;
  acreditacionMypeFecha: string;
  pdt710Estado: (typeof PDT_710_OPTIONS)[number];
  rentaAnualMonto: string;
  beneficiarioFinal: boolean;
  fraccionamientoInfo: string;
  dniTitular: string;
  telefono: string;
  direccion: string;
  fechaInicio: string;
  cuentasBancarias: string;
}

const buildDraft = (client: BoardClientItem, detail: Client360DetailBundle): SummaryDraft => ({
  regimen: client.regimen,
  plameMode: client.plameMode,
  esPrico: client.esPrico,
  sireAfecto: client.sireAfecto,
  sireAfectoDesde: detail.sireAfectoDesde ?? '',
  acreditacionMypeFecha: detail.acreditacionMypeFecha ?? '',
  pdt710Estado: detail.pdt710Estado ?? 'NO_APLICA',
  rentaAnualMonto: typeof detail.rentaAnualMonto === 'number' ? String(detail.rentaAnualMonto) : '',
  beneficiarioFinal: Boolean(detail.beneficiarioFinal),
  fraccionamientoInfo: detail.fraccionamientoInfo ?? '',
  dniTitular: client.dniTitular ?? '',
  telefono: client.telefono ?? '',
  direccion: detail.direccion ?? '',
  fechaInicio: detail.fechaInicio ?? '',
  cuentasBancarias: detail.cuentasBancarias ?? '',
});

const INP = 'mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900';

function CopyableValue({ label, value }: { label: string; value: string | null | undefined }) {
  const [copied, setCopied] = useState(false);
  const text = value?.trim() || 'No registrado';
  return (
    <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
      <div className="min-w-0">
        <span className="text-slate-500">{label}: </span>
        <span className="tabular-fiscal font-semibold text-slate-900">{text}</span>
      </div>
      {value && (
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(value).catch(() => undefined);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          aria-label={`Copiar ${label}`}
          className="ml-2 shrink-0 rounded border border-slate-300 bg-white p-1 hover:bg-slate-100"
        >
          {copied ? (
            <Check className="h-3 w-3 text-emerald-700" strokeWidth={1.75} />
          ) : (
            <Copy className="h-3 w-3 text-slate-600" strokeWidth={1.75} />
          )}
        </button>
      )}
    </div>
  );
}

/** Pestana 1 de Ficha 360: Resumen Tributario Peruano y Datos Maestros (DOC-05 §5.3). */
export function TabTaxSummary({
  client,
  detail,
  userRole,
  isContingencyOffline,
  onSaveSummary,
}: TabTaxSummaryProps) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draft, setDraft] = useState<SummaryDraft>(() => buildDraft(client, detail));

  const latestRef = useRef({ client, detail });
  latestRef.current = { client, detail };

  useEffect(() => {
    setEditing(false);
    setSaveError(null);
    setDraft(buildDraft(latestRef.current.client, latestRef.current.detail));
  }, [client.id]);

  const canEdit = userRole === 'SUPERADMIN' || userRole === 'OPERATIONAL_ADMIN';
  const rentaFormatted =
    typeof detail.rentaAnualMonto === 'number'
      ? formatPenCurrency(detail.rentaAnualMonto)
      : 'No registrado';

  const toggleEditing = () => {
    setSaveError(null);
    if (!editing) {
      setDraft(buildDraft(client, detail));
      setEditing(true);
    } else {
      setEditing(false);
    }
  };

  const setField = <K extends keyof SummaryDraft>(key: K, val: SummaryDraft[K]) =>
    setDraft((prev) => ({ ...prev, [key]: val }));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || isContingencyOffline || saving) return;
    const cleanDni = draft.dniTitular.trim();
    if (cleanDni && !/^\d{8}$/.test(cleanDni)) {
      return setSaveError('El DNI del titular debe tener exactamente 8 dígitos numéricos.');
    }
    const rawRenta = draft.rentaAnualMonto.trim();
    const parsedRenta = rawRenta === '' ? null : Number(rawRenta);
    if (parsedRenta !== null && (!Number.isFinite(parsedRenta) || parsedRenta < 0)) {
      return setSaveError('La Renta Anual debe ser un monto numérico positivo.');
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onSaveSummary({
        regimen: draft.regimen,
        plameMode: draft.plameMode,
        esPrico: draft.esPrico,
        sireAfecto: draft.sireAfecto,
        sireAfectoDesde: draft.sireAfecto ? draft.sireAfectoDesde.trim() || null : null,
        acreditacionMypeFecha: draft.acreditacionMypeFecha.trim() || null,
        pdt710Estado: draft.pdt710Estado,
        rentaAnualMonto: parsedRenta,
        beneficiarioFinal: draft.beneficiarioFinal,
        fraccionamientoInfo: draft.fraccionamientoInfo.trim() || null,
        dniTitular: cleanDni || null,
        telefono: draft.telefono.trim() || null,
        direccion: draft.direccion.trim() || null,
        fechaInicio: draft.fechaInicio.trim() || null,
        cuentasBancarias: draft.cuentasBancarias.trim() || null,
      });
      setEditing(false);
    } catch (err) {
      setSaveError(formatUiErrorMessage(err, 'No se pudo actualizar la Ficha Tributaria.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid="client-360-panel-summary" className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Atributos Tributarios
        </h3>
        {canEdit && (
          <button
            type="button"
            data-testid="client-edit-summary-btn"
            disabled={isContingencyOffline}
            title={
              isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : 'Editar datos maestros de la ficha'
            }
            onClick={toggleEditing}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Pencil className="h-3 w-3" strokeWidth={1.75} />
            <span>{editing ? 'Cancelar Edición' : 'Editar Ficha'}</span>
          </button>
        )}
      </div>

      {!editing ? (
        <>
          <div className="grid gap-2 text-xs sm:grid-cols-2">
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <span className="text-slate-500">Régimen: </span>
              <strong className="text-slate-900">
                {formatTaxRegimeOptionLabel(client.regimen)}
              </strong>
            </div>
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <span className="text-slate-500">PLAME: </span>
              <strong className="text-slate-900">{formatPlameModeLabel(client.plameMode)}</strong>
            </div>
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <span className="text-slate-500">SIRE Afecto: </span>
              <strong className="text-slate-900">
                {client.sireAfecto ? `Sí (${detail.sireAfectoDesde ?? 'Activo'})` : 'No'}
              </strong>
            </div>
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <span className="text-slate-500">Acreditación MYPE: </span>
              <strong className="tabular-fiscal text-slate-900">
                {detail.acreditacionMypeFecha ?? 'No registrada'}
              </strong>
            </div>
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <span className="text-slate-500">PDT 710: </span>
              <strong className="text-slate-900">{formatPdt710Label(detail.pdt710Estado)}</strong>
            </div>
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <span className="text-slate-500">Renta Anual: </span>
              <strong className="tabular-fiscal text-slate-900">{rentaFormatted}</strong>
            </div>
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <span className="text-slate-500">Beneficiario Final: </span>
              <strong className="text-slate-900">
                {detail.beneficiarioFinal ? 'Afecto' : 'No'}
              </strong>
            </div>
            <div className="rounded border border-slate-200 bg-white p-2.5">
              <span className="text-slate-500">PRICO / Fraccionamiento: </span>
              <strong className="text-slate-900">
                {client.esPrico ? 'PRICO' : 'Regular'} ·{' '}
                {detail.fraccionamientoInfo ?? 'Sin fraccionamiento'}
              </strong>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Datos Maestros y Bancarios
            </h3>
            <div className="space-y-1.5">
              <CopyableValue label="DNI Titular" value={client.dniTitular} />
              <CopyableValue label="Teléfono" value={client.telefono} />
              <CopyableValue label="Dirección Fiscal" value={detail.direccion} />
              <CopyableValue label="Fecha de Inicio" value={detail.fechaInicio} />
              <CopyableValue label="Cuentas Bancarias" value={detail.cuentasBancarias} />
            </div>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          data-testid="summary-edit-form"
          className="space-y-2.5 rounded-lg border border-brand-border bg-brand-soft p-3 text-xs"
        >
          {saveError && (
            <div
              role="alert"
              data-testid="summary-edit-error"
              className="rounded border border-red-300 bg-red-50 px-2.5 py-1.5 text-red-900"
            >
              {saveError}
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block font-medium text-slate-700">
              Régimen Tributario
              <select
                data-testid="summary-edit-regimen"
                value={draft.regimen}
                onChange={(e) => setField('regimen', e.target.value as TaxRegime)}
                className={INP}
              >
                {TAX_REGIMES.map((r) => (
                  <option key={r} value={r}>
                    {formatTaxRegimeOptionLabel(r)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block font-medium text-slate-700">
              Modalidad PLAME
              <select
                data-testid="summary-edit-plame"
                value={draft.plameMode}
                onChange={(e) => setField('plameMode', e.target.value as PlameMode)}
                className={INP}
              >
                {PLAME_MODES.map((m) => (
                  <option key={m} value={m}>
                    {formatPlameModeLabel(m)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block font-medium text-slate-700">
              PDT 710 (Renta Anual)
              <select
                data-testid="summary-edit-pdt710"
                value={draft.pdt710Estado}
                onChange={(e) =>
                  setField('pdt710Estado', e.target.value as SummaryDraft['pdt710Estado'])
                }
                className={INP}
              >
                {PDT_710_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {formatPdt710Label(opt)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block font-medium text-slate-700">
              Renta Anual (S/)
              <input
                type="number"
                step="0.01"
                min="0"
                data-testid="summary-edit-renta-anual"
                value={draft.rentaAnualMonto}
                onChange={(e) => setField('rentaAnualMonto', e.target.value)}
                placeholder="Ej. 12450.50"
                className={`tabular-fiscal ${INP}`}
              />
            </label>
            <label className="block font-medium text-slate-700">
              Acreditación MYPE
              <input
                type="date"
                data-testid="summary-edit-mype-fecha"
                value={draft.acreditacionMypeFecha}
                onChange={(e) => setField('acreditacionMypeFecha', e.target.value)}
                className={`tabular-fiscal ${INP}`}
              />
            </label>
            <label className="block font-medium text-slate-700">
              SIRE Afecto Desde
              <input
                type="date"
                disabled={!draft.sireAfecto}
                data-testid="summary-edit-sire-desde"
                value={draft.sireAfectoDesde}
                onChange={(e) => setField('sireAfectoDesde', e.target.value)}
                className={`tabular-fiscal ${INP} disabled:bg-slate-100`}
              />
            </label>
            <label className="block font-medium text-slate-700">
              Fraccionamiento SUNAT
              <input
                type="text"
                data-testid="summary-edit-fraccionamiento"
                value={draft.fraccionamientoInfo}
                onChange={(e) => setField('fraccionamientoInfo', e.target.value)}
                placeholder="Ej. Art. 36 vigente (24 cuotas)"
                className={INP}
              />
            </label>
            <label className="block font-medium text-slate-700">
              DNI Titular (8 dígitos)
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                data-testid="summary-edit-dni"
                value={draft.dniTitular}
                onChange={(e) =>
                  setField('dniTitular', e.target.value.replace(/\D/g, '').slice(0, 8))
                }
                className={`tabular-fiscal ${INP}`}
              />
            </label>
            <label className="block font-medium text-slate-700">
              Teléfono
              <input
                type="text"
                data-testid="summary-edit-telefono"
                value={draft.telefono}
                onChange={(e) => setField('telefono', e.target.value)}
                className={`tabular-fiscal ${INP}`}
              />
            </label>
            <label className="block font-medium text-slate-700">
              Fecha de Inicio
              <input
                type="date"
                data-testid="summary-edit-fecha-inicio"
                value={draft.fechaInicio}
                onChange={(e) => setField('fechaInicio', e.target.value)}
                className={`tabular-fiscal ${INP}`}
              />
            </label>
            <label className="block font-medium text-slate-700 sm:col-span-2">
              Dirección Fiscal
              <input
                type="text"
                data-testid="summary-edit-direccion"
                value={draft.direccion}
                onChange={(e) => setField('direccion', e.target.value)}
                className={INP}
              />
            </label>
            <label className="block font-medium text-slate-700 sm:col-span-2">
              Cuentas Bancarias y Detracciones BN
              <input
                type="text"
                data-testid="summary-edit-cuentas-bancarias"
                value={draft.cuentasBancarias}
                onChange={(e) => setField('cuentasBancarias', e.target.value)}
                placeholder="Ej. BN Detrac. 00-631-045123 / BCP CCI..."
                className={INP}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded border border-slate-200 bg-white px-2.5 py-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                data-testid="summary-edit-sire"
                checked={draft.sireAfecto}
                onChange={(e) => setField('sireAfecto', e.target.checked)}
                className="h-3.5 w-3.5 accent-brand"
              />
              SIRE Afecto
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                data-testid="summary-edit-prico"
                checked={draft.esPrico}
                onChange={(e) => setField('esPrico', e.target.checked)}
                className="h-3.5 w-3.5 accent-brand"
              />
              PRICO
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                data-testid="summary-edit-beneficiario-final"
                checked={draft.beneficiarioFinal}
                onChange={(e) => setField('beneficiarioFinal', e.target.checked)}
                className="h-3.5 w-3.5 accent-brand"
              />
              Beneficiario Final Afecto
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              data-testid="summary-edit-save-btn"
              disabled={isContingencyOffline || saving}
              title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
              className="rounded bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Guardando...' : 'Guardar Cambios'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
