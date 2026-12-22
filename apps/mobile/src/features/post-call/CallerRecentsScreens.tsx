import { useQuery } from '@tanstack/react-query';
import { useFocusedQueryRefresh } from '@/data/focused-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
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
  getSamvadCallHistory,
  getSamvadCallHistoryDetail,
  SamvadApiError,
  type SamvadCallHistoryItem,
  type SamvadCallHistoryPage,
} from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';
import {
  useBlockedUserStatusQuery,
  useBlockUserMutation,
} from '@/features/safety/safety.hooks';
import { useHaptics } from '@/motion/MotionProvider';
import { appRoutes } from '@/navigation/routes';
import { useAuthStore } from '@/store/auth.store';
import { useCursorWindow } from '@/data/cursor-window';
import { useCallerConnections } from '@/features/connections/connections.hooks';
import type { CallerConnection } from '@/features/connections/connections.api';
import { LiveFeedbackCard } from './LiveFeedbackCard';

const historyKey = ['caller', 'recents'] as const;

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));

const formatDuration = (seconds: number) =>
  `${String(Math.floor(seconds / 60))}m ${String(seconds % 60)}s`;

const stateLabel: Record<SamvadCallHistoryItem['state'], string> = {
  ENDED: 'Completed',
  FAILED: 'Failed',
  MISSED: 'Missed',
  REJECTED: 'Declined',
};

type RecentRow =
  | { kind: 'connection'; connection: CallerConnection }
  | { kind: 'connections-status' }
  | { kind: 'history-header' }
  | { kind: 'call'; call: SamvadCallHistoryItem };

const presenceLabel = {
  ONLINE: 'Online',
  BUSY: 'Busy',
  OFFLINE: 'Offline',
  DELETING: 'Unavailable',
} as const;

export function CallerRecentsScreen() {
  const router = useRouter();
  const focusedSession = useRef<string | null>(null);
  const list = useRef<FlatList<RecentRow>>(null);
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const connections = useCallerConnections();
  const haptics = useHaptics();
  const insets = useSafeAreaInsets();
  const { gutter } = useResponsiveLayout();
  const query = useCursorWindow({
    enabled: sessionId !== null && role === 'customer',
    queryKey: [...historyKey, sessionId],
    sessionId,
    loadPage: async (cursor, signal): Promise<SamvadCallHistoryPage> =>
      (
        await withSamvadTokenRefresh(
          (token) =>
            getSamvadCallHistory(token, cursor?.before, signal, cursor?.after),
          signal,
        )
      ).result,
  });
  const records = useMemo(
    () => query.data?.pages.flatMap((page) => page.items) ?? [],
    [query.data],
  );
  useEffect(() => {
    if (query.generation > 0 || connections.query.generation > 0)
      list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [
    query.generation,
    query.revision,
    connections.query.generation,
    connections.query.revision,
  ]);
  const refetchHistory = query.refetch;
  const refetchConnections = connections.query.refetch;
  useFocusEffect(
    useCallback(() => {
      if (sessionId === null) return;
      if (focusedSession.current === sessionId)
        void Promise.all([refetchHistory(), refetchConnections()]);
      focusedSession.current = sessionId;
    }, [refetchHistory, refetchConnections, sessionId]),
  );
  const rows: RecentRow[] = [
    ...connections.records.map((connection) => ({
      kind: 'connection' as const,
      connection,
    })),
    { kind: 'connections-status' },
    { kind: 'history-header' },
    ...records.map((call) => ({ kind: 'call' as const, call })),
  ];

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
        data={rows}
        keyExtractor={(item) =>
          item.kind === 'connection'
            ? `connection:${item.connection.hostId}`
            : item.kind === 'call'
              ? `call:${item.call.sessionId}`
              : item.kind
        }
        ListHeaderComponent={
          <>
            <Text accessibilityRole="header" style={styles.title}>
              Recents
            </Text>
            <Text accessibilityRole="header" style={styles.name}>
              Connections
            </Text>
            {connections.query.hasPreviousPage &&
            !connections.query.isFetchPreviousPageError ? (
              <Button
                title="Load newer connections"
                variant="secondary"
                testID="connections-load-newer"
                loading={connections.query.isFetchingPreviousPage}
                disabled={
                  connections.query.isFetching || connections.query.isError
                }
                onPress={() => {
                  void connections.query.fetchPreviousPage();
                }}
              />
            ) : connections.query.isFetchPreviousPageError ? (
              <ErrorState
                title="Could not load newer connections"
                message="Your saved connections remain available. Please retry."
                onRetry={() => {
                  void connections.query.fetchPreviousPage();
                }}
              />
            ) : null}
          </>
        }
        ListFooterComponent={
          records.length === 0 && query.isPending ? (
            <Card>
              <Skeleton lines={6} />
            </Card>
          ) : query.isError && !query.isFetchPreviousPageError ? (
            <ErrorState
              message={
                query.isFetchNextPageError
                  ? 'More calls could not be loaded.'
                  : 'Your calls could not be loaded. Please try again.'
              }
              onRetry={() => {
                if (query.isFetchNextPageError)
                  void query.fetchNextPage({ cancelRefetch: false });
                else void query.refetch();
              }}
              title="Could not load recents"
            />
          ) : records.length === 0 &&
            !query.hasNextPage &&
            !query.hasPreviousPage ? (
            <EmptyState
              message="Your calls will appear here after your first conversation."
              title="No recents yet"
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
          connections.removal.reset();
          void Promise.all([query.refetch(), connections.query.refetch()]);
        }}
        refreshing={
          (query.isRefetching && !query.isFetchingNextPage) ||
          (connections.query.isRefetching &&
            !connections.query.isFetchingNextPage)
        }
        renderItem={({ item: row }) => {
          if (row.kind === 'history-header')
            return (
              <>
                <Text accessibilityRole="header" style={styles.name}>
                  Call history
                </Text>
                {query.hasPreviousPage && !query.isFetchPreviousPageError ? (
                  <Button
                    title="Load newer calls"
                    variant="secondary"
                    testID="recents-load-newer"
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
              </>
            );
          if (row.kind === 'connections-status')
            return (
              <>
                {connections.query.isPending ? (
                  <Card>
                    <Skeleton lines={3} />
                  </Card>
                ) : connections.query.isError &&
                  !connections.query.isFetchPreviousPageError ? (
                  <ErrorState
                    title="Could not load connections"
                    message="Your saved connections could not be loaded. Please try again."
                    onRetry={() => {
                      if (connections.query.isFetchNextPageError)
                        void connections.query.fetchNextPage({
                          cancelRefetch: false,
                        });
                      else void connections.query.refetch();
                    }}
                  />
                ) : connections.records.length === 0 &&
                  !connections.query.hasNextPage &&
                  !connections.query.hasPreviousPage ? (
                  <EmptyState
                    title="No connections yet"
                    message="Choose Talk again after a completed call to save a connection."
                  />
                ) : null}
                {connections.query.hasNextPage && !connections.query.isError ? (
                  <Button
                    title="Load more connections"
                    variant="secondary"
                    testID="connections-load-more"
                    loading={connections.query.isFetchingNextPage}
                    disabled={connections.query.isFetching}
                    onPress={() => {
                      void connections.query.fetchNextPage({
                        cancelRefetch: false,
                      });
                    }}
                  />
                ) : null}
                {connections.removal.isError ? (
                  <ErrorState
                    title="Could not confirm removal"
                    message="Refresh your connections before trying again."
                    onRetry={() => {
                      connections.removal.reset();
                      void connections.query.refetch();
                    }}
                  />
                ) : null}
              </>
            );
          if (row.kind === 'connection') {
            const connection = row.connection;
            const removing =
              connections.removal.isPending &&
              connections.removal.variables?.hostId === connection.hostId;
            return (
              <Card>
                <Text style={styles.name}>{connection.displayName}</Text>
                <Text style={styles.meta}>
                  {connection.languages.join(' · ')}
                </Text>
                <Text style={styles.meta}>
                  {presenceLabel[connection.presence]} · ₹
                  {connection.voiceRatePerMinInr.toFixed(2)}/min
                </Text>
                <Text style={styles.meta}>
                  Last saved call: {formatDate(connection.lastCallAt)}
                </Text>
                <View style={styles.row}>
                  <Button
                    title="Voice call"
                    accessibilityLabel={`Voice call ${connection.displayName}`}
                    hapticsEnabled={false}
                    disabled={connection.presence !== 'ONLINE' || removing}
                    testID={`connection-call-${connection.hostId}`}
                    onPress={() => {
                      if (sessionId !== useAuthStore.getState().sessionId)
                        return;
                      haptics.selection();
                      router.push({
                        pathname: appRoutes.callOutgoing.path,
                        params: {
                          discoveryHostId: connection.hostId,
                          discoveryAutoConnect: 'true',
                        },
                      });
                    }}
                  />
                  <Button
                    title="Remove"
                    accessibilityLabel={`Remove connection with ${connection.displayName}`}
                    hapticsEnabled={false}
                    variant="secondary"
                    loading={removing}
                    disabled={connections.removal.isPending}
                    testID={`connection-remove-${connection.hostId}`}
                    onPress={() => {
                      haptics.selection();
                      Alert.alert(
                        'Remove connection?',
                        'This removes the saved connection and its private video preferences. Your call history will remain.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Remove',
                            style: 'destructive',
                            onPress: () => {
                              if (
                                sessionId !== useAuthStore.getState().sessionId
                              )
                                return;
                              void connections.removal
                                .mutateAsync({
                                  hostId: connection.hostId,
                                  sessionId,
                                })
                                .then(() => {
                                  if (
                                    sessionId ===
                                    useAuthStore.getState().sessionId
                                  )
                                    haptics.success();
                                })
                                .catch(() => {
                                  if (
                                    sessionId ===
                                    useAuthStore.getState().sessionId
                                  )
                                    haptics.reject();
                                });
                            },
                          },
                        ],
                      );
                    }}
                  />
                </View>
              </Card>
            );
          }
          const item = row.call;
          return (
            <Card>
              <Pressable
                accessibilityLabel={`Call detail with ${item.peerDisplayName ?? 'Host'}`}
                accessibilityRole="button"
                onPress={() => {
                  if (sessionId !== useAuthStore.getState().sessionId) return;
                  haptics.selection();
                  router.push({
                    pathname: appRoutes.customerCallDetail.path,
                    params: { callId: item.sessionId },
                  });
                }}
                style={styles.row}
                testID={`call-row-${item.sessionId}`}
              >
                <View style={styles.rowCopy}>
                  <Text numberOfLines={1} style={styles.name}>
                    {item.peerDisplayName ?? 'Host'}
                  </Text>
                  <Text style={styles.meta}>
                    {formatDate(item.endedAt ?? item.requestedAt)}
                  </Text>
                  <Text style={styles.meta}>
                    {stateLabel[item.state]} ·{' '}
                    {formatDuration(item.voiceSeconds + item.videoSeconds)}
                  </Text>
                </View>
                <Text style={styles.amount}>
                  ₹{(item.amountPaise / 100).toFixed(2)}
                </Text>
              </Pressable>
            </Card>
          );
        }}
        testID="caller-recents-list"
      />
    </SafeAreaView>
  );
}

export function CallerCallDetailScreen() {
  const router = useRouter();
  const haptics = useHaptics();
  const block = useBlockUserMutation();
  const accountSessionId = useAuthStore((state) => state.sessionId);
  const params = useLocalSearchParams<{ callId?: string | string[] }>();
  const sessionId =
    typeof params.callId === 'string' &&
    params.callId.length > 0 &&
    params.callId.length <= 100
      ? params.callId
      : null;
  const role = useAuthStore((state) => state.role);
  const queryKey = [
    ...historyKey,
    accountSessionId,
    'detail',
    sessionId,
    role,
  ] as const;
  const query = useQuery({
    enabled:
      sessionId !== null && accountSessionId !== null && role === 'customer',
    queryFn: async ({ signal }) => {
      if (sessionId === null) throw new Error('Call ID required.');
      return (
        await withSamvadTokenRefresh(
          (token) => getSamvadCallHistoryDetail(token, sessionId, signal),
          signal,
        )
      ).result;
    },
    queryKey,
  });
  useFocusedQueryRefresh(query, queryKey);
  const record = query.data;
  const blocked = useBlockedUserStatusQuery(record?.peerId ?? null);
  const notFound =
    sessionId === null ||
    accountSessionId === null ||
    role !== 'customer' ||
    (query.error instanceof SamvadApiError && query.error.status === 404);

  return (
    <ScrollScreen testID="caller-call-detail-screen">
      <BackHeader
        onPress={() => {
          router.back();
        }}
        title="Call detail"
      />
      {notFound ? (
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
          onRetry={() => {
            void query.refetch();
          }}
          title="Could not load call"
        />
      ) : (
        <>
          <Card>
            <Text accessibilityRole="header" style={styles.title}>
              {record.peerDisplayName ?? 'Host'}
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
              <Text style={styles.meta}>Charged</Text>
              <Text style={styles.value}>
                ₹{(record.amountPaise / 100).toFixed(2)}
              </Text>
            </View>
            {record.isRefunded ? (
              <Text style={styles.refunded}>Refunded</Text>
            ) : null}
          </Card>
          <Button
            title="Call host"
            testID="caller-call-again"
            disabled={
              blocked.isPending || blocked.isError || blocked.data?.blocked
            }
            onPress={() => {
              if (accountSessionId !== useAuthStore.getState().sessionId)
                return;
              haptics.selection();
              router.push({
                pathname: appRoutes.callOutgoing.path,
                params: {
                  discoveryHostId: record.peerId,
                  discoveryAutoConnect: 'true',
                },
              });
            }}
          />
          {record.state === 'ENDED' ? (
            <LiveFeedbackCard
              sessionId={record.sessionId}
              onSupport={(issue) => {
                router.push({
                  pathname: appRoutes.customerSupport.path,
                  params: {
                    callId: record.sessionId,
                    ...(issue ? { issue } : {}),
                  },
                });
              }}
            />
          ) : null}
          <Button
            title="Report this call"
            variant="secondary"
            onPress={() => {
              haptics.selection();
              router.push({
                pathname: appRoutes.callReport.path,
                params: { sessionId: record.sessionId },
              });
            }}
            testID="caller-call-report"
          />
          {blocked.data?.blocked ? (
            <Text style={styles.meta}>You have blocked this host.</Text>
          ) : (
            <Button
              title="Block host"
              variant="secondary"
              loading={block.isPending}
              disabled={blocked.isPending || blocked.isError || block.isPending}
              onPress={() => {
                Alert.alert(
                  'Block this host?',
                  'This host will be removed from discovery and cannot start future calls with you.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Block',
                      style: 'destructive',
                      onPress: () => {
                        void block
                          .mutateAsync(record.peerId)
                          .then(() => {
                            haptics.success();
                          })
                          .catch(() => {
                            haptics.reject();
                          });
                      },
                    },
                  ],
                );
              }}
              testID="caller-call-block-host"
            />
          )}
          {blocked.isError || block.isError ? (
            <ErrorState
              title="Could not update blocks"
              message="Please try again."
              onRetry={() => {
                if (blocked.isError) void blocked.refetch();
                if (block.isError)
                  void block.mutateAsync(record.peerId).catch(() => undefined);
              }}
            />
          ) : null}
        </>
      )}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  amount: { color: ui.color.text.primary, fontSize: 16, fontWeight: '600' },
  detailLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 16,
  },
  meta: { color: ui.color.text.secondary, fontSize: 14, marginTop: 5 },
  name: { color: ui.color.text.primary, fontSize: 18, fontWeight: '600' },
  refunded: { color: ui.color.status.success, marginTop: 16 },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 4,
  },
  rowCopy: { flex: 1, paddingRight: 12 },
  screen: { flex: 1 },
  title: {
    color: ui.color.text.primary,
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 12,
  },
  value: { color: ui.color.text.primary, fontSize: 15, fontWeight: '600' },
});
