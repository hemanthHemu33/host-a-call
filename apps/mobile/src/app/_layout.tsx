import '../../global.css';
import { PlatformPolicyBoundary } from '@/features/platform-policy/PlatformPolicyBoundary';

import { NavigationBar } from 'expo-navigation-bar';
import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  lockNavigationTarget,
  clearNavigationSession,
  releaseNavigationTarget,
  rememberSafeRoute,
  resolveNavigationDecision,
} from '@/navigation/navigation-store';
import { useRouteAnalytics } from '@/navigation/useRouteAnalytics';
import { MotionProvider } from '@/motion/MotionProvider';
import { MobileQueryProvider } from '@/data/QueryProvider';
import { fontAssets } from '@/theme/fonts';
import {
  isSamvadAuthEnabled,
  syncCurrentSamvadDevice,
} from '@/features/auth/auth.adapters';
import { useCustomerNotificationRoutingBoundary } from '@/features/customer/customer-notification-routing';
import { runAfterInitialRender } from '@/utils/defer';
import { AppGlassBackground } from '@/components/layout/AppGlassBackground';
import { useVoiceCallSignaling } from '@/features/calls/voice-call.signaling';
import { OngoingCallBanner } from '@/features/calls/OngoingCallBanner';
import { watchNotificationTokenChanges } from '@/samvad/device';
import { useAuthStore } from '@/store/auth.store';
import { subscribeSamvadSessionInvalidation } from '@/features/auth/samvad-session.storage';
import { clearPersistedAuthSnapshot } from '@/features/auth/auth.storage';

const routeKeyFromSegments = (segments: string[]) =>
  segments.length === 0 ? '/' : `/${segments.join('/')}`;

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const routeKey = routeKeyFromSegments(segments);
  const signedInAccount = useAuthStore((state) => state.sessionId);
  useFonts(fontAssets);

  useRouteAnalytics(routeKey);
  useCustomerNotificationRoutingBoundary();
  useVoiceCallSignaling();

  useEffect(() => {
    if (!isSamvadAuthEnabled) return;
    return subscribeSamvadSessionInvalidation(() => {
      const route = clearNavigationSession();
      void clearPersistedAuthSnapshot().catch(() => undefined);
      router.replace(route);
    });
  }, [router]);

  useEffect(() => {
    if (!isSamvadAuthEnabled) return;
    return watchNotificationTokenChanges();
  }, []);

  useEffect(() => {
    SplashScreen.hide();
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return;
    }

    let active = true;
    const task = runAfterInitialRender(() => {
      if (!active) {
        return;
      }

      try {
        NavigationBar.setStyle('dark');
      } catch {
        // expo-navigation-bar can be unavailable in some Android runtime builds.
      }
    });

    return () => {
      active = false;
      task.cancel();
    };
  }, []);

  useEffect(() => {
    if (signedInAccount !== null && isSamvadAuthEnabled) {
      void syncCurrentSamvadDevice().catch(() => undefined);
    }
  }, [signedInAccount]);

  useEffect(() => {
    if (signedInAccount === null || !isSamvadAuthEnabled) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void syncCurrentSamvadDevice().catch(() => undefined);
      }
    });
    return () => {
      subscription.remove();
    };
  }, [signedInAccount]);

  useEffect(() => {
    const decision = resolveNavigationDecision(routeKey);

    if (decision.kind === 'allow') {
      rememberSafeRoute(routeKey);
      return undefined;
    }

    if (decision.redirectTo === routeKey) {
      return undefined;
    }

    if (!lockNavigationTarget(decision.redirectTo)) {
      return undefined;
    }

    router.replace(decision.redirectTo);

    const timer = setTimeout(() => {
      releaseNavigationTarget(decision.redirectTo);
    }, 0);

    return () => {
      clearTimeout(timer);
      releaseNavigationTarget(decision.redirectTo);
    };
  }, [routeKey, router]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <MotionProvider>
          <View style={styles.root}>
            <AppGlassBackground />
            <MobileQueryProvider>
              <View style={styles.foreground}>
                <StatusBar style="dark" />
                <PlatformPolicyBoundary route={routeKey}>
                  <Stack
                    screenOptions={{
                      animation: 'fade',
                      animationDuration: 160,
                      contentStyle: styles.transparent,
                      freezeOnBlur: true,
                      headerShown: false,
                    }}
                  />
                </PlatformPolicyBoundary>
                <OngoingCallBanner route={routeKey} />
              </View>
            </MobileQueryProvider>
          </View>
        </MotionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
  },
  foreground: {
    flex: 1,
    position: 'relative',
    zIndex: 1,
  },
  transparent: {
    backgroundColor: 'transparent',
  },
});
