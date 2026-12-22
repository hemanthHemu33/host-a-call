import {
  createApiError,
  FrontendApiError,
  type Money,
  type Payment,
  type Transaction,
  type Wallet,
} from '@connecto/domain';

import {
  createSamvadPaymentOrder,
  getSamvadCallerWallet,
  getSamvadWalletTransactions,
  getSamvadWalletTransactionPage,
  getSamvadWalletTransactionDetail,
  SamvadApiError,
  type SamvadCallerWallet,
  type SamvadWalletTransaction,
} from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';

import type { PaymentMethod } from './finance.models';
import { walletAccountingDetailsSchema } from './finance.models';
import {
  getCallerPaymentOrder,
  reconcileCallerPaymentOrder,
  verifyCallerPayment,
  paymentRequest,
  type CallerPaymentOrder,
  type PaymentRequestContext,
} from './caller-payment.api';

type RazorpayCheckoutSuccess = {
  razorpay_order_id?: string;
  razorpay_payment_id: string;
  razorpay_signature?: string;
};

type RazorpayCheckoutError = {
  code?: number;
  description?: string;
};

type RazorpayCheckoutModule = {
  default: {
    open(options: Record<string, unknown>): Promise<RazorpayCheckoutSuccess>;
  };
};

type CreatedPaymentOrder = Payment & {
  checkoutKeyId: string;
};
type RecordedPaymentOrder = CreatedPaymentOrder & {
  nextCheckAtIso: string | null;
};
const recordedPayment = (value: CallerPaymentOrder): RecordedPaymentOrder => {
  if (value.status === 'CAPTURED_FORFEITED')
    throw new SamvadApiError(
      'This account was closed. The payment was not added to an active wallet.',
      409,
    );
  return {
    amount: { amountPaise: value.amountPaise, currency: value.currency },
    customerId: value.customerId,
    id: value.paymentId ?? value.orderId,
    providerOrderId: value.orderId,
    status:
      value.status === 'REFUND_PENDING'
        ? 'refund-pending'
        : value.status === 'REFUNDED'
          ? 'refunded'
          : value.status === 'CAPTURED'
            ? 'success'
            : value.status === 'FAILED'
              ? 'failure'
              : 'pending',
    checkoutKeyId: value.razorpayKeyId,
    nextCheckAtIso: value.nextCheckAtIso,
    refundReason: value.refundReason,
    walletCreditedPaise: value.walletCreditedPaise,
    debtRepaidPaise: value.debtRepaidPaise,
  };
};

type CheckoutCallback = {
  orderId: string;
  paymentId: string;
  signature: string;
};

type CheckoutOutcome =
  | { callback: CheckoutCallback; kind: 'submitted' }
  | { kind: 'cancelled'; message: string }
  | { kind: 'timeout'; message: string };

export interface PaymentAdapter {
  getOrder(
    input: PaymentRequestContext & { orderId: string },
  ): Promise<RecordedPaymentOrder>;
  checkOrder(
    input: PaymentRequestContext & { orderId: string },
  ): Promise<RecordedPaymentOrder>;
  createOrder(
    input: PaymentRequestContext & {
      amount: Money;
      method: PaymentMethod;
      requestId?: string;
    },
  ): Promise<CreatedPaymentOrder>;
  openCheckout(input: {
    amount: Money;
    checkoutKeyId: string;
    customerPhoneNumber?: string;
    method: PaymentMethod;
    providerOrderId: string;
  }): Promise<CheckoutOutcome>;
  verifyPayment(
    input: CheckoutCallback,
    context?: PaymentRequestContext,
  ): Promise<Payment>;
}

const asFrontendApiError = (message: string, retryable = false) =>
  new FrontendApiError(
    createApiError({
      code: 'server',
      message,
      retryable,
    }),
  );

const isCheckoutCancellation = (error: RazorpayCheckoutError) =>
  error.code === 0 ||
  error.description?.toLowerCase().includes('cancel') === true;

const toWallet = (wallet: SamvadCallerWallet): Wallet => ({
  balance: { amountPaise: wallet.totalUsablePaise, currency: 'INR' },
  customerId: wallet.customerId,
  id: wallet.walletId,
  ...(wallet.debtBalancePaise === undefined
    ? {}
    : {
        debtBalance: { amountPaise: wallet.debtBalancePaise, currency: 'INR' },
      }),
  ...(wallet.pendingCashRestorationPaise === undefined
    ? {}
    : {
        pendingCashRestoration: {
          amountPaise: wallet.pendingCashRestorationPaise,
          currency: 'INR',
        },
      }),
});

const transactionType = (
  type: SamvadWalletTransaction['type'],
): Transaction['type'] => {
  switch (type) {
    case 'ACCOUNT_CLOSURE_FORFEITURE':
      return 'account-closure-debit';
    case 'CALL_DEBIT':
      return 'call-debit';
    case 'CALL_REFUND':
      return 'call-refund';
    case 'RECHARGE_REFUND':
      return 'recharge-refund';
    case 'PAYMENT_REVERSAL':
      return 'payment-reversal';
    case 'CASH_RESTORATION':
      return 'cash-restoration';
    case 'CASH_RESTORATION_RELEASE':
      return 'cash-restoration-release';
    case 'DEBT_REPAYMENT':
      return 'debt-repayment';
    case 'DEBT_TRANSFER_IN':
      return 'debt-transfer-in';
    case 'DEBT_TRANSFER_OUT':
      return 'debt-transfer-out';
    case 'PROMO_RECOVERY':
      return 'promotional-recovery';
    case 'PROMO_CREDIT':
      return 'promotional-credit';
    case 'RECHARGE':
      return 'wallet-credit';
  }
};

const toTransaction = (transaction: SamvadWalletTransaction): Transaction => {
  const accounting = walletAccountingDetailsSchema.parse(transaction.metadata);
  return {
    amount: {
      amountPaise: Math.abs(transaction.amountPaise),
      currency: 'INR',
    },
    id: transaction.transactionId,
    occurredAtIso: transaction.timestamp,
    referenceId: transaction.referenceId,
    status:
      transaction.status === 'COMPLETED'
        ? 'posted'
        : transaction.status === 'FAILED'
          ? 'failed'
          : 'pending',
    type: transactionType(transaction.type),
    ...(Object.keys(accounting).length > 0 ? { accounting } : {}),
  };
};

export const loadCallerWallet = async () => {
  const { result } = await withSamvadTokenRefresh((accessToken) =>
    getSamvadCallerWallet(accessToken),
  );
  return toWallet(result);
};

export const loadWalletTransactions = async () => {
  const { result } = await withSamvadTokenRefresh((accessToken) =>
    getSamvadWalletTransactions(accessToken),
  );
  return result.map(toTransaction);
};

export const loadWalletTransactionPage = async (
  before?: string,
  signal?: AbortSignal,
) => {
  const { result } = await withSamvadTokenRefresh((accessToken) =>
    getSamvadWalletTransactionPage(accessToken, before, signal),
  );
  return {
    items: result.items.map(toTransaction),
    nextCursor: result.nextCursor,
  };
};

export const loadWalletTransactionDetail = async (
  transactionId: string,
  signal?: AbortSignal,
) => {
  const { result } = await withSamvadTokenRefresh((accessToken) =>
    getSamvadWalletTransactionDetail(accessToken, transactionId, signal),
  );
  return toTransaction(result);
};

export const createRazorpayPaymentAdapter = (
  input: {
    loadCheckout?: () => Promise<RazorpayCheckoutModule>;
  } = {},
): PaymentAdapter => ({
  async getOrder(input) {
    return recordedPayment(await getCallerPaymentOrder(input.orderId, input));
  },
  async checkOrder(input) {
    return recordedPayment(
      await reconcileCallerPaymentOrder(input.orderId, input),
    );
  },
  async createOrder({ amount, requestId, accountId, sessionVersion, signal }) {
    if (amount.currency !== 'INR' || amount.amountPaise % 100 !== 0) {
      throw asFrontendApiError('Enter a whole amount in Indian rupees.');
    }

    const result = await paymentRequest(
      (accessToken, signal) =>
        createSamvadPaymentOrder(
          accessToken,
          amount.amountPaise / 100,
          requestId,
          signal,
        ),
      { accountId, sessionVersion, signal },
    );

    return {
      amount: { amountPaise: result.amountPaise, currency: result.currency },
      checkoutKeyId: result.razorpayKeyId,
      customerId: result.customerId,
      id: result.orderId,
      providerOrderId: result.orderId,
      status: 'pending',
    };
  },

  async openCheckout({
    amount,
    checkoutKeyId,
    customerPhoneNumber,
    providerOrderId,
  }) {
    try {
      const checkoutModule = await (input.loadCheckout?.() ??
        import('react-native-razorpay'));
      const response = await checkoutModule.default.open({
        amount: amount.amountPaise,
        currency: amount.currency,
        description: 'Connecto wallet recharge',
        key: checkoutKeyId,
        modal: {
          confirm_close: true,
          handleback: true,
        },
        name: 'Connecto',
        order_id: providerOrderId,
        ...(customerPhoneNumber === undefined
          ? {}
          : { prefill: { contact: customerPhoneNumber } }),
        remember_customer: false,
        theme: { color: '#C93674' },
        timeout: 300,
      });

      if (
        response.razorpay_order_id !== providerOrderId ||
        response.razorpay_signature === undefined
      ) {
        throw asFrontendApiError(
          'The payment provider returned an incomplete confirmation.',
          true,
        );
      }

      return {
        callback: {
          orderId: response.razorpay_order_id,
          paymentId: response.razorpay_payment_id,
          signature: response.razorpay_signature,
        },
        kind: 'submitted',
      };
    } catch (error: unknown) {
      if (error instanceof FrontendApiError) {
        throw error;
      }

      const raw =
        error !== null && typeof error === 'object'
          ? (error as Record<string, unknown>)
          : {};
      const checkoutError: RazorpayCheckoutError = {
        ...(typeof raw.code === 'number' ? { code: raw.code } : {}),
        ...(typeof raw.description === 'string'
          ? { description: raw.description.trim().slice(0, 500) }
          : {}),
      };
      if (isCheckoutCancellation(checkoutError)) {
        return {
          kind: 'cancelled',
          message:
            'Checkout was closed. Check this order if a payment was authorized.',
        };
      }

      throw asFrontendApiError(
        checkoutError.description ??
          'Secure checkout could not be opened. Please try again.',
        true,
      );
    }
  },

  async verifyPayment(callback, context = {}) {
    const result = await verifyCallerPayment(callback, context);

    return {
      amount: { amountPaise: result.amountPaise, currency: result.currency },
      customerId: result.customerId,
      id: result.paymentId,
      providerOrderId: result.orderId,
      refundReason: result.refundReason,
      walletCreditedPaise: result.walletCreditedPaise,
      debtRepaidPaise: result.debtRepaidPaise,
      status:
        result.status === 'REFUND_PENDING'
          ? 'refund-pending'
          : result.status === 'REFUNDED'
            ? 'refunded'
            : 'success',
    };
  },
});

export const financePaymentAdapter = createRazorpayPaymentAdapter();
