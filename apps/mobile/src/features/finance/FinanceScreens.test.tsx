vi.mock('./CallerPaymentRecoveryRows', () => ({
  CallerPaymentRecoveryRows: () => null,
}));
import React, { act } from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { appRoutes } from '@/navigation/routes';

const { authState, financeAdapter, haptics, paramsState, queryClient, router } =
  vi.hoisted(() => ({
    authState: ((): {
      phoneNumber: string;
      role: string | null;
      sessionId: string | null;
    } => ({
      phoneNumber: '+919876543210',
      role: 'customer',
      sessionId: 'caller_1',
    }))(),
    financeAdapter: {
      getOrder: vi.fn(),
      checkOrder: vi.fn(),
      createOrder: vi.fn(),
      openCheckout: vi.fn(),
      verifyPayment: vi.fn(),
    },
    haptics: {
      callAccepted: vi.fn(),
      lightImpact: vi.fn(),
      lowBalance: vi.fn(),
      mediumConfirm: vi.fn(),
      paymentResult: vi.fn(),
      rankUp: vi.fn(),
      reject: vi.fn(),
      selection: vi.fn(),
      success: vi.fn(),
      videoUnlocked: vi.fn(),
      warning: vi.fn(),
    },
    paramsState: {
      current: {
        amountPaise: '2000',
        initialScreen: undefined as string | undefined,
        method: 'upi',
        origin: 'call',
        paymentId: 'order_2',
        providerOrderId: 'order_2',
        razorpayKeyId: 'rzp_test_public',
        returnTo: '/call/video',
        transactionId: undefined as string | undefined,
      } satisfies Record<string, string | undefined>,
    },
    queryClient: {},
    router: {
      push: vi.fn(),
      replace: vi.fn(),
    },
  }));

vi.mock('expo-router', () => ({
  useLocalSearchParams: () => paramsState.current,
  useRouter: () => router,
  useFocusEffect: (effect: () => (() => void) | undefined) => {
    React.useEffect(effect, [effect]);
  },
}));

vi.mock('expo-linear-gradient', () => ({
  LinearGradient: (props: Record<string, unknown>) =>
    React.createElement('LinearGradient', props),
}));

vi.mock('lucide-react-native', () => {
  const icon = (name: string) => (props: Record<string, unknown>) =>
    React.createElement('Icon', { ...props, name });

  return {
    AlertCircle: icon('AlertCircle'),
    ArrowLeft: icon('ArrowLeft'),
    Bell: icon('Bell'),
    CheckCircle2: icon('CheckCircle2'),
    CreditCard: icon('CreditCard'),
    Gift: icon('Gift'),
    History: icon('History'),
    RefreshCw: icon('RefreshCw'),
    ShieldCheck: icon('ShieldCheck'),
    TimerReset: icon('TimerReset'),
    Wallet: icon('Wallet'),
    XCircle: icon('XCircle'),
  };
});

vi.mock('@tanstack/react-query', async () => {
  const actual = await vi.importActual('@tanstack/react-query');

  return {
    ...actual,
    useQueryClient: () => queryClient,
  };
});

vi.mock('@/components/animations/LottieIllustration', () => ({
  LottieIllustration: (props: Record<string, unknown>) =>
    React.createElement('View', props),
}));

vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => haptics,
  useReducedMotionEnabled: () => false,
}));

vi.mock('@/config/runtime', async () => {
  const actual = await vi.importActual<{
    mobileRuntimeConfig: Record<string, unknown>;
  }>('@/config/runtime');
  return {
    mobileRuntimeConfig: {
      ...actual.mobileRuntimeConfig,
      providerMode: 'live',
    },
  };
});

vi.mock('@/data/query-client', () => ({
  invalidateDomainQueries: vi.fn(() => Promise.resolve()),
}));

vi.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign(
    (selector: (state: typeof authState) => unknown) => selector(authState),
    { getState: () => authState },
  ),
}));

vi.mock('../data/mobileDataHooks', () => ({
  useTransactionsQuery: vi.fn(),
  useWalletTransactionHistoryQuery: vi.fn(),
  useWalletTransactionDetailQuery: vi.fn(),
  useWalletQuery: vi.fn(),
}));

vi.mock('./finance.adapters', () => ({
  financePaymentAdapter: financeAdapter,
}));
vi.mock('./RechargeRefundRequestCard', () => ({
  RechargeRefundRequestCard: ({ orderId }: { orderId: string }) =>
    React.createElement(
      'Text',
      { testID: 'transaction-refund-controls' },
      orderId,
    ),
}));

import {
  useTransactionsQuery,
  useWalletTransactionDetailQuery,
  useWalletTransactionHistoryQuery,
  useWalletQuery,
} from '../data/mobileDataHooks';
import {
  AddMoneyScreen,
  PaymentProcessingScreen,
  TransactionDetailScreen,
} from './FinanceScreens';

describe('payment processing screen', () => {
  it('explains debt repayment and actual wallet cash without opening another checkout', async () => {
    financeAdapter.getOrder.mockResolvedValue({
      amount: { amountPaise: 2000, currency: 'INR' },
      customerId: 'caller_1',
      id: 'pay_2',
      providerOrderId: 'order_2',
      status: 'success',
      checkoutKeyId: 'rzp_test_public',
      nextCheckAtIso: null,
      debtRepaidPaise: 1000,
      walletCreditedPaise: 1000,
    });
    await render(<PaymentProcessingScreen />);
    expect(
      await screen.findByText(
        '₹10.00 repaid chargeback debt. ₹10.00 was added to wallet cash. Promotional credit was not used for repayment.',
      ),
    ).toBeTruthy();
    expect(financeAdapter.openCheckout).not.toHaveBeenCalled();
  });
  it.each(['refund-pending', 'refunded'])(
    'explains %s for a voluntary cash refund without claiming the recharge was never credited',
    async (status) => {
      financeAdapter.getOrder.mockResolvedValue({
        amount: { amountPaise: 2000, currency: 'INR' },
        customerId: 'caller_1',
        id: 'pay_2',
        providerOrderId: 'order_2',
        status,
        refundReason: 'CUSTOMER_REQUEST',
        checkoutKeyId: 'rzp_test_public',
        nextCheckAtIso: null,
      });
      await render(<PaymentProcessingScreen />);
      await waitFor(() => {
        expect(screen.getByTestId(`payment-${status}-screen`)).toBeTruthy();
      });
      expect(
        screen.getByText(
          status === 'refund-pending'
            ? 'Your full recharge refund was approved. The cash was removed from your wallet and the refund is pending.'
            : 'The payment provider processed your full recharge refund. The cash was removed from your wallet. Bank posting times may vary.',
        ),
      ).toBeTruthy();
      expect(financeAdapter.openCheckout).not.toHaveBeenCalled();
      expect(haptics.paymentResult).not.toHaveBeenCalledWith('success');
    },
  );
  it.each(['refund-pending', 'refunded'])(
    'shows %s without reopening checkout or reporting wallet success',
    async (status) => {
      financeAdapter.getOrder.mockResolvedValue({
        amount: { amountPaise: 2000, currency: 'INR' },
        customerId: 'caller_1',
        id: 'pay_2',
        providerOrderId: 'order_2',
        status,
        checkoutKeyId: 'rzp_test_public',
        nextCheckAtIso: null,
      });
      await render(<PaymentProcessingScreen />);
      await waitFor(() => {
        expect(screen.getByTestId(`payment-${status}-screen`)).toBeTruthy();
      });
      expect(financeAdapter.openCheckout).not.toHaveBeenCalled();
      expect(financeAdapter.verifyPayment).not.toHaveBeenCalled();
      expect(haptics.paymentResult).not.toHaveBeenCalledWith('success');
      expect(() => screen.getByText('Payment successful')).toThrow();
    },
  );
  beforeEach(() => {
    authState.role = 'customer';
    authState.sessionId = 'caller_1';
    router.replace.mockReset();
    haptics.paymentResult.mockReset();
    financeAdapter.openCheckout.mockReset();
    financeAdapter.verifyPayment.mockReset();
    financeAdapter.getOrder.mockReset().mockResolvedValue({
      amount: { amountPaise: 2000, currency: 'INR' },
      checkoutKeyId: 'rzp_test_public',
      customerId: 'caller_1',
      providerOrderId: 'order_2',
      id: 'order_2',
      status: 'pending',
      nextCheckAtIso: null,
    });
    financeAdapter.checkOrder.mockReset();
  });

  afterEach(() => {
    paramsState.current = {
      amountPaise: '2000',
      initialScreen: undefined,
      method: 'upi',
      origin: 'call',
      paymentId: 'order_2',
      providerOrderId: 'order_2',
      razorpayKeyId: 'rzp_test_public',
      returnTo: '/call/video',
      transactionId: undefined,
    };
  });

  it('verifies signed checkout once and returns to the active call', async () => {
    financeAdapter.openCheckout.mockResolvedValue({
      callback: {
        orderId: 'order_2',
        paymentId: 'pay_2',
        signature: 'signed_callback',
      },
      kind: 'submitted',
    });
    financeAdapter.verifyPayment.mockResolvedValue({
      amount: { amountPaise: 2_000, currency: 'INR' },
      customerId: 'caller_1',
      id: 'pay_2',
      providerOrderId: 'order_2',
      status: 'success',
    });

    await render(<PaymentProcessingScreen />);

    await waitFor(() => {
      expect(screen.getByTestId('payment-success-screen')).toBeTruthy();
    });
    expect(financeAdapter.openCheckout).toHaveBeenCalledWith({
      amount: { amountPaise: 2_000, currency: 'INR' },
      checkoutKeyId: 'rzp_test_public',
      customerPhoneNumber: '+919876543210',
      method: 'upi',
      providerOrderId: 'order_2',
    });
    expect(financeAdapter.verifyPayment).toHaveBeenCalledTimes(1);
    expect(financeAdapter.verifyPayment).toHaveBeenCalledWith(
      {
        orderId: 'order_2',
        paymentId: 'pay_2',
        signature: 'signed_callback',
      },
      expect.objectContaining({
        signal: expect.any(AbortSignal) as unknown,
        sessionVersion: expect.any(Number) as unknown,
      }),
    );
    expect(haptics.paymentResult).toHaveBeenCalledWith('success');

    void fireEvent.press(screen.getByTestId('payment-result-primary-action'));
    expect(router.replace).toHaveBeenCalledWith(appRoutes.callVideo.path);
  });

  it('does not verify a cancelled checkout', async () => {
    financeAdapter.openCheckout.mockResolvedValue({
      kind: 'cancelled',
      message: 'Payment cancelled',
    });

    await render(<PaymentProcessingScreen />);

    await waitFor(() => {
      expect(screen.getByTestId('payment-cancelled-screen')).toBeTruthy();
    });
    expect(financeAdapter.verifyPayment).not.toHaveBeenCalled();
    expect(haptics.paymentResult).toHaveBeenCalledWith('failure');
  });

  it('shows an already credited order without opening checkout again', async () => {
    financeAdapter.getOrder.mockResolvedValue({
      amount: { amountPaise: 2000, currency: 'INR' },
      customerId: 'caller_1',
      providerOrderId: 'order_2',
      id: 'pay_2',
      status: 'success',
      checkoutKeyId: 'rzp_test_public',
      nextCheckAtIso: null,
    });
    const view = await render(<PaymentProcessingScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('payment-success-screen')).toBeTruthy();
    });
    expect(financeAdapter.openCheckout).not.toHaveBeenCalled();
    expect(financeAdapter.verifyPayment).not.toHaveBeenCalled();
    await view.unmount();
  });

  it('opens only the server-recorded amount and key instead of trusting payment link values', async () => {
    paramsState.current.amountPaise = '999999';
    paramsState.current.razorpayKeyId = 'untrusted-route-key';
    financeAdapter.openCheckout.mockResolvedValue({ kind: 'cancelled' });
    const view = await render(<PaymentProcessingScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('payment-cancelled-screen')).toBeTruthy();
    });
    expect(financeAdapter.openCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: { amountPaise: 2000, currency: 'INR' },
        checkoutKeyId: 'rzp_test_public',
      }),
    );
    await view.unmount();
  });

  it('keeps failed status reads pending and never opens an unverified order', async () => {
    financeAdapter.getOrder.mockRejectedValue(new Error('Offline'));
    const view = await render(<PaymentProcessingScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('payment-pending-screen')).toBeTruthy();
    });
    expect(screen.getByText('Check status')).toBeTruthy();
    expect(financeAdapter.openCheckout).not.toHaveBeenCalled();
    expect(financeAdapter.verifyPayment).not.toHaveBeenCalled();
    await view.unmount();
  });

  it('waits for an existing server check instead of reopening checkout', async () => {
    financeAdapter.getOrder.mockResolvedValue({
      amount: { amountPaise: 2000, currency: 'INR' },
      checkoutKeyId: 'rzp_test_public',
      customerId: 'caller_1',
      providerOrderId: 'order_2',
      id: 'order_2',
      status: 'pending',
      nextCheckAtIso: new Date(Date.now() + 30_000).toISOString(),
    });
    const view = await render(<PaymentProcessingScreen />);
    await waitFor(() => {
      expect(screen.getByText('Check again shortly')).toBeTruthy();
    });
    expect(financeAdapter.openCheckout).not.toHaveBeenCalled();
    expect(financeAdapter.verifyPayment).not.toHaveBeenCalled();
    await view.unmount();
  });

  it('checks the original order after verification fails without creating or opening another checkout', async () => {
    financeAdapter.openCheckout.mockResolvedValue({
      kind: 'submitted',
      callback: {
        orderId: 'order_2',
        paymentId: 'pay_2',
        signature: 'signed_callback',
      },
    });
    financeAdapter.verifyPayment.mockRejectedValue(
      new Error('Confirmation response lost'),
    );
    financeAdapter.checkOrder.mockResolvedValue({
      amount: { amountPaise: 2000, currency: 'INR' },
      customerId: 'caller_1',
      providerOrderId: 'order_2',
      id: 'pay_2',
      status: 'success',
      nextCheckAtIso: null,
    });
    const view = await render(<PaymentProcessingScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('payment-pending-screen')).toBeTruthy();
    });
    void fireEvent.press(screen.getByTestId('payment-result-primary-action'));
    await waitFor(() => {
      expect(screen.getByTestId('payment-success-screen')).toBeTruthy();
    });
    expect(financeAdapter.checkOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'order_2',
        signal: expect.any(AbortSignal) as unknown,
      }),
    );
    expect(financeAdapter.openCheckout).toHaveBeenCalledTimes(1);
    expect(financeAdapter.verifyPayment).toHaveBeenCalledTimes(1);
    expect(financeAdapter.createOrder).not.toHaveBeenCalled();
    await view.unmount();
  });

  it('honors the server cooldown and keeps a pending check honest', async () => {
    financeAdapter.openCheckout.mockResolvedValue({ kind: 'cancelled' });
    financeAdapter.checkOrder.mockResolvedValue({
      amount: { amountPaise: 2000, currency: 'INR' },
      customerId: 'caller_1',
      providerOrderId: 'order_2',
      id: 'order_2',
      status: 'pending',
      nextCheckAtIso: new Date(Date.now() + 30_000).toISOString(),
    });
    const view = await render(<PaymentProcessingScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('payment-cancelled-screen')).toBeTruthy();
    });
    void fireEvent.press(screen.getByTestId('payment-result-primary-action'));
    await waitFor(() => {
      expect(screen.getByText('Check again shortly')).toBeTruthy();
    });
    expect(
      screen.getByTestId('payment-result-primary-action').props.disabled,
    ).toBe(true);
    expect(haptics.paymentResult).not.toHaveBeenCalledWith('success');
    await view.unmount();
  });
  it('does not show success for a verification response belonging to another Caller', async () => {
    financeAdapter.openCheckout.mockResolvedValue({
      kind: 'submitted',
      callback: {
        orderId: 'order_2',
        paymentId: 'pay_2',
        signature: 'signed_callback',
      },
    });
    financeAdapter.verifyPayment.mockResolvedValue({
      amount: { amountPaise: 2000, currency: 'INR' },
      customerId: 'caller_2',
      providerOrderId: 'order_2',
      id: 'pay_2',
      status: 'success',
    });
    const view = await render(<PaymentProcessingScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('payment-pending-screen')).toBeTruthy();
    });
    expect(haptics.paymentResult).not.toHaveBeenCalledWith('success');
    await view.unmount();
  });

  it('does not submit a checkout callback after leaving the screen', async () => {
    let release!: (value: unknown) => void;
    financeAdapter.openCheckout.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const view = await render(<PaymentProcessingScreen />);
    await waitFor(() => {
      expect(financeAdapter.openCheckout).toHaveBeenCalledTimes(1);
    });
    await view.unmount();
    await act(async () => {
      await Promise.resolve();
      release({
        kind: 'submitted',
        callback: {
          orderId: 'order_2',
          paymentId: 'pay_2',
          signature: 'signed_callback',
        },
      });
    });
    expect(financeAdapter.verifyPayment).not.toHaveBeenCalled();
    expect(haptics.paymentResult).not.toHaveBeenCalled();
  });

  it('rejects an old checkout callback after the Caller account changes', async () => {
    let release!: (value: unknown) => void;
    financeAdapter.openCheckout
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      )
      .mockResolvedValue({ kind: 'cancelled' });
    financeAdapter.getOrder
      .mockResolvedValueOnce({
        amount: { amountPaise: 2000, currency: 'INR' },
        checkoutKeyId: 'rzp_test_public',
        customerId: 'caller_1',
        providerOrderId: 'order_2',
        id: 'order_2',
        status: 'pending',
        nextCheckAtIso: null,
      })
      .mockRejectedValue(new Error('Order not found'));
    function Harness() {
      const [epoch, setEpoch] = React.useState(0);
      return React.createElement(
        'View',
        {
          testID: 'switch-payment-account',
          onPress: () => {
            authState.sessionId = 'caller_2';
            setEpoch(epoch + 1);
          },
        },
        <PaymentProcessingScreen />,
      );
    }
    const view = await render(<Harness />);
    await waitFor(() => {
      expect(financeAdapter.openCheckout).toHaveBeenCalledTimes(1);
    });
    void fireEvent.press(screen.getByTestId('switch-payment-account'));
    await waitFor(() => {
      expect(screen.getByTestId('payment-pending-screen')).toBeTruthy();
    });
    act(() => {
      release({
        kind: 'submitted',
        callback: {
          orderId: 'order_2',
          paymentId: 'pay_2',
          signature: 'signed_callback',
        },
      });
    });
    await Promise.resolve();
    expect(financeAdapter.verifyPayment).not.toHaveBeenCalled();
    expect(haptics.paymentResult).not.toHaveBeenCalledWith('success');
    await view.unmount();
  });
});

describe('caller wallet transaction archive', () => {
  it('shows chargeback debt to the paise while keeping recharge available for repayment', async () => {
    vi.mocked(useWalletQuery).mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        id: 'wallet_1',
        customerId: 'caller_1',
        balance: { amountPaise: 0, currency: 'INR' },
        debtBalance: { amountPaise: 1, currency: 'INR' },
      },
    } as ReturnType<typeof useWalletQuery>);
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <AddMoneyScreen />
      </QueryClientProvider>,
    );
    expect(screen.getByText('Calls paused: chargeback debt')).toBeTruthy();
    expect(
      screen.getByText(
        '₹0.01 remains to be repaid. Cash recharges repay this debt first; only the remainder becomes available cash. Promotional credit cannot repay debt.',
      ),
    ).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId('start-payment').props.disabled).toBe(false);
    });
  });
  it('shows pending restoration separately without adding it to spendable balance', async () => {
    vi.mocked(useWalletQuery).mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        id: 'wallet_1',
        customerId: 'caller_1',
        balance: { amountPaise: 1_000_000, currency: 'INR' },
        pendingCashRestoration: { amountPaise: 1, currency: 'INR' },
      },
    } as ReturnType<typeof useWalletQuery>);
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <AddMoneyScreen />
      </QueryClientProvider>,
    );
    expect(screen.getByText('Pending cash restoration')).toBeTruthy();
    expect(
      screen.getByText(
        '₹0.01 is owed to your wallet and will become available as cash capacity opens. It is separate from your available balance.',
      ),
    ).toBeTruthy();
  });
  it('shows a debt-only reversal with the real adjustment and resulting debt', async () => {
    paramsState.current.transactionId = 'tx_accounting';
    vi.mocked(useWalletTransactionDetailQuery).mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        ...entry,
        id: 'tx_accounting',
        type: 'payment-reversal',
        amount: { amountPaise: 0, currency: 'INR' },
        accounting: {
          adjustmentAmountPaise: 1000,
          debtBalanceBeforePaise: 100,
          debtBalanceAfterPaise: 1100,
        },
      },
    } as ReturnType<typeof useWalletTransactionDetailQuery>);
    await render(<TransactionDetailScreen />);
    expect(screen.getByText('Payment reversal')).toBeTruthy();
    expect(screen.getByText('Financial adjustment')).toBeTruthy();
    expect(screen.getByText('Debt after this transaction')).toBeTruthy();
    expect(screen.getByText('₹10.00')).toBeTruthy();
    expect(screen.getByText('₹11.00')).toBeTruthy();
    expect(() => screen.getByTestId('transaction-refund-controls')).toThrow();
  });
  it('explains restoration forfeiture and reuse without presenting a cash debit', async () => {
    paramsState.current.transactionId = 'tx_closure';
    vi.mocked(useWalletTransactionDetailQuery).mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        ...entry,
        id: 'tx_closure',
        type: 'account-closure-debit',
        amount: { amountPaise: 0, currency: 'INR' },
        accounting: {
          cashRestorationForfeitedPaise: 1000,
          forfeitedRestorationConsumedPaise: 500,
        },
      },
    } as ReturnType<typeof useWalletTransactionDetailQuery>);
    await render(<TransactionDetailScreen />);
    expect(
      screen.getByText('Restoration forfeited after account closure'),
    ).toBeTruthy();
    expect(
      screen.getByText('Covered by previously forfeited restoration'),
    ).toBeTruthy();
    expect(screen.getByText('₹10.00')).toBeTruthy();
    expect(screen.getByText('₹5.00')).toBeTruthy();
  });
  const entry = {
    amount: { amountPaise: 500, currency: 'INR' as const },
    id: 'tx_old',
    occurredAtIso: '2026-11-11T00:00:00.000Z',
    referenceId: 'call_1',
    status: 'posted' as const,
    type: 'call-debit' as const,
  };

  beforeEach(() => {
    authState.role = 'customer';
    authState.sessionId = 'caller_1';
    router.push.mockReset();
    router.replace.mockReset();
    vi.mocked(useTransactionsQuery).mockReturnValue({
      data: [],
      isPending: false,
    } as unknown as ReturnType<typeof useTransactionsQuery>);
    vi.mocked(useWalletQuery).mockReturnValue({
      isPending: false,
      data: { balance: { amountPaise: 2000, currency: 'INR' } },
    } as ReturnType<typeof useWalletQuery>);
  });

  afterEach(() => {
    paramsState.current = {
      amountPaise: '2000',
      initialScreen: undefined,
      method: 'upi',
      origin: 'call',
      paymentId: 'order_2',
      providerOrderId: 'order_2',
      razorpayKeyId: 'rzp_test_public',
      returnTo: '/call/video',
      transactionId: undefined,
    };
  });

  it('loads more real ledger rows and opens an older transaction', async () => {
    paramsState.current.initialScreen = 'transactions';
    const fetchNextPage = vi.fn();
    vi.mocked(useWalletTransactionHistoryQuery).mockReturnValue({
      data: {
        pages: [{ items: [entry], nextCursor: '690000000000000000000001' }],
      },
      isPending: false,
      isError: false,
      hasNextPage: true,
      isFetchNextPageError: false,
      isFetchingNextPage: false,
      fetchNextPage,
    } as unknown as ReturnType<typeof useWalletTransactionHistoryQuery>);
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <AddMoneyScreen />
      </QueryClientProvider>,
    );
    expect(screen.getByTestId('transaction-tx_old')).toBeTruthy();
    void fireEvent.press(screen.getByTestId('load-more-transactions'));
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
    void fireEvent.press(screen.getByTestId('transaction-tx_old'));
    expect(router.push).toHaveBeenCalledWith(expect.stringContaining('tx_old'));
    expect(useTransactionsQuery).toHaveBeenCalledWith(false);
  });

  it('loads a linked transaction directly instead of depending on the latest ledger page', async () => {
    paramsState.current.transactionId = 'tx_old';
    vi.mocked(useWalletTransactionDetailQuery).mockReturnValue({
      data: entry,
      isPending: false,
      isError: false,
    } as ReturnType<typeof useWalletTransactionDetailQuery>);
    await render(<TransactionDetailScreen />);
    expect(screen.getByText('tx_old')).toBeTruthy();
    expect(useWalletTransactionDetailQuery).toHaveBeenCalledWith('tx_old');
    expect(useTransactionsQuery).toHaveBeenCalledWith(false);
    expect(() => screen.getByTestId('transaction-refund-controls')).toThrow();
  });

  it.each(['wallet-credit', 'recharge-refund'] as const)(
    'connects an owned %s transaction to its original refund request',
    async (type) => {
      paramsState.current.transactionId = 'tx_recharge';
      vi.mocked(useWalletTransactionDetailQuery).mockReturnValue({
        data: { ...entry, type, referenceId: 'order_1' },
        isPending: false,
        isError: false,
      } as ReturnType<typeof useWalletTransactionDetailQuery>);
      await render(<TransactionDetailScreen />);
      expect(screen.getByTestId('transaction-refund-controls')).toBeTruthy();
    },
  );

  it('keeps loaded transactions visible when the next page fails', async () => {
    paramsState.current.initialScreen = 'transactions';
    vi.mocked(useWalletTransactionHistoryQuery).mockReturnValue({
      data: {
        pages: [{ items: [entry], nextCursor: '690000000000000000000001' }],
      },
      error: new Error('Offline'),
      isPending: false,
      isError: true,
      hasNextPage: true,
      isFetchNextPageError: true,
      fetchNextPage: vi.fn(),
    } as unknown as ReturnType<typeof useWalletTransactionHistoryQuery>);
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <AddMoneyScreen />
      </QueryClientProvider>,
    );
    expect(screen.getByTestId('transaction-tx_old')).toBeTruthy();
    expect(screen.getByText('Could not load more transactions')).toBeTruthy();
  });

  it('does not show an old transaction after the Caller signs out', async () => {
    authState.role = null;
    authState.sessionId = null;
    paramsState.current.transactionId = 'tx_old';
    vi.mocked(useWalletTransactionDetailQuery).mockReturnValue({
      isPending: true,
      isError: false,
    } as ReturnType<typeof useWalletTransactionDetailQuery>);
    await render(<TransactionDetailScreen />);
    expect(screen.getByText('Caller sign-in required')).toBeTruthy();
    expect(() => screen.getByText('tx_old')).toThrow();
  });

  it('shows a stable missing state for an empty transaction link', async () => {
    paramsState.current.transactionId = undefined;
    vi.mocked(useWalletTransactionDetailQuery).mockReturnValue({
      isPending: true,
      isError: false,
    } as ReturnType<typeof useWalletTransactionDetailQuery>);
    await render(<TransactionDetailScreen />);
    expect(screen.getByText('Transaction not found')).toBeTruthy();
  });
});
