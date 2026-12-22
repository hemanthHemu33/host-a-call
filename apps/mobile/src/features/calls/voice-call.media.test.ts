import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppState, Platform, type AppStateStatus } from 'react-native';

type TestHandler = {
  onLocalVideoStateChanged?: (
    source: number,
    state: number,
    reason: number,
  ) => void;
  onConnectionStateChanged?: (_connection: unknown, state: number) => void;
  onJoinChannelSuccess?: (connection?: { localUid: number }) => void;
  onUserJoined?: (_connection: unknown, uid: number) => void;
  onUserOffline?: () => void;
  onTokenPrivilegeWillExpire?: () => void;
};

const native = vi.hoisted(() => ({
  handler: null as TestHandler | null,
  registration: vi.fn<() => unknown>(() => true),
  join: vi.fn(() => 0),
  leave: vi.fn(() => 0),
  release: vi.fn(() => 0),
  updateVideo: vi.fn(() => 0),
  preview: vi.fn(() => 0),
  localVideo: vi.fn<(enabled: boolean) => number>(() => 0),
  stopPreview: vi.fn(() => 0),
  cameraMute: vi.fn<(muted: boolean) => number>(() => 0),
  audioMute: vi.fn<(muted: boolean) => number>(() => 0),
  speaker: vi.fn<(enabled: boolean) => number>(() => 0),
  defaultSpeaker: vi.fn<(enabled: boolean) => number>(() => 0),
  microphonePermission: vi.fn<() => Promise<{ granted: boolean }>>(() =>
    Promise.resolve({ granted: true }),
  ),
  cameraPermission: vi.fn<
    () => Promise<{ granted: boolean; canAskAgain: boolean }>
  >(() => Promise.resolve({ granted: true, canAskAgain: true })),
  requestCameraPermission: vi.fn(() => Promise.resolve({ granted: true })),
}));

const api = vi.hoisted(() => ({
  grace: vi.fn(() =>
    Promise.resolve({ sessionId: 'session', state: 'CONNECTED_GRACE' }),
  ),
  report: vi.fn<
    (
      _sessionId: string,
      _connected: boolean,
      _reconnectId?: string,
    ) => Promise<unknown>
  >(() => Promise.resolve({})),
  renew: vi.fn(() => Promise.resolve({ token: 'renewed-token' })),
  recoverVideo: vi.fn(() => Promise.resolve(null)),
  startPip: vi.fn<(...args: unknown[]) => void>(),
  preparePip: vi.fn(() => true),
  stopPip: vi.fn(),
}));

vi.mock('expo-audio', () => ({
  getRecordingPermissionsAsync: native.microphonePermission,
  requestRecordingPermissionsAsync: () => Promise.resolve({ granted: true }),
}));
vi.mock('expo-camera', () => ({
  Camera: {
    getCameraPermissionsAsync: native.cameraPermission,
    requestCameraPermissionsAsync: native.requestCameraPermission,
  },
}));

vi.mock('react-native-agora', () => ({
  ChannelProfileType: { ChannelProfileCommunication: 0 },
  ConnectionStateType: {
    ConnectionStateConnected: 3,
    ConnectionStateFailed: 5,
    ConnectionStateReconnecting: 4,
  },
  VideoSourceType: { VideoSourceCameraPrimary: 0 },
  LocalVideoStreamState: { LocalVideoStreamStateFailed: 3 },
  LocalVideoStreamReason: {
    LocalVideoStreamReasonCaptureInbackground: 6,
    LocalVideoStreamReasonCaptureMultipleForegroundApps: 7,
    LocalVideoStreamReasonDeviceInterrupt: 14,
  },
  createAgoraRtcEngine: () => ({
    enableAudio: () => 0,
    enableVideo: () => 0,
    enableLocalVideo: native.localVideo,
    initialize: () => 0,
    joinChannelWithUserAccount: native.join,
    leaveChannel: native.leave,
    muteLocalAudioStream: native.audioMute,
    registerEventHandler: (handler: TestHandler) => {
      native.handler = handler;
      return native.registration();
    },
    release: native.release,
    startPreview: native.preview,
    stopPreview: native.stopPreview,
    updateChannelMediaOptions: native.updateVideo,
    muteLocalVideoStream: native.cameraMute,
    switchCamera: () => 0,
    renewToken: () => 0,
    setChannelProfile: () => 0,
    setEnableSpeakerphone: native.speaker,
    setDefaultAudioRouteToSpeakerphone: native.defaultSpeaker,
    unregisterEventHandler: () => true,
  }),
}));

vi.mock('./voice-call.api', () => ({
  startVoiceGrace: api.grace,
  reportVoiceMediaConnection: api.report,
  renewVoiceToken: api.renew,
}));
vi.mock('./voice-call.video-recovery', () => ({
  settleSuspendedCallVideo: api.recoverVideo,
}));
vi.mock('./ios-call-pip', () => ({
  startIosCallPictureInPicture: api.startPip,
  prepareIosCallPictureInPicture: api.preparePip,
  stopIosCallPictureInPicture: api.stopPip,
  isIosCallPictureInPictureActive: () => false,
}));

import {
  connectVoiceMedia,
  disconnectVoiceMedia,
  setCallVideoEnabled,
  setCallCameraMuted,
  ensureCallCameraPermission,
  setVoiceMuted,
  setVoiceSpeaker,
  isVoiceMediaConnected,
  startCallPictureInPicture,
} from './voice-call.media';
import { useLiveCallStore } from './voice-call.state';
import type { ActiveCall, CallMediaState } from './voice-call.api';

const sessionId = '9c7e3f01-7b37-41a7-b290-6cbb5d7d4755';
const now = '2026-11-12T09:00:00.000Z';
const call: ActiveCall = {
  acceptedAt: now,
  appId: 'test-app',
  channelName: 'private-channel',
  peerDisplayName: 'Host',
  peerId: 'host-id',
  requestedAt: now,
  ringDurationSeconds: 0,
  sessionId,
  state: 'CONNECTING',
  token: 'signed-rtc-token',
  userId: 'caller-id',
};
const reconnecting: CallMediaState = {
  billingPaused: true,
  revision: 1,
  endReason: null,
  fundedUntilAt: now,
  ratePerMinInr: 5,
  videoRatePerMinInr: 10,
  reconnectDeadlineAt: now,
  reconnectId: 'reconnect-id',
  serverNow: now,
  sessionId,
  state: 'RECONNECTING',
  videoRequestExpiresAt: null,
  videoRequestedBy: null,
};

describe('Agora voice media', () => {
  beforeEach(() => {
    native.registration.mockReset().mockReturnValue(true);
    native.audioMute.mockReset().mockReturnValue(0);
    native.speaker.mockReset().mockReturnValue(0);
    native.defaultSpeaker.mockReset().mockReturnValue(0);
    native.microphonePermission
      .mockReset()
      .mockResolvedValue({ granted: true });
    api.renew.mockReset().mockResolvedValue({ token: 'renewed-token' });
    native.handler = null;
    native.join.mockClear();
    native.leave.mockClear();
    native.release.mockClear();
    native.updateVideo.mockReset().mockReturnValue(0);
    native.localVideo.mockReset().mockReturnValue(0);
    native.stopPreview.mockReset().mockReturnValue(0);
    native.cameraMute.mockReset().mockReturnValue(0);
    native.cameraPermission
      .mockReset()
      .mockResolvedValue({ granted: true, canAskAgain: true });
    native.requestCameraPermission
      .mockReset()
      .mockResolvedValue({ granted: true });
    AppState.currentState = 'active';
    native.preview.mockClear();
    api.grace.mockClear();
    api.report.mockReset();
    api.recoverVideo.mockReset().mockResolvedValue(null);
    api.startPip.mockReset();
    api.preparePip.mockReset().mockReturnValue(true);
    api.stopPip.mockReset();
    useLiveCallStore.getState().reset();
  });

  afterEach(() => {
    AppState.currentState = 'active';
    disconnectVoiceMedia();
  });

  const join = async () => {
    useLiveCallStore.getState().setActive(call);
    useLiveCallStore.getState().setVideoControls({
      videoScreenActive: true,
      videoScreenOwner: Symbol('synthetic-screen'),
    });
    const pending = connectVoiceMedia(call);
    await vi.waitFor(() => {
      expect(native.join).toHaveBeenCalledOnce();
    });
    native.handler?.onJoinChannelSuccess?.({ localUid: 123 });
    await pending;
  };

  it('waits for the local join before starting grace when the peer arrives first', async () => {
    useLiveCallStore.getState().setActive(call);
    const pending = connectVoiceMedia(call).then(
      () => ({ ok: true }),
      () => ({ ok: false }),
    );
    await vi.waitFor(() => {
      expect(native.join).toHaveBeenCalledOnce();
    });
    native.handler?.onUserJoined?.(null, 42);
    expect(api.grace).not.toHaveBeenCalled();
    expect(useLiveCallStore.getState().peerConnected).toBe(false);
    native.handler?.onJoinChannelSuccess?.();
    expect(await pending).toEqual({ ok: true });
    expect(api.grace).toHaveBeenCalledOnce();
    expect(useLiveCallStore.getState().peerConnected).toBe(true);
  });

  it('does not start grace if an early peer leaves before the local join', async () => {
    api.report.mockResolvedValue({});
    useLiveCallStore.getState().setActive(call);
    const pending = connectVoiceMedia(call).then(
      () => ({ ok: true }),
      () => ({ ok: false }),
    );
    await vi.waitFor(() => {
      expect(native.join).toHaveBeenCalledOnce();
    });
    native.handler?.onUserJoined?.(null, 42);
    native.handler?.onUserOffline?.();
    native.handler?.onJoinChannelSuccess?.();
    expect(await pending).toEqual({ ok: true });
    expect(api.grace).not.toHaveBeenCalled();
    expect(useLiveCallStore.getState().peerConnected).toBe(false);
  });

  it('accepts a numeric zero registration provisionally and still requires a join callback', async () => {
    native.registration.mockReturnValue(0);
    useLiveCallStore.getState().setActive(call);
    let completed = false;
    const pending = connectVoiceMedia(call).then(
      () => {
        completed = true;
        return { ok: true };
      },
      () => {
        completed = true;
        return { ok: false };
      },
    );
    await vi.waitFor(() => {
      expect(native.join).toHaveBeenCalledOnce();
    });
    expect(completed).toBe(false);
    expect(api.grace).not.toHaveBeenCalled();
    expect(useLiveCallStore.getState().peerConnected).toBe(false);
    native.handler?.onJoinChannelSuccess?.();
    expect(await pending).toEqual({ ok: true });
    expect(api.grace).not.toHaveBeenCalled();
  });

  it('does not confirm a numeric-zero registration if the join is cancelled', async () => {
    native.registration.mockReturnValue(0);
    useLiveCallStore.getState().setActive(call);
    const pending = connectVoiceMedia(call);
    const rejected = expect(pending).rejects.toThrow(
      'Voice connection was cancelled.',
    );
    await vi.waitFor(() => {
      expect(native.join).toHaveBeenCalledOnce();
    });
    disconnectVoiceMedia();
    await rejected;
    expect(api.grace).not.toHaveBeenCalled();
    expect(useLiveCallStore.getState().peerConnected).toBe(false);
  });

  it('times out and cleans up when a provisional registration receives no join callback', async () => {
    vi.useFakeTimers();
    try {
      native.registration.mockReturnValue(0);
      useLiveCallStore.getState().setActive(call);
      const pending = connectVoiceMedia(call);
      const rejected = expect(pending).rejects.toThrow(
        'Voice connection timed out.',
      );
      await vi.waitFor(() => {
        expect(native.join).toHaveBeenCalledOnce();
      });
      await vi.advanceTimersByTimeAsync(20_000);
      await rejected;
      expect(native.leave).toHaveBeenCalledOnce();
      expect(native.release).toHaveBeenCalledOnce();
      expect(api.grace).not.toHaveBeenCalled();
      expect(useLiveCallStore.getState().peerConnected).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([false, -1, 1, undefined, null])(
    'rejects an invalid or unsuccessful event registration result %s',
    async (result) => {
      native.registration.mockReturnValue(result);
      useLiveCallStore.getState().setActive(call);
      await expect(connectVoiceMedia(call)).rejects.toThrow(
        'Could not register voice events.',
      );
      expect(native.join).not.toHaveBeenCalled();
      expect(api.grace).not.toHaveBeenCalled();
    },
  );

  it.each(['resolve', 'reject'])(
    'reports a loss after an in-flight recovery %s without applying its stale success',
    async (outcome) => {
      let resolve!: (state: CallMediaState) => void;
      let reject!: (cause: Error) => void;
      const confirmation = new Promise<CallMediaState>((done, fail) => {
        resolve = done;
        reject = fail;
      });
      let losses = 0;
      const nextWindow = {
        ...reconnecting,
        revision: 3,
        reconnectId: 'next-reconnect-id',
      };
      api.report.mockImplementation((_session, connected) =>
        connected
          ? confirmation
          : Promise.resolve(++losses === 1 ? reconnecting : nextWindow),
      );
      await join();
      native.handler?.onUserJoined?.(null, 42);
      native.handler?.onUserOffline?.();
      await vi.waitFor(() => {
        expect(useLiveCallStore.getState().media).toBe(reconnecting);
      });
      native.handler?.onUserJoined?.(null, 42);
      expect(api.report).toHaveBeenCalledWith(sessionId, true, 'reconnect-id');
      for (let i = 0; i < 10; i++) native.handler?.onUserOffline?.();
      const connectedAfterLoss = useLiveCallStore.getState().peerConnected;
      const applied: string[] = [];
      const unsubscribe = useLiveCallStore.subscribe((state) => {
        if (state.media !== null) applied.push(state.media.state);
      });
      try {
        if (outcome === 'resolve')
          resolve({
            ...reconnecting,
            state: 'ACTIVE_VIDEO',
            reconnectId: null,
            revision: 2,
          });
        else reject(new Error('Synthetic lost recovery response'));
        await vi.waitFor(() => {
          expect(
            api.report.mock.calls.filter(([, connected]) => !connected),
          ).toHaveLength(2);
        });
        expect(connectedAfterLoss).toBe(false);
        expect(applied).not.toContain('ACTIVE_VIDEO');
        expect(useLiveCallStore.getState().media).toBe(nextWindow);
        expect(useLiveCallStore.getState().remoteUid).toBeNull();
      } finally {
        unsubscribe();
      }
    },
  );

  it('serializes confirmations when a newer reconnect window arrives before the old reply', async () => {
    let resolve!: (state: CallMediaState) => void;
    const first = new Promise<CallMediaState>((done) => {
      resolve = done;
    });
    const nextWindow = {
      ...reconnecting,
      revision: 3,
      reconnectId: 'next-reconnect-id',
    };
    api.report.mockImplementation((_session, connected, proof) =>
      !connected
        ? Promise.resolve(reconnecting)
        : proof === 'reconnect-id'
          ? first
          : Promise.resolve({
              ...nextWindow,
              state: 'ACTIVE_VOICE',
              reconnectId: null,
              revision: 4,
            }),
    );
    await join();
    native.handler?.onUserJoined?.(null, 42);
    useLiveCallStore.getState().setMedia(reconnecting);
    useLiveCallStore.getState().setMedia(nextWindow);
    const beforeReply = api.report.mock.calls.filter(
      ([, connected]) => connected,
    ).length;
    resolve({
      ...reconnecting,
      state: 'ACTIVE_VOICE',
      reconnectId: null,
      revision: 2,
    });
    await vi.waitFor(() => {
      expect(useLiveCallStore.getState().media?.revision).toBe(4);
    });
    expect(beforeReply).toBe(1);
    expect(
      api.report.mock.calls.filter(([, connected]) => connected),
    ).toHaveLength(2);
    expect(api.report).toHaveBeenLastCalledWith(
      sessionId,
      true,
      'next-reconnect-id',
    );
  });

  it('waits for a loss report before confirming the latest reconnect proof', async () => {
    let resolve!: (state: CallMediaState) => void;
    const loss = new Promise<CallMediaState>((done) => {
      resolve = done;
    });
    const nextWindow = {
      ...reconnecting,
      revision: 2,
      reconnectId: 'next-reconnect-id',
    };
    api.report.mockImplementation((_session, connected) =>
      connected
        ? Promise.resolve({
            ...nextWindow,
            state: 'ACTIVE_VOICE',
            reconnectId: null,
            revision: 3,
          })
        : loss,
    );
    await join();
    useLiveCallStore.getState().setMedia(reconnecting);
    native.handler?.onUserOffline?.();
    native.handler?.onUserJoined?.(null, 42);
    expect(
      api.report.mock.calls.filter(([, connected]) => connected),
    ).toHaveLength(0);
    resolve(nextWindow);
    await vi.waitFor(() => {
      expect(useLiveCallStore.getState().media?.revision).toBe(3);
    });
    expect(
      api.report.mock.calls.filter(([, connected]) => connected),
    ).toHaveLength(1);
    expect(api.report).toHaveBeenLastCalledWith(
      sessionId,
      true,
      'next-reconnect-id',
    );
  });

  it('recovers a rapid leave-and-return through one queued loss and the next confirmation', async () => {
    let resolve!: (state: CallMediaState) => void;
    const first = new Promise<CallMediaState>((done) => {
      resolve = done;
    });
    let losses = 0;
    const nextWindow = {
      ...reconnecting,
      revision: 3,
      reconnectId: 'next-reconnect-id',
    };
    api.report.mockImplementation((_session, connected, proof) =>
      !connected
        ? Promise.resolve(++losses === 1 ? reconnecting : nextWindow)
        : proof === 'reconnect-id'
          ? first
          : Promise.resolve({
              ...nextWindow,
              state: 'ACTIVE_VOICE',
              reconnectId: null,
              revision: 4,
            }),
    );
    await join();
    native.handler?.onUserJoined?.(null, 42);
    native.handler?.onUserOffline?.();
    await vi.waitFor(() => {
      expect(useLiveCallStore.getState().media).toBe(reconnecting);
    });
    native.handler?.onUserJoined?.(null, 42);
    for (let i = 0; i < 10; i++) {
      native.handler?.onUserOffline?.();
      native.handler?.onUserJoined?.(null, 42);
    }
    resolve({
      ...reconnecting,
      state: 'ACTIVE_VOICE',
      reconnectId: null,
      revision: 2,
    });
    await vi.waitFor(() => {
      expect(useLiveCallStore.getState().media?.revision).toBe(4);
    });
    expect(
      api.report.mock.calls.filter(([, connected]) => !connected),
    ).toHaveLength(2);
    expect(
      api.report.mock.calls.filter(([, connected]) => connected),
    ).toHaveLength(2);
    expect(useLiveCallStore.getState().peerConnected).toBe(true);
  });

  it('does not retry a failed confirmation in a loop and permits the next authoritative refresh', async () => {
    api.report
      .mockRejectedValueOnce(new Error('Synthetic confirmation failure'))
      .mockResolvedValueOnce({
        ...reconnecting,
        state: 'ACTIVE_VOICE',
        reconnectId: null,
        revision: 2,
      });
    await join();
    native.handler?.onUserJoined?.(null, 42);
    useLiveCallStore.getState().setMedia(reconnecting);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.report).toHaveBeenCalledOnce();
    useLiveCallStore.getState().setMedia({ ...reconnecting });
    await vi.waitFor(() => {
      expect(useLiveCallStore.getState().media?.revision).toBe(2);
    });
    expect(api.report).toHaveBeenCalledTimes(2);
  });

  it.each(['resolve', 'reject'])(
    'discards an old engines queued loss after its confirmation %s and account replacement',
    async (outcome) => {
      let resolve!: (state: CallMediaState) => void;
      let reject!: (cause: Error) => void;
      const first = new Promise<CallMediaState>((done, fail) => {
        resolve = done;
        reject = fail;
      });
      api.report.mockImplementation((_session, connected) =>
        connected ? first : Promise.resolve(reconnecting),
      );
      await join();
      native.handler?.onUserJoined?.(null, 42);
      native.handler?.onUserOffline?.();
      await vi.waitFor(() => {
        expect(useLiveCallStore.getState().media).toBe(reconnecting);
      });
      native.handler?.onUserJoined?.(null, 42);
      native.handler?.onUserOffline?.();
      useLiveCallStore.getState().reset();
      const nextCall = { ...call, userId: 'replacement-user' };
      useLiveCallStore.getState().setActive(nextCall);
      const nextMedia = {
        ...reconnecting,
        state: 'ACTIVE_VOICE' as const,
        reconnectId: null,
        revision: 8,
      };
      useLiveCallStore.getState().setMedia(nextMedia);
      const connected = connectVoiceMedia(nextCall);
      await vi.waitFor(() => {
        expect(native.join).toHaveBeenCalledTimes(2);
      });
      native.handler?.onJoinChannelSuccess?.();
      await connected;
      if (outcome === 'resolve')
        resolve({
          ...reconnecting,
          state: 'ACTIVE_VIDEO',
          reconnectId: null,
          revision: 2,
        });
      else reject(new Error('Synthetic old recovery failure'));
      await new Promise((done) => setTimeout(done, 0));
      expect(api.report).toHaveBeenCalledTimes(2);
      expect(useLiveCallStore.getState().active).toBe(nextCall);
      expect(useLiveCallStore.getState().media).toBe(nextMedia);
      expect(isVoiceMediaConnected(sessionId)).toBe(true);
      expect(native.release).toHaveBeenCalledOnce();
    },
  );

  it('rejects an explicitly cancelled permission-stage connection instead of reporting success', async () => {
    useLiveCallStore.getState().setActive(call);
    let permit!: (value: { granted: boolean }) => void;
    native.microphonePermission.mockReturnValueOnce(
      new Promise((resolve) => {
        permit = resolve;
      }),
    );
    const pending = connectVoiceMedia(call).then(
      () => null,
      (error: unknown) => error,
    );
    disconnectVoiceMedia();
    permit({ granted: true });
    expect(await pending).toBeInstanceOf(Error);
    expect(native.join).not.toHaveBeenCalled();
  });

  it('shares the original same-call join failure without starting another native join', async () => {
    useLiveCallStore.getState().setActive(call);
    native.join.mockReturnValue(-1);
    try {
      const results = await Promise.all(
        [0, 1].map(() =>
          connectVoiceMedia(call).then(
            () => null,
            (error: unknown) => error,
          ),
        ),
      );
      expect(native.join).toHaveBeenCalledOnce();
      expect(results[0]).toBeInstanceOf(Error);
      expect(results[1]).toBe(results[0]);
    } finally {
      native.join.mockReturnValue(0);
    }
  });

  it('waits for the existing same-call join instead of returning early', async () => {
    useLiveCallStore.getState().setActive(call);
    const first = connectVoiceMedia(call);
    await vi.waitFor(() => {
      expect(native.join).toHaveBeenCalledOnce();
    });
    let finished = false;
    const second = connectVoiceMedia(call).then(() => {
      finished = true;
    });
    await Promise.resolve();
    const early = finished;
    native.handler?.onJoinChannelSuccess?.();
    await Promise.all([first, second]);
    expect(early).toBe(false);
    expect(native.join).toHaveBeenCalledOnce();
  });

  it('does not authorize camera publication before the native channel join succeeds', async () => {
    useLiveCallStore.getState().setActive(call);
    useLiveCallStore.getState().setVideoControls({
      videoScreenActive: true,
      videoScreenOwner: Symbol('synthetic-screen'),
    });
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    const pending = connectVoiceMedia(call);
    await vi.waitFor(() => {
      expect(native.join).toHaveBeenCalledOnce();
    });
    const ready = isVoiceMediaConnected(sessionId);
    let permitted = true;
    try {
      setCallVideoEnabled(true);
    } catch {
      permitted = false;
    }
    native.handler?.onJoinChannelSuccess?.();
    await pending;
    expect(ready).toBe(false);
    expect(permitted).toBe(false);
    expect(isVoiceMediaConnected(sessionId)).toBe(true);
  });

  it('stops capture immediately on native reconnect while the server report is pending', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    setCallVideoEnabled(true);
    let finish!: (media: CallMediaState) => void;
    api.report.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    native.handler?.onConnectionStateChanged?.(null, 4);
    const stopped = native.localVideo.mock.calls.at(-1)?.[0] === false;
    finish({ ...reconnecting, revision: 3 });
    await Promise.resolve();
    expect(stopped).toBe(true);
  });

  it('stops local capture and preview when Camera off is selected', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    setCallVideoEnabled(true);
    setCallCameraMuted(true);
    expect(native.localVideo).toHaveBeenLastCalledWith(false);
    expect(native.stopPreview).toHaveBeenCalledOnce();
    expect(native.updateVideo).toHaveBeenLastCalledWith(
      expect.objectContaining({ publishCameraTrack: false }),
    );
    expect(native.release).not.toHaveBeenCalled();
  });

  it('keeps capture paused through an audio engine rebuild until an explicit Camera on action', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    setCallVideoEnabled(true);
    setCallCameraMuted(true);
    disconnectVoiceMedia();
    native.join.mockClear();
    native.preview.mockClear();
    native.localVideo.mockClear();
    const pending = connectVoiceMedia(call);
    await vi.waitFor(() => {
      expect(native.join).toHaveBeenCalledOnce();
    });
    native.handler?.onJoinChannelSuccess?.();
    await pending;
    expect(useLiveCallStore.getState().cameraPaused).toBe(true);
    expect(native.localVideo).not.toHaveBeenCalledWith(true);
    expect(native.preview).not.toHaveBeenCalled();
    setCallCameraMuted(false);
    expect(useLiveCallStore.getState().cameraPaused).toBe(false);
    expect(native.localVideo).toHaveBeenLastCalledWith(true);
    expect(native.preview).toHaveBeenCalledOnce();
  });

  it('releases the engine when Camera off cannot confirm shutdown', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    setCallVideoEnabled(true);
    native.updateVideo.mockReturnValueOnce(-1);
    expect(() => {
      setCallCameraMuted(true);
    }).toThrow();
    expect(native.localVideo).toHaveBeenLastCalledWith(false);
    expect(native.release).toHaveBeenCalledOnce();
  });

  it('revokes native camera publication on screen exit and requires a fresh video action', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    setCallVideoEnabled(true);
    useLiveCallStore.getState().setVideoControls({ videoScreenActive: false });
    expect(native.localVideo).toHaveBeenLastCalledWith(false);
    expect(() => {
      setCallVideoEnabled(true);
    }).toThrow(/consent/i);
    useLiveCallStore.getState().setVideoControls({ videoScreenActive: true });
    expect(() => {
      setCallVideoEnabled(true);
    }).toThrow(/consent/i);
    useLiveCallStore.getState().setVideoControls({ videoSuspended: false });
    setCallVideoEnabled(true);
    expect(native.localVideo).toHaveBeenLastCalledWith(true);
  });

  it('releases the engine if a background camera shutdown cannot stop capture', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    setCallVideoEnabled(true);
    native.localVideo.mockReturnValue(-1);
    useLiveCallStore.getState().setVideoControls({ videoSuspended: true });
    expect(native.release).toHaveBeenCalledOnce();
    expect(useLiveCallStore.getState().error).toContain(
      'Camera shutdown could not be confirmed',
    );
    expect(useLiveCallStore.getState().videoSuspended).toBe(true);
  });

  it('stops a publishing camera when server media enters reconnecting', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    setCallVideoEnabled(true);
    useLiveCallStore.getState().setMedia({ ...reconnecting, revision: 3 });
    expect(native.localVideo).toHaveBeenLastCalledWith(false);
    expect(native.stopPreview).toHaveBeenCalledOnce();
  });

  it.each([6, 7, 14])(
    'stops interrupted camera capture and requests voice recovery for reason %i',
    async (reason) => {
      await join();
      useLiveCallStore
        .getState()
        .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
      setCallVideoEnabled(true);
      native.handler?.onLocalVideoStateChanged?.(0, 0, reason);
      expect(native.localVideo).toHaveBeenLastCalledWith(false);
      expect(useLiveCallStore.getState().videoSuspended).toBe(true);
      expect(api.recoverVideo).toHaveBeenCalledWith(call);
      expect(useLiveCallStore.getState().error).toContain('Camera interrupted');
    },
  );

  it('ignores normal video events and interruptions for other sources', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    setCallVideoEnabled(true);
    native.handler?.onLocalVideoStateChanged?.(0, 1, 0);
    native.handler?.onLocalVideoStateChanged?.(2, 3, 6);
    expect(native.localVideo).toHaveBeenLastCalledWith(true);
    expect(api.recoverVideo).not.toHaveBeenCalled();
  });

  it('reports a failed voice transition without reviving the camera', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    setCallVideoEnabled(true);
    api.recoverVideo.mockRejectedValueOnce(new Error('Connection unavailable'));
    native.handler?.onLocalVideoStateChanged?.(0, 3, 1);
    await vi.waitFor(() => {
      expect(useLiveCallStore.getState().error).toContain(
        'Could not return to voice',
      );
    });
    expect(native.localVideo).toHaveBeenLastCalledWith(false);
    expect(useLiveCallStore.getState().videoSuspended).toBe(true);
  });

  it('ties picture-in-picture cleanup and recovery to the current call', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    setCallVideoEnabled(true);
    native.handler?.onUserJoined?.(null, 456);
    startCallPictureInPicture();
    expect(api.startPip).toHaveBeenCalledWith(
      expect.anything(),
      sessionId,
      'private-channel',
      123,
      456,
      expect.any(Function),
    );
    const stopped = api.startPip.mock.calls[0][5] as (failed: boolean) => void;
    AppState.currentState = 'background';
    stopped(false);
    expect(useLiveCallStore.getState().videoSuspended).toBe(true);
    expect(native.localVideo).toHaveBeenLastCalledWith(false);
    expect(api.recoverVideo).toHaveBeenCalledWith(call);
    disconnectVoiceMedia();
    api.recoverVideo.mockClear();
    stopped(true);
    expect(api.recoverVideo).not.toHaveBeenCalled();
  });

  it('prepares automatic iOS picture-in-picture when the video peer is ready', async () => {
    const previous = Object.getOwnPropertyDescriptor(Platform, 'OS');
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    try {
      await join();
      useLiveCallStore
        .getState()
        .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
      native.handler?.onUserJoined?.(null, 456);
      setCallVideoEnabled(true);
      expect(api.preparePip).toHaveBeenCalledWith(
        expect.anything(),
        sessionId,
        'private-channel',
        123,
        456,
        expect.any(Function),
      );
      expect(api.startPip).not.toHaveBeenCalled();
    } finally {
      if (previous) Object.defineProperty(Platform, 'OS', previous);
    }
  });

  it('stops a publishing camera on background even without the screen listener', async () => {
    let change: ((state: AppStateStatus) => void) | undefined;
    const remove = vi.fn();
    const events = vi
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, listener) => {
        change = listener;
        return { remove };
      });
    try {
      await join();
      useLiveCallStore
        .getState()
        .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
      setCallVideoEnabled(true);
      AppState.currentState = 'background';
      change?.('background');
      expect(native.localVideo).toHaveBeenLastCalledWith(false);
      disconnectVoiceMedia();
      expect(remove).toHaveBeenCalledOnce();
    } finally {
      events.mockRestore();
    }
  });

  it.each(['mute', 'speaker'])(
    'applies the selected %s control before republishing a rebuilt audio engine',
    async (control) => {
      await join();
      if (control === 'mute') setVoiceMuted(true);
      else setVoiceSpeaker(true);
      disconnectVoiceMedia();
      native.join.mockClear();
      native.audioMute.mockClear();
      native.speaker.mockClear();
      native.defaultSpeaker.mockClear();
      const pending = connectVoiceMedia(call);
      await vi.waitFor(() => {
        expect(native.join).toHaveBeenCalledOnce();
      });
      native.handler?.onJoinChannelSuccess?.();
      await pending;
      const selected =
        control === 'mute' ? native.audioMute : native.defaultSpeaker;
      expect(selected).toHaveBeenLastCalledWith(true);
      expect(selected.mock.invocationCallOrder[0]).toBeLessThan(
        native.join.mock.invocationCallOrder[0],
      );
    },
  );

  it('does not overwrite a muted microphone in join or video options', async () => {
    await join();
    setVoiceMuted(true);
    disconnectVoiceMedia();
    native.join.mockClear();
    const pending = connectVoiceMedia(call);
    await vi.waitFor(() => {
      expect(native.join).toHaveBeenCalledOnce();
    });
    native.handler?.onJoinChannelSuccess?.();
    await pending;
    expect(native.join).toHaveBeenCalledWith(
      call.token,
      call.channelName,
      call.userId,
      expect.objectContaining({ publishMicrophoneTrack: false }),
    );
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    setCallVideoEnabled(true);
    expect(native.updateVideo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        publishMicrophoneTrack: false,
        publishCameraTrack: true,
      }),
    );
    setCallVideoEnabled(false);
    expect(native.updateVideo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        publishMicrophoneTrack: false,
        publishCameraTrack: false,
      }),
    );
    setVoiceMuted(false);
    setCallVideoEnabled(true);
    expect(native.updateVideo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        publishMicrophoneTrack: true,
        publishCameraTrack: true,
      }),
    );
  });

  it('restores the selected audio controls after the camera stops', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO', revision: 2 });
    setVoiceSpeaker(true);
    setVoiceMuted(true);
    setCallVideoEnabled(true);
    native.audioMute.mockClear();
    native.speaker.mockClear();
    setCallVideoEnabled(false);
    expect(native.audioMute).toHaveBeenLastCalledWith(true);
    expect(native.speaker).toHaveBeenLastCalledWith(true);
    expect(native.updateVideo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        publishMicrophoneTrack: false,
        publishCameraTrack: false,
      }),
    );
  });

  it('uses the current-channel speaker method only after join succeeds', async () => {
    useLiveCallStore.getState().setActive(call);
    const pending = connectVoiceMedia(call);
    await vi.waitFor(() => {
      expect(native.join).toHaveBeenCalledOnce();
    });
    expect(native.defaultSpeaker).toHaveBeenCalledWith(false);
    expect(native.speaker).not.toHaveBeenCalled();
    native.handler?.onJoinChannelSuccess?.();
    await pending;
    expect(native.speaker).toHaveBeenCalledWith(false);
    expect(native.speaker.mock.invocationCallOrder[0]).toBeGreaterThan(
      native.join.mock.invocationCallOrder[0],
    );
  });

  it.each(['mute', 'speaker'])(
    'releases the joined engine if restoring %s fails',
    async (control) => {
      useLiveCallStore.getState().setActive(call);
      const pending = connectVoiceMedia(call).then(
        () => null,
        (error: unknown) => error,
      );
      await vi.waitFor(() => {
        expect(native.join).toHaveBeenCalledOnce();
      });
      (control === 'mute'
        ? native.audioMute
        : native.speaker
      ).mockReturnValueOnce(-1);
      native.handler?.onJoinChannelSuccess?.();
      expect(await pending).toBeInstanceOf(Error);
      expect(native.leave).toHaveBeenCalledOnce();
      expect(native.release).toHaveBeenCalledOnce();
      expect(useLiveCallStore.getState().peerConnected).toBe(false);
    },
  );

  it.each(['mute', 'speaker'])(
    'keeps the previous %s selection when the native control fails',
    async (control) => {
      await join();
      if (control === 'mute') {
        native.audioMute.mockReturnValueOnce(-1);
        expect(() => {
          setVoiceMuted(true);
        }).toThrow('Microphone control');
      } else {
        native.speaker.mockReturnValueOnce(-1);
        expect(() => {
          setVoiceSpeaker(true);
        }).toThrow('Speaker control');
      }
      expect(useLiveCallStore.getState()).toMatchObject({
        microphoneMuted: false,
        speakerEnabled: false,
      });
    },
  );

  it.each([-1, Number.NaN])(
    'does not join if microphone mute setup cannot be confirmed: %s',
    async (code) => {
      native.audioMute.mockReturnValue(code);
      useLiveCallStore.getState().setActive(call);
      const pending = connectVoiceMedia(call).then(
        () => null,
        (error: unknown) => error,
      );
      await vi.waitFor(() => {
        expect(
          native.join.mock.calls.length + native.release.mock.calls.length,
        ).toBeGreaterThan(0);
      });
      native.handler?.onJoinChannelSuccess?.();
      expect(await pending).toBeInstanceOf(Error);
      expect(native.join).not.toHaveBeenCalled();
      expect(native.release).toHaveBeenCalledOnce();
    },
  );

  it.each(['call', 'participant', 'restore'])(
    'joins only the replacement call after an older microphone prompt completes: %s',
    async (change) => {
      useLiveCallStore.getState().setActive(call);
      let permit!: (value: { granted: boolean }) => void;
      native.microphonePermission.mockReturnValueOnce(
        new Promise((resolve) => {
          permit = resolve;
        }),
      );
      native.join.mockImplementationOnce(() => {
        native.handler?.onJoinChannelSuccess?.();
        return 0;
      });
      const previous = connectVoiceMedia(call).then(
        () => ({ accepted: true }),
        () => ({ accepted: false }),
      );
      const replacement: ActiveCall = {
        ...call,
        token: 'replacement-token',
        ...(change === 'call'
          ? {
              sessionId: 'e80a06c6-b7b0-4e94-ae64-e5eafdfb9f74',
              channelName: 'replacement-channel',
            }
          : {}),
        ...(change === 'participant' ? { userId: 'replacement-account' } : {}),
      };
      if (change === 'restore') useLiveCallStore.getState().reset();
      useLiveCallStore.getState().setActive(replacement);
      const current = connectVoiceMedia(replacement);
      permit({ granted: true });
      const [oldResult] = await Promise.all([previous, current]);
      expect(oldResult.accepted).toBe(false);
      expect(native.join).toHaveBeenCalledOnce();
      expect(native.join).toHaveBeenCalledWith(
        'replacement-token',
        replacement.channelName,
        replacement.userId,
        expect.objectContaining({ publishCameraTrack: false }),
      );
    },
  );

  it('releases a publishing camera immediately when its participant is reset', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO' });
    setCallVideoEnabled(true);
    useLiveCallStore.getState().reset();
    expect(native.release).toHaveBeenCalledOnce();
    expect(native.localVideo).toHaveBeenLastCalledWith(false);
  });

  it('ignores a token renewal failure from an engine owned by a previous call', async () => {
    await join();
    let fail!: (error: Error) => void;
    api.renew.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    native.handler?.onTokenPrivilegeWillExpire?.();
    useLiveCallStore.getState().reset();
    useLiveCallStore.getState().setActive({
      ...call,
      sessionId: 'e80a06c6-b7b0-4e94-ae64-e5eafdfb9f74',
    });
    useLiveCallStore.getState().setError('Current call error');
    fail(new Error('Previous token failure'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(useLiveCallStore.getState().error).toBe('Current call error');
  });

  it('joins with the backend-signed user account and starts grace only after the peer joins', async () => {
    await join();
    expect(native.join).toHaveBeenCalledWith(
      'signed-rtc-token',
      'private-channel',
      'caller-id',
      expect.objectContaining({ publishMicrophoneTrack: true }),
    );
    expect(api.grace).not.toHaveBeenCalled();
    native.handler?.onUserJoined?.(null, 42);
    await vi.waitFor(() => {
      expect(api.grace).toHaveBeenCalledExactlyOnceWith(sessionId);
    });
    disconnectVoiceMedia();
    expect(native.leave).toHaveBeenCalledOnce();
    expect(native.release).toHaveBeenCalledOnce();
  });

  it('retries a transient grace confirmation failure while both peers stay connected', async () => {
    api.grace.mockRejectedValueOnce(new Error('Temporary network failure'));
    await join();
    native.handler?.onUserJoined?.(null, 42);
    await vi.waitFor(
      () => {
        expect(api.grace).toHaveBeenCalledTimes(2);
      },
      { timeout: 3_000 },
    );
    expect(api.grace).toHaveBeenLastCalledWith(sessionId);
    expect(useLiveCallStore.getState().peerConnected).toBe(true);
  });

  it('does not retry grace confirmation after the peer leaves', async () => {
    vi.useFakeTimers();
    try {
      api.grace.mockRejectedValueOnce(new Error('Temporary network failure'));
      api.report.mockResolvedValue({});
      useLiveCallStore.getState().setActive(call);
      const pending = connectVoiceMedia(call);
      await vi.waitFor(() => {
        expect(native.join).toHaveBeenCalledOnce();
      });
      native.handler?.onJoinChannelSuccess?.();
      await pending;
      native.handler?.onUserJoined?.(null, 42);
      await Promise.resolve();
      native.handler?.onUserOffline?.();
      await vi.advanceTimersByTimeAsync(3_000);
      expect(api.grace).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops retrying grace confirmation after three failures', async () => {
    vi.useFakeTimers();
    try {
      api.grace.mockRejectedValue(new Error('Network unavailable'));
      useLiveCallStore.getState().setActive(call);
      const pending = connectVoiceMedia(call);
      await vi.waitFor(() => {
        expect(native.join).toHaveBeenCalledOnce();
      });
      native.handler?.onJoinChannelSuccess?.();
      await pending;
      native.handler?.onUserJoined?.(null, 42);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(api.grace).toHaveBeenCalledTimes(3);
      expect(useLiveCallStore.getState().error).toBe(
        'Audio connected, but call timing could not be confirmed.',
      );
    } finally {
      api.grace.mockReset().mockResolvedValue({
        sessionId: 'session',
        state: 'CONNECTED_GRACE',
      });
      vi.useRealTimers();
    }
  });

  it('cancels a pending grace retry when the call disconnects', async () => {
    vi.useFakeTimers();
    try {
      api.grace.mockRejectedValueOnce(new Error('Temporary network failure'));
      useLiveCallStore.getState().setActive(call);
      const pending = connectVoiceMedia(call);
      await vi.waitFor(() => {
        expect(native.join).toHaveBeenCalledOnce();
      });
      native.handler?.onJoinChannelSuccess?.();
      await pending;
      native.handler?.onUserJoined?.(null, 42);
      await Promise.resolve();
      disconnectVoiceMedia();
      await vi.advanceTimersByTimeAsync(3_000);
      expect(api.grace).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not send concurrent grace confirmations on duplicate events', async () => {
    let rejectRequest!: (error: Error) => void;
    api.grace.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectRequest = reject;
      }),
    );
    await join();
    native.handler?.onUserJoined?.(null, 42);
    native.handler?.onConnectionStateChanged?.(null, 3);
    native.handler?.onUserJoined?.(null, 42);
    expect(api.grace).toHaveBeenCalledOnce();
    disconnectVoiceMedia();
    rejectRequest(new Error('Call ended'));
    await Promise.resolve();
    expect(useLiveCallStore.getState().error).toBeNull();
  });

  it('confirms recovery when the peer returns before the server replies with a reconnect ID', async () => {
    let resolveLoss: ((state: CallMediaState) => void) | undefined;
    api.report.mockImplementation((_session: string, connected: boolean) =>
      connected
        ? Promise.resolve({
            ...reconnecting,
            state: 'ACTIVE_VOICE',
            reconnectId: null,
          })
        : new Promise<CallMediaState>((resolve) => {
            resolveLoss = resolve;
          }),
    );
    await join();
    native.handler?.onUserJoined?.(null, 42);
    native.handler?.onUserOffline?.();
    native.handler?.onUserJoined?.(null, 42);
    expect(api.report).toHaveBeenCalledWith(sessionId, false);
    resolveLoss?.(reconnecting);
    await vi.waitFor(() => {
      expect(api.report).toHaveBeenCalledWith(sessionId, true, 'reconnect-id');
    });
  });

  it('restores peer controls when transport reconnects', async () => {
    api.report.mockImplementation(() => Promise.resolve(reconnecting));
    await join();
    native.handler?.onUserJoined?.(null, 42);
    expect(useLiveCallStore.getState().peerConnected).toBe(true);
    native.handler?.onConnectionStateChanged?.(null, 4);
    expect(useLiveCallStore.getState().peerConnected).toBe(false);
    native.handler?.onConnectionStateChanged?.(null, 3);
    expect(useLiveCallStore.getState().peerConnected).toBe(true);
  });
  it('publishes camera on the existing audio channel and stops it on downgrade', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO' });
    native.handler?.onUserJoined?.(null, 42);
    expect(useLiveCallStore.getState().remoteUid).toBe(42);
    setCallVideoEnabled(true);
    expect(native.preview).toHaveBeenCalledOnce();
    expect(native.updateVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        publishCameraTrack: true,
        publishMicrophoneTrack: true,
      }),
    );
    setCallVideoEnabled(false);
    expect(native.updateVideo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        publishCameraTrack: false,
        publishMicrophoneTrack: true,
      }),
    );
    disconnectVoiceMedia();
    expect(useLiveCallStore.getState().remoteUid).toBeNull();
  });

  it('does not publish camera before current-session backend consent', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VOICE' });
    expect(() => {
      setCallVideoEnabled(true);
    }).toThrow(/consent/i);
    expect(native.preview).not.toHaveBeenCalled();
  });

  it('still stops local capture when the publishing shutdown fails', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO' });
    setCallVideoEnabled(true);
    native.updateVideo.mockReturnValueOnce(-1);
    expect(() => {
      setCallVideoEnabled(false);
    }).toThrow();
    expect(native.stopPreview).toHaveBeenCalled();
    expect(native.localVideo).toHaveBeenCalledWith(false);
  });

  it.each([-1, Number.NaN])(
    'releases the media engine if local camera capture cannot stop: %j',
    async (result) => {
      await join();
      useLiveCallStore
        .getState()
        .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO' });
      setCallVideoEnabled(true);
      native.localVideo.mockReturnValueOnce(result);
      expect(() => {
        setCallVideoEnabled(false);
      }).toThrow();
      expect(native.release).toHaveBeenCalledOnce();
    },
  );

  it('does not repeat a camera prompt that the OS no longer allows', async () => {
    native.cameraPermission.mockResolvedValueOnce({
      granted: false,
      canAskAgain: false,
    });
    expect(await ensureCallCameraPermission()).toBe(false);
    expect(native.requestCameraPermission).not.toHaveBeenCalled();
  });

  it('requests camera permission only when the OS allows another prompt', async () => {
    native.cameraPermission.mockResolvedValueOnce({
      granted: false,
      canAskAgain: true,
    });
    expect(await ensureCallCameraPermission()).toBe(true);
    expect(native.requestCameraPermission).toHaveBeenCalledOnce();
  });

  it('blocks publication while backgrounded despite a previously accepted server state', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO' });
    AppState.currentState = 'background';
    expect(() => {
      setCallVideoEnabled(true);
    }).toThrow(/consent/i);
    expect(native.preview).not.toHaveBeenCalled();
  });

  it('blocks an engine joined under another signed-in participant', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO' });
    useLiveCallStore
      .getState()
      .setActive({ ...call, userId: 'another-account' });
    expect(() => {
      setCallVideoEnabled(true);
    }).toThrow(/consent/i);
    expect(native.preview).not.toHaveBeenCalled();
  });

  it('resets camera mute on a new accepted upgrade and rejects stale unmute controls', async () => {
    await join();
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VIDEO' });
    setCallVideoEnabled(true);
    setCallCameraMuted(true);
    setCallVideoEnabled(false);
    setCallVideoEnabled(true);
    expect(native.cameraMute).toHaveBeenLastCalledWith(false);
    useLiveCallStore
      .getState()
      .setMedia({ ...reconnecting, state: 'ACTIVE_VOICE', revision: 2 });
    expect(() => {
      setCallCameraMuted(false);
    }).toThrow(/consent/i);
  });

  it('still releases the engine when native channel exit throws', async () => {
    await join();
    native.leave.mockImplementationOnce(() => {
      throw new Error('Synthetic native exit failure');
    });
    disconnectVoiceMedia();
    expect(native.release).toHaveBeenCalledOnce();
  });
});
