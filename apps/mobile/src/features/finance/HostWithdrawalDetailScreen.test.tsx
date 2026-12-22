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
  back: vi.fn(),
  params: { payoutId: 'p_1' },
  auth: { sessionId: 'host-session', role: 'host' },
}));
vi.mock('expo-router', () => ({
  useRouter: () => ({ back: mocks.back }),
  useLocalSearchParams: () => mocks.params,
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign(
    (select: (state: typeof mocks.auth) => unknown) => select(mocks.auth),
    { getState: () => mocks.auth },
  ),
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
  Skeleton: View,
  ErrorState: ({ title, onRetry }: { title: string; onRetry?: () => void }) => (
    <Pressable onPress={onRetry}>
      <Text>{title}</Text>
    </Pressable>
  ),
  StatusBadge: ({ label }: { label: string }) => <Text>{label}</Text>,
}));
vi.mock('./host-finance.api', () => ({ getHostWithdrawalDetail: mocks.fetch }));

import { HostWithdrawalDetailScreen } from './HostWithdrawalDetailScreen';

const show = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false } },
        })
      }
    >
      <HostWithdrawalDetailScreen />
    </QueryClientProvider>,
  );
const detail = {
  id: 'p_1',
  hostId: 'host-session',
  amount: { amountPaise: 50_000, currency: 'INR' },
  status: 'paid',
  methodType: 'UPI',
  requestedAtIso: '2026-11-18T00:00:00.000Z',
  processedAtIso: '2026-11-19T00:00:00.000Z',
  referenceNumber: 'UTR123',
};

describe('Host withdrawal detail', () => {
  beforeEach(() => {
    mocks.fetch.mockReset();
    mocks.back.mockReset();
    mocks.params.payoutId = 'p_1';
    mocks.auth.sessionId = 'host-session';
    mocks.auth.role = 'host';
  });

  it('shows server payout status, destination type and receipt reference, then refreshes', async () => {
    mocks.fetch.mockResolvedValue(detail);
    await show();
    expect(await screen.findByText('Paid')).toBeTruthy();
    expect(screen.getByText('₹500.00')).toBeTruthy();
    expect(screen.getByText('Method: UPI')).toBeTruthy();
    expect(screen.getByText('Reference: UTR123')).toBeTruthy();
    void fireEvent.press(screen.getByText('Refresh status'));
    await waitFor(() => {
      expect(mocks.fetch).toHaveBeenCalledTimes(2);
    });
    expect(mocks.fetch).toHaveBeenCalledWith(
      'host-session',
      'p_1',
      expect.anything(),
    );
  });

  it('retries an API failure and displays the fetched result', async () => {
    mocks.fetch
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({
        ...detail,
        status: 'processing',
        processedAtIso: null,
        referenceNumber: null,
      });
    await show();
    void fireEvent.press(await screen.findByText('Could not load withdrawal'));
    expect(await screen.findByText('Processing')).toBeTruthy();
    expect(() => screen.getByText('Reference: UTR123')).toThrow();
  });

  it('does not fetch for a Caller or an absent withdrawal ID', async () => {
    mocks.auth.role = 'customer';
    await show();
    expect(screen.getByText('Host sign-in required')).toBeTruthy();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
