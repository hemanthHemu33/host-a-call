import React, { act } from 'react';
import { render, screen } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as NativeTypes from 'react-native';

const { selection } = vi.hoisted(() => ({ selection: vi.fn() }));
vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => ({ selection }),
}));
vi.mock('lucide-react-native', async () => {
  const { View } = await import('react-native');
  return { ChevronRight: View, Phone: View, PhoneOff: View };
});
vi.mock('react-native', async (original) => {
  const native = await original<typeof NativeTypes>();
  return {
    ...native,
    Animated: {
      ...native.Animated,
      spring: () => ({ start: () => undefined }),
    },
    PanResponder: {
      create: (handlers: {
        onPanResponderRelease: (...args: unknown[]) => void;
      }) => ({
        panHandlers: { onResponderRelease: handlers.onPanResponderRelease },
      }),
    },
  };
});
import { SwipeCallAction } from './SwipeCallAction';

type SwipeHandlers = {
  onLayout: (event: { nativeEvent: { layout: { width: number } } }) => void;
  onResponderRelease: (
    event: object,
    gesture: { dx: number; dy: number },
  ) => void;
  onAccessibilityAction: (event: {
    nativeEvent: { actionName: string };
  }) => void;
};
const handlers = () =>
  screen.getByTestId('swipe').props as unknown as SwipeHandlers;

describe('swipe call action', () => {
  beforeEach(() => selection.mockClear());

  it('requires a sufficiently long swipe and triggers haptic feedback once', async () => {
    const action = vi.fn();
    await render(
      <SwipeCallAction
        label="Swipe to answer"
        onComplete={action}
        testID="swipe"
      />,
    );
    await act(async () => {
      handlers().onLayout({ nativeEvent: { layout: { width: 300 } } });
      await Promise.resolve();
    });
    await act(async () => {
      handlers().onResponderRelease({}, { dx: 30, dy: 0 });
      await Promise.resolve();
    });
    expect(action).not.toHaveBeenCalled();
    await act(async () => {
      handlers().onResponderRelease({}, { dx: 200, dy: 0 });
      await Promise.resolve();
    });
    expect(action).toHaveBeenCalledOnce();
    expect(selection).toHaveBeenCalledOnce();
  });

  it('allows accessible activation and ignores it while disabled', async () => {
    const action = vi.fn();
    const view = await render(
      <SwipeCallAction
        label="Swipe to end call"
        onComplete={action}
        testID="swipe"
      />,
    );
    await act(async () => {
      handlers().onAccessibilityAction({
        nativeEvent: { actionName: 'activate' },
      });
      await Promise.resolve();
    });
    expect(action).toHaveBeenCalledOnce();
    await view.unmount();
    await render(
      <SwipeCallAction
        label="Ending…"
        disabled
        onComplete={action}
        testID="swipe"
      />,
    );
    await act(async () => {
      handlers().onAccessibilityAction({
        nativeEvent: { actionName: 'activate' },
      });
      await Promise.resolve();
    });
    expect(action).toHaveBeenCalledOnce();
  });
});
