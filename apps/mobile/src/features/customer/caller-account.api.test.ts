import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/features/auth/samvad-auth.api', () => ({
  requestSamvadApi: request,
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  withSamvadTokenRefresh: async (
    operation: (token: string) => Promise<unknown>,
  ) => ({
    result: await operation('caller-token'),
  }),
}));

import {
  deleteCallerAccount,
  getCallerDeletionState,
} from './caller-account.api';

describe('Caller account closure API', () => {
  it('submits the reviewed pending restoration and preserves retained-debt information', async () => {
    request.mockResolvedValue({
      deleted: true,
      deletedAtIso: '2026-11-21T00:00:00.000Z',
      forfeitedCashPaise: 0,
      forfeitedPromotionalPaise: 0,
      forfeitedPendingCashRestorationPaise: 300,
      retainedDebtPaise: 0,
    });
    expect(await deleteCallerAccount(0, 0, 300)).toMatchObject({
      forfeitedPendingCashRestorationPaise: 300,
    });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          expectedCashPaise: 0,
          expectedPromotionalPaise: 0,
          expectedPendingCashRestorationPaise: 300,
          confirmationVersion: 'caller-deletion-v1',
        },
      }),
    );
    request.mockClear();
    await expect(deleteCallerAccount(0, 0, -1)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
  beforeEach(() => request.mockReset());

  it('loads the live balances and sends the exact confirmed amounts', async () => {
    request.mockResolvedValueOnce({
      eligible: true,
      reasons: [],
      cashBalancePaise: 1500,
      promotionalBalancePaise: 400,
    });
    await expect(getCallerDeletionState()).resolves.toMatchObject({
      cashBalancePaise: 1500,
      promotionalBalancePaise: 400,
    });
    request.mockResolvedValueOnce({
      deleted: true,
      deletedAtIso: '2026-11-17T00:00:00.000Z',
      forfeitedCashPaise: 1500,
      forfeitedPromotionalPaise: 400,
    });
    await expect(deleteCallerAccount(1500, 400)).resolves.toMatchObject({
      deleted: true,
    });
    expect(request).toHaveBeenLastCalledWith({
      accessToken: 'caller-token',
      method: 'POST',
      path: 'auth/caller/account/deletion',
      body: {
        expectedCashPaise: 1500,
        expectedPromotionalPaise: 400,
        expectedPendingCashRestorationPaise: 0,
        confirmationVersion: 'caller-deletion-v1',
      },
    });
  });

  it('rejects invalid amounts before sending and malformed success responses', async () => {
    await expect(deleteCallerAccount(-1, 0)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValueOnce({ deleted: true });
    await expect(deleteCallerAccount(0, 0)).rejects.toThrow();
  });
});
