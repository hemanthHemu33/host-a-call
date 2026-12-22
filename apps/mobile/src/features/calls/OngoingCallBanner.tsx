import { useRouter } from 'expo-router';
import { Phone } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuthStore } from '@/store/auth.store';
import { ui } from '@/components/ui/theme';
import { useLiveCallStore } from './voice-call.state';

export function OngoingCallBanner({ route }: { route: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const session = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const status = useAuthStore((state) => state.accountStatus);
  const call = useLiveCallStore((state) => state.active);
  const media = useLiveCallStore((state) => state.media);

  if (
    session === null ||
    status !== 'active' ||
    (role !== 'host' && role !== 'customer') ||
    (!route.startsWith('/(host)/') &&
      !route.startsWith('/(customer)/') &&
      !route.startsWith('/legal/')) ||
    call === null ||
    ['ENDED', 'REJECTED', 'MISSED', 'FAILED'].includes(call.state) ||
    (media !== null &&
      ['ENDED', 'REJECTED', 'MISSED', 'FAILED'].includes(media.state))
  )
    return null;

  const target =
    call.state === 'RINGING'
      ? role === 'host'
        ? '/call/incoming'
        : '/call/outgoing'
      : '/call/voice';

  return (
    <View
      pointerEvents="box-none"
      style={[styles.container, { top: insets.top + 8 }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Return to ongoing call"
        onPress={() => {
          router.push(target);
        }}
        style={styles.banner}
        testID="ongoing-call-return"
      >
        <Phone color={ui.color.text.inverse} size={20} />
        <View style={styles.copy}>
          <Text style={styles.title}>
            {media?.state === 'ACTIVE_VIDEO'
              ? 'Video call in progress'
              : 'Call in progress'}
          </Text>
          <Text style={styles.subtitle}>Tap to return to your call</Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 20,
    elevation: 20,
  },
  banner: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primary,
    borderRadius: 18,
    elevation: 4,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  copy: { flex: 1 },
  title: { color: ui.color.text.inverse, fontSize: 14, fontWeight: '700' },
  subtitle: { color: ui.color.text.inverse, fontSize: 12 },
});
