import { describe, expect, it } from 'vitest';
import {
  initialCustomerOnboardingDraft,
  initialAuthStore,
  useAuthStore,
} from '@/store/auth.store';
import {
  recoverHostOnboardingProfile,
  restoredAgeGateStatus,
} from './auth-profile-recovery';

const now = new Date('2026-11-17T00:00:00Z');
describe('authoritative profile recovery', () => {
  it.each([
    [null, 'unknown'],
    [{ ageConfirmed: true }, 'unknown'],
    [{ dateOfBirth: '2000-02-30' }, 'unknown'],
    [{ dateOfBirth: '2099-01-01' }, 'unknown'],
    [{ dateOfBirth: '2008-11-18' }, 'underage-blocked'],
    [{ dateOfBirth: '2008-11-17' }, 'confirmed'],
  ])(
    'derives age status from a valid persisted birthday: %j',
    (profile, expected) => {
      expect(restoredAgeGateStatus(profile, now)).toBe(expected);
    },
  );
  it('filters invalid server choices and preserves device-specific progress', () => {
    const draft = {
      ...initialCustomerOnboardingDraft,
      currentStep: 'hostAgreement' as const,
      hostVoiceIntroUrl: 'saved-voice',
    };
    const recovered = recoverHostOnboardingProfile(draft, {
      languages: ['Telugu', 'invalid', 'Telugu', 'English'],
      categories: ['Friendship', 'unknown'],
    });
    expect(recovered).toMatchObject({
      currentStep: 'hostAgreement',
      hostVoiceIntroUrl: 'saved-voice',
      primaryLanguage: 'Telugu',
      secondaryLanguage: 'English',
      matchTags: ['friendship'],
    });
  });
  it('does not confirm adulthood merely because OTP established a session', () => {
    useAuthStore.getState().replaceSnapshot(initialAuthStore);
    useAuthStore.getState().setSession({
      phoneNumber: '+919000000001',
      role: 'customer',
      sessionId: 'new-user',
      customerRouteTarget: 'onboarding',
    });
    expect(useAuthStore.getState().ageGateStatus).toBe('unknown');
    useAuthStore.getState().clearAll();
  });
});
