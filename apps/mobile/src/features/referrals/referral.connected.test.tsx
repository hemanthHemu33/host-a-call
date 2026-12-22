import React from 'react';
import type * as ReactNative from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react-native';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type * as Runtime from '@/config/runtime';
const mocks = vi.hoisted(() => ({
  params: { referralId: undefined as string | undefined },
  router: { push: vi.fn(), replace: vi.fn() },
  haptics: {
    selection: vi.fn(),
    success: vi.fn(),
    lightImpact: vi.fn(),
    mediumConfirm: vi.fn(),
  },
}));
vi.mock('@/config/runtime', async () => {
  const actual = await vi.importActual<typeof Runtime>('@/config/runtime');
  return {
    ...actual,
    mobileRuntimeConfig: {
      ...actual.mobileRuntimeConfig,
      providerMode: 'production',
    },
  };
});
vi.mock('react-native', async () => ({
  ...(await vi.importActual<typeof ReactNative>('react-native')),
  Share: {
    dismissedAction: 'dismissedAction',
    sharedAction: 'sharedAction',
    share: vi.fn(),
  },
}));
vi.mock('expo-router', () => ({
  useRouter: () => mocks.router,
  useLocalSearchParams: () => mocks.params,
}));
vi.mock('expo-linear-gradient', () => ({
  LinearGradient: (props: Record<string, unknown>) =>
    React.createElement('LinearGradient', props),
}));
vi.mock('lucide-react-native', () =>
  Object.fromEntries(
    [
      'Clock3',
      'Copy',
      'Gift',
      'Link2',
      'Share2',
      'UserPlus',
      'Wallet',
      'ArrowLeft',
      'Bell',
      'AlertCircle',
      'CheckCircle2',
      'IndianRupee',
      'Phone',
      'RefreshCw',
      'Star',
    ].map((name) => [
      name,
      (props: Record<string, unknown>) =>
        React.createElement('Icon', { ...props, name }),
    ]),
  ),
);
vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => mocks.haptics,
  useReducedMotionEnabled: () => true,
}));
vi.mock('@/components/animations/LottieIllustration', () => ({
  LottieIllustration: () => null,
}));
vi.mock('expo-file-system', () => ({
  File: class {
    constructor(readonly uri: string) {}
  },
}));
import {
  CustomerReferralOverviewScreen,
  ReferralDetailScreen,
} from './ReferralScreens';
import { usePlatformPolicy } from '../platform-policy/platform-policy.state';
import { createConnectedReferralFeatureAdapter } from './referral.adapters';
import {
  loadReferralUiState,
  markReferralCelebrationSeen,
  resetReferralUiStateCache,
} from './referral.storage';
import {
  saveSamvadTokens,
  clearSamvadTokens,
} from '../auth/samvad-session.storage';
import { useAuthStore, initialAuthStore } from '@/store/auth.store';
const owner = '690000000000000000000001',
  other = '690000000000000000000099';
const code = 'SAMVAD-C-00000000';
const row = (id = '690000000000000000000020') => ({
  id,
  code,
  perspective: 'referrer',
  subjectLabel: 'Invited Caller',
  headline: 'Referral reward',
  status: 'pending',
  statusMessage: 'Your reward is pending.',
  antiAbuseMessage: null,
  rewardAmount: { amountPaise: 2000, currency: 'INR' },
  rewardReleasedAtIso: null,
  rewardTransactionId: null,
  createdAtIso: '2026-11-01T00:00:00.000Z',
  updatedAtIso: '2026-11-01T00:00:00.000Z',
  timeline: [
    'joined',
    'minimum-add-money-met',
    'first-paid-call-completed',
    'verification',
    'reward-released',
  ].map((key) => ({
    key,
    label: key,
    helperText: 'Saved milestone',
    state: key === 'joined' ? 'complete' : 'pending',
    completedAtIso: null,
  })),
});
const overview = (
  history: ReturnType<typeof row>[] = [],
  nextCursor: string | null = null,
) => ({
  ownerId: owner,
  ownReferralCode: code,
  appliedReferralCode: null,
  history,
  joinedReward: null,
  nextCursor,
  programAvailable: false,
  sharingAvailable: false,
  shareLink: null,
  shareMessage: null,
  rewardAmounts: null,
  rules: [
    {
      id: 'availability',
      title: 'Invitations unavailable',
      body: 'Your saved rewards remain readable.',
    },
  ],
});
const response = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });
// The repository renderer provides findByText but no findByTestId.
const findId = (id: string) => {
  const locate = () => screen.getByTestId(id);
  return waitFor(locate);
};
let client: QueryClient, view: Awaited<ReturnType<typeof render>> | undefined;
const mount = async (detail = false) => {
  view = await render(
    <QueryClientProvider client={client}>
      {detail ? <ReferralDetailScreen /> : <CustomerReferralOverviewScreen />}
    </QueryClientProvider>,
  );
  return view;
};
beforeEach(async () => {
  vi.clearAllMocks();
  usePlatformPolicy.setState({ phase: 'loading', policy: null });
  await AsyncStorage.clear();
  resetReferralUiStateCache();
  await clearSamvadTokens();
  await saveSamvadTokens({
    accessToken: 'synthetic-access',
    refreshToken: 'synthetic-refresh',
    tokenType: 'Bearer',
  });
  useAuthStore.setState({
    ...initialAuthStore,
    sessionId: owner,
    role: 'customer',
  });
  mocks.params.referralId = undefined;
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
});
afterEach(async () => {
  await view?.unmount();
  view = undefined;
  client.clear();
  vi.unstubAllGlobals();
});
describe('connected Caller referral screens', () => {
  it('renders the stored code and honest empty state with sharing disabled and no profile/wallet request', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(response(overview()));
    vi.stubGlobal('fetch', fetch);
    await mount();
    expect(await screen.findByText(code)).toBeDefined();
    expect(screen.getByText('No referrals yet')).toBeDefined();
    expect(screen.getByTestId('referral-share').props.disabled).toBe(true);
    expect(screen.getByTestId('referral-copy').props.disabled).toBe(true);
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]?.[0]).toMatch(/referrals\/me\/overview$/);
  });
  it('keeps existing rows after a page failure and retries to append database rows', async () => {
    const first = Array.from({ length: 20 }, (_, index) =>
        row((100 - index).toString(16).padStart(24, '0')),
      ),
      cursor = first[19].id;
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response(overview(first, cursor)))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(
        response({
          ownerId: owner,
          items: [row('000000000000000000000050')],
          nextCursor: null,
        }),
      );
    vi.stubGlobal('fetch', fetch);
    await mount();
    expect(await findId(`referral-row-${first[0].id}`)).toBeDefined();
    void fireEvent.press(screen.getByTestId('referral-load-more'));
    expect(await screen.findByText('Could not refresh history')).toBeDefined();
    expect(screen.getByTestId(`referral-row-${first[0].id}`)).toBeDefined();
    void fireEvent.press(screen.getByTestId('referral-load-more'));
    expect(await findId('referral-row-000000000000000000000050')).toBeDefined();
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it('uses the existing error/retry surface for a failed initial load', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(response(overview()));
    vi.stubGlobal('fetch', fetch);
    await mount();
    expect(await findId('referral-overview-error')).toBeDefined();
    void fireEvent.press(screen.getByText('Retry'));
    expect(await screen.findByText(code)).toBeDefined();
  });
  it('rejects a foreign-owner response and blocks direct share/copy attempts', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(response({ ...overview(), ownerId: other })),
    );
    const adapter = createConnectedReferralFeatureAdapter();
    await expect(
      adapter.getReferralOverview({
        customerId: owner,
        ownReferralCode: 'IGNORED',
      }),
    ).rejects.toThrow('account changed');
    for (const method of [
      adapter.copyReferralLink.bind(adapter),
      adapter.shareReferralInvitation.bind(adapter),
    ])
      await expect(
        method({
          code,
          link: 'https://unapproved.example',
          message: 'unapproved',
        }),
      ).rejects.toThrow('unavailable');
  });
  it('isolates celebration state by account and preserves concurrent markers', async () => {
    await Promise.all([
      markReferralCelebrationSeen('reward-a', owner),
      markReferralCelebrationSeen('reward-b', owner),
    ]);
    expect((await loadReferralUiState(owner)).celebratedRewardIds).toEqual([
      'reward-a',
      'reward-b',
    ]);
    expect((await loadReferralUiState(other)).celebratedRewardIds).toEqual([]);
    expect((await loadReferralUiState(owner)).celebratedRewardIds).toEqual([
      'reward-a',
      'reward-b',
    ]);
  });
  it('discards an in-flight result after account switching', async () => {
    let finish: (value: Response) => void = () => {
      throw new Error('No request');
    };
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetch);
    const pending = createConnectedReferralFeatureAdapter().getReferralOverview(
      { customerId: owner, ownReferralCode: '' },
    );
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledOnce();
    });
    await saveSamvadTokens({
      accessToken: 'other-access',
      refreshToken: 'other-refresh',
      tokenType: 'Bearer',
    });
    useAuthStore.setState({ sessionId: other });
    finish(response(overview()));
    await expect(pending).rejects.toThrow();
  });
  it('renders a verified owned reward and navigates to its wallet receipt', async () => {
    const saved = {
      ...row(),
      status: 'rewarded',
      rewardTransactionId: 'saved-transaction',
      rewardReleasedAtIso: '2026-11-01T00:01:00.000Z',
      updatedAtIso: '2026-11-01T00:01:00.000Z',
      timeline: row().timeline.map((step) =>
        step.key === 'reward-released'
          ? {
              ...step,
              state: 'complete',
              completedAtIso: '2026-11-01T00:01:00.000Z',
            }
          : step,
      ),
    };
    mocks.params.referralId = saved.id;
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(response({ ownerId: owner, record: saved }));
    vi.stubGlobal('fetch', fetch);
    await mount(true);
    expect(await findId('referral-open-transaction')).toBeDefined();
    void fireEvent.press(screen.getByTestId('referral-open-transaction'));
    expect(mocks.router.push).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledOnce();
  });
});

describe('connected invitation sharing', () => {
  const link = `https://invite.example.com/referral/${code}`,
    message = 'Invite a Caller';
  const ready = () => {
    usePlatformPolicy.setState({
      phase: 'ready',
      policy: {
        revision: 1,
        serverTimeIso: new Date().toISOString(),
        maintenance: { active: false, message: 'Scheduled maintenance' },
        update: {
          required: false,
          url: 'https://example.com/update',
          minimumVersion: '1.0.0',
          minimumBuild: null,
        },
        featureFlags: {
          videoCalls: true,
          referrals: true,
          analyticsEnabled: true,
        },
      },
    });
  };
  it('revalidates the owner and live offer before copy and share, and respects dismissal', async () => {
    ready();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() =>
        Promise.resolve(
          response({
            ...overview(),
            programAvailable: true,
            sharingAvailable: true,
            shareLink: link,
            shareMessage: message,
          }),
        ),
      ),
    );
    const bridge = {
      copyText: vi.fn().mockResolvedValue(undefined),
      openShareSheet: vi.fn().mockResolvedValue({ action: 'dismissedAction' }),
    };
    const adapter = createConnectedReferralFeatureAdapter(bridge);
    expect((await adapter.copyReferralLink({ code, link, message })).kind).toBe(
      'copied',
    );
    expect(bridge.copyText).toHaveBeenCalledWith(link);
    await adapter.shareReferralInvitation({ code, link, message });
    expect(bridge.openShareSheet).toHaveBeenCalledWith({
      message: `${message}\n${link}`,
      title: 'Invite a Caller',
      url: link,
    });
    await expect(
      adapter.copyReferralLink({ code, link: link + '/tampered', message }),
    ).rejects.toThrow('changed');
    expect(bridge.copyText).toHaveBeenCalledTimes(1);
  });
  it('blocks sharing when the offer closes or account changes during the refresh', async () => {
    ready();
    const bridge = { copyText: vi.fn(), openShareSheet: vi.fn() },
      adapter = createConnectedReferralFeatureAdapter(bridge);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(overview())));
    await expect(
      adapter.copyReferralLink({ code, link, message }),
    ).rejects.toThrow('unavailable');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => {
        useAuthStore.setState({ sessionId: other });
        return Promise.resolve(
          response({
            ...overview(),
            programAvailable: true,
            sharingAvailable: true,
            shareLink: link,
            shareMessage: message,
          }),
        );
      }),
    );
    await expect(
      adapter.shareReferralInvitation({ code, link, message }),
    ).rejects.toThrow();
    expect(bridge.copyText).not.toHaveBeenCalled();
    expect(bridge.openShareSheet).not.toHaveBeenCalled();
  });
});
