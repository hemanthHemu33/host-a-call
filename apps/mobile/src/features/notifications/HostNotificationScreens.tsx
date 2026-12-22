import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { KeyboardScreen, ScrollScreen } from '@/components/layout';
import { Button } from '@/components/ui/controls';
import { Banner, InlineError } from '@/components/ui/feedback';
import { SwitchRow } from '@/components/ui/fields';
import { BackHeader, SectionHeader } from '@/components/ui/navigation';
import {
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusBadge,
} from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import { appRoutes } from '@/navigation/routes';
import {
  pushAppRoute,
  replaceAppRoute,
  type AppNavigationTarget,
} from '@/navigation/typed-navigation';
import { useHaptics } from '@/motion/MotionProvider';
import type {
  AccountNotification,
  NotificationPushPreferences,
} from './notifications.api';
import {
  useAccountNotifications,
  useAccountNotificationPreferences,
  useReadAccountNotification,
  useReadAllAccountNotifications,
  useSaveAccountNotificationPreferences,
  useUnreadAccountNotificationCount,
} from './notifications.hooks';
import { useDeviceNotificationPermission } from './notification-permission';

export const hostNotificationTarget = (
  item: AccountNotification,
): AppNavigationTarget => {
  if (item.destination === 'support-ticket' && item.resourceId) {
    return {
      pathname: appRoutes.hostSupportTicket.path,
      params: { ticketId: item.resourceId },
    };
  }
  if (item.destination === 'calls' && item.resourceId) {
    return {
      pathname: appRoutes.hostCallDetail.path,
      params: { callId: item.resourceId },
    };
  }
  if (item.destination === 'rank-change' && item.resourceId) {
    return {
      pathname: appRoutes.hostRankEvent.path,
      params: { eventId: item.resourceId },
    };
  }
  if (item.destination === 'payouts' && item.resourceId) {
    return {
      pathname: appRoutes.hostWithdrawalDetail.path,
      params: { payoutId: item.resourceId },
    };
  }
  switch (item.destination) {
    case 'home':
      return appRoutes.hostDashboard.path;
    case 'calls':
      return appRoutes.hostCalls.path;
    case 'profile':
      return appRoutes.hostProfile.path;
    case 'referrals':
      return appRoutes.hostReferrals.path;
    case 'earnings':
      return appRoutes.hostEarnings.path;
    case 'payouts':
      return appRoutes.hostWithdrawal.path;
    case 'settings':
      return appRoutes.hostSettings.path;
    case 'support-ticket':
      return appRoutes.hostSupport.path;
    case 'host-approval':
      return appRoutes.hostOnboardingApplicationStates.path;
    default:
      return appRoutes.hostNotifications.path;
  }
};

const categories: { key: keyof NotificationPushPreferences; label: string }[] =
  [
    { key: 'payment', label: 'Payments' },
    { key: 'call', label: 'Calls' },
    { key: 'safety', label: 'Safety' },
    { key: 'referral', label: 'Referrals' },
    { key: 'support', label: 'Support' },
    { key: 'platform', label: 'Platform updates' },
    { key: 'offers', label: 'Offers' },
  ];

export function HostNotificationCenterScreen() {
  const router = useRouter();
  const haptics = useHaptics();
  const query = useAccountNotifications();
  const count = useUnreadAccountNotificationCount();
  const read = useReadAccountNotification();
  const readAll = useReadAllAccountNotifications();

  return (
    <ScrollScreen testID="host-notifications-screen">
      <BackHeader
        title="Notifications"
        onPress={() => {
          replaceAppRoute(router, appRoutes.hostProfile.path);
        }}
      />
      <SectionHeader
        title="Notification centre"
        subtitle={`${String(count.data ?? 0)} unread`}
        actionLabel="Preferences"
        onAction={() => {
          pushAppRoute(router, appRoutes.hostNotificationPreferences.path);
        }}
      />
      {(count.data ?? 0) > 0 ? (
        <Button
          title="Mark all read"
          onPress={() => {
            readAll.mutate(undefined, {
              onSuccess: () => {
                haptics.selection();
              },
            });
          }}
        />
      ) : null}
      {readAll.isError ? (
        <InlineError message="Could not mark all notifications read. Please retry." />
      ) : null}
      {query.isPending ? (
        <Card>
          <Skeleton lines={5} />
        </Card>
      ) : null}
      {query.isError ? (
        <ErrorState
          title="Could not load notifications"
          message="Please try again."
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : null}
      {query.data?.length === 0 ? (
        <EmptyState
          title="No notifications"
          message="Your account updates will appear here."
        />
      ) : null}
      <View style={styles.stack}>
        {query.data?.map((item) => (
          <Card key={item.id}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.title}
              testID={`host-notification-${item.id}`}
              onPress={() => {
                const navigate = () => {
                  pushAppRoute(router, hostNotificationTarget(item));
                };
                if (item.readAtIso) navigate();
                else read.mutate(item.id, { onSettled: navigate });
              }}
            >
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.body}>{item.body}</Text>
                  <Text style={styles.meta}>
                    {new Date(item.createdAtIso).toLocaleString('en-IN')}
                  </Text>
                </View>
                <StatusBadge
                  label={item.readAtIso ? 'Read' : 'Unread'}
                  tone={item.readAtIso ? 'success' : 'warning'}
                />
              </View>
            </Pressable>
          </Card>
        ))}
      </View>
      {query.hasNextPage ? (
        <Button
          title="Load more"
          loading={query.isFetchingNextPage}
          onPress={() => {
            void query.fetchNextPage();
          }}
        />
      ) : null}
    </ScrollScreen>
  );
}

export function HostNotificationPreferencesScreen() {
  const router = useRouter();
  const query = useAccountNotificationPreferences();
  const save = useSaveAccountNotificationPreferences();
  const [draft, setDraft] = useState<NotificationPushPreferences | null>(null);
  const { permission, enable } = useDeviceNotificationPermission();
  const current = draft ?? query.data;

  return (
    <KeyboardScreen
      testID="host-notification-preferences-screen"
      bottomAction={
        <Button
          title="Save preferences"
          loading={save.isPending}
          onPress={() => {
            if (current)
              save.mutate(current, {
                onSuccess: () => {
                  setDraft(null);
                },
              });
          }}
        />
      }
    >
      <BackHeader
        title="Notification preferences"
        onPress={() => {
          replaceAppRoute(router, appRoutes.hostNotifications.path);
        }}
      />
      <Banner
        title="System status"
        tone="info"
        message={`System permission is currently ${permission}. Push alerts also depend on the categories selected below.`}
      />
      {permission === 'denied' ? (
        <Button
          title="Enable device alerts"
          onPress={() => {
            void enable();
          }}
        />
      ) : null}
      {query.isPending ? (
        <Card>
          <Skeleton lines={7} />
        </Card>
      ) : null}
      {query.isError ? (
        <ErrorState
          title="Could not load preferences"
          message="Please try again."
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : null}
      {current ? (
        <Card>
          {categories.map(({ key, label }) => (
            <SwitchRow
              key={key}
              label={label}
              testID={`host-pref-${key}`}
              value={current[key]}
              onValueChange={(value) => {
                setDraft((previous) => ({
                  ...(previous ?? current),
                  [key]: value,
                }));
              }}
            />
          ))}
        </Card>
      ) : null}
      {save.isError ? (
        <InlineError message="Preferences could not be saved. Please retry." />
      ) : null}
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: ui.spacing[3] },
  row: { flexDirection: 'row', gap: ui.spacing[2] },
  flex: { flex: 1 },
  title: {
    color: ui.color.text.primary,
    fontFamily: ui.font.semibold,
    fontSize: 16,
  },
  body: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: 14,
    marginTop: ui.spacing[1],
  },
  meta: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: 12,
    marginTop: ui.spacing[2],
  },
});
