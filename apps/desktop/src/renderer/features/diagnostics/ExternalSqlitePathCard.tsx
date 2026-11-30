import { useState } from 'react';
import { Check, Copy, Database, Lock } from 'lucide-react';
import type { SqliteDiagnosticsStatusDto } from '@contabcore/shared/contracts/api';

export interface ExternalSqlitePathCardProps {
  status: SqliteDiagnosticsStatusDto;
}

/** Tarjeta de apertura externa segura en modo solo lectura (?mode=ro) y garantia AES-256-GCM. */
export function ExternalSqlitePathCard({ status }: ExternalSqlitePathCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard?.writeText(status.readOnlyUri).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-slate-700" strokeWidth={1.75} />
          <h3 className="text-sm font-semibold text-slate-900">
            Apertura externa de solo lectura (?mode=ro)
          </h3>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
          <Lock className="h-3 w-3" strokeWidth={2} />
          Boveda cifrada AES-256-GCM
        </span>
      </div>

      <div className="mt-3 space-y-2 text-xs">
        <div>
          <p className="font-medium text-slate-600">Ruta local de archivo SQLite:</p>
          <code className="mt-1 block overflow-x-auto rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800">
            {status.dbLocalPath}
          </code>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <p className="font-medium text-slate-600">URI externa recomendada (?mode=ro):</p>
            <code
              data-testid="sqlite-read-only-uri"
              className="mt-1 block overflow-x-auto rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-900"
            >
              {status.readOnlyUri}
            </code>
          </div>
          <button
            type="button"
            data-testid="sqlite-external-path-copy"
            onClick={() => void handleCopy()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-700" strokeWidth={2} />
                Copiado
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-slate-700" strokeWidth={1.75} />
                Copiar URI ?mode=ro
              </>
            )}
          </button>
        </div>

        <p className="flex items-start gap-1.5 rounded-md bg-slate-50 px-2.5 py-2 text-[11px] text-slate-700">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" strokeWidth={1.75} />
          <span>{status.vaultEncryptionNote}</span>
        </p>
      </div>
    </section>
  );
}
