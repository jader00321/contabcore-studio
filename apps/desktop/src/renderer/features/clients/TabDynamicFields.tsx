import { SlidersHorizontal } from 'lucide-react';
import type { UserRole } from '@contabcore/shared';
import type { ClientDynamicFieldItem } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';

export interface TabDynamicFieldsProps {
  fields: readonly ClientDynamicFieldItem[];
  userRole: UserRole;
  isContingencyOffline: boolean;
  onUpdateFieldValue: (fieldDefId: string, valueText: string | null) => void;
}

/** Pestana 5 de Ficha 360: Campos Dinamicos tipados por estudio (custom_field_defs). */
export function TabDynamicFields({
  fields,
  userRole,
  isContingencyOffline,
  onUpdateFieldValue,
}: TabDynamicFieldsProps) {
  const canEdit =
    (userRole === 'SUPERADMIN' || userRole === 'OPERATIONAL_ADMIN') && !isContingencyOffline;

  if (fields.length === 0) {
    return (
      <div
        data-testid="client-360-tab-dynamic-empty"
        className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-8 text-center"
      >
        <SlidersHorizontal className="mb-2 h-7 w-7 text-slate-400" strokeWidth={1.75} />
        <p className="text-xs font-medium text-slate-600">
          Sin campos dinámicos configurados por el estudio.
        </p>
      </div>
    );
  }

  return (
    <div data-testid="client-360-panel-dynamic" className="space-y-3 text-xs">
      {fields.map((f) => (
        <label key={f.fieldDefId} className="block rounded-lg border border-slate-200 bg-white p-3">
          <span className="mb-1 block font-semibold text-slate-800">{f.label}</span>
          {f.fieldType === 'BOOLEAN' ? (
            <input
              type="checkbox"
              disabled={!canEdit}
              title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
              checked={f.valueText === 'true' || f.valueText === '1'}
              onChange={(e) => onUpdateFieldValue(f.fieldDefId, String(e.target.checked))}
              className="h-4 w-4 rounded border-slate-400"
            />
          ) : f.fieldType === 'SELECT' ? (
            <select
              disabled={!canEdit}
              title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
              value={f.valueText ?? ''}
              onChange={(e) => onUpdateFieldValue(f.fieldDefId, e.target.value || null)}
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5"
            >
              <option value="">Seleccionar...</option>
              {(f.options ?? []).map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          ) : (
            <input
              type={f.fieldType === 'NUMBER' ? 'number' : f.fieldType === 'DATE' ? 'date' : 'text'}
              disabled={!canEdit}
              title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
              value={f.valueText ?? ''}
              onChange={(e) => onUpdateFieldValue(f.fieldDefId, e.target.value || null)}
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 disabled:bg-slate-100"
            />
          )}
        </label>
      ))}
    </div>
  );
}
