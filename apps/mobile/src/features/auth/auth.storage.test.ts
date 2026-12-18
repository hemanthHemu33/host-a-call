import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { secureStorage } from '@/platform/secure-storage';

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

import {
  clearPersistedAuthSnapshot,
  loadPersistedAuthSnapshot,
  persistAuthSnapshot,
} from './auth.storage';

describe('auth onboarding persistence', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  beforeEach(() => {
    storage.clear();
    resetAuthStore();
  });

  it('keeps the entered referral code through an onboarding restart', async () => {
    await persistAuthSnapshot({
      ...initialAuthStore,
      customerOnboarding: {
        ...initialCustomerOnboardingDraft,
        referralCode: 'SAMVAD-TEST',
      },
    });
    const restored = await loadPersistedAuthSnapshot();
    expect(restored.customerOnboarding.referralCode).toBe('SAMVAD-TEST');
  });

  it('does not restore an older snapshot after a concurrent clear', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(secureStorage, 'setItemAsync').mockImplementationOnce(
      async (key, value) => {
        await gate;
        storage.set(key, value);
      },
    );
    const pending = persistAuthSnapshot(initialAuthStore);
    await Promise.resolve();
    const cleared = clearPersistedAuthSnapshot();
    release();
    await Promise.all([pending, cleared]);
    expect(storage.size).toBe(0);
  });

  it('discards a snapshot cancelled while the native write finishes', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controller = new AbortController();
    vi.spyOn(secureStorage, 'setItemAsync').mockImplementationOnce(
      async (key, value) => {
        await gate;
        storage.set(key, value);
      },
    );
    const pending = persistAuthSnapshot(initialAuthStore, controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    await Promise.resolve();
    controller.abort();
    release();
    await rejected;
    expect(storage.size).toBe(0);
  });

  it('keeps a newer queued snapshot when an older cancelled write finishes', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controller = new AbortController();
    vi.spyOn(secureStorage, 'setItemAsync').mockImplementationOnce(
      async (key, value) => {
        await gate;
        storage.set(key, value);
      },
    );
    const old = persistAuthSnapshot(initialAuthStore, controller.signal);
    const rejected = expect(old).rejects.toMatchObject({ name: 'AbortError' });
    await Promise.resolve();
    controller.abort();
    const next = { ...initialAuthStore, sessionId: 'newer-account' };
    const saved = persistAuthSnapshot(next);
    release();
    await Promise.all([rejected, saved]);
    expect(await loadPersistedAuthSnapshot(false)).toEqual(next);
  });

  it('can read a snapshot without trusting it before backend verification', async () => {
    await persistAuthSnapshot({
      ...initialAuthStore,
      sessionId: 'previous-session',
      role: 'customer',
      phoneNumber: '+919876543210',
      accountStatus: 'active',
      ageGateStatus: 'confirmed',
    });
    const parsed = await loadPersistedAuthSnapshot(false);
    expect(parsed.sessionId).toBe('previous-session');
    expect(getAuthSnapshot().sessionId).toBeNull();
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
