import { z } from 'zod';
import { requestSamvadApi } from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';

const deletionStateSchema = z.object({
  eligible: z.boolean(),
  reasons: z.array(
    z.enum(['active_call', 'unsettled_call', 'payout_in_progress']),
  ),
  balancePaise: z.number().int().nonnegative(),
  forfeitablePaise: z.number().int().nonnegative(),
});

export const getHostDeletionState = async (signal?: AbortSignal) => {
  const { result } = await withSamvadTokenRefresh(
    (token) =>
      requestSamvadApi<unknown>({
        accessToken: token,
        cache: 'no-store',
        method: 'GET',
        path: 'auth/host/account/deletion',
        signal,
      }),
    signal,
  );
  return deletionStateSchema.parse(result);
};

export const deleteHostAccount = async (expectedForfeitablePaise: number) => {
  const amount = z.number().int().nonnegative().parse(expectedForfeitablePaise);
  const { result } = await withSamvadTokenRefresh((token) =>
    requestSamvadApi<unknown>({
      accessToken: token,
      method: 'POST',
      path: 'auth/host/account/deletion',
      body: {
        expectedForfeitablePaise: amount,
        confirmationVersion: 'host-deletion-v1',
      },
    }),
  );
  return z
    .object({
      deleted: z.literal(true),
      deletedAtIso: z.iso.datetime(),
      forfeitedPaise: z.number().int().nonnegative(),
    })
    .parse(result);
};
