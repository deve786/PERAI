import { create } from 'zustand';

interface AppState {
  /** Settings/DB-derived gate values have been loaded. */
  ready: boolean;
  onboardingDone: boolean;
  /** Data exists but this device has no PIN (e.g. after restoring on a new phone). */
  needsPin: boolean;
  locked: boolean;
  autoLockSeconds: number;
  biometricsEnabled: boolean;
  blockScreenshots: boolean;
  currentProfileId: string | null;
  /** True while the system biometric prompt is up (it backgrounds the app on Android). */
  authInProgress: boolean;
  /** Bumped after restore/clear so screens re-run queries. */
  dataVersion: number;
  /** Visit to open once the app is unlocked (set when a reminder is tapped). */
  pendingVisitId: string | null;

  setReady: (
    v: Partial<
      Pick<
        AppState,
        | 'onboardingDone'
        | 'needsPin'
        | 'locked'
        | 'autoLockSeconds'
        | 'biometricsEnabled'
        | 'blockScreenshots'
        | 'currentProfileId'
      >
    >,
  ) => void;
  setNeedsPin: (v: boolean) => void;
  setLocked: (locked: boolean) => void;
  setOnboardingDone: (done: boolean) => void;
  setAutoLockSeconds: (s: number) => void;
  setBiometricsEnabled: (v: boolean) => void;
  setBlockScreenshots: (v: boolean) => void;
  setCurrentProfileId: (id: string | null) => void;
  setAuthInProgress: (v: boolean) => void;
  setPendingVisitId: (id: string | null) => void;
  bumpDataVersion: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  ready: false,
  onboardingDone: false,
  needsPin: false,
  locked: true,
  autoLockSeconds: 60,
  biometricsEnabled: false,
  blockScreenshots: true,
  currentProfileId: null,
  authInProgress: false,
  dataVersion: 0,
  pendingVisitId: null,

  setReady: (v) => set({ ...v, ready: true }),
  setNeedsPin: (needsPin) => set({ needsPin }),
  setLocked: (locked) => set({ locked }),
  setOnboardingDone: (onboardingDone) => set({ onboardingDone }),
  setAutoLockSeconds: (autoLockSeconds) => set({ autoLockSeconds }),
  setBiometricsEnabled: (biometricsEnabled) => set({ biometricsEnabled }),
  setBlockScreenshots: (blockScreenshots) => set({ blockScreenshots }),
  setCurrentProfileId: (currentProfileId) => set({ currentProfileId }),
  setAuthInProgress: (authInProgress) => set({ authInProgress }),
  setPendingVisitId: (pendingVisitId) => set({ pendingVisitId }),
  bumpDataVersion: () => set((s) => ({ dataVersion: s.dataVersion + 1 })),
}));
