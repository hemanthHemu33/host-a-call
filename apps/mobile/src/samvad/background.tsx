import { createContext, useContext, type RefObject } from 'react';
import { BlurTargetView } from 'expo-blur';
import { Image, StyleSheet, View } from 'react-native';
import type { View as NativeView } from 'react-native';

const backgroundArtwork =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('../../assets/backgrounds/glassmorphism-background.png') as number;

const SamvadBlurTargetContext = createContext<RefObject<NativeView | null> | null>(
  null,
);

export const SamvadBlurTargetProvider = SamvadBlurTargetContext.Provider;

export function useSamvadBlurTarget() {
  return useContext(SamvadBlurTargetContext);
}

export function SamvadGlassBackground({
  blurTargetRef,
}: {
  blurTargetRef: RefObject<NativeView | null>;
}) {
  return (
    <BlurTargetView
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      ref={blurTargetRef}
      style={styles.background}
    >
      <Image resizeMode="cover" source={backgroundArtwork} style={styles.artwork} />
      <View style={styles.wash} />
    </BlurTargetView>
  );
}

const styles = StyleSheet.create({
  artwork: { height: '100%', width: '100%' },
  background: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#fff6f7',
    zIndex: 0,
  },
  wash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(255,250,252,0.08)',
  },
});
