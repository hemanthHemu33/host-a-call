import { create } from 'zustand';

import type { ActiveCall, CallEnd, CallMediaState } from './voice-call.api';

type LiveCallState = {
  generation: number;
  microphoneMuted: boolean;
  speakerEnabled: boolean;
  videoScreenActive: boolean;
  videoScreenOwner: symbol | null;
  videoSuspended: boolean;
  cameraPaused: boolean;
  videoRecoveryPending: boolean;
  active: ActiveCall | null;
  ended: CallEnd | null;
  error: string | null;
  media: CallMediaState | null;
  peerConnected: boolean;
  remoteUid: number | null;
  signalingConnected: boolean;
  setActive: (active: ActiveCall | null) => void;
  setEnded: (ended: CallEnd | null) => void;
  setError: (error: string | null) => void;
  setMedia: (media: CallMediaState | null) => void;
  setPeerConnected: (connected: boolean) => void;
  setRemoteUid: (uid: number | null) => void;
  setSignalingConnected: (connected: boolean) => void;
  setAudioControls: (controls: {
    microphoneMuted?: boolean;
    speakerEnabled?: boolean;
  }) => void;
  setVideoControls: (controls: {
    videoScreenActive?: boolean;
    videoScreenOwner?: symbol | null;
    videoSuspended?: boolean;
    cameraPaused?: boolean;
    videoRecoveryPending?: boolean;
  }) => void;
  reset: () => void;
};

export const useLiveCallStore = create<LiveCallState>((set) => ({
  generation: 0,
  microphoneMuted: false,
  speakerEnabled: false,
  videoScreenActive: false,
  videoScreenOwner: null,
  videoSuspended: false,
  cameraPaused: false,
  videoRecoveryPending: false,
  active: null,
  ended: null,
  error: null,
  media: null,
  peerConnected: false,
  remoteUid: null,
  signalingConnected: false,
  setActive: (active) => {
    set((previous) => {
      const changed =
        active?.sessionId !== previous.active?.sessionId ||
        active?.userId !== previous.active?.userId;
      return {
        active,
        ...(changed
          ? {
              generation: previous.generation + 1,
              microphoneMuted: false,
              speakerEnabled: false,
              videoScreenActive: false,
              videoScreenOwner: null,
              videoSuspended: false,
              cameraPaused: false,
              videoRecoveryPending: false,
              error: null,
              media: null,
              peerConnected: false,
              remoteUid: null,
            }
          : {}),
      };
    });
  },
  setEnded: (ended) => {
    set((previous) => ({
      generation: previous.generation + 1,
      microphoneMuted: false,
      speakerEnabled: false,
      videoScreenActive: false,
      videoScreenOwner: null,
      videoSuspended: false,
      cameraPaused: false,
      videoRecoveryPending: false,
      ended,
      active: null,
      error: null,
      media: null,
      peerConnected: false,
      remoteUid: null,
    }));
  },
  setError: (error) => {
    set({ error });
  },
  setMedia: (media) => {
    set((previous) =>
      (media !== null && previous.active?.sessionId !== media.sessionId) ||
      (previous.media !== null &&
        media !== null &&
        previous.media.sessionId === media.sessionId &&
        (previous.media.revision > media.revision ||
          (previous.media.revision === media.revision &&
            Date.parse(previous.media.serverNow) >
              Date.parse(media.serverNow))))
        ? previous
        : { media },
    );
  },
  setPeerConnected: (peerConnected) => {
    set({ peerConnected });
  },
  setRemoteUid: (remoteUid) => {
    set({ remoteUid });
  },
  setSignalingConnected: (signalingConnected) => {
    set({ signalingConnected });
  },
  setAudioControls: (controls) => {
    set((previous) => (previous.active === null ? previous : controls));
  },
  setVideoControls: (controls) => {
    set(controls);
  },
  reset: () => {
    set((previous) => ({
      generation: previous.generation + 1,
      microphoneMuted: false,
      speakerEnabled: false,
      videoScreenActive: false,
      videoScreenOwner: null,
      videoSuspended: false,
      cameraPaused: false,
      videoRecoveryPending: false,
      active: null,
      ended: null,
      error: null,
      media: null,
      peerConnected: false,
      remoteUid: null,
      signalingConnected: false,
    }));
  },
}));

export const captureLiveCallScope = (
  call: Pick<ActiveCall, 'sessionId' | 'userId'>,
) => {
  const generation = useLiveCallStore.getState().generation;
  return () => {
    const current = useLiveCallStore.getState();
    return (
      current.generation === generation &&
      current.active?.sessionId === call.sessionId &&
      current.active.userId === call.userId
    );
  };
};
