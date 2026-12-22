import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  createOrder: vi.fn(),
  getWallet: vi.fn(),
  getWalletTransactions: vi.fn(),
  getWalletTransactionPage: vi.fn(),
  getWalletTransactionDetail: vi.fn(),
  verifyPayment: vi.fn(),
}));

vi.mock('@/features/auth/samvad-auth.api', () => ({
  createSamvadPaymentOrder: api.createOrder,
  getSamvadCallerWallet: api.getWallet,
  getSamvadWalletTransactions: api.getWalletTransactions,
  getSamvadWalletTransactionPage: api.getWalletTransactionPage,
  getSamvadWalletTransactionDetail: api.getWalletTransactionDetail,
  verifySamvadPayment: api.verifyPayment,
}));

vi.mock('@/features/auth/samvad-session.storage', () => ({
  getSamvadSessionVersion: () => 0,
  withSamvadTokenRefresh: async <T>(
    operation: (accessToken: string) => Promise<T>,
  ) => ({ result: await operation('access-token'), tokens: {} }),
}));

import {
  createRazorpayPaymentAdapter,
  loadCallerWallet,
  loadWalletTransactions,
  loadWalletTransactionPage,
  loadWalletTransactionDetail,
} from './finance.adapters';

const amount = { amountPaise: 2_000, currency: 'INR' as const };

describe('Razorpay finance adapter', () => {
  it('preserves owned debt and pending cash separately from available funds', async () => {
    api.getWallet.mockResolvedValue({
      customerId: 'caller_1',
      walletId: 'wallet_1',
      cashBalancePaise: 0,
      promotionalBalancePaise: 1500,
      totalUsablePaise: 0,
      debtBalancePaise: 1000,
      pendingCashRestorationPaise: 0,
      promotionalExpiresAt: null,
    });
    expect(await loadCallerWallet()).toMatchObject({
      balance: { amountPaise: 0, currency: 'INR' },
      debtBalance: { amountPaise: 1000, currency: 'INR' },
      pendingCashRestoration: { amountPaise: 0, currency: 'INR' },
    });
  });
  it.each([
    ['DEBT_REPAYMENT', 'debt-repayment'],
    ['PROMO_RECOVERY', 'promotional-recovery'],
    ['DEBT_TRANSFER_IN', 'debt-transfer-in'],
    ['DEBT_TRANSFER_OUT', 'debt-transfer-out'],
    ['PAYMENT_REVERSAL', 'payment-reversal'],
    ['CASH_RESTORATION', 'cash-restoration'],
    ['CASH_RESTORATION_RELEASE', 'cash-restoration-release'],
  ])(
    'maps %s and strips non-public accounting metadata',
    async (type, mapped) => {
      api.getWalletTransactions.mockResolvedValue([
        {
          type,
          amountPaise: 0,
          transactionId: 'tx_accounting',
          referenceId: 'disp_1',
          referenceType: 'DISPUTE',
          status: 'COMPLETED',
          timestamp: '2026-11-21T00:00:00.000Z',
          metadata: {
            debtBalanceAfterPaise: 1,
            adjustmentAmountPaise: 1000,
            internal: 'hidden',
          },
        },
      ]);
      expect(await loadWalletTransactions()).toEqual([
        expect.objectContaining({
          type: mapped,
          accounting: { debtBalanceAfterPaise: 1, adjustmentAmountPaise: 1000 },
        }),
      ]);
    },
  );
  it('rejects a malformed financial field instead of treating it as zero', async () => {
    api.getWalletTransactions.mockResolvedValue([
      {
        type: 'PAYMENT_REVERSAL',
        amountPaise: 0,
        metadata: { debtBalanceAfterPaise: '1000' },
        transactionId: 'tx_1',
        referenceId: 'disp_1',
        referenceType: 'DISPUTE',
        status: 'COMPLETED',
        timestamp: '2026-11-21T00:00:00.000Z',
      },
    ]);
    await expect(loadWalletTransactions()).rejects.toThrow();
  });
  it('shows closed-account restoration accounting without exposing provider metadata', async () => {
    api.getWalletTransactions.mockResolvedValue([
      {
        type: 'ACCOUNT_CLOSURE_FORFEITURE',
        amountPaise: 0,
        metadata: {
          cashRestorationForfeitedPaise: 1000,
          forfeitedRestorationConsumedPaise: 500,
          providerSecret: 'hidden',
        },
        transactionId: 'tx_closure',
        referenceId: 'order_old',
        referenceType: 'PAYMENT_FINANCIAL_ADJUSTMENT',
        status: 'COMPLETED',
        timestamp: '2026-11-21T00:00:00.000Z',
      },
    ]);
    expect(await loadWalletTransactions()).toEqual([
      expect.objectContaining({
        accounting: {
          cashRestorationForfeitedPaise: 1000,
          forfeitedRestorationConsumedPaise: 500,
        },
      }),
    ]);
  });
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it.each([null, undefined, 42, { description: { invalid: true } }])(
    'handles an unexpected native checkout rejection without exposing an internal error: %p',
    async (error) => {
      const adapter = createRazorpayPaymentAdapter({
        loadCheckout: () =>
          Promise.resolve({
            default: { open: vi.fn().mockRejectedValue(error) },
          }),
      });
      await expect(
        adapter.openCheckout({
          amount,
          checkoutKeyId: 'rzp_test_public',
          method: 'upi',
          providerOrderId: 'order_1',
        }),
      ).rejects.toThrow(
        'Secure checkout could not be opened. Please try again.',
      );
    },
  );

  it('loads the authenticated wallet and maps promotional ledger entries', async () => {
    api.getWallet.mockResolvedValue({
      cashBalancePaise: 0,
      customerId: 'caller_1',
      promotionalBalancePaise: 1_500,
      promotionalExpiresAt: '2026-12-11T00:00:00.000Z',
      totalUsablePaise: 1_500,
      walletId: 'wallet_1',
    });
    api.getWalletTransactions.mockResolvedValue([
      {
        amountPaise: 1_500,
        metadata: { purpose: 'CALLER_WELCOME_BONUS' },
        referenceId: 'CALLER_WELCOME_BONUS',
        referenceType: 'PROMO',
        status: 'COMPLETED',
        timestamp: '2026-11-11T00:00:00.000Z',
        transactionId: 'tx_1',
        type: 'PROMO_CREDIT',
      },
    ]);

    await expect(loadCallerWallet()).resolves.toMatchObject({
      balance: { amountPaise: 1_500, currency: 'INR' },
      customerId: 'caller_1',
      id: 'wallet_1',
    });
    await expect(loadWalletTransactions()).resolves.toEqual([
      expect.objectContaining({
        amount: { amountPaise: 1_500, currency: 'INR' },
        status: 'posted',
        type: 'promotional-credit',
      }),
    ]);
    expect(api.getWallet).toHaveBeenCalledWith('access-token');
  });

  it('maps a negative recharge refund as a separate debit instead of another cash credit', async () => {
    api.getWalletTransactions.mockResolvedValue([
      {
        amountPaise: -2000,
        metadata: {},
        referenceId: 'order_1',
        referenceType: 'PAYMENT',
        status: 'COMPLETED',
        timestamp: '2026-11-21T00:00:00.000Z',
        transactionId: 'tx_refund',
        type: 'RECHARGE_REFUND',
      },
    ]);
    await expect(loadWalletTransactions()).resolves.toEqual([
      expect.objectContaining({
        amount: { amountPaise: 2000, currency: 'INR' },
        referenceId: 'order_1',
        type: 'recharge-refund',
      }),
    ]);
  });
  it('maps paged history and direct details without inventing ledger data', async () => {
    const record = {
      amountPaise: -500,
      metadata: {},
      referenceId: 'call_1',
      referenceType: 'CALL',
      status: 'COMPLETED',
      timestamp: '2026-11-11T00:00:00.000Z',
      transactionId: 'tx_old',
      type: 'CALL_DEBIT',
    };
    api.getWalletTransactionPage.mockResolvedValue({
      items: [record],
      nextCursor: 'cursor_1',
    });
    api.getWalletTransactionDetail.mockResolvedValue(record);
    const signal = new AbortController().signal;
    await expect(
      loadWalletTransactionPage('cursor_0', signal),
    ).resolves.toEqual({
      items: [
        expect.objectContaining({
          id: 'tx_old',
          type: 'call-debit',
          amount: { amountPaise: 500, currency: 'INR' },
        }),
      ],
      nextCursor: 'cursor_1',
    });
    await expect(
      loadWalletTransactionDetail('tx_old', signal),
    ).resolves.toMatchObject({ id: 'tx_old' });
    expect(api.getWalletTransactionPage).toHaveBeenCalledWith(
      'access-token',
      'cursor_0',
      signal,
    );
    expect(api.getWalletTransactionDetail).toHaveBeenCalledWith(
      'access-token',
      'tx_old',
      signal,
    );
    api.getWalletTransactionDetail.mockResolvedValue({
      ...record,
      type: 'ACCOUNT_CLOSURE_FORFEITURE',
    });
    await expect(
      loadWalletTransactionDetail('tx_closed', signal),
    ).resolves.toMatchObject({
      type: 'account-closure-debit',
    });
  });

  it('creates a server order and opens native checkout with paise', async () => {
    api.createOrder.mockResolvedValue({
      amountInr: 20,
      amountPaise: 2_000,
      currency: 'INR',
      customerId: 'caller_1',
      orderId: 'order_1',
      paymentProvider: 'RAZORPAY',
      razorpayKeyId: 'rzp_test_public',
      status: 'CREATED',
    });
    const open = vi.fn().mockResolvedValue({
      razorpay_order_id: 'order_1',
      razorpay_payment_id: 'pay_1',
      razorpay_signature: 'signed_callback',
    });
    const adapter = createRazorpayPaymentAdapter({
      loadCheckout: () => Promise.resolve({ default: { open } }),
    });

    const payment = await adapter.createOrder({ amount, method: 'upi' });
    const outcome = await adapter.openCheckout({
      amount,
      checkoutKeyId: payment.checkoutKeyId,
      customerPhoneNumber: '+919876543210',
      method: 'upi',
      providerOrderId: payment.providerOrderId,
    });

    expect(api.createOrder).toHaveBeenCalledWith(
      'access-token',
      20,
      undefined,
      expect.any(AbortSignal),
    );
    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 2_000,
        currency: 'INR',
        key: 'rzp_test_public',
        order_id: 'order_1',
        prefill: { contact: '+919876543210' },
      }),
    );
    expect(outcome).toEqual({
      callback: {
        orderId: 'order_1',
        paymentId: 'pay_1',
        signature: 'signed_callback',
      },
      kind: 'submitted',
    });
  });

  it.each([
    ['CAPTURED', 'success', null],
    ['REFUND_PENDING', 'refund-pending', 'CUSTOMER_REQUEST'],
    ['REFUNDED', 'refunded', 'CUSTOMER_REQUEST'],
  ])(
    'verifies the signed checkout tuple and preserves %s refund context',
    async (backendStatus, status, refundReason) => {
      api.verifyPayment.mockResolvedValue({
        amountInr: 20,
        amountPaise: 2_000,
        currency: 'INR',
        customerId: 'caller_1',
        orderId: 'order_1',
        paymentId: 'pay_1',
        paymentProvider: 'RAZORPAY',
        status: backendStatus,
        success: backendStatus === 'CAPTURED',
        refundReason,
      });
      const adapter = createRazorpayPaymentAdapter();

      await expect(
        adapter.verifyPayment({
          orderId: 'order_1',
          paymentId: 'pay_1',
          signature: 'signed_callback',
        }),
      ).resolves.toMatchObject({
        id: 'pay_1',
        providerOrderId: 'order_1',
        status,
        refundReason,
      });
      expect(api.verifyPayment).toHaveBeenCalledWith(
        'access-token',
        {
          orderId: 'order_1',
          paymentId: 'pay_1',
          signature: 'signed_callback',
        },
        expect.any(AbortSignal),
      );
    },
  );

  it('treats provider cancellation as non-success without verification data', async () => {
    const adapter = createRazorpayPaymentAdapter({
      loadCheckout: () =>
        Promise.resolve({
          default: {
            open: vi.fn().mockRejectedValue({
              code: 0,
              description: 'Payment cancelled by user',
            }),
          },
        }),
    });

    await expect(
      adapter.openCheckout({
        amount,
        checkoutKeyId: 'rzp_test_public',
        method: 'upi',
        providerOrderId: 'order_1',
      }),
    ).resolves.toMatchObject({ kind: 'cancelled' });
  });
});
