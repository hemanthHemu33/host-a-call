import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  replace: vi.fn(),
  selection: vi.fn(),
}));
vi.mock('expo-router', () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));
vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => ({ selection: mocks.selection }),
}));
vi.mock('@/store/auth.store', () => {
  const state = { sessionId: 'host-session', role: 'host' };
  return {
    useAuthStore: Object.assign(
      (select: (value: typeof state) => unknown) => select(state),
      { getState: () => state },
    ),
  };
});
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
  SectionHeader: ({ title }: { title: string }) => <Text>{title}</Text>,
}));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  EmptyState: ({ title }: { title: string }) => <Text>{title}</Text>,
  ErrorState: ({ title, onRetry }: { title: string; onRetry?: () => void }) => (
    <Pressable onPress={onRetry}>
      <Text>{title}</Text>
    </Pressable>
  ),
  Skeleton: View,
  StatusBadge: ({ label }: { label: string }) => <Text>{label}</Text>,
}));
vi.mock('./host-finance.api', () => ({ getHostEarningsActivity: mocks.fetch }));

import { HostEarningsActivityScreen } from './HostEarningsActivityScreen';

const show = async () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <HostEarningsActivityScreen />
    </QueryClientProvider>,
  );

const call = {
  id: 'earning-1',
  type: 'CALL_BASE',
  amountPaise: 500,
  status: 'PENDING',
  occurredAtIso: '2026-11-19T00:00:00.000Z',
  settlesAtIso: '2026-11-20T00:00:00.000Z',
};
const withdrawal = {
  id: 'earning-2',
  type: 'WITHDRAWAL',
  amountPaise: -50000,
  status: 'SETTLED',
  occurredAtIso: '2026-11-18T00:00:00.000Z',
  settlesAtIso: null,
};

describe('Host earnings activity', () => {
  beforeEach(() => {
    mocks.fetch.mockReset();
    mocks.replace.mockReset();
    mocks.selection.mockReset();
  });

  it('shows real ledger entries, pages, and filters without fabricated balances', async () => {
    mocks.fetch.mockImplementation((kind: string, cursor?: string) => {
      if (kind === 'WITHDRAWALS')
        return Promise.resolve({ items: [withdrawal], nextCursor: null });
      return Promise.resolve(
        cursor
          ? { items: [withdrawal], nextCursor: null }
          : { items: [call], nextCursor: '507f1f77bcf86cd799439011' },
      );
    });
    await show();
    expect(await screen.findByText('Call earnings')).toBeTruthy();
    expect(screen.getByText('+₹5.00')).toBeTruthy();
    expect(screen.getByText('Pending')).toBeTruthy();
    void fireEvent.press(screen.getByText('Load more'));
    expect(await screen.findByText('Withdrawal')).toBeTruthy();
    expect(mocks.fetch).toHaveBeenCalledWith(
      'ALL',
      '507f1f77bcf86cd799439011',
      expect.anything(),
    );
    void fireEvent.press(screen.getByTestId('activity-filter-WITHDRAWALS'));
    await waitFor(() => {
      expect(mocks.fetch).toHaveBeenCalledWith(
        'WITHDRAWALS',
        undefined,
        expect.anything(),
      );
    });
    expect(mocks.selection).toHaveBeenCalledTimes(1);
  });

  it('shows a retryable error and then an honest empty state', async () => {
    mocks.fetch
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    await show();
    void fireEvent.press(
      await screen.findByText('Could not load earnings activity'),
    );
    expect(await screen.findByText('No activity yet')).toBeTruthy();
  });

  it('renders a reversed withdrawal in the existing activity row', async () => {
    mocks.fetch.mockResolvedValue({
      items: [
        {
          ...withdrawal,
          id: 'reversal-1',
          type: 'WITHDRAWAL_REVERSAL',
          amountPaise: 50000,
        },
      ],
      nextCursor: null,
    });
    await show();
    expect(await screen.findByText('Withdrawal reversal')).toBeTruthy();
    expect(screen.getByText('+₹500.00')).toBeTruthy();
    expect(screen.getByText('Settled')).toBeTruthy();
  });
});
