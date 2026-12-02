import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Columns3,
  FileSpreadsheet,
  LayoutGrid,
  Loader2,
  Palette,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { DesktopBridge } from '../../services/desktop-bridge';
import { useImportWizardStore } from '../../hooks/useImportWizardStore';
import {
  appendCustomFieldDraft,
  applyStep1ConfigChange,
  applyTemplateToWork,
  buildImportRunPayload,
  buildSaveTemplateInput,
  computeStep4Blockers,
  hasPendingWizardDraftChanges,
  mergeFreshReinspection,
  readDroppedExcelBase64,
  reinspectWorkbookHeader,
  updateSheetColumnTarget,
  wizardErrText,
  type WizardWorkState,
} from './importer-wizard-helpers';
import { Step1SheetsHeaders } from './Step1SheetsHeaders';
import { Step2ColorsDividers } from './Step2ColorsDividers';
import { Step3ColumnsTemplates } from './Step3ColumnsTemplates';
import { Step4DryRunSummary } from './Step4DryRunSummary';
import { XlsConversionNotice } from './XlsConversionNotice';

export interface ImportWizardCoordinatorProps {
  bridge: DesktopBridge;
  currentUser: AuthUserProfile;
  isContingencyOffline: boolean;
  onNavigateToBoard: () => void;
  onCommitSuccess?: () => Promise<void> | void;
}

const STEPS = [
  [1, 'Hojas y Cabeceras', FileSpreadsheet],
  [2, 'Colores y Divisores', Palette],
  [3, 'Mapeo y Plantillas', Columns3],
  [4, 'Revisión Final y Duplicados', ShieldCheck],
] as const;
const PRI =
  'inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white';
const CARD = 'rounded-xl border border-slate-200 bg-white';

/** Coordinador de Pantalla 4: Asistente Universal Excel persistido en Zustand (DOC-05 §6.2). */
export function ImportWizardCoordinator({
  bridge,
  currentUser,
  isContingencyOffline,
  onNavigateToBoard,
  onCommitSuccess,
}: ImportWizardCoordinatorProps) {
  const isAuth = currentUser.role === 'SUPERADMIN' || currentUser.role === 'OPERATIONAL_ADMIN';
  const st = useImportWizardStore();
  const [isDragActive, setIsDragActive] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const reinspectSeqRef = useRef(0);
  const { work } = st;
  const patchWork = (fn: (p: WizardWorkState) => WizardWorkState) => st.setWorkUpdater(fn);

  useEffect(() => {
    useImportWizardStore.getState().syncOwnerUser(currentUser.id);
  }, [currentUser.id]);

  useEffect(() => {
    if (!isAuth) return;
    let alive = true;
    void bridge
      .listImportTemplates()
      .then((l) => alive && useImportWizardStore.getState().setTemplates(l))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [bridge, isAuth]);

  if (!isAuth) {
    return (
      <section
        data-testid="importer-rbac-blocked"
        className="flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-300 bg-white p-8 text-center"
      >
        <ShieldAlert className="mb-3 h-8 w-8 text-amber-700" strokeWidth={1.75} />
        <h2 className="text-sm font-bold text-slate-900">Módulo Importador Restringido</h2>
        <p className="mt-1 text-xs text-slate-600">
          Acceso exclusivo para Jefe del Estudio y Contador Principal.
        </p>
        <button type="button" onClick={onNavigateToBoard} className={`mt-4 ${PRI}`}>
          Volver al Tablero 0-9
        </button>
      </section>
    );
  }

  const selectFile = async (input?: Parameters<DesktopBridge['selectAndInspectExcel']>[0]) => {
    setConfirmDiscardOpen(false);
    st.beginLoading('Inspeccionando libro Excel...', {
      converting: Boolean(input?.convertWithLibreOffice),
      ownerUserId: currentUser.id,
    });
    try {
      st.applyInspectionResult(await bridge.selectAndInspectExcel(input), currentUser.id);
    } catch (err) {
      st.setPhase(useImportWizardStore.getState().work.inspection ? 'wizard' : 'empty');
      st.setError(wizardErrText(err, 'No se pudo inspeccionar el archivo.'));
    }
  };

  const handleLocalFile = async (file: File | undefined) => {
    if (!file) return;
    const read = await readDroppedExcelBase64(file);
    if ('error' in read) st.setError(read.error);
    else await selectFile(read);
  };

  const handleChangeStep1 = (sheetName: string, patch: Partial<WizardWorkState['s1'][string]>) => {
    const prevCfg = work.s1[sheetName];
    if (!prevCfg) return;
    patchWork((prev) => applyStep1ConfigChange(prev, sheetName, patch));
    if (patch.headerRowIndex === undefined && patch.subHeaderRowIndex === undefined) return;
    const seq = ++reinspectSeqRef.current;
    st.setReinspecting(true);
    void reinspectWorkbookHeader(bridge.reInspectExcel, work, sheetName, { ...prevCfg, ...patch })
      .then(
        (fresh) =>
          seq === reinspectSeqRef.current &&
          fresh &&
          patchWork((p) => mergeFreshReinspection(p, fresh)),
      )
      .catch(() => undefined)
      .finally(() => seq === reinspectSeqRef.current && st.setReinspecting(false));
  };

  const saveTemplate = async (name: string, isDefault: boolean) => {
    if (!work.inspection) return;
    st.setTemplateStatus({ saving: true, notice: null, error: null });
    try {
      const saved = await bridge.saveImportTemplate(buildSaveTemplateInput(work, name, isDefault));
      st.setTemplates((p) => [saved, ...p]);
      st.setTemplateId(saved.id);
      st.setTemplateStatus({
        saving: false,
        notice: `Plantilla "${saved.name}" guardada.`,
        error: null,
      });
    } catch (err) {
      st.setTemplateStatus({
        saving: false,
        notice: null,
        error: wizardErrText(err, 'Error guardando plantilla.'),
      });
    }
  };

  const runDryRun = async () => {
    const { work: curWork, selectedTemplateId } = useImportWizardStore.getState();
    if (!curWork.inspection) return;
    setConfirmDiscardOpen(false);
    st.beginLoading('Ejecutando limpieza automática y detección de duplicados...');
    try {
      const dryRun = await bridge.runImportDryRun(
        buildImportRunPayload(curWork, selectedTemplateId),
      );
      patchWork((p) => ({ ...p, dryRun }));
      st.setStep(4);
      st.setPhase('wizard');
    } catch (err) {
      st.setPhase('wizard');
      st.setError(wizardErrText(err, 'Error ejecutando la simulación previa.'));
    }
  };

  const commitBatch = async () => {
    const { work: curWork, selectedTemplateId } = useImportWizardStore.getState();
    if (!curWork.inspection) return;
    st.setError(null);
    st.setCommitting(true);
    try {
      st.completeSuccess(
        await bridge.commitImportBatch(buildImportRunPayload(curWork, selectedTemplateId)),
      );
      await onCommitSuccess?.();
    } catch (err) {
      st.setCommitting(false);
      st.setError(
        `Rollback Atómico Completado — Base intacta. Detalle: ${wizardErrText(err, 'Error en importación.')}`,
      );
    }
  };

  const activeSheets = (work.inspection?.sheets ?? []).filter(
    (s) => (work.s1[s.name]?.profile ?? s.suggestedProfile) !== 'IGNORAR',
  );
  const { unresDups, unresRucs, canCommit } = computeStep4Blockers(work, isContingencyOffline);
  const setActiveSheet = (activeSheet: string) => patchWork((p) => ({ ...p, activeSheet }));
  const needsDiscardConfirm = hasPendingWizardDraftChanges(work, st.step);
  const onDrag = (active: boolean) => (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isDragActive !== active) setIsDragActive(active);
  };

  return (
    <div data-testid="importer-wizard-root" className="space-y-4">
      <ol
        data-testid="importer-step-indicator"
        className={`grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 ${CARD}`}
      >
        {STEPS.map(([id, label, Icon]) => {
          const active = st.phase === 'wizard' && st.step === id;
          const done = (st.phase === 'wizard' && st.step > id) || st.phase === 'success';
          const cls = active
            ? 'border-brand bg-brand-soft text-brand-text'
            : done
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-slate-200 bg-slate-50 text-slate-600';
          return (
            <li
              key={id}
              data-step-active={active ? 'true' : 'false'}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-semibold ${cls}`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span className="truncate">
                {id}. {label}
              </span>
            </li>
          );
        })}
      </ol>

      {st.phase === 'wizard' && work.inspection && (
        <div
          data-testid="importer-active-draft-bar"
          className={`space-y-2 px-3 py-2 text-xs ${CARD}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-slate-700">
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                Borrador en curso
              </span>
              <span className="font-semibold text-slate-900">{work.inspection.fileName}</span>
              <span className="tabular-fiscal text-slate-500">· Paso {st.step} de 4</span>
            </div>
            <button
              type="button"
              data-testid="importer-discard-draft-btn"
              onClick={() =>
                !needsDiscardConfirm
                  ? (setConfirmDiscardOpen(false), st.resetWizard())
                  : setConfirmDiscardOpen((v) => !v)
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Descartar e importar otro archivo
            </button>
          </div>
          {confirmDiscardOpen && (
            <div
              data-testid="importer-discard-confirm-box"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
            >
              <span>
                ¿Descartar este borrador y empezar con otro archivo? Se perderán las decisiones del
                asistente actual.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="importer-discard-confirm-btn"
                  onClick={() => {
                    setConfirmDiscardOpen(false);
                    st.resetWizard();
                  }}
                  className="rounded bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-600"
                >
                  Confirmar descarte
                </button>
                <button
                  type="button"
                  data-testid="importer-discard-cancel-btn"
                  onClick={() => setConfirmDiscardOpen(false)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {st.error && (
        <div
          data-testid="importer-commit-error"
          className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
          <span>{st.error}</span>
        </div>
      )}

      {st.phase === 'empty' && (
        <section
          data-testid="importer-dropzone"
          data-drag-active={isDragActive ? 'true' : 'false'}
          onDragOver={onDrag(true)}
          onDragEnter={onDrag(true)}
          onDragLeave={onDrag(false)}
          onDrop={(e: DragEvent<HTMLElement>) => {
            onDrag(false)(e);
            void handleLocalFile(e.dataTransfer?.files?.[0]);
          }}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors ${isDragActive ? 'border-brand bg-brand-soft' : 'border-slate-300 bg-white'}`}
        >
          <FileSpreadsheet className="mb-2 h-9 w-9 text-emerald-700" strokeWidth={1.75} />
          <h2 className="text-sm font-bold text-slate-900">Importador Universal Excel (.xlsx)</h2>
          <p className="mt-1 max-w-lg text-xs text-slate-600">
            Arrastra y suelta aquí tu libro Excel (.xlsx, .xlsm o .xls) o selecciónalo con el botón.
            Rescata comentarios, valida el RUC ante SUNAT y resuelve duplicados con respaldo
            preventivo.
          </p>
          <p className="mt-1 text-[11px] font-medium text-slate-500">
            Tamaño máximo permitido: 25 MB
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              data-testid="importer-select-file-btn"
              onClick={() => void selectFile()}
              className={PRI}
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
                const f = e.target.files?.[0];
                e.target.value = '';
                void handleLocalFile(f);
              }}
              className="sr-only"
            />
          </div>
        </section>
      )}

      {st.phase === 'loading' && (
        <div
          className={`flex items-center justify-center gap-2 p-10 text-xs font-semibold text-slate-700 ${CARD}`}
        >
          <Loader2 className="h-5 w-5 animate-spin text-brand" />
          <span>{st.statusMessage}</span>
        </div>
      )}

      {st.phase === 'legacy_xls' && st.legacyXls && (
        <XlsConversionNotice
          legacy={st.legacyXls}
          isConverting={st.converting}
          isOffline={isContingencyOffline}
          onConvertWithLibreOffice={() =>
            void selectFile({ fileName: st.legacyXls!.fileName, convertWithLibreOffice: true })
          }
          onSelectConvertedXlsx={() => void selectFile()}
          onDismiss={() => {
            st.setLegacyXls(null);
            st.setPhase('empty');
          }}
        />
      )}

      {st.phase === 'wizard' && work.inspection && st.step === 1 && (
        <Step1SheetsHeaders
          inspection={work.inspection}
          templates={st.templates}
          selectedTemplateId={st.selectedTemplateId}
          sheetConfigs={work.s1}
          columnsBySheet={work.cols}
          isReinspecting={st.isReinspecting}
          activeSheetName={work.activeSheet}
          onSelectActiveSheet={setActiveSheet}
          onChangeSheetConfig={handleChangeStep1}
          onChangeFile={() => void selectFile()}
          onSelectTemplate={(id) => {
            st.setTemplateId(id);
            const tpl = id ? st.templates.find((t) => t.id === id) : undefined;
            if (tpl) patchWork((p) => applyTemplateToWork(p, tpl));
          }}
          onNext={() => {
            if (!activeSheets.some((s) => s.name === work.activeSheet))
              setActiveSheet(activeSheets[0]?.name ?? '');
            st.setStep(2);
          }}
        />
      )}

      {st.phase === 'wizard' && st.step === 2 && (
        <Step2ColorsDividers
          sheets={activeSheets}
          activeSheetName={work.activeSheet}
          onSelectActiveSheet={setActiveSheet}
          step2Configs={work.s2}
          onChangeStep2Config={(s, patch) =>
            patchWork((p) => ({ ...p, s2: { ...p.s2, [s]: { ...p.s2[s]!, ...patch } } }))
          }
          onPrev={() => st.setStep(1)}
          onNext={() => st.setStep(3)}
        />
      )}

      {st.phase === 'wizard' && st.step === 3 && (
        <Step3ColumnsTemplates
          sheets={activeSheets}
          activeSheetName={work.activeSheet}
          onSelectActiveSheet={setActiveSheet}
          columnsBySheet={work.cols}
          customFields={work.customFields}
          isOffline={isContingencyOffline}
          tplStatus={st.templateStatus}
          onUpdateColumnRule={(s, idx, t) =>
            patchWork((p) => updateSheetColumnTarget(p, s, idx, t))
          }
          onAddCustomField={(_s, lbl, typ) => patchWork((p) => appendCustomFieldDraft(p, lbl, typ))}
          onSaveTemplate={(n, d) => void saveTemplate(n, d)}
          onPrev={() => st.setStep(2)}
          onNext={() => void runDryRun()}
        />
      )}

      {st.phase === 'wizard' && st.step === 4 && work.dryRun && (
        <Step4DryRunSummary
          report={work.dryRun}
          duplicateDecisions={work.dupDecisions}
          rucResolutions={work.rucResolutions}
          dniFixConfirmations={work.dniFixes}
          unresolvedDuplicatesCount={unresDups}
          unresolvedRucsCount={unresRucs}
          canCommit={canCommit}
          isOffline={isContingencyOffline}
          isCommitting={st.committing}
          onDecideDuplicate={(k, dec) =>
            patchWork((p) => ({ ...p, dupDecisions: { ...p.dupDecisions, [k]: dec } }))
          }
          onDecideDuplicatesBatch={(b) =>
            patchWork((p) => ({ ...p, dupDecisions: { ...p.dupDecisions, ...b } }))
          }
          onResolveRuc={(k, r) =>
            patchWork((p) => ({ ...p, rucResolutions: { ...p.rucResolutions, [k]: r } }))
          }
          onResolveRucsBatch={(b) =>
            patchWork((p) => ({ ...p, rucResolutions: { ...p.rucResolutions, ...b } }))
          }
          onConfirmDniFix={(k, ok) =>
            patchWork((p) => ({ ...p, dniFixes: { ...p.dniFixes, [k]: ok } }))
          }
          onPrev={() => st.setStep(3)}
          onCommit={() => void commitBatch()}
        />
      )}

      {st.phase === 'success' && work.receipt && (
        <section
          data-testid="importer-commit-success"
          className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-6 text-center"
        >
          <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-700" strokeWidth={1.75} />
          <h2 className="text-base font-bold text-emerald-950">Importación Atómica Completada</h2>
          <p className="tabular-fiscal text-xs text-emerald-900">
            Lote {work.receipt.batchId} · Respaldo preventivo {work.receipt.preImportBackupId}
          </p>
          <p className="tabular-fiscal text-xs font-semibold text-slate-800">
            {work.receipt.createdCount} creados · {work.receipt.updatedCount} actualizados ·{' '}
            {work.receipt.duplicatesResolved} duplicados resueltos · {work.receipt.commentsRescued}{' '}
            comentarios rescatados
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => st.resetWizard()}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800"
            >
              Importar otro libro
            </button>
            <button type="button" onClick={onNavigateToBoard} className={PRI}>
              <LayoutGrid className="h-4 w-4" /> Ir al Tablero 0-9
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
