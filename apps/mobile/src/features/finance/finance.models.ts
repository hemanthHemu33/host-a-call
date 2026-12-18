import { z } from 'zod';

import {
  type Money,
  type Payment,
  type PaymentStatus,
  type Transaction,
} from '@connecto/domain';

const accountingPaise = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER)
  .optional();
export const walletAccountingDetailsSchema = z.object({
  recoveredPaise: accountingPaise,
  reviewPaise: accountingPaise,
  adjustmentAmountPaise: accountingPaise,
  debtBalanceBeforePaise: accountingPaise,
  debtBalanceAfterPaise: accountingPaise,
  pendingCashRestorationBeforePaise: accountingPaise,
  pendingCashRestorationAfterPaise: accountingPaise,
  debtRepaidPaise: accountingPaise,
  walletCreditedPaise: accountingPaise,
  cashRestorationForfeitedPaise: accountingPaise,
  forfeitedRestorationConsumedPaise: accountingPaise,
});

export const quickAmountRupees = [
  20, 50, 100, 200, 500, 1_000, 2_000, 5_000, 10_000,
] as const;

const paymentMethodSchema = z.enum([
  'card',
  'net-banking',
  'pay-later',
  'qr',
  'upi',
  'upi-bhim',
  'upi-cred',
  'upi-google-pay',
  'upi-paytm',
  'upi-phonepe',
  'wallet',
]);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

const minimumTopUpRupees = 20;
const maximumTopUpRupees = 10_000;

export type AmountValidationResult =
  | { kind: 'invalid'; message: string }
  | { kind: 'valid'; money: Money; rupees: number };

export const createInrMoney = (amountPaise: number): Money => ({
  amountPaise: Math.max(0, Math.trunc(amountPaise)),
  currency: 'INR',
});

export const parseRupeeAmount = (value: string): AmountValidationResult => {
  const normalized = value.trim().replace(/[,\s]/g, '');

  if (normalized.length === 0) {
    return {
      kind: 'invalid',
      message: 'Enter an amount in rupees.',
    };
  }

  if (!/^\d+$/.test(normalized)) {
    return {
      kind: 'invalid',
      message: 'Use whole rupees only.',
    };
  }

  const rupees = Number(normalized);

  if (!Number.isSafeInteger(rupees) || rupees < minimumTopUpRupees) {
    return {
      kind: 'invalid',
      message: `Add at least ${formatRupees(createInrMoney(minimumTopUpRupees * 100))}.`,
    };
  }

  if (rupees > maximumTopUpRupees) {
    return {
      kind: 'invalid',
      message: `Add ${formatRupees(createInrMoney(maximumTopUpRupees * 100))} or less in one payment.`,
    };
  }

  return {
    kind: 'valid',
    money: createInrMoney(rupees * 100),
    rupees,
  };
};

export const formatRupees = (money: Money) =>
  new Intl.NumberFormat('en-IN', {
    currency: money.currency,
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
    style: 'currency',
  }).format(Math.max(0, money.amountPaise) / 100);

export const formatAccountingRupees = (paise: number) =>
  new Intl.NumberFormat('en-IN', {
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    style: 'currency',
  })
    .formatToParts(Math.trunc(paise / 100))
    .map((part) =>
      part.type === 'fraction'
        ? String(paise % 100).padStart(2, '0')
        : part.value,
    )
    .join('');

export const formatSignedTransactionAmount = (transaction: Transaction) => {
  const prefix =
    transaction.type === 'promotional-recovery' ||
    transaction.type === 'account-closure-debit' ||
    transaction.type === 'call-debit' ||
    transaction.type === 'recharge-refund' ||
    transaction.type === 'debt-repayment' ||
    transaction.type === 'debt-transfer-in' ||
    transaction.type === 'payment-reversal' ||
    transaction.type === 'withdrawal-debit'
      ? '-'
      : '+';

  const accounting = [
    'account-closure-debit',
    'promotional-recovery',
    'payment-reversal',
    'cash-restoration',
    'cash-restoration-release',
    'debt-repayment',
    'debt-transfer-in',
    'debt-transfer-out',
  ].includes(transaction.type);
  const sign = accounting && transaction.amount.amountPaise === 0 ? '' : prefix;
  return `${sign}${accounting ? formatAccountingRupees(transaction.amount.amountPaise) : formatRupees(transaction.amount)}`;
};

export const transactionTitle = (transaction: Transaction) => {
  switch (transaction.type) {
    case 'account-closure-debit':
      return 'Account closure adjustment';
    case 'call-debit':
      return 'Voice call';
    case 'call-refund':
      return 'Call refund';
    case 'recharge-refund':
      return 'Recharge refund';
    case 'payment-reversal':
      return 'Payment reversal';
    case 'cash-restoration':
      return 'Cash restoration';
    case 'cash-restoration-release':
      return 'Pending cash released';
    case 'debt-repayment':
      return 'Chargeback debt repayment';
    case 'debt-transfer-in':
      return 'Debt carried from closed account';
    case 'debt-transfer-out':
      return 'Debt carried to returning account';
    case 'promotional-recovery':
      return 'Referral credit recovery';
    case 'promotional-credit':
      return 'Welcome credit';
    case 'referral-credit':
      return 'Referral reward';
    case 'wallet-credit':
      return 'Wallet top-up';
    case 'withdrawal-debit':
      return 'Withdrawal';
  }
};

export const statusTone = (
  status: PaymentStatus | PaymentTerminalKind | Transaction['status'],
): 'error' | 'info' | 'success' | 'warning' => {
  if (status === 'success' || status === 'posted') {
    return 'success';
  }

  if (
    status === 'cancelled' ||
    status === 'failure' ||
    status === 'failed' ||
    status === 'timeout'
  ) {
    return 'error';
  }

  if (status === 'pending' || status === 'verification-pending') {
    return 'warning';
  }

  return 'info';
};

export type PaymentTerminalKind =
  | 'cancelled'
  | 'failure'
  | 'pending'
  | 'success'
  | 'timeout'
  | 'refund-pending'
  | 'refunded';

export const terminalKindForPayment = (
  payment: Payment,
): PaymentTerminalKind => {
  if (payment.status === 'refund-pending' || payment.status === 'refunded')
    return payment.status;
  if (payment.status === 'success') {
    return 'success';
  }

  if (
    payment.status === 'pending' ||
    payment.status === 'verification-pending'
  ) {
    return 'pending';
  }

  if (payment.status === 'cancelled') {
    return 'cancelled';
  }

  if (payment.status === 'timeout') {
    return 'timeout';
  }

  return 'failure';
};

const readParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

const paymentRouteParamsSchema = z.object({
  resume: z.enum(['check']).optional(),
  amountPaise: z.coerce.number().int().nonnegative().catch(0),
  discoveryAutoConnect: z.string().optional(),
  discoveryHostId: z.string().optional(),
  discoveryHostLanguage: z.string().optional(),
  discoveryHostName: z.string().optional(),
  discoveryHostRank: z.string().optional(),
  discoveryInitialState: z.string().optional(),
  method: paymentMethodSchema.catch('upi'),
  origin: z.string().min(1).catch('add-money'),
  paymentId: z.string().min(1).catch(''),
  providerOrderId: z.string().min(1).catch(''),
  razorpayKeyId: z.string().min(1).catch(''),
  returnTo: z.string().min(1).catch('/(customer)/add-money'),
});
export type PaymentRouteParams = z.infer<typeof paymentRouteParamsSchema>;

export const parsePaymentRouteParams = (
  params: Record<string, string | string[] | undefined>,
): PaymentRouteParams =>
  paymentRouteParamsSchema.parse({
    amountPaise: readParam(params.amountPaise),
    discoveryAutoConnect: readParam(params.discoveryAutoConnect),
    discoveryHostId: readParam(params.discoveryHostId),
    discoveryHostLanguage: readParam(params.discoveryHostLanguage),
    discoveryHostName: readParam(params.discoveryHostName),
    discoveryHostRank: readParam(params.discoveryHostRank),
    discoveryInitialState: readParam(params.discoveryInitialState),
    method: readParam(params.method),
    resume: readParam(params.resume),
    origin: readParam(params.origin),
    paymentId: readParam(params.paymentId),
    providerOrderId: readParam(params.providerOrderId),
    razorpayKeyId: readParam(params.razorpayKeyId),
    returnTo: readParam(params.returnTo),
  });

export const paymentCallReturnParamKeys = [
  'discoveryAutoConnect',
  'discoveryHostId',
  'discoveryHostLanguage',
  'discoveryHostName',
  'discoveryHostRank',
  'discoveryInitialState',
] as const satisfies readonly (keyof PaymentRouteParams)[];

export const pickPaymentCallReturnParams = (
  params: Pick<PaymentRouteParams, (typeof paymentCallReturnParamKeys)[number]>,
): Record<string, string> => {
  const routeParams: Record<string, string> = {};

  for (const key of paymentCallReturnParamKeys) {
    const value = params[key];

    if (typeof value === 'string' && value.length > 0) {
      routeParams[key] = value;
    }
  }

  return routeParams;
};

export const detailIdFromParams = (
  params: Record<string, string | string[] | undefined>,
  key: string,
) => readParam(params[key]) ?? '';
