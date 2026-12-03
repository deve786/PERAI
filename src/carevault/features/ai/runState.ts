import { create } from 'zustand';

/** Tiny store: `tick` changes whenever the job queue should be re-checked. */
interface RunState {
  tick: number;
  bump: () => void;
}

export const useAiRunState = create<RunState>((set) => ({
  tick: 0,
  bump: () => set((s) => ({ tick: s.tick + 1 })),
}));
