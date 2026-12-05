import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CalendarCheck2, Save, X } from 'lucide-react';
import {
  SUNAT_SCHEDULE_TYPES,
  type SunatScheduleDto,
  type SunatScheduleType,
  type UpsertSunatScheduleEntry,
} from '@contabcore/shared';
import { ModalDraftFooter } from '../../components/ModalDraftFooter';
import { useBackdropClose } from '../../components/useBackdropClose';
import { useModalDraftStore } from '../../hooks/useModalDraftStore';
import { getMutationGuardProps } from '../../services/contingency-guard';
import { formatSunatScheduleTypeLabel } from '../../services/ui-labels';
import {
  buildScheduleGridMap,
  SCHEDULE_DIGITS,
  SCHEDULE_MONTHS,
  validateScheduleCells,
} from './campaigns-helpers';
import { ScheduleCsvPanel } from './ScheduleCsvPanel';

const MODAL_ID = 'sunat-schedule';

export interface SunatScheduleEditorModalProps {
  fiscalYear: number;
  scheduleType: SunatScheduleType;
  schedules: readonly SunatScheduleDto[];
  loading: boolean;
  saving: boolean;
  errorMessage: string | null;
  isContingencyOffline: boolean;
  onChangeYearAndType: (fiscalYear: number, scheduleType: SunatScheduleType) => void;
  onSaveBulk: (entries: UpsertSunatScheduleEntry[]) => Promise<void>;
  onImportCsv: (fiscalYear: number, csvText: string) => Promise<void>;
  onClose: () => void;
}

/** Editor Anual de Cronogramas SUNAT (Mes 01..12 x Digito 0..9 + CSV), exclusivo admin/gerencia. */
export function SunatScheduleEditorModal({
  fiscalYear,
  scheduleType,
  schedules,
  loading,
  saving,
  errorMessage,
  isContingencyOffline,
  onChangeYearAndType,
  onSaveBulk,
  onImportCsv,
  onClose,
}: SunatScheduleEditorModalProps) {
  const contextKey = `${fiscalYear}:${scheduleType}`;
  const baselineCells = useMemo(
    () => buildScheduleGridMap(schedules, fiscalYear, scheduleType),
    [fiscalYear, scheduleType, schedules],
  );
  const [cells, setCells] = useState<Record<string, string>>(baselineCells);
  const [csvText, setCsvText] = useState('');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const backdropProps = useBackdropClose(onClose, !saving);

  useEffect(() => {
    useModalDraftStore.getState().markModalOpen(MODAL_ID, contextKey);
    return () => useModalDraftStore.getState().markModalClosed(MODAL_ID);
  }, [contextKey]);

  useEffect(() => {
    const saved = useModalDraftStore
      .getState()
      .getDraft<{ cells?: Record<string, string>; csvText?: string }>(MODAL_ID, contextKey);
    setCells(saved?.cells ? { ...baselineCells, ...saved.cells } : baselineCells);
    setCsvText(saved?.csvText ?? '');
  }, [baselineCells, contextKey]);

  const syncDraft = (nextCells: Record<string, string>, nextCsv: string) => {
    const changed: Record<string, string> = {};
    for (const key of new Set([...Object.keys(baselineCells), ...Object.keys(nextCells)])) {
      const val = nextCells[key] ?? '';
      if (val !== (baselineCells[key] ?? '')) changed[key] = val;
    }
    const hasCells = Object.keys(changed).length > 0;
    const hasCsv = nextCsv.length > 0;
    if (!hasCells && !hasCsv) {
      useModalDraftStore.getState().clearDraft(MODAL_ID);
    } else {
      useModalDraftStore
        .getState()
        .saveDraft(
          MODAL_ID,
          { ...(hasCells ? { cells: changed } : {}), ...(hasCsv ? { csvText: nextCsv } : {}) },
          contextKey,
        );
    }
  };

  const handleClearForm = () => {
    setCells(baselineCells);
    setCsvText('');
    setStatusNote(null);
    useModalDraftStore.getState().clearDraft(MODAL_ID);
  };

  const { invalidKeys, validEntries } = useMemo(
    () => validateScheduleCells(cells, fiscalYear, scheduleType),
    [cells, fiscalYear, scheduleType],
  );
  const mutGuard = getMutationGuardProps(isContingencyOffline, 'Guardar cronograma SUNAT');

  const handleBulkSave = async () => {
    if (invalidKeys.size > 0 || validEntries.length === 0) return;
    setStatusNote(null);
    await onSaveBulk(validEntries);
    syncDraft(baselineCells, csvText);
    setStatusNote(`Guardados ${validEntries.length} vencimientos (${fiscalYear} ${scheduleType}).`);
  };

  return createPortal(
    <div
      {...backdropProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="sunat-schedule-editor-modal"
        className="animate-modal-enter flex max-h-[90vh] w-full max-w-6xl flex-col rounded-xl border border-slate-300 bg-white p-5 shadow-2xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <CalendarCheck2 className="h-5 w-5 text-brand" strokeWidth={1.75} />
            <h3 className="text-sm font-bold text-slate-900">Editor Anual de Cronogramas SUNAT</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Año fiscal cronograma"
              data-testid="schedule-year-select"
              value={fiscalYear}
              onChange={(e) => onChangeYearAndType(Number(e.target.value), scheduleType)}
              className="tabular-fiscal rounded-md border border-slate-300 bg-white px-2.5 py-1 font-semibold"
            >
              {[fiscalYear - 1, fiscalYear, fiscalYear + 1, fiscalYear + 2].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <select
              aria-label="Tipo de cronograma"
              data-testid="schedule-type-select"
              value={scheduleType}
              onChange={(e) => onChangeYearAndType(fiscalYear, e.target.value as SunatScheduleType)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-semibold"
            >
              {SUNAT_SCHEDULE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {formatSunatScheduleTypeLabel(t)}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Cerrar editor cronograma"
              onClick={onClose}
              className="rounded p-1 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        <div className="mt-3 flex-1 space-y-3 overflow-y-auto pr-1 text-xs">
          {invalidKeys.size > 0 && (
            <div
              role="alert"
              data-testid="schedule-inline-error"
              className="flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 font-medium text-red-900"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>Hay {invalidKeys.size} fecha(s) inválida(s). Use formato AAAA-MM-DD real.</span>
            </div>
          )}
          {errorMessage && (
            <div
              role="alert"
              data-testid="schedule-server-error"
              className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-red-900"
            >
              {errorMessage}
            </div>
          )}
          {statusNote && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 font-medium text-emerald-900">
              {statusNote}
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead className="bg-slate-100 font-bold text-slate-700">
                <tr>
                  <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-100 px-2.5 py-1.5">
                    Mes
                  </th>
                  {SCHEDULE_DIGITS.map((d) => (
                    <th key={d} className="border-b border-slate-200 px-1.5 py-1.5 text-center">
                      Díg {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {SCHEDULE_MONTHS.map((m) => {
                  const periodYm = `${fiscalYear}-${m}`;
                  return (
                    <tr key={periodYm} className="border-t border-slate-200">
                      <td className="tabular-fiscal sticky left-0 z-10 border-r border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-800">
                        {periodYm}
                      </td>
                      {SCHEDULE_DIGITS.map((d) => {
                        const k = `${periodYm}:${d}`;
                        const bad = invalidKeys.has(k);
                        return (
                          <td key={d} className="p-1">
                            <input
                              type="text"
                              aria-label={`Vencimiento ${periodYm} dígito ${d}`}
                              data-testid={`schedule-cell-${periodYm}-${d}`}
                              aria-invalid={bad || undefined}
                              disabled={loading || mutGuard.disabled}
                              value={cells[k] ?? ''}
                              placeholder="AAAA-MM-DD"
                              onChange={(e) => {
                                const next = { ...cells, [k]: e.target.value };
                                setCells(next);
                                syncDraft(next, csvText);
                              }}
                              className={`tabular-fiscal w-[96px] rounded border px-1.5 py-1 font-mono text-[11px] ${
                                bad
                                  ? 'border-red-600 bg-red-50 text-red-900'
                                  : 'border-slate-300 bg-white text-slate-900'
                              }`}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ScheduleCsvPanel
            fiscalYear={fiscalYear}
            scheduleType={scheduleType}
            disabled={mutGuard.disabled}
            saving={saving}
            disabledTitle={mutGuard.title}
            csvText={csvText}
            onCsvTextChange={(nextCsv) => {
              setCsvText(nextCsv);
              syncDraft(cells, nextCsv);
            }}
            onImportCsv={onImportCsv}
            onImported={() => {
              setCsvText('');
              syncDraft(cells, '');
              setStatusNote(`CSV anual ${fiscalYear} importado correctamente.`);
            }}
          />
        </div>

        <div className="mt-3 space-y-2.5 text-xs">
          <ModalDraftFooter onClear={handleClearForm} disabled={saving} />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700"
            >
              Cerrar
            </button>
            <button
              type="button"
              data-testid="schedule-save-bulk-btn"
              disabled={
                mutGuard.disabled || saving || invalidKeys.size > 0 || validEntries.length === 0
              }
              title={mutGuard.title}
              onClick={() => void handleBulkSave()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{saving ? 'Guardando...' : 'Guardar Cronograma'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
