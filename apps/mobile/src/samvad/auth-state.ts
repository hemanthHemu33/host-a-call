import { create } from 'zustand';

import type {
  SamvadAccountState,
  SamvadOtpReservation,
  SamvadSession,
} from './api';

export type SamvadOtpChallenge = SamvadOtpReservation & {
  invalidAttempts: number;
  phoneNumber: string;
  resendCount: number;
  sentAtMs: number;
};

export type SamvadOnboardingDraft = {
  displayName: string;
  gender: 'FEMALE' | 'MALE' | null;
  languages: string[];
  matchTags: string[];
  voiceDurationSeconds: number | null;
  voiceRecordingUri: string | null;
};

export const initialSamvadOnboardingDraft: SamvadOnboardingDraft = {
  displayName: '',
  gender: null,
  languages: [],
  matchTags: [],
  voiceDurationSeconds: null,
  voiceRecordingUri: null,
};

type SamvadAuthState = {
  accountState: SamvadAccountState | null;
  dateOfBirth: string | null;
  maintenanceMessage: string | null;
  onboarding: SamvadOnboardingDraft;
  otpChallenge: SamvadOtpChallenge | null;
  phoneNumber: string | null;
  session: SamvadSession | null;
  updateUrl: string | null;
  setAccountState: (accountState: SamvadAccountState | null) => void;
  setDateOfBirth: (dateOfBirth: string | null) => void;
  setMaintenanceMessage: (message: string | null) => void;
  updateOnboarding: (patch: Partial<SamvadOnboardingDraft>) => void;
  setOtpChallenge: (challenge: SamvadOtpChallenge | null) => void;
  setPhoneNumber: (phoneNumber: string | null) => void;
  setSession: (session: SamvadSession | null) => void;
  setUpdateUrl: (url: string | null) => void;
};

export const useSamvadAuthStore = create<SamvadAuthState>((set) => ({
  accountState: null,
  dateOfBirth: null,
  maintenanceMessage: null,
  onboarding: { ...initialSamvadOnboardingDraft },
  otpChallenge: null,
  phoneNumber: null,
  session: null,
  updateUrl: null,
  setAccountState: (accountState) => {
    set({ accountState });
  },
  setDateOfBirth: (dateOfBirth) => {
    set({ dateOfBirth });
  },
  setMaintenanceMessage: (maintenanceMessage) => {
    set({ maintenanceMessage });
  },
  updateOnboarding: (patch) => {
    set((state) => ({ onboarding: { ...state.onboarding, ...patch } }));
  },
  setOtpChallenge: (otpChallenge) => {
    set({ otpChallenge });
  },
  setPhoneNumber: (phoneNumber) => {
    set({ phoneNumber });
  },
  setSession: (session) => {
    set({
      accountState: session?.user.accountState ?? null,
      ...(session === null
        ? {
            dateOfBirth: null,
            onboarding: { ...initialSamvadOnboardingDraft },
          }
        : {}),
      session,
    });
  },
  setUpdateUrl: (updateUrl) => {
    set({ updateUrl });
  },
}));
