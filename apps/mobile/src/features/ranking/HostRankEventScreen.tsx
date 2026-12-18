import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { ScrollScreen } from '@/components/layout';
import { Button } from '@/components/ui/controls';
import { BackHeader } from '@/components/ui/navigation';
import {
  Card,
  ErrorState,
  RankBadge,
  Skeleton,
} from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import { appRoutes } from '@/navigation/routes';
import { useAuthStore } from '@/store/auth.store';
import { getHostRankEvent, type HostRankEvent } from './host-rank.api';

const badgeRank = {
  STARTER: 'bronze',
  ACTIVE: 'silver',
  PRO: 'gold',
  EXPERT: 'platinum',
  ELITE: 'diamond',
} as const;

const reason = (event: HostRankEvent) => {
  switch (event.trigger) {
    case 'CALL':
      return event.direction === 'INCREASED'
        ? 'Your qualifying call minutes reached a new level threshold.'
        : 'Your call ended with a level change. View your current level and rules below.';
    case 'FEEDBACK':
      return event.direction === 'INCREASED'
        ? 'Your recent caller rating and rated-call count met the level requirements.'
        : 'Your recent caller rating no longer meets the previous level requirement.';
    case 'RATING_EXPIRY':
      return 'Older ratings left the 90-day rating window.';
    case 'METRICS_RECONCILIATION':
      return 'Your saved call minutes and ratings were checked against the level rules.';
  }
};

export function HostRankEventScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ eventId?: string | string[] }>();
  const eventId =
    typeof params.eventId === 'string' && /^[a-f\d]{24}$/i.test(params.eventId)
      ? params.eventId.toLowerCase()
      : undefined;
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const event = useQuery({
    enabled: sessionId !== null && role === 'host' && eventId !== undefined,
    queryKey: ['host-rank-event', sessionId, role, eventId],
    queryFn: ({ signal }) => getHostRankEvent(eventId ?? '', signal),
  });

  return (
    <ScrollScreen testID="host-rank-event-screen">
      <BackHeader
        title="Level update"
        onPress={() => {
          router.replace(appRoutes.hostNotifications.path);
        }}
      />
      {eventId === undefined ? (
        <ErrorState
          title="Rank update unavailable"
          message="Open this update from your notifications."
        />
      ) : null}
      {eventId !== undefined && event.isPending ? (
        <Card>
          <Skeleton lines={5} />
        </Card>
      ) : null}
      {eventId !== undefined && event.isError ? (
        <ErrorState
          title="Could not load level update"
          message={
            event.error instanceof Error
              ? event.error.message
              : 'Please try again.'
          }
          onRetry={() => {
            void event.refetch();
          }}
        />
      ) : null}
      {event.data ? (
        <View style={styles.stack}>
          <Card>
            <Text style={styles.title}>
              {'Level '}
              {event.data.direction === 'INCREASED' ? 'increased' : 'decreased'}
            </Text>
            <RankBadge
              label={event.data.newLevel}
              rank={badgeRank[event.data.newLevel]}
            />
            <Text style={styles.body}>
              From {event.data.previousLevel} to {event.data.newLevel}
            </Text>
            <Text style={styles.body}>{reason(event.data)}</Text>
            <Text style={styles.body}>
              {String(event.data.qualifyingMinutes)}
              {' qualifying minutes · '}
              {String(event.data.ratedCallsCount)} rated calls
            </Text>
            <Text style={styles.body}>
              {'90-day rating: '}
              {event.data.rolling90DayRating === null
                ? 'Not available'
                : event.data.rolling90DayRating.toFixed(2)}
            </Text>
          </Card>
          <Button
            title="View current level and rules"
            onPress={() => {
              router.replace(appRoutes.hostRankDetails.path);
            }}
          />
        </View>
      ) : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: ui.spacing[3] },
  title: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  body: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
    marginTop: ui.spacing[2],
  },
});
