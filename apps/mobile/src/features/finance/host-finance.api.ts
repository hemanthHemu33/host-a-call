import { z } from 'zod';
import type { Earnings, Withdrawal } from '@connecto/domain';

import { requestSamvadApi } from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';

const earningsSchema = z.object({
  availablePaise: z.number().int().nonnegative(),
  pendingPaise: z.number().int().nonnegative(),
  lifetimePaise: z.number().int().nonnegative(),
  weekToDatePaise: z.number().int().nonnegative(),
  minimumWithdrawalPaise: z.number().int().positive(),
  maximumWithdrawalPaise: z.number().int().positive(),
  withdrawalStatus: z.enum([
    'VERIFICATION_REQUIRED',
    'PAYOUTS_UNAVAILABLE',
    'READY',
  ]),
});

const breakdownSchema = z
  .object({
    callPaise: z.number().int().nonnegative(),
    bonusPaise: z.number().int().nonnegative(),
    referralPaise: z.number().int().nonnegative(),
    legacyCallPaise: z.number().int().nonnegative(),
    totalPaise: z.number().int().nonnegative(),
  })
  .refine(
    (value) =>
      value.callPaise +
        value.bonusPaise +
        value.referralPaise +
        value.legacyCallPaise ===
      value.totalPaise,
  );

const withdrawalSchema = z.object({
  id: z.string().min(1),
  amountPaise: z.number().int().positive(),
  status: z.enum([
    'REQUESTED',
    'UNDER_REVIEW',
    'PROCESSING',
    'COMPLETED',
    'FAILED',
    'REJECTED',
  ]),
  requestedAt: z.iso.datetime(),
});
const withdrawalsSchema = z.object({
  items: z.array(withdrawalSchema).max(50),
  nextCursor: z.string().nullable(),
});
const withdrawalDetailSchema = withdrawalSchema.extend({
  methodType: z.enum(['BANK', 'UPI']),
  processedAt: z.iso.datetime().nullable(),
  referenceNumber: z.string().max(128).nullable(),
});

export type HostEarningsActivityKind = 'ALL' | 'EARNINGS' | 'WITHDRAWALS';
const activityItemSchema = z.object({
  id: z.string().min(1),
  type: z.enum([
    'CALL_BASE',
    'NIGHT_BONUS',
    'PEAK_BONUS',
    'FESTIVAL_BONUS',
    'REFERRAL_COMMISSION',
    'ACTIVATION_BONUS',
    'WITHDRAWAL',
    'WITHDRAWAL_REVERSAL',
    'ACCOUNT_CLOSURE_FORFEITURE',
  ]),
  amountPaise: z.number().int(),
  status: z.enum(['PENDING', 'SETTLED']),
  occurredAtIso: z.iso.datetime(),
  settlesAtIso: z.iso.datetime().nullable(),
});
const activityPageSchema = z.object({
  items: z.array(activityItemSchema).max(50),
  nextCursor: z
    .string()
    .regex(/^[a-f\d]{24}$/i)
    .nullable(),
});
export type HostEarningsActivityItem = z.infer<typeof activityItemSchema>;
export type HostEarningsActivityPage = z.infer<typeof activityPageSchema>;

export type HostEarnings = Earnings & {
  withdrawalStatus: 'VERIFICATION_REQUIRED' | 'PAYOUTS_UNAVAILABLE' | 'READY';
  minimumWithdrawalPaise: number;
  maximumWithdrawalPaise: number;
};
export type HostWithdrawalPage = {
  items: Withdrawal[];
  nextCursor: string | null;
};
export type HostWithdrawalDetail = Withdrawal & {
  methodType: 'BANK' | 'UPI';
  processedAtIso: string | null;
  referenceNumber: string | null;
};

const hostGet = async <T>(
  schema: z.ZodType<T>,
  path: string,
  signal?: AbortSignal,
): Promise<T> => {
  const { result } = await withSamvadTokenRefresh(
    (accessToken) =>
      requestSamvadApi<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path,
        signal,
      }),
    signal,
  );
  const parsed = schema.safeParse(result);
  if (!parsed.success)
    throw new Error(
      'The server returned an unreadable response. Please try again.',
      { cause: parsed.error },
    );
  return parsed.data;
};

export const getHostEarningsActivity = async (
  kind: HostEarningsActivityKind,
  cursor?: string,
  signal?: AbortSignal,
): Promise<HostEarningsActivityPage> => {
  if (cursor && !/^[a-f\d]{24}$/i.test(cursor))
    throw new Error('Invalid earnings page.');
  return hostGet(
    activityPageSchema,
    `hosts/earnings/activity?limit=20&kind=${kind}${cursor ? `&cursor=${cursor}` : ''}`,
    signal,
  );
};

export const getHostEarningsBreakdown = (signal?: AbortSignal) =>
  hostGet(breakdownSchema, 'hosts/earnings/breakdown', signal);

const money = (amountPaise: number) => ({
  amountPaise,
  currency: 'INR' as const,
});

export const getHostEarnings = async (
  hostId: string,
  signal?: AbortSignal,
): Promise<HostEarnings> => {
  const result = await hostGet(earningsSchema, 'hosts/earnings', signal);
  return {
    available: money(result.availablePaise),
    hostId,
    lifetime: money(result.lifetimePaise),
    pending: money(result.pendingPaise),
    weekToDate: money(result.weekToDatePaise),
    withdrawalStatus: result.withdrawalStatus,
    minimumWithdrawalPaise: result.minimumWithdrawalPaise,
    maximumWithdrawalPaise: result.maximumWithdrawalPaise,
  };
};

const withdrawalStatus = (
  status: z.infer<typeof withdrawalSchema>['status'],
): Withdrawal['status'] => {
  switch (status) {
    case 'REQUESTED':
      return 'requested';
    case 'UNDER_REVIEW':
      return 'compliance-review';
    case 'PROCESSING':
      return 'processing';
    case 'COMPLETED':
      return 'paid';
    case 'FAILED':
      return 'failed';
    case 'REJECTED':
      return 'cancelled';
  }
};

export const getHostWithdrawals = async (
  hostId: string,
  cursor?: string,
  signal?: AbortSignal,
): Promise<HostWithdrawalPage> => {
  const path = `hosts/withdrawals?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
  const result = await hostGet(withdrawalsSchema, path, signal);
  return {
    items: result.items.map((item) => ({
      id: item.id,
      hostId,
      amount: money(item.amountPaise),
      requestedAtIso: item.requestedAt,
      status: withdrawalStatus(item.status),
    })),
    nextCursor: result.nextCursor,
  };
};

export const getHostWithdrawalDetail = async (
  hostId: string,
  payoutId: string,
  signal?: AbortSignal,
): Promise<HostWithdrawalDetail> => {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(payoutId))
    throw new Error('Invalid withdrawal ID.');
  const item = await hostGet(
    withdrawalDetailSchema,
    `hosts/withdrawals/${payoutId}`,
    signal,
  );
  return {
    id: item.id,
    hostId,
    amount: money(item.amountPaise),
    status: withdrawalStatus(item.status),
    requestedAtIso: item.requestedAt,
    methodType: item.methodType,
    processedAtIso: item.processedAt,
    referenceNumber: item.referenceNumber,
  };
};

const withdrawalRequestSchema = z.object({
  id: z.string().min(1),
  amountPaise: z.number().int().positive(),
  status: z.enum([
    'REQUESTED',
    'UNDER_REVIEW',
    'PROCESSING',
    'COMPLETED',
    'FAILED',
    'REJECTED',
  ]),
});

export const requestHostWithdrawal = async (
  amountPaise: number,
  methodId: string,
  requestKey: string,
) => {
  const { result } = await withSamvadTokenRefresh((accessToken) =>
    requestSamvadApi<unknown>({
      accessToken,
      method: 'POST',
      path: 'hosts/withdrawals',
      body: { amountPaise, methodId, requestKey },
    }),
  );
  return withdrawalRequestSchema.parse(result);
};
