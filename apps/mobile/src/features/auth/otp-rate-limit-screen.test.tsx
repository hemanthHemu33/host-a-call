import React, { act } from 'react';
import type * as NativeTypes from 'react-native';
import type * as Runtime from '@/config/runtime';
import type * as LegalApi from '@/features/legal/legal-documents.api';
import { getAuthSnapshot, initialAuthStore } from '@/store/auth.store';
import { resetNavigationSnapshot } from '@/navigation/navigation-store';
import {
  clearSamvadTokens,
  loadSamvadTokens,
  saveSamvadTokens,
} from './samvad-session.storage';
import {
  fireEvent,
  render as renderNative,
  screen,
} from '@testing-library/react-native';
import {
  QueryClient,
  QueryClientProvider,
  notifyManager,
  onlineManager,
} from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BootstrapScreen,
  LoginScreen,
  OtpVerificationScreen,
} from './AuthScreens';
import { useAuthFlowStore } from './auth-flow.store';
import { SamvadApiError } from './samvad-auth.api';

const mocks = vi.hoisted(() => {
  const replace = vi.fn();
  const push = vi.fn();
  return {
    legal: vi.fn(),
    phoneHint: vi.fn<() => Promise<string | null>>(),
    requestOtp:
      vi.fn<() => Promise<{ requestId: string; resendAfterSeconds: number }>>(),
    verifyOtp: vi.fn<() => Promise<unknown>>(),
    replace,
    router: { replace, push },
    loadSnapshot: vi.fn<() => Promise<typeof initialAuthStore>>(),
    restore:
      vi.fn<
        (
          snapshot: typeof initialAuthStore,
          signal?: AbortSignal,
        ) => Promise<typeof initialAuthStore | null>
      >(),
    persist:
      vi.fn<
        (
          snapshot: typeof initialAuthStore,
          signal?: AbortSignal,
        ) => Promise<void>
      >(),
    blur: null as (() => void) | null,
    keyboardShown: null as (() => void) | null,
    focusCleanups: new Set<() => void>(),
  };
});
vi.mock('@/features/legal/legal-documents.api', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getSignInLegalManifest: mocks.legal,
}));
async function render(element: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = await renderNative(
    <QueryClientProvider client={client}>{element}</QueryClientProvider>,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  return {
    ...view,
    unmount: async () => {
      await view.unmount();
      await client.cancelQueries();
      client.clear();
    },
  };
}
vi.mock('expo-router', () => ({
  useRouter: () => mocks.router,
  useFocusEffect: (effect: () => undefined | (() => void)) => {
    React.useEffect(() => {
      const cleanup = effect();
      if (cleanup) mocks.focusCleanups.add(cleanup);
      mocks.blur = () => {
        for (const release of mocks.focusCleanups) release();
      };
      return () => {
        if (cleanup) {
          mocks.focusCleanups.delete(cleanup);
          cleanup();
        }
      };
    }, [effect]);
  },
}));
vi.mock('@/config/runtime', async (importOriginal) => {
  const original = await importOriginal<typeof Runtime>();
  return {
    ...original,
    mobileRuntimeConfig: {
      ...original.mobileRuntimeConfig,
      providerMode: 'production',
    },
  };
});
vi.mock('react-native', async (importOriginal) => ({
  ...(await importOriginal<typeof NativeTypes>()),
  Keyboard: {
    addListener: (event: string, handler: () => void) => {
      if (event === 'keyboardDidShow') mocks.keyboardShown = handler;
      return {
        remove: () => {
          if (mocks.keyboardShown === handler) mocks.keyboardShown = null;
        },
      };
    },
  },
}));
vi.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children, ...props }: Record<string, unknown>) =>
    React.createElement('LinearGradient', props, children as React.ReactNode),
}));
vi.mock('expo-blur', () => ({
  BlurView: ({ children, ...props }: Record<string, unknown>) =>
    React.createElement('BlurView', props, children as React.ReactNode),
}));
vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => ({
    mediumConfirm: () => undefined,
    selection: () => undefined,
    lightImpact: () => undefined,
    success: () => undefined,
  }),
  useReducedMotionEnabled: () => true,
}));
vi.mock('./auth.adapters', () => ({
  buildPhoneNumberFromDraft: (country: { dialCode: string }, number: string) =>
    country.dialCode + number,
  customerAuthAdapter: {
    requestOtp: mocks.requestOtp,
    verifyOtp: mocks.verifyOtp,
  },
  isSamvadAuthEnabled: true,
  restoreSamvadAuthSession: mocks.restore,
}));
vi.mock('./auth.storage', () => ({
  clearPersistedAuthSnapshot: () => Promise.resolve(),
  loadPersistedAuthSnapshot: mocks.loadSnapshot,
  persistAuthSnapshot: mocks.persist,
}));
vi.mock('./phone-number-hint', () => ({
  requestGooglePhoneNumberHint: mocks.phoneHint,
}));
vi.mock('lucide-react-native', () => {
  const Icon = (props: Record<string, unknown>) =>
    React.createElement('Icon', props);
  return Object.fromEntries(
    [
      'Gift',
      'ShieldAlert',
      'Sparkles',
      'ArrowLeft',
      'Bell',
      'Wallet',
      'X',
      'ChevronDown',
      'Search',
      'AlertCircle',
      'CheckCircle2',
      'IndianRupee',
      'Phone',
      'RefreshCw',
      'Star',
    ].map((name) => [name, Icon]),
  );
});

describe('existing authentication screen rate-limit behavior', () => {
  let view: Awaited<ReturnType<typeof render>> | undefined;
  beforeEach(async () => {
    await clearSamvadTokens();
    resetNavigationSnapshot();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-20T00:00:00Z'));
    vi.clearAllMocks();
    notifyManager.setNotifyFunction((callback) => {
      act(callback);
    });
    mocks.legal
      .mockReset()
      .mockResolvedValue({ status: 'UNPUBLISHED', documents: [] });
    mocks.requestOtp.mockReset();
    mocks.phoneHint.mockReset().mockResolvedValue(null);
    mocks.verifyOtp.mockReset();
    mocks.loadSnapshot.mockReset().mockResolvedValue(initialAuthStore);
    mocks.restore.mockReset().mockResolvedValue(null);
    mocks.persist.mockReset().mockResolvedValue(undefined);
    mocks.blur = null;
    mocks.focusCleanups.clear();
    useAuthFlowStore.getState().resetFlow();
    useAuthFlowStore.getState().setNationalNumber('9876543210');
    mocks.requestOtp.mockResolvedValue({
      requestId: 'new-request',
      resendAfterSeconds: 30,
    });
  });
  afterEach(async () => {
    await view?.unmount();
    view = undefined;
    onlineManager.setOnline(true);
    vi.useRealTimers();
    notifyManager.setNotifyFunction((callback) => {
      callback();
    });
  });
  const flush = async () => {
    await act(async () => {
      await Promise.resolve();
    });
  };
  const advance = async (ms: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  };
  const challenge = () => {
    useAuthFlowStore.getState().setPendingOtpChallenge({
      phoneNumber: '+919876543210',
      requestId: 'existing-request',
      invalidAttempts: 0,
      resendAfterSeconds: 30,
      sentAtMs: Date.now() - 31_000,
    });
  };

  it('pauses the existing Get OTP action until the server retry time without navigating', async () => {
    mocks.requestOtp.mockRejectedValueOnce(
      new SamvadApiError('limited', 429, 2),
    );
    view = await render(<LoginScreen />);
    void fireEvent.press(screen.getByText('Get OTP'));
    await flush();
    expect(
      screen.getByText('Too many attempts. Please try again in 2 seconds.'),
    ).toBeTruthy();
    expect(screen.getByText('Get OTP').props).toMatchObject({ disabled: true });
    void fireEvent.press(screen.getByText('Get OTP'));
    expect(mocks.requestOtp).toHaveBeenCalledTimes(1);
    expect(mocks.replace).not.toHaveBeenCalled();
    await advance(2000);
    void fireEvent.press(screen.getByText('Get OTP'));
    await flush();
    expect(mocks.requestOtp).toHaveBeenCalledTimes(2);
    expect(mocks.replace).toHaveBeenCalledWith('/(auth)/otp');
  });

  it('pauses Get OTP after Firebase rejects repeated requests', async () => {
    mocks.requestOtp.mockRejectedValueOnce(
      Object.assign(new Error('Synthetic provider throttle'), {
        code: 'auth/too-many-requests',
      }),
    );
    view = await render(<LoginScreen />);
    void fireEvent.press(screen.getByText('Get OTP'));
    await flush();
    expect(
      screen.getByText(
        'Too many code requests. Please wait before trying again.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Get OTP').props).toMatchObject({ disabled: true });
    void fireEvent.press(screen.getByText('Get OTP'));
    expect(mocks.requestOtp).toHaveBeenCalledTimes(1);
    expect(mocks.replace).not.toHaveBeenCalled();
    void fireEvent.changeText(
      screen.getByDisplayValue('9876543210'),
      '9876543211',
    );
    expect(screen.getByText('Get OTP').props).toMatchObject({ disabled: true });
    await advance(60_000);
    expect(screen.getByText('Get OTP').props).toMatchObject({
      disabled: false,
    });
  });

  it('keeps a backend phone-specific cooldown scoped to its original number', async () => {
    mocks.requestOtp.mockRejectedValueOnce(
      new SamvadApiError('limited', 429, 60),
    );
    view = await render(<LoginScreen />);
    void fireEvent.press(screen.getByText('Get OTP'));
    await flush();
    expect(screen.getByText('Get OTP').props).toMatchObject({ disabled: true });
    void fireEvent.changeText(
      screen.getByDisplayValue('9876543210'),
      '9876543211',
    );
    expect(screen.getByText('Get OTP').props).toMatchObject({
      disabled: false,
    });
  });

  it('applies a temporary pause after Firebase throttles an OTP resend', async () => {
    challenge();
    mocks.requestOtp.mockRejectedValueOnce(
      Object.assign(new Error('Synthetic provider throttle'), {
        code: 'auth/too-many-requests',
      }),
    );
    view = await render(<OtpVerificationScreen />);
    void fireEvent.press(screen.getByText('Resend code'));
    await flush();
    expect(screen.getByText('Resend in 60s').props).toMatchObject({
      disabled: true,
    });
    expect(useAuthFlowStore.getState().pendingOtpChallenge?.requestId).toBe(
      'existing-request',
    );
    expect(mocks.requestOtp).toHaveBeenCalledTimes(1);
  });

  it('shows a connection recovery message when an OTP network request fails', async () => {
    mocks.requestOtp.mockRejectedValueOnce(
      new TypeError('Network request failed'),
    );
    view = await render(<LoginScreen />);
    void fireEvent.press(screen.getByText('Get OTP'));
    await flush();
    expect(
      screen.getByText('Check your internet connection and try again.'),
    ).toBeTruthy();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it('explains that phone verification is unavailable when the provider cannot send SMS', async () => {
    mocks.requestOtp.mockRejectedValueOnce(
      Object.assign(
        new Error('Synthetic provider error: BILLING_NOT_ENABLED'),
        {
          code: 'auth/internal-error',
        },
      ),
    );
    view = await render(<LoginScreen />);
    void fireEvent.press(screen.getByText('Get OTP'));
    await flush();
    expect(
      screen.getByText(
        'Phone verification is temporarily unavailable. Please contact support.',
      ),
    ).toBeTruthy();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it('reuses the resend countdown and retains the existing challenge on 429', async () => {
    challenge();
    mocks.requestOtp.mockRejectedValueOnce(
      new SamvadApiError('limited', 429, 2),
    );
    view = await render(<OtpVerificationScreen />);
    void fireEvent.press(screen.getByText('Resend code'));
    await flush();
    expect(screen.getByText('Resend in 2s').props).toMatchObject({
      disabled: true,
    });
    expect(useAuthFlowStore.getState().pendingOtpChallenge?.requestId).toBe(
      'existing-request',
    );
    void fireEvent.press(screen.getByText('Resend in 2s'));
    expect(mocks.requestOtp).toHaveBeenCalledTimes(1);
    await advance(2000);
    void fireEvent.press(screen.getByText('Resend code'));
    await flush();
    expect(useAuthFlowStore.getState().pendingOtpChallenge?.requestId).toBe(
      'new-request',
    );
  });

  it('pauses exchange retries without marking a valid OTP wrong or clearing the challenge', async () => {
    challenge();
    mocks.verifyOtp
      .mockRejectedValueOnce(new SamvadApiError('limited', 429, 2))
      .mockRejectedValueOnce(
        new SamvadApiError('temporarily unavailable', 503),
      );
    view = await render(<OtpVerificationScreen />);
    void fireEvent.changeText(
      screen.getByTestId('auth-otp-hidden-input'),
      '123456',
    );
    void fireEvent.press(screen.getByTestId('auth-verify-code'));
    await flush();
    expect(screen.getByTestId('auth-verify-code').props).toMatchObject({
      disabled: true,
    });
    void fireEvent.press(screen.getByTestId('auth-verify-code'));
    expect(mocks.verifyOtp).toHaveBeenCalledTimes(1);
    expect(useAuthFlowStore.getState().pendingOtpChallenge).toMatchObject({
      requestId: 'existing-request',
      invalidAttempts: 0,
    });
    await advance(2000);
    void fireEvent.press(screen.getByTestId('auth-verify-code'));
    await flush();
    expect(mocks.verifyOtp).toHaveBeenCalledTimes(2);
    expect(mocks.requestOtp).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        'Phone verification is temporarily unavailable. Please try again.',
      ),
    ).toBeTruthy();
    expect(screen.getByDisplayValue('123456')).toBeTruthy();
  });

  it('cleans the rate-limit timer when the login screen unmounts', async () => {
    mocks.requestOtp.mockRejectedValueOnce(
      new SamvadApiError('limited', 429, 30),
    );
    view = await render(<LoginScreen />);
    void fireEvent.press(screen.getByText('Get OTP'));
    await flush();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    await view.unmount();
    view = undefined;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores an OTP send that completes after the login screen unmounts', async () => {
    let finish!: (value: {
      requestId: string;
      resendAfterSeconds: number;
    }) => void;
    mocks.requestOtp.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    view = await render(<LoginScreen />);
    void fireEvent.press(screen.getByText('Get OTP'));
    await view.unmount();
    view = undefined;
    finish({ requestId: 'late', resendAfterSeconds: 30 });
    await flush();
    expect(useAuthFlowStore.getState().pendingOtpChallenge).toBeNull();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it('ignores a resend that completes after the OTP screen unmounts', async () => {
    challenge();
    let finish!: (value: {
      requestId: string;
      resendAfterSeconds: number;
    }) => void;
    mocks.requestOtp.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    view = await render(<OtpVerificationScreen />);
    void fireEvent.press(screen.getByText('Resend code'));
    await view.unmount();
    view = undefined;
    finish({ requestId: 'late', resendAfterSeconds: 30 });
    await flush();
    expect(useAuthFlowStore.getState().pendingOtpChallenge?.requestId).toBe(
      'existing-request',
    );
  });

  it('cancels on navigation blur even when the login remains mounted', async () => {
    let finish!: (value: {
      requestId: string;
      resendAfterSeconds: number;
    }) => void;
    mocks.requestOtp.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    view = await render(<LoginScreen />);
    void fireEvent.press(screen.getByText('Get OTP'));
    await act(async () => {
      mocks.blur?.();
      await Promise.resolve();
    });
    finish({ requestId: 'late', resendAfterSeconds: 30 });
    await flush();
    expect(useAuthFlowStore.getState().pendingOtpChallenge).toBeNull();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  const tokens = {
    accessToken: 'synthetic-access',
    refreshToken: 'synthetic-refresh',
    tokenType: 'Bearer' as const,
  };
  const verified = {
    ...initialAuthStore,
    accountStatus: 'active' as const,
    role: 'customer' as const,
    phoneNumber: '+919876543210',
    sessionId: 'verified-caller',
    customerRouteTarget: 'onboarding' as const,
  };
  const verification = {
    kind: 'success',
    phoneNumber: verified.phoneNumber,
    role: verified.role,
    sessionId: verified.sessionId,
    customerRouteTarget: verified.customerRouteTarget,
    tokens,
  };

  it('does not save a verified identity returned after the OTP screen exits', async () => {
    challenge();
    let finish!: (value: unknown) => void;
    mocks.verifyOtp.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    view = await render(<OtpVerificationScreen />);
    void fireEvent.changeText(
      screen.getByTestId('auth-otp-hidden-input'),
      '123456',
    );
    void fireEvent.press(screen.getByTestId('auth-verify-code'));
    await view.unmount();
    view = undefined;
    finish(verification);
    await flush();
    expect(await loadSamvadTokens()).toBeNull();
    expect(mocks.persist).not.toHaveBeenCalled();
    expect(getAuthSnapshot().sessionId).toBeNull();
  });

  it('publishes and persists the verified account with its referral after successful exchange', async () => {
    challenge();
    useAuthFlowStore.getState().setReferralCode('test-referral');
    mocks.verifyOtp.mockResolvedValueOnce(verification);
    mocks.restore.mockResolvedValueOnce(verified);
    view = await render(<OtpVerificationScreen />);
    void fireEvent.changeText(
      screen.getByTestId('auth-otp-hidden-input'),
      '123456',
    );
    void fireEvent.press(screen.getByTestId('auth-verify-code'));
    await flush();
    expect(getAuthSnapshot()).toMatchObject({
      sessionId: 'verified-caller',
      customerOnboarding: { referralCode: 'TEST-REFERRAL' },
    });
    expect(mocks.persist.mock.calls[0]?.[0]).toMatchObject({
      sessionId: 'verified-caller',
    });
    expect(mocks.replace).toHaveBeenCalledWith(
      '/(customer-onboarding)/profile-setup',
    );
  });

  it.each([false, true])(
    'clears only its own sign-in after cancellation during profile restoration (newer login: %s)',
    async (newer) => {
      challenge();
      let finish!: (value: typeof initialAuthStore) => void;
      mocks.verifyOtp.mockResolvedValueOnce(verification);
      mocks.restore.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      view = await render(<OtpVerificationScreen />);
      void fireEvent.changeText(
        screen.getByTestId('auth-otp-hidden-input'),
        '123456',
      );
      void fireEvent.press(screen.getByTestId('auth-verify-code'));
      await flush();
      expect(mocks.restore).toHaveBeenCalledTimes(1);
      await view.unmount();
      view = undefined;
      const newerTokens = {
        ...tokens,
        accessToken: 'newer-access',
        refreshToken: 'newer-refresh',
      };
      if (newer) await saveSamvadTokens(newerTokens);
      finish(verified);
      await flush();
      expect(await loadSamvadTokens()).toEqual(newer ? newerTokens : null);
      expect(mocks.persist).not.toHaveBeenCalled();
      expect(getAuthSnapshot().sessionId).toBeNull();
      expect(mocks.replace).not.toHaveBeenCalled();
    },
  );

  it('returns to login without publishing a stored account when restoration fails', async () => {
    mocks.loadSnapshot.mockResolvedValueOnce(verified);
    mocks.restore.mockRejectedValueOnce(
      new TypeError('Network request failed'),
    );
    view = await render(<BootstrapScreen />);
    await flush();
    expect(mocks.loadSnapshot).toHaveBeenCalledWith(false);
    expect(getAuthSnapshot().sessionId).toBeNull();
    expect(mocks.persist).not.toHaveBeenCalled();
    expect(mocks.replace).toHaveBeenCalledWith('/(auth)/login');
  });

  it('ignores backend restoration after the bootstrap screen exits', async () => {
    let finish!: (value: typeof initialAuthStore) => void;
    mocks.restore.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    view = await render(<BootstrapScreen />);
    await flush();
    await view.unmount();
    view = undefined;
    finish(verified);
    await flush();
    expect(getAuthSnapshot().sessionId).toBeNull();
    expect(mocks.persist).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
  const published = () => ({
    status: 'READY' as const,
    documents: [
      { key: 'terms' as const, revision: 3, contentHash: 'a'.repeat(64) },
      { key: 'privacy' as const, revision: 5, contentHash: 'b'.repeat(64) },
    ],
  });
  it('accepts the unpublished API response without creating a consent receipt or automatically sending', async () => {
    const api = await vi.importActual<typeof LegalApi>(
      '@/features/legal/legal-documents.api',
    );
    const fetchPolicy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'UNPUBLISHED', documents: [] }), {
        status: 200,
      }),
    );
    try {
      mocks.legal.mockImplementation(api.getSignInLegalManifest);
      view = await render(<LoginScreen />);
      await advance(20);
      expect(fetchPolicy).toHaveBeenCalledWith(
        expect.stringMatching(/\/legal\/sign-in$/),
        expect.objectContaining({ method: 'GET' }),
      );
      expect(mocks.requestOtp).not.toHaveBeenCalled();
      void fireEvent.press(screen.getByText('Get OTP'));
      await flush();
      expect(mocks.requestOtp).toHaveBeenCalledTimes(1);
      expect(useAuthFlowStore.getState().pendingOtpChallenge).not.toBeNull();
      expect(
        useAuthFlowStore.getState().pendingOtpChallenge?.legalConsent,
      ).toBeUndefined();
    } finally {
      fetchPolicy.mockRestore();
    }
  });
  it('can reload policies with an empty phone field without sending an OTP', async () => {
    useAuthFlowStore.getState().setNationalNumber('');
    mocks.legal
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValue(published());
    view = await render(<LoginScreen />);
    void fireEvent.press(screen.getByText('Retry loading policies'));
    await advance(20);
    expect(mocks.legal).toHaveBeenCalledTimes(2);
    expect(mocks.requestOtp).not.toHaveBeenCalled();
    expect(screen.getByText('Get OTP').props).toMatchObject({ disabled: true });
  });

  it('does not replace the selected country code on an international Google number', async () => {
    mocks.phoneHint.mockResolvedValue('+12025550167');
    view = await render(<LoginScreen />);
    void fireEvent.press(screen.getByTestId('login-google-phone-hint'));
    await flush();
    expect(mocks.requestOtp).not.toHaveBeenCalled();
    expect(useAuthFlowStore.getState().nationalNumber).toBe('9876543210');
    expect(
      screen.getByText('Enter a mobile number for India (+91).'),
    ).toBeTruthy();
  });

  it('sends exactly once for a matching international Google number', async () => {
    mocks.phoneHint.mockResolvedValue('+91 90000 00001');
    view = await render(<LoginScreen />);
    void fireEvent.press(screen.getByTestId('login-google-phone-hint'));
    await flush();
    expect(mocks.requestOtp).toHaveBeenCalledTimes(1);
    expect(mocks.requestOtp).toHaveBeenCalledWith(
      expect.objectContaining({ phoneNumber: '+919000000001' }),
    );
  });
  it('accepts a pasted formatted number in full and rejects a different country', async () => {
    view = await render(<LoginScreen />);
    const input = screen.getByDisplayValue('9876543210');
    expect(input.props.maxLength).toBeUndefined();
    void fireEvent.changeText(input, '+91 90000-00001');
    expect(useAuthFlowStore.getState().nationalNumber).toBe('9000000001');
    void fireEvent.changeText(
      screen.getByDisplayValue('9000000001'),
      '+1 202-555-0167',
    );
    expect(screen.getByDisplayValue('+1 202-555-0167')).toBeTruthy();
    expect(screen.getByText('Get OTP').props).toMatchObject({ disabled: true });
    expect(mocks.requestOtp).not.toHaveBeenCalled();
  });
  it.each([
    new TypeError('Network request failed'),
    new SamvadApiError('Server unavailable', 503),
  ])(
    'offers a manual retry after a transient legal manifest failure',
    async (failure) => {
      mocks.legal.mockRejectedValueOnce(failure).mockResolvedValue(published());
      view = await render(<LoginScreen />);
      await advance(1000);
      await flush();
      await advance(20);
      expect(mocks.legal).toHaveBeenCalledTimes(1);
      expect(mocks.requestOtp).not.toHaveBeenCalled();
      await Promise.resolve(
        fireEvent.press(screen.getByText('Retry loading policies')),
      );
      await flush();
      await advance(20);
      expect(mocks.legal).toHaveBeenCalledTimes(2);
      expect(mocks.requestOtp).not.toHaveBeenCalled();
      await Promise.resolve(fireEvent.press(screen.getByText('Get OTP')));
      await flush();
      expect(mocks.requestOtp).toHaveBeenCalledTimes(1);
      expect(
        useAuthFlowStore.getState().pendingOtpChallenge?.legalConsent
          ?.documents,
      ).toEqual(published().documents);
    },
  );
  it('offers a manual retry after a legal manifest timeout', async () => {
    mocks.legal
      .mockRejectedValueOnce(
        Object.assign(new Error('Timed out'), {
          name: 'LegalManifestTimeoutError',
        }),
      )
      .mockResolvedValue(published());
    view = await render(<LoginScreen />);
    await advance(20);
    expect(mocks.legal).toHaveBeenCalledTimes(1);
    expect(mocks.requestOtp).not.toHaveBeenCalled();
    await Promise.resolve(
      fireEvent.press(screen.getByText('Retry loading policies')),
    );
    await advance(20);
    expect(mocks.legal).toHaveBeenCalledTimes(2);
    expect(mocks.requestOtp).not.toHaveBeenCalled();
  });
  it('reports a network failure without delaying for automatic retries', async () => {
    mocks.legal.mockRejectedValue(new TypeError('Network request failed'));
    view = await render(<LoginScreen />);
    await advance(1000);
    await advance(2000);
    await advance(20);
    expect(mocks.legal).toHaveBeenCalledTimes(1);
    expect(mocks.requestOtp).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        'The Terms and Privacy Policy could not be loaded. Please try again.',
      ),
    ).toBeTruthy();
  });
  it.each([
    new Error('Invalid legal manifest'),
    new SamvadApiError('Bad request', 400),
  ])('does not retry a non-transient legal failure', async (failure) => {
    mocks.legal.mockRejectedValue(failure);
    view = await render(<LoginScreen />);
    await advance(5000);
    expect(mocks.legal).toHaveBeenCalledTimes(1);
    expect(mocks.requestOtp).not.toHaveBeenCalled();
  });
  it('does not retry the legal manifest after the screen closes', async () => {
    mocks.legal.mockRejectedValue(new TypeError('Network request failed'));
    view = await render(<LoginScreen />);
    await view.unmount();
    view = undefined;
    await advance(5000);
    expect(mocks.legal).toHaveBeenCalledTimes(1);
  });
  it('binds existing inline legal links and Get OTP to the advertised exact revisions', async () => {
    mocks.legal.mockResolvedValue(published());
    view = await render(<LoginScreen />);
    expect(useAuthFlowStore.getState().pendingOtpChallenge).toBeNull();
    expect(mocks.keyboardShown).toBeTypeOf('function');
    act(() => {
      mocks.keyboardShown?.();
    });
    await Promise.resolve(fireEvent.press(screen.getByText('Terms of Use')));
    expect(mocks.router.push).toHaveBeenCalledWith({
      pathname: '/legal/terms',
      params: { returnTo: '/(auth)/login', revision: '3' },
    });
    await Promise.resolve(fireEvent.press(screen.getByText('Privacy Policy')));
    expect(mocks.router.push).toHaveBeenCalledWith({
      pathname: '/legal/privacy',
      params: { returnTo: '/(auth)/login', revision: '5' },
    });
    expect(mocks.requestOtp).not.toHaveBeenCalled();
    await Promise.resolve(fireEvent.press(screen.getByText('Get OTP')));
    await flush();
    const accepted =
      useAuthFlowStore.getState().pendingOtpChallenge?.legalConsent;
    expect(accepted?.accepted).toBe(true);
    expect(accepted?.documents).toEqual(published().documents);
    expect(accepted?.requestKey).toMatch(/^[a-f0-9-]{36}$/);
  });
  it('does not send an OTP while the legal manifest is still loading', async () => {
    mocks.legal.mockReturnValue(new Promise(() => undefined));
    view = await render(<LoginScreen />);
    expect(screen.getByText('Loading policies...').props).toMatchObject({
      disabled: true,
    });
    void fireEvent.press(screen.getByText('Loading policies...'));
    void fireEvent.press(screen.getByTestId('login-google-phone-hint'));
    await flush();
    expect(mocks.requestOtp).not.toHaveBeenCalled();
    expect(mocks.phoneHint).not.toHaveBeenCalled();
  });
  it('explains why OTP cannot start when the legal request is paused offline', async () => {
    onlineManager.setOnline(false);
    view = await render(<LoginScreen />);
    expect(screen.getByText('Get OTP').props).toMatchObject({ disabled: true });
    expect(
      screen.getByText('Reconnect to load the Terms and Privacy Policy.'),
    ).toBeTruthy();
    expect(mocks.requestOtp).not.toHaveBeenCalled();
    act(() => {
      onlineManager.setOnline(true);
    });
    await advance(20);
    expect(() =>
      screen.getByText('Reconnect to load the Terms and Privacy Policy.'),
    ).toThrow('Unable to find');
    expect(screen.getByText('Get OTP').props).toMatchObject({
      disabled: false,
    });
    expect(mocks.requestOtp).not.toHaveBeenCalled();
  });
  it('retries a failed manifest without silently accepting newly loaded documents', async () => {
    mocks.legal
      .mockRejectedValueOnce(new Error('Synthetic legal offline'))
      .mockResolvedValue(published());
    view = await render(<LoginScreen />);
    expect(
      screen.getByText(
        'The Terms and Privacy Policy could not be loaded. Please try again.',
      ),
    ).toBeTruthy();
    await Promise.resolve(
      fireEvent.press(screen.getByText('Retry loading policies')),
    );
    await advance(0);
    expect(mocks.requestOtp).not.toHaveBeenCalled();
    expect(useAuthFlowStore.getState().pendingOtpChallenge).toBeNull();
    await Promise.resolve(fireEvent.press(screen.getByText('Get OTP')));
    await flush();
    expect(mocks.requestOtp).toHaveBeenCalledTimes(1);
  });
  it('retains the accepted versions and request key through resend and verification retry', async () => {
    challenge();
    const accepted = {
      accepted: true as const,
      requestKey: '59000000-0000-4000-8000-000000000001',
      documents: published().documents,
    };
    const pending = useAuthFlowStore.getState().pendingOtpChallenge;
    if (!pending) throw new Error('Missing test challenge');
    useAuthFlowStore
      .getState()
      .setPendingOtpChallenge({ ...pending, legalConsent: accepted });
    mocks.verifyOtp.mockRejectedValue(
      new SamvadApiError('Synthetic temporary exchange failure', 503),
    );
    view = await render(<OtpVerificationScreen />);
    await Promise.resolve(fireEvent.press(screen.getByText('Resend code')));
    await flush();
    expect(
      useAuthFlowStore.getState().pendingOtpChallenge?.legalConsent,
    ).toEqual(accepted);
    await Promise.resolve(
      fireEvent.changeText(
        screen.getByTestId('auth-otp-hidden-input'),
        '123456',
      ),
    );
    await Promise.resolve(
      fireEvent.press(screen.getByTestId('auth-verify-code')),
    );
    await flush();
    expect(mocks.verifyOtp).toHaveBeenCalledWith(
      expect.objectContaining({ legalConsent: accepted }),
    );
    expect(
      useAuthFlowStore.getState().pendingOtpChallenge?.legalConsent,
    ).toEqual(accepted);
  });
  it('returns stale consent to the existing login route while retaining phone and referral drafts', async () => {
    challenge();
    useAuthFlowStore.getState().setReferralCode('KEEP-MY-CODE');
    mocks.verifyOtp.mockRejectedValue(
      new SamvadApiError('changed', 409, null, 'LEGAL_CONSENT_REQUIRED'),
    );
    view = await render(<OtpVerificationScreen />);
    await Promise.resolve(
      fireEvent.changeText(
        screen.getByTestId('auth-otp-hidden-input'),
        '123456',
      ),
    );
    await Promise.resolve(
      fireEvent.press(screen.getByTestId('auth-verify-code')),
    );
    await flush();
    expect(mocks.router.replace).toHaveBeenCalledWith('/(auth)/login');
    expect(useAuthFlowStore.getState()).toMatchObject({
      pendingOtpChallenge: null,
      nationalNumber: '9876543210',
      referralCode: 'KEEP-MY-CODE',
      legalConsentNotice:
        'Terms or Privacy Policy changed. Please review them and get a new OTP.',
    });
    expect(await loadSamvadTokens()).toBeNull();
  });
  it('cancels a legal manifest that completes after the login screen closes', async () => {
    let signal: AbortSignal | undefined;
    mocks.legal.mockImplementation((value: AbortSignal) => {
      signal = value;
      return new Promise(() => undefined);
    });
    view = await render(<LoginScreen />);
    await view.unmount();
    view = undefined;
    expect(signal?.aborted).toBe(true);
    expect(mocks.requestOtp).not.toHaveBeenCalled();
  });
});
