import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import type { Withdrawal } from '@connecto/domain';
import { ScrollScreen } from '@/components/layout';
import { Button } from '@/components/ui/controls';
import { BackHeader } from '@/components/ui/navigation';
import {
  Card,
  ErrorState,
  Skeleton,
  StatusBadge,
} from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import { useAuthStore } from '@/store/auth.store';
import { getHostWithdrawalDetail } from './host-finance.api';

const statusText: Record<
  Withdrawal['status'],
  { label: string; message: string; tone: 'warning' | 'success' | 'error' }
> = {
  pending: {
    label: 'Pending',
    message: 'Your request is waiting for payout processing.',
    tone: 'warning',
  },
  requested: {
    label: 'Requested',
    message: 'Your request is waiting for payout processing.',
    tone: 'warning',
  },
  'compliance-review': {
    label: 'Under review',
    message: 'Your request needs a payout review.',
    tone: 'warning',
  },
  processing: {
    label: 'Processing',
    message: 'Your payout is being processed.',
    tone: 'warning',
  },
  paid: {
    label: 'Paid',
    message: 'Your payout was processed. Bank or UPI posting times may vary.',
    tone: 'success',
  },
  failed: {
    label: 'Failed',
    message:
      'The payout failed. The amount was returned to your available earnings.',
    tone: 'error',
  },
  cancelled: {
    label: 'Rejected',
    message:
      'The payout was rejected. The amount was returned to your available earnings.',
    tone: 'error',
  },
};
const money = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
});
const dateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function HostWithdrawalDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ payoutId?: string | string[] }>();
  const payoutId = typeof params.payoutId === 'string' ? params.payoutId : null;
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const query = useQuery({
    enabled: sessionId !== null && role === 'host' && payoutId !== null,
    queryKey: [
      'host',
      sessionId ?? 'signed-out',
      'withdrawal-detail',
      payoutId,
    ],
    queryFn: async ({ signal }) => {
      if (!sessionId || !payoutId) throw new Error('Withdrawal unavailable.');
      const detail = await getHostWithdrawalDetail(sessionId, payoutId, signal);
      if (useAuthStore.getState().sessionId !== sessionId)
        throw new Error('Your account changed. Reopen Earnings.');
      return detail;
    },
  });
  const detail =
    sessionId && role === 'host' && !query.isError ? query.data : null;

  return (
    <ScrollScreen
      testID="host-withdrawal-detail-screen"
      contentStyle={styles.content}
    >
      <BackHeader
        title="Withdrawal details"
        onPress={() => {
          router.back();
        }}
      />
      {sessionId === null || role !== 'host' ? (
        <ErrorState
          title="Host sign-in required"
          message="Sign in as a Host to view this withdrawal."
        />
      ) : null}
      {payoutId === null ? (
        <ErrorState
          title="Withdrawal unavailable"
          message="Open a withdrawal from your history or notifications."
        />
      ) : null}
      {query.isPending &&
      sessionId !== null &&
      role === 'host' &&
      payoutId !== null ? (
        <Card>
          <Skeleton lines={5} />
        </Card>
      ) : null}
      {query.isError && sessionId !== null && role === 'host' ? (
        <ErrorState
          title="Could not load withdrawal"
          message="Please try again."
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : null}
      {detail ? (
        <Card>
          <View style={styles.top}>
            <Text style={styles.amount}>
              {money.format(detail.amount.amountPaise / 100)}
            </Text>
            <StatusBadge
              label={statusText[detail.status].label}
              tone={statusText[detail.status].tone}
            />
          </View>
          <Text style={styles.message}>
            {statusText[detail.status].message}
          </Text>
          <Text style={styles.meta}>
            Method: {detail.methodType === 'UPI' ? 'UPI' : 'Bank transfer'}
          </Text>
          <Text style={styles.meta}>
            Requested: {dateTime.format(new Date(detail.requestedAtIso))}
          </Text>
          {detail.processedAtIso ? (
            <Text style={styles.meta}>
              Processed: {dateTime.format(new Date(detail.processedAtIso))}
            </Text>
          ) : null}
          {detail.referenceNumber ? (
            <Text style={styles.meta}>Reference: {detail.referenceNumber}</Text>
          ) : null}
          <Button
            title="Refresh status"
            variant="secondary"
            loading={query.isFetching}
            onPress={() => {
              void query.refetch();
            }}
          />
        </Card>
      ) : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  content: { gap: ui.spacing[3] },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: ui.spacing[2],
  },
  amount: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
  },
  message: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    marginTop: ui.spacing[3],
  },
  meta: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    marginTop: ui.spacing[2],
  },
});
