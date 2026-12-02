import { create } from 'zustand';
import type {
  CommitImportReceipt,
  ImportTemplateRecord,
  LegacyXlsNoticePayload,
  SelectAndInspectExcelResult,
} from '../features/importer/importer-ui-types';
import {
  makeWizardWorkState,
  type WizardWorkState,
} from '../features/importer/importer-wizard-helpers';
import { useAuthSessionStore } from './useAuthSessionStore';

export type ImportWizardPhase = 'empty' | 'loading' | 'legacy_xls' | 'wizard' | 'success';

export interface ImportTemplateStatusState {
  saving: boolean;
  notice: string | null;
  error: string | null;
}

export interface ImportWizardState {
  phase: ImportWizardPhase;
  step: 1 | 2 | 3 | 4;
  statusMessage: string;
  error: string | null;
  converting: boolean;
  committing: boolean;
  isReinspecting: boolean;
  selectedTemplateId: string | null;
  templates: ImportTemplateRecord[];
  legacyXls: LegacyXlsNoticePayload | null;
  templateStatus: ImportTemplateStatusState;
  work: WizardWorkState;
  ownerUserId: string | null;

  syncOwnerUser: (userId: string | null) => void;
  beginLoading: (
    message: string,
    options?: { converting?: boolean; ownerUserId?: string | null },
  ) => void;
  applyInspectionResult: (result: SelectAndInspectExcelResult, ownerUserId?: string | null) => void;
  setWorkUpdater: (updater: WizardWorkState | ((prev: WizardWorkState) => WizardWorkState)) => void;
  setStep: (step: 1 | 2 | 3 | 4) => void;
  setPhase: (phase: ImportWizardPhase) => void;
  setStatusMessage: (statusMessage: string) => void;
  setError: (error: string | null) => void;
  setTemplateId: (selectedTemplateId: string | null) => void;
  setTemplates: (
    templates: ImportTemplateRecord[] | ((prev: ImportTemplateRecord[]) => ImportTemplateRecord[]),
  ) => void;
  setTemplateStatus: (templateStatus: ImportTemplateStatusState) => void;
  setReinspecting: (isReinspecting: boolean) => void;
  setCommitting: (committing: boolean) => void;
  setLegacyXls: (legacyXls: LegacyXlsNoticePayload | null) => void;
  completeSuccess: (receipt: CommitImportReceipt) => void;
  resetWizard: () => void;
}

const INITIAL_TEMPLATE_STATUS: ImportTemplateStatusState = {
  saving: false,
  notice: null,
  error: null,
};

function createEmptyFields() {
  return {
    phase: 'empty' as ImportWizardPhase,
    step: 1 as 1 | 2 | 3 | 4,
    statusMessage: '',
    error: null as string | null,
    converting: false,
    committing: false,
    isReinspecting: false,
    selectedTemplateId: null as string | null,
    legacyXls: null as LegacyXlsNoticePayload | null,
    templateStatus: INITIAL_TEMPLATE_STATUS,
    work: makeWizardWorkState(),
  };
}

/** Indica si existe un borrador de importación activo en memoria que el contador puede reanudar. */
export function hasActiveImportDraft(state: ImportWizardState): boolean {
  return state.phase === 'wizard' && Boolean(state.work.inspection);
}

/** Store Zustand en memoria para preservar el borrador del Importador Excel al cambiar de pestaña. */
export const useImportWizardStore = create<ImportWizardState>((set) => ({
  ...createEmptyFields(),
  templates: [],
  ownerUserId: null,

  syncOwnerUser: (userId) =>
    set((s) => {
      if (!userId) {
        if (s.ownerUserId === null && s.phase === 'empty' && !s.work.inspection) return s;
        return { ...createEmptyFields(), templates: [], ownerUserId: null };
      }
      if (s.ownerUserId !== null && s.ownerUserId !== userId) {
        return { ...createEmptyFields(), templates: [], ownerUserId: userId };
      }
      return s.ownerUserId === userId ? s : { ownerUserId: userId };
    }),

  beginLoading: (message, options) =>
    set((s) => ({
      error: null,
      ownerUserId: options?.ownerUserId !== undefined ? options.ownerUserId : s.ownerUserId,
      ...(options?.converting
        ? { converting: true }
        : { phase: 'loading', statusMessage: message }),
    })),

  applyInspectionResult: (result, ownerUserId) =>
    set((s) => {
      const nextOwner = ownerUserId !== undefined ? ownerUserId : s.ownerUserId;
      if (result.status === 'LEGACY_XLS_DETECTED') {
        return {
          legacyXls: result.legacy,
          work: makeWizardWorkState(),
          selectedTemplateId: null,
          phase: 'legacy_xls',
          converting: false,
          ownerUserId: nextOwner,
        };
      }
      if (result.status === 'INSPECTED') {
        return {
          legacyXls: null,
          work: makeWizardWorkState(result.inspection, result.fileBase64),
          selectedTemplateId: null,
          templateStatus: INITIAL_TEMPLATE_STATUS,
          step: 1,
          phase: 'wizard',
          converting: false,
          ownerUserId: nextOwner,
        };
      }
      return {
        phase: s.work.inspection ? 'wizard' : 'empty',
        converting: false,
        ownerUserId: nextOwner,
      };
    }),

  setWorkUpdater: (updater) =>
    set((s) => ({
      work: typeof updater === 'function' ? updater(s.work) : updater,
    })),

  setStep: (step) => set({ step }),
  setPhase: (phase) => set({ phase }),
  setStatusMessage: (statusMessage) => set({ statusMessage }),
  setError: (error) => set({ error }),
  setTemplateId: (selectedTemplateId) => set({ selectedTemplateId }),
  setTemplates: (templates) =>
    set((s) => ({
      templates: typeof templates === 'function' ? templates(s.templates) : templates,
    })),
  setTemplateStatus: (templateStatus) => set({ templateStatus }),
  setReinspecting: (isReinspecting) => set({ isReinspecting }),
  setCommitting: (committing) => set({ committing }),
  setLegacyXls: (legacyXls) => set({ legacyXls }),
  completeSuccess: (receipt) =>
    set((s) => ({
      work: { ...s.work, receipt },
      committing: false,
      phase: 'success',
    })),
  resetWizard: () =>
    set({
      ...createEmptyFields(),
      templates: [],
      ownerUserId: null,
    }),
}));

useAuthSessionStore.subscribe((next, prev) => {
  const prevId = prev.currentUser?.id ?? null;
  const nextId = next.currentUser?.id ?? null;
  const st = useImportWizardStore.getState();
  if (prevId !== null && nextId === null) {
    st.resetWizard();
    return;
  }
  if (nextId !== null && st.ownerUserId !== null && st.ownerUserId !== nextId) {
    st.syncOwnerUser(nextId);
  }
});
