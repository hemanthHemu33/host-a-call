import React, { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react-native';
import {
  QueryClient,
  QueryClientProvider,
  notifyManager,
} from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initialAuthStore, useAuthStore } from '@/store/auth.store';
import {
  saveSamvadTokens,
  clearSamvadTokens,
} from '@/features/auth/samvad-session.storage';
import { SamvadApiError } from '@/features/auth/samvad-auth.api';
import {
  readCallerPaymentIntent,
  clearCallerPaymentIntent,
  getCallerPaymentIntent,
} from './caller-payment-intent';
import type * as Runtime from '@/config/runtime';

const state = vi.hoisted(() => ({
  create: vi.fn(),
  replace: vi.fn(),
  invalidate: vi.fn(),
  release: new Set<() => void>(),
}));
vi.mock('expo-router', () => ({
  useRouter: () => ({ replace: state.replace, push: vi.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: (effect: () => (() => void) | undefined) => {
    React.useEffect(() => {
      const cleanup = effect();
      if (cleanup) state.release.add(cleanup);
      return () => {
        cleanup?.();
        if (cleanup) state.release.delete(cleanup);
      };
    }, [effect]);
  },
}));
vi.mock('@/config/runtime', async (original) => {
  const actual = await original<typeof Runtime>();
  return {
    ...actual,
    mobileRuntimeConfig: {
      ...actual.mobileRuntimeConfig,
      providerMode: 'staging',
    },
  };
});
vi.mock('./CallerPaymentRecoveryRows', () => ({
  CallerPaymentRecoveryRows: () => null,
}));
vi.mock('./RechargeRefundRequestCard', () => ({
  RechargeRefundRequestCard: () => null,
}));
vi.mock('@/features/auth/samvad-auth.api', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  createSamvadPaymentOrder: state.create,
}));
vi.mock('@/data/query-client', () => ({
  invalidateDomainQueries: state.invalidate,
}));
vi.mock('../data/mobileDataHooks', () => ({
  useWalletQuery: () => ({
    data: { balance: { amountPaise: 2000, currency: 'INR' } },
    isPending: false,
  }),
  useTransactionsQuery: () => ({ data: [], isPending: false }),
  useWalletTransactionHistoryQuery: () => ({}),
  useWalletTransactionDetailQuery: () => ({}),
}));
vi.mock('@/motion/MotionProvider', () => ({
  useReducedMotionEnabled: () => true,
  useHaptics: () => ({ selection: vi.fn(), lightImpact: vi.fn() }),
}));
vi.mock('@/components/animations/LottieIllustration', () => ({
  LottieIllustration: () => null,
}));
vi.mock('expo-linear-gradient', () => ({
  LinearGradient: (props: Record<string, unknown>) =>
    React.createElement('View', props),
}));
vi.mock('lucide-react-native', () => {
  const Icon = () => null;
  return {
    Bell: Icon,
    AlertCircle: Icon,
    ArrowLeft: Icon,
    CheckCircle2: Icon,
    CreditCard: Icon,
    Gift: Icon,
    History: Icon,
    RefreshCw: Icon,
    ShieldCheck: Icon,
    TimerReset: Icon,
    Wallet: Icon,
    XCircle: Icon,
  };
});
import { AddMoneyScreen } from './FinanceScreens';

let view: Awaited<ReturnType<typeof render>> | undefined;
let client: QueryClient;
let sequence = 0;
async function credentials() {
  await saveSamvadTokens({
    accessToken: `synthetic-access-${String(++sequence)}`,
    refreshToken: `synthetic-refresh-${String(sequence)}`,
    tokenType: 'Bearer',
  });
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}
const result = (customerId = 'caller-a', amountPaise = 10000) => ({
  customerId,
  amountPaise,
  currency: 'INR',
  orderId: 'order_original',
  razorpayKeyId: 'rzp_test_synthetic',
  status: 'CREATED',
});
async function show() {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  view = await render(
    <QueryClientProvider client={client}>
      <AddMoneyScreen />
    </QueryClientProvider>,
  );
  await waitFor(() => {
    expect(screen.getByTestId('start-payment').props.disabled).toBe(false);
  });
}
async function press() {
  await act(async () => {
    void fireEvent.press(screen.getByTestId('start-payment'));
    await Promise.resolve();
  });
}
async function settle() {
  await act(async () => {
    for (let i = 0; i < 15; i++) await Promise.resolve();
  });
}
beforeEach(async () => {
  notifyManager.setScheduler((callback) => {
    act(callback);
  });
  vi.clearAllMocks();
  await clearSamvadTokens();
  await AsyncStorage.clear();
  await credentials();
  useAuthStore.setState({
    ...initialAuthStore,
    sessionId: 'caller-a',
    role: 'customer',
  });
  state.create.mockResolvedValue(result());
  state.invalidate.mockResolvedValue(undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('Unexpected external request'))),
  );
});
afterEach(async () => {
  await view?.unmount();
  view = undefined;
  client?.clear();
  notifyManager.setScheduler((callback) => {
    setTimeout(callback, 0);
  });
  await clearSamvadTokens();
  useAuthStore.setState(initialAuthStore);
  vi.unstubAllGlobals();
});
it('creates and continues one recorded order, then clears only its durable local intent', async () => {
  await show();
  await press();
  await waitFor(() => {
    expect(state.replace).toHaveBeenCalledTimes(1);
  });
  expect(state.create).toHaveBeenCalledWith(
    expect.stringContaining('synthetic-access'),
    100,
    expect.any(String),
    expect.any(AbortSignal),
  );
  expect(await readCallerPaymentIntent('caller-a')).toBeNull();
  expect(state.replace).toHaveBeenCalledWith(
    expect.objectContaining({
      params: expect.objectContaining({
        providerOrderId: 'order_original',
        amountPaise: '10000',
      }) as unknown,
    }),
  );
});
it('does not adopt replacement credentials when an old form field is edited', async () => {
  await show();
  await act(credentials);
  void fireEvent.changeText(screen.getByTestId('recharge-amount'), '200');
  await press();
  await settle();
  expect(state.create).not.toHaveBeenCalled();
  expect(state.replace).not.toHaveBeenCalled();
  expect(await readCallerPaymentIntent('caller-a')).toBeNull();
});
it('rejects a non-Caller role before writing an intent or dispatching a payment', async () => {
  await show();
  await act(async () => {
    useAuthStore.setState({ role: 'host' });
    await Promise.resolve();
  });
  await press();
  await settle();
  expect(state.create).not.toHaveBeenCalled();
  expect(await readCallerPaymentIntent('caller-a')).toBeNull();
});
it('aborts creation on blur, keeps the retry identity and ignores a late provider response', async () => {
  const late = deferred<ReturnType<typeof result>>();
  state.create.mockReturnValue(late.promise);
  await show();
  await press();
  await waitFor(() => {
    expect(state.create).toHaveBeenCalledTimes(1);
  });
  const intent = await readCallerPaymentIntent('caller-a');
  await act(async () => {
    for (const cleanup of state.release) cleanup();
    await Promise.resolve();
  });
  expect((state.create.mock.calls[0]?.[3] as AbortSignal).aborted).toBe(true);
  late.resolve(result());
  await settle();
  expect(state.replace).not.toHaveBeenCalled();
  expect(state.invalidate).not.toHaveBeenCalled();
  expect(await readCallerPaymentIntent('caller-a')).toEqual(intent);
});
it('does not navigate after blur while successful-order query invalidation is pending', async () => {
  const late = deferred<undefined>();
  state.invalidate.mockReturnValue(late.promise);
  await show();
  await press();
  await waitFor(() => {
    expect(state.invalidate).toHaveBeenCalledTimes(1);
  });
  await act(async () => {
    for (const cleanup of state.release) cleanup();
    await Promise.resolve();
  });
  late.resolve(undefined);
  await settle();
  expect(state.replace).not.toHaveBeenCalled();
});
it('does not clear a newer retry intent when an older request returns a definite rejection', async () => {
  const late = deferred<ReturnType<typeof result>>();
  state.create.mockReturnValue(late.promise);
  await show();
  await press();
  await waitFor(() => {
    expect(state.create).toHaveBeenCalledTimes(1);
  });
  const original = await readCallerPaymentIntent('caller-a');
  if (!original) throw new Error('Missing original intent');
  await clearCallerPaymentIntent('caller-a', original.requestId);
  const next = await getCallerPaymentIntent('caller-a', 20000);
  // An asynchronous adapter rejection can arrive after another recovery surface completed the original request.
  late.reject(new SamvadApiError('Request rejected', 422));
  await settle();
  expect(await readCallerPaymentIntent('caller-a')).toEqual(next);
  expect(state.replace).not.toHaveBeenCalled();
});
it('retains the same retry identity after a temporary service failure', async () => {
  state.create.mockRejectedValueOnce(
    new SamvadApiError('Please retry shortly', 503),
  );
  await show();
  await press();
  await waitFor(() => {
    expect(screen.getByText('Please retry shortly')).toBeTruthy();
  });
  const original = await readCallerPaymentIntent('caller-a');
  await press();
  await waitFor(() => {
    expect(state.replace).toHaveBeenCalledTimes(1);
  });
  expect(state.create).toHaveBeenCalledTimes(2);
  expect(state.create.mock.calls[0]?.[2]).toBe(original?.requestId);
  expect(state.create.mock.calls[1]?.[2]).toBe(original?.requestId);
});
it('clears only a definitely rejected original request and creates a new identity for its retry', async () => {
  state.create.mockRejectedValueOnce(
    new SamvadApiError('Request rejected', 422),
  );
  await show();
  await press();
  await waitFor(() => {
    expect(screen.getByText('Request rejected')).toBeTruthy();
  });
  expect(await readCallerPaymentIntent('caller-a')).toBeNull();
  await press();
  await waitFor(() => {
    expect(state.replace).toHaveBeenCalledTimes(1);
  });
  expect(state.create.mock.calls[1]?.[2]).not.toBe(
    state.create.mock.calls[0]?.[2],
  );
});
it('keeps the old account retry identity when an in-flight creation completes after account switching', async () => {
  const late = deferred<ReturnType<typeof result>>();
  state.create.mockReturnValue(late.promise);
  await show();
  await press();
  await waitFor(() => {
    expect(state.create).toHaveBeenCalledTimes(1);
  });
  const original = await readCallerPaymentIntent('caller-a');
  await act(async () => {
    await credentials();
    useAuthStore.setState({ sessionId: 'caller-b' });
  });
  late.resolve(result());
  await settle();
  expect(state.invalidate).not.toHaveBeenCalled();
  expect(state.replace).not.toHaveBeenCalled();
  expect(await readCallerPaymentIntent('caller-a')).toEqual(original);
  expect(await readCallerPaymentIntent('caller-b')).toBeNull();
});
