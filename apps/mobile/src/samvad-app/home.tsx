import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  CirclePlus,
  Home,
  PhoneCall,
  RefreshCw,
  Star,
  UserRound,
} from 'lucide-react-native';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  isUnauthorized,
  SamvadApiError,
  samvadApi,
  type SamvadCallerWallet,
  type SamvadDiscoveryHost,
} from '@/samvad/api';
import { routeForSamvadSession } from '@/samvad/auth-flow';
import { useSamvadAuthStore } from '@/samvad/auth-state';
import { clearSamvadTokens, withSamvadTokenRefresh } from '@/samvad/session';

const categories = ['All', 'Star', 'Relationship', 'Marriage', 'Confidence'];

const formatBalance = (wallet: SamvadCallerWallet | null) =>
  wallet === null ? '₹0' : `₹${wallet.totalUsableInr.toFixed(0)}`;

function HostCard({ host }: { host: SamvadDiscoveryHost }) {
  const online = host.presence.toUpperCase() === 'ONLINE';

  return (
    <View style={styles.hostCard}>
      <View style={styles.avatarWrap}>
        {host.avatarUrl === null ? (
          <Text style={styles.avatarInitial}>
            {host.displayName.slice(0, 1).toUpperCase()}
          </Text>
        ) : (
          <Image source={{ uri: host.avatarUrl }} style={styles.avatar} />
        )}
        <View
          style={[styles.presenceDot, online ? styles.online : styles.offline]}
        />
      </View>

      <View style={styles.hostCopy}>
        <View style={styles.nameRow}>
          <Text numberOfLines={1} style={styles.hostName}>
            {host.displayName}
          </Text>
          {host.rating === null ? null : (
            <View style={styles.rating}>
              <Star color="#f2a93b" fill="#f2a93b" size={13} />
              <Text style={styles.ratingText}>{host.rating.toFixed(1)}</Text>
            </View>
          )}
        </View>
        <Text numberOfLines={1} style={styles.hostMeta}>
          {host.languages.join(' · ') || 'English'}
        </Text>
        <Text numberOfLines={1} style={styles.hostCategory}>
          {host.categories[0] ?? 'Conversation'}
        </Text>
      </View>

      <View style={styles.callColumn}>
        <View style={[styles.callIcon, online ? null : styles.callIconOffline]}>
          <PhoneCall color="#fff" size={21} strokeWidth={2.4} />
        </View>
        <Text style={styles.rate}>₹{host.voiceRatePerMinInr}/min</Text>
      </View>
    </View>
  );
}

export default function CallerHomeScreen() {
  const router = useRouter();
  const session = useSamvadAuthStore((state) => state.session);
  const setAccountState = useSamvadAuthStore((state) => state.setAccountState);
  const setSession = useSamvadAuthStore((state) => state.setSession);
  const [hosts, setHosts] = useState<SamvadDiscoveryHost[]>([]);
  const [wallet, setWallet] = useState<SamvadCallerWallet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const initialLoadStartedRef = useRef(false);

  const loadHome = useCallback(
    async (refresh = false) => {
      if (session === null) {
        router.replace('/sign-in');
        return;
      }
      if (session.user.role !== 'CALLER') {
        router.replace(routeForSamvadSession(session));
        return;
      }

      await Promise.resolve();
      if (refresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const { result, tokens } = await withSamvadTokenRefresh(
          session.tokens,
          async (accessToken) => {
            const [nextHosts, nextWallet] = await Promise.all([
              samvadApi.getDiscoveryHosts(accessToken),
              samvadApi.getWallet(accessToken),
            ]);
            return { hosts: nextHosts, wallet: nextWallet };
          },
        );
        setHosts(result.hosts);
        setWallet(result.wallet);
        if (tokens.accessToken !== session.tokens.accessToken) {
          setSession({ ...session, tokens });
        }
      } catch (caught: unknown) {
        if (caught instanceof SamvadApiError && caught.accountState !== null) {
          setAccountState(caught.accountState);
          router.replace('/account-status');
          return;
        }
        if (isUnauthorized(caught)) {
          await clearSamvadTokens();
          setSession(null);
          router.replace('/sign-in');
          return;
        }
        setError(
          caught instanceof Error
            ? caught.message
            : 'Could not load your Connecto home.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [router, session, setAccountState, setSession],
  );

  useEffect(() => {
    if (initialLoadStartedRef.current) return;
    initialLoadStartedRef.current = true;
    const timer = setTimeout(() => {
      void loadHome();
    }, 0);

    return () => {
      clearTimeout(timer);
    };
  }, [loadHome]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
      <View style={styles.root}>
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              colors={['#c93674']}
              onRefresh={() => {
                void loadHome(true);
              }}
              refreshing={refreshing}
              tintColor="#c93674"
            />
          }
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Text style={styles.logo}>Connecto!</Text>
            <View style={styles.headerActions}>
              <View accessibilityLabel="Wallet balance" style={styles.wallet}>
                <Text style={styles.walletText}>{formatBalance(wallet)}</Text>
                <CirclePlus color="#2477d4" size={24} />
              </View>
              <Pressable
                accessibilityLabel="Open profile"
                accessibilityRole="button"
                onPress={() => {
                  router.push('/account');
                }}
                style={({ pressed }) => [
                  styles.profileButton,
                  pressed ? styles.pressed : null,
                ]}
              >
                <UserRound color="#fff" size={21} strokeWidth={2.5} />
              </Pressable>
            </View>
          </View>

          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Featured Experts</Text>
            <Pressable
              accessibilityLabel="Refresh experts"
              accessibilityRole="button"
              disabled={refreshing}
              onPress={() => void loadHome(true)}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <RefreshCw color="#a92a5f" size={20} />
            </Pressable>
          </View>

          <ScrollView
            horizontal
            contentContainerStyle={styles.categories}
            showsHorizontalScrollIndicator={false}
          >
            {categories.map((category, index) => (
              <View
                key={category}
                style={[styles.category, index === 0 && styles.categoryActive]}
              >
                <Text
                  style={[
                    styles.categoryText,
                    index === 0 && styles.categoryTextActive,
                  ]}
                >
                  {category}
                </Text>
              </View>
            ))}
          </ScrollView>

          {error === null ? null : (
            <View style={styles.errorCard}>
              <Text accessibilityRole="alert" style={styles.errorText}>
                {error}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  void loadHome();
                }}
              >
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          )}

          {loading ? (
            <View style={styles.loadingCard}>
              <ActivityIndicator color="#c93674" size="large" />
              <Text style={styles.loadingText}>Finding available experts…</Text>
            </View>
          ) : hosts.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No experts are online yet</Text>
              <Text style={styles.emptyBody}>
                Pull down to refresh when a Host becomes available.
              </Text>
            </View>
          ) : (
            <View style={styles.hostList}>
              {hosts.map((host) => (
                <HostCard host={host} key={host.id} />
              ))}
            </View>
          )}
        </ScrollView>

        <View style={styles.tabBar}>
          <View style={styles.tabActive}>
            <Home color="#c93674" fill="#c93674" size={25} />
            <Text style={styles.tabActiveText}>Home</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              router.push('/account');
            }}
            style={({ pressed }) => [
              styles.tab,
              pressed ? styles.pressed : null,
            ]}
          >
            <UserRound color="#786978" size={25} />
            <Text style={styles.tabText}>Profile</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  avatar: { height: '100%', width: '100%' },
  avatarInitial: { color: '#a92a5f', fontSize: 26, fontWeight: '800' },
  avatarWrap: {
    alignItems: 'center',
    backgroundColor: '#f9e9f1',
    borderColor: '#fff',
    borderRadius: 36,
    borderWidth: 2,
    height: 66,
    justifyContent: 'center',
    overflow: 'hidden',
    width: 66,
  },
  callColumn: { alignItems: 'center', gap: 5 },
  callIcon: {
    alignItems: 'center',
    backgroundColor: '#c93674',
    borderRadius: 24,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  callIconOffline: { backgroundColor: '#aaa0a6' },
  categories: { gap: 8, paddingBottom: 4 },
  category: {
    backgroundColor: 'rgba(255,255,255,0.45)',
    borderColor: 'rgba(201,54,116,0.34)',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  categoryActive: { backgroundColor: '#c93674', borderColor: '#c93674' },
  categoryText: { color: '#5f5059', fontSize: 13, fontWeight: '600' },
  categoryTextActive: { color: '#fff' },
  content: { gap: 16, padding: 16, paddingBottom: 26 },
  emptyBody: { color: '#766671', fontSize: 14, lineHeight: 20 },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderColor: 'rgba(255,255,255,0.9)',
    borderRadius: 22,
    borderWidth: 1,
    gap: 6,
    padding: 28,
  },
  emptyTitle: { color: '#2c2228', fontSize: 17, fontWeight: '800' },
  errorCard: {
    backgroundColor: 'rgba(252,232,234,0.88)',
    borderRadius: 16,
    gap: 8,
    padding: 14,
  },
  errorText: { color: '#8f2430', fontSize: 14, lineHeight: 20 },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  headerActions: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  hostCard: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.60)',
    borderColor: 'rgba(255,255,255,0.92)',
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 13,
  },
  hostCategory: { color: '#a92a5f', fontSize: 12, fontWeight: '700' },
  hostCopy: { flex: 1, gap: 4, minWidth: 0 },
  hostList: { gap: 11 },
  hostMeta: { color: '#645660', fontSize: 13 },
  hostName: {
    color: '#241b21',
    flexShrink: 1,
    fontSize: 17,
    fontWeight: '800',
  },
  loadingCard: { alignItems: 'center', gap: 12, padding: 40 },
  loadingText: { color: '#786978', fontSize: 14 },
  logo: {
    color: '#c93674',
    fontSize: 29,
    fontStyle: 'italic',
    fontWeight: '900',
  },
  nameRow: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  offline: { backgroundColor: '#aaa0a6' },
  online: { backgroundColor: '#31bd78' },
  presenceDot: {
    borderColor: '#fff',
    borderRadius: 7,
    borderWidth: 2,
    bottom: 1,
    height: 14,
    position: 'absolute',
    right: 1,
    width: 14,
  },
  pressed: { opacity: 0.72 },
  profileButton: {
    alignItems: 'center',
    backgroundColor: '#c93674',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  rate: { color: '#a92a5f', fontSize: 11, fontWeight: '700' },
  rating: { alignItems: 'center', flexDirection: 'row', gap: 3 },
  ratingText: { color: '#66525c', fontSize: 12, fontWeight: '700' },
  retryText: { color: '#a92a5f', fontSize: 14, fontWeight: '800' },
  root: { flex: 1 },
  safeArea: { backgroundColor: 'transparent', flex: 1 },
  sectionHeading: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionTitle: { color: '#241b21', fontSize: 22, fontWeight: '900' },
  tab: { alignItems: 'center', flex: 1, gap: 3, paddingVertical: 8 },
  tabActive: { alignItems: 'center', flex: 1, gap: 3, paddingVertical: 8 },
  tabActiveText: { color: '#c93674', fontSize: 12, fontWeight: '800' },
  tabBar: {
    backgroundColor: 'rgba(255,255,255,0.84)',
    borderColor: 'rgba(255,255,255,0.95)',
    borderRadius: 26,
    borderWidth: 1,
    bottom: 8,
    flexDirection: 'row',
    marginHorizontal: 20,
    paddingHorizontal: 28,
  },
  tabText: { color: '#786978', fontSize: 12, fontWeight: '700' },
  wallet: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.68)',
    borderColor: 'rgba(201,54,116,0.22)',
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 7,
    minHeight: 40,
    paddingHorizontal: 12,
  },
  walletText: { color: '#2c2228', fontSize: 15, fontWeight: '800' },
});
