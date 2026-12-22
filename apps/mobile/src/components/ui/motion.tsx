import { useEffect, type ReactNode } from 'react';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useReducedMotion } from './interaction';

/** Keeps decorative motion separate from interaction and accessibility state. */
export function MotionReveal({ children }: { children: ReactNode }) {
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    progress.value = reducedMotion ? 1 : withTiming(1, { duration: 220 });
    return () => {
      cancelAnimation(progress);
    };
  }, [progress, reducedMotion]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: reducedMotion ? 0 : (1 - progress.value) * 6 }],
  }));

  return <Animated.View style={style}>{children}</Animated.View>;
}

export function AnimatedTabIcon({
  children,
  focused,
}: {
  children: ReactNode;
  focused: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  useEffect(() => {
    scale.value = reducedMotion
      ? 1
      : withTiming(focused ? 1.08 : 1, { duration: 180 });
    return () => {
      cancelAnimation(scale);
    };
  }, [focused, reducedMotion, scale]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
