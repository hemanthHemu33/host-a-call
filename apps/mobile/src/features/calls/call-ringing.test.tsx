import React, { act, useEffect, useState } from 'react';
import type * as NativeTypes from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const audio = vi.hoisted(() => ({
  create: vi.fn(),
  play: vi.fn(),
  pause: vi.fn(),
  remove: vi.fn(),
  vibrate: vi.fn(),
  cancelVibration: vi.fn(),
  listeners: new Set<(state: string) => void>(),
}));
vi.mock('expo-audio', () => ({ createAudioPlayer: audio.create }));
vi.mock('expo-router', () => ({
  useFocusEffect: (effect: () => undefined | (() => void)) => {
    useEffect(effect, [effect]);
  },
}));
vi.mock('react-native', async (original) => ({
  ...(await original<typeof NativeTypes>()),
  AppState: {
    currentState: 'active',
    addEventListener: (_event: string, listener: (state: string) => void) => {
      audio.listeners.add(listener);
      return { remove: () => audio.listeners.delete(listener) };
    },
  },
  Vibration: { vibrate: audio.vibrate, cancel: audio.cancelVibration },
}));

import { useCallRinging } from './call-ringing';

function Harness({ enabled }: { enabled: boolean }) {
  const [ringing, setRinging] = useState(enabled);
  useCallRinging(ringing, 'incoming');
  return (
    <Pressable
      testID="answer"
      onPress={() => {
        setRinging(false);
      }}
    />
  );
}

describe('call ringing', () => {
  beforeEach(() => {
    audio.listeners.clear();
    audio.play.mockReset();
    audio.pause.mockReset();
    audio.remove.mockReset();
    audio.create.mockReset().mockImplementation(() => ({
      loop: false,
      play: audio.play,
      pause: audio.pause,
      remove: audio.remove,
    }));
    audio.vibrate.mockReset();
    audio.cancelVibration.mockReset();
  });

  it('plays only while a ringing screen is active and stops on answer', async () => {
    const view = await render(<Harness enabled />);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.vibrate).toHaveBeenCalledWith([0, 500, 800], true);
    void fireEvent.press(screen.getByTestId('answer'));
    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(audio.remove).toHaveBeenCalledTimes(1);
    expect(audio.cancelVibration).toHaveBeenCalledTimes(1);
    await view.unmount();
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it('stops when the app backgrounds and resumes only on foreground', async () => {
    const view = await render(<Harness enabled />);
    await act(async () => {
      audio.listeners.forEach((listener) => {
        listener('background');
      });
      await Promise.resolve();
    });
    expect(audio.remove).toHaveBeenCalledTimes(1);
    await act(async () => {
      audio.listeners.forEach((listener) => {
        listener('active');
      });
      await Promise.resolve();
    });
    expect(audio.play).toHaveBeenCalledTimes(2);
    await view.unmount();
    expect(audio.remove).toHaveBeenCalledTimes(2);
  });

  it('releases the player if playback cannot start', async () => {
    audio.play.mockImplementationOnce(() => {
      throw new Error('Audio unavailable');
    });
    const view = await render(<Harness enabled />);
    expect(audio.remove).toHaveBeenCalledTimes(1);
    await view.unmount();
    expect(audio.remove).toHaveBeenCalledTimes(1);
  });

  it('does not interrupt call navigation when native audio cleanup fails', async () => {
    const view = await render(<Harness enabled />);
    audio.pause.mockImplementationOnce(() => {
      throw new Error('Already interrupted');
    });
    audio.remove.mockImplementationOnce(() => {
      throw new Error('Already released');
    });
    expect(() => view.unmount()).not.toThrow();
    expect(audio.remove).toHaveBeenCalledOnce();
  });
});
