import React, { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  leaderboard: vi.fn(),
  rank: vi.fn(),
  role: 'host',
}));
const focusEffect = vi.hoisted(() => vi.fn<(callback: () => void) => void>());

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useFocusEffect: focusEffect,
}));
vi.mock('lucide-react-native', () => ({
  ArrowLeft: () => null,
  Phone: () => null,
  Star: () => null,
}));
vi.mock('@/components/ui/navigation', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  AppHeader: ({ subtitle, title }: { subtitle: string; title: string }) => (
    <View>
      <Text>{title}</Text>
      <Text>{subtitle}</Text>
    </View>
  ),
}));
vi.mock('@/components/ui/surfaces', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  Card: View,
  EmptyState: ({ title }: { title: string }) => <Text>{title}</Text>,
  ErrorState: ({
    message,
    onRetry,
  }: {
    message: string;
    onRetry: () => void;
  }) => (
    <Pressable onPress={onRetry}>
      <Text>{message}</Text>
    </Pressable>
  ),
  ListRow: ({ description, title }: { description: string; title: string }) => (
    <View>
      <Text>{title}</Text>
      <Text>{description}</Text>
    </View>
  ),
  Skeleton: View,
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: (
    select: (state: { sessionId: string; role: string }) => unknown,
  ) => select({ sessionId: 'host-session', role: mocks.role }),
}));
vi.mock('@/features/calls/voice-call.api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getLiveHostLeaderboard: mocks.leaderboard,
}));
vi.mock('@/features/ranking/host-rank.api', () => ({
  getHostRank: mocks.rank,
}));
vi.mock('@/features/finance/HostWithdrawalReviewSheet', () => ({
  HostWithdrawalReviewSheet: () => null,
}));

import {
  HostLeaderboardScreen,
  HostRankDetailsScreen,
} from './MobileDataScreens';

const mounted: {
  client: QueryClient;
  view: Awaited<ReturnType<typeof render>>;
}[] = [];
const show = async (
  content: React.ReactElement = <HostLeaderboardScreen />,
) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = await render(
    <QueryClientProvider client={client}>{content}</QueryClientProvider>,
  );
  mounted.push({ client, view });
};

describe('Host leaderboard', () => {
  beforeEach(() => {
    mocks.leaderboard.mockReset();
    mocks.rank.mockReset();
    mocks.role = 'host';
    focusEffect.mockClear();
  });
  afterEach(async () => {
    for (const { client, view } of mounted.splice(0)) {
      await view.unmount();
      client.clear();
    }
  });

  it.each(['leaderboard', 'rank'])(
    'refreshes an invalidated mounted %s when navigation focus returns',
    async (kind) => {
      const load = kind === 'rank' ? mocks.rank : mocks.leaderboard;
      load.mockRejectedValue(new Error('Temporary read failure'));
      await show(
        kind === 'rank' ? <HostRankDetailsScreen /> : <HostLeaderboardScreen />,
      );
      expect(await screen.findByText('Temporary read failure')).toBeTruthy();
      expect(load).toHaveBeenCalledTimes(1);
      const client = mounted.at(-1)?.client;
      if (!client) throw new Error('Mounted query client required');
      await act(async () => {
        await client.invalidateQueries({ refetchType: 'none' });
      });
      await act(async () => {
        for (const callback of new Set(
          focusEffect.mock.calls.map(([callback]) => callback),
        ))
          callback();
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(load).toHaveBeenCalledTimes(2);
      });
    },
  );

  it('reuses fresh Host leaderboard data shared with the dashboard without another request', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });
    client.setQueryData(['live-host-leaderboard', 'host-session', 'host'], {
      items: [],
      currentHost: null,
    });
    const view = await render(
      <QueryClientProvider client={client}>
        <HostLeaderboardScreen />
      </QueryClientProvider>,
    );
    mounted.push({ client, view });
    expect(await screen.findByText('No ranked hosts')).toBeTruthy();
    expect(mocks.leaderboard).not.toHaveBeenCalled();
  });

  it.each(['leaderboard', 'rank'])(
    'does not load the Host %s for a Caller context',
    async (kind) => {
      mocks.role = 'customer';
      await show(
        kind === 'rank' ? <HostRankDetailsScreen /> : <HostLeaderboardScreen />,
      );
      expect(mocks.leaderboard).not.toHaveBeenCalled();
      expect(mocks.rank).not.toHaveBeenCalled();
    },
  );

  it('shows server rank order and the signed-in host outside the top five', async () => {
    mocks.leaderboard.mockResolvedValue({
      items: [
        {
          id: 'host-a',
          position: 1,
          displayName: 'First Host',
          avatarUrl: '',
          language: null,
          level: 'ELITE',
          callsCompleted: 20,
          earningsPaise: 10_000,
        },
        {
          id: 'host-b',
          position: 2,
          displayName: 'Second Host',
          avatarUrl: '',
          language: null,
          level: 'PRO',
          callsCompleted: 90,
          earningsPaise: 8_000,
        },
      ],
      currentHost: {
        id: 'self',
        position: 9,
        displayName: 'My Host',
        avatarUrl: '',
        language: null,
        level: 'ACTIVE',
        callsCompleted: 5,
        earningsPaise: 1_000,
      },
    });
    await show();
    expect(await screen.findByText('1. First Host')).toBeTruthy();
    expect(screen.getByText('2. Second Host')).toBeTruthy();
    expect(screen.getByText('9. My Host')).toBeTruthy();
    expect(screen.getByText('20 completed calls · ₹100 earned')).toBeTruthy();
    expect(mocks.leaderboard).toHaveBeenCalledTimes(1);
  });

  it('shows an empty state when no host has earnings', async () => {
    mocks.leaderboard.mockResolvedValue({ items: [], currentHost: null });
    await show();
    expect(await screen.findByText('No ranked hosts')).toBeTruthy();
  });

  it('shows current progress and server rules in rank details', async () => {
    mocks.rank.mockResolvedValue({
      progress: {
        currentLevel: 'ACTIVE',
        basePayoutPercent: 42,
        voiceEarningPerMinInr: 2.1,
        videoEarningPerMinInr: 4.2,
        lifetimeQualifyingMinutes: 600,
        rollingRating: 4.1,
        ratingCount: 12,
        nextLevel: {
          level: 'PRO',
          requiredMinutes: 1500,
          requiredRating: 4.2,
          requiredRatedCalls: 30,
          minutesRemaining: 900,
        },
      },
      rules: [
        {
          level: 'ACTIVE',
          requiredMinutes: 500,
          requiredRating: 4,
          requiredRatedCalls: 10,
          basePayoutPercent: 42,
        },
      ],
    });
    await show(<HostRankDetailsScreen />);
    expect(await screen.findByText('Next: PRO')).toBeTruthy();
    expect(
      screen.getByText('600 qualifying minutes · 12 rated calls'),
    ).toBeTruthy();
    expect(screen.getByText('90-day rating: 4.10 / 5')).toBeTruthy();
    expect(mocks.rank).toHaveBeenCalledTimes(1);
  });

  it('offers a retry when rank details cannot load', async () => {
    mocks.rank.mockRejectedValue(new Error('Network unavailable'));
    await show(<HostRankDetailsScreen />);
    const retry = await screen.findByText('Network unavailable');
    void fireEvent.press(retry);
    await waitFor(() => {
      expect(mocks.rank).toHaveBeenCalledTimes(2);
    });
  });
});
