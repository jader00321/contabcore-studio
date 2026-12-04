import { create } from 'zustand';

export interface ActivePopoverState {
  activePopoverId: string | null;
  openPopover: (id: string) => void;
  closePopover: (id?: string) => void;
  togglePopover: (id: string) => void;
}

/** Store Zustand global para exclusividad de popovers y menús contextuales sin superposición. */
export const useActivePopoverStore = create<ActivePopoverState>((set) => ({
  activePopoverId: null,

  openPopover: (id) => set({ activePopoverId: id }),

  closePopover: (id) =>
    set((s) => {
      if (!s.activePopoverId) return s;
      if (id !== undefined && s.activePopoverId !== id) return s;
      return { activePopoverId: null };
    }),

  togglePopover: (id) =>
    set((s) => ({
      activePopoverId: s.activePopoverId === id ? null : id,
    })),
}));
