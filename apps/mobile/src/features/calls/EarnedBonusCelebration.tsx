import { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { ui } from '@/components/ui/theme';
import { useReducedMotionEnabled } from '@/motion/MotionProvider';

export function EarnedBonusCelebration({ bonusPaise }: { bonusPaise: number }) {
  const reducedMotion = useReducedMotionEnabled();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    progress.setValue(0);
    if (reducedMotion || !Number.isSafeInteger(bonusPaise) || bonusPaise <= 0)
      return;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 1200,
      useNativeDriver: true,
    });
    animation.start();
    return () => {
      animation.stop();
    };
  }, [progress, reducedMotion, bonusPaise]);
  if (!Number.isSafeInteger(bonusPaise) || bonusPaise <= 0) return null;
  const amount = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format(bonusPaise / 100);
  return (
    <View
      style={styles.banner}
      testID="earned-bonus-celebration"
      accessibilityLiveRegion="polite"
    >
      {!reducedMotion ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill}
        >
          {[-1, 1].map((direction) => (
            <Animated.View
              key={direction}
              style={[
                styles.spark,
                {
                  opacity: progress.interpolate({
                    inputRange: [0, 0.25, 1],
                    outputRange: [0, 1, 0],
                  }),
                  transform: [
                    {
                      translateX: progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, direction * 75],
                      }),
                    },
                    {
                      translateY: progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [10, -35],
                      }),
                    },
                    {
                      rotate: progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: ['0deg', `${String(direction * 70)}deg`],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Text style={styles.sparkText}>✦</Text>
            </Animated.View>
          ))}
        </View>
      ) : null}
      <Text style={styles.title}>You earned a bonus!</Text>
      <Text style={styles.amount}>+{amount} bonus</Text>
      <Text style={styles.caption}>Included in your call earnings</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: ui.color.brand.primarySoft,
    borderRadius: ui.radii.md,
    padding: ui.spacing[3],
    gap: ui.spacing[1],
    overflow: 'hidden',
  },
  title: {
    color: ui.color.text.primary,
    fontFamily: ui.font.semibold,
    fontSize: 16,
  },
  amount: {
    color: ui.color.brand.primary,
    fontFamily: ui.font.bold,
    fontSize: 22,
  },
  caption: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: 12,
  },
  spark: { position: 'absolute', left: '65%', top: '50%' },
  sparkText: { fontSize: 24, color: ui.color.brand.primary },
});
