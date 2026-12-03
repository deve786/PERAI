import { create } from 'zustand';

import type { ProfileFormOutput } from '@cv/features/profiles/schema';

/** In-memory only: holds onboarding answers until the final step writes everything at once. */
interface OnboardingState {
  profile: ProfileFormOutput | null;
  pin: string | null;
  setProfile: (p: ProfileFormOutput) => void;
  setPin: (pin: string) => void;
  reset: () => void;
}

export const useOnboardingStore = create<OnboardingState>((set) => ({
  profile: null,
  pin: null,
  setProfile: (profile) => set({ profile }),
  setPin: (pin) => set({ pin }),
  reset: () => set({ profile: null, pin: null }),
}));
