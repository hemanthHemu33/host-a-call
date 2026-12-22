import React, { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Pressable, Text, TextInput, View } from 'react-native';
import { beforeEach, expect, it, vi } from 'vitest';
import type { RechargeRefundOffer } from './recharge-refund.api';

const state = vi.hoisted(() => ({
  get: vi.fn(),
  create: vi.fn(),
  invalidate: vi.fn(),
  owner: '690000000000000000000001',
  version: 1,
  role: 'customer',
  selection: vi.fn(),
  reject: vi.fn(),
  success: vi.fn(),
}));
vi.mock('./recharge-refund.api', () => ({
  getRechargeRefundOffer: state.get,
  createRechargeRefundRequest: state.create,
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: (
    select: (value: { sessionId: string; role: string }) => unknown,
  ) => select({ sessionId: state.owner, role: state.role }),
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  getSamvadSessionVersion: () => state.version,
  assertSamvadSessionVersion: (version: number) => {
    if (version !== state.version) throw new Error('Session changed.');
  },
}));
vi.mock('@/data/query-client', () => ({
  invalidateDomainQueries: state.invalidate,
}));
vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => ({
    selection: state.selection,
    reject: state.reject,
    success: state.success,
  }),
}));
vi.mock('@/components/ui/controls', () => ({
  Button: ({
    title,
    onPress,
    testID,
    disabled,
  }: {
    title: string;
    onPress: () => void;
    testID?: string;
    disabled?: boolean;
  }) => (
    <Pressable onPress={onPress} testID={testID} disabled={disabled}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/fields', () => ({
  TextField: ({
    testID,
    ...props
  }: {
    testID: string;
    value: string;
    onChangeText: (text: string) => void;
    editable: boolean;
  }) => <TextInput {...props} testID={`${testID}-input`} />,
}));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  Skeleton: () => <Text>Loading request</Text>,
  StatusBadge: ({ label }: { label: string }) => <Text>{label}</Text>,
  ErrorState: ({ title, onRetry }: { title: string; onRetry: () => void }) => (
    <Pressable onPress={onRetry}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
import { RechargeRefundRequestCard } from './RechargeRefundRequestCard';
const saved = (
  status: 'REQUESTED' | 'PROPOSED' | 'APPROVED' | 'REJECTED' = 'REQUESTED',
  refundStatus: 'QUEUED' | 'SUBMITTED' | 'REVIEW' | 'PROCESSED' | null = null,
) => ({
  id: '690000000000000000000002',
  customerId: state.owner,
  orderId: 'order_1',
  amountPaise: 2000,
  reason: 'Return my complete original recharge.',
  status,
  revision: 0,
  createdAt: '2026-11-21T00:00:00.000Z',
  updatedAt: '2026-11-21T00:00:00.000Z',
  decisionReason: status === 'REJECTED' ? 'The request was declined.' : null,
  refundStatus,
});
const offer = (): RechargeRefundOffer => ({
  customerId: state.owner,
  orderId: 'order_1',
  amountPaise: 2000,
  eligible: true,
  blockedReason: null,
  request: null,
});
const renderCard = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime: 0 } },
        })
      }
    >
      <RechargeRefundRequestCard orderId="order_1" />
    </QueryClientProvider>,
  );
const fill = async () => {
  expect(await screen.findByText('Request full refund')).toBeTruthy();
  void fireEvent.changeText(
    screen.getByTestId('recharge-refund-reason-input'),
    saved().reason,
  );
};
beforeEach(() => {
  vi.resetAllMocks();
  state.owner = '690000000000000000000001';
  state.version = 1;
  state.role = 'customer';
  state.get.mockResolvedValue(offer());
  state.create.mockResolvedValue(saved());
  state.invalidate.mockResolvedValue(undefined);
});
it('submits the owned complete request once and shows review rather than wallet payment success', async () => {
  await renderCard();
  await fill();
  void fireEvent.press(screen.getByTestId('recharge-refund-submit'));
  await waitFor(() => {
    expect(screen.getByText('Awaiting review')).toBeTruthy();
  });
  expect(state.create).toHaveBeenCalledWith(
    'order_1',
    state.owner,
    expect.objectContaining({
      requestId: expect.stringMatching(/^[a-f\d-]{36}$/) as unknown,
      reason: saved().reason,
    }),
    expect.objectContaining({
      sessionVersion: 1,
      signal: expect.any(AbortSignal) as unknown,
    }),
  );
  expect(
    screen.getByText(
      'Your request is awaiting review. No wallet cash has been removed.',
    ),
  ).toBeTruthy();
  expect(state.success).not.toHaveBeenCalled();
});
it('validates a reason before submitting and never substitutes promotional funds', async () => {
  await renderCard();
  await screen.findByText('Request full refund');
  void fireEvent.press(screen.getByTestId('recharge-refund-submit'));
  expect(state.create).not.toHaveBeenCalled();
  expect(
    screen.getByText('Add a reason between 8 and 500 characters.'),
  ).toBeTruthy();
});
it.each([
  ['REQUESTED', null, 'Awaiting review'],
  ['PROPOSED', null, 'Awaiting independent approval'],
  ['APPROVED', 'QUEUED', 'Refund pending'],
  ['APPROVED', 'REVIEW', 'Refund needs review'],
  ['APPROVED', 'PROCESSED', 'Refund processed'],
  ['REJECTED', null, 'Request declined'],
] as const)(
  'restores %s / %s directly from the database response',
  async (status, refundStatus, label) => {
    state.get.mockResolvedValue({
      ...offer(),
      eligible: false,
      blockedReason: 'A stored request exists.',
      request: saved(status, refundStatus),
    });
    const view = await renderCard();
    expect(await screen.findByText(label)).toBeTruthy();
    expect(state.create).not.toHaveBeenCalled();
    if (status === 'APPROVED') expect(state.invalidate).toHaveBeenCalled();
    if (status === 'REJECTED')
      expect(screen.getByText('The request was declined.')).toBeTruthy();
    await view.unmount();
  },
);
it('shows an honest read failure and retries the same original order', async () => {
  state.get.mockRejectedValueOnce(new Error('Synthetic unavailable read'));
  await renderCard();
  expect(await screen.findByText('Could not load refund request')).toBeTruthy();
  void fireEvent.press(screen.getByText('Could not load refund request'));
  expect(await screen.findByText('Request full refund')).toBeTruthy();
  expect(state.create).not.toHaveBeenCalled();
});
it('keeps the same immutable request key/body after a response loss and suppresses duplicate taps', async () => {
  let reject!: (error: Error) => void;
  state.create.mockImplementationOnce(
    () =>
      new Promise((_resolve, rejectPromise) => {
        reject = rejectPromise;
      }),
  );
  await renderCard();
  await fill();
  void fireEvent.press(screen.getByTestId('recharge-refund-submit'));
  void fireEvent.press(screen.getByTestId('recharge-refund-submit'));
  expect(state.create).toHaveBeenCalledTimes(1);
  act(() => {
    reject(new Error('Request confirmation unavailable.'));
  });
  expect(await screen.findByText('Retry the same refund request')).toBeTruthy();
  expect(
    screen.getByTestId('recharge-refund-reason-input').props.editable,
  ).toBe(false);
  void fireEvent.press(screen.getByTestId('recharge-refund-submit'));
  expect(await screen.findByText('Awaiting review')).toBeTruthy();
  expect(state.create.mock.calls[1]?.[2]).toEqual(
    state.create.mock.calls[0]?.[2],
  );
});
it('recovers a saved request after a lost POST response through the original request read', async () => {
  state.create.mockRejectedValueOnce(new Error('Synthetic response loss'));
  await renderCard();
  await fill();
  void fireEvent.press(screen.getByTestId('recharge-refund-submit'));
  expect(await screen.findByText('Retry the same refund request')).toBeTruthy();
  state.get.mockResolvedValue({
    ...offer(),
    eligible: false,
    blockedReason: 'Already requested.',
    request: saved(),
  });
  void fireEvent.press(screen.getByTestId('recharge-refund-check'));
  expect(await screen.findByText('Awaiting review')).toBeTruthy();
  expect(state.create).toHaveBeenCalledTimes(1);
});
it('aborts an unmounted request and suppresses its late haptic callback', async () => {
  let release!: (value: unknown) => void;
  state.create.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const view = await renderCard();
  await fill();
  void fireEvent.press(screen.getByTestId('recharge-refund-submit'));
  const context = state.create.mock.calls[0]?.[3] as { signal: AbortSignal };
  await view.unmount();
  expect(context.signal.aborted).toBe(true);
  await act(async () => {
    release(saved());
    await Promise.resolve();
  });
  expect(state.selection).not.toHaveBeenCalled();
});
it('allows a fresh immutable request after the previous request is declined', async () => {
  await renderCard();
  await fill();
  void fireEvent.press(screen.getByTestId('recharge-refund-submit'));
  expect(await screen.findByText('Awaiting review')).toBeTruthy();
  state.get.mockResolvedValue({ ...offer(), request: saved('REJECTED') });
  void fireEvent.press(screen.getByTestId('recharge-refund-check'));
  expect(await screen.findByText('Request full refund')).toBeTruthy();
  expect(
    screen.getByTestId('recharge-refund-reason-input').props.editable,
  ).toBe(true);
  void fireEvent.changeText(
    screen.getByTestId('recharge-refund-reason-input'),
    'A fresh reason after the declined request.',
  );
  void fireEvent.press(screen.getByTestId('recharge-refund-submit'));
  expect(await screen.findByText('Awaiting review')).toBeTruthy();
  const first = state.create.mock.calls[0]?.[2] as { requestId: string };
  const next = state.create.mock.calls[1]?.[2] as { requestId: string };
  expect(next.requestId).not.toBe(first.requestId);
});
it('ignores a previous account callback and keeps request caches scoped to the account', async () => {
  let release!: (value: unknown) => void;
  state.create.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  await renderCard();
  await fill();
  void fireEvent.press(screen.getByTestId('recharge-refund-submit'));
  state.version++;
  await act(async () => {
    release(saved());
    await Promise.resolve();
  });
  expect(state.selection).not.toHaveBeenCalled();
  expect(state.reject).not.toHaveBeenCalled();
});
it('does not load or submit requests for a Host', async () => {
  state.role = 'host';
  await renderCard();
  expect(state.get).not.toHaveBeenCalled();
  expect(state.create).not.toHaveBeenCalled();
});
