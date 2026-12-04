import { create } from 'zustand';

export const MODAL_DRAFT_TTL_MS = 300_000;

export interface ModalDraftEntry<T = Record<string, unknown>> {
  data: T;
  contextKey?: string;
  updatedAtMs: number;
  isOpen: boolean;
  expiresAtMs: number | null;
  timerId: ReturnType<typeof setTimeout> | null;
}

export interface ModalDraftState {
  drafts: Record<string, ModalDraftEntry<Record<string, unknown>>>;
  openModals: Record<string, true>;
  markModalOpen: (modalId: string, contextKey?: string) => void;
  saveDraft: <T extends Record<string, unknown>>(
    modalId: string,
    partialData: T | null | undefined,
    contextKey?: string,
  ) => void;
  markModalClosed: (modalId: string, ttlMs?: number) => void;
  getDraft: <T = Record<string, unknown>>(modalId: string, contextKey?: string) => T | null;
  hasDraft: (modalId: string, contextKey?: string) => boolean;
  clearDraft: (modalId: string) => void;
  clearAllDrafts: () => void;
}

const FORBIDDEN_KEYS = new Set([
  'solsecret',
  'plaintextsecret',
  'password',
  'newpassword',
  'confirmpassword',
  'currentpassword',
  'masterpassword',
  'pin',
  'newpin',
  'recoverykey',
  'secret',
  'credential',
]);
const FORBIDDEN_RE = /(password|plaintext|recoverykey|solsecret|newpin)/i;
const isForbiddenKey = (k: string) => FORBIDDEN_KEYS.has(k.toLowerCase()) || FORBIDDEN_RE.test(k);
const isPlainRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Filtra estrictamente secretos y undefined antes de guardar cualquier borrador en memoria. */
export function sanitizeDraftData<T extends Record<string, unknown>>(
  input: T | null | undefined,
): Record<string, unknown> {
  if (!isPlainRecord(input)) return {};
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(input)) {
    if (val === undefined || isForbiddenKey(key)) continue;
    if (isPlainRecord(val)) {
      const nested = sanitizeDraftData(val);
      if (Object.keys(nested).length > 0) clean[key] = nested;
    } else clean[key] = val;
  }
  return clean;
}

/** Store Zustand de borradores independientes por modalId (TTL 5 min al cerrarse, Zero-Trust). */
export const useModalDraftStore = create<ModalDraftState>((set, get) => ({
  drafts: {},
  openModals: {},

  markModalOpen: (modalId, contextKey) =>
    set((s) => {
      const openModals: Record<string, true> = { ...s.openModals, [modalId]: true };
      const ex = s.drafts[modalId];
      if (!ex) return { openModals };
      if (ex.timerId !== null) clearTimeout(ex.timerId);
      if (contextKey !== undefined && ex.contextKey !== contextKey) {
        const nextDrafts = { ...s.drafts };
        delete nextDrafts[modalId];
        return { drafts: nextDrafts, openModals };
      }
      return {
        openModals,
        drafts: {
          ...s.drafts,
          [modalId]: { ...ex, isOpen: true, expiresAtMs: null, timerId: null },
        },
      };
    }),

  saveDraft: (modalId, partialData, contextKey) => {
    const clean = sanitizeDraftData(partialData);
    if (Object.keys(clean).length === 0) return get().clearDraft(modalId);
    set((s) => {
      const isOpen = Boolean(s.openModals[modalId]);
      const ex = s.drafts[modalId];
      if (isOpen && ex?.timerId != null) clearTimeout(ex.timerId);
      return {
        drafts: {
          ...s.drafts,
          [modalId]: {
            data: clean,
            ...(contextKey !== undefined ? { contextKey } : {}),
            updatedAtMs: Date.now(),
            isOpen,
            expiresAtMs: isOpen ? null : (ex?.expiresAtMs ?? null),
            timerId: isOpen ? null : (ex?.timerId ?? null),
          },
        },
      };
    });
  },

  markModalClosed: (modalId, ttlMs = MODAL_DRAFT_TTL_MS) =>
    set((s) => {
      const openModals = { ...s.openModals };
      delete openModals[modalId];
      const ex = s.drafts[modalId];
      if (!ex || Object.keys(ex.data).length === 0) {
        if (ex?.timerId != null) clearTimeout(ex.timerId);
        if (!ex) return { openModals };
        const nextDrafts = { ...s.drafts };
        delete nextDrafts[modalId];
        return { drafts: nextDrafts, openModals };
      }
      if (ex.timerId !== null) clearTimeout(ex.timerId);
      const timerId = setTimeout(() => useModalDraftStore.getState().clearDraft(modalId), ttlMs);
      return {
        openModals,
        drafts: {
          ...s.drafts,
          [modalId]: { ...ex, isOpen: false, expiresAtMs: Date.now() + ttlMs, timerId },
        },
      };
    }),

  getDraft: (modalId, contextKey) => {
    const ex = get().drafts[modalId];
    if (!ex || (contextKey !== undefined && ex.contextKey !== contextKey)) return null;
    return ex.data as never;
  },

  hasDraft: (modalId, contextKey) => get().getDraft(modalId, contextKey) !== null,

  clearDraft: (modalId) =>
    set((s) => {
      const ex = s.drafts[modalId];
      if (!ex) return s;
      if (ex.timerId !== null) clearTimeout(ex.timerId);
      const nextDrafts = { ...s.drafts };
      delete nextDrafts[modalId];
      return { drafts: nextDrafts };
    }),

  clearAllDrafts: () =>
    set((s) => {
      for (const e of Object.values(s.drafts)) if (e.timerId !== null) clearTimeout(e.timerId);
      return Object.keys(s.drafts).length === 0 && Object.keys(s.openModals).length === 0
        ? s
        : { drafts: {}, openModals: {} };
    }),
}));
