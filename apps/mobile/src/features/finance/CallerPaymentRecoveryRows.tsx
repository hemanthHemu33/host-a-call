import { clearCallerPaymentIntent } from './caller-payment-intent';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { z } from 'zod';
import {
  requestSamvadApi,
  SamvadApiError,
} from '@/features/auth/samvad-auth.api';
import {
  useProfileFormSession,
  useProfileMutationScope,
  type ProfileMutationTask,
} from '@/features/auth/profile-mutation-scope';
import { Button } from '@/components/ui/controls';
import {
  Card,
  ErrorState,
  Skeleton,
  StatusBadge,
} from '@/components/ui/surfaces';
import { appRoutes } from '@/navigation/routes';
import { paymentRequest } from './caller-payment.api';
import { financePaymentAdapter } from './finance.adapters';
import { useState } from 'react';

const rowSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i),
  customerId: z.string().min(1),
  amountPaise: z.number().int().min(2000).max(1_000_000),
  orderId: z
    .string()
    .regex(/^order_[A-Za-z0-9_-]{1,94}$/)
    .optional(),
  requestId: z.uuid().optional(),
  status: z.enum([
    'NEW',
    'UNCERTAIN',
    'REVIEW',
    'CREATED',
    'CAPTURED',
    'FAILED',
    'CAPTURED_FORFEITED',
    'REFUND_PENDING',
    'REFUNDED',
  ]),
});
const pageSchema = z.object({
  items: rowSchema.array().max(25),
  nextCursor: z
    .string()
    .regex(/^[a-f\d]{24}$/i)
    .nullable(),
});
const statusLabels = {
  NEW: 'Preparing payment',
  UNCERTAIN: 'Checking payment request',
  REVIEW: 'Needs review',
  CREATED: 'Payment pending',
  CAPTURED: 'Added to wallet',
  FAILED: 'Payment not completed',
  CAPTURED_FORFEITED: 'Account closed',
  REFUND_PENDING: 'Refund pending',
  REFUNDED: 'Refund processed',
};

export function CallerPaymentRecoveryRows({
  intents = false,
}: {
  intents?: boolean;
}) {
  const { userId: owner, role, version } = useProfileFormSession();
  return (
    <PaymentRecoveryRows
      key={`${owner ?? ''}:${role ?? ''}:${String(version)}:${String(intents)}`}
      owner={owner}
      enabled={role === 'customer'}
      version={version}
      intents={intents}
    />
  );
}
function PaymentRecoveryRows({
  owner,
  enabled,
  version,
  intents,
}: {
  owner: string | null;
  enabled: boolean;
  version: number;
  intents: boolean;
}) {
  const router = useRouter();
  const recovery = useProfileMutationScope(owner, 'customer', version);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ProfileMutationTask | null>(null);
  const query = useInfiniteQuery({
    queryKey: ['payment', 'recovery', owner, version, intents],
    enabled: enabled && owner !== null,
    initialPageParam: null as string | null,
    retry: false,
    maxPages: 8,
    queryFn: async ({ pageParam, signal }) => {
      const value = await paymentRequest(
        (accessToken, requestSignal) =>
          requestSamvadApi<unknown>({
            accessToken,
            method: 'GET',
            signal: requestSignal,
            cache: 'no-store',
            path: `payments/${intents ? 'intents' : 'orders'}${pageParam ? `?cursor=${pageParam}` : ''}`,
          }),
        { signal, sessionVersion: version, accountId: owner ?? undefined },
      );
      const page = pageSchema.parse(value);
      if (
        page.items.some(
          (row) =>
            row.customerId !== owner ||
            (intents ? !row.requestId : !row.orderId),
        ) ||
        (page.nextCursor === pageParam && page.nextCursor !== null)
      )
        throw new SamvadApiError(
          'Payment history could not be confirmed.',
          502,
        );
      return page;
    },
    getNextPageParam: (page) => page.nextCursor,
  });
  if (!enabled || !owner) return null;
  const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <View>
      {query.isPending ? (
        <Card>
          <Skeleton lines={1} />
        </Card>
      ) : null}
      {query.isError || error ? (
        <ErrorState
          title="Payment recovery unavailable"
          message={error ?? 'Please retry loading your payments.'}
          onRetry={() => {
            setError(null);
            void query.refetch();
          }}
        />
      ) : null}
      {rows.map((row) => (
        <Card key={row.id}>
          <Text>
            {intents ? 'Recharge request' : 'Payment'} · ₹
            {(row.amountPaise / 100).toFixed(2)}
          </Text>
          <StatusBadge label={statusLabels[row.status]} tone="info" />
          <Button
            compact
            variant="secondary"
            disabled={pending?.isCurrent() ?? false}
            title={
              intents
                ? 'Recover request'
                : row.status === 'CREATED'
                  ? 'Continue checkout'
                  : 'View payment'
            }
            onPress={() => {
              const task = recovery.begin();
              if (!task) return;
              if (!intents && row.orderId) {
                try {
                  router.push({
                    pathname: appRoutes.customerPaymentStates.path,
                    params: {
                      providerOrderId: row.orderId,
                      ...(row.status === 'CREATED' ? {} : { resume: 'check' }),
                    },
                  });
                } finally {
                  task.finish();
                }
                return;
              }
              if (!row.requestId) {
                task.finish();
                return;
              }
              setPending(task);
              setError(null);
              void (async () => {
                try {
                  const payment = await financePaymentAdapter.createOrder({
                    amount: { amountPaise: row.amountPaise, currency: 'INR' },
                    method: 'upi',
                    requestId: row.requestId,
                    accountId: task.userId,
                    sessionVersion: version,
                    signal: task.signal,
                  });
                  task.assertCurrent();
                  if (
                    payment.customerId !== task.userId ||
                    payment.amount.amountPaise !== row.amountPaise
                  )
                    throw new Error(
                      'The recharge response did not match this request.',
                    );
                  await clearCallerPaymentIntent(task.userId, row.requestId);
                  task.assertCurrent();
                  await query.refetch();
                  task.assertCurrent();
                  router.push({
                    pathname: appRoutes.customerPaymentStates.path,
                    params: { providerOrderId: payment.providerOrderId },
                  });
                } catch (cause) {
                  if (task.isCurrent())
                    setError(
                      cause instanceof Error
                        ? cause.message
                        : 'Could not recover request.',
                    );
                } finally {
                  setPending((current) => (current === task ? null : current));
                  task.finish();
                }
              })();
            }}
          />
        </Card>
      ))}
      {query.hasNextPage ? (
        <Button
          compact
          title="Load more payments"
          loading={query.isFetchingNextPage}
          onPress={() => {
            void query.fetchNextPage();
          }}
        />
      ) : null}
    </View>
  );
}
