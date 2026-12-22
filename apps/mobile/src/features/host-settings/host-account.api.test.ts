import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/features/auth/samvad-auth.api', () => ({
  requestSamvadApi: request,
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  withSamvadTokenRefresh: async (
    operation: (token: string) => Promise<unknown>,
  ) => ({ result: await operation('host-token') }),
}));

import { deleteHostAccount, getHostDeletionState } from './host-account.api';

describe('Host account deletion API', () => {
  beforeEach(() => {
    request.mockReset();
  });

  it('displays the exact forfeitable balance and prevents cached state', async () => {
    request.mockResolvedValue({
      eligible: true,
      reasons: [],
      balancePaise: 1500,
      forfeitablePaise: 1500,
    });
    await expect(getHostDeletionState()).resolves.toMatchObject({
      forfeitablePaise: 1500,
    });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'host-token',
        path: 'auth/host/account/deletion',
        method: 'GET',
        cache: 'no-store',
      }),
    );
  });

  it('requires a confirmed server deletion response', async () => {
    request.mockResolvedValueOnce({
      deleted: true,
      deletedAtIso: '2026-11-17T00:00:00.000Z',
      forfeitedPaise: 500,
    });
    await expect(deleteHostAccount(500)).resolves.toMatchObject({
      deleted: true,
      forfeitedPaise: 500,
    });
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        accessToken: 'host-token',
        path: 'auth/host/account/deletion',
        method: 'POST',
        body: {
          expectedForfeitablePaise: 500,
          confirmationVersion: 'host-deletion-v1',
        },
      }),
    );
    request.mockResolvedValueOnce({ deleted: false });
    await expect(deleteHostAccount(500)).rejects.toThrow();
  });
});
