import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import type { View as NativeView } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useSamvadAuthStore } from '@/samvad/auth-state';
import {
  SamvadBlurTargetProvider,
  SamvadGlassBackground,
} from '@/samvad/background';

export default function SamvadLayout() {
  const router = useRouter();
  const blurTargetRef = useRef<NativeView | null>(null);
  const accountState = useSamvadAuthStore((state) => state.accountState);

  useEffect(() => {
    if (accountState !== null && accountState.status !== 'ACTIVE') {
      router.replace('/account-status');
    }
  }, [accountState, router]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <View style={styles.root}>
          <SamvadGlassBackground blurTargetRef={blurTargetRef} />
          <SamvadBlurTargetProvider value={blurTargetRef}>
            <View style={styles.foreground}>
              <StatusBar style="dark" />
              <Stack
                screenOptions={{
                  contentStyle: styles.transparent,
                  headerShown: false,
                }}
              />
            </View>
          </SamvadBlurTargetProvider>
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  foreground: { flex: 1, position: 'relative', zIndex: 1 },
  root: { flex: 1, position: 'relative' },
  transparent: { backgroundColor: 'transparent' },
});
