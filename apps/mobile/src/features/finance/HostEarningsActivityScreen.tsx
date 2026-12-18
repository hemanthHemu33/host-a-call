import { useInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScrollScreen } from '@/components/layout';
import { Button } from '@/components/ui/controls';
import { BackHeader, SectionHeader } from '@/components/ui/navigation';
import {
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusBadge,
} from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import { useHaptics } from '@/motion/MotionProvider';
import { appRoutes } from '@/navigation/routes';
import { useAuthStore } from '@/store/auth.store';
import {
  getHostEarningsActivity,
  type HostEarningsActivityItem,
  type HostEarningsActivityKind,
  type HostEarningsActivityPage,
} from './host-finance.api';

const filters: { kind: HostEarningsActivityKind; label: string }[] = [
  { kind: 'ALL', label: 'All' },
  { kind: 'EARNINGS', label: 'Earnings' },
  { kind: 'WITHDRAWALS', label: 'Withdrawals' },
];

const labels: Record<HostEarningsActivityItem['type'], string> = {
  CALL_BASE: 'Call earnings',
  NIGHT_BONUS: 'Night bonus',
  PEAK_BONUS: 'Peak bonus',
  FESTIVAL_BONUS: 'Festival bonus',
  REFERRAL_COMMISSION: 'Referral commission',
  ACTIVATION_BONUS: 'Activation bonus',
  WITHDRAWAL: 'Withdrawal',
  WITHDRAWAL_REVERSAL: 'Withdrawal reversal',
  ACCOUNT_CLOSURE_FORFEITURE: 'Account closure adjustment',
};

const moneyFormat = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
});
const dateTimeFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });
const amountText = (amountPaise: number) =>
  `${amountPaise >= 0 ? '+' : '−'}${moneyFormat.format(Math.abs(amountPaise) / 100)}`;

function ActivityRow({ item }: { item: HostEarningsActivityItem }) {
  const date = dateTimeFormat.format(new Date(item.occurredAtIso));
  return (
    <Card>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text style={styles.title}>{labels[item.type]}</Text>
          <Text style={styles.meta}>{date}</Text>
          {item.status === 'PENDING' && item.settlesAtIso ? (
            <Text style={styles.meta}>
              Settlement eligible from{' '}
              {dateFormat.format(new Date(item.settlesAtIso))}
            </Text>
          ) : null}
        </View>
        <View style={styles.amounts}>
          <Text
            style={[styles.amount, item.amountPaise < 0 ? styles.debit : null]}
          >
            {amountText(item.amountPaise)}
          </Text>
          <StatusBadge
            label={item.status === 'PENDING' ? 'Pending' : 'Settled'}
            tone={item.status === 'PENDING' ? 'warning' : 'success'}
          />
        </View>
      </View>
    </Card>
  );
}

export function HostEarningsActivityScreen() {
  const router = useRouter();
  const haptics = useHaptics();
  const [kind, setKind] = useState<HostEarningsActivityKind>('ALL');
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const query = useInfiniteQuery({
    enabled: sessionId !== null && role === 'host',
    queryKey: ['host', sessionId ?? 'signed-out', 'earnings-activity', kind],
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page: HostEarningsActivityPage) =>
      page.nextCursor ?? undefined,
    queryFn: async ({
      pageParam,
      signal,
    }): Promise<HostEarningsActivityPage> => {
      if (sessionId === null)
        throw new Error('Sign in as a Host to view earnings.');
      const page = await getHostEarningsActivity(kind, pageParam, signal);
      if (useAuthStore.getState().sessionId !== sessionId)
        throw new Error('Your account changed. Reopen Earnings.');
      return page;
    },
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <ScrollScreen
      testID="host-earnings-activity-screen"
      contentStyle={styles.content}
    >
      <BackHeader
        title="Earnings activity"
        onPress={() => {
          router.replace(appRoutes.hostEarnings.path);
        }}
      />
      <SectionHeader
        title="Activity"
        subtitle="Your recorded earnings and completed withdrawals"
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filters}
      >
        {filters.map((filter) => (
          <Pressable
            key={filter.kind}
            accessibilityRole="button"
            accessibilityState={{ selected: kind === filter.kind }}
            testID={`activity-filter-${filter.kind}`}
            onPress={() => {
              if (kind !== filter.kind) {
                haptics.selection();
                setKind(filter.kind);
              }
            }}
            style={[
              styles.filter,
              kind === filter.kind ? styles.selectedFilter : null,
            ]}
          >
            <Text style={styles.filterText}>{filter.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {sessionId === null || role !== 'host' ? (
        <ErrorState
          title="Host sign-in required"
          message="Sign in as a Host to view earnings."
        />
      ) : null}
      {query.isPending && sessionId !== null && role === 'host' ? (
        <Card>
          <Skeleton lines={5} />
        </Card>
      ) : null}
      {query.isError && !query.data ? (
        <ErrorState
          title="Could not load earnings activity"
          message="Please try again."
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : null}
      {query.data && items.length === 0 ? (
        <EmptyState
          title="No activity yet"
          message="Your recorded earnings and completed withdrawals will appear here."
        />
      ) : null}
      <View style={styles.list}>
        {items.map((item) => (
          <ActivityRow key={item.id} item={item} />
        ))}
      </View>
      {query.isFetchNextPageError ? (
        <ErrorState
          title="Could not load more activity"
          message="Please try again."
          onRetry={() => {
            void query.fetchNextPage();
          }}
        />
      ) : null}
      {query.hasNextPage && !query.isFetchNextPageError ? (
        <Button
          title="Load more"
          variant="secondary"
          loading={query.isFetchingNextPage}
          onPress={() => {
            void query.fetchNextPage();
          }}
        />
      ) : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  content: { gap: ui.spacing[3] },
  filters: { gap: ui.spacing[2] },
  filter: {
    borderColor: ui.glass.border,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: ui.spacing[3],
    paddingVertical: ui.spacing[2],
  },
  selectedFilter: {
    borderColor: ui.color.brand.primary,
    backgroundColor: ui.color.brand.primarySoft,
  },
  filterText: { color: ui.color.text.primary, fontFamily: ui.font.semibold },
  list: { gap: ui.spacing[2] },
  row: { flexDirection: 'row', gap: ui.spacing[2] },
  flex: { flex: 1 },
  amounts: { alignItems: 'flex-end', gap: ui.spacing[1] },
  title: {
    color: ui.color.text.primary,
    fontFamily: ui.font.semibold,
    fontSize: 15,
  },
  meta: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: 12,
    marginTop: ui.spacing[1],
  },
  amount: {
    color: ui.color.brand.primary,
    fontFamily: ui.font.semibold,
    fontSize: 15,
  },
  debit: { color: ui.color.text.primary },
});
