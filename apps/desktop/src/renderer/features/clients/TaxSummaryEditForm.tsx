import { useState, type FormEvent } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import {
  PLAME_MODES,
  ROLE_CAPABILITIES,
  TAX_REGIMES,
  type PlameMode,
  type TaxRegime,
  type UserRole,
} from '@contabcore/shared';
import type { ClientTagDto } from '@contabcore/shared/contracts/api';
import type { DrawerSummaryDraft } from '../../hooks/useDrawerDraftStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import {
  formatPdt710Label,
  formatPlameModeLabel,
  formatTaxRegimeOptionLabel,
  formatUserRoleLabel,
} from '../../services/ui-labels';

export const PDT_710_OPTIONS = ['NO_APLICA', 'PENDIENTE', 'PRESENTADO', 'EXONERADO'] as const;

export interface AssignableUserItem {
  id: string;
  fullName: string;
  role: string;
  isActive: boolean;
}

export interface TaxSummaryEditFormProps {
  draft: DrawerSummaryDraft;
  userRole: UserRole;
  isContingencyOffline: boolean;
  saving: boolean;
  saveError: string | null;
  tagsCatalog: ClientTagDto[];
  assignableUsers: AssignableUserItem[];
  fallbackAssigneeName?: string | null;
  onChangeField: <K extends keyof DrawerSummaryDraft>(key: K, val: DrawerSummaryDraft[K]) => void;
  onToggleTag: (tagId: string) => void;
  onCreateTag?: (name: string) => Promise<void>;
  onCancel: () => void;
  onDiscard: () => void;
  onSubmit: (e: FormEvent) => void;
}

const INP = 'mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900';

/** Formulario editable de Resumen Tributario, Identidad, Responsable y Etiquetas (UAT-12B). */
export function TaxSummaryEditForm({
  draft,
  userRole,
  isContingencyOffline,
  saving,
  saveError,
  tagsCatalog,
  assignableUsers,
  fallbackAssigneeName,
  onChangeField,
  onToggleTag,
  onCreateTag,
  onCancel,
  onDiscard,
  onSubmit,
}: TaxSummaryEditFormProps) {
  const [newTagName, setNewTagName] = useState('');
  const [creatingTag, setCreatingTag] = useState(false);

  const canAssignPortfolio =
    ROLE_CAPABILITIES[userRole].canAssignPortfolios && !isContingencyOffline;
  const activeAssignees = assignableUsers.filter((u) => u.isActive && u.role !== 'TECH_SUPPORT');

  const handleAddNewTag = async () => {
    const clean = newTagName.trim();
    if (!clean || !onCreateTag || creatingTag) return;
    setCreatingTag(true);
    try {
      await onCreateTag(clean);
      setNewTagName('');
    } finally {
      setCreatingTag(false);
    }
  };

  return (
    <form
      onSubmit={onSubmit}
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
        <label className="block font-medium text-slate-700 sm:col-span-2">
          Razón Social / Nombre
          <input
            type="text"
            required
            minLength={2}
            data-testid="summary-edit-razon-social"
            value={draft.razonSocial}
            onChange={(e) => onChangeField('razonSocial', e.target.value)}
            className={INP}
          />
        </label>
        <label className="block font-medium text-slate-700 sm:col-span-2">
          Nombre Comercial
          <input
            type="text"
            data-testid="summary-edit-nombre-comercial"
            value={draft.nombreComercial}
            onChange={(e) => onChangeField('nombreComercial', e.target.value)}
            placeholder="Opcional"
            className={INP}
          />
        </label>
        <label className="block font-medium text-slate-700">
          Régimen Tributario
          <select
            data-testid="summary-edit-regimen"
            value={draft.regimen}
            onChange={(e) => onChangeField('regimen', e.target.value as TaxRegime)}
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
            onChange={(e) => onChangeField('plameMode', e.target.value as PlameMode)}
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
              onChangeField('pdt710Estado', e.target.value as DrawerSummaryDraft['pdt710Estado'])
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
            onChange={(e) => onChangeField('rentaAnualMonto', e.target.value)}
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
            onChange={(e) => onChangeField('acreditacionMypeFecha', e.target.value)}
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
            onChange={(e) => onChangeField('sireAfectoDesde', e.target.value)}
            className={`tabular-fiscal ${INP} disabled:bg-slate-100`}
          />
        </label>
        <label className="block font-medium text-slate-700">
          Fraccionamiento SUNAT
          <input
            type="text"
            data-testid="summary-edit-fraccionamiento"
            value={draft.fraccionamientoInfo}
            onChange={(e) => onChangeField('fraccionamientoInfo', e.target.value)}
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
              onChangeField('dniTitular', e.target.value.replace(/\D/g, '').slice(0, 8))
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
            onChange={(e) => onChangeField('telefono', e.target.value)}
            className={`tabular-fiscal ${INP}`}
          />
        </label>
        <label className="block font-medium text-slate-700">
          Fecha de Inicio
          <input
            type="date"
            data-testid="summary-edit-fecha-inicio"
            value={draft.fechaInicio}
            onChange={(e) => onChangeField('fechaInicio', e.target.value)}
            className={`tabular-fiscal ${INP}`}
          />
        </label>
        <label className="block font-medium text-slate-700 sm:col-span-2">
          Responsable de Cartera
          <select
            data-testid="summary-edit-assigned-user"
            disabled={!canAssignPortfolio}
            value={draft.assignedUserId}
            onChange={(e) => {
              onChangeField('assignedUserId', e.target.value);
              onChangeField('assignedUserTouched', true);
            }}
            className={`${INP} disabled:cursor-not-allowed disabled:bg-slate-100`}
          >
            <option value="">Sin asignar</option>
            {draft.assignedUserId &&
              !activeAssignees.some((u) => u.id === draft.assignedUserId) && (
                <option value={draft.assignedUserId}>
                  {fallbackAssigneeName ?? 'Responsable actual'}
                </option>
              )}
            {activeAssignees.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName} ({formatUserRoleLabel(u.role)})
              </option>
            ))}
          </select>
          {!ROLE_CAPABILITIES[userRole].canAssignPortfolios && (
            <span className="mt-0.5 block text-[11px] text-slate-500">
              Solo Gerencia o Contador Principal puede reasignar responsable.
            </span>
          )}
        </label>
        <label className="block font-medium text-slate-700 sm:col-span-2">
          Dirección Fiscal
          <input
            type="text"
            data-testid="summary-edit-direccion"
            value={draft.direccion}
            onChange={(e) => onChangeField('direccion', e.target.value)}
            className={INP}
          />
        </label>
        <label className="block font-medium text-slate-700 sm:col-span-2">
          Cuentas Bancarias y Detracciones BN
          <input
            type="text"
            data-testid="summary-edit-cuentas-bancarias"
            value={draft.cuentasBancarias}
            onChange={(e) => onChangeField('cuentasBancarias', e.target.value)}
            placeholder="Ej. BN Detrac. 00-631-045123 / BCP CCI..."
            className={INP}
          />
        </label>
      </div>

      <div className="space-y-1.5 rounded border border-slate-200 bg-white px-2.5 py-2">
        <span className="block font-medium text-slate-700">Etiquetas del Contribuyente</span>
        <div className="flex flex-wrap gap-1.5">
          {tagsCatalog.length === 0 ? (
            <span className="text-[11px] text-slate-500">Sin etiquetas registradas aún.</span>
          ) : (
            tagsCatalog.map((tag) => {
              const selected = draft.tagIds.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  data-testid={`summary-edit-tag-${tag.id}`}
                  onClick={() => onToggleTag(tag.id)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                    selected
                      ? 'border-brand bg-brand text-white'
                      : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {tag.name}
                </button>
              );
            })
          )}
        </div>
        {onCreateTag && (
          <div className="flex items-center gap-1.5 pt-1">
            <input
              type="text"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              data-testid="summary-edit-new-tag-input"
              placeholder="Nueva etiqueta..."
              maxLength={60}
              className="w-44 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
            />
            <button
              type="button"
              disabled={!newTagName.trim() || creatingTag || isContingencyOffline}
              data-testid="summary-edit-create-tag-btn"
              onClick={() => void handleAddNewTag()}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <Plus className="h-3 w-3" />
              <span>Crear</span>
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4 rounded border border-slate-200 bg-white px-2.5 py-2">
        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
          <input
            type="checkbox"
            data-testid="summary-edit-sire"
            checked={draft.sireAfecto}
            onChange={(e) => onChangeField('sireAfecto', e.target.checked)}
            className="h-3.5 w-3.5 accent-brand"
          />
          SIRE Afecto
        </label>
        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
          <input
            type="checkbox"
            data-testid="summary-edit-prico"
            checked={draft.esPrico}
            onChange={(e) => onChangeField('esPrico', e.target.checked)}
            className="h-3.5 w-3.5 accent-brand"
          />
          PRICO
        </label>
        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
          <input
            type="checkbox"
            data-testid="summary-edit-beneficiario-final"
            checked={draft.beneficiarioFinal}
            onChange={(e) => onChangeField('beneficiarioFinal', e.target.checked)}
            className="h-3.5 w-3.5 accent-brand"
          />
          Beneficiario Final Afecto
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          data-testid="summary-edit-discard-btn"
          onClick={onDiscard}
          className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-900 hover:bg-amber-100"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Descartar cambios</span>
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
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
      </div>
    </form>
  );
}
