import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { ScrollScreen } from '@/components/layout';
import { BackHeader } from '@/components/ui';
import {
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
} from '@/components/ui/surfaces';
import {
  getSamvadCallHistoryDetail,
  getSamvadHostCallHistoryDetail,
} from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';
import { safetyKeys } from '@/features/safety/safety.hooks';
import { appRoutes } from '@/navigation/routes';
import { useAuthStore } from '@/store/auth.store';

import { CallReportComposer } from './CallReportComposer';
import { getActiveCall } from './voice-call.api';

export function CallReportScreen() {
  const params = useLocalSearchParams<{ sessionId?: string | string[] }>();
  const sessionId =
    typeof params.sessionId === 'string' ? params.sessionId : null;
  const router = useRouter();
  const queryClient = useQueryClient();
  const role = useAuthStore((state) => state.role);
  const query = useQuery({
    enabled: sessionId !== null && (role === 'customer' || role === 'host'),
    queryKey: ['safety', 'report-context', role, sessionId],
    queryFn: async ({ signal }) => {
      if (sessionId === null) throw new Error('A call is required.');
      const active =
        role === 'customer'
          ? await getActiveCall(signal).catch(() => null)
          : null;
      if (active?.sessionId === sessionId) {
        return {
          callId: sessionId,
          connectedDurationMs: active.acceptedAt
            ? Math.max(0, Date.now() - new Date(active.acceptedAt).getTime())
            : 0,
          reportedUserId: active.peerId,
          reportedUserName: active.peerDisplayName ?? 'this host',
          mediaMode: 'voice' as const,
          sessionId,
          active: true,
        };
      }
      const call =
        role === 'host'
          ? (
              await withSamvadTokenRefresh((token) =>
                getSamvadHostCallHistoryDetail(token, sessionId, signal),
              )
            ).result
          : (
              await withSamvadTokenRefresh((token) =>
                getSamvadCallHistoryDetail(token, sessionId, signal),
              )
            ).result;
      return {
        callId: sessionId,
        connectedDurationMs: (call.voiceSeconds + call.videoSeconds) * 1_000,
        reportedUserId: call.peerId,
        reportedUserName:
          call.peerDisplayName ??
          (role === 'host' ? 'this caller' : 'this host'),
        mediaMode:
          call.videoSeconds > 0 ? ('video' as const) : ('voice' as const),
        sessionId,
        active: false,
      };
    },
    retry: 1,
  });
  const returnTo = () => {
    if (query.data?.active) {
      router.replace(appRoutes.callVoice.path);
    } else if (sessionId && role === 'host') {
      router.replace({
        pathname: appRoutes.hostCallDetail.path,
        params: { callId: sessionId },
      });
    } else if (sessionId) {
      router.replace({
        pathname: appRoutes.customerCallDetail.path,
        params: { callId: sessionId },
      });
    } else {
      router.replace(
        role === 'host'
          ? appRoutes.hostRecent.path
          : appRoutes.customerCalls.path,
      );
    }
  };

  return (
    <ScrollScreen testID="call-report-screen">
      <BackHeader onPress={returnTo} title="Report call" />
      {(role !== 'customer' && role !== 'host') || sessionId === null ? (
        <EmptyState
          title="Call unavailable"
          message="Open a call to send a safety report."
        />
      ) : query.isPending ? (
        <Card>
          <Skeleton lines={5} />
        </Card>
      ) : query.isError ? (
        <ErrorState
          title="Could not load call"
          message="Try loading this call again before reporting it."
          onRetry={() => void query.refetch()}
        />
      ) : query.data ? (
        <CallReportComposer
          context={query.data}
          onCancel={returnTo}
          onSupport={
            role === 'customer'
              ? () => {
                  router.push({
                    pathname: appRoutes.customerSupport.path,
                    params: { callId: sessionId },
                  });
                }
              : undefined
          }
          onSubmitted={() => {
            void queryClient.invalidateQueries({
              queryKey: safetyKeys.reports,
            });
            returnTo();
          }}
          showSubmitAndEnd={false}
        />
      ) : null}
    </ScrollScreen>
  );
}
