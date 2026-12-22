import { useQuery } from '@tanstack/react-query';
import { StyleSheet, Text, View } from 'react-native';
import { Card, ErrorState, Skeleton } from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import { useFocusedQueryRefresh } from '@/data/focused-query';
import { useAuthStore } from '@/store/auth.store';
import { getHostEarningsBreakdown } from './host-finance.api';

const money = (paise: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format(paise / 100);

export function HostEarningsBreakdown() {
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const key = ['host', sessionId, 'earnings-breakdown'] as const;
  const query = useQuery({
    queryKey: key,
    enabled: sessionId !== null && role === 'host',
    queryFn: async ({ signal }) => {
      const result = await getHostEarningsBreakdown(signal);
      if (useAuthStore.getState().sessionId !== sessionId)
        throw new Error('Your account changed. Reopen Earnings.');
      return result;
    },
  });
  useFocusedQueryRefresh(query, key);
  if (sessionId === null || role !== 'host') return null;
  if (query.isPending)
    return (
      <Card>
        <Skeleton lines={4} />
      </Card>
    );
  if (query.isError)
    return (
      <ErrorState
        title="Could not load earnings breakdown"
        message="Your earnings are safe. Please try again."
        onRetry={() => void query.refetch()}
      />
    );
  const data = query.data;
  const rows = [
    ['Call earnings', data.callPaise],
    ['Bonuses', data.bonusPaise],
    ['Referral earnings', data.referralPaise],
    ...(data.legacyCallPaise > 0
      ? [['Earlier calls, including bonuses', data.legacyCallPaise] as const]
      : []),
  ] as const;
  return (
    <Card>
      <Text style={styles.heading}>Your total earnings</Text>
      <Text style={styles.total}>{money(data.totalPaise)}</Text>
      {rows.map(([label, amount]) => (
        <View style={styles.row} key={label}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.amount}>{money(amount)}</Text>
        </View>
      ))}
      <Text style={styles.note}>
        Includes pending and settled earnings. Withdrawals do not reduce your
        lifetime total.
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  heading: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: 14,
  },
  total: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: 28,
    marginVertical: ui.spacing[2],
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: ui.spacing[2],
    paddingVertical: ui.spacing[2],
  },
  label: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: 14,
    flex: 1,
  },
  amount: {
    color: ui.color.brand.primary,
    fontFamily: ui.font.semibold,
    fontSize: 14,
  },
  note: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: 12,
    marginTop: ui.spacing[2],
  },
});
