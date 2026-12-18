import { describe, expect, it } from 'vitest';

import {
  createInrMoney,
  formatRupees,
  formatAccountingRupees,
  formatSignedTransactionAmount,
  parsePaymentRouteParams,
  parseRupeeAmount,
  pickPaymentCallReturnParams,
  statusTone,
  terminalKindForPayment,
  transactionTitle,
} from './finance.models';

describe('finance models', () => {
  it('keeps paise visible in debt and restoration amounts without changing legacy formatting', () => {
    expect(formatAccountingRupees(1)).toBe('₹0.01');
    expect(formatAccountingRupees(1001)).toBe('₹10.01');
    expect(
      formatAccountingRupees(Number.MAX_SAFE_INTEGER).replace(/[₹,]/g, ''),
    ).toBe('90071992547409.91');
    const row = {
      id: 'tx_debt',
      type: 'debt-repayment' as const,
      amount: createInrMoney(1),
      occurredAtIso: '2026-11-21T00:00:00.000Z',
      referenceId: 'order_1',
      status: 'posted' as const,
    };
    expect(formatSignedTransactionAmount(row)).toBe('-₹0.01');
    expect(
      formatSignedTransactionAmount({ ...row, amount: createInrMoney(0) }),
    ).toBe('₹0.00');
    expect(transactionTitle(row)).toBe('Chargeback debt repayment');
    expect(
      formatSignedTransactionAmount({ ...row, type: 'cash-restoration' }),
    ).toBe('+₹0.01');
    expect(
      formatSignedTransactionAmount({
        ...row,
        type: 'account-closure-debit',
        amount: createInrMoney(0),
      }),
    ).toBe('₹0.00');
  });
  it('formats and validates direct rupee amounts without negative values', () => {
    expect(formatRupees(createInrMoney(25000))).toContain('250');
    expect(createInrMoney(-100).amountPaise).toBe(0);
    expect(parseRupeeAmount('19')).toMatchObject({
      kind: 'invalid',
    });
    expect(parseRupeeAmount('250')).toMatchObject({
      kind: 'valid',
      money: { amountPaise: 25000, currency: 'INR' },
      rupees: 250,
    });
    expect(parseRupeeAmount('100.50')).toMatchObject({
      kind: 'invalid',
    });
    expect(parseRupeeAmount('10001')).toMatchObject({ kind: 'invalid' });
  });

  it('parses payment route params safely', () => {
    const parsed = parsePaymentRouteParams({
      amountPaise: '50000',
      discoveryAutoConnect: 'true',
      discoveryHostId: 'host_anjali',
      discoveryHostLanguage: 'Telugu',
      discoveryHostName: 'Anjali',
      discoveryHostRank: 'gold',
      method: 'card',
      origin: 'call',
      paymentId: 'payment_2',
      providerOrderId: 'order_2',
      razorpayKeyId: 'rzp_test_public',
      returnTo: '/call/outgoing',
    });

    expect(parsed).toMatchObject({
      amountPaise: 50000,
      discoveryHostId: 'host_anjali',
      method: 'card',
      origin: 'call',
      paymentId: 'payment_2',
      providerOrderId: 'order_2',
      razorpayKeyId: 'rzp_test_public',
      returnTo: '/call/outgoing',
    });
    expect(pickPaymentCallReturnParams(parsed)).toEqual({
      discoveryAutoConnect: 'true',
      discoveryHostId: 'host_anjali',
      discoveryHostLanguage: 'Telugu',
      discoveryHostName: 'Anjali',
      discoveryHostRank: 'gold',
    });

    expect(
      parsePaymentRouteParams({
        amountPaise: '50000',
        method: 'card',
        origin: 'call',
        paymentId: 'payment_2',
        returnTo: '/call/outgoing',
      }),
    ).toMatchObject({
      amountPaise: 50000,
      method: 'card',
      origin: 'call',
      paymentId: 'payment_2',
      returnTo: '/call/outgoing',
    });

    expect(parsePaymentRouteParams({ amountPaise: '-1' }).amountPaise).toBe(0);
    expect(parsePaymentRouteParams({ method: 'bad' }).method).toBe('upi');
  });

  it('labels transaction and terminal payment states', () => {
    const transaction = {
      amount: { amountPaise: 1000, currency: 'INR' as const },
      id: 'transaction_1',
      occurredAtIso: '2026-07-16T00:00:00.000Z',
      referenceId: 'call_1',
      status: 'posted' as const,
      type: 'call-debit' as const,
      walletId: 'wallet_1',
    };

    expect(transactionTitle(transaction)).toBe('Voice call');
    expect(transactionTitle({ ...transaction, type: 'recharge-refund' })).toBe(
      'Recharge refund',
    );
    expect(
      formatSignedTransactionAmount({
        ...transaction,
        type: 'recharge-refund',
      }),
    ).toMatch(/^-/);
    expect(formatSignedTransactionAmount(transaction)).toMatch(/-/);
    expect(
      transactionTitle({ ...transaction, type: 'account-closure-debit' }),
    ).toBe('Account closure adjustment');
    expect(
      formatSignedTransactionAmount({
        ...transaction,
        type: 'account-closure-debit',
      }),
    ).toMatch(/^-/);
    expect(statusTone('posted')).toBe('success');
    expect(statusTone('timeout')).toBe('error');
    expect(
      terminalKindForPayment({
        amount: { amountPaise: 25000, currency: 'INR' },
        customerId: 'customer_1',
        id: 'payment_1',
        providerOrderId: 'order_1',
        status: 'pending',
      }),
    ).toBe('pending');
    expect(
      transactionTitle({ ...transaction, type: 'promotional-credit' }),
    ).toBe('Welcome credit');
  });
});

it('labels promotional recovery as a debit and avoids a negative zero amount', () => {
  const row = {
    id: 'recovery',
    type: 'promotional-recovery' as const,
    amount: createInrMoney(601),
    occurredAtIso: '2026-12-05T00:00:00.000Z',
    referenceId: 'referral',
    status: 'posted' as const,
  };
  expect(transactionTitle(row)).toBe('Referral credit recovery');
  expect(formatSignedTransactionAmount(row)).toMatch(/^-.*6\.01$/);
  expect(
    formatSignedTransactionAmount({ ...row, amount: createInrMoney(0) }),
  ).not.toMatch(/^[+-]/);
});
