import React, { act } from 'react';
vi.mock('lucide-react-native', () => ({
  AlertCircle: (props: Record<string, unknown>) =>
    React.createElement('Icon', props),
}));
import {
  render,
  screen,
  waitFor,
  fireEvent,
} from '@testing-library/react-native';
import {
  QueryClient,
  QueryClientProvider,
  notifyManager,
} from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  request: vi.fn(),
  push: vi.fn(),
  create: vi.fn(),
  owner: 'caller_1',
  version: 0,
  blur: null as (() => void) | null,
}));
vi.mock('@/config/runtime', async (original) => {
  const actual = await original<{
    mobileRuntimeConfig: Record<string, unknown>;
  }>();
  return {
    ...actual,
    mobileRuntimeConfig: {
      ...actual.mobileRuntimeConfig,
      providerMode: 'staging',
    },
  };
});
vi.mock('expo-linear-gradient', () => ({
  LinearGradient: (props: Record<string, unknown>) =>
    React.createElement('LinearGradient', props),
}));
vi.mock('expo-router', () => ({
  useRouter: () => ({ push: state.push }),
  useFocusEffect: (effect: () => (() => void) | undefined) => {
    React.useEffect(() => {
      const cleanup = effect();
      state.blur = cleanup ?? null;
      return cleanup;
    }, [effect]);
  },
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign(
    (select: (s: unknown) => unknown) =>
      select({ sessionId: state.owner, role: 'customer' }),
    { getState: () => ({ sessionId: state.owner, role: 'customer' }) },
  ),
}));
vi.mock('@/features/auth/samvad-auth.api', async () => {
  const actual = await vi.importActual('@/features/auth/samvad-auth.api');
  return { ...actual, requestSamvadApi: state.request };
});
vi.mock('@/features/auth/samvad-session.storage', () => ({
  getSamvadSessionVersion: () => state.version,
  assertSamvadSessionVersion: (expected: number) => {
    if (expected !== state.version)
      throw Object.assign(new Error('Session changed'), { name: 'AbortError' });
  },
  withSamvadTokenRefresh: async <T,>(
    operation: (token: string) => Promise<T>,
  ) => ({ result: await operation('synthetic') }),
}));
vi.mock('./finance.adapters', () => ({
  financePaymentAdapter: { createOrder: state.create },
}));
vi.mock('@/motion/MotionProvider', () => ({
  useReducedMotionEnabled: () => true,
  useHaptics: () => ({ selection: vi.fn(), lightImpact: vi.fn() }),
}));
import { CallerPaymentRecoveryRows } from './CallerPaymentRecoveryRows';

const row = {
  id: '690000000000000000000001',
  customerId: 'caller_1',
  amountPaise: 2000,
  orderId: 'order_1',
  status: 'CREATED',
};
const renderRows = (intents = false) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <CallerPaymentRecoveryRows intents={intents} />
    </QueryClientProvider>,
  );
beforeEach(() => {
  notifyManager.setScheduler((callback) => {
    act(callback);
  });
  vi.clearAllMocks();
  state.owner = 'caller_1';
  state.version = 0;
  state.blur = null;
  state.request.mockResolvedValue({ items: [row], nextCursor: null });
});
afterEach(() => {
  notifyManager.setScheduler((callback) => {
    setTimeout(callback, 0);
  });
});
const intentRow = {
  id: row.id,
  customerId: row.customerId,
  amountPaise: 2000,
  requestId: 'e8108219-55ad-4686-8eb9-220aa468024e',
  status: 'UNCERTAIN',
};
it('recovers only the recorded request with an explicit Caller session and abort signal', async () => {
  state.request.mockResolvedValue({ items: [intentRow], nextCursor: null });
  state.create.mockResolvedValue({
    customerId: row.customerId,
    amount: { amountPaise: 2000, currency: 'INR' },
    providerOrderId: 'order_recovered',
  });
  await renderRows(true);
  await waitFor(() => {
    expect(screen.getByText('Recover request')).toBeTruthy();
  });
  void fireEvent.press(screen.getByText('Recover request'));
  await waitFor(() => {
    expect(state.push).toHaveBeenCalledTimes(1);
  });
  expect(state.create).toHaveBeenCalledWith(
    expect.objectContaining({
      accountId: 'caller_1',
      sessionVersion: 0,
      requestId: intentRow.requestId,
      signal: expect.any(AbortSignal) as unknown,
    }),
  );
  expect(state.push).toHaveBeenCalledWith(
    expect.objectContaining({ params: { providerOrderId: 'order_recovered' } }),
  );
});
it.each([
  { customerId: 'caller_other', amountPaise: 2000 },
  { customerId: 'caller_1', amountPaise: 3000 },
])(
  'keeps a mismatched recovered response out of checkout: %j',
  async ({ customerId, amountPaise }) => {
    state.request.mockResolvedValue({ items: [intentRow], nextCursor: null });
    state.create.mockResolvedValue({
      customerId,
      amount: { amountPaise, currency: 'INR' },
      providerOrderId: 'order_wrong',
    });
    await renderRows(true);
    await waitFor(() => {
      expect(screen.getByText('Recover request')).toBeTruthy();
    });
    void fireEvent.press(screen.getByText('Recover request'));
    await waitFor(() => {
      expect(
        screen.getByText('The recharge response did not match this request.'),
      ).toBeTruthy();
    });
    expect(state.push).not.toHaveBeenCalled();
    expect(state.request).toHaveBeenCalledTimes(1);
  },
);
it.each(['owner', 'version', 'blur'] as const)(
  'rejects an obsolete checkout button after %s changes',
  async (change) => {
    await renderRows();
    await waitFor(() => {
      expect(screen.getByText('Continue checkout')).toBeTruthy();
    });
    if (change === 'owner') state.owner = 'caller_other';
    if (change === 'version') state.version++;
    if (change === 'blur') state.blur?.();
    void fireEvent.press(screen.getByText('Continue checkout'));
    expect(state.push).not.toHaveBeenCalled();
    expect(state.create).not.toHaveBeenCalled();
  },
);
it('ignores a refetch completing after the recovery screen unmounts', async () => {
  let finish!: (value: unknown) => void;
  state.request
    .mockResolvedValueOnce({ items: [intentRow], nextCursor: null })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  state.create.mockResolvedValue({
    customerId: row.customerId,
    amount: { amountPaise: 2000, currency: 'INR' },
    providerOrderId: 'order_late',
  });
  const view = await renderRows(true);
  await waitFor(() => {
    expect(screen.getByText('Recover request')).toBeTruthy();
  });
  void fireEvent.press(screen.getByText('Recover request'));
  await waitFor(() => {
    expect(state.request).toHaveBeenCalledTimes(2);
  });
  await view.unmount();
  await act(async () => {
    finish({ items: [intentRow], nextCursor: null });
    for (let i = 0; i < 10; i++) await Promise.resolve();
  });
  expect(state.push).not.toHaveBeenCalled();
});
it('loads owned database payment rows after a fresh mount and continues the original checkout', async () => {
  await renderRows();
  await waitFor(() => {
    expect(screen.getByText('Continue checkout')).toBeTruthy();
  });
  expect(state.request).toHaveBeenCalledWith(
    expect.objectContaining({
      path: 'payments/orders',
      method: 'GET',
      cache: 'no-store',
    }),
  );
  void fireEvent.press(screen.getByText('Continue checkout'));
  expect(state.push).toHaveBeenCalledWith(
    expect.objectContaining({ params: { providerOrderId: 'order_1' } }),
  );
});
it('rejects another account’s rows and exposes retry instead of rendering them', async () => {
  state.request.mockResolvedValue({
    items: [{ ...row, customerId: 'caller_other' }],
    nextCursor: null,
  });
  await renderRows();
  await waitFor(() => {
    expect(screen.getByText('Payment recovery unavailable')).toBeTruthy();
  });
  expect(() => screen.getByText('Continue checkout')).toThrow();
});
it('pages orders from the original cursor and directs a refunded payment to status only', async () => {
  state.request
    .mockResolvedValueOnce({ items: [row], nextCursor: row.id })
    .mockResolvedValueOnce({
      items: [
        {
          ...row,
          id: '690000000000000000000000',
          orderId: 'order_older',
          status: 'REFUNDED',
        },
      ],
      nextCursor: null,
    });
  await renderRows();
  await waitFor(() => {
    expect(screen.getByText('Load more payments')).toBeTruthy();
  });
  void fireEvent.press(screen.getByText('Load more payments'));
  await waitFor(() => {
    expect(screen.getByText('Refund processed')).toBeTruthy();
  });
  expect(state.request).toHaveBeenLastCalledWith(
    expect.objectContaining({ path: `payments/orders?cursor=${row.id}` }),
  );
  void fireEvent.press(screen.getByText('View payment'));
  expect(state.push).toHaveBeenCalledWith(
    expect.objectContaining({
      params: { providerOrderId: 'order_older', resume: 'check' },
    }),
  );
});
it('never navigates a late intent recovery after account switching or unmount', async () => {
  state.request.mockResolvedValue({
    items: [
      {
        id: row.id,
        customerId: 'caller_1',
        amountPaise: 2000,
        requestId: 'e8108219-55ad-4686-8eb9-220aa468024e',
        status: 'UNCERTAIN',
      },
    ],
    nextCursor: null,
  });
  let finish!: (value: unknown) => void;
  state.create.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const view = await renderRows(true);
  await waitFor(() => {
    expect(screen.getByText('Recover request')).toBeTruthy();
  });
  void fireEvent.press(screen.getByText('Recover request'));
  await waitFor(() => {
    expect(state.create).toHaveBeenCalledTimes(1);
  });
  state.version += 1;
  await view.unmount();
  await act(async () => {
    finish({ providerOrderId: 'order_late' });
    await Promise.resolve();
  });
  expect(state.push).not.toHaveBeenCalled();
});
