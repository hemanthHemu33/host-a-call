import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestMock = vi.hoisted(() => vi.fn());
vi.mock('@/features/auth/samvad-auth.api', () => ({
  requestSamvadApi: requestMock,
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  withSamvadTokenRefresh: async (
    operation: (token: string) => Promise<unknown>,
  ) => ({
    result: await operation('access-token'),
  }),
}));

import {
  getHostEarnings,
  getHostEarningsBreakdown,
  getHostEarningsActivity,
  getHostWithdrawalDetail,
  getHostWithdrawals,
  requestHostWithdrawal,
} from './host-finance.api';

describe('host finance API', () => {
  beforeEach(() => requestMock.mockReset());

  it('accepts only a conserved earnings breakdown and forwards cancellation', async () => {
    const signal = new AbortController().signal;
    const data = {
      callPaise: 200,
      bonusPaise: 50,
      referralPaise: 20,
      legacyCallPaise: 100,
      totalPaise: 370,
    };
    requestMock.mockResolvedValue(data);
    await expect(getHostEarningsBreakdown(signal)).resolves.toEqual(data);
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'hosts/earnings/breakdown',
        signal,
        cache: 'no-store',
      }),
    );
    requestMock.mockResolvedValue({ ...data, totalPaise: 369 });
    await expect(getHostEarningsBreakdown(signal)).rejects.toThrow(
      'unreadable',
    );
    requestMock.mockResolvedValue({ ...data, bonusPaise: -1 });
    await expect(getHostEarningsBreakdown(signal)).rejects.toThrow(
      'unreadable',
    );
  });

  it('maps authenticated earnings paise to the existing screen model', async () => {
    requestMock.mockResolvedValue({
      availablePaise: 2300,
      pendingPaise: 800,
      lifetimePaise: 5000,
      weekToDatePaise: 1200,
      minimumWithdrawalPaise: 50000,
      maximumWithdrawalPaise: 1000000,
      withdrawalStatus: 'VERIFICATION_REQUIRED',
    });
    await expect(getHostEarnings('host-id')).resolves.toMatchObject({
      available: { amountPaise: 2300, currency: 'INR' },
      hostId: 'host-id',
      weekToDate: { amountPaise: 1200 },
      withdrawalStatus: 'VERIFICATION_REQUIRED',
    });
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'access-token',
        method: 'GET',
        path: 'hosts/earnings',
      }),
    );
  });

  it('maps a withdrawal page and sends the continuation cursor', async () => {
    requestMock.mockResolvedValue({
      items: [
        {
          id: 'payout-1',
          amountPaise: 2500,
          status: 'UNDER_REVIEW',
          requestedAt: '2026-11-14T00:00:00.000Z',
        },
      ],
      nextCursor: 'abcdef',
    });
    await expect(
      getHostWithdrawals('host-id', 'cursor 1'),
    ).resolves.toMatchObject({
      items: [
        {
          id: 'payout-1',
          hostId: 'host-id',
          amount: { amountPaise: 2500 },
          status: 'compliance-review',
        },
      ],
      nextCursor: 'abcdef',
    });
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'hosts/withdrawals?limit=20&cursor=cursor%201',
      }),
    );
  });

  it('loads a withdrawal detail with authenticated no-store and validates its response', async () => {
    requestMock.mockResolvedValueOnce({
      id: 'p_1',
      amountPaise: 50_000,
      status: 'COMPLETED',
      methodType: 'UPI',
      requestedAt: '2026-11-18T00:00:00.000Z',
      processedAt: '2026-11-19T00:00:00.000Z',
      referenceNumber: 'UTR123',
    });
    await expect(
      getHostWithdrawalDetail('host-id', 'p_1'),
    ).resolves.toMatchObject({
      id: 'p_1',
      hostId: 'host-id',
      amount: { amountPaise: 50_000 },
      status: 'paid',
      methodType: 'UPI',
      referenceNumber: 'UTR123',
    });
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        path: 'hosts/withdrawals/p_1',
        cache: 'no-store',
      }),
    );
    await expect(getHostWithdrawalDetail('host-id', '../bad')).rejects.toThrow(
      'Invalid withdrawal ID',
    );
    expect(requestMock).toHaveBeenCalledTimes(1);
    requestMock.mockResolvedValueOnce({ id: 'p_1', amountPaise: '50000' });
    await expect(getHostWithdrawalDetail('host-id', 'p_1')).rejects.toThrow(
      'unreadable response',
    );
  });

  it('reads a validated, authenticated earnings activity page', async () => {
    const cursor = '507f1f77bcf86cd799439011';
    requestMock.mockResolvedValue({
      items: [
        {
          id: 'earning-1',
          type: 'CALL_BASE',
          amountPaise: 500,
          status: 'PENDING',
          occurredAtIso: '2026-11-19T00:00:00.000Z',
          settlesAtIso: '2026-11-20T00:00:00.000Z',
        },
      ],
      nextCursor: null,
    });
    await expect(
      getHostEarningsActivity('EARNINGS', cursor),
    ).resolves.toMatchObject({
      items: [{ amountPaise: 500, status: 'PENDING' }],
      nextCursor: null,
    });
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'access-token',
        cache: 'no-store',
        method: 'GET',
        path: `hosts/earnings/activity?limit=20&kind=EARNINGS&cursor=${cursor}`,
      }),
    );
    await expect(getHostEarningsActivity('ALL', 'bad')).rejects.toThrow(
      'Invalid earnings page',
    );
    expect(requestMock).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed earnings activity instead of displaying a fabricated entry', async () => {
    requestMock.mockResolvedValue({
      items: [
        {
          id: 'earning-1',
          type: 'CALL_BASE',
          amountPaise: '500',
          status: 'PENDING',
          occurredAtIso: '2026-11-19T00:00:00.000Z',
          settlesAtIso: null,
        },
      ],
      nextCursor: null,
    });
    await expect(getHostEarningsActivity('ALL')).rejects.toThrow(
      'unreadable response',
    );
  });

  it('accepts an authoritative withdrawal reversal as an adjustment', async () => {
    requestMock.mockResolvedValue({
      items: [
        {
          id: 'reversal-1',
          type: 'WITHDRAWAL_REVERSAL',
          amountPaise: 50000,
          status: 'SETTLED',
          occurredAtIso: '2026-11-20T00:00:00.000Z',
          settlesAtIso: null,
        },
      ],
      nextCursor: null,
    });
    await expect(getHostEarningsActivity('WITHDRAWALS')).resolves.toMatchObject(
      {
        items: [{ type: 'WITHDRAWAL_REVERSAL', amountPaise: 50000 }],
      },
    );
  });

  it('rejects malformed financial data instead of showing a plausible balance', async () => {
    requestMock.mockResolvedValue({ availablePaise: '2300' });
    await expect(getHostEarnings('host-id')).rejects.toThrow(
      'unreadable response',
    );
  });

  it('submits an amount and verified method reference with a stable request key', async () => {
    requestMock.mockResolvedValue({
      id: 'payout_123',
      amountPaise: 50000,
      status: 'REQUESTED',
    });
    await expect(
      requestHostWithdrawal(50000, 'bank-id', 'request-key'),
    ).resolves.toMatchObject({ status: 'REQUESTED' });
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        path: 'hosts/withdrawals',
        body: {
          amountPaise: 50000,
          methodId: 'bank-id',
          requestKey: 'request-key',
        },
      }),
    );
  });
});
