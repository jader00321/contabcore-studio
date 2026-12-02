import { useState, type ChangeEvent, type DragEvent } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';

export interface ImporterEmptyDropzoneProps {
  onSelectFile: () => void;
  onDropOrPickFile: (file?: File) => void;
}

const BENEFITS = [
  '1. Detecta sus hojas',
  '2. Clasifica activos y bajas',
  '3. Cifra sus claves',
  '4. Nada se guarda hasta su confirmación final',
] as const;

/** Dropzone inicial del Importador Universal con pasos y beneficios clave para contadores. */
export function ImporterEmptyDropzone({
  onSelectFile,
  onDropOrPickFile,
}: ImporterEmptyDropzoneProps) {
  const [isDragActive, setIsDragActive] = useState(false);
  const onDrag = (active: boolean) => (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isDragActive !== active) setIsDragActive(active);
  };

  return (
    <section
      data-testid="importer-dropzone"
      data-drag-active={isDragActive ? 'true' : 'false'}
      onDragOver={onDrag(true)}
      onDragEnter={onDrag(true)}
      onDragLeave={onDrag(false)}
      onDrop={(e: DragEvent<HTMLElement>) => {
        onDrag(false)(e);
        onDropOrPickFile(e.dataTransfer?.files?.[0]);
      }}
      className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors ${isDragActive ? 'border-brand bg-brand-soft' : 'border-slate-300 bg-white'}`}
    >
      <FileSpreadsheet className="mb-2 h-9 w-9 text-emerald-700" strokeWidth={1.75} />
      <h2 className="text-sm font-bold text-slate-900">Importador Universal Excel (.xlsx)</h2>
      <p className="mt-1 max-w-lg text-xs text-slate-600">
        Arrastra y suelta aquí tu libro Excel (.xlsx, .xlsm o .xls) o selecciónalo con el botón.
        Rescata comentarios, valida el RUC ante SUNAT y resuelve duplicados con respaldo preventivo.
      </p>
      <p className="mt-1 text-[11px] font-medium text-slate-500">Tamaño máximo permitido: 25 MB</p>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          data-testid="importer-select-file-btn"
          onClick={onSelectFile}
          className="cc-btn-press inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
        >
          <Upload className="h-4 w-4" /> Seleccionar Archivo Excel...
        </button>
        <input
          type="file"
          accept=".xlsx,.xlsm,.xls"
          data-testid="importer-file-input"
          tabIndex={-1}
          aria-label="Cargar archivo Excel"
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            onDropOrPickFile(file);
          }}
          className="sr-only"
        />
      </div>
      <div
        data-testid="importer-benefits-strip"
        className="mt-5 grid w-full max-w-2xl grid-cols-2 gap-2 text-left sm:grid-cols-4"
      >
        {BENEFITS.map((item) => (
          <div
            key={item}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] font-medium text-slate-700"
          >
            {item}
          </div>
        ))}
      </div>
    </section>
  );
}
