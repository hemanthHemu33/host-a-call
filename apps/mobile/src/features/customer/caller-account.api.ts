import { z } from 'zod';
import { requestSamvadApi } from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';

const stateSchema = z.object({
  eligible: z.boolean(),
  reasons: z.array(z.enum(['active_call', 'unsettled_call'])),
  cashBalancePaise: z.number().int().nonnegative(),
  promotionalBalancePaise: z.number().int().nonnegative(),
  debtBalancePaise: z.number().int().nonnegative().optional(),
  pendingCashRestorationPaise: z.number().int().nonnegative().optional(),
});

const resultSchema = z.object({
  deleted: z.literal(true),
  deletedAtIso: z.iso.datetime(),
  forfeitedCashPaise: z.number().int().nonnegative(),
  forfeitedPromotionalPaise: z.number().int().nonnegative(),
  forfeitedPendingCashRestorationPaise: z
    .number()
    .int()
    .nonnegative()
    .optional(),
  retainedDebtPaise: z.number().int().nonnegative().optional(),
});

export type CallerDeletionResult = z.infer<typeof resultSchema>;

export const getCallerDeletionState = async (signal?: AbortSignal) => {
  const { result } = await withSamvadTokenRefresh(
    (token) =>
      requestSamvadApi<unknown>({
        accessToken: token,
        method: 'GET',
        path: 'auth/caller/account/deletion',
        cache: 'no-store',
        signal,
      }),
    signal,
  );
  return stateSchema.parse(result);
};

export const deleteCallerAccount = async (
  cashPaise: number,
  promotionalPaise: number,
  pendingCashRestorationPaise = 0,
) => {
  const expectedCashPaise = z.number().int().nonnegative().parse(cashPaise);
  const expectedPromotionalPaise = z
    .number()
    .int()
    .nonnegative()
    .parse(promotionalPaise);
  const expectedPendingCashRestorationPaise = z
    .number()
    .int()
    .nonnegative()
    .parse(pendingCashRestorationPaise);
  const { result } = await withSamvadTokenRefresh((token) =>
    requestSamvadApi<unknown>({
      accessToken: token,
      method: 'POST',
      path: 'auth/caller/account/deletion',
      body: {
        expectedCashPaise,
        expectedPromotionalPaise,
        expectedPendingCashRestorationPaise,
        confirmationVersion: 'caller-deletion-v1',
      },
    }),
  );
  return resultSchema.parse(result);
};
