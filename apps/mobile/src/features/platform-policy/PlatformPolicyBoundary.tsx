import { useEffect, useState, type ReactNode } from 'react';
import {
  AppState,
  Keyboard,
  Linking,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '@/components/layout';
import { Button } from '@/components/ui/controls';
import { Card } from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import { useLiveCallStore } from '@/features/calls/voice-call.state';
import { useAuthStore } from '@/store/auth.store';
import { getSamvadAppConfig } from '@/features/auth/samvad-auth.api';
import { installedAppIdentity } from './installed-app';
import {
  createPolicyLoader,
  policyBlock,
  policyEnabled,
  usePlatformPolicy,
} from './platform-policy.state';

export const platformPolicyLoader = createPolicyLoader(
  async (signal) => {
    const identity = installedAppIdentity();
    return getSamvadAppConfig(identity.platform, identity.version, {
      ...identity,
      signal,
    });
  },
  (state) => {
    usePlatformPolicy.setState(state);
  },
);

export function PlatformPolicyBoundary({
  children,
  route,
}: {
  children: ReactNode;
  route: string;
}) {
  const state = usePlatformPolicy();
  const live = useLiveCallStore((call) => call.active);
  const continuing =
    live !== null &&
    [
      'ACCEPTED',
      'CONNECTING',
      'CONNECTED_GRACE',
      'ACTIVE_VOICE',
      'VIDEO_SWITCH_PENDING',
      'ACTIVE_VIDEO',
      'RECONNECTING',
      'ENDING',
    ].includes(live.state);
  const block = policyBlock(state, route, continuing);
  const router = useRouter();
  const role = useAuthStore((auth) => auth.role);
  const signedIn = useAuthStore((auth) => auth.sessionId !== null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState(false);

  useEffect(() => {
    if (!policyEnabled) return;
    void platformPolicyLoader.refresh();
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'active') void platformPolicyLoader.refresh(true);
      else platformPolicyLoader.invalidate();
    });
    const link = Linking.addEventListener('url', () => {
      void platformPolicyLoader.refresh(true);
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active')
        void platformPolicyLoader.refresh();
    }, 30_000);
    return () => {
      app.remove();
      link.remove();
      clearInterval(timer);
      platformPolicyLoader.stop();
    };
  }, []);
  useEffect(() => {
    if (policyEnabled) void platformPolicyLoader.refresh();
  }, [route]);
  useEffect(() => {
    if (block !== null) Keyboard.dismiss();
  }, [block]);

  const openUpdate = async () => {
    const url = state.policy?.update.url;
    if (!url || opening) return;
    setOpening(true);
    setOpenError(false);
    try {
      await Linking.openURL(url);
    } catch {
      setOpenError(true);
    } finally {
      setOpening(false);
    }
  };
  return (
    <View style={styles.root}>
      <View
        style={[styles.root, block !== null && styles.hidden]}
        testID="platform-policy-content"
        pointerEvents={block === null ? 'auto' : 'none'}
        accessibilityElementsHidden={block !== null}
        importantForAccessibility={
          block === null ? 'auto' : 'no-hide-descendants'
        }
      >
        {children}
      </View>
      {block !== null ? (
        <View
          style={styles.cover}
          accessibilityViewIsModal
          testID="platform-policy-block"
        >
          <Screen contentStyle={styles.center}>
            <Card style={styles.card}>
              <Text style={styles.title}>
                {block === 'update'
                  ? 'Update required'
                  : block === 'maintenance'
                    ? 'We’ll be back soon'
                    : block === 'feature'
                      ? 'Currently unavailable'
                      : block === 'loading'
                        ? 'Checking availability'
                        : 'Could not check availability'}
              </Text>
              <Text style={styles.body}>
                {block === 'maintenance'
                  ? state.policy?.maintenance.message
                  : block === 'update'
                    ? 'Install the latest version to continue.'
                    : block === 'feature'
                      ? 'This feature is temporarily unavailable.'
                      : block === 'loading'
                        ? 'Please wait a moment.'
                        : 'Check your connection and try again.'}
              </Text>
              {openError ? (
                <Text style={styles.body}>
                  The app store could not be opened. Please try again.
                </Text>
              ) : null}
              {block === 'update' ? (
                <Button
                  title="Open update"
                  loading={opening}
                  onPress={() => {
                    void openUpdate();
                  }}
                />
              ) : null}
              <Button
                title="Try again"
                disabled={state.phase === 'loading'}
                onPress={() => {
                  void platformPolicyLoader.refresh(true);
                }}
              />
              {block === 'feature' ? (
                <Button
                  title="Go back"
                  variant="secondary"
                  onPress={() => {
                    router.replace('/bootstrap');
                  }}
                />
              ) : null}
              {block === 'maintenance' || block === 'error' ? (
                <Button
                  title={signedIn ? 'Account security' : 'Sign in'}
                  variant="secondary"
                  onPress={() => {
                    router.replace(
                      signedIn
                        ? role === 'host'
                          ? '/(host)/device-sessions'
                          : '/(customer)/device-sessions'
                        : '/(auth)/login',
                    );
                  }}
                />
              ) : null}
            </Card>
          </Screen>
        </View>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  hidden: { display: 'none' },
  cover: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: ui.color.background.app,
    zIndex: 10,
  },
  center: { justifyContent: 'center' },
  card: { gap: ui.spacing[4] },
  title: {
    color: ui.color.text.primary,
    fontFamily: ui.font.semibold,
    fontSize: 24,
  },
  body: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: 16,
    lineHeight: 24,
  },
});
