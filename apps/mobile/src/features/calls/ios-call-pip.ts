import { AppState, Platform } from 'react-native';
import type {
  AgoraPip,
  AgoraPipState,
  AgoraPipStateChangedObserver,
  createAgoraRtcEngine,
} from 'react-native-agora';

type Engine = ReturnType<typeof createAgoraRtcEngine>;
let current: {
  controller: AgoraPip;
  observer: AgoraPipStateChangedObserver;
  sessionId: string;
  channelId: string;
  localUid: number;
  remoteUid: number;
  automatic: boolean;
} | null = null;

export const isIosCallPictureInPictureActive = (sessionId: string | null) => {
  if (sessionId === null || current?.sessionId !== sessionId) return false;
  try {
    return current.controller.isPipActivated();
  } catch {
    return false;
  }
};

export const stopIosCallPictureInPicture = () => {
  const previous = current;
  current = null;
  if (previous === null) return;
  for (const cleanup of [
    () => {
      previous.controller.unregisterPipStateChangedObserver(previous.observer);
    },
    () => {
      previous.controller.pipStop();
    },
    () => {
      previous.controller.pipDispose();
    },
  ]) {
    try {
      cleanup();
    } catch {
      // Continue releasing the remaining native resources.
    }
  }
};

export const prepareIosCallPictureInPicture = (
  engine: Engine,
  sessionId: string,
  channelId: string,
  localUid: number,
  remoteUid: number,
  onStopped: (failed: boolean) => void,
) => {
  if (Platform.OS !== 'ios' || AppState.currentState !== 'active')
    throw new Error('Open the video call before starting picture-in-picture.');
  if (
    current?.sessionId === sessionId &&
    current.channelId === channelId &&
    current.localUid === localUid &&
    current.remoteUid === remoteUid
  )
    return current.automatic;
  stopIosCallPictureInPicture();
  const controller = engine.getAgoraPip();
  if (!controller.pipIsSupported())
    throw new Error('Picture-in-picture is unavailable on this device.');
  const observer: AgoraPipStateChangedObserver = {
    onPipStateChanged: (state) => {
      if (current?.observer !== observer || state === (0 as AgoraPipState))
        return;
      stopIosCallPictureInPicture();
      onStopped(state === (2 as AgoraPipState));
    },
  };
  const automatic = controller.pipIsAutoEnterSupported();
  current = {
    controller,
    observer,
    sessionId,
    channelId,
    localUid,
    remoteUid,
    automatic,
  };
  try {
    controller.registerPipStateChangedObserver(observer);
    if (
      !controller.pipSetup({
        autoEnterEnabled: automatic,
        // The SDK bridge reads sourceContentView as a pointer, not a JS number.
        contentView: 0,
        controlStyle: 2,
        videoStreams: [
          { connection: { channelId, localUid }, canvas: { uid: remoteUid } },
        ],
      })
    )
      throw new Error('Picture-in-picture could not start.');
    return automatic;
  } catch (error) {
    stopIosCallPictureInPicture();
    throw error;
  }
};

export const startIosCallPictureInPicture = (
  ...args: Parameters<typeof prepareIosCallPictureInPicture>
) => {
  prepareIosCallPictureInPicture(...args);
  try {
    if (!current?.controller.pipStart())
      throw new Error('Picture-in-picture could not start.');
  } catch (error) {
    stopIosCallPictureInPicture();
    throw error;
  }
};
