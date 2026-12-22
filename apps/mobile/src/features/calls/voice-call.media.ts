import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
} from 'expo-audio';
import { Camera } from 'expo-camera';
import { AppState, Platform } from 'react-native';
import type { createAgoraRtcEngine } from 'react-native-agora';

import type { ActiveCall } from './voice-call.api';
import {
  renewVoiceToken,
  reportVoiceMediaConnection,
  startVoiceGrace,
} from './voice-call.api';
import { captureLiveCallScope, useLiveCallStore } from './voice-call.state';
import {
  canContinueCallVideo,
  startCallForegroundService,
  stopCallForegroundService,
} from './call-foreground-service';
import { settleSuspendedCallVideo } from './voice-call.video-recovery';
import {
  prepareIosCallPictureInPicture,
  startIosCallPictureInPicture,
  stopIosCallPictureInPicture,
} from './ios-call-pip';

type AgoraEngine = ReturnType<typeof createAgoraRtcEngine>;
type AgoraHandler = Parameters<AgoraEngine['registerEventHandler']>[0];

let engine: AgoraEngine | null = null;
let handler: AgoraHandler | null = null;
let connectedSessionId: string | null = null;
let connectedUserId: string | null = null;
let connectedLocalUid: number | null = null;
let channelJoined = false;
let connecting: Promise<void> | null = null;
let connectingGeneration: number | null = null;
let mediaGeneration = 0;
let cancelJoin: (() => void) | null = null;
let unsubscribeMedia: (() => void) | null = null;
let videoEnabled = false;
const maxGraceAttempts = 3;
const graceRetryDelayMs = 1_000;

const checkCode = (code: number, action: string) => {
  if (!Number.isInteger(code) || code < 0)
    throw new Error(`${action} failed (${String(code)}).`);
};

export const ensureVoiceMicrophonePermission = async () => {
  const current = await getRecordingPermissionsAsync();
  if (current.granted) return true;
  return (await requestRecordingPermissionsAsync()).granted;
};

export const ensureCallCameraPermission = async () => {
  const current = await Camera.getCameraPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Camera.requestCameraPermissionsAsync()).granted;
};

const stopCallCamera = (current: AgoraEngine) => {
  stopIosCallPictureInPicture();
  let failure: Error | undefined;
  let captureStopped = false;
  for (const stop of [
    () => {
      checkCode(
        current.updateChannelMediaOptions({
          autoSubscribeAudio: true,
          autoSubscribeVideo: true,
          publishMicrophoneTrack: !useLiveCallStore.getState().microphoneMuted,
          publishCameraTrack: false,
        }),
        'Video publishing',
      );
    },
    () => {
      checkCode(current.stopPreview(), 'Camera preview shutdown');
    },
    () => {
      checkCode(current.enableLocalVideo(false), 'Camera shutdown');
      captureStopped = true;
    },
    () => {
      if (!channelJoined) return;
      const controls = useLiveCallStore.getState();
      checkCode(
        current.muteLocalAudioStream(controls.microphoneMuted),
        'Microphone restoration',
      );
      checkCode(
        current.setEnableSpeakerphone(controls.speakerEnabled),
        'Audio route restoration',
      );
    },
  ]) {
    try {
      stop();
    } catch (cause) {
      failure ??=
        cause instanceof Error ? cause : new Error('Camera shutdown failed.');
    }
  }
  videoEnabled = false;
  if (!captureStopped) disconnectVoiceMedia();
  if (failure) throw failure;
};

export const setCallVideoEnabled = (enabled: boolean) => {
  if (enabled) requireVideoConsent();
  if (engine === null) throw new Error('Call media is not connected.');
  if (videoEnabled === enabled) {
    if (enabled) prepareCallPictureInPicture();
    return;
  }
  if (enabled) {
    try {
      checkCode(engine.enableVideo(), 'Camera setup');
      checkCode(engine.enableLocalVideo(true), 'Camera capture');
      checkCode(engine.muteLocalVideoStream(false), 'Camera control');
      checkCode(engine.startPreview(), 'Camera preview');
      checkCode(
        engine.updateChannelMediaOptions({
          autoSubscribeAudio: true,
          autoSubscribeVideo: true,
          publishMicrophoneTrack: !useLiveCallStore.getState().microphoneMuted,
          publishCameraTrack: true,
        }),
        'Video publishing',
      );
      videoEnabled = true;
      useLiveCallStore.getState().setVideoControls({ cameraPaused: false });
      prepareCallPictureInPicture();
    } catch (cause) {
      try {
        stopCallCamera(engine);
      } catch {
        /* Preserve the activation error after attempting every shutdown step. */
      }
      throw cause;
    }
    return;
  }
  stopCallCamera(engine);
};

export const setCallCameraMuted = (muted: boolean) => {
  if (!muted) {
    setCallVideoEnabled(true);
    useLiveCallStore.getState().setVideoControls({ cameraPaused: false });
    return;
  }
  useLiveCallStore.getState().setVideoControls({ cameraPaused: true });
  if (engine === null) throw new Error('Video is not connected.');
  if (!videoEnabled) return;
  try {
    stopCallCamera(engine);
  } catch (cause) {
    disconnectVoiceMedia();
    throw cause;
  }
};

export const switchCallCamera = () => {
  if (engine === null || !videoEnabled)
    throw new Error('Video is not connected.');
  requireVideoConsent();
  checkCode(engine.switchCamera(), 'Camera switch');
};

function requireVideoConsent() {
  const current = useLiveCallStore.getState();
  if (
    AppState.currentState !== 'active' ||
    !current.videoScreenActive ||
    current.videoScreenOwner === null ||
    current.videoSuspended ||
    !channelJoined ||
    current.active?.sessionId !== connectedSessionId ||
    current.active?.userId !== connectedUserId ||
    current.media?.sessionId !== connectedSessionId ||
    current.media?.state !== 'ACTIVE_VIDEO'
  )
    throw new Error(
      'Current call consent and an active app are required for video.',
    );
}

export const disconnectVoiceMedia = () => {
  stopIosCallPictureInPicture();
  stopCallForegroundService();
  mediaGeneration += 1;
  cancelJoin?.();
  cancelJoin = null;
  unsubscribeMedia?.();
  unsubscribeMedia = null;
  const previousEngine = engine;
  const previousHandler = handler;
  engine = null;
  handler = null;
  connectedSessionId = null;
  connectedUserId = null;
  connectedLocalUid = null;
  channelJoined = false;
  videoEnabled = false;
  useLiveCallStore.getState().setPeerConnected(false);
  useLiveCallStore.getState().setRemoteUid(null);
  if (previousEngine === null) return;
  // One failed native cleanup must not prevent channel exit or engine release.
  for (const cleanup of [
    () => {
      if (previousHandler !== null)
        previousEngine.unregisterEventHandler(previousHandler);
    },
    () => {
      previousEngine.stopPreview();
    },
    () => {
      previousEngine.enableLocalVideo(false);
    },
    () => {
      previousEngine.leaveChannel();
    },
    () => {
      previousEngine.release();
    },
  ]) {
    try {
      cleanup();
    } catch {
      /* Continue releasing the remaining native resources. */
    }
  }
};

export const isVoiceMediaConnected = (sessionId: string) =>
  channelJoined && connectedSessionId === sessionId;

const configureCallPictureInPicture = (start: boolean) => {
  requireVideoConsent();
  const current = useLiveCallStore.getState();
  const call = current.active;
  const owner = engine;
  if (
    owner === null ||
    call === null ||
    !videoEnabled ||
    current.cameraPaused ||
    connectedLocalUid === null ||
    current.remoteUid === null
  )
    throw new Error(
      'Wait for the other person to connect before minimizing video.',
    );
  const isCurrent = captureLiveCallScope(call);
  const args: Parameters<typeof prepareIosCallPictureInPicture> = [
    owner,
    call.sessionId,
    call.channelName,
    connectedLocalUid,
    current.remoteUid,
    (failed) => {
      if (!isCurrent() || engine !== owner) return;
      const state = useLiveCallStore.getState();
      if (failed) state.setError('Picture-in-picture could not start.');
      if (AppState.currentState === 'active' && state.videoScreenActive) {
        if (!failed) prepareCallPictureInPicture();
        return;
      }
      if (state.media?.state !== 'ACTIVE_VIDEO') return;
      state.setVideoControls({ videoSuspended: true });
      void settleSuspendedCallVideo(call).catch(() => {
        if (isCurrent())
          useLiveCallStore
            .getState()
            .setError('Could not return to voice. Please retry.');
      });
    },
  ];
  if (start) {
    startIosCallPictureInPicture(...args);
    return true;
  }
  return prepareIosCallPictureInPicture(...args);
};

function prepareCallPictureInPicture() {
  if (
    Platform.OS !== 'ios' ||
    AppState.currentState !== 'active' ||
    !videoEnabled ||
    connectedLocalUid === null ||
    useLiveCallStore.getState().remoteUid === null
  )
    return;
  try {
    if (!configureCallPictureInPicture(false))
      throw new Error('Automatic picture-in-picture is unavailable.');
  } catch {
    useLiveCallStore
      .getState()
      .setError(
        'Background video is unavailable. Keep the app open during your video call.',
      );
  }
}

export const startCallPictureInPicture = () => {
  configureCallPictureInPicture(true);
};

export const setVoiceMuted = (muted: boolean) => {
  if (engine === null) throw new Error('Voice media is not connected.');
  checkCode(engine.muteLocalAudioStream(muted), 'Microphone control');
  useLiveCallStore.getState().setAudioControls({ microphoneMuted: muted });
};

export const setVoiceSpeaker = (speaker: boolean) => {
  if (engine === null) throw new Error('Voice media is not connected.');
  checkCode(engine.setEnableSpeakerphone(speaker), 'Speaker control');
  useLiveCallStore.getState().setAudioControls({ speakerEnabled: speaker });
};

export const connectVoiceMedia = async (call: ActiveCall): Promise<void> => {
  const isCurrent = captureLiveCallScope(call);
  if (!isCurrent()) throw new Error('This call is no longer active.');
  if (
    channelJoined &&
    connectedSessionId === call.sessionId &&
    connectedUserId === call.userId
  )
    return;
  if (connecting !== null) {
    if (connectingGeneration === useLiveCallStore.getState().generation)
      return connecting;
    await connecting.catch(() => undefined);
    if (!isCurrent()) throw new Error('This call is no longer active.');
    return connectVoiceMedia(call);
  }
  if (call.appId === null || call.token === null) {
    throw new Error('The call is not ready for audio.');
  }
  const appId = call.appId;
  const token = call.token;
  const requestedGeneration = mediaGeneration;
  connectingGeneration = useLiveCallStore.getState().generation;
  connecting = (async () => {
    if (!(await ensureVoiceMicrophonePermission())) {
      throw new Error('Microphone permission is needed for this call.');
    }
    if (!isCurrent()) throw new Error('This call is no longer active.');
    if (requestedGeneration !== mediaGeneration)
      throw new Error('Voice connection was cancelled.');
    disconnectVoiceMedia();
    const generation = mediaGeneration;
    const backgroundReady = await startCallForegroundService(
      call.sessionId,
      false,
      isCurrent,
    );
    if (!isCurrent() || generation !== mediaGeneration)
      throw new Error('Voice connection was cancelled.');
    if (
      !backgroundReady &&
      Platform.OS === 'android' &&
      AppState.currentState === 'active'
    )
      useLiveCallStore
        .getState()
        .setError(
          'Background calling is unavailable on this device. Keep the app open during your call.',
        );
    // Associate the service with this call before the asynchronous SDK import,
    // so cancellation or import failure also releases the service.
    connectedSessionId = call.sessionId;
    connectedUserId = call.userId;
    const agora = await import('react-native-agora');
    if (!isCurrent()) throw new Error('This call is no longer active.');
    if (generation !== mediaGeneration)
      throw new Error('Voice connection was cancelled.');
    const nextEngine = agora.createAgoraRtcEngine();
    engine = nextEngine;
    checkCode(nextEngine.initialize({ appId }), 'Audio setup');
    checkCode(
      nextEngine.setChannelProfile(
        agora.ChannelProfileType.ChannelProfileCommunication,
      ),
      'Audio profile',
    );
    checkCode(nextEngine.enableAudio(), 'Audio capture');
    const { microphoneMuted, speakerEnabled } = useLiveCallStore.getState();
    checkCode(
      nextEngine.muteLocalAudioStream(microphoneMuted),
      'Microphone control',
    );
    checkCode(
      nextEngine.setDefaultAudioRouteToSpeakerphone(speakerEnabled),
      'Audio route',
    );

    let joined = false;
    let peerPresent = false;
    let transportConnected = false;
    let graceStarted = call.state !== 'CONNECTING';
    let graceInFlight = false;
    let graceAttempts = 0;
    let graceRetry: ReturnType<typeof setTimeout> | null = null;
    let lossPending = false;
    let reporting: 'loss' | 'recovery' | null = null;
    let lossAfterRecovery = false;
    let confirmingId: string | null = null;
    const confirmRecovery = (reconnectId: string) => {
      if (
        engine !== nextEngine ||
        !joined ||
        !transportConnected ||
        !peerPresent ||
        reporting !== null ||
        confirmingId === reconnectId
      )
        return;
      confirmingId = reconnectId;
      reporting = 'recovery';
      void reportVoiceMediaConnection(call.sessionId, true, reconnectId)
        .then((media) => {
          if (engine !== nextEngine) return;
          lossPending = false;
          if (!lossAfterRecovery && transportConnected && peerPresent)
            useLiveCallStore.getState().setMedia(media);
        })
        .catch(() => {
          confirmingId = null;
        })
        .finally(() => {
          if (engine !== nextEngine) return;
          reporting = null;
          if (lossAfterRecovery) {
            lossAfterRecovery = false;
            lossPending = false;
            confirmingId = null;
            reportLoss();
            return;
          }
          const currentId = useLiveCallStore.getState().media?.reconnectId;
          if (currentId && currentId !== reconnectId)
            confirmRecovery(currentId);
        });
    };
    const reportLoss = () => {
      if (engine !== nextEngine) return;
      const shouldReport = !lossPending && reporting === null;
      if (reporting === 'recovery') lossAfterRecovery = true;
      if (shouldReport) {
        // Reserve the report before store notifications can request recovery.
        lossPending = true;
        reporting = 'loss';
      }
      const state = useLiveCallStore.getState();
      if (
        state.media?.state === 'ACTIVE_VIDEO' ||
        state.media?.state === 'VIDEO_SWITCH_PENDING'
      )
        state.setVideoControls({ videoSuspended: true });
      useLiveCallStore
        .getState()
        .setPeerConnected(joined && transportConnected && peerPresent);
      if (!shouldReport) return;
      void reportVoiceMediaConnection(call.sessionId, false)
        .then((media) => {
          if (engine !== nextEngine) return;
          confirmingId = null;
          useLiveCallStore.getState().setMedia(media);
          if (media.reconnectId === null) lossPending = false;
        })
        .catch(() => {
          lossPending = false;
        })
        .finally(() => {
          if (engine !== nextEngine) return;
          reporting = null;
          const currentId = useLiveCallStore.getState().media?.reconnectId;
          if (currentId) confirmRecovery(currentId);
        });
    };
    const confirmGrace = () => {
      if (
        engine !== nextEngine ||
        !isCurrent() ||
        !joined ||
        !transportConnected ||
        !peerPresent ||
        graceStarted ||
        graceInFlight ||
        graceAttempts >= maxGraceAttempts
      )
        return;
      if (graceRetry !== null) clearTimeout(graceRetry);
      graceRetry = null;
      graceInFlight = true;
      graceAttempts += 1;
      void startVoiceGrace(call.sessionId)
        .then(() => {
          if (engine === nextEngine && isCurrent()) graceStarted = true;
        })
        .catch(() => {
          if (engine !== nextEngine || !isCurrent()) return;
          if (graceAttempts >= maxGraceAttempts) {
            useLiveCallStore
              .getState()
              .setError(
                'Audio connected, but call timing could not be confirmed.',
              );
            return;
          }
          graceRetry = setTimeout(() => {
            graceRetry = null;
            confirmGrace();
          }, graceRetryDelayMs);
        })
        .finally(() => {
          graceInFlight = false;
        });
    };
    const markPeerJoined = () => {
      if (engine !== nextEngine) return;
      peerPresent = true;
      useLiveCallStore
        .getState()
        .setPeerConnected(joined && transportConnected);
      const reconnectId = useLiveCallStore.getState().media?.reconnectId;
      if (reconnectId !== null && reconnectId !== undefined)
        confirmRecovery(reconnectId);
      confirmGrace();
    };
    const stopSuspendedCamera = () => {
      if (!videoEnabled || engine !== nextEngine) return;
      try {
        stopCallCamera(nextEngine);
      } catch {
        useLiveCallStore
          .getState()
          .setError(
            'Camera shutdown could not be confirmed. Return to voice and retry.',
          );
      }
      useLiveCallStore.getState().setVideoControls({ videoSuspended: true });
    };
    const unsubscribeState = useLiveCallStore.subscribe((state) => {
      if (!isCurrent()) {
        disconnectVoiceMedia();
        return;
      }
      if (
        (!state.videoScreenActive &&
          !canContinueCallVideo(connectedSessionId)) ||
        state.videoSuspended ||
        state.media?.state !== 'ACTIVE_VIDEO'
      )
        stopSuspendedCamera();
      if (
        state.media?.state === 'RECONNECTING' &&
        state.media.reconnectId !== null
      ) {
        confirmRecovery(state.media.reconnectId);
      }
    });
    const appStateSubscription = AppState.addEventListener(
      'change',
      (state) => {
        if (
          state !== 'active' &&
          engine === nextEngine &&
          !canContinueCallVideo(connectedSessionId)
        ) {
          const current = useLiveCallStore.getState();
          if (
            current.media?.state === 'ACTIVE_VIDEO' ||
            current.media?.state === 'VIDEO_SWITCH_PENDING'
          )
            current.setVideoControls({ videoSuspended: true });
          stopSuspendedCamera();
        }
      },
    );
    unsubscribeMedia = () => {
      if (graceRetry !== null) clearTimeout(graceRetry);
      graceRetry = null;
      unsubscribeState();
      appStateSubscription.remove();
    };
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Voice connection timed out.'));
      }, 20_000);
      const finish = (error?: Error) => {
        clearTimeout(timeout);
        cancelJoin = null;
        if (error) reject(error);
        else resolve();
      };
      cancelJoin = () => {
        finish(new Error('Voice connection was cancelled.'));
      };
      handler = {
        onLocalVideoStateChanged: (source, state, reason) => {
          if (
            engine !== nextEngine ||
            !videoEnabled ||
            source !== agora.VideoSourceType.VideoSourceCameraPrimary ||
            (state !==
              agora.LocalVideoStreamState.LocalVideoStreamStateFailed &&
              reason !==
                agora.LocalVideoStreamReason
                  .LocalVideoStreamReasonCaptureInbackground &&
              reason !==
                agora.LocalVideoStreamReason
                  .LocalVideoStreamReasonCaptureMultipleForegroundApps &&
              reason !==
                agora.LocalVideoStreamReason
                  .LocalVideoStreamReasonDeviceInterrupt)
          )
            return;
          useLiveCallStore
            .getState()
            .setError('Camera interrupted. Returning to voice.');
          stopSuspendedCamera();
          void settleSuspendedCallVideo(call).catch(() => {
            if (isCurrent())
              useLiveCallStore
                .getState()
                .setError(
                  'Camera interrupted. Could not return to voice; please retry.',
                );
          });
        },
        onJoinChannelSuccess: (connection) => {
          if (engine !== nextEngine) return;
          connectedLocalUid =
            typeof connection?.localUid === 'number' &&
            Number.isInteger(connection.localUid)
              ? connection.localUid
              : null;
          try {
            const controls = useLiveCallStore.getState();
            checkCode(
              nextEngine.muteLocalAudioStream(controls.microphoneMuted),
              'Microphone control',
            );
            checkCode(
              nextEngine.setEnableSpeakerphone(controls.speakerEnabled),
              'Audio route',
            );
          } catch (cause) {
            finish(
              cause instanceof Error
                ? cause
                : new Error('Audio controls could not be restored.'),
            );
            return;
          }
          joined = true;
          channelJoined = true;
          transportConnected = true;
          useLiveCallStore.getState().setPeerConnected(peerPresent);
          if (peerPresent) markPeerJoined();
          finish();
        },
        onUserJoined: (_connection, uid) => {
          if (engine !== nextEngine) return;
          useLiveCallStore.getState().setRemoteUid(uid);
          prepareCallPictureInPicture();
          markPeerJoined();
        },
        onUserOffline: () => {
          if (engine !== nextEngine) return;
          peerPresent = false;
          useLiveCallStore.getState().setRemoteUid(null);
          reportLoss();
        },
        onConnectionStateChanged: (_connection, state) => {
          if (engine !== nextEngine) return;
          if (state === agora.ConnectionStateType.ConnectionStateReconnecting) {
            channelJoined = false;
            transportConnected = false;
            reportLoss();
          } else if (
            state === agora.ConnectionStateType.ConnectionStateFailed
          ) {
            channelJoined = false;
            transportConnected = false;
            if (joined) reportLoss();
            useLiveCallStore.getState().setError('Voice connection was lost.');
            if (!joined) finish(new Error('Voice connection failed.'));
          } else if (
            state === agora.ConnectionStateType.ConnectionStateConnected
          ) {
            channelJoined = joined;
            transportConnected = true;
            useLiveCallStore.getState().setPeerConnected(joined && peerPresent);
            if (joined && peerPresent) markPeerJoined();
            const reconnectId = useLiveCallStore.getState().media?.reconnectId;
            if (reconnectId !== null && reconnectId !== undefined) {
              confirmRecovery(reconnectId);
            }
          }
        },
        onTokenPrivilegeWillExpire: () => {
          void renewVoiceToken(call.sessionId)
            .then(({ token }) => {
              if (engine === nextEngine)
                checkCode(nextEngine.renewToken(token), 'Token renewal');
            })
            .catch(() => {
              if (engine === nextEngine)
                useLiveCallStore
                  .getState()
                  .setError('Audio authorization could not be renewed.');
            });
        },
      };
      // Some Android bridge versions return numeric zero. Treat it as
      // provisional: only the SDK join callback can confirm a connection.
      const registration: unknown = nextEngine.registerEventHandler(handler);
      if (registration !== true && registration !== 0) {
        finish(new Error('Could not register voice events.'));
        return;
      }
      const code = nextEngine.joinChannelWithUserAccount(
        token,
        call.channelName,
        call.userId,
        {
          autoSubscribeAudio: true,
          autoSubscribeVideo: true,
          publishMicrophoneTrack: !microphoneMuted,
          publishCameraTrack: false,
        },
      );
      if (code < 0) finish(new Error(`Voice join failed (${String(code)}).`));
    });
    if (generation !== mediaGeneration)
      throw new Error('Voice connection was cancelled.');
  })();
  const task = connecting;
  try {
    await task;
  } catch (error) {
    if (connectedSessionId === call.sessionId) disconnectVoiceMedia();
    throw error;
  } finally {
    if (connecting === task) {
      connecting = null;
      connectingGeneration = null;
    }
  }
};
