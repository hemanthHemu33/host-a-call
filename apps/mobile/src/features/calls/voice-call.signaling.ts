import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { io } from 'socket.io-client';
import { AppState } from 'react-native';

import { mobileRuntimeConfig } from '@/config/runtime';
import {
  getSamvadProfile,
  SamvadApiError,
} from '@/features/auth/samvad-auth.api';
import {
  loadSamvadTokens,
  withSamvadTokenRefresh,
} from '@/features/auth/samvad-session.storage';
import { useAuthStore } from '@/store/auth.store';

import {
  getActiveCall,
  getVoiceMediaState,
  type ActiveCall,
} from './voice-call.api';
import { disconnectVoiceMedia } from './voice-call.media';
import { captureLiveCallScope, useLiveCallStore } from './voice-call.state';
import { settleSuspendedCallVideo } from './voice-call.video-recovery';
import { updateHostAvailability } from './host-availability';

const signalingUrl = `${new URL(mobileRuntimeConfig.apiBaseUrl).origin}/signaling`;

export function useVoiceCallSignaling() {
  const router = useRouter();
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);

  useEffect(() => {
    if (sessionId === null || (role !== 'customer' && role !== 'host')) {
      disconnectVoiceMedia();
      useLiveCallStore.getState().reset();
      return;
    }

    let disposed = false;
    let heartbeat: ReturnType<typeof setInterval> | null = null;
    let polling: ReturnType<typeof setInterval> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let authenticating = false;
    let authenticationAttempts = 0;
    let authenticationRejected = false;
    let reconciliation = 0;
    let signalingReady = false;
    let reconciling = false;
    let reconciliationQueued = false;
    let queuedNavigation = false;
    let routedCall: string | null = null;
    let mediaPending = false;
    let mediaQueued = false;
    let mediaRead: AbortController | null = null;
    const authentication = new AbortController();
    const retryMessage =
      'Call connection is temporarily unavailable. Reconnecting...';
    const signInMessage = 'Sign in again to receive calls.';
    const restoreMessage = 'Could not restore the current call.';
    const socket = io(signalingUrl, {
      autoConnect: false,
      reconnectionDelayMax: 5_000,
      transports: ['websocket'],
    });

    const recoverVideo = (call: ActiveCall) => {
      if (!useLiveCallStore.getState().videoSuspended) return;
      const isCurrent = captureLiveCallScope(call);
      void settleSuspendedCallVideo(call).catch(() => {
        if (!disposed && isCurrent())
          useLiveCallStore
            .getState()
            .setError(
              'Could not return to voice. Please retry when the app is active.',
            );
      });
    };
    const refreshMedia = async () => {
      if (disposed) return;
      if (mediaPending) {
        mediaQueued = true;
        return;
      }
      const call = useLiveCallStore.getState().active;
      if (call === null) return;
      const isCurrent = captureLiveCallScope(call);
      const controller = new AbortController();
      mediaRead = controller;
      const unsubscribe = useLiveCallStore.subscribe(() => {
        if (!isCurrent()) controller.abort();
      });
      mediaPending = true;
      try {
        const media = await getVoiceMediaState(
          call.sessionId,
          controller.signal,
        );
        if (disposed || !isCurrent()) return;
        useLiveCallStore.getState().setMedia(media);
        if (
          media.state === 'ACTIVE_VIDEO' ||
          media.state === 'VIDEO_SWITCH_PENDING'
        )
          recoverVideo(call);
      } catch {
        // The authenticated active-call poll remains the recovery path.
      } finally {
        unsubscribe();
        if (mediaRead === controller) mediaRead = null;
        mediaPending = false;
        if (!disposed && mediaQueued) {
          mediaQueued = false;
          void refreshMedia();
        }
      }
    };

    const reconcile = async (navigate = true) => {
      if (disposed) return;
      if (reconciling) {
        reconciliationQueued = true;
        queuedNavigation ||= navigate;
        return;
      }
      reconciling = true;
      const revision = ++reconciliation;
      const generation = useLiveCallStore.getState().generation;
      try {
        const call = await getActiveCall(authentication.signal);
        if (
          disposed ||
          revision !== reconciliation ||
          useLiveCallStore.getState().generation !== generation
        )
          return;
        const current = useLiveCallStore.getState();
        const previous = current.active;
        if (current.error === restoreMessage) current.setError(null);
        useLiveCallStore.getState().setActive(call);
        if (call === null) {
          routedCall = null;
          if (previous !== null) {
            disconnectVoiceMedia();
            router.replace({
              pathname: '/call/summary',
              params: { sessionId: previous.sessionId },
            });
          }
          return;
        }
        if (
          call.state === 'ACTIVE_VIDEO' ||
          call.state === 'VIDEO_SWITCH_PENDING'
        )
          recoverVideo(call);
        const routeKey = `${call.sessionId}:${call.state === 'RINGING' ? 'ringing' : 'live'}`;
        if (!navigate || routedCall === routeKey) return;
        if (call.state === 'RINGING' && role === 'host' && navigate) {
          router.push('/call/incoming');
        } else if (call.state === 'RINGING' && navigate) {
          router.replace('/call/outgoing');
        } else if (call.state !== 'RINGING' && navigate) {
          router.replace('/call/voice');
        }
        routedCall = routeKey;
      } catch {
        if (
          !disposed &&
          revision === reconciliation &&
          useLiveCallStore.getState().generation === generation
        )
          useLiveCallStore.getState().setError(restoreMessage);
      } finally {
        reconciling = false;
        if (!disposed && reconciliationQueued) {
          const navigateNext = queuedNavigation;
          reconciliationQueued = false;
          queuedNavigation = false;
          void reconcile(navigateNext);
        }
      }
    };

    const connect = async () => {
      const tokens = await loadSamvadTokens();
      if (disposed || tokens === null) return;
      socket.auth = { token: tokens.accessToken };
      socket.connect();
      await reconcile();
      if (disposed) return;
      let nextHealthyPoll = Date.now() + 15_000;
      polling = setInterval(() => {
        if (!signalingReady || Date.now() >= nextHealthyPoll) {
          nextHealthyPoll = Date.now() + 15_000;
          void reconcile();
        }
      }, 5_000);
    };

    const queueAuthentication = () => {
      if (
        disposed ||
        authenticating ||
        retry !== null ||
        authenticationRejected
      )
        return;
      const delay =
        authenticationAttempts === 0
          ? 0
          : Math.min(
              1_000 * 2 ** Math.min(authenticationAttempts - 1, 5),
              30_000,
            );
      retry = setTimeout(() => {
        retry = null;
        void authenticate();
      }, delay);
    };

    const authenticate = async () => {
      if (disposed) return;
      authenticating = true;
      authenticationAttempts += 1;
      let shouldRetry = false;
      let timedOut = false;
      const attempt = new AbortController();
      const onAbort = () => {
        attempt.abort();
      };
      authentication.signal.addEventListener('abort', onAbort, { once: true });
      const deadline = setTimeout(() => {
        timedOut = true;
        attempt.abort();
      }, 15_000);
      try {
        const { tokens } = await withSamvadTokenRefresh(
          (token) => getSamvadProfile(token, attempt.signal),
          attempt.signal,
        );
        if (disposed) return;
        socket.auth = { token: tokens.accessToken };
        socket.disconnect().connect();
      } catch (error: unknown) {
        if (
          disposed ||
          (!timedOut && error instanceof Error && error.name === 'AbortError')
        )
          return;
        authenticationRejected =
          error instanceof SamvadApiError &&
          (error.status === 401 || error.status === 403);
        useLiveCallStore
          .getState()
          .setError(authenticationRejected ? signInMessage : retryMessage);
        shouldRetry = !authenticationRejected;
      } finally {
        clearTimeout(deadline);
        authentication.signal.removeEventListener('abort', onAbort);
        authenticating = false;
        if (shouldRetry) queueAuthentication();
      }
    };

    socket.on('signaling_ready', () => {
      if (disposed) return;
      signalingReady = true;
      authenticationAttempts = 0;
      authenticationRejected = false;
      if (retry !== null) clearTimeout(retry);
      retry = null;
      const state = useLiveCallStore.getState();
      if (state.error === retryMessage || state.error === signInMessage)
        state.setError(null);
      useLiveCallStore.getState().setSignalingConnected(true);
      if (heartbeat !== null) clearInterval(heartbeat);
      heartbeat = setInterval(() => socket.emit('ping_heartbeat'), 30_000);
      socket.emit('ping_heartbeat');
      if (role === 'host')
        void updateHostAvailability(sessionId).catch(() => undefined);
      void reconcile(false);
    });
    socket.on('pong_heartbeat', (payload: unknown) => {
      if (
        !disposed &&
        signalingReady &&
        role === 'host' &&
        useLiveCallStore.getState().active === null &&
        typeof payload === 'object' &&
        payload !== null &&
        'presenceRefreshed' in payload &&
        payload.presenceRefreshed === false
      )
        void updateHostAvailability(sessionId).catch(() => undefined);
    });
    let wasBackground = AppState.currentState === 'background';
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'background') wasBackground = true;
      if (state !== 'active' || disposed) return;
      const returnedFromBackground = wasBackground;
      wasBackground = false;
      if (signalingReady) {
        socket.emit('ping_heartbeat');
      }
      if (role === 'host' && returnedFromBackground)
        void updateHostAvailability(sessionId, true).catch(() => undefined);
      else if (role === 'host' && signalingReady)
        void updateHostAvailability(sessionId).catch(() => undefined);
      void reconcile(false);
    });
    socket.on('disconnect', (reason: unknown) => {
      if (disposed) return;
      signalingReady = false;
      useLiveCallStore.getState().setSignalingConnected(false);
      if (heartbeat !== null) clearInterval(heartbeat);
      heartbeat = null;
      if (reason === 'io server disconnect') queueAuthentication();
    });
    socket.on('signaling_unavailable', () => {
      if (disposed) return;
      signalingReady = false;
      useLiveCallStore.getState().setSignalingConnected(false);
      useLiveCallStore.getState().setError(retryMessage);
      if (heartbeat !== null) clearInterval(heartbeat);
      heartbeat = null;
      socket.disconnect();
      queueAuthentication();
    });
    socket.on('signaling_auth_required', () => {
      if (disposed) return;
      useLiveCallStore.getState().setSignalingConnected(false);
      queueAuthentication();
    });
    socket.on('incoming_call', () => void reconcile());
    socket.on('call_accepted', () => void reconcile());
    socket.on('call_media_state', () => void refreshMedia());
    const terminal = (payload: unknown) => {
      if (
        disposed ||
        typeof payload !== 'object' ||
        payload === null ||
        !('sessionId' in payload) ||
        typeof payload.sessionId !== 'string'
      )
        return;
      const active = useLiveCallStore.getState().active;
      if (active !== null && active.sessionId !== payload.sessionId) return;
      reconciliation += 1;
      reconciliationQueued = false;
      queuedNavigation = false;
      if (active === null) return;
      disconnectVoiceMedia();
      useLiveCallStore.getState().setActive(null);
      router.replace({
        pathname: '/call/summary',
        params: { sessionId: active.sessionId },
      });
    };
    socket.on('call_ended', terminal);
    socket.on('call_rejected', terminal);
    socket.on('call_missed', terminal);

    void connect().catch(() => {
      if (!disposed) useLiveCallStore.getState().setError(restoreMessage);
    });
    return () => {
      disposed = true;
      authentication.abort();
      appState.remove();
      mediaRead?.abort();
      if (retry !== null) clearTimeout(retry);
      if (heartbeat !== null) clearInterval(heartbeat);
      if (polling !== null) clearInterval(polling);
      socket.disconnect();
      disconnectVoiceMedia();
      useLiveCallStore.getState().reset();
    };
  }, [role, router, sessionId]);
}
