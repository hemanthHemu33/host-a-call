import React from 'react';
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
  event: vi.fn(),
  replace: vi.fn(),
  role: 'host',
  eventId: '507f1f77bcf86cd799439011',
}));
vi.mock('expo-router', () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useLocalSearchParams: () => ({ eventId: mocks.eventId }),
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: (
    select: (state: { sessionId: string; role: string }) => unknown,
  ) => select({ sessionId: 'host-session', role: mocks.role }),
}));
vi.mock('@/components/layout', () => ({ ScrollScreen: View }));
vi.mock('@/components/ui/controls', () => ({
  Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <Pressable onPress={onPress}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/navigation', () => ({
  BackHeader: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <Pressable onPress={onPress}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  RankBadge: ({ label }: { label: string }) => <Text>{label}</Text>,
  Skeleton: View,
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
}));
vi.mock('./host-rank.api', () => ({ getHostRankEvent: mocks.event }));

import { HostRankEventScreen } from './HostRankEventScreen';

const mounted: {
  client: QueryClient;
  view: Awaited<ReturnType<typeof render>>;
}[] = [];
const show = async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = await render(
    <QueryClientProvider client={client}>
      <HostRankEventScreen />
    </QueryClientProvider>,
  );
  mounted.push({ client, view });
};

describe('Host rank change details', () => {
  beforeEach(() => {
    mocks.event.mockReset();
    mocks.replace.mockReset();
    mocks.role = 'host';
    mocks.eventId = '507f1f77bcf86cd799439011';
  });
  afterEach(async () => {
    for (const { client, view } of mounted.splice(0)) {
      await view.unmount();
      client.clear();
    }
  });

  it('does not request a Host rank event in a Caller context', async () => {
    mocks.role = 'customer';
    await show();
    expect(mocks.event).not.toHaveBeenCalled();
  });

  it('does not call the event adapter for an invalid notification route identity', async () => {
    mocks.eventId = 'invalid-event';
    await show();
    expect(mocks.event).not.toHaveBeenCalled();
  });

  it.each([
    [
      'INCREASED',
      'METRICS_RECONCILIATION',
      'STARTER',
      'ACTIVE',
      'Your saved call minutes and ratings were checked against the level rules.',
    ],
    [
      'INCREASED',
      'CALL',
      'STARTER',
      'ACTIVE',
      'Your qualifying call minutes reached a new level threshold.',
    ],
    [
      'DECREASED',
      'RATING_EXPIRY',
      'PRO',
      'ACTIVE',
      'Older ratings left the 90-day rating window.',
    ],
  ] as const)(
    'shows the saved %s transition and reason',
    async (direction, trigger, previousLevel, newLevel, reason) => {
      mocks.event.mockResolvedValue({
        id: '507f1f77bcf86cd799439011',
        direction,
        trigger,
        previousLevel,
        newLevel,
        qualifyingMinutes: 1600,
        ratedCallsCount: 31,
        rolling90DayRating: direction === 'DECREASED' ? null : 4.5,
        createdAtIso: '2026-11-19T00:00:00.000Z',
      });
      await show();
      expect(
        await screen.findByText(`Level ${direction.toLowerCase()}`),
      ).toBeTruthy();
      expect(
        screen.getByText(`From ${previousLevel} to ${newLevel}`),
      ).toBeTruthy();
      expect(await screen.findByText(reason)).toBeTruthy();
      void fireEvent.press(screen.getByText('View current level and rules'));
      expect(mocks.replace).toHaveBeenCalledWith('/(host)/rank-details');
    },
  );

  it('retries a failed owned event request', async () => {
    mocks.event
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce({
        id: '507f1f77bcf86cd799439011',
        direction: 'INCREASED',
        trigger: 'CALL',
        previousLevel: 'STARTER',
        newLevel: 'ACTIVE',
        qualifyingMinutes: 500,
        ratedCallsCount: 10,
        rolling90DayRating: 4,
        createdAtIso: '2026-11-19T00:00:00.000Z',
      });
    await show();
    void fireEvent.press(await screen.findByText('Network unavailable'));
    await waitFor(() => {
      expect(mocks.event).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('Level increased')).toBeTruthy();
  });
});
