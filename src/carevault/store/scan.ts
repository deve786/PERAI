import { create } from 'zustand';

export interface ScanResult {
  uri: string;
  mimeType: string;
}

/** Hand-off from the scanner screen back to whichever visit form opened it. */
interface ScanState {
  results: ScanResult[];
  push: (r: ScanResult) => void;
  take: () => ScanResult[];
}

export const useScanStore = create<ScanState>((set, get) => ({
  results: [],
  push: (r) => set((s) => ({ results: [...s.results, r] })),
  take: () => {
    const out = get().results;
    set({ results: [] });
    return out;
  },
}));
