import { describe, expect, it } from 'vitest';
import type { ActiveCall, CallMediaState } from './voice-call.api';
import { useLiveCallStore } from './voice-call.state';

const media: CallMediaState = {
  billingPaused: false,
  endReason: null,
  fundedUntilAt: null,
  ratePerMinInr: 5,
  videoRatePerMinInr: 10,
  reconnectDeadlineAt: null,
  reconnectId: null,
  revision: 2,
  serverNow: '2026-11-18T12:00:00.000Z',
  sessionId: '9c7e3f01-7b37-41a7-b290-6cbb5d7d4755',
  state: 'VIDEO_SWITCH_PENDING',
  videoRequestExpiresAt: '2026-11-18T12:00:30.000Z',
  videoRequestedBy: 'caller',
};
const active: ActiveCall = {
  acceptedAt: media.serverNow,
  appId: 'synthetic-app',
  channelName: 'synthetic-channel',
  peerDisplayName: 'Peer',
  peerId: 'peer',
  requestedAt: media.serverNow,
  ringDurationSeconds: 30,
  sessionId: media.sessionId,
  state: 'ACTIVE_VOICE',
  token: 'synthetic-token',
  userId: 'caller',
};

describe('live call media ordering', () => {
  it.each(['call', 'participant', 'end', 'reset', 'refresh'])(
    'scopes the camera pause preference to its current generation: %s',
    (change) => {
      useLiveCallStore.getState().reset();
      useLiveCallStore.getState().setActive(active);
      useLiveCallStore.getState().setVideoControls({ cameraPaused: true });
      if (change === 'reset') useLiveCallStore.getState().reset();
      else if (change === 'end') useLiveCallStore.getState().setEnded(null);
      else
        useLiveCallStore.getState().setActive({
          ...active,
          ...(change === 'call' ? { sessionId: 'next-call' } : {}),
          ...(change === 'participant' ? { userId: 'next-participant' } : {}),
          ...(change === 'refresh' ? { token: 'renewed-token' } : {}),
        });
      expect(useLiveCallStore.getState().cameraPaused).toBe(
        change === 'refresh',
      );
      useLiveCallStore.getState().reset();
    },
  );
  it.each(['call', 'participant', 'reset', 'end'])(
    'clears video ownership and recovery state with the call generation: %s',
    (change) => {
      useLiveCallStore.getState().reset();
      useLiveCallStore.getState().setActive(active);
      useLiveCallStore.getState().setVideoControls({
        videoScreenActive: true,
        videoSuspended: true,
        videoRecoveryPending: true,
      });
      if (change === 'reset') useLiveCallStore.getState().reset();
      else if (change === 'end') useLiveCallStore.getState().setEnded(null);
      else
        useLiveCallStore.getState().setActive({
          ...active,
          ...(change === 'call'
            ? { sessionId: 'next-call' }
            : { userId: 'next-participant' }),
        });
      expect(useLiveCallStore.getState()).toMatchObject({
        videoScreenActive: false,
        videoSuspended: false,
        videoRecoveryPending: false,
      });
      useLiveCallStore.getState().reset();
    },
  );

  it('preserves video suspension and ownership during token refresh', () => {
    useLiveCallStore.getState().reset();
    useLiveCallStore.getState().setActive(active);
    useLiveCallStore.getState().setVideoControls({
      videoScreenActive: true,
      videoSuspended: true,
      videoRecoveryPending: true,
    });
    useLiveCallStore
      .getState()
      .setActive({ ...active, token: 'renewed-token' });
    expect(useLiveCallStore.getState()).toMatchObject({
      videoScreenActive: true,
      videoSuspended: true,
      videoRecoveryPending: true,
    });
    useLiveCallStore.getState().reset();
  });
  it.each(['call', 'participant', 'reset', 'end'])(
    'clears audio selections on a new call generation: %s',
    (change) => {
      useLiveCallStore.getState().reset();
      useLiveCallStore.getState().setActive(active);
      useLiveCallStore
        .getState()
        .setAudioControls({ microphoneMuted: true, speakerEnabled: true });
      if (change === 'reset') useLiveCallStore.getState().reset();
      else if (change === 'end') useLiveCallStore.getState().setEnded(null);
      else
        useLiveCallStore.getState().setActive({
          ...active,
          ...(change === 'call'
            ? { sessionId: 'next-call' }
            : { userId: 'next-participant' }),
        });
      expect(useLiveCallStore.getState()).toMatchObject({
        microphoneMuted: false,
        speakerEnabled: false,
      });
      useLiveCallStore.getState().reset();
    },
  );

  it('preserves audio selections during token refresh', () => {
    useLiveCallStore.getState().reset();
    useLiveCallStore.getState().setActive(active);
    useLiveCallStore
      .getState()
      .setAudioControls({ microphoneMuted: true, speakerEnabled: true });
    useLiveCallStore
      .getState()
      .setActive({ ...active, token: 'renewed-token' });
    expect(useLiveCallStore.getState()).toMatchObject({
      microphoneMuted: true,
      speakerEnabled: true,
    });
    useLiveCallStore.getState().reset();
  });

  it('does not retain audio selections without an active participant', () => {
    useLiveCallStore.getState().reset();
    useLiveCallStore
      .getState()
      .setAudioControls({ microphoneMuted: true, speakerEnabled: true });
    expect(useLiveCallStore.getState()).toMatchObject({
      microphoneMuted: false,
      speakerEnabled: false,
    });
  });

  it('clears private media and controls when the participant changes within the same call', () => {
    useLiveCallStore.getState().reset();
    useLiveCallStore.getState().setActive(active);
    useLiveCallStore.getState().setMedia(media);
    useLiveCallStore.getState().setPeerConnected(true);
    useLiveCallStore.getState().setRemoteUid(42);
    useLiveCallStore.getState().setError('Previous participant error');
    useLiveCallStore
      .getState()
      .setActive({ ...active, userId: 'another-participant' });
    expect(useLiveCallStore.getState()).toMatchObject({
      media: null,
      peerConnected: false,
      remoteUid: null,
      error: null,
    });
    useLiveCallStore.getState().reset();
  });

  it('preserves media and controls when only the current call token is refreshed', () => {
    useLiveCallStore.getState().reset();
    useLiveCallStore.getState().setActive(active);
    useLiveCallStore.getState().setMedia(media);
    useLiveCallStore.getState().setPeerConnected(true);
    useLiveCallStore
      .getState()
      .setActive({ ...active, token: 'renewed-token' });
    expect(useLiveCallStore.getState()).toMatchObject({
      media,
      peerConnected: true,
    });
    useLiveCallStore.getState().reset();
  });

  it('ignores an older revision even when its response arrives later', () => {
    useLiveCallStore.getState().reset();
    useLiveCallStore.getState().setActive(active);
    useLiveCallStore.getState().setMedia(media);
    useLiveCallStore.getState().setMedia({
      ...media,
      revision: 3,
      state: 'ACTIVE_VIDEO',
      serverNow: media.serverNow,
    });
    useLiveCallStore
      .getState()
      .setMedia({ ...media, serverNow: '2026-11-18T12:00:01.000Z' });
    expect(useLiveCallStore.getState().media?.state).toBe('ACTIVE_VIDEO');
    useLiveCallStore.getState().reset();
  });

  it('ignores media responses after an account reset', () => {
    useLiveCallStore.getState().reset();
    useLiveCallStore.getState().setMedia(media);
    expect(useLiveCallStore.getState().media).toBeNull();
  });

  it('ignores a previous call response after switching calls', () => {
    useLiveCallStore.getState().reset();
    useLiveCallStore
      .getState()
      .setActive({ ...active, sessionId: 'another-call' });
    useLiveCallStore.getState().setMedia(media);
    expect(useLiveCallStore.getState().media).toBeNull();
    useLiveCallStore.getState().reset();
  });
});
