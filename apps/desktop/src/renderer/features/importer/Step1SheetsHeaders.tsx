import { useState } from 'react';
import { FileSpreadsheet, HelpCircle, Layers, Upload } from 'lucide-react';
import { InfoTip } from '../../components/InfoTip';
import { formatRowCount } from '../../services/ui-labels';
import type {
  ColumnMappingRule,
  ImportTemplateRecord,
  SheetProfile,
  SheetStep1Config,
  WorkbookInspectionResult,
} from './importer-ui-types';
import { isEmptyAutoColumn, isSecretColumnRule } from './importer-column-helpers';

export type { SheetStep1Config } from './importer-ui-types';

export interface Step1SheetsHeadersProps {
  inspection: WorkbookInspectionResult;
  templates: readonly ImportTemplateRecord[];
  selectedTemplateId: string | null;
  sheetConfigs: Record<string, SheetStep1Config>;
  columnsBySheet?: Record<string, ColumnMappingRule[]>;
  isReinspecting?: boolean;
  activeSheetName: string;
  onSelectActiveSheet: (sheetName: string) => void;
  onSelectTemplate: (templateId: string | null) => void;
  onChangeSheetConfig: (sheet: string, patch: Partial<SheetStep1Config>) => void;
  onChangeFile: () => void;
  onNext: () => void;
}

const PROFILES: ReadonlyArray<[SheetProfile, string]> =
  'PRINCIPAL_ACTIVOS_BAJA:Principal (Activos / Baja)|EN_TRAMITE:En Trámite (Sin RUC)|RTA_4TA:Renta 4ta Categoría|ESTUDIO_EXTERNO:Estudio Externo|IGNORAR:Ignorar Pestaña'
    .split('|')
    .map((s) => s.split(':') as [SheetProfile, string]);
const SEL = 'rounded border border-slate-300 bg-white px-2 py-1 text-xs';

/** Paso 1: pestañas detectadas, perfil base, plantilla y cabeceras desplazadas/fusionadas. */
export function Step1SheetsHeaders(p: Step1SheetsHeadersProps) {
  const { inspection, templates, selectedTemplateId, sheetConfigs, activeSheetName } = p;
  const [showTwoLevelHelp, setShowTwoLevelHelp] = useState(false);
  const active = inspection.sheets.find((s) => s.name === activeSheetName) ?? inspection.sheets[0];
  const cfg = active ? sheetConfigs[active.name] : undefined;
  const hasActive = inspection.sheets.some(
    (s) => (sheetConfigs[s.name]?.profile ?? s.suggestedProfile) !== 'IGNORAR',
  );
  const maxRow = active ? Math.min(15, Math.max(active.totalRows, 3)) : 3;
  const rowOpts = Array.from({ length: maxRow }, (_, i) => i + 1);

  const allCols = active ? (p.columnsBySheet?.[active.name] ?? active.columns) : [];
  let relevantLen = allCols.length;
  if (active) {
    while (relevantLen > 1 && isEmptyAutoColumn(active, allCols[relevantLen - 1]!)) {
      relevantLen--;
    }
  }
  const cols = allCols.slice(0, Math.min(25, relevantLen));
  const up = (patch: Partial<SheetStep1Config>) =>
    active && p.onChangeSheetConfig(active.name, patch);

  return (
    <div data-testid="importer-step-1" className="space-y-4">
      <p
        data-testid="importer-step-guide"
        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
      >
        Paso 1 de 4: Selecciona las hojas a importar y verifica en qué fila están los títulos de las
        columnas.
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-emerald-700" strokeWidth={1.75} />
          <span className="font-bold text-slate-900">{inspection.fileName}</span>
          <span className="tabular-fiscal text-slate-600">
            {inspection.sheetCount} hojas · Archivo verificado ({inspection.fileSha256.slice(0, 10)}
            )
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Plantilla guardada"
            data-testid="importer-template-select"
            value={selectedTemplateId ?? ''}
            onChange={(e) => p.onSelectTemplate(e.target.value || null)}
            className={SEL}
          >
            <option value="">Plantilla: Detección automática</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <InfoTip
            testId="importer-template-infotip"
            align="end"
            label="Ayuda sobre plantillas de importación"
            content="Detección automática analiza su Excel cada vez. Si elige una plantilla guardada, aplica al instante el mapeo de columnas y reglas de colores de un formato previo."
          />
          <button
            type="button"
            onClick={p.onChangeFile}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700"
          >
            <Upload className="h-3.5 w-3.5" /> Cambiar archivo
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-5">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
            <Layers className="h-3.5 w-3.5" /> Pestañas ({inspection.sheets.length})
          </h3>
          {inspection.sheets.map((s) => {
            const prof = sheetConfigs[s.name]?.profile ?? s.suggestedProfile;
            const cls =
              active?.name === s.name ? 'border-brand bg-brand-soft' : 'border-slate-200 bg-white';
            return (
              <div key={s.name} className={`rounded-lg border p-2.5 text-xs ${cls}`}>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => p.onSelectActiveSheet(s.name)}
                    className="truncate font-bold text-slate-900 hover:underline"
                  >
                    {s.name}
                  </button>
                  <span className="tabular-fiscal shrink-0 text-[11px] text-slate-600">
                    {formatRowCount(s.dataRowCount ?? s.totalRows)} con datos
                    {s.visibility !== 'visible' ? ` (${s.visibility})` : ''}
                  </span>
                </div>
                <select
                  aria-label={`Perfil de hoja ${s.name}`}
                  data-testid={`importer-sheet-profile-${s.name}`}
                  value={prof}
                  onChange={(e) =>
                    p.onChangeSheetConfig(s.name, { profile: e.target.value as SheetProfile })
                  }
                  className={`mt-2 w-full ${SEL}`}
                >
                  {PROFILES.map(([v, lbl]) => (
                    <option key={v} value={v}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>

        <div className="space-y-3 lg:col-span-7">
          {active && cfg && (
            <>
              <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 font-medium text-slate-700">
                    Cabecera:
                    <select
                      aria-label="Fila cabecera"
                      data-testid="importer-header-row-select"
                      value={cfg.headerRowIndex}
                      onChange={(e) => {
                        const nextHeader = Number(e.target.value);
                        up({
                          headerRowIndex: nextHeader,
                          subHeaderRowIndex:
                            cfg.subHeaderRowIndex !== null && nextHeader + 1 <= active.totalRows
                              ? nextHeader + 1
                              : null,
                        });
                      }}
                      className={SEL}
                    >
                      {rowOpts.map((r) => (
                        <option key={r} value={r}>
                          Fila {r}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <label className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                      <input
                        type="checkbox"
                        data-testid="importer-two-level-header-checkbox"
                        checked={cfg.subHeaderRowIndex !== null}
                        disabled={cfg.headerRowIndex + 1 > active.totalRows}
                        onChange={(e) =>
                          up({
                            subHeaderRowIndex:
                              e.target.checked && cfg.headerRowIndex + 1 <= active.totalRows
                                ? cfg.headerRowIndex + 1
                                : null,
                          })
                        }
                      />
                      Títulos en 2 filas combinadas
                    </label>
                    <button
                      type="button"
                      data-testid="importer-two-level-help-btn"
                      aria-label="Ayuda sobre títulos en 2 filas combinadas"
                      title="¿Cuándo usar títulos en 2 filas combinadas?"
                      onClick={() => setShowTwoLevelHelp((v) => !v)}
                      className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 bg-slate-50 text-slate-600 hover:bg-slate-100"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {p.isReinspecting && (
                      <span className="text-[11px] font-medium text-slate-500">
                        Recalculando columnas...
                      </span>
                    )}
                    {cfg.subHeaderRowIndex !== null && (
                      <span
                        data-testid="importer-header-span-badge"
                        className="rounded bg-brand-soft-hover px-2 py-0.5 text-[11px] font-semibold text-brand-text"
                      >
                        Filas {cfg.headerRowIndex}-{cfg.subHeaderRowIndex}
                      </span>
                    )}
                    {cfg.subHeaderRowIndex !== null &&
                      active.subHeaderRowIndex === cfg.subHeaderRowIndex && (
                        <span
                          data-testid="importer-auto-subhead-badge"
                          className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900"
                        >
                          Detectado automáticamente
                        </span>
                      )}
                  </div>
                </div>
                {showTwoLevelHelp && (
                  <p
                    data-testid="importer-two-level-help-box"
                    className="rounded border border-brand-border bg-brand-soft px-2.5 py-1.5 text-[11px] text-brand-text"
                  >
                    Déjelo marcado si su Excel agrupa columnas con un título arriba y sub-títulos
                    abajo, como AFP NET -&gt; Usuario / Clave.
                  </p>
                )}
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="sticky left-0 z-10 border-r border-slate-200 bg-slate-100 px-2 py-1.5">
                        Fila
                      </th>
                      {cols.map((c) => (
                        <th
                          key={c.columnIndex}
                          className="whitespace-nowrap px-2 py-1.5 font-semibold"
                        >
                          {c.rawHeader}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {active.previewRows.slice(0, 15).map((row) => {
                      const isHdr =
                        row.rowNumber === cfg.headerRowIndex ||
                        (cfg.subHeaderRowIndex !== null && row.rowNumber === cfg.subHeaderRowIndex);
                      return (
                        <tr
                          key={row.rowNumber}
                          data-header-active={isHdr ? 'true' : 'false'}
                          className={`border-t border-slate-100 ${isHdr ? 'bg-brand-soft font-semibold text-brand-text' : ''}`}
                        >
                          <td
                            className={`tabular-fiscal sticky left-0 z-10 border-r border-slate-200 px-2 py-1 ${
                              isHdr
                                ? 'bg-brand-soft font-semibold text-brand-text'
                                : 'bg-white text-slate-600'
                            }`}
                          >
                            {row.rowNumber}
                          </td>
                          {cols.map((c) => {
                            const rawCell = row.values[c.columnIndex - 1] ?? '';
                            const cellDisplay =
                              !isHdr && rawCell && isSecretColumnRule(c) ? '••••••' : rawCell;
                            return (
                              <td key={c.columnIndex} className="max-w-[140px] truncate px-2 py-1">
                                {cellDisplay}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="flex justify-end border-t border-slate-200 pt-3">
        <button
          type="button"
          data-testid="importer-next-btn"
          disabled={!hasActive}
          onClick={p.onNext}
          className="cc-btn-press rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
        >
          Continuar a Paso 2 (Colores y Divisores)
        </button>
      </div>
    </div>
  );
}
