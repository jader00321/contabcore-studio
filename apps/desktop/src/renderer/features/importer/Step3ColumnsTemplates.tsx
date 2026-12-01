import { useState } from 'react';
import { BookmarkPlus, Plus, ShieldCheck } from 'lucide-react';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import type {
  ColumnMappingRule,
  CustomFieldDefDraft,
  CustomFieldType,
  ImpliedTargetField,
  SheetInspectionReport,
} from './importer-ui-types';
import { getMaskedColumnSample, STATIC_MAPPING_OPTIONS } from './importer-wizard-helpers';

export interface Step3ColumnsTemplatesProps {
  sheets: readonly SheetInspectionReport[];
  activeSheetName: string;
  onSelectActiveSheet: (name: string) => void;
  columnsBySheet: Record<string, ColumnMappingRule[]>;
  customFields: readonly CustomFieldDefDraft[];
  isOffline: boolean;
  tplStatus: { saving: boolean; notice: string | null; error: string | null };
  onUpdateColumnRule: (sheet: string, colIdx: number, target: ImpliedTargetField) => void;
  onAddCustomField: (sheet: string, label: string, fieldType: CustomFieldType) => void;
  onSaveTemplate: (name: string, isDefault: boolean) => void;
  onPrev: () => void;
  onNext: () => void;
}

const TYPE_OPTIONS: ReadonlyArray<[CustomFieldType, string]> = [
  ['TEXT', 'Texto'],
  ['NUMBER', 'Número'],
  ['DATE', 'Fecha'],
  ['BOOLEAN', 'Sí / No'],
  ['SELECT', 'Lista de opciones'],
];
const INP = 'rounded border border-slate-300 bg-white px-2 py-1 text-xs';
const PRI = 'rounded bg-brand px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50';
const SEC =
  'inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800';
const TPL_B = `${SEC} border-brand text-brand disabled:opacity-50`;
const TD = 'tabular-fiscal px-3 py-2 text-slate-600';

/** Paso 3: mapeo inteligente de columnas, campos dinamicos y guardado de plantillas. */
export function Step3ColumnsTemplates(p: Step3ColumnsTemplatesProps) {
  const [panel, setPanel] = useState<'none' | 'custom' | 'tpl'>('none');
  const [label, setLabel] = useState('');
  const [type, setType] = useState<CustomFieldType>('TEXT');
  const [tplName, setTplName] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const sheet = p.sheets.find((s) => s.name === p.activeSheetName) ?? p.sheets[0];
  const cols = sheet ? (p.columnsBySheet[sheet.name] ?? sheet.columns) : [];
  const pct = cols.length
    ? Math.round((cols.filter((c) => c.confidence >= 0.8).length / cols.length) * 100)
    : 0;
  const tog = (k: 'custom' | 'tpl') => setPanel((v) => (v === k ? 'none' : k));
  const isCustom = panel === 'custom';

  const submitCustom = () => {
    if (!sheet || !label.trim()) return;
    p.onAddCustomField(sheet.name, label.trim(), type);
    setLabel('');
    setType('TEXT');
    setPanel('none');
  };

  const fb = p.tplStatus.notice || p.tplStatus.error;
  const fbCls = p.tplStatus.error
    ? 'border-red-300 bg-red-50 text-red-900'
    : 'border-emerald-300 bg-emerald-50 text-emerald-900';
  const allOpts: Array<[string, string]> = [
    ...STATIC_MAPPING_OPTIONS,
    ...p.customFields.map((f): [string, string] => [
      `custom:${f.fieldKey}`,
      `${f.label} (Campo personalizado)`,
    ]),
  ];
  const actDis = isCustom ? !label.trim() : p.isOffline || p.tplStatus.saving || !tplName.trim();
  const actClick = isCustom ? submitCustom : () => p.onSaveTemplate(tplName.trim(), isDefault);
  const tabCls = (n: string) =>
    `rounded-md px-3 py-1.5 font-semibold ${sheet?.name === n ? 'bg-brand text-white' : 'border border-slate-300 bg-white text-slate-700'}`;

  return (
    <div data-testid="importer-step-3" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 text-xs">
        <div className="flex flex-wrap gap-1.5">
          {p.sheets.map((s) => (
            <button
              key={s.name}
              type="button"
              onClick={() => p.onSelectActiveSheet(s.name)}
              className={tabCls(s.name)}
            >
              {s.name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="tabular-fiscal rounded bg-emerald-50 px-2 py-1 font-semibold text-emerald-800">
            Auto-detección: {pct}%
          </span>
          <button
            type="button"
            data-testid="importer-add-custom-field-btn"
            onClick={() => tog('custom')}
            className={SEC}
          >
            <Plus className="h-3.5 w-3.5" /> Nuevo Campo Dinámico
          </button>
          <button
            type="button"
            data-testid="importer-save-template-btn"
            disabled={p.isOffline}
            title={p.isOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
            onClick={() => tog('tpl')}
            className={TPL_B}
          >
            <BookmarkPlus className="h-3.5 w-3.5" /> Guardar como Plantilla Reutilizable
          </button>
        </div>
      </div>

      {panel !== 'none' && sheet && (
        <div
          data-testid={isCustom ? 'importer-custom-field-form' : 'importer-save-template-form'}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-brand-border bg-brand-soft p-2.5 text-xs"
        >
          <input
            data-testid={isCustom ? 'importer-custom-field-label' : 'importer-template-name-input'}
            value={isCustom ? label : tplName}
            onChange={(e) => (isCustom ? setLabel(e.target.value) : setTplName(e.target.value))}
            placeholder={
              isCustom ? 'Nombre del campo adicional' : 'Nombre de plantilla reutilizable'
            }
            className={`flex-1 ${INP}`}
          />
          {isCustom ? (
            <select
              data-testid="importer-custom-field-type"
              value={type}
              onChange={(e) => setType(e.target.value as CustomFieldType)}
              className={INP}
            >
              {TYPE_OPTIONS.map(([val, lbl]) => (
                <option key={val} value={val}>
                  {lbl}
                </option>
              ))}
            </select>
          ) : (
            <label className="inline-flex items-center gap-1 text-slate-700">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
              />{' '}
              Predeterminada
            </label>
          )}
          <button
            type="button"
            data-testid={isCustom ? 'importer-custom-field-submit' : 'importer-template-submit-btn'}
            disabled={actDis}
            onClick={actClick}
            className={PRI}
          >
            {isCustom ? 'Crear Campo' : 'Guardar Plantilla'}
          </button>
        </div>
      )}

      {fb && (
        <p
          className={`flex items-center gap-1.5 rounded border px-3 py-2 text-xs font-semibold ${fbCls}`}
        >
          {!p.tplStatus.error && <ShieldCheck className="h-4 w-4" />}
          {fb}
        </p>
      )}

      {sheet && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="px-3 py-2">Columna Excel</th>
                <th className="px-3 py-2">Muestra Real</th>
                <th className="px-3 py-2">Coincidencia</th>
                <th className="px-3 py-2">Campo ContabCore</th>
              </tr>
            </thead>
            <tbody>
              {cols.map((col) => (
                <tr key={col.columnIndex} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-semibold text-slate-900">{col.rawHeader}</td>
                  <td className={TD}>{getMaskedColumnSample(sheet, col)}</td>
                  <td className={TD}>{Math.round(col.confidence * 100)}%</td>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`Destino ${col.rawHeader}`}
                      data-testid={`importer-col-target-${col.columnIndex}`}
                      value={col.target}
                      onChange={(e) =>
                        p.onUpdateColumnRule(
                          sheet.name,
                          col.columnIndex,
                          e.target.value as ImpliedTargetField,
                        )
                      }
                      className={`w-full ${INP}`}
                    >
                      {allOpts.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-slate-200 pt-3">
        <button type="button" data-testid="importer-prev-btn" onClick={p.onPrev} className={SEC}>
          Paso 2
        </button>
        <button type="button" data-testid="importer-next-btn" onClick={p.onNext} className={PRI}>
          Ejecutar Limpieza y Revisión Final
        </button>
      </div>
    </div>
  );
}
