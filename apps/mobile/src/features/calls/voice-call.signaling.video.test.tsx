import React, { act } from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { View } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActiveCall, CallMediaState } from './voice-call.api';

const { api, handlers, router, socket } = vi.hoisted(() => ({
  api: {
    active: vi.fn(),
    media: vi.fn(),
    respond: vi.fn(),
    downgrade: vi.fn(),
  },
  handlers: new Map<string, (payload?: unknown) => void>(),
  router: { push: vi.fn(), replace: vi.fn() },
  socket: {
    auth: {},
    on: vi.fn(),
    emit: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  },
}));
vi.mock('expo-router', () => ({ useRouter: () => router }));
vi.mock('socket.io-client', () => ({ io: () => socket }));
vi.mock('./host-availability', () => ({
  updateHostAvailability: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/config/runtime', () => ({
  mobileRuntimeConfig: { apiBaseUrl: 'http://localhost:4000/api/v1' },
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: (
    selector: (state: { role: string; sessionId: string }) => unknown,
  ) => selector({ role: 'customer', sessionId: 'synthetic-auth-session' }),
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  loadSamvadTokens: () => Promise.resolve({ accessToken: 'synthetic-access' }),
  withSamvadTokenRefresh: vi.fn(),
}));
vi.mock('./voice-call.api', () => ({
  getActiveCall: api.active,
  getVoiceMediaState: api.media,
  respondCallVideo: api.respond,
  returnCallToVoice: api.downgrade,
}));
vi.mock('./voice-call.media', () => ({ disconnectVoiceMedia: vi.fn() }));

import { useVoiceCallSignaling } from './voice-call.signaling';
import { useLiveCallStore } from './voice-call.state';

const now = '2026-11-24T12:00:00.000Z';
const sessionId = '9c7e3f01-7b37-41a7-b290-6cbb5d7d4755';
const call: ActiveCall = {
  acceptedAt: now,
  appId: 'synthetic-app',
  channelName: 'synthetic-channel',
  peerDisplayName: 'Peer',
  peerId: 'host',
  requestedAt: now,
  ringDurationSeconds: 30,
  sessionId,
  state: 'ACTIVE_VOICE',
  token: 'synthetic-token',
  userId: 'caller',
};
const voice: CallMediaState = {
  billingPaused: false,
  endReason: null,
  fundedUntilAt: null,
  ratePerMinInr: 5,
  videoRatePerMinInr: 10,
  reconnectDeadlineAt: null,
  reconnectId: null,
  revision: 1,
  serverNow: now,
  sessionId,
  state: 'ACTIVE_VOICE',
  videoRequestExpiresAt: null,
  videoRequestedBy: null,
};
const video: CallMediaState = {
  ...voice,
  state: 'ACTIVE_VIDEO',
  revision: 2,
  ratePerMinInr: 10,
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function Harness() {
  useVoiceCallSignaling();
  return <View />;
}
async function start() {
  const view = await render(<Harness />);
  await waitFor(() => {
    expect(router.replace).toHaveBeenCalledWith('/call/voice');
  });
  router.replace.mockClear();
  return view;
}

describe('video signaling ownership and recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    handlers.clear();
    socket.on.mockImplementation(
      (event: string, callback: (payload?: unknown) => void) => {
        handlers.set(event, callback);
        return socket;
      },
    );
    socket.connect.mockReturnValue(socket);
    socket.disconnect.mockReturnValue(socket);
    useLiveCallStore.getState().reset();
    useLiveCallStore.getState().setActive(call);
    useLiveCallStore.getState().setMedia(voice);
    api.active.mockReset().mockResolvedValue(call);
    api.media.mockReset().mockResolvedValue(voice);
    api.downgrade.mockReset().mockResolvedValue({ ...voice, revision: 3 });
    api.respond.mockReset().mockResolvedValue({ ...voice, revision: 3 });
  });

  it.each(['participant', 'restore'])(
    'ignores an older same-session media reply after %s changes',
    async (change) => {
      const view = await start();
      try {
        const pending = deferred<CallMediaState>();
        api.media.mockReturnValueOnce(pending.promise);
        handlers.get('call_media_state')?.();
        if (change === 'restore') useLiveCallStore.getState().reset();
        useLiveCallStore.getState().setActive({
          ...call,
          ...(change === 'participant' ? { userId: 'host' } : {}),
        });
        const current = { ...voice };
        useLiveCallStore.getState().setMedia(current);
        await act(async () => {
          pending.resolve(video);
          await Promise.resolve();
        });
        expect(useLiveCallStore.getState().media).toBe(current);
      } finally {
        await view.unmount();
      }
    },
  );

  it.each(['call', 'restore'])(
    'does not overwrite a new context with an older active lookup after %s changes',
    async (change) => {
      const view = await start();
      try {
        const pending = deferred<ActiveCall | null>();
        api.active.mockReturnValueOnce(pending.promise);
        handlers.get('incoming_call')?.();
        useLiveCallStore.getState().reset();
        const current = {
          ...call,
          ...(change === 'call'
            ? { sessionId: 'e80a06c6-b7b0-4e94-ae64-e5eafdfb9f74' }
            : {}),
        };
        useLiveCallStore.getState().setActive(current);
        await act(async () => {
          pending.resolve(call);
          await Promise.resolve();
        });
        expect(useLiveCallStore.getState().active).toBe(current);
        expect(router.replace).not.toHaveBeenCalled();
      } finally {
        await view.unmount();
      }
    },
  );

  it('coalesces a burst of media events and makes one trailing read', async () => {
    const view = await start();
    try {
      const pending = deferred<CallMediaState>();
      api.media.mockReturnValueOnce(pending.promise);
      for (let i = 0; i < 10; i++) handlers.get('call_media_state')?.();
      expect(api.media).toHaveBeenCalledOnce();
      await act(async () => {
        pending.resolve(voice);
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(api.media).toHaveBeenCalledTimes(2);
      });
    } finally {
      await view.unmount();
    }
  });

  it.each(['lookup', 'event'])(
    'returns a late video acceptance to voice while the call screen is hidden: %s',
    async (source) => {
      useLiveCallStore
        .getState()
        .setVideoControls({ videoScreenActive: false, videoSuspended: true });
      api.media.mockResolvedValue(video);
      if (source === 'lookup')
        api.active.mockResolvedValue({ ...call, state: 'ACTIVE_VIDEO' });
      const view = await start();
      try {
        if (source === 'event') handlers.get('call_media_state')?.();
        await waitFor(() => {
          expect(api.downgrade).toHaveBeenCalledOnce();
        });
        expect(useLiveCallStore.getState()).toMatchObject({
          videoScreenActive: false,
          videoSuspended: true,
        });
        expect(useLiveCallStore.getState().media?.state).toBe('ACTIVE_VOICE');
      } finally {
        await view.unmount();
      }
    },
  );

  it('aborts a pending media read when the signaling owner unmounts', async () => {
    const view = await start();
    const pending = deferred<CallMediaState>();
    api.media.mockReturnValueOnce(pending.promise);
    handlers.get('call_media_state')?.();
    await view.unmount();
    expect(
      (api.media.mock.calls[0]?.[1] as AbortSignal | undefined)?.aborted,
    ).toBe(true);
    pending.resolve(video);
    await Promise.resolve();
    expect(useLiveCallStore.getState().media).toBeNull();
  });
});
