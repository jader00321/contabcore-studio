import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileWarning,
  ShieldAlert,
} from 'lucide-react';
import { isValidRucMod11, sanitizeInvisibleSpaces } from '@contabcore/shared';
import type {
  OmittedTitleSeparatorItem,
  PendingRucRowReport,
  RucPendingResolution,
  SanitizerWarning,
} from './importer-ui-types';

export interface MissingRucAndDniTrayProps {
  pendingRucRows: readonly PendingRucRowReport[];
  rucResolutions: Record<string, RucPendingResolution>;
  warnings: readonly SanitizerWarning[];
  dniFixConfirmations: Record<string, boolean>;
  omittedTitleSeparators?: readonly OmittedTitleSeparatorItem[];
  onResolveRuc: (rowKey: string, resolution: RucPendingResolution) => void;
  onResolveRucsBatch?: (resolutions: Record<string, RucPendingResolution>) => void;
  onConfirmDniFix: (warningKey: string, confirmed: boolean) => void;
}

const BTN = 'rounded border px-2.5 py-1 text-xs font-semibold disabled:opacity-50';

function describePendingRucReason(row: PendingRucRowReport): string {
  const raw = sanitizeInvisibleSpaces(row.rawRucValue ?? '');
  if (!raw) {
    return row.reason === 'INVALID_MOD11' ? 'RUC inválido ante SUNAT' : 'Sin RUC en Excel';
  }
  if (/^\d+$/.test(raw)) {
    if (raw.length < 11) {
      const missing = 11 - raw.length;
      return `Valor en Excel: ${raw} · ${missing === 1 ? 'Falta 1 dígito' : `Faltan ${missing} dígitos`}`;
    }
    if (raw.length === 11) {
      return `Valor en Excel: ${raw} · Dígito verificador incorrecto`;
    }
    return `Valor en Excel: ${raw} · Excede 11 dígitos`;
  }
  return `Valor en Excel: ${raw} · No es un RUC`;
}

/** Sub-bandeja interactiva de filas sin RUC / Módulo 11, alertas DNI 7 dígitos y separadores omitidos. */
export function MissingRucAndDniTray(p: MissingRucAndDniTrayProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [confirmBatchAction, setConfirmBatchAction] = useState<
    null | 'IMPORT_AS_EN_TRAMITE' | 'SKIP'
  >(null);
  const [showOmittedTitles, setShowOmittedTitles] = useState(false);

  const dniWarnings = p.warnings.filter((w) => w.code === 'DNI_MISSING_LEADING_ZERO_7');
  const formulaWarnings = p.warnings.filter((w) => w.code === 'FORMULA_ERROR_DISCARDED');
  const omittedTitles = p.omittedTitleSeparators ?? [];

  const unresolvedRows = p.pendingRucRows.filter(
    (r) => !(p.rucResolutions[r.rowKey] ?? r.resolution),
  );
  const unresolvedMissingRows = unresolvedRows.filter((r) => r.reason === 'MISSING');

  const applyBatchResolution = (action: 'IMPORT_AS_EN_TRAMITE' | 'SKIP') => {
    const targets = action === 'IMPORT_AS_EN_TRAMITE' ? unresolvedMissingRows : unresolvedRows;
    if (targets.length === 0) {
      setConfirmBatchAction(null);
      return;
    }
    const batch: Record<string, RucPendingResolution> = {};
    for (const row of targets) {
      batch[row.rowKey] = { action };
    }
    if (p.onResolveRucsBatch) {
      p.onResolveRucsBatch(batch);
    } else {
      for (const [key, res] of Object.entries(batch)) {
        p.onResolveRuc(key, res);
      }
    }
    setConfirmBatchAction(null);
  };

  return (
    <div data-testid="importer-missing-ruc-tray" className="space-y-4">
      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <ShieldAlert className="h-4 w-4 text-amber-700" />
            Filas sin RUC o con RUC inválido ({p.pendingRucRows.length})
          </h3>
          {unresolvedRows.length > 0 && (
            <div data-testid="importer-ruc-batch-bar" className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="importer-ruc-batch-tramite-btn"
                disabled={unresolvedMissingRows.length === 0}
                onClick={() =>
                  setConfirmBatchAction((prev) =>
                    prev === 'IMPORT_AS_EN_TRAMITE' ? null : 'IMPORT_AS_EN_TRAMITE',
                  )
                }
                className={`${BTN} border-brand-border bg-brand-soft text-brand-text hover:bg-brand-soft-hover`}
              >
                Importar todos los sin RUC como En Trámite ({unresolvedMissingRows.length})
              </button>
              <button
                type="button"
                data-testid="importer-ruc-batch-skip-btn"
                onClick={() => setConfirmBatchAction((prev) => (prev === 'SKIP' ? null : 'SKIP'))}
                className={`${BTN} border-red-300 bg-white text-red-800 hover:bg-red-50`}
              >
                Omitir todos los pendientes ({unresolvedRows.length})
              </button>
            </div>
          )}
        </div>

        {confirmBatchAction && (
          <div
            data-testid="importer-ruc-batch-confirm-box"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
          >
            <span>
              {confirmBatchAction === 'IMPORT_AS_EN_TRAMITE'
                ? `Se importarán como En Trámite las ${unresolvedMissingRows.length} filas sin RUC pendientes, sin alterar decisiones previas.`
                : `Se omitirán las ${unresolvedRows.length} filas con RUC pendiente, sin alterar decisiones previas.`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="importer-ruc-batch-confirm-btn"
                onClick={() => applyBatchResolution(confirmBatchAction)}
                className="rounded bg-brand px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-hover"
              >
                Confirmar acción masiva
              </button>
              <button
                type="button"
                data-testid="importer-ruc-batch-cancel-btn"
                onClick={() => setConfirmBatchAction(null)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {p.pendingRucRows.length === 0 ? (
          <p className="text-xs font-medium text-emerald-800">
            Todas las filas cuentan con RUC válido o resuelto.
          </p>
        ) : (
          <div className="space-y-2">
            {p.pendingRucRows.map((row) => {
              const res = p.rucResolutions[row.rowKey] ?? row.resolution;
              const draft =
                drafts[row.rowKey] ??
                (res?.action === 'FIX_RUC' ? res.fixedRuc : (row.rawRucValue ?? ''));
              const cleaned = sanitizeInvisibleSpaces(draft);
              const modOk = cleaned.length > 0 && isValidRucMod11(cleaned);
              const badge = !res
                ? 'Pendiente'
                : res.action === 'FIX_RUC'
                  ? `RUC: ${res.fixedRuc}`
                  : res.action === 'IMPORT_AS_EN_TRAMITE'
                    ? 'En Trámite'
                    : 'Omitida';
              return (
                <div
                  key={row.rowKey}
                  className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-900">{row.razonSocial}</span>
                      <span className="ml-2 text-slate-600">
                        {row.sheetName} · Fila {row.rowNumber} · {describePendingRucReason(row)}
                      </span>
                    </div>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-semibold ${res ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}
                    >
                      {badge}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      maxLength={11}
                      data-testid={`importer-ruc-input-${row.rowKey}`}
                      value={draft}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [row.rowKey]: e.target.value }))
                      }
                      placeholder="Corregir RUC (11 dígitos)"
                      className="tabular-fiscal w-60 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    {cleaned.length > 0 && (
                      <span
                        className={`text-[11px] font-semibold ${modOk ? 'text-emerald-700' : 'text-red-700'}`}
                      >
                        {modOk ? 'RUC válido SUNAT' : 'Dígito verificador inválido'}
                      </span>
                    )}
                    <button
                      type="button"
                      data-testid={`importer-ruc-fix-btn-${row.rowKey}`}
                      disabled={!modOk}
                      onClick={() =>
                        p.onResolveRuc(row.rowKey, { action: 'FIX_RUC', fixedRuc: cleaned })
                      }
                      className={`${BTN} border-brand bg-brand text-white`}
                    >
                      Aplicar RUC
                    </button>
                    <button
                      type="button"
                      data-testid={`importer-ruc-tramite-btn-${row.rowKey}`}
                      onClick={() => p.onResolveRuc(row.rowKey, { action: 'IMPORT_AS_EN_TRAMITE' })}
                      className={`${BTN} border-slate-300 bg-white text-slate-800`}
                    >
                      Importar como En Trámite (Sin RUC)
                    </button>
                    <button
                      type="button"
                      data-testid={`importer-ruc-skip-btn-${row.rowKey}`}
                      onClick={() => p.onResolveRuc(row.rowKey, { action: 'SKIP' })}
                      className={`${BTN} border-red-300 bg-white text-red-800`}
                    >
                      Omitir Fila
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {omittedTitles.length > 0 && (
        <section
          data-testid="importer-omitted-titles-section"
          className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700"
        >
          <button
            type="button"
            data-testid="importer-omitted-titles-toggle"
            onClick={() => setShowOmittedTitles((v) => !v)}
            className="flex items-center gap-1.5 font-bold text-slate-900 hover:underline"
          >
            {showOmittedTitles ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
            <span>
              {omittedTitles.length === 1
                ? '1 separador/título omitido automáticamente'
                : `${omittedTitles.length} separadores/títulos omitidos automáticamente`}
            </span>
          </button>
          {showOmittedTitles && (
            <ul
              data-testid="importer-omitted-titles-list"
              className="mt-2 list-disc space-y-0.5 pl-6 text-[11px] text-slate-600"
            >
              {omittedTitles.map((item) => (
                <li key={`${item.sheetName}-${item.rowNumber}`}>
                  {item.sheetName} · Fila {item.rowNumber}: {item.text}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-4">
        <h3 className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
          <AlertTriangle className="h-4 w-4 text-amber-700" />
          Alertas de DNI numérico de 7 dígitos ({dniWarnings.length})
        </h3>
        {dniWarnings.length === 0 ? (
          <p className="text-xs text-slate-700">Sin alertas de cero inicial perdido en DNIs.</p>
        ) : (
          <div className="space-y-1.5">
            {dniWarnings.map((w) => {
              const key = `${w.sheet}:${w.rowNumber}:${w.field ?? 'dni_titular'}`;
              const confirmed = Boolean(p.dniFixConfirmations[key]);
              const targetDni = w.suggestedValue ?? '0xxxxxxx';
              return (
                <div
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 bg-white px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-amber-950">
                      Posible cero inicial perdido por Excel — {w.sheet}!Fila {w.rowNumber}
                    </p>
                    <p className="text-[11px] text-slate-600">{w.detail}</p>
                  </div>
                  {confirmed ? (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-900">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Confirmado {targetDni}
                    </span>
                  ) : (
                    <button
                      type="button"
                      data-testid={`importer-dni-fix-btn-${key}`}
                      onClick={() => p.onConfirmDniFix(key, true)}
                      className={`${BTN} border-amber-700 bg-amber-100 text-amber-950`}
                    >
                      Aplicar {targetDni}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
        <p className="flex items-center gap-1.5 font-bold text-slate-900">
          <FileWarning className="h-4 w-4 text-slate-600" />
          Fórmulas inválidas (#REF! / #VALUE!) limpiadas automáticamente ({formulaWarnings.length})
        </p>
        {formulaWarnings.length > 0 && (
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[11px] text-slate-600">
            {formulaWarnings.slice(0, 6).map((w, i) => (
              <li key={`${w.sheet}-${w.rowNumber}-${i}`}>
                {w.detail.replace(/\bformula\b/gi, 'fórmula')}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
