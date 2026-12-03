import { create } from 'zustand';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: number;
  kind: ToastKind;
  text: string;
  /** Optional action button, e.g. "Undo" after a delete. */
  actionLabel?: string;
  onAction?: () => void;
  durationMs: number;
}

interface ToastState {
  current: ToastMessage | null;
  show: (text: string, opts?: Partial<Omit<ToastMessage, 'id' | 'text'>>) => void;
  dismiss: () => void;
}

let nextId = 1;

export const useToastStore = create<ToastState>((set) => ({
  current: null,
  show: (text, opts = {}) =>
    set({ current: { id: nextId++, kind: 'info', durationMs: 3500, ...opts, text } }),
  dismiss: () => set({ current: null }),
}));

/** Imperative helpers usable outside React components (queries, handlers). */
export const toast = {
  success: (text: string) => useToastStore.getState().show(text, { kind: 'success' }),
  error: (text: string) => useToastStore.getState().show(text, { kind: 'error', durationMs: 5000 }),
  info: (text: string) => useToastStore.getState().show(text, { kind: 'info' }),
  /** Toast with an action (e.g. Undo). Stays a little longer so it can be tapped. */
  withAction: (text: string, actionLabel: string, onAction: () => void) =>
    useToastStore.getState().show(text, { kind: 'info', actionLabel, onAction, durationMs: 6000 }),
};
