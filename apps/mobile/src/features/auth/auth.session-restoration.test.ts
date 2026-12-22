import { beforeEach, describe, expect, it, vi } from 'vitest';

const backend = vi.hoisted(() => ({
  application: vi.fn(),
  agreement: vi.fn(),
  kyc: vi.fn(),
  registerHost: vi.fn(),
  profile: vi.fn(),
  refresh: vi.fn(),
}));
const storage = vi.hoisted(() => new Map<string, string>());

vi.mock('@react-native-firebase/auth', () => ({
  getAuth: vi.fn(),
  signInWithPhoneNumber: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock('./firebase-phone-auth', () => ({
  confirmFirebasePhoneOtp: vi.fn(() => Promise.resolve('firebase-token')),
  clearFirebasePhoneSession: vi.fn(),
  requestFirebasePhoneOtp: vi.fn(),
}));
vi.mock('@/samvad/device', () => ({ getSamvadDeviceContext: vi.fn() }));
vi.mock('../customer-onboarding/host-agreement.api', () => ({
  getHostAgreement: backend.agreement,
}));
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
vi.mock('./samvad-auth.api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...(actual as object),
    getSamvadHostApplicationStatus: backend.application,
    getSamvadKycStatus: backend.kyc,
    registerSamvadHost: backend.registerHost,
    getSamvadProfile: backend.profile,
    refreshSamvadTokens: backend.refresh,
  };
});

import {
  initialAuthStore,
  initialCustomerOnboardingDraft,
} from '@/store/auth.store';
import { resolveCustomerOnboardingStep } from '../customer-onboarding/customer-onboarding.models';
import {
  createSamvadCustomerAuthAdapter,
  registerSamvadAccount,
  restoreSamvadAuthSession,
} from './auth.adapters';
import { SamvadApiError } from './samvad-auth.api';
import {
  clearSamvadTokens,
  loadSamvadTokens,
  saveSamvadTokens,
} from './samvad-session.storage';

const tokens = {
  accessToken: 'access',
  refreshToken: 'refresh',
  tokenType: 'Bearer' as const,
};

describe('backend session restoration', () => {
  beforeEach(async () => {
    await clearSamvadTokens();
    storage.clear();
    vi.clearAllMocks();
    backend.agreement.mockReset().mockResolvedValue({ receipt: null });
  });

  it.each([null, '2026-11-24T00:00:00.000Z'])(
    'restores only the current server agreement evidence for a DRAFT Host: %s',
    async (acceptedAtIso) => {
      await saveSamvadTokens(tokens);
      backend.profile.mockResolvedValue({
        user: {
          id: 'host-1',
          phoneNumber: '+919876543210',
          role: 'HOST',
          isProfileComplete: true,
        },
        profile: {
          displayName: 'Host',
          status: 'DRAFT',
          dateOfBirth: '2000-01-01',
          languages: ['English'],
          categories: ['Friendship'],
        },
      });
      backend.application.mockResolvedValue({
        status: 'DRAFT',
        updatedAt: null,
        rejectionReason: null,
      });
      backend.agreement.mockResolvedValue({
        receipt: acceptedAtIso === null ? null : { acceptedAtIso },
      });
      const restored = await restoreSamvadAuthSession({
        ...initialAuthStore,
        sessionId: 'host-1',
        customerOnboarding: {
          ...initialCustomerOnboardingDraft,
          hostAgreementAcceptedAtIso: '2020-01-01T00:00:00.000Z',
        },
      });
      expect(restored?.customerOnboarding.hostAgreementAcceptedAtIso).toBe(
        acceptedAtIso,
      );
      expect(backend.agreement).toHaveBeenCalledWith(
        'host-1',
        expect.any(AbortSignal),
      );
    },
  );

  it('keeps the session when agreement restoration is temporarily unavailable', async () => {
    await saveSamvadTokens(tokens);
    backend.profile.mockResolvedValue({
      user: {
        id: 'host-1',
        phoneNumber: '+919876543210',
        role: 'HOST',
        isProfileComplete: true,
      },
      profile: { status: 'DRAFT' },
    });
    backend.application.mockResolvedValue({ status: 'DRAFT' });
    backend.agreement.mockRejectedValue(
      new SamvadApiError('Temporarily unavailable', 503),
    );
    await expect(restoreSamvadAuthSession(initialAuthStore)).rejects.toThrow(
      'Temporarily unavailable',
    );
    expect(await loadSamvadTokens()).toEqual(tokens);
  });

  it('stops an abandoned restore without treating cancellation as an invalid session', async () => {
    await saveSamvadTokens(tokens);
    let release!: (value: unknown) => void;
    backend.profile.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const controller = new AbortController();
    const pending = restoreSamvadAuthSession(
      initialAuthStore,
      controller.signal,
    );
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    await vi.waitFor(() => {
      expect(backend.profile).toHaveBeenCalledTimes(1);
    });
    controller.abort();
    const signal: unknown = backend.profile.mock.calls[0]?.[1];
    expect(signal).toBeInstanceOf(AbortSignal);
    expect((signal as AbortSignal).aborted).toBe(true);
    release({
      user: {
        id: 'caller-1',
        role: 'CALLER',
        phoneNumber: '+919876543210',
        isProfileComplete: true,
      },
      profile: {},
    });
    await rejected;
    expect(await loadSamvadTokens()).toEqual(tokens);
  });

  it('restores a submitted host on a fresh device from backend state', async () => {
    await saveSamvadTokens(tokens);
    backend.profile.mockResolvedValue({
      user: {
        id: 'host-1',
        phoneNumber: '+919876543210',
        role: 'HOST',
        isProfileComplete: true,
      },
      profile: { displayName: 'Host', status: 'UNDER_REVIEW' },
    });
    backend.application.mockResolvedValue({
      status: 'UNDER_REVIEW',
      submittedAt: '2026-11-16T01:00:00.000Z',
      updatedAt: '2026-11-16T01:01:00.000Z',
      rejectionReason: null,
    });

    const restored = await restoreSamvadAuthSession(initialAuthStore);
    expect(restored).toMatchObject({
      sessionId: 'host-1',
      role: 'customer',
      customerRouteTarget: 'onboarding',
      customerOnboarding: {
        currentStep: 'hostApproval',
        displayName: 'Host',
        gender: 'woman',
        hostApplicationSubmittedAtIso: '2026-11-16T01:00:00.000Z',
      },
    });
    if (restored === null) throw new Error('Expected restored host session.');
    expect(resolveCustomerOnboardingStep(restored.customerOnboarding)).toBe(
      'hostApproval',
    );
  });

  it('retains a valid session when profile fetch is offline', async () => {
    await saveSamvadTokens(tokens);
    backend.profile.mockRejectedValue(new TypeError('Network request failed'));
    await expect(restoreSamvadAuthSession(initialAuthStore)).rejects.toThrow(
      'Network request failed',
    );
    expect(await loadSamvadTokens()).toEqual(tokens);
  });

  it('renews an expired token while checking a pending host application', async () => {
    await saveSamvadTokens(tokens);
    backend.profile.mockResolvedValue({
      user: {
        id: 'host-1',
        phoneNumber: '+919876543210',
        role: 'HOST',
        isProfileComplete: true,
      },
      profile: { displayName: 'Host', status: 'UNDER_REVIEW' },
    });
    backend.application
      .mockRejectedValueOnce(new SamvadApiError('Expired', 401))
      .mockResolvedValueOnce({
        status: 'UNDER_REVIEW',
        submittedAt: '2026-11-16T01:00:00.000Z',
        updatedAt: null,
        rejectionReason: null,
      });
    backend.refresh.mockResolvedValue({ ...tokens, accessToken: 'renewed' });
    await expect(
      restoreSamvadAuthSession(initialAuthStore),
    ).resolves.toMatchObject({ sessionId: 'host-1' });
    expect(await loadSamvadTokens()).toMatchObject({ accessToken: 'renewed' });
  });

  it('clears invalid credentials after refresh rejection', async () => {
    await saveSamvadTokens(tokens);
    backend.profile.mockRejectedValue(new SamvadApiError('Unauthorized', 401));
    backend.refresh.mockRejectedValue(new SamvadApiError('Expired', 401));
    await expect(
      restoreSamvadAuthSession(initialAuthStore),
    ).resolves.toBeNull();
    expect(await loadSamvadTokens()).toBeNull();
  });

  it.each(['success', 'unauthorized'])(
    'does not apply an old startup response (%s) to a new login',
    async (outcome) => {
      await saveSamvadTokens(tokens);
      let resolve!: (value: unknown) => void;
      let reject!: (value: unknown) => void;
      backend.profile.mockReturnValueOnce(
        new Promise((yes, no) => {
          resolve = yes;
          reject = no;
        }),
      );
      const pending = restoreSamvadAuthSession(initialAuthStore);
      const cancelled = expect(pending).rejects.toMatchObject({
        name: 'AbortError',
      });
      await vi.waitFor(() => {
        expect(backend.profile).toHaveBeenCalledTimes(1);
      });
      const newer = {
        ...tokens,
        accessToken: 'new-account',
        refreshToken: 'new-account-refresh',
      };
      await saveSamvadTokens(newer);
      if (outcome === 'unauthorized')
        reject(new SamvadApiError('Expired', 401));
      else
        resolve({
          user: { id: 'old-account', role: 'CALLER', isProfileComplete: true },
          profile: {},
        });
      await cancelled;
      expect(await loadSamvadTokens()).toEqual(newer);
      expect(backend.refresh).not.toHaveBeenCalled();
    },
  );

  it('discards a previous account draft when the backend identity changes', async () => {
    await saveSamvadTokens(tokens);
    backend.profile.mockResolvedValue({
      user: {
        id: 'caller-2',
        phoneNumber: '+919876543212',
        role: 'CALLER',
        isProfileComplete: true,
      },
      profile: {},
    });
    const restored = await restoreSamvadAuthSession({
      ...initialAuthStore,
      sessionId: 'caller-1',
      customerOnboarding: {
        ...initialCustomerOnboardingDraft,
        displayName: 'Old account',
      },
    });
    expect(restored?.customerOnboarding.displayName).toBe('');
  });
  it('recovers saved DRAFT details without treating OTP or a boolean age flag as age proof', async () => {
    await saveSamvadTokens(tokens);
    backend.profile.mockResolvedValue({
      user: {
        id: 'host-1',
        phoneNumber: '+919876543210',
        role: 'HOST',
        isProfileComplete: true,
      },
      profile: {
        displayName: 'Saved host',
        status: 'DRAFT',
        dateOfBirth: '2000-03-12T00:00:00.000Z',
        languages: ['Telugu', 'English'],
        categories: ['Friendship', 'Emotional support'],
      },
    });
    backend.application.mockResolvedValue({
      status: 'DRAFT',
      updatedAt: null,
      rejectionReason: null,
    });
    const restored = await restoreSamvadAuthSession(initialAuthStore);
    expect(restored).toMatchObject({
      ageGateStatus: 'confirmed',
      customerRouteTarget: 'onboarding',
      customerOnboarding: {
        dateOfBirthInput: '12/03/2000',
        displayName: 'Saved host',
        gender: 'woman',
        primaryLanguage: 'Telugu',
        secondaryLanguage: 'English',
        matchTags: ['friendship', 'emotional-support'],
      },
    });
    if (!restored) throw new Error('Expected restored Host session.');
    expect(resolveCustomerOnboardingStep(restored.customerOnboarding)).toBe(
      'permissions',
    );
    backend.profile.mockResolvedValue({
      user: {
        id: 'host-1',
        phoneNumber: '+919876543210',
        role: 'HOST',
        isProfileComplete: true,
      },
      profile: {
        displayName: 'Legacy host',
        status: 'DRAFT',
        ageConfirmed: true,
      },
    });
    const legacy = await restoreSamvadAuthSession(initialAuthStore);
    expect(legacy?.ageGateStatus).toBe('unknown');
    if (!legacy) throw new Error('Expected legacy Host session.');
    expect(resolveCustomerOnboardingStep(legacy.customerOnboarding)).toBe(
      'profile',
    );
  });

  it.each(['DRAFT', 'UNDER_REVIEW'])(
    'clears stale same-account approval progress when the application is DRAFT (profile %s)',
    async (profileStatus) => {
      await saveSamvadTokens(tokens);
      backend.profile.mockResolvedValue({
        user: {
          id: 'host-1',
          phoneNumber: '+919876543210',
          role: 'HOST',
          isProfileComplete: true,
        },
        profile: {
          displayName: 'Saved host',
          status: profileStatus,
          dateOfBirth: '2000-03-12',
          languages: ['Telugu'],
          categories: ['Friendship'],
        },
      });
      backend.application.mockResolvedValue({
        status: 'DRAFT',
        submittedAt: null,
        updatedAt: null,
        rejectionReason: null,
      });
      const restored = await restoreSamvadAuthSession({
        ...initialAuthStore,
        sessionId: 'host-1',
        customerOnboarding: {
          ...initialCustomerOnboardingDraft,
          currentStep: 'hostApproval',
          hostApplicationSubmittedAtIso: '2026-11-16T01:00:00.000Z',
          hostVoiceIntroUrl: 'saved-voice',
        },
      });
      if (restored === null) throw new Error('Expected restored host session.');
      expect(restored.customerOnboarding).toMatchObject({
        currentStep: 'permissions',
        hostApplicationSubmittedAtIso: null,
        hostVoiceIntroUrl: 'saved-voice',
      });
      expect(resolveCustomerOnboardingStep(restored.customerOnboarding)).toBe(
        'permissions',
      );
    },
  );

  it('preserves in-progress same-account recording steps when the application remains DRAFT', async () => {
    await saveSamvadTokens(tokens);
    backend.profile.mockResolvedValue({
      user: {
        id: 'host-1',
        phoneNumber: '+919876543210',
        role: 'HOST',
        isProfileComplete: true,
      },
      profile: {
        displayName: 'Saved host',
        status: 'DRAFT',
        dateOfBirth: '2000-03-12',
        languages: ['Telugu'],
        categories: ['Friendship'],
      },
    });
    backend.application.mockResolvedValue({
      status: 'DRAFT',
      submittedAt: null,
      updatedAt: null,
      rejectionReason: null,
    });
    const restored = await restoreSamvadAuthSession({
      ...initialAuthStore,
      sessionId: 'host-1',
      customerOnboarding: {
        ...initialCustomerOnboardingDraft,
        currentStep: 'voiceVerification',
        hostApplicationSubmittedAtIso: '2026-11-16T01:00:00.000Z',
      },
    });
    expect(restored?.customerOnboarding).toMatchObject({
      currentStep: 'voiceVerification',
      hostApplicationSubmittedAtIso: null,
    });
  });
  it('does not turn successful host OTP or registration into a KYC fetch failure', async () => {
    backend.kyc.mockRejectedValue(new Error('KYC unavailable'));
    const response = {
      user: {
        id: 'host-1',
        phoneNumber: '+919876543210',
        role: 'HOST' as const,
        isNewUser: false,
        isProfileComplete: true,
      },
      profile: { status: 'DRAFT' },
      tokens,
    };
    const adapter = createSamvadCustomerAuthAdapter(
      undefined,
      undefined,
      () =>
        Promise.resolve({
          deviceFingerprint: 'test-device',
          deviceName: 'Test phone',
          platform: 'android' as const,
        }),
      () => Promise.resolve(response),
    );
    await expect(
      adapter.verifyOtp({
        code: '123456',
        phoneNumber: response.user.phoneNumber,
        requestId: 'request',
      }),
    ).resolves.toMatchObject({
      kind: 'success',
      customerRouteTarget: 'onboarding',
    });
    await saveSamvadTokens(tokens);
    backend.registerHost.mockResolvedValue(response);
    await expect(
      registerSamvadAccount({
        dateOfBirthInput: '01/01/2000',
        displayName: 'Host',
        gender: 'woman',
        referralCode: 'CODE',
      }),
    ).resolves.toMatchObject({ sessionId: 'host-1' });
    expect(backend.registerHost).toHaveBeenCalledWith(
      'access',
      expect.objectContaining({
        dateOfBirthIso: '2000-01-01',
        referralCode: 'CODE',
      }),
    );
    expect(backend.kyc).not.toHaveBeenCalled();
    expect(await loadSamvadTokens()).toEqual(tokens);
  });

  it('numbers identity exchanges across lost responses and resets only for a new OTP challenge', async () => {
    const response = {
      user: {
        id: 'caller-1',
        phoneNumber: '+919876543210',
        role: 'CALLER' as const,
        isNewUser: false,
        isProfileComplete: true,
      },
      profile: {},
      tokens,
    };
    const exchange = vi
      .fn()
      .mockRejectedValueOnce(new Error('Response lost'))
      .mockResolvedValue(response);
    const device = {
      deviceFingerprint: 'install-test-device',
      deviceName: 'Test Android',
      platform: 'android' as const,
    };
    const adapter = createSamvadCustomerAuthAdapter(
      () =>
        Promise.resolve({
          provider: 'firebase-client',
          remainingResends: 3,
          requestId: 'test-challenge',
          resendAfterSeconds: 30,
          success: true,
        }),
      () => Promise.resolve({ requestId: 'native-challenge' }),
      () => Promise.resolve(device),
      exchange,
    );
    const attempt = {
      code: '123456',
      phoneNumber: response.user.phoneNumber,
      requestId: 'test-challenge',
    };
    await expect(adapter.verifyOtp(attempt)).rejects.toThrow('Response lost');
    await expect(adapter.verifyOtp(attempt)).resolves.toMatchObject({
      kind: 'success',
    });
    await adapter.requestOtp({ phoneNumber: attempt.phoneNumber });
    await adapter.verifyOtp(attempt);
    expect(
      exchange.mock.calls.map(
        ([input]) => (input as { exchangeAttempt: number }).exchangeAttempt,
      ),
    ).toEqual([1, 2, 1]);
    expect(exchange.mock.calls[1]?.[0]).toEqual({
      ...device,
      idToken: 'firebase-token',
      phoneNumber: attempt.phoneNumber,
      exchangeAttempt: 2,
    });
  });

  it('discards an earlier identity response after a newer verification attempt succeeds', async () => {
    const response = {
      user: {
        id: 'caller-1',
        phoneNumber: '+919876543210',
        role: 'CALLER' as const,
        isNewUser: false,
        isProfileComplete: true,
      },
      profile: {},
      tokens,
    };
    let release!: (value: typeof response) => void;
    const exchange = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<typeof response>((resolve) => {
            release = resolve;
          }),
      )
      .mockResolvedValue(response);
    const adapter = createSamvadCustomerAuthAdapter(
      undefined,
      undefined,
      () =>
        Promise.resolve({
          deviceFingerprint: 'test-installation',
          deviceName: 'Test phone',
          platform: 'android' as const,
        }),
      exchange,
    );
    const input = {
      code: '123456',
      phoneNumber: response.user.phoneNumber,
      requestId: 'test-challenge',
    };
    const earlier = adapter.verifyOtp(input);
    const discarded = expect(earlier).rejects.toMatchObject({
      name: 'AbortError',
    });
    await vi.waitFor(() => {
      expect(exchange).toHaveBeenCalledTimes(1);
    });
    await expect(adapter.verifyOtp(input)).resolves.toMatchObject({
      kind: 'success',
    });
    release(response);
    await discarded;
    expect(
      exchange.mock.calls.map(
        ([value]) => (value as { exchangeAttempt: number }).exchangeAttempt,
      ),
    ).toEqual([1, 2]);
  });
  it('keeps the exchange sequence when a resend is rejected before Firebase sends another code', async () => {
    const response = {
      user: {
        id: 'caller-1',
        phoneNumber: '+919876543210',
        role: 'CALLER' as const,
        isNewUser: false,
        isProfileComplete: true,
      },
      profile: {},
      tokens,
    };
    const exchange = vi.fn().mockResolvedValue(response);
    const send = vi.fn();
    const adapter = createSamvadCustomerAuthAdapter(
      () => Promise.reject(new Error('Admission unavailable')),
      send,
      () =>
        Promise.resolve({
          deviceFingerprint: 'test-installation',
          deviceName: 'Test phone',
          platform: 'android' as const,
        }),
      exchange,
    );
    const input = {
      code: '123456',
      phoneNumber: response.user.phoneNumber,
      requestId: 'original-challenge',
    };
    await adapter.verifyOtp(input);
    await expect(
      adapter.requestOtp({ phoneNumber: input.phoneNumber }),
    ).rejects.toThrow('Admission unavailable');
    await adapter.verifyOtp(input);
    expect(
      exchange.mock.calls.map(
        ([value]) => (value as { exchangeAttempt: number }).exchangeAttempt,
      ),
    ).toEqual([1, 2]);
    expect(send).not.toHaveBeenCalled();
  });
});
