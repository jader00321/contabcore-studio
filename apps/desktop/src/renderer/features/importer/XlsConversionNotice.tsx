import { AlertTriangle, ArrowRight, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { OFFLINE_READONLY_TOOLTIP } from '../../services/contingency-guard';
import type { LegacyXlsNoticePayload } from './importer-ui-types';

export interface XlsConversionNoticeProps {
  legacy: LegacyXlsNoticePayload;
  isConverting: boolean;
  isOffline: boolean;
  onConvertWithLibreOffice: () => void;
  onSelectConvertedXlsx: () => void;
  onDismiss: () => void;
}

/** Aviso bloqueante para binarios .xls (D0 CF 11 E0) con conversion local $0/mes o guia de 2 pasos. */
export function XlsConversionNotice({
  legacy,
  isConverting,
  isOffline,
  onConvertWithLibreOffice,
  onSelectConvertedXlsx,
  onDismiss,
}: XlsConversionNoticeProps) {
  return (
    <section
      data-testid="importer-xls-warning"
      className="space-y-4 rounded-xl border border-amber-300 bg-amber-50 p-5 text-slate-900"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
          <AlertTriangle className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-amber-950">
            Archivo binario legado .xls detectado ({legacy.fileName})
          </h3>
          <p className="text-xs text-amber-900">{legacy.message}</p>
          <p className="text-xs font-semibold text-amber-950">
            Importacion directa detenida para proteger los 60 comentarios ocultos y colores de
            estado.
          </p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-amber-200 bg-white p-3.5">
          <p className="text-xs font-bold text-slate-900">
            Opcion 1: Conversion automatica local ($0/mes)
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Convierte localmente via LibreOffice Calc en carpeta temporal aislada preservando
            comentarios y rellenos.
          </p>
          <button
            type="button"
            data-testid="importer-xls-convert-btn"
            disabled={isConverting || isOffline || legacy.libreOfficeAvailable === false}
            title={isOffline ? OFFLINE_READONLY_TOOLTIP : undefined}
            onClick={onConvertWithLibreOffice}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isConverting ? 'animate-spin' : ''}`} />
            {isConverting ? 'Convirtiendo con LibreOffice Calc...' : 'Convertir localmente a .xlsx'}
          </button>
        </div>

        <div className="rounded-lg border border-amber-200 bg-white p-3.5">
          <p className="text-xs font-bold text-slate-900">Opcion 2: Guia rapida en 2 pasos</p>
          <ol className="mt-1.5 space-y-1 text-xs text-slate-700">
            <li className="flex items-center gap-1.5">
              <ArrowRight className="h-3 w-3 shrink-0 text-amber-700" />
              Paso 1: Abre el libro en Microsoft Excel o LibreOffice Calc.
            </li>
            <li className="flex items-center gap-1.5">
              <ArrowRight className="h-3 w-3 shrink-0 text-amber-700" />
              Paso 2: Guarda como Libro de Excel (.xlsx) y seleccionalo nuevamente.
            </li>
          </ol>
          {legacy.conversionGuide.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600">
              {legacy.conversionGuide.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-amber-200 pt-3">
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Volver
        </button>
        <button
          type="button"
          data-testid="importer-xls-reselect-btn"
          onClick={onSelectConvertedXlsx}
          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-700 bg-white px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.75} />
          Seleccionar archivo .xlsx convertido
        </button>
      </div>
    </section>
  );
}
