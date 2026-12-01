import { useState, type FormEvent } from 'react';
import { Check, Copy, Pencil } from 'lucide-react';
import { formatPenCurrency, type UserRole } from '@contabcore/shared';
import type { BoardClientItem, Client360DetailBundle } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import { formatTaxRegimeLabel } from '../../services/ui-labels';

export interface TabTaxSummaryProps {
  client: BoardClientItem;
  detail: Client360DetailBundle;
  userRole: UserRole;
  isContingencyOffline: boolean;
  onSaveSummary: (patch: { telefono: string | null; direccion: string | null }) => void;
}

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
  const [telefono, setTelefono] = useState(client.telefono ?? '');
  const [direccion, setDireccion] = useState(detail.direccion ?? '');

  const canEdit = userRole === 'SUPERADMIN' || userRole === 'OPERATIONAL_ADMIN';
  const rentaFormatted =
    typeof detail.rentaAnualMonto === 'number'
      ? formatPenCurrency(detail.rentaAnualMonto)
      : 'No registrado';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || isContingencyOffline) return;
    onSaveSummary({
      telefono: telefono.trim() || null,
      direccion: direccion.trim() || null,
    });
    setEditing(false);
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
            onClick={() => setEditing((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Pencil className="h-3 w-3" strokeWidth={1.75} />
            <span>{editing ? 'Cancelar Edición' : 'Editar Ficha'}</span>
          </button>
        )}
      </div>

      <div className="grid gap-2 text-xs sm:grid-cols-2">
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">Régimen: </span>
          <strong className="text-slate-900">{formatTaxRegimeLabel(client.regimen)}</strong>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">PLAME: </span>
          <strong className="text-slate-900">{client.plameMode}</strong>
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
          <strong className="text-slate-900">{detail.pdt710Estado ?? 'NO_APLICA'}</strong>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">Renta Anual: </span>
          <strong className="tabular-fiscal text-slate-900">{rentaFormatted}</strong>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">Beneficiario Final: </span>
          <strong className="text-slate-900">{detail.beneficiarioFinal ? 'Afecto' : 'No'}</strong>
        </div>
        <div className="rounded border border-slate-200 bg-white p-2.5">
          <span className="text-slate-500">PRICO / Fracc.: </span>
          <strong className="text-slate-900">
            {client.esPrico ? 'PRICO' : 'Regular'} · {detail.fraccionamientoInfo ?? 'Sin fracc.'}
          </strong>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Datos Maestros y Bancarios
        </h3>
        {editing ? (
          <form
            onSubmit={handleSubmit}
            className="space-y-2 rounded-lg border border-brand-border bg-brand-soft p-3 text-xs"
          >
            <label className="block font-medium text-slate-700">
              Teléfono
              <input
                type="text"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                className="tabular-fiscal mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
            </label>
            <label className="block font-medium text-slate-700">
              Dirección Fiscal
              <input
                type="text"
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
            </label>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isContingencyOffline}
                title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
                className="rounded bg-brand px-3 py-1.5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Guardar Cambios
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-1.5">
            <CopyableValue label="DNI Titular" value={client.dniTitular} />
            <CopyableValue label="Teléfono" value={client.telefono} />
            <CopyableValue label="Dirección Fiscal" value={detail.direccion} />
            <CopyableValue label="Fecha de Inicio" value={detail.fechaInicio} />
            <CopyableValue label="Cuentas Bancarias" value={detail.cuentasBancarias} />
          </div>
        )}
      </div>
    </div>
  );
}
