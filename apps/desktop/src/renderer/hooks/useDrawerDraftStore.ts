import { create } from 'zustand';
import type { PlameMode, TaxRegime } from '@contabcore/shared';
import { MODAL_DRAFT_TTL_MS, sanitizeDraftData } from './useModalDraftStore';

export const DRAWER_DRAFT_TTL_MS = MODAL_DRAFT_TTL_MS;

export type Drawer360TabId = 'summary' | 'vault' | 'notes' | 'evidences' | 'dynamic';

export interface DrawerSummaryDraft {
  editing: boolean;
  razonSocial: string;
  nombreComercial: string;
  regimen: TaxRegime;
  plameMode: PlameMode;
  sireAfecto: boolean;
  sireAfectoDesde: string;
  acreditacionMypeFecha: string;
  esPrico: boolean;
  pdt710Estado: 'NO_APLICA' | 'PENDIENTE' | 'PRESENTADO' | 'EXONERADO';
  rentaAnualMonto: string;
  beneficiarioFinal: boolean;
  fraccionamientoInfo: string;
  dniTitular: string;
  direccion: string;
  telefono: string;
  fechaInicio: string;
  cuentasBancarias: string;
  assignedUserId: string;
  assignedUserTouched: boolean;
  tagIds: string[];
  tagsTouched: boolean;
}

export interface DrawerNoteDraft {
  noteType: 'OPERATIONAL' | 'TAX_ALERT' | 'EXCEL_COMMENT';
  content: string;
}

export interface ClientDrawerDraftData {
  activeTab?: Drawer360TabId;
  summary?: Partial<DrawerSummaryDraft>;
  note?: Partial<DrawerNoteDraft>;
  dynamic?: Record<string, string>;
}

export interface ClientDrawerDraftEntry {
  data: ClientDrawerDraftData;
  updatedAtMs: number;
  isOpen: boolean;
  expiresAtMs: number | null;
  timerId: ReturnType<typeof setTimeout> | null;
}

export interface DrawerDraftState {
  drafts: Record<string, ClientDrawerDraftEntry>;
  openClients: Record<string, true>;
  markDrawerOpen: (clientId: string) => void;
  saveSectionDraft: <K extends 'summary' | 'note' | 'dynamic'>(
    clientId: string,
    section: K,
    payload: NonNullable<ClientDrawerDraftData[K]> | null,
  ) => void;
  saveActiveTab: (clientId: string, tab: Drawer360TabId) => void;
  markDrawerClosed: (clientId: string, ttlMs?: number) => void;
  getClientDraft: (clientId: string) => ClientDrawerDraftData | null;
  hasUnsavedDraft: (clientId: string) => boolean;
  clearSectionDraft: (clientId: string, section: 'summary' | 'note' | 'dynamic') => void;
  clearClientDraft: (clientId: string) => void;
  clearAllDrafts: () => void;
}

function withoutKey<T>(rec: Record<string, T>, key: string): Record<string, T> {
  const next = { ...rec };
  delete next[key];
  return next;
}

function buildEntry(
  data: ClientDrawerDraftData,
  isOpen: boolean,
  ex: ClientDrawerDraftEntry | undefined,
): ClientDrawerDraftEntry {
  return {
    data,
    updatedAtMs: Date.now(),
    isOpen,
    expiresAtMs: isOpen ? null : (ex?.expiresAtMs ?? null),
    timerId: isOpen ? null : (ex?.timerId ?? null),
  };
}

function hasPendingSections(data: ClientDrawerDraftData | undefined): boolean {
  if (!data) return false;
  if (data.summary && Object.keys(data.summary).length > 0) return true;
  if (data.note?.content && data.note.content.trim().length > 0) return true;
  return Boolean(data.dynamic && Object.keys(data.dynamic).length > 0);
}

/** Store Zustand de borradores por clientId para Ficha 360° (TTL 5 min al cerrarse, Zero-Trust). */
export const useDrawerDraftStore = create<DrawerDraftState>((set, get) => ({
  drafts: {},
  openClients: {},

  markDrawerOpen: (clientId) =>
    set((s) => {
      const openClients: Record<string, true> = { ...s.openClients, [clientId]: true };
      const ex = s.drafts[clientId];
      if (!ex) return { openClients };
      if (ex.timerId !== null) clearTimeout(ex.timerId);
      return {
        openClients,
        drafts: {
          ...s.drafts,
          [clientId]: { ...ex, isOpen: true, expiresAtMs: null, timerId: null },
        },
      };
    }),

  saveSectionDraft: (clientId, section, payload) => {
    const clean = sanitizeDraftData(payload as Record<string, unknown> | null);
    if (Object.keys(clean).length === 0) return get().clearSectionDraft(clientId, section);
    set((s) => {
      const isOpen = Boolean(s.openClients[clientId]);
      const ex = s.drafts[clientId];
      if (isOpen && ex?.timerId !== null && ex?.timerId !== undefined) clearTimeout(ex.timerId);
      return {
        drafts: {
          ...s.drafts,
          [clientId]: buildEntry({ ...(ex?.data ?? {}), [section]: clean }, isOpen, ex),
        },
      };
    });
  },

  saveActiveTab: (clientId, activeTab) =>
    set((s) => {
      const isOpen = Boolean(s.openClients[clientId]);
      const ex = s.drafts[clientId];
      return {
        drafts: {
          ...s.drafts,
          [clientId]: buildEntry({ ...(ex?.data ?? {}), activeTab }, isOpen, ex),
        },
      };
    }),

  markDrawerClosed: (clientId, ttlMs = DRAWER_DRAFT_TTL_MS) =>
    set((s) => {
      const openClients = withoutKey(s.openClients, clientId);
      const ex = s.drafts[clientId];
      if (!ex) return { openClients };
      if (ex.timerId !== null) clearTimeout(ex.timerId);
      if (ttlMs <= 0) return { openClients, drafts: withoutKey(s.drafts, clientId) };
      const timerId = setTimeout(() => {
        set((curr) => {
          const curEntry = curr.drafts[clientId];
          if (!curEntry || curEntry.isOpen) return curr;
          return { drafts: withoutKey(curr.drafts, clientId) };
        });
      }, ttlMs);
      return {
        openClients,
        drafts: {
          ...s.drafts,
          [clientId]: { ...ex, isOpen: false, expiresAtMs: Date.now() + ttlMs, timerId },
        },
      };
    }),

  getClientDraft: (clientId) => get().drafts[clientId]?.data ?? null,
  hasUnsavedDraft: (clientId) => hasPendingSections(get().drafts[clientId]?.data),

  clearSectionDraft: (clientId, section) =>
    set((s) => {
      const ex = s.drafts[clientId];
      if (!ex) return s;
      const nextData = { ...ex.data };
      delete nextData[section];
      if (!hasPendingSections(nextData) && !nextData.activeTab) {
        if (ex.timerId !== null) clearTimeout(ex.timerId);
        return { drafts: withoutKey(s.drafts, clientId) };
      }
      return {
        drafts: { ...s.drafts, [clientId]: { ...ex, data: nextData, updatedAtMs: Date.now() } },
      };
    }),

  clearClientDraft: (clientId) =>
    set((s) => {
      const ex = s.drafts[clientId];
      if (ex?.timerId !== null && ex?.timerId !== undefined) clearTimeout(ex.timerId);
      return ex ? { drafts: withoutKey(s.drafts, clientId) } : s;
    }),

  clearAllDrafts: () =>
    set((s) => {
      for (const entry of Object.values(s.drafts)) {
        if (entry.timerId !== null) clearTimeout(entry.timerId);
      }
      return { drafts: {}, openClients: {} };
    }),
}));
