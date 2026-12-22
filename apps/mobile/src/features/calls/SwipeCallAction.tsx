import { useCallback, useMemo, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, Phone, PhoneOff } from 'lucide-react-native';

import { ui } from '@/components/ui/theme';
import { useHaptics } from '@/motion/MotionProvider';

/** A deliberate gesture for call actions, with an accessible activation action. */
export function SwipeCallAction({
  label,
  disabled = false,
  onComplete,
  testID,
  destructive = false,
}: {
  label: string;
  disabled?: boolean;
  onComplete: () => void | Promise<void>;
  testID: string;
  destructive?: boolean;
}) {
  const [width, setWidth] = useState(0);
  const [position] = useState(() => new Animated.Value(0));
  const [locked, setLocked] = useState(false);
  const haptics = useHaptics();
  const available = Math.max(0, width - 72);
  const reset = useCallback(() => {
    Animated.spring(position, { toValue: 0, useNativeDriver: true }).start();
  }, [position]);
  const complete = useCallback(() => {
    if (disabled || locked) return;
    setLocked(true);
    try {
      haptics.selection();
      void Promise.resolve(onComplete()).then(
        () => {
          setLocked(false);
        },
        () => {
          setLocked(false);
        },
      );
    } catch (error) {
      setLocked(false);
      throw error;
    }
  }, [disabled, haptics, locked, onComplete]);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          !disabled &&
          !locked &&
          gesture.dx > 6 &&
          gesture.dx > Math.abs(gesture.dy),
        onPanResponderMove: (_, gesture) => {
          position.setValue(Math.max(0, Math.min(available, gesture.dx)));
        },
        onPanResponderRelease: (_, gesture) => {
          if (available > 0 && gesture.dx >= available * 0.7) complete();
          reset();
        },
        onPanResponderTerminate: reset,
        onPanResponderTerminationRequest: () => false,
      }),
    [available, complete, disabled, locked, position, reset],
  );
  const Icon = destructive ? PhoneOff : Phone;
  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Swipe right to confirm, or activate with your screen reader."
      accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'activate', label }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'activate') complete();
      }}
      onAccessibilityTap={complete}
      onLayout={(event) => {
        setWidth(event.nativeEvent.layout.width);
      }}
      style={[
        styles.track,
        destructive && styles.destructive,
        disabled && styles.disabled,
      ]}
      testID={testID}
      {...pan.panHandlers}
    >
      <Text style={styles.label}>{label}</Text>
      <ChevronRight
        color={ui.color.text.inverse}
        size={22}
        style={styles.arrow}
      />
      <Animated.View
        style={[
          styles.thumb,
          destructive && styles.destructiveThumb,
          { transform: [{ translateX: position }] },
        ]}
      >
        <Icon
          color={destructive ? ui.color.text.inverse : ui.color.brand.primary}
          size={25}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.48)',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  destructive: { backgroundColor: 'rgba(194,50,73,0.32)' },
  disabled: { opacity: 0.5 },
  label: {
    color: ui.color.text.inverse,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    paddingHorizontal: 70,
  },
  arrow: { position: 'absolute', right: 20 },
  thumb: {
    position: 'absolute',
    left: 4,
    top: 4,
    height: 56,
    width: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ui.color.text.inverse,
  },
  destructiveThumb: { backgroundColor: ui.color.status.error },
});
