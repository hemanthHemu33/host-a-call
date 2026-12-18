import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { normalizeApiError } from '@connecto/domain';
import { ScrollScreen } from '@/components/layout';
import { Button } from '@/components/ui/controls';
import {
  Banner,
  ConfirmationDialog,
  InlineError,
} from '@/components/ui/feedback';
import { BackHeader } from '@/components/ui/navigation';
import { Card, ErrorState, Skeleton } from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import { clearFirebasePhoneSession } from '@/features/auth/firebase-phone-auth';
import { persistAuthSnapshot } from '@/features/auth/auth.storage';
import { clearSamvadTokens } from '@/features/auth/samvad-session.storage';
import { useHaptics } from '@/motion/MotionProvider';
import { clearNavigationSession } from '@/navigation/navigation-store';
import { appRoutes } from '@/navigation/routes';
import { replaceAppRoute } from '@/navigation/typed-navigation';
import { getAuthSnapshot, useAuthStore } from '@/store/auth.store';
import { deleteHostAccount, getHostDeletionState } from './host-account.api';

const money = (paise: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);

const reasonMessage = {
  active_call: 'End the active call before deleting your account.',
  unsettled_call: 'Wait for the recent call to finish settling.',
  payout_in_progress:
    'Wait for the in-progress withdrawal to finish or contact support.',
} as const;

export function HostDeleteAccountScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const haptics = useHaptics();
  const hostId = useAuthStore((state) => state.sessionId);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const state = useQuery({
    queryKey: ['host-account', 'deletion', hostId],
    enabled: hostId !== null,
    queryFn: ({ signal }) => getHostDeletionState(signal),
    refetchOnMount: 'always',
  });
  const deletion = useMutation({
    mutationFn: deleteHostAccount,
    onSuccess: async () => {
      try {
        await clearSamvadTokens();
        await clearFirebasePhoneSession();
      } finally {
        const route = clearNavigationSession();
        await persistAuthSnapshot(getAuthSnapshot());
        queryClient.clear();
        haptics.success();
        replaceAppRoute(router, route);
      }
    },
    onError: () => {
      haptics.reject();
      void state.refetch();
    },
  });

  return (
    <ScrollScreen testID="host-delete-account-screen">
      <BackHeader
        title="Delete account"
        onPress={() => {
          replaceAppRoute(router, appRoutes.hostSettings.path);
        }}
      />
      <Banner
        title="Read before continuing"
        tone="warning"
        message="Account deletion is permanent. Your profile and access will be removed. Completed withdrawals and required financial records remain in the service records."
      />
      {state.isPending ? (
        <Card>
          <Skeleton lines={5} />
        </Card>
      ) : null}
      {state.isError ? (
        <ErrorState
          title="Could not check account"
          message={normalizeApiError(state.error).message}
          onRetry={() => {
            void state.refetch();
          }}
        />
      ) : null}
      {state.data ? (
        <Card>
          <View style={{ gap: ui.spacing[3] }}>
            <Text
              style={{
                color: ui.color.text.primary,
                fontSize: 20,
                fontWeight: '700',
              }}
            >
              Close your Host account
            </Text>
            <Text style={{ color: ui.color.text.secondary }}>
              Remaining earnings: {money(state.data.forfeitablePaise)}
            </Text>
            <Text style={{ color: ui.color.text.secondary }}>
              If you continue, this amount will be forfeited and will not be
              paid out.
            </Text>
            {state.data.reasons.map((reason) => (
              <Banner
                key={reason}
                title="Deletion unavailable"
                message={reasonMessage[reason]}
                tone="warning"
              />
            ))}
            {state.data.eligible ? (
              <Button
                title="Delete account"
                variant="destructive"
                loading={deletion.isPending}
                onPress={() => {
                  setConfirmVisible(true);
                }}
              />
            ) : (
              <Button
                title="Refresh status"
                variant="secondary"
                loading={state.isFetching}
                onPress={() => {
                  void state.refetch();
                }}
              />
            )}
          </View>
        </Card>
      ) : null}
      {deletion.isError ? (
        <InlineError message={normalizeApiError(deletion.error).message} />
      ) : null}
      <ConfirmationDialog
        title="Delete your Host account?"
        confirmLabel="Delete permanently"
        destructive
        message={`Your remaining earnings of ${money(state.data?.forfeitablePaise ?? 0)} will be forfeited and cannot be recovered. Your sessions will end immediately.`}
        visible={confirmVisible}
        onCancel={() => {
          setConfirmVisible(false);
        }}
        onConfirm={() => {
          setConfirmVisible(false);
          if (state.data) deletion.mutate(state.data.forfeitablePaise);
        }}
      />
    </ScrollScreen>
  );
}
