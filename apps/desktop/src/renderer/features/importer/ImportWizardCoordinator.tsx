import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Columns3,
  FileSpreadsheet,
  LayoutGrid,
  Loader2,
  Palette,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { AuthUserProfile } from '@contabcore/shared/contracts/api';
import type { DesktopBridge } from '../../services/desktop-bridge';
import type { ImportTemplateRecord, LegacyXlsNoticePayload } from './importer-ui-types';
import {
  appendCustomFieldDraft,
  applyStep1ConfigChange,
  applyTemplateToWork,
  arrayBufferToBase64,
  buildImportRunPayload,
  buildSaveTemplateInput,
  buildWorkbookHeaderOverrides,
  computeStep4Blockers,
  makeWizardWorkState,
  mergeFreshReinspection,
  updateSheetColumnTarget,
  validateExcelDropFile,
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

type Phase = 'empty' | 'loading' | 'legacy_xls' | 'wizard' | 'success';
const STEPS = [
  [1, 'Hojas y Cabeceras', FileSpreadsheet],
  [2, 'Colores y Divisores', Palette],
  [3, 'Mapeo y Plantillas', Columns3],
  [4, 'Revisión Final y Duplicados', ShieldCheck],
] as const;
const PRI =
  'inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white';

/** Coordinador de Pantalla 4: Asistente Universal de Importacion Excel 4 Pasos (DOC-05 §6.2). */
export function ImportWizardCoordinator({
  bridge,
  currentUser,
  isContingencyOffline,
  onNavigateToBoard,
  onCommitSuccess,
}: ImportWizardCoordinatorProps) {
  const isAuth = currentUser.role === 'SUPERADMIN' || currentUser.role === 'OPERATIONAL_ADMIN';
  const [ui, setUi] = useState({
    step: 1 as 1 | 2 | 3 | 4,
    phase: 'empty' as Phase,
    msg: '',
    err: null as string | null,
    converting: false,
    committing: false,
  });
  const [templates, setTemplates] = useState<ImportTemplateRecord[]>([]);
  const [tplId, setTplId] = useState<string | null>(null);
  const [legacyXls, setLegacyXls] = useState<LegacyXlsNoticePayload | null>(null);
  const [tplStatus, setTplStatus] = useState({
    saving: false,
    notice: null as string | null,
    error: null as string | null,
  });
  const [isDragActive, setIsDragActive] = useState(false);
  const [isReinspecting, setIsReinspecting] = useState(false);
  const reinspectSeqRef = useRef(0);
  const [w, setW] = useState(() => makeWizardWorkState());

  useEffect(() => {
    if (!isAuth) return;
    let alive = true;
    void bridge
      .listImportTemplates()
      .then((l) => alive && setTemplates(l))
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
    setUi((u) => ({
      ...u,
      err: null,
      ...(input?.convertWithLibreOffice
        ? { converting: true }
        : { phase: 'loading', msg: 'Inspeccionando libro Excel...' }),
    }));
    try {
      const res = await bridge.selectAndInspectExcel(input);
      if (res.status === 'LEGACY_XLS_DETECTED') {
        setLegacyXls(res.legacy);
        setW(makeWizardWorkState());
        setUi((u) => ({ ...u, phase: 'legacy_xls', converting: false }));
      } else if (res.status === 'INSPECTED') {
        setLegacyXls(null);
        setW(makeWizardWorkState(res.inspection, res.fileBase64));
        setUi((u) => ({ ...u, step: 1, phase: 'wizard', converting: false }));
      } else setUi((u) => ({ ...u, phase: w.inspection ? 'wizard' : 'empty', converting: false }));
    } catch (err) {
      setUi((u) => ({
        ...u,
        phase: w.inspection ? 'wizard' : 'empty',
        converting: false,
        err: err instanceof Error ? err.message : 'No se pudo inspeccionar el archivo.',
      }));
    }
  };

  const processLocalExcelFile = async (f: File) => {
    const validationErr = validateExcelDropFile(f);
    if (validationErr) {
      setUi((u) => ({ ...u, err: validationErr }));
      return;
    }
    const fileBase64 = arrayBufferToBase64(await f.arrayBuffer());
    await selectFile({ fileName: f.name, fileBase64 });
  };

  const onFileInput = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) await processLocalExcelFile(f);
  };

  const onDropExcelFile = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) await processLocalExcelFile(f);
  };

  const handleChangeStep1Config = (sheetName: string, patch: Partial<(typeof w.s1)[string]>) => {
    const prevCfg = w.s1[sheetName];
    if (!prevCfg) return;
    const nextCfg = { ...prevCfg, ...patch };
    const headerChanged =
      patch.headerRowIndex !== undefined || patch.subHeaderRowIndex !== undefined;
    setW((prev) => applyStep1ConfigChange(prev, sheetName, patch));
    if (headerChanged && w.inspection && w.fileBase64) {
      const seq = ++reinspectSeqRef.current;
      setIsReinspecting(true);
      void bridge
        .reInspectExcel({
          fileName: w.inspection.fileName,
          fileBase64: w.fileBase64,
          headerOverrides: buildWorkbookHeaderOverrides(w.inspection, w.s1, sheetName, nextCfg),
        })
        .then((fresh) => {
          if (seq === reinspectSeqRef.current && fresh.sheets.length > 0) {
            setW((prev) => mergeFreshReinspection(prev, fresh));
          }
        })
        .catch(() => undefined)
        .finally(() => {
          if (seq === reinspectSeqRef.current) setIsReinspecting(false);
        });
    }
  };

  const applyTemplate = (id: string | null) => {
    setTplId(id);
    const tpl = id ? templates.find((t) => t.id === id) : undefined;
    if (tpl) setW((p) => applyTemplateToWork(p, tpl));
  };

  const saveTemplate = async (name: string, isDefault: boolean) => {
    if (!w.inspection) return;
    setTplStatus({ saving: true, notice: null, error: null });
    try {
      const saved = await bridge.saveImportTemplate(buildSaveTemplateInput(w, name, isDefault));
      setTemplates((p) => [saved, ...p]);
      setTplId(saved.id);
      setTplStatus({ saving: false, notice: `Plantilla "${saved.name}" guardada.`, error: null });
    } catch (err) {
      setTplStatus({
        saving: false,
        notice: null,
        error: err instanceof Error ? err.message : 'Error guardando plantilla.',
      });
    }
  };

  const runDryRun = async () => {
    if (!w.inspection) return;
    setUi((u) => ({
      ...u,
      err: null,
      phase: 'loading',
      msg: 'Ejecutando limpieza automática y detección de duplicados...',
    }));
    try {
      const dryRun = await bridge.runImportDryRun(buildImportRunPayload(w, tplId));
      setW((p) => ({ ...p, dryRun }));
      setUi((u) => ({ ...u, step: 4, phase: 'wizard' }));
    } catch (err) {
      setUi((u) => ({
        ...u,
        phase: 'wizard',
        err: err instanceof Error ? err.message : 'Error ejecutando la simulación previa.',
      }));
    }
  };

  const commitBatch = async () => {
    if (!w.inspection) return;
    setUi((u) => ({ ...u, err: null, committing: true }));
    try {
      const receipt = await bridge.commitImportBatch(buildImportRunPayload(w, tplId));
      setW((p) => ({ ...p, receipt }));
      await onCommitSuccess?.();
      setUi((u) => ({ ...u, committing: false, phase: 'success' }));
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Error en importación.';
      setUi((u) => ({
        ...u,
        committing: false,
        err: `Rollback Atómico Completado — Base intacta. Detalle: ${detail}`,
      }));
    }
  };

  const activeSheets = (w.inspection?.sheets ?? []).filter(
    (s) => (w.s1[s.name]?.profile ?? s.suggestedProfile) !== 'IGNORAR',
  );
  const { unresDups, unresRucs, canCommit } = computeStep4Blockers(w, isContingencyOffline);
  const setActiveSheet = (activeSheet: string) => setW((p) => ({ ...p, activeSheet }));
  const goStep = (step: 1 | 2 | 3 | 4) => setUi((u) => ({ ...u, step }));

  return (
    <div data-testid="importer-wizard-root" className="space-y-4">
      <ol
        data-testid="importer-step-indicator"
        className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-4"
      >
        {STEPS.map(([id, label, Icon]) => {
          const active = ui.phase === 'wizard' && ui.step === id;
          const done = (ui.phase === 'wizard' && ui.step > id) || ui.phase === 'success';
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

      {ui.err && (
        <div
          data-testid="importer-commit-error"
          className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
          <span>{ui.err}</span>
        </div>
      )}

      {ui.phase === 'empty' && (
        <section
          data-testid="importer-dropzone"
          data-drag-active={isDragActive ? 'true' : 'false'}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!isDragActive) setIsDragActive(true);
          }}
          onDragEnter={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragActive(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragActive(false);
          }}
          onDrop={(e) => void onDropExcelFile(e)}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
            isDragActive ? 'border-brand bg-brand-soft' : 'border-slate-300 bg-white'
          }`}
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
              onChange={(e) => void onFileInput(e)}
              className="sr-only"
            />
          </div>
        </section>
      )}

      {ui.phase === 'loading' && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-10 text-xs font-semibold text-slate-700">
          <Loader2 className="h-5 w-5 animate-spin text-brand" />
          <span>{ui.msg}</span>
        </div>
      )}

      {ui.phase === 'legacy_xls' && legacyXls && (
        <XlsConversionNotice
          legacy={legacyXls}
          isConverting={ui.converting}
          isOffline={isContingencyOffline}
          onConvertWithLibreOffice={() =>
            void selectFile({ fileName: legacyXls.fileName, convertWithLibreOffice: true })
          }
          onSelectConvertedXlsx={() => void selectFile()}
          onDismiss={() => {
            setLegacyXls(null);
            setUi((u) => ({ ...u, phase: 'empty' }));
          }}
        />
      )}

      {ui.phase === 'wizard' && w.inspection && ui.step === 1 && (
        <Step1SheetsHeaders
          inspection={w.inspection}
          templates={templates}
          selectedTemplateId={tplId}
          sheetConfigs={w.s1}
          columnsBySheet={w.cols}
          isReinspecting={isReinspecting}
          activeSheetName={w.activeSheet}
          onSelectActiveSheet={setActiveSheet}
          onSelectTemplate={applyTemplate}
          onChangeSheetConfig={handleChangeStep1Config}
          onChangeFile={() => void selectFile()}
          onNext={() => {
            if (!activeSheets.some((s) => s.name === w.activeSheet))
              setActiveSheet(activeSheets[0]?.name ?? '');
            goStep(2);
          }}
        />
      )}

      {ui.phase === 'wizard' && ui.step === 2 && (
        <Step2ColorsDividers
          sheets={activeSheets}
          activeSheetName={w.activeSheet}
          onSelectActiveSheet={setActiveSheet}
          step2Configs={w.s2}
          onChangeStep2Config={(s, patch) =>
            setW((p) => ({ ...p, s2: { ...p.s2, [s]: { ...p.s2[s]!, ...patch } } }))
          }
          onPrev={() => goStep(1)}
          onNext={() => goStep(3)}
        />
      )}

      {ui.phase === 'wizard' && ui.step === 3 && (
        <Step3ColumnsTemplates
          sheets={activeSheets}
          activeSheetName={w.activeSheet}
          onSelectActiveSheet={setActiveSheet}
          columnsBySheet={w.cols}
          customFields={w.customFields}
          isOffline={isContingencyOffline}
          tplStatus={tplStatus}
          onUpdateColumnRule={(s, idx, t) => setW((p) => updateSheetColumnTarget(p, s, idx, t))}
          onAddCustomField={(_s, lbl, typ) => setW((p) => appendCustomFieldDraft(p, lbl, typ))}
          onSaveTemplate={(n, d) => void saveTemplate(n, d)}
          onPrev={() => goStep(2)}
          onNext={() => void runDryRun()}
        />
      )}

      {ui.phase === 'wizard' && ui.step === 4 && w.dryRun && (
        <Step4DryRunSummary
          report={w.dryRun}
          duplicateDecisions={w.dupDecisions}
          rucResolutions={w.rucResolutions}
          dniFixConfirmations={w.dniFixes}
          unresolvedDuplicatesCount={unresDups}
          unresolvedRucsCount={unresRucs}
          canCommit={canCommit}
          isOffline={isContingencyOffline}
          isCommitting={ui.committing}
          onDecideDuplicate={(k, dec) =>
            setW((p) => ({ ...p, dupDecisions: { ...p.dupDecisions, [k]: dec } }))
          }
          onDecideDuplicatesBatch={(batch) =>
            setW((p) => ({ ...p, dupDecisions: { ...p.dupDecisions, ...batch } }))
          }
          onResolveRuc={(k, res) =>
            setW((p) => ({ ...p, rucResolutions: { ...p.rucResolutions, [k]: res } }))
          }
          onConfirmDniFix={(k, ok) => setW((p) => ({ ...p, dniFixes: { ...p.dniFixes, [k]: ok } }))}
          onPrev={() => goStep(3)}
          onCommit={() => void commitBatch()}
        />
      )}

      {ui.phase === 'success' && w.receipt && (
        <section
          data-testid="importer-commit-success"
          className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-6 text-center"
        >
          <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-700" strokeWidth={1.75} />
          <h2 className="text-base font-bold text-emerald-950">Importación Atómica Completada</h2>
          <p className="tabular-fiscal text-xs text-emerald-900">
            Lote {w.receipt.batchId} · Respaldo preventivo {w.receipt.preImportBackupId}
          </p>
          <p className="tabular-fiscal text-xs font-semibold text-slate-800">
            {w.receipt.createdCount} creados · {w.receipt.updatedCount} actualizados ·{' '}
            {w.receipt.duplicatesResolved} duplicados resueltos · {w.receipt.commentsRescued}{' '}
            comentarios rescatados
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setW(makeWizardWorkState());
                setUi((u) => ({ ...u, phase: 'empty' }));
              }}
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
