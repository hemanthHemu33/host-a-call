import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => new Map<string, string>());

vi.mock('@/platform/secure-storage', () => ({
  secureStorage: {
    deleteItemAsync: (key: string) => {
      storage.delete(key);
      return Promise.resolve();
    },
    getItemAsync: (key: string) => Promise.resolve(storage.get(key) ?? null),
    setItemAsync: (key: string, value: string) => {
      storage.set(key, value);
      return Promise.resolve();
    },
  },
}));

import { resolveDefaultRoute } from '@/navigation/navigation-store';
import {
  getAuthSnapshot,
  initialAuthStore,
  initialCustomerOnboardingDraft,
  resetAuthStore,
} from '@/store/auth.store';

import { loadPersistedAuthSnapshot, persistAuthSnapshot } from './auth.storage';

describe('auth onboarding persistence', () => {
  beforeEach(() => {
    storage.clear();
    resetAuthStore();
  });

  it('reopens a submitted host application on the pending approval screen', async () => {
    await persistAuthSnapshot({
      ...initialAuthStore,
      accountStatus: 'active',
      ageGateStatus: 'confirmed',
      customerOnboarding: {
        ...initialCustomerOnboardingDraft,
        currentStep: 'hostApproval',
        dateOfBirthInput: '01/01/2000',
        displayName: 'Pending Host',
        gender: 'woman',
        hostAgreementAcceptedAtIso: '2026-11-09T08:00:00.000Z',
        hostApplicationSubmittedAtIso: '2026-11-09T08:02:00.000Z',
        hostKycDocumentType: 'pan',
        hostKycSubmittedAtIso: '2026-11-09T08:01:00.000Z',
        hostVoiceIntroUrl: 'https://example.test/voice.m4a',
        hostVoiceVerificationDurationSeconds: 15,
        hostVoiceVerificationRecordingUri: 'file:///voice.m4a',
        hostVoiceVerificationStatus: 'pending',
        hostVoiceVerificationSubmittedAtIso: '2026-11-09T07:59:00.000Z',
        matchTags: ['friendship'],
        primaryLanguage: 'English',
      },
      customerRouteTarget: 'onboarding',
      phoneNumber: '+918522871775',
      role: 'customer',
      sessionId: 'pending-host-session',
    });

    resetAuthStore();
    const restored = await loadPersistedAuthSnapshot();

    expect(restored.customerOnboarding.currentStep).toBe('hostApproval');
    expect(resolveDefaultRoute(getAuthSnapshot())).toBe(
      '/(customer-onboarding)/host-approval',
    );
  });
});
