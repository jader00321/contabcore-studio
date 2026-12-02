import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Save, SlidersHorizontal } from 'lucide-react';
import type { UserRole } from '@contabcore/shared';
import type { ClientDynamicFieldItem } from '../../hooks/useWorkspaceStore';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import { formatUiErrorMessage } from '../../services/error-messages';

export interface DynamicFieldSaveEntry {
  fieldDefId: string;
  valueText: string | null;
}

export interface TabDynamicFieldsProps {
  fields: readonly ClientDynamicFieldItem[];
  userRole: UserRole;
  isContingencyOffline: boolean;
  onSaveFields: (changes: readonly DynamicFieldSaveEntry[]) => Promise<void>;
}

const buildDraftMap = (fields: readonly ClientDynamicFieldItem[]): Record<string, string | null> =>
  Object.fromEntries(fields.map((f) => [f.fieldDefId, f.valueText ?? null]));

/** Pestana 5 de Ficha 360: Campos Dinamicos con borrador local y guardado explicito. */
export function TabDynamicFields({
  fields,
  userRole,
  isContingencyOffline,
  onSaveFields,
}: TabDynamicFieldsProps) {
  const [draftValues, setDraftValues] = useState<Record<string, string | null>>(() =>
    buildDraftMap(fields),
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const fieldsSignature = useMemo(
    () => fields.map((f) => `${f.fieldDefId}:${f.valueText ?? ''}`).join('|'),
    [fields],
  );

  const latestFieldsRef = useRef(fields);
  latestFieldsRef.current = fields;

  useEffect(() => {
    setDraftValues(buildDraftMap(latestFieldsRef.current));
    setSaveError(null);
  }, [fieldsSignature]);

  const canEdit =
    (userRole === 'SUPERADMIN' || userRole === 'OPERATIONAL_ADMIN') && !isContingencyOffline;

  const dirtyChanges = useMemo<DynamicFieldSaveEntry[]>(() => {
    const out: DynamicFieldSaveEntry[] = [];
    for (const f of fields) {
      const nextVal = draftValues[f.fieldDefId] ?? null;
      const origVal = f.valueText ?? null;
      if (nextVal !== origVal) out.push({ fieldDefId: f.fieldDefId, valueText: nextVal });
    }
    return out;
  }, [draftValues, fields]);

  const hasChanges = dirtyChanges.length > 0;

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

  const updateDraft = (fieldDefId: string, nextVal: string | null) => {
    setSavedNotice(false);
    setSaveError(null);
    setDraftValues((prev) => ({ ...prev, [fieldDefId]: nextVal }));
  };

  const handleSave = async () => {
    if (!canEdit || !hasChanges || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSaveFields(dirtyChanges);
      setSavedNotice(true);
    } catch (err) {
      setSaveError(formatUiErrorMessage(err, 'No se pudieron guardar los campos dinámicos.'));
    } finally {
      setSaving(false);
    }
  };

  const statusText = saving
    ? 'Guardando...'
    : hasChanges
      ? 'Cambios sin guardar'
      : savedNotice
        ? 'Guardado'
        : 'Sin cambios';
  const statusCls = hasChanges
    ? 'border-amber-300 bg-amber-50 text-amber-950'
    : savedNotice
      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
      : 'border-slate-200 bg-slate-100 text-slate-700';

  return (
    <div data-testid="client-360-panel-dynamic" className="space-y-3 text-xs">
      <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <span
          data-testid="client-dynamic-save-status"
          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold ${statusCls}`}
        >
          {savedNotice && !hasChanges && <Check className="h-3 w-3" strokeWidth={2} />}
          {statusText}
        </span>
        {(userRole === 'SUPERADMIN' || userRole === 'OPERATIONAL_ADMIN') && (
          <button
            type="button"
            data-testid="client-dynamic-save-btn"
            disabled={!canEdit || !hasChanges || saving}
            title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : 'Guardar cambios pendientes'}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{saving ? 'Guardando...' : 'Guardar Cambios'}</span>
          </button>
        )}
      </div>

      {saveError && (
        <div
          role="alert"
          data-testid="client-dynamic-save-error"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800"
        >
          {saveError}
        </div>
      )}

      {fields.map((f) => {
        const val = draftValues[f.fieldDefId] ?? null;
        return (
          <label
            key={f.fieldDefId}
            className="block rounded-lg border border-slate-200 bg-white p-3"
          >
            <span className="mb-1 block font-semibold text-slate-800">{f.label}</span>
            {f.fieldType === 'BOOLEAN' ? (
              <input
                type="checkbox"
                disabled={!canEdit}
                title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
                checked={val === 'true' || val === '1'}
                onChange={(e) => updateDraft(f.fieldDefId, String(e.target.checked))}
                className="h-4 w-4 rounded border-slate-400"
              />
            ) : f.fieldType === 'SELECT' ? (
              <select
                disabled={!canEdit}
                title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
                value={val ?? ''}
                onChange={(e) => updateDraft(f.fieldDefId, e.target.value || null)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 disabled:bg-slate-100"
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
                type={
                  f.fieldType === 'NUMBER' ? 'number' : f.fieldType === 'DATE' ? 'date' : 'text'
                }
                disabled={!canEdit}
                title={isContingencyOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
                value={val ?? ''}
                onChange={(e) => updateDraft(f.fieldDefId, e.target.value || null)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 disabled:bg-slate-100"
              />
            )}
          </label>
        );
      })}
    </div>
  );
}
