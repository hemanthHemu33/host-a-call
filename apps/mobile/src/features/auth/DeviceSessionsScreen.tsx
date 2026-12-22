import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { ScrollScreen } from '@/components/layout';
import { Button } from '@/components/ui/controls';
import { ConfirmationDialog, InlineError } from '@/components/ui/feedback';
import { BackHeader } from '@/components/ui/navigation';
import {
  Card,
  ErrorState,
  Skeleton,
  StatusBadge,
} from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import { useHaptics } from '@/motion/MotionProvider';
import { appRoutes } from '@/navigation/routes';
import { useAuthStore } from '@/store/auth.store';
import { getDeviceSessions, revokeDeviceSession } from './device-sessions.api';
import { getSamvadSessionVersion } from './samvad-session.storage';

const dateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const platformLabel = {
  android: 'Android',
  ios: 'iOS',
  web: 'Web',
  unknown: 'Unknown platform',
};

export function DeviceSessionsScreen() {
  const router = useRouter();
  const haptics = useHaptics();
  const accountId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const enabled =
    accountId !== null && (role === 'host' || role === 'customer');
  const [target, setTarget] = useState<{ id: string; version: number } | null>(
    null,
  );
  const submitting = useRef(false);
  const query = useQuery({
    queryKey: ['account', accountId ?? 'signed-out', 'device-sessions'],
    enabled,
    queryFn: async ({ signal }) => {
      const result = await getDeviceSessions(signal);
      if (useAuthStore.getState().sessionId !== accountId)
        throw new Error('Your account changed. Reopen Settings.');
      return result;
    },
  });
  const mutation = useMutation({
    mutationFn: async ({ id, version }: { id: string; version: number }) => {
      if (useAuthStore.getState().sessionId !== accountId || accountId === null)
        throw new Error('Sign in again to manage devices.');
      return revokeDeviceSession(id, version);
    },
    retry: false,
    onSuccess: () => {
      haptics.success();
    },
    onError: () => {
      haptics.warning();
    },
    onSettled: () => {
      submitting.current = false;
    },
  });
  const open = (id: string) => {
    if (submitting.current) return;
    haptics.selection();
    mutation.reset();
    setTarget({ id, version: getSamvadSessionVersion() });
  };
  return (
    <ScrollScreen testID="device-sessions-screen" contentStyle={styles.content}>
      <BackHeader
        title="Devices and sessions"
        onPress={() => {
          router.replace(
            role === 'host'
              ? appRoutes.hostSettings.path
              : appRoutes.customerSettings.path,
          );
        }}
      />
      <Text style={styles.body}>
        Only your newest sign-in stays active. Signing in on another device
        signs this device out.
      </Text>
      {!enabled ? (
        <ErrorState
          title="Sign in to manage devices"
          message="Your account is signed out."
          retryLabel="Sign in"
          onRetry={() => {
            router.replace(appRoutes.authLogin.path);
          }}
        />
      ) : query.isPending ? (
        <Skeleton lines={4} />
      ) : query.isError ? (
        <ErrorState
          title="Could not load devices"
          message="Check your connection and try again."
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : (
        <>
          {query.data.map((session) => (
            <Card key={session.id} style={styles.card}>
              <Text accessibilityRole="header" style={styles.title}>
                {session.deviceName}
              </Text>
              <StatusBadge label="This device" tone="success" />
              <Text style={styles.body}>{platformLabel[session.platform]}</Text>
              <Text style={styles.body}>
                Signed in: {dateTime.format(new Date(session.createdAt))}
              </Text>
              <Text style={styles.body}>
                Last recorded activity:{' '}
                {dateTime.format(new Date(session.lastSeenAt))}
              </Text>
              <Button
                title="Sign out this device"
                variant="secondary"
                disabled={mutation.isPending}
                onPress={() => {
                  open(session.id);
                }}
              />
            </Card>
          ))}
          <Button
            title="Sign out all devices"
            variant="destructive"
            disabled={mutation.isPending}
            loading={mutation.isPending}
            onPress={() => {
              open('all');
            }}
          />
        </>
      )}
      <Text style={styles.body}>
        Signing out ends any affected call. Only actual billable usage is
        charged. Your account, remaining balance and history stay available when
        you sign in again.
      </Text>
      {mutation.isError ? (
        <InlineError message="Could not confirm sign-out. Refresh to check your session before trying again." />
      ) : null}
      {mutation.isError ? (
        <Button
          title="Refresh session"
          variant="secondary"
          onPress={() => {
            void query.refetch();
          }}
        />
      ) : null}
      <ConfirmationDialog
        visible={target !== null}
        title={
          target?.id === 'all'
            ? 'Sign out all devices?'
            : 'Sign out this device?'
        }
        confirmLabel="Sign out"
        destructive
        message="Any affected call will end and only actual billable usage will be charged. You will need to sign in again."
        onCancel={() => {
          setTarget(null);
        }}
        onConfirm={() => {
          if (target === null || submitting.current) return;
          submitting.current = true;
          setTarget(null);
          mutation.mutate(target);
        }}
      />
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: ui.spacing[3] },
  content: { gap: ui.spacing[4] },
  title: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
  },
  body: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
});
