import { create } from 'zustand';

export type ToastTone = 'success' | 'info' | 'warning' | 'error';

export interface PushToastInput {
  tone: ToastTone;
  title: string;
  description?: string;
  durationMs?: number;
}

export interface ToastRecord extends PushToastInput {
  id: string;
  durationMs: number;
}

interface ToastState {
  toasts: ToastRecord[];
  pushToast: (input: PushToastInput) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

const MAX_VISIBLE_TOASTS = 3;
const DEFAULT_TOAST_MS = 3500;
const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();
let toastCounter = 0;

function clearToastTimer(id: string): void {
  const timer = toastTimers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    toastTimers.delete(id);
  }
}

/** Store global de notificaciones Toast con tope simultáneo de 3 y limpieza determinista de timers. */
export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],

  pushToast: (input) => {
    const id = `cc-toast-${++toastCounter}`;
    const durationMs = input.durationMs ?? DEFAULT_TOAST_MS;
    const record: ToastRecord = { ...input, id, durationMs };

    set((state) => {
      const combined = [...state.toasts, record];
      const overflow = combined.length - MAX_VISIBLE_TOASTS;
      if (overflow > 0) {
        for (const evicted of combined.slice(0, overflow)) {
          clearToastTimer(evicted.id);
        }
      }
      return { toasts: combined.slice(-MAX_VISIBLE_TOASTS) };
    });

    if (durationMs > 0) {
      const handle = setTimeout(() => {
        get().dismissToast(id);
      }, durationMs);
      toastTimers.set(id, handle);
    }

    return id;
  },

  dismissToast: (id) => {
    clearToastTimer(id);
    set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }));
  },

  clearToasts: () => {
    for (const handle of toastTimers.values()) clearTimeout(handle);
    toastTimers.clear();
    set({ toasts: [] });
  },
}));

/** Atajo imperativo para disparar un Toast desde controladores o acciones UI sin suscribirse al hook. */
export function pushToast(input: PushToastInput): string {
  return useToastStore.getState().pushToast(input);
}
