import React, { act } from 'react';
import type * as Runtime from '@/config/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fireEvent,
  render as renderNative,
  screen,
} from '@testing-library/react-native';
import {
  QueryClient,
  QueryClientProvider,
  notifyManager,
} from '@tanstack/react-query';
import {
  getAuthSnapshot,
  initialAuthStore,
  initialCustomerOnboardingDraft,
  useAuthStore,
} from '@/store/auth.store';
import {
  CustomerOnboardingHostAgreementScreen,
  CustomerOnboardingKycScreen,
} from './CustomerOnboardingScreens';
import { SamvadApiError } from '../auth/samvad-auth.api';

const mocks = vi.hoisted(() => {
  const replace = vi.fn();
  return {
    load: vi.fn(),
    submit: vi.fn(),
    persist: vi.fn(),
    upload: vi.fn(),
    application: vi.fn(),
    pick: vi.fn(),
    replace,
    router: { replace },
    runtime: { providerMode: 'staging' },
    cleanup: null as (() => void) | null,
    version: 0,
  };
});
vi.mock('expo-router', () => ({
  useRouter: () => mocks.router,
  useFocusEffect: (effect: () => (() => void) | undefined) => {
    React.useEffect(() => {
      const release = effect();
      mocks.cleanup = release ?? null;
      return release;
    }, [effect]);
  },
}));
vi.mock('@/config/runtime', async (original) => {
  const actual = await original<typeof Runtime>();
  Object.assign(mocks.runtime, actual.mobileRuntimeConfig, {
    providerMode: 'staging',
  });
  return { ...actual, mobileRuntimeConfig: mocks.runtime };
});
vi.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children, ...props }: Record<string, unknown>) =>
    React.createElement('LinearGradient', props, children as React.ReactNode),
}));
vi.mock('expo-blur', () => ({
  BlurView: ({ children, ...props }: Record<string, unknown>) =>
    React.createElement('BlurView', props, children as React.ReactNode),
}));
vi.mock('./host-agreement.api', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getHostAgreement: mocks.load,
}));
vi.mock('./customer-onboarding.adapters', () => ({
  customerOnboardingAdapter: {
    submitHostAgreement: mocks.submit,
    submitHostKycDocument: mocks.upload,
    submitHostApplication: mocks.application,
  },
}));
vi.mock('../auth/auth.adapters', () => ({
  registerOnboardingAccount: vi.fn(),
}));
vi.mock('../auth/auth.storage', () => ({ persistAuthSnapshot: mocks.persist }));
vi.mock('../auth/samvad-session.storage', () => ({
  getSamvadSessionVersion: () => mocks.version,
  assertSamvadSessionVersion: (version: number) => {
    if (mocks.version !== version) throw new Error('session changed');
  },
  withSamvadTokenRefresh: vi.fn(),
}));
vi.mock('./customer-onboarding.native', () => ({
  selectNativeKycDocumentImage: mocks.pick,
}));
vi.mock('../customer/customer-account.native', () => ({
  customerNotificationNativeBridge: {},
}));
vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => ({
    selection: vi.fn(),
    lightImpact: vi.fn(),
    mediumConfirm: vi.fn(),
    success: vi.fn(),
  }),
  useReducedMotionEnabled: () => true,
}));
vi.mock('lucide-react-native', () => {
  const Icon = (props: Record<string, unknown>) =>
    React.createElement('Icon', props);
  return Object.fromEntries(
    [
      'FileText',
      'Check',
      'CheckCircle2',
      'ChevronLeft',
      'ArrowLeft',
      'AlertCircle',
      'RefreshCw',
      'Bell',
      'Camera',
      'Clock',
      'IdCard',
      'MapPin',
      'Mic',
      'ShieldCheck',
      'Sparkles',
      'UploadCloud',
      'UserRound',
      'XCircle',
      'ChevronDown',
      'Search',
      'X',
      'Star',
    ].map((name) => [name, Icon]),
  );
});

const userId = 'a'.repeat(24);
const serverTime = '2026-01-01T00:00:01.000Z';
const state = (revision = 1) => ({
  userId,
  document: {
    key: 'host-agreement' as const,
    revision,
    contentHash: (revision === 1 ? 'b' : 'c').repeat(64),
    publishedAtIso: '2026-01-01T00:00:00.000Z',
    content: {
      title: 'Synthetic Host Agreement',
      version: `synthetic-${String(revision)}`,
      effectiveDateIso: '2026-01-01',
      sections: Array.from({ length: 4 }, (_, index) => ({
        title: `Synthetic commitment ${String(revision)}.${String(index + 1)}`,
        body: ['Synthetic database text.'],
      })),
    },
  },
  receipt: null,
});
const tick = () =>
  fireEvent.press(screen.getByTestId('onboarding-host-agreement-checkbox'));
const send = () =>
  fireEvent.press(screen.getByTestId('onboarding-submit-host-agreement'));
const flush = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
};
describe('existing Host Agreement screen with backend evidence', () => {
  let view: Awaited<ReturnType<typeof renderNative>> | undefined;
  let client: QueryClient;
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.version = 0;
    mocks.runtime.providerMode = 'staging';
    mocks.load.mockReset().mockResolvedValue(state());
    mocks.submit.mockReset().mockResolvedValue({ acceptedAtIso: serverTime });
    mocks.persist.mockReset().mockResolvedValue(undefined);
    mocks.upload.mockReset().mockResolvedValue({ submittedAtIso: serverTime });
    mocks.application
      .mockReset()
      .mockResolvedValue({ submittedAtIso: serverTime });
    mocks.pick.mockReset().mockResolvedValue({
      cropLabel: 'ID',
      localUri: 'file:///synthetic-id.png',
      previewUri: 'file:///synthetic-id.png',
      sourceName: 'id.png',
    });
    mocks.replace.mockReset();
    mocks.cleanup = null;
    useAuthStore.setState({
      ...initialAuthStore,
      sessionId: userId,
      role: 'customer',
      customerRouteTarget: 'onboarding',
      ageGateStatus: 'confirmed',
      customerOnboarding: {
        ...initialCustomerOnboardingDraft,
        currentStep: 'hostAgreement',
        gender: 'woman',
        displayName: 'Synthetic Host',
        dateOfBirthInput: '01/01/2000',
        primaryLanguage: 'English',
        matchTags: ['friendship'],
        hostVoiceVerificationRecordingUri: 'file:///synthetic.m4a',
        hostVoiceVerificationStatus: 'pending',
        hostVoiceVerificationSubmittedAtIso: '2026-01-01T00:00:00.000Z',
        hostVoiceIntroUrl: 'https://example.invalid/synthetic.m4a',
        hostVoiceVerificationDurationSeconds: 15,
      },
    });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    notifyManager.setNotifyFunction((callback) => {
      act(callback);
    });
  });
  const mount = async () => {
    view = await renderNative(
      <QueryClientProvider client={client}>
        <CustomerOnboardingHostAgreementScreen />
      </QueryClientProvider>,
    );
    await flush();
  };
  const prepareKyc = async () => {
    useAuthStore.setState((state) => ({
      customerOnboarding: {
        ...state.customerOnboarding,
        currentStep: 'kycVerification',
        hostAgreementAcceptedAtIso: serverTime,
      },
    }));
    view = await renderNative(
      <QueryClientProvider client={client}>
        <CustomerOnboardingKycScreen />
      </QueryClientProvider>,
    );
    await flush();
    await Promise.resolve(
      fireEvent.press(screen.getByTestId('onboarding-kyc-document-pan')),
    );
    await Promise.resolve(
      fireEvent.press(screen.getByTestId('onboarding-kyc-document-photo')),
    );
    await flush();
  };
  afterEach(async () => {
    await Promise.resolve(view?.unmount());
    view = undefined;
    await client.cancelQueries();
    client.clear();
    vi.useRealTimers();
    useAuthStore.setState(initialAuthStore);
  });
  it('uses database commitments with the same heading and continue action and no automatic acceptance', async () => {
    await mount();
    expect(screen.getByText('Synthetic Host Agreement')).toBeDefined();
    expect(screen.getByText('Accept & Continue to KYC')).toBeDefined();
    expect(screen.getByText('Synthetic commitment 1.1')).toBeDefined();
    expect(screen.getByText('Synthetic commitment 1.4')).toBeDefined();
    expect(() => screen.getByText('Community conduct')).toThrow();
    expect(mocks.submit).not.toHaveBeenCalled();
    expect(
      screen.getByTestId('onboarding-submit-host-agreement').props.disabled,
    ).toBe(true);
  });
  it('does not allow assent while current text is pending or unpublished', async () => {
    let release!: (value: unknown) => void;
    mocks.load.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    await mount();
    await Promise.resolve(tick());
    await Promise.resolve(send());
    expect(mocks.submit).not.toHaveBeenCalled();
    await act(async () => {
      release({ userId, document: null, receipt: null });
      await Promise.resolve();
    });
    await flush();
    expect(screen.getByText('Host Agreement is being prepared')).toBeDefined();
    expect(
      screen.getByTestId('onboarding-submit-host-agreement').props.disabled,
    ).toBe(true);
    expect(
      getAuthSnapshot().customerOnboarding.hostAgreementAcceptedAtIso,
    ).toBeNull();
  });
  it('records the explicit selected version and uses only the acknowledged server time before KYC', async () => {
    await mount();
    await Promise.resolve(tick());
    await Promise.resolve(send());
    await flush();
    expect(mocks.submit).toHaveBeenCalledWith(
      expect.objectContaining({
        accepted: true,
        intent: expect.objectContaining({
          revision: 1,
          contentHash: 'b'.repeat(64),
        }) as object,
        signal: expect.any(AbortSignal) as AbortSignal,
      }),
    );
    expect(
      getAuthSnapshot().customerOnboarding.hostAgreementAcceptedAtIso,
    ).toBe(serverTime);
    expect(mocks.replace).toHaveBeenLastCalledWith(
      '/(customer-onboarding)/kyc',
    );
  });
  it('retries the same intent after a transport failure without saving a local success', async () => {
    mocks.submit.mockRejectedValueOnce(new Error('Synthetic unavailable'));
    await mount();
    await Promise.resolve(tick());
    await Promise.resolve(send());
    await flush();
    expect(
      getAuthSnapshot().customerOnboarding.hostAgreementAcceptedAtIso,
    ).toBeNull();
    await Promise.resolve(send());
    await flush();
    const firstInput = mocks.submit.mock.calls[0]?.[0] as { intent: unknown };
    const secondInput = mocks.submit.mock.calls[1]?.[0] as { intent: unknown };
    expect(secondInput.intent).toEqual(firstInput.intent);
    expect(
      getAuthSnapshot().customerOnboarding.hostAgreementAcceptedAtIso,
    ).toBe(serverTime);
  });
  it('requires another explicit tick after changed document text is fetched', async () => {
    mocks.submit.mockRejectedValueOnce(
      new SamvadApiError('Changed', 409, null, 'HOST_AGREEMENT_REQUIRED'),
    );
    await mount();
    await Promise.resolve(tick());
    mocks.load.mockResolvedValue(state(2));
    await Promise.resolve(send());
    await flush();
    expect(screen.getByText('Synthetic commitment 2.1')).toBeDefined();
    expect(
      screen.getByTestId('onboarding-submit-host-agreement').props.disabled,
    ).toBe(true);
    await Promise.resolve(send());
    expect(mocks.submit).toHaveBeenCalledTimes(1);
    await Promise.resolve(tick());
    await Promise.resolve(send());
    await flush();
    expect(mocks.submit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        intent: expect.objectContaining({ revision: 2 }) as object,
      }),
    );
  });
  it('does not reuse a checked state for a different revision inserted by a subsequent read', async () => {
    await mount();
    await Promise.resolve(tick());
    expect(
      screen.getByTestId('onboarding-submit-host-agreement').props.disabled,
    ).toBe(false);
    act(() => {
      client.setQueryData(['host-agreement', userId, 0, true], state(2));
    });
    await flush();
    expect(
      screen.getByTestId('onboarding-submit-host-agreement').props.disabled,
    ).toBe(true);
    await Promise.resolve(send());
    expect(mocks.submit).not.toHaveBeenCalled();
  });
  it('aborts an in-flight acceptance on blur and ignores its late response', async () => {
    let release!: (value: unknown) => void;
    mocks.submit.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    await mount();
    await Promise.resolve(tick());
    await Promise.resolve(send());
    await flush();
    const input = mocks.submit.mock.calls[0]?.[0] as { signal: AbortSignal };
    act(() => {
      mocks.cleanup?.();
    });
    expect(input.signal.aborted).toBe(true);
    await act(async () => {
      release({ acceptedAtIso: serverTime });
      await Promise.resolve();
    });
    await flush();
    expect(
      getAuthSnapshot().customerOnboarding.hostAgreementAcceptedAtIso,
    ).toBeNull();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
  it('keeps explicit mock onboarding isolated from live document APIs', async () => {
    mocks.runtime.providerMode = 'mock';
    await mount();
    expect(screen.getByText('Community conduct')).toBeDefined();
    expect(mocks.load).not.toHaveBeenCalled();
    await Promise.resolve(tick());
    await Promise.resolve(send());
    await flush();
    expect(mocks.submit).toHaveBeenCalled();
  });
  it('returns KYC to explicit agreement review without losing the voice draft when acceptance is stale', async () => {
    await prepareKyc();
    mocks.upload.mockRejectedValueOnce(
      new SamvadApiError('Changed', 409, null, 'HOST_AGREEMENT_REQUIRED'),
    );
    await Promise.resolve(
      fireEvent.press(screen.getByTestId('onboarding-submit-kyc')),
    );
    await flush();
    expect(mocks.application).not.toHaveBeenCalled();
    expect(mocks.replace).toHaveBeenLastCalledWith(
      '/(customer-onboarding)/host-agreement',
    );
    expect(getAuthSnapshot().customerOnboarding).toMatchObject({
      currentStep: 'hostAgreement',
      hostAgreementAcceptedAtIso: null,
      hostVoiceIntroUrl: 'https://example.invalid/synthetic.m4a',
      primaryLanguage: 'English',
    });
  });
  it('does not submit or navigate after an account switch during KYC upload', async () => {
    await prepareKyc();
    mocks.upload.mockImplementationOnce(() => {
      mocks.version++;
      useAuthStore.setState({ sessionId: 'd'.repeat(24) });
      return Promise.resolve({ submittedAtIso: serverTime });
    });
    await Promise.resolve(
      fireEvent.press(screen.getByTestId('onboarding-submit-kyc')),
    );
    await flush();
    expect(mocks.application).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
  it('handles local persistence failure while returning to agreement review without an unhandled rejection', async () => {
    await prepareKyc();
    mocks.upload.mockRejectedValueOnce(
      new SamvadApiError('Changed', 409, null, 'HOST_AGREEMENT_REQUIRED'),
    );
    mocks.persist.mockRejectedValueOnce(
      new Error('Synthetic save unavailable'),
    );
    await Promise.resolve(
      fireEvent.press(screen.getByTestId('onboarding-submit-kyc')),
    );
    await flush();
    expect(screen.getByText('Synthetic save unavailable')).toBeDefined();
    expect(mocks.application).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
