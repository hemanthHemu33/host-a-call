import type * as RuntimeConfig from '@/config/runtime';
import { usePlatformPolicy } from '@/features/platform-policy/platform-policy.state';
import React, { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import {
  AppState,
  Pressable,
  Text,
  View,
  type AppStateStatus,
} from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { api, auth, focus, haptics, media, router } = vi.hoisted(() => ({
  focus: { active: true, listeners: new Set<(active: boolean) => void>() },
  router: { replace: vi.fn(), push: vi.fn() },
  api: {
    active: vi.fn(),
    end: vi.fn(),
    state: vi.fn(),
    request: vi.fn(),
    respond: vi.fn(),
    downgrade: vi.fn(),
    receipt: vi.fn(),
  },
  auth: { role: 'customer', sessionId: 'qa-account-session' },
  haptics: { selection: vi.fn(), success: vi.fn(), reject: vi.fn() },
  media: {
    video: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    permission: vi.fn(() => Promise.resolve(true)),
  },
}));

vi.mock('@/config/runtime', async (original) => {
  const config = await original<typeof RuntimeConfig>();
  return {
    ...config,
    mobileRuntimeConfig: {
      ...config.mobileRuntimeConfig,
      providerMode: 'staging',
    },
  };
});
beforeEach(() => {
  usePlatformPolicy.setState({
    phase: 'ready',
    policy: {
      revision: 1,
      serverTimeIso: '2026-12-05T00:00:00.000Z',
      maintenance: { active: false, message: 'Available' },
      featureFlags: {
        videoCalls: true,
        referrals: true,
        analyticsEnabled: false,
      },
      update: {
        required: false,
        minimumVersion: '0.1.0',
        minimumBuild: null,
        url: '',
      },
    },
  });
});
vi.mock('expo-router', () => ({
  useLocalSearchParams: () => ({
    sessionId: '9c7e3f01-7b37-41a7-b290-6cbb5d7d4755',
  }),
  useRouter: () => router,
  useFocusEffect: (effect: () => undefined | (() => void)) => {
    React.useEffect(() => {
      let active = false;
      let cleanup: undefined | (() => void);
      const change = (next: boolean) => {
        if (active === next) return;
        active = next;
        if (next) cleanup = effect();
        else {
          cleanup?.();
          cleanup = undefined;
        }
      };
      focus.listeners.add(change);
      change(focus.active);
      return () => {
        focus.listeners.delete(change);
        change(false);
      };
    }, [effect]);
  },
}));
vi.mock('lucide-react-native', () => ({
  Camera: View,
  CameraOff: View,
  Mic: View,
  MicOff: View,
  Phone: View,
  PhoneOff: View,
  SwitchCamera: View,
  Video: View,
  Volume2: View,
}));
vi.mock('react-native-agora', () => ({ RtcSurfaceView: View }));
vi.mock('@/components/layout', () => ({ ScrollScreen: View }));
vi.mock('@/components/ui/navigation', () => ({ BackHeader: View }));
vi.mock('@/components/ui/controls', () => ({
  Button: ({
    onPress,
    title,
    testID,
    disabled,
  }: {
    onPress: () => void;
    title: string;
    testID?: string;
    disabled?: boolean;
  }) => (
    <Pressable onPress={onPress} testID={testID} disabled={disabled}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  EmptyState: View,
  ErrorState: View,
  Skeleton: View,
}));
vi.mock('@/features/discovery/discovery.hooks', () => ({
  useDiscoveryCallTargetQuery: vi.fn(),
}));
vi.mock('@/features/post-call/LiveFeedbackCard', () => ({
  LiveFeedbackCard: View,
}));
vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => haptics,
  useReducedMotionEnabled: () => true,
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign(
    (selector: (state: typeof auth) => unknown) => selector(auth),
    { getState: () => auth },
  ),
}));
vi.mock('./voice-call.api', () => ({
  getActiveCall: api.active,
  endVoiceCall: api.end,
  getVoiceMediaState: api.state,
  requestCallVideo: api.request,
  respondCallVideo: api.respond,
  returnCallToVoice: api.downgrade,
  getVoiceCallReceipt: api.receipt,
}));
vi.mock('./voice-call.media', () => ({
  connectVoiceMedia: media.connect,
  disconnectVoiceMedia: media.disconnect,
  isVoiceMediaConnected: () => true,
  setCallVideoEnabled: media.video,
  ensureCallCameraPermission: media.permission,
  setCallCameraMuted: vi.fn((cameraPaused: boolean) => {
    useLiveCallStore.getState().setVideoControls({ cameraPaused });
  }),
  setVoiceMuted: vi.fn((microphoneMuted: boolean) => {
    useLiveCallStore.getState().setAudioControls({ microphoneMuted });
  }),
  setVoiceSpeaker: vi.fn((speakerEnabled: boolean) => {
    useLiveCallStore.getState().setAudioControls({ speakerEnabled });
  }),
}));

import {
  LiveActiveVoiceCallScreen,
  LiveCallSummaryScreen,
} from './LiveVoiceScreens';
import { useLiveCallStore } from './voice-call.state';
import type { ActiveCall, CallEnd, CallMediaState } from './voice-call.api';

const sessionId = '9c7e3f01-7b37-41a7-b290-6cbb5d7d4755';
const now = '2026-11-18T12:00:00.000Z';
const base: CallMediaState = {
  billingPaused: false,
  endReason: null,
  fundedUntilAt: null,
  revision: 1,
  ratePerMinInr: 5,
  videoRatePerMinInr: 10,
  reconnectDeadlineAt: null,
  reconnectId: null,
  serverNow: now,
  sessionId,
  state: 'ACTIVE_VOICE',
  videoRequestExpiresAt: null,
  videoRequestedBy: null,
};
const call = (userId: string): ActiveCall => ({
  acceptedAt: now,
  appId: 'app',
  channelName: 'channel',
  peerDisplayName: 'Peer',
  peerId: userId === 'caller' ? 'host' : 'caller',
  requestedAt: now,
  ringDurationSeconds: 30,
  sessionId,
  state: 'ACTIVE_VOICE',
  token: 'token',
  userId,
});

const ended: CallEnd = {
  chargedInr: 0,
  endReason: 'CALLER_ENDED',
  hostEarnedInr: 0,
  receipt: {
    totalChargeInr: 0,
    videoMinutesFormatted: '0:00',
    videoRate: '10',
    voiceMinutesFormatted: '0:00',
    voiceRate: '5',
  },
  sessionId,
  state: 'ENDED',
  videoSeconds: 0,
  voiceSeconds: 0,
};

describe('earned bonus receipt', () => {
  it.each([
    {
      role: 'host',
      state: 'ENDED',
      bonus: 50,
      refunded: false,
      celebration: true,
    },
    {
      role: 'host',
      state: 'ENDING',
      bonus: 50,
      refunded: false,
      celebration: false,
    },
    {
      role: 'host',
      state: 'ENDED',
      bonus: 50,
      refunded: true,
      celebration: false,
    },
    {
      role: 'host',
      state: 'ENDED',
      bonus: 251,
      refunded: false,
      celebration: false,
    },
    {
      role: 'customer',
      state: 'ENDED',
      bonus: 50,
      refunded: false,
      celebration: false,
    },
  ])(
    'uses confirmed total and guards celebration: $role/$state/$refunded/$bonus',
    async ({ role, state, bonus, refunded, celebration }) => {
      auth.role = role;
      api.receipt.mockResolvedValue({
        ...ended,
        state,
        amountPaise: 250,
        hostBonusPaise: bonus,
        isRefunded: refunded,
      });
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      client.setQueryData(['host', auth.sessionId, 'earnings-breakdown'], {
        totalPaise: 0,
      });
      client.setQueryData(['live-host-dashboard', auth.sessionId], {
        total: 0,
      });
      const view = await render(
        <QueryClientProvider client={client}>
          <LiveCallSummaryScreen />
        </QueryClientProvider>,
      );
      try {
        expect(
          await screen.findByText(
            `${role === 'host' ? 'Earned' : 'Charged'}: ₹2.50`,
          ),
        ).toBeTruthy();
        expect(screen.queryByTestId('earned-bonus-celebration') !== null).toBe(
          celebration,
        );
        if (celebration) {
          expect(screen.getByText('+₹0.50 bonus')).toBeTruthy();
          expect(
            client.getQueryState(['host', auth.sessionId, 'earnings-breakdown'])
              ?.isInvalidated,
          ).toBe(true);
          expect(
            client.getQueryState(['live-host-dashboard', auth.sessionId])
              ?.isInvalidated,
          ).toBe(true);
        }
      } finally {
        await view.unmount();
        client.clear();
        auth.role = 'customer';
      }
    },
  );
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

const replaceContext = async (
  change: string,
  view: Awaited<ReturnType<typeof render>>,
) => {
  if (change === 'unmount') {
    await view.unmount();
  } else {
    await act(async () => {
      if (change === 'restore') useLiveCallStore.getState().reset();
      const replacement = {
        ...call(change === 'participant' ? 'host' : 'caller'),
        ...(change === 'call'
          ? { sessionId: 'e80a06c6-b7b0-4e94-ae64-e5eafdfb9f74' }
          : {}),
      };
      const currentMedia = { ...base, sessionId: replacement.sessionId };
      api.state.mockResolvedValue(currentMedia);
      useLiveCallStore.getState().setActive(replacement);
      useLiveCallStore.getState().setMedia(currentMedia);
      useLiveCallStore.getState().setPeerConnected(true);
      await Promise.resolve();
    });
  }
  useLiveCallStore.getState().setError('Current context error');
  media.disconnect.mockClear();
  media.connect.mockClear();
  return useLiveCallStore.getState().active;
};

describe('live video consent controls', () => {
  it('does not apply an older camera permission result after Camera off is chosen', async () => {
    const video = { ...base, state: 'ACTIVE_VIDEO' as const, revision: 2 };
    const pending = deferred<boolean>();
    useLiveCallStore.getState().setMedia(video);
    api.state.mockResolvedValue(video);
    media.permission.mockReturnValueOnce(pending.promise);
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      await waitFor(() => {
        expect(media.permission).toHaveBeenCalledOnce();
      });
      await act(async () => {
        useLiveCallStore.getState().setVideoControls({ cameraPaused: true });
        pending.resolve(true);
        await Promise.resolve();
      });
      expect(media.video).not.toHaveBeenCalledWith(true);
      expect(useLiveCallStore.getState().cameraPaused).toBe(true);
    } finally {
      await view.unmount();
    }
  });
  it('retains Camera off during audio retry and resumes only on Camera on', async () => {
    const video = { ...base, state: 'ACTIVE_VIDEO' as const, revision: 2 };
    useLiveCallStore.getState().setMedia(video);
    api.state.mockResolvedValue(video);
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      await waitFor(() => {
        expect(media.video).toHaveBeenCalledWith(true);
      });
      await waitFor(() => {
        expect(screen.getByTestId('live-video-camera').props.disabled).toBe(
          false,
        );
      });
      void fireEvent.press(screen.getByTestId('live-video-camera'));
      expect(await screen.findByText('Camera on')).toBeTruthy();
      expect(
        screen.getByTestId('live-video-switch-camera').props.disabled,
      ).toBe(true);
      media.video.mockClear();
      await act(async () => {
        useLiveCallStore.getState().setPeerConnected(false);
        useLiveCallStore.getState().setError('Retry audio');
        await Promise.resolve();
      });
      void fireEvent.press(screen.getByTestId('live-call-retry-audio'));
      await waitFor(() => {
        expect(media.connect).toHaveBeenCalledOnce();
      });
      expect(useLiveCallStore.getState().cameraPaused).toBe(true);
      expect(media.video).not.toHaveBeenCalledWith(true);
      expect(screen.queryByTestId('live-video-local')).toBeNull();
      await waitFor(() => {
        expect(screen.getByTestId('live-video-camera').props.disabled).toBe(
          false,
        );
      });
      void fireEvent.press(screen.getByTestId('live-video-camera'));
      await waitFor(() => {
        expect(media.video).toHaveBeenCalledWith(true);
      });
      expect(useLiveCallStore.getState().cameraPaused).toBe(false);
    } finally {
      await view.unmount();
    }
  });
  it('hides the stopped local preview and disables camera controls during suspension', async () => {
    const video = { ...base, state: 'ACTIVE_VIDEO' as const, revision: 2 };
    useLiveCallStore.getState().setMedia(video);
    api.state.mockResolvedValue(video);
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      await waitFor(() => {
        expect(screen.getByTestId('live-video-local')).toBeTruthy();
      });
      await act(async () => {
        useLiveCallStore.getState().setVideoControls({ videoSuspended: true });
        await Promise.resolve();
      });
      expect(screen.queryByTestId('live-video-local')).toBeNull();
      expect(screen.getByTestId('live-video-camera').props.disabled).toBe(true);
      expect(
        screen.getByTestId('live-video-switch-camera').props.disabled,
      ).toBe(true);
    } finally {
      await view.unmount();
    }
  });

  it('aborts old reads and restarts polling when blur and refocus are batched', async () => {
    const initial = deferred<CallMediaState>();
    api.state.mockReturnValueOnce(initial.promise);
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      await waitFor(() => {
        expect(api.state).toHaveBeenCalledOnce();
      });
      const oldSignal = api.state.mock.calls[0]?.[1] as AbortSignal;
      vi.useFakeTimers();
      await act(async () => {
        focus.active = false;
        for (const change of focus.listeners) change(false);
        focus.active = true;
        for (const change of focus.listeners) change(true);
        await Promise.resolve();
      });
      expect(oldSignal.aborted).toBe(true);
      const before = api.state.mock.calls.length;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4_000);
      });
      expect(api.state).toHaveBeenCalledTimes(before + 1);
      await act(async () => {
        initial.resolve(base);
        await Promise.resolve();
      });
    } finally {
      await view.unmount();
      vi.useRealTimers();
    }
  });

  it('does not let an older same-call screen release the new focused screen camera', async () => {
    const video = { ...base, state: 'ACTIVE_VIDEO' as const, revision: 2 };
    useLiveCallStore.getState().setMedia(video);
    api.state.mockResolvedValue(video);
    const view = await render(<LiveActiveVoiceCallScreen />);
    let firstUnmounted = false;
    let second: Awaited<ReturnType<typeof render>> | undefined;
    try {
      await waitFor(() => {
        expect(media.video).toHaveBeenCalledWith(true);
      });
      second = await render(<LiveActiveVoiceCallScreen />);
      await waitFor(() => {
        expect(media.permission).toHaveBeenCalledTimes(2);
      });
      media.video.mockClear();
      await view.unmount();
      firstUnmounted = true;
      expect(useLiveCallStore.getState().videoScreenActive).toBe(true);
      expect(useLiveCallStore.getState().videoSuspended).toBe(false);
      expect(media.video).not.toHaveBeenCalledWith(false);
      expect(api.downgrade).not.toHaveBeenCalled();
    } finally {
      if (!firstUnmounted) await view.unmount();
      await second?.unmount();
    }
  });

  it('keeps a hidden initial video screen from opening camera until focus', async () => {
    focus.active = false;
    const video = { ...base, state: 'ACTIVE_VIDEO' as const, revision: 2 };
    useLiveCallStore.getState().setMedia(video);
    api.state.mockResolvedValue(video);
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      expect(media.permission).not.toHaveBeenCalled();
      expect(media.video).not.toHaveBeenCalledWith(true);
      await act(async () => {
        focus.active = true;
        for (const change of focus.listeners) change(true);
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(media.video).toHaveBeenCalledWith(true);
      });
    } finally {
      await view.unmount();
    }
  });

  it('permits a fresh video request after blur recovery without automatically resuming video', async () => {
    let server: CallMediaState = {
      ...base,
      state: 'ACTIVE_VIDEO',
      revision: 2,
    };
    useLiveCallStore.getState().setMedia(server);
    api.state.mockImplementation(() => Promise.resolve(server));
    api.downgrade.mockImplementation(() => {
      server = { ...base, revision: 3 };
      return Promise.resolve(server);
    });
    api.request.mockImplementation(() => {
      server = {
        ...base,
        state: 'VIDEO_SWITCH_PENDING',
        revision: 4,
        videoRequestedBy: 'caller',
        videoRequestId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
        videoRequestExpiresAt: '2026-11-18T12:00:30.000Z',
      };
      return Promise.resolve(server);
    });
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      await waitFor(() => {
        expect(media.video).toHaveBeenCalledWith(true);
      });
      await act(async () => {
        focus.active = false;
        for (const change of focus.listeners) change(false);
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(useLiveCallStore.getState().media?.state).toBe('ACTIVE_VOICE');
      });
      media.video.mockClear();
      await act(async () => {
        focus.active = true;
        for (const change of focus.listeners) change(true);
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(useLiveCallStore.getState().videoRecoveryPending).toBe(false);
      });
      expect(media.video).not.toHaveBeenCalledWith(true);
      void fireEvent.press(screen.getByTestId('live-video-request'));
      await waitFor(() => {
        expect(api.request).toHaveBeenCalledOnce();
      });
      await act(async () => {
        server = { ...server, state: 'ACTIVE_VIDEO', revision: 5 };
        useLiveCallStore.getState().setMedia(server);
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(media.video).toHaveBeenCalledWith(true);
      });
    } finally {
      await view.unmount();
    }
  });

  it('returns to voice when a Caller cancellation races with Host acceptance', async () => {
    const pending: CallMediaState = {
      ...base,
      state: 'VIDEO_SWITCH_PENDING',
      revision: 2,
      videoRequestedBy: 'caller',
      videoRequestId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
      videoRequestExpiresAt: '2026-11-18T12:00:30.000Z',
    };
    const video: CallMediaState = {
      ...base,
      state: 'ACTIVE_VIDEO',
      revision: 3,
    };
    useLiveCallStore.getState().setMedia(pending);
    api.state.mockResolvedValue(pending);
    api.respond.mockImplementation(() => {
      api.state.mockResolvedValue(video);
      return Promise.reject(new Error('Video request changed'));
    });
    api.downgrade.mockResolvedValue({ ...base, revision: 4 });
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      void fireEvent.press(screen.getByTestId('live-video-decline'));
      await waitFor(() => {
        expect(api.downgrade).toHaveBeenCalledOnce();
      });
      expect(useLiveCallStore.getState().media?.state).toBe('ACTIVE_VOICE');
      expect(useLiveCallStore.getState().error).toBeNull();
      expect(media.video).not.toHaveBeenCalledWith(true);
      expect(api.respond).toHaveBeenCalledExactlyOnceWith(
        sessionId,
        false,
        pending.videoRequestId,
      );
    } finally {
      await view.unmount();
    }
  });

  it('does not let an old hang-up completion clear a new request after refocus', async () => {
    const old = deferred<CallEnd>();
    const current = deferred<CallEnd>();
    api.end
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise);
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      void fireEvent.press(screen.getByTestId('live-call-end'));
      await act(async () => {
        focus.active = false;
        for (const change of focus.listeners) change(false);
        await Promise.resolve();
      });
      await act(async () => {
        focus.active = true;
        for (const change of focus.listeners) change(true);
        await Promise.resolve();
      });
      void fireEvent.press(screen.getByTestId('live-call-end'));
      await act(async () => {
        old.resolve(ended);
        await Promise.resolve();
      });
      expect(api.end).toHaveBeenCalledTimes(2);
      expect(useLiveCallStore.getState().ended).toBeNull();
      expect(screen.getByText('Ending…')).toBeTruthy();
      await act(async () => {
        current.resolve(ended);
        await Promise.resolve();
      });
      expect(useLiveCallStore.getState().ended).toEqual(ended);
      expect(haptics.success).toHaveBeenCalledOnce();
    } finally {
      await view.unmount();
    }
  });

  it.each(['blur', 'unmount'])(
    'stops camera publication and settles video when the screen leaves: %s',
    async (exit) => {
      const video = { ...base, state: 'ACTIVE_VIDEO' as const, revision: 2 };
      useLiveCallStore.getState().setMedia(video);
      api.state.mockResolvedValue(video);
      api.downgrade.mockResolvedValue({ ...base, revision: 3 });
      const view = await render(<LiveActiveVoiceCallScreen />);
      try {
        await waitFor(() => {
          expect(media.video).toHaveBeenCalledWith(true);
        });
        if (exit === 'unmount') await view.unmount();
        else
          await act(async () => {
            focus.active = false;
            for (const change of focus.listeners) change(false);
            await Promise.resolve();
          });
        expect(media.video).toHaveBeenLastCalledWith(false);
        await waitFor(() => {
          expect(api.downgrade).toHaveBeenCalledOnce();
        });
        expect(useLiveCallStore.getState().media?.state).toBe('ACTIVE_VOICE');
        expect(media.disconnect).not.toHaveBeenCalled();
      } finally {
        if (exit !== 'unmount') await view.unmount();
      }
    },
  );

  it('does not restart camera after remounting a failed return to voice', async () => {
    const video = { ...base, state: 'ACTIVE_VIDEO' as const, revision: 2 };
    useLiveCallStore.getState().setMedia(video);
    api.state.mockResolvedValue(video);
    api.downgrade.mockRejectedValue(new Error('Synthetic downgrade failed'));
    let view = await render(<LiveActiveVoiceCallScreen />);
    try {
      await waitFor(() => {
        expect(media.video).toHaveBeenCalledWith(true);
      });
      void fireEvent.press(screen.getByTestId('live-video-to-voice'));
      expect(
        await screen.findByText('Synthetic downgrade failed'),
      ).toBeTruthy();
      await view.unmount();
      media.video.mockClear();
      api.state.mockClear();
      view = await render(<LiveActiveVoiceCallScreen />);
      await waitFor(() => {
        expect(api.state).toHaveBeenCalled();
      });
      expect(media.video).not.toHaveBeenCalledWith(true);
    } finally {
      await view.unmount();
    }
  });

  it('does not publish a pending camera permission result after blur', async () => {
    const video = { ...base, state: 'ACTIVE_VIDEO' as const, revision: 2 };
    useLiveCallStore.getState().setMedia(video);
    api.state.mockResolvedValue(video);
    api.downgrade.mockResolvedValue({ ...base, revision: 3 });
    const pending = deferred<boolean>();
    media.permission.mockReturnValueOnce(pending.promise);
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      await waitFor(() => {
        expect(media.permission).toHaveBeenCalledOnce();
      });
      await act(async () => {
        focus.active = false;
        for (const change of focus.listeners) change(false);
        pending.resolve(true);
        await Promise.resolve();
      });
      expect(media.video).not.toHaveBeenCalledWith(true);
    } finally {
      await view.unmount();
    }
  });

  it.each(['customer', 'host'])(
    'does not submit late %s permission consent after blur',
    async (role) => {
      auth.role = role;
      if (role === 'host') {
        const pendingMedia: CallMediaState = {
          ...base,
          state: 'VIDEO_SWITCH_PENDING',
          revision: 2,
          videoRequestedBy: 'caller',
          videoRequestId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
          videoRequestExpiresAt: '2026-11-18T12:00:30.000Z',
        };
        useLiveCallStore.getState().setActive(call('host'));
        useLiveCallStore.getState().setPeerConnected(true);
        useLiveCallStore.getState().setMedia(pendingMedia);
        api.state.mockResolvedValue(pendingMedia);
        api.respond.mockResolvedValue({ ...base, revision: 3 });
      }
      const pending = deferred<boolean>();
      media.permission.mockReturnValueOnce(pending.promise);
      const view = await render(<LiveActiveVoiceCallScreen />);
      try {
        void fireEvent.press(
          screen.getByTestId(
            role === 'host' ? 'live-video-accept' : 'live-video-request',
          ),
        );
        await act(async () => {
          focus.active = false;
          for (const change of focus.listeners) change(false);
          pending.resolve(true);
          await Promise.resolve();
        });
        expect(api.request).not.toHaveBeenCalled();
        expect(
          api.respond.mock.calls.filter(([, accept]) => accept === true),
        ).toEqual([]);
      } finally {
        await view.unmount();
      }
    },
  );

  it('ends the current call, clears its media and opens its receipt', async () => {
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      void fireEvent.press(screen.getByTestId('live-call-end'));
      await waitFor(() => {
        expect(useLiveCallStore.getState().ended).toEqual(ended);
      });
      expect(api.end).toHaveBeenCalledWith(sessionId);
      expect(media.disconnect).toHaveBeenCalledOnce();
      expect(haptics.success).toHaveBeenCalledOnce();
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/call/summary',
        params: { sessionId },
      });
    } finally {
      await view.unmount();
    }
  });

  it('allows another hang-up attempt after a current request fails', async () => {
    api.end.mockRejectedValueOnce(new Error('Synthetic hang-up failed'));
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      void fireEvent.press(screen.getByTestId('live-call-end'));
      expect(await screen.findByText('Synthetic hang-up failed')).toBeTruthy();
      expect(haptics.reject).toHaveBeenCalledOnce();
      expect(media.disconnect).not.toHaveBeenCalled();
      void fireEvent.press(screen.getByTestId('live-call-end'));
      await waitFor(() => {
        expect(useLiveCallStore.getState().ended).toEqual(ended);
      });
      expect(api.end).toHaveBeenCalledTimes(2);
    } finally {
      await view.unmount();
    }
  });

  it('retries the current participant with fresh RTC credentials', async () => {
    const refreshed = { ...call('caller'), token: 'fresh-rtc-token' };
    api.active.mockResolvedValue(refreshed);
    useLiveCallStore.getState().setPeerConnected(false);
    useLiveCallStore.getState().setError('Retry audio');
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      void fireEvent.press(screen.getByTestId('live-call-retry-audio'));
      await waitFor(() => {
        expect(media.connect).toHaveBeenCalledWith(refreshed);
      });
      expect(useLiveCallStore.getState().active).toBe(refreshed);
      expect(useLiveCallStore.getState().error).toBeNull();
      expect(media.disconnect).toHaveBeenCalledOnce();
    } finally {
      await view.unmount();
    }
  });

  it('rejects a retry response for a different participant in the same session', async () => {
    api.active.mockResolvedValue(call('host'));
    useLiveCallStore.getState().setPeerConnected(false);
    useLiveCallStore.getState().setError('Retry audio');
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      void fireEvent.press(screen.getByTestId('live-call-retry-audio'));
      await waitFor(() => {
        expect(useLiveCallStore.getState().error).toBe(
          'This call is no longer active.',
        );
      });
      expect(useLiveCallStore.getState().active?.userId).toBe('caller');
      expect(media.disconnect).not.toHaveBeenCalled();
      expect(media.connect).not.toHaveBeenCalled();
    } finally {
      await view.unmount();
    }
  });

  it.each(['success', 'failure'])(
    'ignores a late retry join completion: %s',
    async (outcome) => {
      const pending = deferred<undefined>();
      media.connect.mockReturnValueOnce(pending.promise);
      useLiveCallStore.getState().setPeerConnected(false);
      useLiveCallStore.getState().setError('Retry audio');
      const view = await render(<LiveActiveVoiceCallScreen />);
      try {
        void fireEvent.press(screen.getByTestId('live-call-retry-audio'));
        await waitFor(() => {
          expect(media.connect).toHaveBeenCalledOnce();
        });
        const expected = await replaceContext('call', view);
        await act(async () => {
          if (outcome === 'success') pending.resolve(undefined);
          else pending.reject(new Error('Old join failed'));
          await Promise.resolve();
        });
        expect(useLiveCallStore.getState().active).toBe(expected);
        expect(useLiveCallStore.getState().error).toBe('Current context error');
        expect(media.disconnect).not.toHaveBeenCalled();
      } finally {
        await view.unmount();
      }
    },
  );

  it.each([
    { control: 'live-call-mute', selected: 'Unmute' },
    { control: 'live-call-speaker', selected: 'Earpiece' },
  ])(
    'keeps $control selected when the same call screen remounts',
    async ({ control, selected }) => {
      let view = await render(<LiveActiveVoiceCallScreen />);
      try {
        void fireEvent.press(screen.getByTestId(control));
        expect(screen.getByText(selected)).toBeTruthy();
        await view.unmount();
        view = await render(<LiveActiveVoiceCallScreen />);
        expect(screen.getByText(selected)).toBeTruthy();
      } finally {
        await view.unmount();
      }
    },
  );

  it.each(
    ['call', 'participant', 'restore', 'unmount'].flatMap((change) =>
      ['success', 'failure'].map((outcome) => ({ change, outcome })),
    ),
  )(
    'ignores a late hang-up result after $change: $outcome',
    async ({ change, outcome }) => {
      const pending = deferred<CallEnd>();
      api.end.mockReturnValueOnce(pending.promise);
      const view = await render(<LiveActiveVoiceCallScreen />);
      try {
        void fireEvent.press(screen.getByTestId('live-call-end'));
        await waitFor(() => {
          expect(api.end).toHaveBeenCalledTimes(1);
        });
        const expected = await replaceContext(change, view);
        await act(async () => {
          if (outcome === 'success') pending.resolve(ended);
          else pending.reject(new Error('Old hang-up failed'));
          await Promise.resolve();
        });
        expect(useLiveCallStore.getState().active).toBe(expected);
        expect(useLiveCallStore.getState().ended).toBeNull();
        expect(useLiveCallStore.getState().error).toBe('Current context error');
        expect(media.disconnect).not.toHaveBeenCalled();
        expect(router.replace).not.toHaveBeenCalled();
        expect(haptics.success).not.toHaveBeenCalled();
        expect(haptics.reject).not.toHaveBeenCalled();
      } finally {
        if (change !== 'unmount') await view.unmount();
      }
    },
  );

  it.each(
    ['call', 'participant', 'restore', 'unmount'].flatMap((change) =>
      ['success', 'failure'].map((outcome) => ({ change, outcome })),
    ),
  )(
    'ignores a late audio retry after $change: $outcome',
    async ({ change, outcome }) => {
      const pending = deferred<ActiveCall | null>();
      api.active.mockReturnValueOnce(pending.promise);
      useLiveCallStore.getState().setPeerConnected(false);
      useLiveCallStore.getState().setError('Retry audio');
      const view = await render(<LiveActiveVoiceCallScreen />);
      try {
        void fireEvent.press(screen.getByTestId('live-call-retry-audio'));
        await waitFor(() => {
          expect(api.active).toHaveBeenCalledTimes(1);
        });
        const expected = await replaceContext(change, view);
        await act(async () => {
          if (outcome === 'success') pending.resolve(call('caller'));
          else pending.reject(new Error('Old audio retry failed'));
          await Promise.resolve();
        });
        expect(useLiveCallStore.getState().active).toBe(expected);
        expect(useLiveCallStore.getState().error).toBe('Current context error');
        expect(media.disconnect).not.toHaveBeenCalled();
        expect(media.connect).not.toHaveBeenCalled();
      } finally {
        if (change !== 'unmount') await view.unmount();
      }
    },
  );

  it.each(
    ['call', 'participant', 'restore', 'unmount'].flatMap((change) =>
      ['success', 'failure'].map((outcome) => ({ change, outcome })),
    ),
  )(
    'ignores stale startup restoration after $change: $outcome',
    async ({ change, outcome }) => {
      const pending = deferred<ActiveCall | null>();
      api.active.mockReturnValueOnce(pending.promise);
      useLiveCallStore.getState().reset();
      const view = await render(<LiveActiveVoiceCallScreen />);
      try {
        await waitFor(() => {
          expect(api.active).toHaveBeenCalledTimes(1);
        });
        const expected = await replaceContext(change, view);
        await act(async () => {
          if (outcome === 'success') pending.resolve(call('caller'));
          else pending.reject(new Error('Old restoration failed'));
          await Promise.resolve();
        });
        expect(useLiveCallStore.getState().active).toBe(expected);
        expect(useLiveCallStore.getState().error).toBe('Current context error');
        expect(api.active.mock.calls[0]?.[0]).toBeInstanceOf(AbortSignal);
        expect((api.active.mock.calls[0]?.[0] as AbortSignal).aborted).toBe(
          true,
        );
      } finally {
        if (change !== 'unmount') await view.unmount();
      }
    },
  );

  it.each(['end', 'retry'])(
    'coalesces rapid %s taps before the next render',
    async (action) => {
      const pending = deferred<CallEnd & ActiveCall>();
      if (action === 'end') api.end.mockReturnValueOnce(pending.promise);
      else {
        api.active.mockReturnValueOnce(pending.promise);
        useLiveCallStore.getState().setPeerConnected(false);
        useLiveCallStore.getState().setError('Retry audio');
      }
      const view = await render(<LiveActiveVoiceCallScreen />);
      try {
        const button = screen.getByTestId(
          action === 'end' ? 'live-call-end' : 'live-call-retry-audio',
        );
        const press = button.props.onPress as () => void;
        act(() => {
          press();
          press();
        });
        expect(action === 'end' ? api.end : api.active).toHaveBeenCalledTimes(
          1,
        );
        await act(async () => {
          pending.reject(new Error('Synthetic failure'));
          await Promise.resolve();
        });
      } finally {
        await view.unmount();
      }
    },
  );

  it.each([
    { control: 'live-call-mute', selected: 'Unmute' },
    { control: 'live-call-speaker', selected: 'Earpiece' },
  ])(
    'preserves $control while the current RTC token refreshes',
    async ({ control, selected }) => {
      const view = await render(<LiveActiveVoiceCallScreen />);
      try {
        void fireEvent.press(screen.getByTestId(control));
        await act(async () => {
          useLiveCallStore
            .getState()
            .setActive({ ...call('caller'), token: 'renewed-token' });
          await Promise.resolve();
        });
        expect(screen.getByText(selected)).toBeTruthy();
      } finally {
        await view.unmount();
      }
    },
  );

  it.each([
    { control: 'live-call-mute', selected: 'Unmute', normal: 'Mute' },
    { control: 'live-call-speaker', selected: 'Earpiece', normal: 'Speaker' },
  ])(
    'resets $control to match a fresh engine after call restoration',
    async ({ control, selected, normal }) => {
      const view = await render(<LiveActiveVoiceCallScreen />);
      try {
        void fireEvent.press(screen.getByTestId(control));
        expect(screen.getByText(selected)).toBeTruthy();
        await act(async () => {
          useLiveCallStore.getState().reset();
          useLiveCallStore.getState().setActive(call('caller'));
          useLiveCallStore.getState().setMedia(base);
          useLiveCallStore.getState().setPeerConnected(true);
          await Promise.resolve();
        });
        expect(screen.getByText(normal)).toBeTruthy();
      } finally {
        await view.unmount();
      }
    },
  );

  it.each(
    ['customer', 'host'].flatMap((role) =>
      ['call', 'participant', 'restore', 'unmount'].map((change) => ({
        role,
        change,
      })),
    ),
  )(
    'does not submit consent after its permission scope is replaced: %j',
    async ({ role, change }) => {
      auth.role = role;
      const original = call(role === 'host' ? 'host' : 'caller');
      useLiveCallStore.getState().setActive(original);
      useLiveCallStore.getState().setPeerConnected(true);
      const pending: CallMediaState = {
        ...base,
        state: 'VIDEO_SWITCH_PENDING',
        revision: 2,
        videoRequestedBy: 'caller',
        videoRequestId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
        videoRequestExpiresAt: '2026-11-18T12:00:30.000Z',
      };
      if (role === 'host') useLiveCallStore.getState().setMedia(pending);
      api.state.mockResolvedValue(role === 'host' ? pending : base);
      api.request.mockResolvedValue(pending);
      api.respond.mockImplementation((_id: string, accept: boolean) =>
        Promise.resolve({
          ...pending,
          state: accept ? 'ACTIVE_VIDEO' : 'ACTIVE_VOICE',
          revision: 3,
        }),
      );
      let permit!: (value: boolean) => void;
      media.permission.mockReturnValueOnce(
        new Promise<boolean>((resolve) => {
          permit = resolve;
        }),
      );
      const view = await render(<LiveActiveVoiceCallScreen />);
      void fireEvent.press(
        screen.getByTestId(
          role === 'host' ? 'live-video-accept' : 'live-video-request',
        ),
      );
      if (change === 'unmount') await view.unmount();
      else
        await act(async () => {
          const replacement = {
            ...original,
            ...(change === 'call'
              ? { sessionId: 'e80a06c6-b7b0-4e94-ae64-e5eafdfb9f74' }
              : {}),
            ...(change === 'participant'
              ? { userId: 'another-participant' }
              : {}),
          };
          api.state.mockImplementation((id: string) =>
            Promise.resolve({ ...base, sessionId: id }),
          );
          if (change === 'restore') useLiveCallStore.getState().reset();
          useLiveCallStore.getState().setActive(replacement);
          useLiveCallStore
            .getState()
            .setMedia({ ...base, sessionId: replacement.sessionId });
          await Promise.resolve();
        });
      await act(async () => {
        permit(true);
        await Promise.resolve();
      });
      expect(api.request).not.toHaveBeenCalled();
      if (role === 'host' && change === 'unmount')
        expect(api.respond).toHaveBeenCalledExactlyOnceWith(
          sessionId,
          false,
          pending.videoRequestId,
        );
      else expect(api.respond).not.toHaveBeenCalled();
      expect(
        api.respond.mock.calls.filter(([, accept]) => accept === true),
      ).toEqual([]);
      expect(media.video).not.toHaveBeenCalledWith(true);
      expect(haptics.selection).not.toHaveBeenCalled();
      expect(haptics.success).not.toHaveBeenCalled();
      if (change !== 'unmount') await view.unmount();
    },
  );

  it.each(['request', 'accept', 'decline', 'downgrade'])(
    'ignores a late %s failure after restoring the same call',
    async (operation) => {
      const pending: CallMediaState = {
        ...base,
        state: 'VIDEO_SWITCH_PENDING',
        revision: 2,
        videoRequestedBy: 'caller',
        videoRequestId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
        videoRequestExpiresAt: '2026-11-18T12:00:30.000Z',
      };
      const initial: CallMediaState =
        operation === 'request'
          ? base
          : operation === 'downgrade'
            ? { ...base, state: 'ACTIVE_VIDEO' }
            : pending;
      if (operation === 'accept' || operation === 'decline') auth.role = 'host';
      useLiveCallStore
        .getState()
        .setActive(call(auth.role === 'host' ? 'host' : 'caller'));
      useLiveCallStore.getState().setPeerConnected(true);
      useLiveCallStore.getState().setMedia(initial);
      api.state.mockResolvedValue(initial);
      let fail!: (error: Error) => void;
      const mutation =
        operation === 'request'
          ? api.request
          : operation === 'downgrade'
            ? api.downgrade
            : api.respond;
      mutation.mockReturnValueOnce(
        new Promise<CallMediaState>((_resolve, reject) => {
          fail = reject;
        }),
      );
      const view = await render(<LiveActiveVoiceCallScreen />);
      void fireEvent.press(
        screen.getByTestId(
          `live-video-${operation === 'downgrade' ? 'to-voice' : operation}`,
        ),
      );
      await waitFor(() => {
        expect(mutation).toHaveBeenCalledOnce();
      });
      await act(async () => {
        useLiveCallStore.getState().reset();
        useLiveCallStore
          .getState()
          .setActive(call(auth.role === 'host' ? 'host' : 'caller'));
        useLiveCallStore.getState().setMedia(base);
        useLiveCallStore.getState().setError('Current call error');
        fail(new Error('Old video failure'));
        await Promise.resolve();
      });
      expect(useLiveCallStore.getState().error).toBe('Current call error');
      expect(haptics.reject).not.toHaveBeenCalled();
      await view.unmount();
    },
  );

  it('coalesces slow media polls and aborts its read on unmount', async () => {
    let finish!: (value: CallMediaState) => void;
    api.state.mockReturnValueOnce(
      new Promise<CallMediaState>((resolve) => {
        finish = resolve;
      }),
    );
    const interval = vi.spyOn(globalThis, 'setInterval');
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      const poll = interval.mock.calls.find(([, delay]) => delay === 4000)?.[0];
      if (typeof poll !== 'function') throw new Error('Missing media poll');
      await act(async () => {
        poll();
        poll();
        await Promise.resolve();
      });
      expect(api.state).toHaveBeenCalledOnce();
      await act(async () => {
        finish(base);
        await Promise.resolve();
      });
      await act(async () => {
        poll();
        await Promise.resolve();
      });
      expect(api.state).toHaveBeenCalledTimes(2);
      const signal: unknown = api.state.mock.calls[0]?.[1];
      expect(signal).toBeInstanceOf(AbortSignal);
      await view.unmount();
      expect((signal as AbortSignal).aborted).toBe(true);
    } finally {
      finish(base);
      interval.mockRestore();
    }
  });

  it('allows a current permission result after its RTC token refreshes', async () => {
    let permit!: (value: boolean) => void;
    media.permission.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        permit = resolve;
      }),
    );
    api.request.mockResolvedValue({
      ...base,
      state: 'VIDEO_SWITCH_PENDING',
      revision: 2,
    });
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      void fireEvent.press(screen.getByTestId('live-video-request'));
      await act(async () => {
        useLiveCallStore
          .getState()
          .setActive({ ...call('caller'), token: 'renewed-token' });
        permit(true);
        await Promise.resolve();
      });
      expect(api.request).toHaveBeenCalledExactlyOnceWith(sessionId);
      expect(haptics.selection).toHaveBeenCalledOnce();
    } finally {
      await view.unmount();
    }
  });

  it.each(['request', 'accept', 'downgrade'])(
    'ignores a late successful %s result after restoring the same call',
    async (operation) => {
      const pending: CallMediaState = {
        ...base,
        state: 'VIDEO_SWITCH_PENDING',
        revision: 2,
        videoRequestedBy: 'caller',
        videoRequestId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
        videoRequestExpiresAt: '2026-11-18T12:00:30.000Z',
      };
      const initial: CallMediaState =
        operation === 'request'
          ? base
          : operation === 'accept'
            ? pending
            : { ...base, state: 'ACTIVE_VIDEO' };
      if (operation === 'accept') auth.role = 'host';
      const original = call(auth.role === 'host' ? 'host' : 'caller');
      useLiveCallStore.getState().setActive(original);
      useLiveCallStore.getState().setMedia(initial);
      useLiveCallStore.getState().setPeerConnected(true);
      api.state.mockResolvedValue(initial);
      const mutation =
        operation === 'request'
          ? api.request
          : operation === 'accept'
            ? api.respond
            : api.downgrade;
      let finish!: (value: CallMediaState) => void;
      mutation.mockReturnValueOnce(
        new Promise<CallMediaState>((resolve) => {
          finish = resolve;
        }),
      );
      const view = await render(<LiveActiveVoiceCallScreen />);
      try {
        void fireEvent.press(
          screen.getByTestId(
            `live-video-${operation === 'downgrade' ? 'to-voice' : operation}`,
          ),
        );
        await waitFor(() => {
          expect(mutation).toHaveBeenCalledOnce();
        });
        await act(async () => {
          api.state.mockResolvedValue(base);
          useLiveCallStore.getState().reset();
          useLiveCallStore.getState().setActive(original);
          useLiveCallStore.getState().setMedia(base);
          finish({ ...base, state: 'ACTIVE_VIDEO', revision: 5 });
          await Promise.resolve();
        });
        expect(useLiveCallStore.getState().media).toEqual(base);
        expect(haptics.success).not.toHaveBeenCalled();
        expect(haptics.selection).not.toHaveBeenCalled();
      } finally {
        await view.unmount();
      }
    },
  );

  it('coalesces video taps before the next render commits', async () => {
    let finish!: (value: CallMediaState) => void;
    api.request.mockReturnValueOnce(
      new Promise<CallMediaState>((resolve) => {
        finish = resolve;
      }),
    );
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      const button = screen.getByTestId('live-video-request');
      const onPress = button.props.onPress as () => Promise<void>;
      await act(async () => {
        void onPress();
        void onPress();
        await Promise.resolve();
      });
      expect(api.request).toHaveBeenCalledOnce();
      await act(async () => {
        finish({ ...base, state: 'VIDEO_SWITCH_PENDING', revision: 2 });
        await Promise.resolve();
      });
      expect(haptics.selection).toHaveBeenCalledOnce();
    } finally {
      await view.unmount();
    }
  });

  it('does not downgrade a replaced call when a background read finishes late', async () => {
    let change!: (state: AppStateStatus) => void;
    const events = vi
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, callback) => {
        change = callback;
        return { remove: () => undefined };
      });
    const video: CallMediaState = { ...base, state: 'ACTIVE_VIDEO' };
    useLiveCallStore.getState().setMedia(video);
    api.state.mockResolvedValue(video);
    const view = await render(<LiveActiveVoiceCallScreen />);
    let finish!: (value: CallMediaState) => void;
    try {
      await waitFor(() => {
        expect(media.video).toHaveBeenCalledWith(true);
      });
      api.state.mockReturnValueOnce(
        new Promise<CallMediaState>((resolve) => {
          finish = resolve;
        }),
      );
      await act(async () => {
        AppState.currentState = 'background';
        change('background');
        await Promise.resolve();
      });
      await act(async () => {
        const replacement = {
          ...call('caller'),
          sessionId: 'e80a06c6-b7b0-4e94-ae64-e5eafdfb9f74',
        };
        const currentMedia = { ...base, sessionId: replacement.sessionId };
        api.state.mockResolvedValue(currentMedia);
        useLiveCallStore.getState().reset();
        useLiveCallStore.getState().setActive(replacement);
        useLiveCallStore.getState().setMedia(currentMedia);
        useLiveCallStore.getState().setError('Current call error');
        finish(video);
        await Promise.resolve();
      });
      expect(api.downgrade).not.toHaveBeenCalled();
      expect(useLiveCallStore.getState().error).toBe('Current call error');
    } finally {
      await view.unmount();
      events.mockRestore();
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    focus.active = true;
    focus.listeners.clear();
    AppState.currentState = 'active';
    auth.role = 'customer';
    useLiveCallStore.getState().reset();
    useLiveCallStore.getState().setActive(call('caller'));
    useLiveCallStore.getState().setMedia(base);
    useLiveCallStore.getState().setPeerConnected(true);
    api.state.mockResolvedValue(base);
    api.active.mockReset().mockResolvedValue(call('caller'));
    api.end.mockReset().mockResolvedValue(ended);
    media.connect.mockReset().mockResolvedValue(undefined);
    api.request.mockReset();
    api.respond.mockReset();
    api.downgrade.mockReset().mockResolvedValue({ ...base, revision: 100 });
    media.permission.mockReset().mockResolvedValue(true);
  });
  afterEach(() => {
    AppState.currentState = 'active';
  });

  it('requests as Caller, accepts as Host, then returns to voice', async () => {
    const pending: CallMediaState = {
      ...base,
      revision: 2,
      serverNow: '2026-11-18T12:00:01.000Z',
      state: 'VIDEO_SWITCH_PENDING',
      videoRequestedBy: 'caller',
      videoRequestId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
      videoRequestExpiresAt: '2026-11-18T12:00:31.000Z',
    };
    const video: CallMediaState = {
      ...pending,
      revision: 3,
      serverNow: '2026-11-18T12:00:02.000Z',
      state: 'ACTIVE_VIDEO',
      ratePerMinInr: 10,
      videoRequestedBy: null,
      videoRequestId: null,
      videoRequestExpiresAt: null,
    };
    api.request.mockResolvedValue(pending);
    api.respond.mockResolvedValue(video);
    api.downgrade.mockResolvedValue({
      ...base,
      revision: 4,
      serverNow: '2026-11-18T12:00:03.000Z',
    });
    let view = await render(<LiveActiveVoiceCallScreen />);
    void fireEvent.press(screen.getByTestId('live-video-request'));
    await waitFor(() => {
      expect(api.request).toHaveBeenCalledWith(sessionId);
    });
    expect(media.video).not.toHaveBeenCalledWith(true);
    await view.unmount();

    auth.role = 'host';
    useLiveCallStore.getState().setActive(call('host'));
    useLiveCallStore.getState().setPeerConnected(true);
    useLiveCallStore.getState().setMedia(pending);
    view = await render(<LiveActiveVoiceCallScreen />);
    void fireEvent.press(screen.getByTestId('live-video-accept'));
    await waitFor(() => {
      expect(api.respond).toHaveBeenCalledWith(
        sessionId,
        true,
        pending.videoRequestId,
      );
    });
    await waitFor(() => {
      expect(media.video).toHaveBeenCalledWith(true);
    });
    api.state.mockResolvedValue(video);
    void fireEvent.press(screen.getByTestId('live-video-to-voice'));
    await waitFor(() => {
      expect(api.downgrade).toHaveBeenCalledWith(sessionId);
    });
    await view.unmount();
  });

  it('stops camera before a downgrade request and keeps it stopped when the API fails', async () => {
    const video: CallMediaState = {
      ...base,
      state: 'ACTIVE_VIDEO',
      revision: 2,
    };
    useLiveCallStore.getState().setMedia(video);
    api.state.mockResolvedValue(video);
    api.downgrade.mockImplementation(() => {
      expect(media.video).toHaveBeenLastCalledWith(false);
      return Promise.reject(new Error('Synthetic network failure'));
    });
    const view = await render(<LiveActiveVoiceCallScreen />);
    await waitFor(() => {
      expect(media.video).toHaveBeenCalledWith(true);
    });
    void fireEvent.press(screen.getByTestId('live-video-to-voice'));
    await waitFor(() => {
      expect(screen.getByText('Synthetic network failure')).toBeTruthy();
    });
    expect(media.video).toHaveBeenLastCalledWith(false);
    await view.unmount();
  });

  it('keeps the displayed request proof when camera permission finishes after a newer request arrives', async () => {
    auth.role = 'host';
    useLiveCallStore.getState().setActive(call('host'));
    useLiveCallStore.getState().setPeerConnected(true);
    const pending: CallMediaState = {
      ...base,
      state: 'VIDEO_SWITCH_PENDING',
      revision: 2,
      videoRequestedBy: 'caller',
      videoRequestExpiresAt: '2026-11-18T12:00:30.000Z',
      videoRequestId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
    };
    useLiveCallStore.getState().setMedia(pending);
    api.state.mockResolvedValue(pending);
    let permit!: (value: boolean) => void;
    media.permission.mockReturnValueOnce(
      new Promise((resolve) => {
        permit = resolve;
      }),
    );
    api.respond.mockRejectedValue(
      new Error('Video request changed. Refresh and try again.'),
    );
    const view = await render(<LiveActiveVoiceCallScreen />);
    void fireEvent.press(screen.getByTestId('live-video-accept'));
    const next = {
      ...pending,
      revision: 3,
      videoRequestId: 'a959cdf5-6cd9-4a50-ab69-97e3a42cdcf7',
    };
    await act(async () => {
      useLiveCallStore.getState().setMedia(next);
      await Promise.resolve();
    });
    await act(async () => {
      permit(true);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(api.respond).toHaveBeenCalledWith(
        sessionId,
        true,
        pending.videoRequestId,
      );
    });
    expect(useLiveCallStore.getState().media?.videoRequestId).toBe(
      next.videoRequestId,
    );
    expect(media.video).not.toHaveBeenCalledWith(true);
    await view.unmount();
  });

  it.each(['customer', 'host'])(
    'does not submit %s video consent if the app becomes inactive during permission',
    async (role) => {
      auth.role = role;
      if (role === 'host') {
        useLiveCallStore.getState().setActive(call('host'));
        useLiveCallStore.getState().setPeerConnected(true);
        const pending: CallMediaState = {
          ...base,
          state: 'VIDEO_SWITCH_PENDING',
          revision: 2,
          videoRequestedBy: 'caller',
          videoRequestId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
          videoRequestExpiresAt: '2026-11-18T12:00:30.000Z',
        };
        useLiveCallStore.getState().setMedia(pending);
        api.state.mockResolvedValue(pending);
      }
      let permit!: (value: boolean) => void;
      media.permission.mockReturnValueOnce(
        new Promise((resolve) => {
          permit = resolve;
        }),
      );
      const view = await render(<LiveActiveVoiceCallScreen />);
      void fireEvent.press(
        screen.getByTestId(
          role === 'host' ? 'live-video-accept' : 'live-video-request',
        ),
      );
      AppState.currentState = 'background';
      await act(async () => {
        permit(true);
        await Promise.resolve();
      });
      expect(api.request).not.toHaveBeenCalled();
      expect(api.respond).not.toHaveBeenCalled();
      expect(media.video).not.toHaveBeenCalledWith(true);
      await view.unmount();
    },
  );
  it.each(['maintenance', 'disabled', 'outage'])(
    'prevents video admission during %s while retaining end-call controls',
    async (kind) => {
      const view = await render(<LiveActiveVoiceCallScreen />);
      try {
        await act(async () => {
          const policy = usePlatformPolicy.getState().policy;
          if (!policy) throw new Error('A synthetic policy is required.');
          usePlatformPolicy.setState({
            phase: kind === 'outage' ? 'error' : 'ready',
            policy: {
              ...policy,
              maintenance: {
                active: kind === 'maintenance',
                message: 'Maintenance',
              },
              featureFlags: {
                ...policy.featureFlags,
                videoCalls: kind !== 'disabled',
              },
            },
          });
          await Promise.resolve();
        });
        expect(screen.getByTestId('live-video-request').props.disabled).toBe(
          true,
        );
        void fireEvent.press(screen.getByTestId('live-video-request'));
        expect(api.request).not.toHaveBeenCalled();
        expect(screen.getByTestId('live-call-end').props.disabled).toBe(false);
      } finally {
        await view.unmount();
      }
    },
  );
  it('rechecks the policy after camera permission before a video request', async () => {
    const permission = deferred<boolean>();
    media.permission.mockReturnValueOnce(permission.promise);
    const view = await render(<LiveActiveVoiceCallScreen />);
    try {
      void fireEvent.press(screen.getByTestId('live-video-request'));
      await act(async () => {
        usePlatformPolicy.setState({ phase: 'error' });
        permission.resolve(true);
        await Promise.resolve();
      });
      expect(api.request).not.toHaveBeenCalled();
      expect(screen.getByTestId('live-call-end').props.disabled).toBe(false);
    } finally {
      await view.unmount();
    }
  });
});
