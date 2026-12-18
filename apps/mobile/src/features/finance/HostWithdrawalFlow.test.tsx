import AsyncStorage from '@react-native-async-storage/async-storage';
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
import { SamvadApiError } from '@/features/auth/samvad-auth.api';
import { saveHostWithdrawalIntent } from './host-withdrawal-intent';

const mocks = vi.hoisted(() => ({
  bankMethods: vi.fn(),
  request: vi.fn(),
  push: vi.fn(),
  present: vi.fn(),
  dismiss: vi.fn(),
  success: vi.fn(),
  selection: vi.fn(),
  auth: { sessionId: 'host-session', role: 'host' },
}));
vi.mock('expo-router', () => ({
  useRouter: () => ({ back: vi.fn(), push: mocks.push }),
}));
vi.mock('lucide-react-native', () => ({
  IndianRupee: () => null,
  Landmark: () => null,
  Smartphone: () => null,
}));
vi.mock('@/config/runtime', async (importOriginal) => {
  const actual = await importOriginal<{
    mobileRuntimeConfig: Record<string, unknown>;
  }>();
  return {
    ...actual,
    mobileRuntimeConfig: { ...actual.mobileRuntimeConfig, providerMode: 'api' },
  };
});
vi.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign(
    (select: (state: typeof mocks.auth) => unknown) => select(mocks.auth),
    { getState: () => mocks.auth },
  ),
}));
vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => ({
    success: mocks.success,
    selection: mocks.selection,
    reject: vi.fn(),
  }),
}));
vi.mock('@/components/layout', () => ({
  KeyboardScreen: ({
    children,
    bottomAction,
  }: {
    children: React.ReactNode;
    bottomAction: React.ReactNode;
  }) => (
    <View>
      {children}
      {bottomAction}
    </View>
  ),
}));
vi.mock('@/components/ui/controls', () => ({
  Button: ({
    title,
    onPress,
    disabled,
    testID,
  }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
    testID?: string;
  }) => (
    <Pressable onPress={onPress} disabled={disabled} testID={testID}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/navigation', () => ({
  BackHeader: ({ title }: { title: string }) => <Text>{title}</Text>,
  SectionHeader: ({ title }: { title: string }) => <Text>{title}</Text>,
}));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  Skeleton: View,
  StatusBadge: ({ label }: { label: string }) => <Text>{label}</Text>,
  EmptyState: ({ title }: { title: string }) => <Text>{title}</Text>,
  ErrorState: ({ title }: { title: string }) => <Text>{title}</Text>,
}));
vi.mock('@/components/ui/fields', () => ({
  TextField: ({ label, value }: { label: string; value: string }) => (
    <View>
      <Text>{label}</Text>
      <Text>{value}</Text>
    </View>
  ),
}));
vi.mock('@/components/ui/feedback', () => ({
  Banner: ({ title, message }: { title: string; message: string }) => (
    <View>
      <Text>{title}</Text>
      <Text>{message}</Text>
    </View>
  ),
}));
vi.mock('@/features/auth/samvad-session.storage', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  withSamvadTokenRefresh: async (
    operation: (token: string) => Promise<unknown>,
  ) => ({
    result: await operation('test-token'),
  }),
}));
vi.mock('@/features/auth/samvad-auth.api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getSamvadHostPayoutMethods: mocks.bankMethods,
}));
vi.mock('@/features/finance/host-finance.api', () => ({
  requestHostWithdrawal: mocks.request,
}));
vi.mock('@/features/data/mobileDataHooks', () => ({
  formatMoney: ({ amountPaise }: { amountPaise: number }) =>
    `₹${String(amountPaise / 100)}`,
  hostEarningsKey: (id: string) => ['host', id, 'earnings'],
  hostWithdrawalsKey: (id: string) => ['host', id, 'withdrawals'],
  useEarningsQuery: () => ({
    isPending: false,
    isError: false,
    data: {
      available: { amountPaise: 100_000, currency: 'INR' },
      pending: { amountPaise: 0, currency: 'INR' },
      weekToDate: { amountPaise: 0, currency: 'INR' },
      minimumWithdrawalPaise: 50_000,
      maximumWithdrawalPaise: 1_000_000,
      withdrawalStatus: 'READY',
    },
  }),
  useWithdrawalsQuery: () => ({
    isPending: false,
    isError: false,
    data: {
      pages: [{ items: [] }],
    },
    hasNextPage: false,
  }),
}));
vi.mock('./HostWithdrawalReviewSheet', () => ({
  HostWithdrawalReviewSheet: ({
    amount,
    destination,
    onConfirm,
    onCancel,
    sheetRef,
  }: {
    amount: string;
    destination: string;
    onConfirm: () => void;
    onCancel: () => void;
    sheetRef: { current: unknown };
  }) => {
    sheetRef.current = { present: mocks.present, dismiss: mocks.dismiss };
    return (
      <View>
        <Text>{amount}</Text>
        <Text>{destination}</Text>
        <Pressable testID="host-withdrawal-confirm" onPress={onConfirm}>
          <Text>Confirm withdrawal</Text>
        </Pressable>
        <Pressable onPress={onCancel}>
          <Text>Edit details</Text>
        </Pressable>
      </View>
    );
  },
}));

import { HostWithdrawalScreen } from '@/features/data/MobileDataScreens';

const show = async () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false } },
        })
      }
    >
      <HostWithdrawalScreen />
    </QueryClientProvider>,
  );

describe('Host withdrawal review and submission', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    for (const mock of [
      mocks.bankMethods,
      mocks.request,
      mocks.push,
      mocks.present,
      mocks.dismiss,
      mocks.success,
      mocks.selection,
    ])
      mock.mockReset();
    mocks.auth.sessionId = 'host-session';
    mocks.auth.role = 'host';
    mocks.bankMethods.mockResolvedValue({
      banks: [
        {
          id: 'bank-1',
          bankName: 'Test Bank',
          holderName: 'Test Host',
          accountNumberLast4: '1234',
          ifsc: 'TEST0001',
          primary: true,
          status: 'VERIFIED',
        },
      ],
      upiId: null,
      upiStatus: 'PENDING_VERIFICATION',
    });
    mocks.request.mockResolvedValue({
      id: 'p_1',
      status: 'REQUESTED',
      amountPaise: 50_000,
    });
  });

  it('reviews the exact amount and destination before posting, then links to status', async () => {
    await show();
    const action = await screen.findByText('Review bank withdrawal of ₹500');
    await waitFor(() => {
      expect(screen.getByTestId('host-withdrawal-submit').props.disabled).toBe(
        false,
      );
    });
    void fireEvent.press(action);
    expect(mocks.present).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Test Bank ending 1234')).toBeTruthy();
    expect(mocks.request).not.toHaveBeenCalled();
    void fireEvent.press(screen.getByTestId('host-withdrawal-confirm'));
    await waitFor(() => {
      expect(mocks.request).toHaveBeenCalledWith(
        50_000,
        'bank-1',
        expect.any(String),
      );
    });
    expect(await screen.findByText('Withdrawal requested')).toBeTruthy();
    void fireEvent.press(screen.getByText('View withdrawal status'));
    expect(mocks.push).toHaveBeenCalledWith({
      pathname: '/(host)/withdrawals/[payoutId]',
      params: { payoutId: 'p_1' },
    });
    expect(mocks.request).toHaveBeenCalledTimes(1);
  });

  it('retries a saved request with the same key without a new review', async () => {
    const requestKey = 'e8108219-55ad-4686-8eb9-220aa468024e';
    await saveHostWithdrawalIntent('host-session', {
      amountPaise: 50_000,
      methodId: 'bank-1',
      requestKey,
    });
    await show();
    await screen.findByText('Retry previous withdrawal');
    await waitFor(() => {
      expect(screen.getByTestId('host-withdrawal-submit').props.disabled).toBe(
        false,
      );
    });
    void fireEvent.press(screen.getByTestId('host-withdrawal-submit'));
    await waitFor(() => {
      expect(mocks.request).toHaveBeenCalledWith(50_000, 'bank-1', requestKey);
    });
    expect(mocks.present).not.toHaveBeenCalled();
  });

  it('cancels review without saving or submitting a request', async () => {
    await show();
    await waitFor(() => {
      expect(screen.getByTestId('host-withdrawal-submit').props.disabled).toBe(
        false,
      );
    });
    void fireEvent.press(screen.getByTestId('host-withdrawal-submit'));
    void fireEvent.press(screen.getByText('Edit details'));
    expect(mocks.dismiss).toHaveBeenCalled();
    expect(mocks.request).not.toHaveBeenCalled();
    expect(
      await AsyncStorage.getItem('host-withdrawal-intent:host-session'),
    ).toBeNull();
  });

  it('reviews a verified UPI destination before submitting it', async () => {
    mocks.bankMethods.mockResolvedValue({
      banks: [],
      upiId: 'testhost@bank',
      upiStatus: 'VERIFIED',
    });
    await show();
    await screen.findByText('Fast UPI');
    void fireEvent.press(screen.getByRole('radio'));
    await screen.findByText('Review UPI withdrawal of ₹500');
    await waitFor(() => {
      expect(screen.getByTestId('host-withdrawal-submit').props.disabled).toBe(
        false,
      );
    });
    void fireEvent.press(screen.getByTestId('host-withdrawal-submit'));
    expect(screen.getByText('testhost@bank')).toBeTruthy();
    expect(mocks.request).not.toHaveBeenCalled();
    void fireEvent.press(screen.getByTestId('host-withdrawal-confirm'));
    await waitFor(() => {
      expect(mocks.request).toHaveBeenCalledWith(
        50_000,
        'upi',
        expect.any(String),
      );
    });
  });

  it.each([
    new Error('offline'),
    new SamvadApiError('temporarily unavailable', 503),
  ])(
    'reuses the saved key after an uncertain API failure: %s',
    async (failure) => {
      mocks.request.mockRejectedValueOnce(failure).mockResolvedValueOnce({
        id: 'p_1',
        status: 'REQUESTED',
        amountPaise: 50_000,
      });
      await show();
      await waitFor(() => {
        expect(
          screen.getByTestId('host-withdrawal-submit').props.disabled,
        ).toBe(false);
      });
      void fireEvent.press(screen.getByTestId('host-withdrawal-submit'));
      void fireEvent.press(screen.getByTestId('host-withdrawal-confirm'));
      expect(await screen.findByText('Withdrawal not submitted')).toBeTruthy();
      const saved = await AsyncStorage.getItem(
        'host-withdrawal-intent:host-session',
      );
      expect(saved).toBeTruthy();
      void fireEvent.press(screen.getByTestId('host-withdrawal-submit'));
      await waitFor(() => {
        expect(mocks.request).toHaveBeenCalledTimes(2);
      });
      expect(mocks.request.mock.calls[0]?.[2]).toBe(
        mocks.request.mock.calls[1]?.[2],
      );
      expect(await screen.findByText('Withdrawal requested')).toBeTruthy();
    },
  );
});
