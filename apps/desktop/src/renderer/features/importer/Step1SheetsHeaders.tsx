import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Layers, SlidersHorizontal } from 'lucide-react';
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
import { buildStep1TranquilityBanner } from './importer-wizard-helpers';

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
  onChangeFile?: () => void;
  onNext: () => void;
}

const PROFILES: ReadonlyArray<[SheetProfile, string]> = [
  ['PRINCIPAL_ACTIVOS_BAJA', 'Cartera Principal (Activos, Suspendidos y Bajas)'],
  ['EN_TRAMITE', 'Empresas En Trámite (Aún sin RUC)'],
  ['RTA_4TA', 'Independientes (Renta 4ta Categoría)'],
  ['ESTUDIO_EXTERNO', 'Otro listado de clientes (Formato alterno)'],
  ['IGNORAR', 'No importar esta hoja'],
];
const SEL = 'rounded border border-slate-300 bg-white px-2 py-1 text-xs max-w-full';

/** Paso 1: hojas detectadas, tipo de cartera, resumen automático y ajuste manual opcional. */
export function Step1SheetsHeaders(p: Step1SheetsHeadersProps) {
  const { inspection, templates, selectedTemplateId, sheetConfigs, activeSheetName } = p;
  const [showManualAdjust, setShowManualAdjust] = useState(false);
  const active = inspection.sheets.find((s) => s.name === activeSheetName) ?? inspection.sheets[0];
  const cfg = active ? sheetConfigs[active.name] : undefined;
  const hasActive = inspection.sheets.some(
    (s) => (sheetConfigs[s.name]?.profile ?? s.suggestedProfile) !== 'IGNORAR',
  );
  const banner = buildStep1TranquilityBanner(inspection.sheets);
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
  const activeTemplateName = selectedTemplateId
    ? templates.find((t) => t.id === selectedTemplateId)?.name
    : undefined;
  const isAutoHeaders = Boolean(
    active &&
    cfg &&
    cfg.headerRowIndex === active.headerRowIndex &&
    cfg.subHeaderRowIndex === active.subHeaderRowIndex,
  );

  return (
    <div data-testid="importer-step-1" className="min-w-0 space-y-4">
      <div
        data-testid="importer-step-guide"
        className={`flex min-w-0 items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
          banner.ready
            ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
            : 'border-amber-300 bg-amber-50 text-amber-950'
        }`}
      >
        <CheckCircle2
          className={`mt-0.5 h-4 w-4 shrink-0 ${banner.ready ? 'text-emerald-700' : 'text-amber-700'}`}
          strokeWidth={1.75}
        />
        <p className="min-w-0 break-words font-medium">{banner.message}</p>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-12">
        <div className="min-w-0 space-y-2 lg:col-span-5">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-700">
            <Layers className="h-3.5 w-3.5 shrink-0" /> Hojas detectadas ({inspection.sheets.length}
            )
          </h3>
          {inspection.sheets.map((s) => {
            const prof = sheetConfigs[s.name]?.profile ?? s.suggestedProfile;
            const cls =
              active?.name === s.name ? 'border-brand bg-brand-soft' : 'border-slate-200 bg-white';
            return (
              <div key={s.name} className={`min-w-0 rounded-lg border p-2.5 text-xs ${cls}`}>
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => p.onSelectActiveSheet(s.name)}
                    className="min-w-0 truncate font-bold text-slate-900 hover:underline"
                  >
                    {s.name}
                  </button>
                  <span className="tabular-fiscal shrink-0 text-[11px] text-slate-600">
                    {formatRowCount(s.dataRowCount ?? s.totalRows)} con datos
                    {s.visibility !== 'visible' ? ` (${s.visibility})` : ''}
                  </span>
                </div>
                <select
                  aria-label={`Tipo de hoja ${s.name}`}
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

        <div className="min-w-0 space-y-3 lg:col-span-7">
          {active && cfg && (
            <>
              <div className="min-w-0 space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-slate-700">
                    <span>Títulos detectados en</span>
                    {cfg.subHeaderRowIndex !== null ? (
                      <span
                        data-testid="importer-header-span-badge"
                        className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-950"
                      >
                        Filas {cfg.headerRowIndex}-{cfg.subHeaderRowIndex}
                      </span>
                    ) : (
                      <span
                        data-testid="importer-header-span-badge"
                        className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-950"
                      >
                        Fila {cfg.headerRowIndex}
                      </span>
                    )}
                    <span
                      data-testid="importer-auto-subhead-badge"
                      className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                        isAutoHeaders
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-amber-100 text-amber-950'
                      }`}
                    >
                      {isAutoHeaders ? 'Detectado automáticamente' : 'Ajuste manual'}
                    </span>
                    {activeTemplateName && (
                      <span className="rounded bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-text">
                        Plantilla: {activeTemplateName}
                      </span>
                    )}
                    {p.isReinspecting && (
                      <span className="text-[11px] font-medium text-slate-500">
                        Recalculando columnas...
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid="importer-manual-adjust-toggle"
                    aria-expanded={showManualAdjust}
                    onClick={() => setShowManualAdjust((v) => !v)}
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Ajustar manualmente (opcional)
                    {showManualAdjust ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {showManualAdjust && (
                  <div
                    data-testid="importer-manual-adjust-panel"
                    className="space-y-2 border-t border-slate-200 pt-2.5"
                  >
                    <p className="text-[11px] text-slate-600">
                      Cambia estos ajustes solo si los títulos de tu Excel empiezan en otra fila,
                      ocupan 2 filas combinadas o si deseas aplicar una plantilla guardada.
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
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
                        <InfoTip
                          testId="importer-two-level-help-btn"
                          tooltipTestId="importer-two-level-help-box"
                          label="Ayuda sobre títulos en 2 filas combinadas"
                          content="Déjalo marcado si su Excel agrupa columnas con un título arriba y sub-títulos abajo, como AFP NET -> Usuario / Clave."
                        />
                      </div>
                      <div className="flex min-w-0 items-center gap-1.5">
                        <label className="flex items-center gap-1.5 font-medium text-slate-700">
                          Plantilla:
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
                        </label>
                        <InfoTip
                          testId="importer-template-infotip"
                          align="end"
                          label="Ayuda sobre plantillas de importación"
                          content="Detección automática analiza su Excel cada vez. Si elige una plantilla guardada, aplica al instante el mapeo de columnas y reglas de colores de un formato previo."
                        />
                      </div>
                    </div>
                  </div>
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
                      const isRepeatedSubHdr =
                        !isHdr &&
                        Boolean(
                          row.isSubHeaderRow || active.repeatedHeaderRows?.includes(row.rowNumber),
                        );
                      return (
                        <tr
                          key={row.rowNumber}
                          data-header-active={isHdr ? 'true' : 'false'}
                          data-sub-header-row={isRepeatedSubHdr ? 'true' : 'false'}
                          className={`border-t border-slate-100 ${
                            isHdr
                              ? 'bg-emerald-100 font-semibold text-emerald-950'
                              : isRepeatedSubHdr
                                ? 'bg-amber-50 font-semibold text-amber-950'
                                : ''
                          }`}
                        >
                          <td
                            className={`tabular-fiscal sticky left-0 z-10 border-r border-slate-200 px-2 py-1 ${
                              isHdr
                                ? 'bg-emerald-100 font-semibold text-emerald-950'
                                : isRepeatedSubHdr
                                  ? 'bg-amber-50 font-semibold text-amber-950'
                                  : 'bg-white text-slate-600'
                            }`}
                          >
                            <span>{row.rowNumber}</span>
                            {isRepeatedSubHdr && (
                              <span className="ml-1 rounded bg-amber-200/80 px-1 py-0.5 text-[9px] font-bold text-amber-950">
                                Subtítulo
                              </span>
                            )}
                          </td>
                          {cols.map((c) => {
                            const rawCell = row.values[c.columnIndex - 1] ?? '';
                            const cellDisplay =
                              !isHdr && !isRepeatedSubHdr && rawCell && isSecretColumnRule(c)
                                ? '••••••'
                                : rawCell;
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

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3 pb-2">
        <button
          type="button"
          data-testid="importer-next-btn"
          disabled={!hasActive}
          onClick={p.onNext}
          className="cc-btn-press rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
        >
          Continuar a Paso 2 (Colores y Secciones)
        </button>
      </div>
    </div>
  );
}
