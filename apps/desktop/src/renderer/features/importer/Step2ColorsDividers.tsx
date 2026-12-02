import { useState } from 'react';
import { ChevronDown, ChevronRight, Palette, Split } from 'lucide-react';
import {
  formatClientStatusLabel,
  formatColorFamilyLabel,
  formatRowCount,
} from '../../services/ui-labels';
import type {
  ColorRuleAction,
  DividerTargetStatus,
  SheetInspectionReport,
  SheetStep2Config,
} from './importer-ui-types';

export type { SheetStep2Config } from './importer-ui-types';

export interface Step2ColorsDividersProps {
  sheets: readonly SheetInspectionReport[];
  activeSheetName: string;
  onSelectActiveSheet: (name: string) => void;
  step2Configs: Record<string, SheetStep2Config>;
  onChangeStep2Config: (sheetName: string, patch: Partial<SheetStep2Config>) => void;
  onPrev: () => void;
  onNext: () => void;
}

const COLOR_ACTIONS: ReadonlyArray<[ColorRuleAction, string]> = [
  ['ACTIVO', 'Estado Activo'],
  ['EN_TRAMITE', 'Estado En Trámite'],
  ['SUSPENDIDO_TEMPORAL', 'Estado Suspendido Temporal'],
  ['IGNORAR_SEPARADOR', 'Ignorar fila (Separador visual)'],
  ['NONE', 'Sin regla específica'],
];

const DIVIDER_STATUSES: DividerTargetStatus[] = [
  'SUSPENDIDO_TEMPORAL',
  'BAJA_DEFINITIVA',
  'BAJA_OFICIO',
];

/** Paso 2: paleta de colores RGB/tema, separadores y divisor textual de bajas/suspensiones. */
export function Step2ColorsDividers({
  sheets,
  activeSheetName,
  onSelectActiveSheet,
  step2Configs,
  onChangeStep2Config,
  onPrev,
  onNext,
}: Step2ColorsDividersProps) {
  const [showMinorColors, setShowMinorColors] = useState(false);
  const activeSheet = sheets.find((s) => s.name === activeSheetName) ?? sheets[0];
  const cfg = activeSheet ? step2Configs[activeSheet.name] : undefined;

  const palette = activeSheet?.colorPalette ?? [];
  const primaryColors = cfg
    ? palette.filter(
        (c) => c.rowCount > 2 || (cfg.colorActions[c.hex] ?? c.suggestedAction) !== 'NONE',
      )
    : [];
  const minorColors = cfg
    ? palette.filter(
        (c) => c.rowCount <= 2 && (cfg.colorActions[c.hex] ?? c.suggestedAction) === 'NONE',
      )
    : [];
  const visibleColors = showMinorColors ? palette : primaryColors;

  return (
    <div data-testid="importer-step-2" className="space-y-4">
      <p
        data-testid="importer-step-guide"
        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
      >
        Paso 2 de 4: Confirma qué significa cada color de fila y revisa los bloques divisores
        detectados.
      </p>

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {sheets.map((s) => (
          <button
            key={s.name}
            type="button"
            onClick={() => onSelectActiveSheet(s.name)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${activeSheet?.name === s.name ? 'bg-brand text-white' : 'border border-slate-300 bg-white text-slate-700'}`}
          >
            {s.name}
          </button>
        ))}
      </div>

      {activeSheet && cfg && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Palette className="h-4 w-4 text-brand" strokeWidth={1.75} />
                Colores detectados en {activeSheet.name}
              </h3>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  data-testid="importer-ignore-colors-checkbox"
                  checked={!cfg.useColorRules}
                  onChange={(e) =>
                    onChangeStep2Config(activeSheet.name, { useColorRules: !e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-400"
                />
                Ignorar colores y usar columna de Estado
              </label>
            </div>

            {!cfg.useColorRules ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                Reglas de color desactivadas. Se priorizará la columna de Estado / Observaciones.
              </p>
            ) : palette.length === 0 ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                Sin rellenos de color distintivos en las filas de datos.
              </p>
            ) : (
              <div className="space-y-2">
                {visibleColors.length === 0 && minorColors.length > 0 && (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600">
                    Todos los rellenos detectados aparecen en &lt;= 2 filas sin regla activa.
                  </p>
                )}
                {visibleColors.map((color) => (
                  <div
                    key={color.hex}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="h-4 w-4 shrink-0 rounded border border-slate-400"
                          style={{ backgroundColor: color.hex }}
                        />
                        <span className="font-semibold text-slate-900">
                          {formatColorFamilyLabel(color.family)}
                        </span>
                        <span className="tabular-fiscal text-[11px] text-slate-500">
                          ({color.hex})
                        </span>
                        <span className="text-slate-600">· {formatRowCount(color.rowCount)}</span>
                      </div>
                      {color.sampleNames && color.sampleNames.length > 0 && (
                        <p
                          className="truncate pl-6 text-[11px] text-slate-600"
                          title={color.sampleNames.join(' · ')}
                        >
                          Ej.: {color.sampleNames.join(' · ')}
                        </p>
                      )}
                    </div>
                    <select
                      aria-label={`Acción para color ${formatColorFamilyLabel(color.family)} (${color.hex})`}
                      value={cfg.colorActions[color.hex] ?? color.suggestedAction}
                      onChange={(e) =>
                        onChangeStep2Config(activeSheet.name, {
                          colorActions: {
                            ...cfg.colorActions,
                            [color.hex]: e.target.value as ColorRuleAction,
                          },
                        })
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    >
                      {COLOR_ACTIONS.map(([v, label]) => (
                        <option key={v} value={v}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                {minorColors.length > 0 && (
                  <button
                    type="button"
                    data-testid="importer-minor-colors-toggle"
                    onClick={() => setShowMinorColors((v) => !v)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {showMinorColors ? (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        Ocultar{' '}
                        {minorColors.length === 1
                          ? '1 tono menor'
                          : `${minorColors.length} tonos menores`}{' '}
                        (&lt;= 2 filas)
                      </>
                    ) : (
                      <>
                        <ChevronRight className="h-3.5 w-3.5" />
                        Mostrar{' '}
                        {minorColors.length === 1
                          ? '1 tono menor'
                          : `${minorColors.length} tonos menores`}{' '}
                        (&lt;= 2 filas)
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <Split className="h-4 w-4 text-amber-700" strokeWidth={1.75} />
              Bloques divisores y regla adicional
            </h3>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">
                Bloques divisores detectados automáticamente
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Separadores ignorados: {activeSheet.redSeparatorRows.length} franjas rojas ·{' '}
                {activeSheet.digitSeparatorRows.length} divisores numéricos de dígito.
              </p>
              <p
                data-testid="importer-dividers-auto-note"
                className="mt-1 text-[11px] font-medium text-emerald-900"
              >
                Estos bloques detectados arriba ya clasifican automáticamente las filas de baja o
                suspensión sin requerir una regla manual adicional.
              </p>
              <div className="mt-2 max-h-36 space-y-1 overflow-y-auto pr-1">
                {activeSheet.dividerMarkers.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    Sin bloques textuales automáticos detectados en esta hoja.
                  </p>
                ) : (
                  activeSheet.dividerMarkers.map((m) => (
                    <p
                      key={m.rowNumber}
                      className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-950"
                    >
                      Fila {m.rowNumber}: &quot;{m.text}&quot; -&gt;{' '}
                      {formatClientStatusLabel(m.targetStatus)}
                    </p>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-2">
              <p className="text-xs font-semibold text-slate-900">
                Regla divisora adicional (Opcional)
              </p>
              <label className="block text-xs font-medium text-slate-700">
                Si existe otra fila separadora en tu Excel, escribe el texto clave:
                <input
                  type="text"
                  data-testid="importer-divider-input"
                  value={cfg.dividerText}
                  placeholder="Ej. INACTIVOS HISTORICOS o CLIENTES EN EVALUACION"
                  onChange={(e) =>
                    onChangeStep2Config(activeSheet.name, { dividerText: e.target.value })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Estado asignado a filas posteriores a la regla adicional
                <select
                  value={cfg.dividerTargetStatus}
                  onChange={(e) =>
                    onChangeStep2Config(activeSheet.name, {
                      dividerTargetStatus: e.target.value as DividerTargetStatus,
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  {DIVIDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {formatClientStatusLabel(st)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-slate-200 pt-3">
        <button
          type="button"
          data-testid="importer-prev-btn"
          onClick={onPrev}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
        >
          Paso 1
        </button>
        <button
          type="button"
          data-testid="importer-next-btn"
          onClick={onNext}
          className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
        >
          Continuar a Paso 3 (Mapeo y Plantillas)
        </button>
      </div>
    </div>
  );
}
