import React, { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';
import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  auth: { sessionId: 'host', role: 'host' },
}));
vi.mock('./host-finance.api', () => ({
  getHostEarningsBreakdown: mocks.fetch,
}));
vi.mock('@/data/focused-query', () => ({ useFocusedQueryRefresh: vi.fn() }));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign(
    (select: (state: typeof mocks.auth) => unknown) => select(mocks.auth),
    { getState: () => mocks.auth },
  ),
}));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  Skeleton: View,
  ErrorState: ({ title, onRetry }: { title: string; onRetry: () => void }) => (
    <Pressable onPress={onRetry}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
import { HostEarningsBreakdown } from './HostEarningsBreakdown';
const data = {
  callPaise: 20000,
  bonusPaise: 5000,
  referralPaise: 2000,
  legacyCallPaise: 10000,
  totalPaise: 37000,
};
const show = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <HostEarningsBreakdown />
    </QueryClientProvider>,
  );
beforeEach(() => {
  mocks.fetch.mockReset();
  mocks.auth.sessionId = 'host';
  mocks.auth.role = 'host';
});
it('shows all earnings categories and identifies historical unsplit records', async () => {
  mocks.fetch.mockResolvedValue(data);
  await show();
  expect(await screen.findByText('₹370.00')).toBeTruthy();
  for (const label of [
    'Call earnings',
    'Bonuses',
    'Referral earnings',
    'Earlier calls, including bonuses',
  ])
    expect(screen.getByText(label)).toBeTruthy();
});
it('shows a retryable failure instead of zero balances', async () => {
  mocks.fetch
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(data);
  await show();
  const retry = await screen.findByText('Could not load earnings breakdown');
  expect(() => screen.getByText('₹0.00')).toThrow();
  void fireEvent.press(retry);
  expect(await screen.findByText('₹370.00')).toBeTruthy();
});
it('rejects a response received after the signed-in account changed', async () => {
  let resolve: (value: typeof data) => void = () => {
    throw new Error('Request has not started');
  };
  mocks.fetch
    .mockReturnValueOnce(
      new Promise<typeof data>((done) => {
        resolve = done;
      }),
    )
    .mockImplementation(() => new Promise(() => {}));
  await show();
  await act(async () => {
    mocks.auth.sessionId = 'other';
    resolve(data);
    await new Promise((done) => setTimeout(done, 20));
  });
  expect(() => screen.getByText('₹370.00')).toThrow();
});
it('does not request Host finances for a Caller', async () => {
  mocks.auth.role = 'customer';
  await show();
  expect(mocks.fetch).not.toHaveBeenCalled();
});
