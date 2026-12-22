import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState, Vibration, type AppStateStatus } from 'react-native';

import incomingTone from '@/assets/audio/call-incoming.wav';
import ringbackTone from '@/assets/audio/call-ringback.wav';

/** Play only for the focused foreground ringing screen, never during media. */
export function useCallRinging(
  enabled: boolean,
  kind: 'incoming' | 'outgoing',
) {
  useFocusEffect(
    useCallback(() => {
      let player: AudioPlayer | null = null;
      let vibrating = false;
      const stop = () => {
        if (vibrating) {
          vibrating = false;
          try {
            Vibration.cancel();
          } catch {
            // Cancellation must not interrupt call navigation.
          }
        }
        const previous = player;
        player = null;
        if (previous === null) return;
        try {
          previous.pause();
        } catch {
          // A native audio interruption may already have stopped the player.
        }
        try {
          previous.remove();
        } catch {
          // Cleanup must not interrupt call navigation or media handoff.
        }
      };
      const update = (state: AppStateStatus | null) => {
        if (!enabled || state !== 'active') {
          stop();
          return;
        }
        if (player !== null) return;
        if (kind === 'incoming' && !vibrating) {
          try {
            Vibration.vibrate([0, 500, 800], true);
            vibrating = true;
          } catch {
            // Ringing audio should still work if vibration is unavailable.
          }
        }
        try {
          player = createAudioPlayer(
            kind === 'incoming' ? incomingTone : ringbackTone,
          );
          player.loop = true;
          player.play();
        } catch {
          stop();
        }
      };
      update(AppState.currentState);
      const subscription = AppState.addEventListener('change', update);
      return () => {
        subscription.remove();
        stop();
      };
    }, [enabled, kind]),
  );
}
