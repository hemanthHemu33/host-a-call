import React, { act } from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { AppState, View, type AppStateStatus } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as AuthApi from '@/features/auth/samvad-auth.api';

const {
  handlers,
  socket,
  setSignalingConnected,
  state,
  refresh,
  activeCall,
  router,
} = vi.hoisted(() => {
  const handlers = new Map<string, (payload?: unknown) => void>();
  const socket = {
    auth: {} as { token?: string },
    connected: false,
    on: vi.fn((event: string, callback: (payload?: unknown) => void) => {
      handlers.set(event, callback);
    }),
    emit: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  const state = {
    active: null as { sessionId: string; state: string } | null,
    error: null as string | null,
    setActive: vi.fn(),
    setMedia: vi.fn(),
    setError: vi.fn(),
    reset: vi.fn(),
  };
  return {
    handlers,
    socket,
    state,
    setSignalingConnected: vi.fn(),
    refresh: vi.fn(),
    activeCall: vi.fn(),
    router: { push: vi.fn(), replace: vi.fn() },
  };
});

vi.mock('./host-availability', () => ({
  updateHostAvailability: vi.fn(() => Promise.resolve()),
}));

vi.mock('socket.io-client', () => ({ io: () => socket }));
vi.mock('expo-router', () => ({ useRouter: () => router }));
vi.mock('@/config/runtime', () => ({
  mobileRuntimeConfig: { apiBaseUrl: 'http://localhost:4000/api/v1' },
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: (
    selector: (state: { role: string; sessionId: string }) => unknown,
  ) => selector({ role: 'host', sessionId: 'host-session' }),
}));
vi.mock('@/features/auth/samvad-auth.api', async (original) => ({
  ...(await original<typeof AuthApi>()),
  getSamvadProfile: vi.fn(),
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  loadSamvadTokens: () => Promise.resolve({ accessToken: 'host-access-token' }),
  withSamvadTokenRefresh: refresh,
}));
vi.mock('./voice-call.api', () => ({
  getActiveCall: activeCall,
  getVoiceMediaState: vi.fn(),
}));
vi.mock('./voice-call.media', () => ({ disconnectVoiceMedia: vi.fn() }));
vi.mock('./voice-call.state', () => ({
  useLiveCallStore: { getState: () => ({ ...state, setSignalingConnected }) },
}));

import { useVoiceCallSignaling } from './voice-call.signaling';
import { updateHostAvailability } from './host-availability';
import { SamvadApiError } from '@/features/auth/samvad-auth.api';

function Harness() {
  useVoiceCallSignaling();
  return <View />;
}

describe('voice signaling authentication', () => {
  beforeEach(() => {
    handlers.clear();
    socket.auth = {};
    socket.connect.mockClear();
    socket.disconnect.mockClear();
    socket.emit.mockClear();
    socket.connected = false;
    setSignalingConnected.mockClear();
    socket.connect.mockReturnValue(socket);
    socket.disconnect.mockReturnValue(socket);
    state.active = null;
    state.error = null;
    state.setError.mockReset().mockImplementation((error: string | null) => {
      state.error = error;
    });
    state.setActive
      .mockReset()
      .mockImplementation((call: typeof state.active) => {
        state.active = call;
      });
    activeCall.mockReset().mockResolvedValue(null);
    refresh
      .mockReset()
      .mockResolvedValue({ tokens: { accessToken: 'renewed' } });
    router.replace.mockClear();
    router.push.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits for server authentication before sending the first heartbeat', async () => {
    const view = await render(<Harness />);
    await waitFor(() => {
      expect(socket.connect).toHaveBeenCalledTimes(1);
    });

    expect(socket.emit).not.toHaveBeenCalledWith('ping_heartbeat');

    handlers.get('signaling_ready')?.();
    expect(socket.emit).toHaveBeenCalledWith('ping_heartbeat');
    expect(updateHostAvailability).toHaveBeenCalledWith('host-session');
    expect(setSignalingConnected).toHaveBeenCalledWith(true);
    handlers.get('disconnect')?.();
    expect(setSignalingConnected).toHaveBeenLastCalledWith(false);
    await view.unmount();
  });

  it('refreshes a host immediately when the app returns to the foreground', async () => {
    let onStateChange!: (value: AppStateStatus) => void;
    const subscription = vi
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, callback) => {
        onStateChange = callback;
        return { remove: () => undefined };
      });
    const view = await render(<Harness />);
    try {
      await waitFor(() => {
        expect(socket.connect).toHaveBeenCalled();
      });
      handlers.get('signaling_ready')?.();
      vi.mocked(updateHostAvailability).mockClear();
      socket.emit.mockClear();
      await act(async () => {
        onStateChange('active');
        await Promise.resolve();
      });
      expect(updateHostAvailability).toHaveBeenCalledWith('host-session');
      expect(socket.emit).toHaveBeenCalledWith('ping_heartbeat');
    } finally {
      await view.unmount();
      subscription.mockRestore();
    }
  });

  it.each([true, false])(
    'sets a returning host online even when signaling ready is %s',
    async (ready) => {
      let onStateChange!: (value: AppStateStatus) => void;
      const subscription = vi
        .spyOn(AppState, 'addEventListener')
        .mockImplementation((_event, callback) => {
          onStateChange = callback;
          return { remove: () => undefined };
        });
      const view = await render(<Harness />);
      try {
        await waitFor(() => {
          expect(socket.connect).toHaveBeenCalled();
        });
        if (ready) handlers.get('signaling_ready')?.();
        vi.mocked(updateHostAvailability).mockClear();
        await act(async () => {
          onStateChange('background');
          onStateChange('inactive');
          onStateChange('active');
          await Promise.resolve();
        });
        expect(updateHostAvailability).toHaveBeenCalledWith(
          'host-session',
          true,
        );
      } finally {
        await view.unmount();
        subscription.mockRestore();
      }
    },
  );

  it('does not force a host online after an inactive transition', async () => {
    let onStateChange!: (value: AppStateStatus) => void;
    const subscription = vi
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, callback) => {
        onStateChange = callback;
        return { remove: () => undefined };
      });
    const view = await render(<Harness />);
    try {
      await waitFor(() => {
        expect(socket.connect).toHaveBeenCalled();
      });
      handlers.get('signaling_ready')?.();
      vi.mocked(updateHostAvailability).mockClear();
      await act(async () => {
        onStateChange('inactive');
        onStateChange('active');
        await Promise.resolve();
      });
      expect(updateHostAvailability).toHaveBeenCalledWith('host-session');
      expect(updateHostAvailability).not.toHaveBeenCalledWith(
        'host-session',
        true,
      );
    } finally {
      await view.unmount();
      subscription.mockRestore();
    }
  });

  it('restores an expired presence only while signaling is ready and no call is active', async () => {
    const view = await render(<Harness />);
    try {
      await waitFor(() => {
        expect(socket.connect).toHaveBeenCalled();
      });
      handlers.get('signaling_ready')?.();
      vi.mocked(updateHostAvailability).mockClear();
      handlers.get('pong_heartbeat')?.({ presenceRefreshed: true });
      handlers.get('pong_heartbeat')?.({});
      expect(updateHostAvailability).not.toHaveBeenCalled();
      handlers.get('pong_heartbeat')?.({ presenceRefreshed: false });
      expect(updateHostAvailability).toHaveBeenCalledTimes(1);
      expect(updateHostAvailability).toHaveBeenCalledWith('host-session');
      state.active = { sessionId: 'active-call', state: 'ACTIVE_VOICE' };
      handlers.get('pong_heartbeat')?.({ presenceRefreshed: false });
      handlers.get('disconnect')?.();
      state.active = null;
      handlers.get('pong_heartbeat')?.({ presenceRefreshed: false });
      expect(updateHostAvailability).toHaveBeenCalledTimes(1);
    } finally {
      await view.unmount();
    }
  });

  const start = async () => {
    const view = await render(<Harness />);
    await waitFor(() => {
      expect(socket.connect).toHaveBeenCalledTimes(1);
    });
    vi.useFakeTimers();
    return view;
  };
  const advance = (ms = 0) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });

  it('polls when the socket is connected but signaling has not been authenticated', async () => {
    const view = await start();
    socket.connected = true;
    activeCall.mockClear();
    await advance(5000);
    expect(activeCall).toHaveBeenCalledTimes(1);
    await view.unmount();
  });

  it('recovers a dropped incoming event over HTTP and avoids duplicate incoming screens', async () => {
    const view = await start();
    socket.connected = true;
    handlers.get('signaling_ready')?.();
    await advance();
    activeCall.mockClear();
    activeCall.mockResolvedValue({
      sessionId: 'recovered-call',
      state: 'RINGING',
    });
    await advance(14_999);
    expect(activeCall).not.toHaveBeenCalled();
    await advance(1);
    expect(activeCall).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/call/incoming');
    await advance(15_000);
    expect(router.push).toHaveBeenCalledTimes(1);
    await view.unmount();
  });

  it('backs off unavailable transport without treating it as rejected authentication', async () => {
    const view = await start();
    handlers.get('signaling_unavailable')?.();
    handlers.get('signaling_unavailable')?.();
    await advance();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(state.error).toContain('Reconnecting');
    handlers.get('signaling_unavailable')?.();
    await advance(999);
    expect(refresh).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(refresh).toHaveBeenCalledTimes(2);
    handlers.get('signaling_ready')?.();
    expect(state.error).toBeNull();
    await view.unmount();
  });

  it('retries incoming navigation after a transient router failure', async () => {
    const view = await start();
    router.push.mockImplementationOnce(() => {
      throw new Error('Synthetic navigation not ready');
    });
    activeCall.mockResolvedValue({
      sessionId: 'retry-navigation',
      state: 'RINGING',
    });
    handlers.get('incoming_call')?.();
    await advance();
    expect(state.error).toBe('Could not restore the current call.');
    await advance(5000);
    expect(router.push).toHaveBeenCalledTimes(2);
    expect(state.error).toBeNull();
    await view.unmount();
  });

  it.each(['Could not restore the current call.', 'Microphone unavailable'])(
    'clears only a recovered call-read error: %s',
    async (message) => {
      const view = await start();
      state.error = message;
      await advance(5000);
      expect(state.error).toBe(
        message === 'Microphone unavailable' ? message : null,
      );
      await view.unmount();
    },
  );

  it('reconnects after a server disconnect and releases queued recovery on unmount', async () => {
    const view = await start();
    handlers.get('disconnect')?.('io server disconnect');
    await advance();
    expect(refresh).toHaveBeenCalledTimes(1);
    handlers.get('signaling_unavailable')?.();
    await view.unmount();
    await advance(30_000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('coalesces event and polling reads, then applies one fresh queued read', async () => {
    const view = await start();
    let finish!: (value: unknown) => void;
    activeCall.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    activeCall.mockResolvedValue({ sessionId: 'fresh-call', state: 'RINGING' });
    activeCall.mockClear();
    handlers.get('incoming_call')?.();
    handlers.get('call_accepted')?.();
    await advance(10_000);
    expect(activeCall).toHaveBeenCalledTimes(1);
    finish(null);
    await advance();
    expect(activeCall).toHaveBeenCalledTimes(2);
    expect(router.push).toHaveBeenCalledWith('/call/incoming');
    await view.unmount();
  });

  it('coalesces duplicate authentication events and delays repeated socket rejection', async () => {
    const view = await start();
    handlers.get('signaling_auth_required')?.();
    handlers.get('signaling_auth_required')?.();
    await advance();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(socket.auth).toEqual({ token: 'renewed' });
    expect(socket.connect).toHaveBeenCalledTimes(2);
    handlers.get('signaling_auth_required')?.();
    await advance(999);
    expect(refresh).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(refresh).toHaveBeenCalledTimes(2);
    handlers.get('signaling_ready')?.();
    handlers.get('signaling_auth_required')?.();
    await advance();
    expect(refresh).toHaveBeenCalledTimes(3);
    await view.unmount();
  });

  it.each([
    new TypeError('Network request failed'),
    new SamvadApiError('Unavailable', 503),
  ])(
    'retries temporary API failure without asking the host to sign in',
    async (error) => {
      const view = await start();
      refresh.mockRejectedValueOnce(error);
      handlers.get('signaling_auth_required')?.();
      await advance();
      expect(state.error).toContain('Reconnecting');
      expect(socket.connect).toHaveBeenCalledTimes(1);
      await advance(1_000);
      expect(refresh).toHaveBeenCalledTimes(2);
      handlers.get('signaling_ready')?.();
      expect(state.error).toBeNull();
      state.error = 'Microphone unavailable';
      handlers.get('signaling_ready')?.();
      expect(state.error).toBe('Microphone unavailable');
      await view.unmount();
    },
  );

  it.each([401, 403])(
    'stops retrying a rejected backend session (%s)',
    async (status) => {
      const view = await start();
      refresh.mockRejectedValue(new SamvadApiError('Rejected', status));
      handlers.get('signaling_auth_required')?.();
      await advance();
      handlers.get('signaling_auth_required')?.();
      await advance(120_000);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(state.error).toBe('Sign in again to receive calls.');
      await view.unmount();
    },
  );

  it('bounds retry frequency at one attempt per 30 seconds during an outage', async () => {
    const view = await start();
    refresh.mockRejectedValue(new SamvadApiError('Unavailable', 503));
    handlers.get('signaling_auth_required')?.();
    await advance();
    for (const ms of [1_000, 2_000, 4_000, 8_000, 16_000]) await advance(ms);
    const attempts = refresh.mock.calls.length;
    await advance(29_999);
    expect(refresh).toHaveBeenCalledTimes(attempts);
    await advance(1);
    expect(refresh).toHaveBeenCalledTimes(attempts + 1);
    await view.unmount();
  });

  it('cancels scheduled retries when the signed-in effect is disposed', async () => {
    const view = await start();
    refresh.mockRejectedValue(new TypeError('Offline'));
    handlers.get('signaling_auth_required')?.();
    await advance();
    await view.unmount();
    await advance(60_000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('retries after a hung authentication request times out', async () => {
    const view = await start();
    refresh.mockImplementationOnce(
      (_operation: unknown, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => {
              const error = new Error('Aborted');
              error.name = 'AbortError';
              reject(error);
            },
            { once: true },
          );
        }),
    );
    handlers.get('signaling_auth_required')?.();
    await advance();
    await advance(15_000);
    expect(state.error).toContain('Reconnecting');
    await advance(1_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(socket.connect).toHaveBeenCalledTimes(2);
    await view.unmount();
  });

  it('does not reconnect from an old authentication response after disposal', async () => {
    const view = await start();
    let finish!: (value: unknown) => void;
    refresh.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    handlers.get('signaling_auth_required')?.();
    await advance();
    await view.unmount();
    const signal = refresh.mock.calls[0]?.[1] as AbortSignal;
    expect(signal.aborted).toBe(true);
    finish({ tokens: { accessToken: 'old-account' } });
    await advance();
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it('ignores a stale active-call read after a call-ended event', async () => {
    const view = await start();
    let finish!: (value: unknown) => void;
    activeCall.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    state.active = { sessionId: 'finished-call', state: 'ACTIVE' };
    handlers.get('incoming_call')?.();
    handlers.get('call_ended')?.({ sessionId: 'finished-call' });
    state.setActive.mockClear();
    finish({ sessionId: 'finished-call', state: 'ACTIVE' });
    await advance();
    expect(state.setActive).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/call/summary',
      params: { sessionId: 'finished-call' },
    });
    await view.unmount();
  });

  it('ignores terminal events for an older call and malformed payloads', async () => {
    const view = await start();
    state.active = { sessionId: 'current-call', state: 'ACTIVE' };
    state.setActive.mockClear();
    for (const payload of [undefined, {}, { sessionId: 'previous-call' }])
      handlers.get('call_ended')?.(payload);
    expect(state.setActive).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    await view.unmount();
  });
});
