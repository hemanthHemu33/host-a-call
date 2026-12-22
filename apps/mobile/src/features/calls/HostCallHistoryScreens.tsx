import { useMutation, useQuery } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { ScrollScreen, useResponsiveLayout } from '@/components/layout';
import { getFloatingTabBarContentInset } from '@/components/ui/FloatingTabBar';
import { BackHeader } from '@/components/ui/navigation';
import { Button } from '@/components/ui/controls';
import {
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
} from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import {
  getSamvadHostCallHistory,
  getSamvadHostCallHistoryDetail,
  requestSamvadCallFromHistory,
  SamvadApiError,
  type SamvadHostCallHistoryItem,
  type SamvadHostCallHistoryPage,
} from '@/features/auth/samvad-auth.api';
import {
  getSamvadSessionVersion,
  withSamvadTokenRefresh,
} from '@/features/auth/samvad-session.storage';
import { useHaptics } from '@/motion/MotionProvider';
import { appRoutes } from '@/navigation/routes';
import { useAuthStore } from '@/store/auth.store';
import { useCursorWindow } from '@/data/cursor-window';
import { useFocusedQueryRefresh } from '@/data/focused-query';

const historyKey = (sessionId: string | null) =>
  ['host', 'call-history', sessionId] as const;

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const moneyFormatter = new Intl.NumberFormat('en-IN', {
  currency: 'INR',
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
  style: 'currency',
});

const formatDate = (value: string) => dateFormatter.format(new Date(value));

const formatDuration = (seconds: number) =>
  `${String(Math.floor(seconds / 60))}m ${String(seconds % 60)}s`;

const formatMoney = (paise: number) => moneyFormatter.format(paise / 100);

const stateLabel: Record<SamvadHostCallHistoryItem['state'], string> = {
  ENDED: 'Completed',
  FAILED: 'Failed',
  MISSED: 'Missed',
  REJECTED: 'Declined',
};

export function HostCallHistoryScreen() {
  const router = useRouter();
  const haptics = useHaptics();
  const insets = useSafeAreaInsets();
  const { gutter } = useResponsiveLayout();
  const focusedSessionRef = useRef<string | null>(null);
  const list = useRef<FlatList<SamvadHostCallHistoryItem>>(null);
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const query = useCursorWindow({
    enabled: sessionId !== null && role === 'host',
    queryKey: historyKey(sessionId),
    sessionId,
    loadPage: async (cursor, signal): Promise<SamvadHostCallHistoryPage> =>
      (
        await withSamvadTokenRefresh(
          (token) =>
            getSamvadHostCallHistory(
              token,
              cursor?.before,
              signal,
              cursor?.after,
            ),
          signal,
        )
      ).result,
  });
  const records = useMemo(
    () => query.data?.pages.flatMap((page) => page.items) ?? [],
    [query.data],
  );
  useEffect(() => {
    if (query.generation > 0)
      list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [query.generation, query.revision]);
  const refetchHistory = query.refetch;
  const refreshLatest = refetchHistory;
  useFocusEffect(
    useCallback(() => {
      if (sessionId === null) return;
      if (focusedSessionRef.current === sessionId) void refreshLatest();
      else focusedSessionRef.current = sessionId;
    }, [refreshLatest, sessionId]),
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <FlatList
        ref={list}
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        contentContainerStyle={{
          gap: 12,
          paddingBottom: getFloatingTabBarContentInset(insets.bottom),
          paddingHorizontal: gutter,
          paddingTop: 20,
        }}
        data={records}
        keyExtractor={(item) => item.sessionId}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>
              Recent calls
            </Text>
            {query.hasPreviousPage && !query.isFetchPreviousPageError ? (
              <Button
                title="Load newer calls"
                variant="secondary"
                testID="host-history-load-newer"
                loading={query.isFetchingPreviousPage}
                disabled={query.isFetching || query.isError}
                onPress={() => {
                  void query.fetchPreviousPage();
                }}
              />
            ) : query.isFetchPreviousPageError ? (
              <ErrorState
                title="Could not load newer calls"
                message="Your saved calls remain available. Please retry."
                onRetry={() => {
                  void query.fetchPreviousPage();
                }}
              />
            ) : null}
            {query.isError &&
            !query.isFetchPreviousPageError &&
            records.length > 0 ? (
              <ErrorState
                message="Showing saved calls. Pull down or retry to get the latest history."
                onRetry={() => {
                  void refreshLatest();
                }}
                title="Could not refresh calls"
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          sessionId === null ? (
            <EmptyState
              message="Sign in as a host to see your calls."
              title="Call history unavailable"
            />
          ) : query.isPending ? (
            <Card>
              <Skeleton lines={6} />
            </Card>
          ) : query.isError ? (
            <ErrorState
              message="Your call history could not be loaded. Please try again."
              onRetry={() => void query.refetch()}
              title="Could not load calls"
            />
          ) : query.hasNextPage || query.hasPreviousPage ? null : (
            <EmptyState
              message="Calls with callers will appear here once they finish."
              title="No calls yet"
            />
          )
        }
        ListFooterComponent={
          query.isFetchNextPageError ? (
            <ErrorState
              message="More calls could not be loaded."
              onRetry={() => void query.fetchNextPage()}
              title="Load failed"
            />
          ) : query.isFetchingNextPage ? (
            <Card>
              <Skeleton lines={2} />
            </Card>
          ) : null
        }
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetching && !query.isError) {
            void query.fetchNextPage({ cancelRefetch: false });
          }
        }}
        onEndReachedThreshold={0.4}
        onRefresh={() => {
          void refreshLatest();
        }}
        refreshing={query.isRefetching && !query.isFetchingNextPage}
        renderItem={({ item }) => (
          <Card>
            <Pressable
              accessibilityLabel={`Call detail with ${item.peerDisplayName ?? 'Caller'}`}
              accessibilityRole="button"
              onPress={() => {
                haptics.selection();
                router.push({
                  pathname: appRoutes.hostCallDetail.path,
                  params: { callId: item.sessionId },
                });
              }}
              style={styles.row}
              testID={`host-call-row-${item.sessionId}`}
            >
              <View style={styles.rowCopy}>
                <Text numberOfLines={1} style={styles.name}>
                  {item.peerDisplayName ?? 'Caller'}
                </Text>
                <Text style={styles.meta}>
                  {formatDate(item.endedAt ?? item.requestedAt)}
                </Text>
                <Text style={styles.meta}>
                  {stateLabel[item.state]} ·{' '}
                  {formatDuration(item.voiceSeconds + item.videoSeconds)}
                </Text>
              </View>
              <Text style={styles.amount}>{formatMoney(item.amountPaise)}</Text>
            </Pressable>
          </Card>
        )}
        testID="host-call-history-list"
      />
    </SafeAreaView>
  );
}

export function HostCallDetailScreen() {
  const router = useRouter();
  const haptics = useHaptics();
  const params = useLocalSearchParams<{ callId?: string | string[] }>();
  const sessionId =
    typeof params.callId === 'string' &&
    params.callId.length > 0 &&
    params.callId.length <= 100
      ? params.callId
      : null;
  const authSessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const requestCall = useMutation({
    mutationFn: async (input: {
      accountId: string;
      callId: string;
      version: number;
    }) => {
      if (useAuthStore.getState().sessionId !== input.accountId)
        throw new Error('The signed-in account changed.');
      await withSamvadTokenRefresh(
        (token) => requestSamvadCallFromHistory(token, input.callId),
        undefined,
        input.version,
      );
    },
  });
  const queryKey = [...historyKey(authSessionId), sessionId, role] as const;
  const query = useQuery({
    enabled: sessionId !== null && authSessionId !== null && role === 'host',
    gcTime: 60_000,
    queryFn: async ({ signal }) => {
      if (sessionId === null) throw new Error('Call ID required.');
      return (
        await withSamvadTokenRefresh(
          (token) => getSamvadHostCallHistoryDetail(token, sessionId, signal),
          signal,
        )
      ).result;
    },
    queryKey,
  });
  useFocusedQueryRefresh(query, queryKey);
  const record = query.data;
  const notFound =
    sessionId === null ||
    (query.error instanceof SamvadApiError && query.error.status === 404);

  return (
    <ScrollScreen testID="host-call-detail-screen">
      <BackHeader
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace(appRoutes.hostRecent.path);
        }}
        title="Call detail"
      />
      {authSessionId === null || role !== 'host' ? (
        <EmptyState
          message="Sign in as a host to see your calls."
          title="Call history unavailable"
        />
      ) : notFound ? (
        <EmptyState
          message="This call could not be found in your history."
          title="Call unavailable"
        />
      ) : query.isPending ? (
        <Card>
          <Skeleton lines={7} />
        </Card>
      ) : query.isError || record === undefined ? (
        <ErrorState
          message="The call detail could not be loaded. Please try again."
          onRetry={() => void query.refetch()}
          title="Could not load call"
        />
      ) : (
        <>
          <Card>
            <Text accessibilityRole="header" style={styles.title}>
              {record.peerDisplayName ?? 'Caller'}
            </Text>
            <Text style={styles.meta}>
              {stateLabel[record.state]} ·{' '}
              {formatDate(record.endedAt ?? record.requestedAt)}
            </Text>
            <View style={styles.detailLine}>
              <Text style={styles.meta}>Voice</Text>
              <Text style={styles.value}>
                {formatDuration(record.voiceSeconds)}
              </Text>
            </View>
            <View style={styles.detailLine}>
              <Text style={styles.meta}>Video</Text>
              <Text style={styles.value}>
                {formatDuration(record.videoSeconds)}
              </Text>
            </View>
            <View style={styles.detailLine}>
              <Text style={styles.meta}>Call earnings</Text>
              <Text style={styles.value}>
                {formatMoney(record.amountPaise)}
              </Text>
            </View>
            {record.isRefunded ? (
              <Text style={styles.meta}>Caller refund recorded</Text>
            ) : null}
            <Text style={styles.meta}>
              Payout status is available in Earnings.
            </Text>
          </Card>
          <Button
            title="Request a call"
            testID="host-request-call"
            loading={requestCall.isPending}
            disabled={requestCall.isPending}
            onPress={() => {
              if (authSessionId !== useAuthStore.getState().sessionId) return;
              haptics.selection();
              requestCall.mutate({
                accountId: authSessionId,
                callId: record.sessionId,
                version: getSamvadSessionVersion(),
              });
            }}
          />
          {requestCall.variables?.accountId === authSessionId &&
          requestCall.variables.callId === record.sessionId ? (
            requestCall.isSuccess ? (
              <Text style={styles.meta}>
                Request recorded, or already requested today.
              </Text>
            ) : requestCall.isError ? (
              <Text accessibilityRole="alert" style={styles.meta}>
                Could not send the request. Please try again.
              </Text>
            ) : null
          ) : null}
          <Button
            title="Report caller"
            variant="secondary"
            onPress={() => {
              haptics.selection();
              router.push({
                pathname: appRoutes.callReport.path,
                params: { sessionId: record.sessionId },
              });
            }}
            testID="host-call-report-caller"
          />
        </>
      )}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { gap: 12 },
  title: {
    color: ui.color.text.primary,
    fontFamily: ui.font.semibold,
    fontSize: 24,
  },
  name: {
    color: ui.color.text.primary,
    fontFamily: ui.font.semibold,
    fontSize: 17,
  },
  meta: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: 14,
  },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  rowCopy: { flex: 1, gap: 4 },
  amount: {
    color: ui.color.brand.primary,
    fontFamily: ui.font.semibold,
    fontSize: 16,
  },
  detailLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  value: {
    color: ui.color.text.primary,
    fontFamily: ui.font.semibold,
    fontSize: 15,
  },
});
