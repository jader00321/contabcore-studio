import { useState, type ChangeEvent } from 'react';
import { Upload } from 'lucide-react';
import type { SunatScheduleType } from '@contabcore/shared';

export interface ScheduleCsvPanelProps {
  fiscalYear: number;
  scheduleType: SunatScheduleType;
  disabled: boolean;
  saving: boolean;
  disabledTitle?: string;
  csvText?: string;
  onCsvTextChange?: (next: string) => void;
  onImportCsv: (fiscalYear: number, csvText: string) => Promise<void>;
  onImported: () => void;
}

/** Subpanel de importacion rapida CSV anual dentro del Editor SUNAT. */
export function ScheduleCsvPanel({
  fiscalYear,
  scheduleType,
  disabled,
  saving,
  disabledTitle,
  csvText: controlledCsv,
  onCsvTextChange,
  onImportCsv,
  onImported,
}: ScheduleCsvPanelProps) {
  const [internalCsv, setInternalCsv] = useState('');
  const csvText = controlledCsv ?? internalCsv;
  const setCsvText = (next: string) => {
    if (onCsvTextChange) onCsvTextChange(next);
    else setInternalCsv(next);
  };

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void file.text().then(setCsvText);
  };

  const handleSubmit = async () => {
    if (!csvText.trim()) return;
    await onImportCsv(fiscalYear, csvText);
    onImported();
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-slate-800">
          Importación Rápida CSV (Año, Periodo YYYY-MM, Tipo, Dígito, Vencimiento YYYY-MM-DD)
        </span>
        <input
          type="file"
          accept=".csv,text/csv"
          aria-label="Cargar archivo CSV de cronograma"
          disabled={disabled}
          onChange={handleFile}
          className="text-[11px] text-slate-600"
        />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <textarea
          rows={2}
          data-testid="schedule-csv-input"
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder={`${fiscalYear},${fiscalYear}-11,${scheduleType},0,${fiscalYear}-12-15`}
          className="tabular-fiscal flex-1 rounded-md border border-slate-300 bg-white p-2 font-mono text-[11px]"
        />
        <button
          type="button"
          data-testid="schedule-import-csv-btn"
          disabled={disabled || saving || !csvText.trim()}
          title={disabledTitle}
          onClick={() => void handleSubmit()}
          className="inline-flex items-center justify-center gap-1.5 self-end rounded-lg border border-brand bg-white px-3 py-2 font-semibold text-brand hover:bg-brand-soft disabled:opacity-50"
        >
          <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Importar CSV</span>
        </button>
      </div>
    </div>
  );
}
