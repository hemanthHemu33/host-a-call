import { AppState, NativeModules, Platform } from 'react-native';
import { isIosCallPictureInPictureActive } from './ios-call-pip';

type ForegroundService = {
  start: (video: boolean) => Promise<void>;
  stop: () => Promise<void>;
};

const nativeService = NativeModules.ConnectoCallForeground as
  ForegroundService | undefined;
let generation = 0;
let videoSession: string | null = null;
let queue: Promise<void> = Promise.resolve();

/** Only start capture services while the activity and call are current. */
export const startCallForegroundService = (
  sessionId: string,
  video: boolean,
  isCurrent: () => boolean,
): Promise<boolean> => {
  const requested = generation;
  const run = async () => {
    if (
      Platform.OS !== 'android' ||
      nativeService === undefined ||
      requested !== generation ||
      !isCurrent() ||
      AppState.currentState !== 'active'
    )
      return false;
    try {
      await nativeService.start(video);
      if (requested !== generation || !isCurrent()) {
        await nativeService.stop();
        return false;
      }
      videoSession = video ? sessionId : null;
      return true;
    } catch {
      videoSession = null;
      return false;
    }
  };
  const result = queue.then(run, run);
  queue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
};

export const canContinueCallVideo = (sessionId: string | null) =>
  sessionId !== null &&
  (videoSession === sessionId || isIosCallPictureInPictureActive(sessionId));

export const stopCallForegroundService = () => {
  generation += 1;
  videoSession = null;
  const stop = async () => {
    if (Platform.OS === 'android' && nativeService !== undefined) {
      try {
        await nativeService.stop();
      } catch {
        /* Media shutdown continues. */
      }
    }
  };
  queue = queue.then(stop, stop);
};
