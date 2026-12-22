import {
  featureAllowed,
  usePolicyFeature,
} from '@/features/platform-policy/platform-policy.state';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { EarnedBonusCelebration } from './EarnedBonusCelebration';
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Mic,
  MicOff,
  PhoneOff,
  SwitchCamera,
  Video,
  Volume2,
} from 'lucide-react-native';
import { RtcSurfaceView } from './RtcSurfaceView';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CallScreen, ScrollScreen } from '@/components/layout';
import { Button, CallControlButton } from '@/components/ui/controls';
import {
  Card,
  Avatar,
  EmptyState,
  ErrorState,
  Skeleton,
} from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import { useDiscoveryCallTargetQuery } from '@/features/discovery/discovery.hooks';
import { LiveFeedbackCard } from '@/features/post-call/LiveFeedbackCard';
import { useHaptics, useReducedMotionEnabled } from '@/motion/MotionProvider';
import { appRoutes } from '@/navigation/routes';
import { useAuthStore } from '@/store/auth.store';
import { getSamvadSessionVersion } from '@/features/auth/samvad-session.storage';
import {
  acceptVoiceCall,
  endVoiceCall,
  getActiveCall,
  getVoiceCallReceipt,
  getVoiceMediaState,
  initiateVoiceCall,
  rejectVoiceCall,
  requestCallVideo,
  respondCallVideo,
  returnCallToVoice,
  type ActiveCall,
} from './voice-call.api';
import {
  connectVoiceMedia,
  disconnectVoiceMedia,
  ensureCallCameraPermission,
  ensureVoiceMicrophonePermission,
  isVoiceMediaConnected,
  startCallPictureInPicture,
  setCallCameraMuted,
  setCallVideoEnabled,
  setVoiceMuted,
  setVoiceSpeaker,
  switchCallCamera,
} from './voice-call.media';
import { captureLiveCallScope, useLiveCallStore } from './voice-call.state';
import { settleSuspendedCallVideo } from './voice-call.video-recovery';
import { useCallRinging } from './call-ringing';
import { SwipeCallAction } from './SwipeCallAction';
import {
  canContinueCallVideo,
  startCallForegroundService,
} from './call-foreground-service';
import { formatLiveCallElapsed } from './live-call-clock';

const ringDurationMs = 30_000;
const appIsInactive = () =>
  AppState.currentState === 'background' ||
  AppState.currentState === 'inactive';
const money = (paise: number) => `₹${(paise / 100).toFixed(2)}`;
const messageFor = (error: unknown) =>
  error instanceof Error
    ? error.message
    : 'The call could not be completed. Please try again.';
const single = (value: string | string[] | undefined) =>
  typeof value === 'string'
    ? value
    : Array.isArray(value)
      ? value[0]
      : undefined;

function CallAtmosphere() {
  return (
    <LinearGradient
      colors={[
        ui.color.brand.primaryPressed,
        ui.color.brand.primary,
        ui.color.background.app,
      ]}
      locations={[0, 0.6, 1]}
      style={styles.callAtmosphere}
    />
  );
}

function CallHeader({
  title,
  onBack,
  backLabel = 'Go back',
}: {
  title: string;
  onBack: () => void;
  backLabel?: string;
}) {
  return (
    <View style={styles.callHeader}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={backLabel}
        onPress={onBack}
        style={styles.callBack}
      >
        <ArrowLeft color={ui.color.text.inverse} size={22} />
      </Pressable>
      <Text accessibilityRole="header" style={styles.callHeaderTitle}>
        {title}
      </Text>
    </View>
  );
}

function CallStatus({
  avatarUrl,
  message,
  title,
  compact = false,
}: {
  avatarUrl?: string | null;
  message: string;
  title: string;
  compact?: boolean;
}) {
  const reducedMotion = useReducedMotionEnabled();
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reducedMotion || compact) return;
    const animation = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 2_000,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => {
      animation.stop();
      pulse.setValue(0);
    };
  }, [compact, pulse, reducedMotion]);
  return (
    <View style={[styles.callHero, compact && styles.callHeroCompact]}>
      {!compact ? (
        <View style={styles.callAvatarHalo}>
          {!reducedMotion ? (
            <Animated.View
              pointerEvents="none"
              testID="live-call-avatar-pulse"
              style={[
                styles.callAvatarPulse,
                {
                  opacity: pulse.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.4, 0],
                  }),
                  transform: [
                    {
                      scale: pulse.interpolate({
                        inputRange: [0, 1],
                        outputRange: [1, 1.45],
                      }),
                    },
                  ],
                },
              ]}
            />
          ) : null}
          <View style={styles.callAvatarRing}>
            <Avatar
              label={title}
              size={108}
              source={avatarUrl ? { uri: avatarUrl } : undefined}
            />
          </View>
        </View>
      ) : null}
      {!compact ? <Text style={styles.callEyebrow}>CONNECTO CALL</Text> : null}
      <Text
        accessibilityRole="header"
        style={[styles.callHeroTitle, compact && styles.callHeroTitleCompact]}
      >
        {title}
      </Text>
      <View style={styles.callStatusPill}>
        <View style={styles.callStatusDot} />
        <Text style={styles.callHeroMessage}>{message}</Text>
      </View>
    </View>
  );
}

export function LiveOutgoingCallScreen() {
  const params = useLocalSearchParams<{
    discoveryAutoConnect?: string;
    discoveryHostId?: string;
    discoveryHostName?: string;
  }>();
  const hostId = single(params.discoveryHostId);
  const discovery = useDiscoveryCallTargetQuery(hostId);
  const host = discovery.data?.host;
  const active = useLiveCallStore((state) => state.active);
  const setActive = useLiveCallStore((state) => state.setActive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const router = useRouter();
  const haptics = useHaptics();
  useCallRinging(active?.state === 'RINGING' && !busy, 'outgoing');

  const start = useCallback(async () => {
    if (busy || host === undefined) return;
    const ownerId = useAuthStore.getState().sessionId;
    const sessionVersion = getSamvadSessionVersion();
    if (ownerId === null) return;
    const isOwner = () =>
      useAuthStore.getState().sessionId === ownerId &&
      getSamvadSessionVersion() === sessionVersion;
    if (host.availability !== 'online') {
      setError(
        'This host is no longer online. Refresh Discovery and choose another host.',
      );
      haptics.reject();
      return;
    }
    if (
      (discovery.data?.wallet.balance.amountPaise ?? 0) <
      host.voiceRate.amountPaise
    ) {
      setError(
        `You need at least ${money(host.voiceRate.amountPaise)} to start a voice call. Add money to your wallet.`,
      );
      haptics.lowBalance();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (!(await ensureVoiceMicrophonePermission())) {
        throw new Error('Allow microphone access to start a voice call.');
      }
      const initiated = await initiateVoiceCall(host.id);
      if (!isOwner()) return;
      const existing = useLiveCallStore.getState().active;
      if (existing !== null && existing.sessionId !== initiated.sessionId)
        throw new Error('Another call is already active.');
      if (existing === null)
        setActive({
          acceptedAt: null,
          appId: null,
          channelName: initiated.agoraChannelName,
          peerDisplayName: host.displayName,
          peerAvatarUrl: host.profileImageUri ?? null,
          peerId: host.id,
          requestedAt: new Date(
            Date.now() -
              Math.max(0, 30 - initiated.ringDurationSeconds) * 1_000,
          ).toISOString(),
          ringDurationSeconds: initiated.ringDurationSeconds,
          sessionId: initiated.sessionId,
          state: 'RINGING',
          token: null,
          userId: ownerId,
        });
      void getActiveCall()
        .then((current) => {
          if (!isOwner() || current?.sessionId !== initiated.sessionId) return;
          const latest = useLiveCallStore.getState().active;
          if (latest?.sessionId !== initiated.sessionId) return;
          if (latest.state !== 'RINGING' && current.state === 'RINGING') return;
          setActive(current);
        })
        .catch(() => undefined);
      haptics.success();
    } catch (cause) {
      if (!isOwner()) return;
      setError(messageFor(cause));
      const current = await getActiveCall().catch(() => null);
      if (!isOwner()) return;
      if (current?.peerId === host.id) {
        setActive(current);
        setError(null);
      } else {
        haptics.reject();
      }
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    discovery.data?.wallet.balance.amountPaise,
    haptics,
    host,
    setActive,
  ]);

  useEffect(() => {
    if (
      params.discoveryAutoConnect !== 'true' ||
      host === undefined ||
      started.current ||
      active !== null
    )
      return;
    started.current = true;
    void start();
  }, [active, host, params.discoveryAutoConnect, start]);

  useEffect(() => {
    if (active === null) return;
    if (active.state !== 'RINGING') {
      router.replace(appRoutes.callVoice.path);
      return;
    }
    let cancelled = false;
    const refresh = async () => {
      try {
        const current = await getActiveCall();
        if (cancelled) return;
        if (current === null) {
          router.replace({
            pathname: appRoutes.callSummary.path,
            params: { sessionId: active.sessionId },
          });
        } else {
          setActive(current);
        }
      } catch {
        if (!cancelled)
          setError('Call status is temporarily unavailable. Retrying.');
      }
    };
    const timer = setInterval(() => void refresh(), 3_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active, router, setActive]);

  const cancel = async () => {
    if (active === null || busy) return;
    setBusy(true);
    try {
      const result = await endVoiceCall(active.sessionId, 'Caller cancelled');
      useLiveCallStore.getState().setEnded(result);
      haptics.reject();
      router.replace({
        pathname: appRoutes.callSummary.path,
        params: { sessionId: result.sessionId },
      });
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <CallScreen
      testID="live-outgoing-call-screen"
      background={<CallAtmosphere />}
      callTintColor={ui.color.background.app}
      controlsUnframed
      controlsTint="light"
      controlsOverlayColor="rgba(255,255,255,0.85)"
      controls={
        host !== undefined || active !== null ? (
          active === null ? (
            <Button
              title={busy ? 'Connecting…' : 'Start voice call'}
              onPress={() => void start()}
              disabled={busy}
              testID="live-call-start"
            />
          ) : (
            <Button
              title={busy ? 'Cancelling…' : 'Cancel call'}
              onPress={() => void cancel()}
              disabled={busy}
              icon={PhoneOff}
              variant="destructive"
              testID="live-call-cancel"
            />
          )
        ) : undefined
      }
    >
      <CallHeader
        title="Voice call"
        onBack={() => {
          router.back();
        }}
      />
      {discovery.isPending && active === null ? (
        <CallStatus
          title={single(params.discoveryHostName) ?? 'Preparing call'}
          message="Connecting…"
        />
      ) : null}
      {discovery.isError && active === null ? (
        <ErrorState
          title="Could not prepare call"
          message="Discovery is unavailable. Please try again."
          onRetry={() => void discovery.refetch()}
        />
      ) : null}
      {hostId === undefined && active === null ? (
        <EmptyState
          title="Choose a host"
          message="Select a host from Discovery to call."
        />
      ) : null}
      {hostId !== undefined &&
      !discovery.isPending &&
      !discovery.isError &&
      host === undefined &&
      active === null ? (
        <EmptyState
          title="Host unavailable"
          message="This host is no longer available in Discovery."
        />
      ) : null}
      {host !== undefined || active !== null ? (
        <>
          <CallStatus
            title={active?.peerDisplayName ?? host?.displayName ?? 'Voice call'}
            avatarUrl={active?.peerAvatarUrl ?? host?.profileImageUri}
            message={
              active?.state === 'RINGING'
                ? 'Ringing. The host has up to 30 seconds to answer.'
                : busy
                  ? 'Connecting your call…'
                  : host
                    ? `Voice calls cost ${money(host.voiceRate.amountPaise)} per billed minute. The first 10 connected seconds are free.`
                    : 'The first 10 connected seconds of a voice call are free.'
            }
          />
          {error !== null ? <Text style={styles.error}>{error}</Text> : null}
        </>
      ) : null}
    </CallScreen>
  );
}

export function LiveHostIncomingCallScreen() {
  const router = useRouter();
  const haptics = useHaptics();
  const active = useLiveCallStore((state) => state.active);
  const setActive = useLiveCallStore((state) => state.setActive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const pendingAnswer = useRef(false);
  const notifiedSession = useRef<string | null>(null);
  useEffect(() => {
    if (
      active?.state !== 'RINGING' ||
      notifiedSession.current === active.sessionId
    )
      return;
    notifiedSession.current = active.sessionId;
    haptics.warning();
  }, [active?.sessionId, active?.state, haptics]);
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1_000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (active !== null) return;
    void getActiveCall()
      .then(setActive)
      .catch((cause: unknown) => {
        setError(messageFor(cause));
      });
  }, [active, setActive]);
  useEffect(() => {
    if (
      active?.state === 'CONNECTING' ||
      active?.state === 'ACTIVE_VOICE' ||
      active?.state === 'CONNECTED_GRACE'
    ) {
      router.replace(appRoutes.callVoice.path);
    }
  }, [active?.state, router]);
  const remaining =
    active === null
      ? 0
      : now === 0
        ? active.ringDurationSeconds
        : Math.max(
            0,
            Math.ceil(
              (new Date(active.requestedAt).getTime() + ringDurationMs - now) /
                1000,
            ),
          );
  useCallRinging(
    active?.state === 'RINGING' && remaining > 0 && !busy,
    'incoming',
  );
  const answer = async () => {
    if (active === null || busy || pendingAnswer.current) return;
    pendingAnswer.current = true;
    setBusy(true);
    setError(null);
    try {
      if (!(await ensureVoiceMicrophonePermission()))
        throw new Error('Allow microphone access before answering.');
      const accepted = await acceptVoiceCall(active.sessionId);
      if (accepted.sessionId !== active.sessionId)
        throw new Error('The accepted call could not be confirmed.');
      const current = useLiveCallStore.getState().active;
      if (
        current?.sessionId !== active.sessionId ||
        current.userId !== active.userId
      )
        return;
      if (current.state === 'RINGING' || current.state === 'ACCEPTED')
        setActive({
          ...current,
          state: accepted.state,
          appId: accepted.appId,
          channelName: accepted.channelName,
          token: accepted.hostToken,
        });
      else if (
        ![
          'CONNECTING',
          'CONNECTED_GRACE',
          'ACTIVE_VOICE',
          'VIDEO_SWITCH_PENDING',
          'ACTIVE_VIDEO',
        ].includes(current.state)
      )
        return;
      haptics.callAccepted();
      router.replace(appRoutes.callVoice.path);
    } catch (cause) {
      const current = await getActiveCall().catch(() => null);
      if (
        current?.sessionId === active.sessionId &&
        current.state !== 'RINGING'
      ) {
        setActive(current);
        router.replace(appRoutes.callVoice.path);
      } else {
        setError(messageFor(cause));
        haptics.reject();
      }
    } finally {
      pendingAnswer.current = false;
      setBusy(false);
    }
  };
  const decline = async () => {
    if (active === null || busy) return;
    setBusy(true);
    try {
      await rejectVoiceCall(active.sessionId);
      setActive(null);
      haptics.reject();
      router.replace(appRoutes.hostDashboard.path);
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <CallScreen
      testID="live-host-incoming-call-screen"
      background={<CallAtmosphere />}
      callTintColor={ui.color.background.app}
      controlsUnframed
      controlsTint="light"
      controlsOverlayColor="rgba(255,255,255,0.85)"
      controls={
        active?.state === 'RINGING' && remaining > 0 ? (
          <View style={styles.callControls}>
            <SwipeCallAction
              label={busy ? 'Answering…' : 'Swipe to answer'}
              disabled={busy}
              onComplete={answer}
              testID="live-host-answer"
            />
            <Button
              title="Decline"
              icon={PhoneOff}
              variant="destructive"
              disabled={busy}
              onPress={() => void decline()}
              testID="live-host-decline"
            />
          </View>
        ) : undefined
      }
    >
      <CallHeader
        title="Incoming voice call"
        onBack={() => {
          router.back();
        }}
      />
      {active?.state === 'RINGING' && remaining > 0 ? (
        <>
          <CallStatus
            title={active.peerDisplayName ?? 'Caller'}
            avatarUrl={active.peerAvatarUrl}
            message={`Ringing · ${String(remaining)} seconds left to answer`}
          />
        </>
      ) : (
        <EmptyState
          title="No incoming call"
          message="The invitation expired or was cancelled."
        />
      )}
      {error !== null ? <Text style={styles.error}>{error}</Text> : null}
    </CallScreen>
  );
}

export function LiveActiveVoiceCallScreen() {
  const generation = useLiveCallStore((state) => state.generation);
  return <LiveActiveVoiceCallSession key={generation} />;
}

function LiveActiveVoiceCallSession() {
  const videoAllowed = usePolicyFeature('videoCalls');
  const router = useRouter();
  const haptics = useHaptics();
  const role = useAuthStore((state) => state.role);
  const active = useLiveCallStore((state) => state.active);
  const media = useLiveCallStore((state) => state.media);
  const peerConnected = useLiveCallStore((state) => state.peerConnected);
  const remoteUid = useLiveCallStore((state) => state.remoteUid);
  const setActive = useLiveCallStore((state) => state.setActive);
  const setMedia = useLiveCallStore((state) => state.setMedia);
  const error = useLiveCallStore((state) => state.error);
  const setError = useLiveCallStore((state) => state.setError);
  const [connecting, setConnecting] = useState(false);
  const [ending, setEnding] = useState(false);
  const pendingEnd = useRef(false);
  const audioRequest = useRef<AbortController | null>(null);
  const muted = useLiveCallStore((state) => state.microphoneMuted);
  const speaker = useLiveCallStore((state) => state.speakerEnabled);
  const callGeneration = useLiveCallStore((state) => state.generation);
  const [videoOperation, setVideoOperation] = useState<number | null>(null);
  const videoSuspended = useLiveCallStore((state) => state.videoSuspended);
  const [screenActive, setScreenActive] = useState(false);
  const [focusEpoch, setFocusEpoch] = useState(0);
  const [focusOwner] = useState(() => Symbol('call-video-screen'));
  const focused = useRef(false);
  const screenReads = useRef(new Set<AbortController>());
  const videoRecoveryPending = useLiveCallStore(
    (state) => state.videoRecoveryPending,
  );
  const videoBusy = videoOperation === callGeneration || videoRecoveryPending;
  const pendingVideo = useRef<number | null>(null);
  const screenGeneration = useRef(0);
  const cameraMuted = useLiveCallStore((state) => state.cameraPaused);
  const setCameraMuted = useCallback((cameraPaused: boolean) => {
    useLiveCallStore.getState().setVideoControls({ cameraPaused });
  }, []);
  const [videoActivated, setVideoReady] = useState(false);
  const videoScreenOwner = useLiveCallStore((state) => state.videoScreenOwner);
  const [foreground, setForeground] = useState(
    AppState.currentState !== 'background',
  );
  const [now, setNow] = useState(0);
  const [clock, setClock] = useState<{
    connectedAt: string;
    serverNow: string;
    receivedAt: number;
  } | null>(null);
  const [checking, setChecking] = useState(true);
  const activeSessionId = active?.sessionId ?? null;
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!media?.connectedAt) {
        setClock(null);
        return;
      }
      const receivedAt = Date.now();
      setClock({
        connectedAt: media.connectedAt,
        serverNow: media.serverNow,
        receivedAt,
      });
      setNow(receivedAt);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [activeSessionId, media?.connectedAt, media?.serverNow]);
  const mediaReady =
    active !== null && active.token !== null && active.appId !== null;
  const videoReady =
    (videoActivated || cameraMuted) &&
    !connecting &&
    media?.state === 'ACTIVE_VIDEO' &&
    screenActive &&
    videoScreenOwner === focusOwner &&
    foreground &&
    !videoSuspended &&
    activeSessionId !== null &&
    isVoiceMediaConnected(activeSessionId);

  useEffect(
    () => () => {
      screenGeneration.current += 1;
      audioRequest.current?.abort();
    },
    [],
  );
  const captureScope = useCallback(
    (call: ActiveCall) => {
      const screen = screenGeneration.current;
      const isCallCurrent = captureLiveCallScope(call);
      return () =>
        screenGeneration.current === screen &&
        focused.current &&
        useLiveCallStore.getState().videoScreenOwner === focusOwner &&
        useLiveCallStore.getState().videoScreenActive &&
        isCallCurrent();
    },
    [focusOwner],
  );
  const beginVideoAction = (call: ActiveCall) => {
    const isCurrent = captureScope(call);
    if (
      !isCurrent() ||
      pendingEnd.current ||
      useLiveCallStore.getState().videoRecoveryPending ||
      callGeneration !== useLiveCallStore.getState().generation ||
      pendingVideo.current === callGeneration
    )
      return null;
    pendingVideo.current = callGeneration;
    setVideoOperation(callGeneration);
    return {
      isCurrent: () => isCurrent() && !pendingEnd.current,
      finish: () => {
        if (!isCurrent() || pendingVideo.current !== callGeneration) return;
        pendingVideo.current = null;
        setVideoOperation(null);
      },
    };
  };

  const recoverVideo = useCallback(
    (call: ActiveCall) => {
      const isCurrent = captureLiveCallScope(call);
      void settleSuspendedCallVideo(call)
        .then((next) => {
          const state = useLiveCallStore.getState();
          if (
            isCurrent() &&
            focused.current &&
            !appIsInactive() &&
            state.videoScreenOwner === focusOwner &&
            next !== null &&
            next.state === 'ACTIVE_VOICE' &&
            state.media?.state === 'ACTIVE_VOICE'
          )
            state.setVideoControls({ videoSuspended: false });
        })
        .catch(() => {
          if (isCurrent())
            useLiveCallStore
              .getState()
              .setError(
                'Could not return to voice. Please retry when the app is active.',
              );
        });
    },
    [focusOwner],
  );
  const suspendVideo = useCallback(() => {
    const state = useLiveCallStore.getState();
    if (
      state.generation !== callGeneration ||
      state.active === null ||
      state.videoScreenOwner !== focusOwner
    )
      return;
    if (
      state.media?.state === 'ACTIVE_VIDEO' &&
      pendingVideo.current === null &&
      canContinueCallVideo(state.active.sessionId)
    )
      return;
    const shouldRecover =
      state.media?.state === 'ACTIVE_VIDEO' ||
      state.media?.state === 'VIDEO_SWITCH_PENDING' ||
      pendingVideo.current !== null;
    state.setVideoControls({ videoSuspended: true });
    try {
      setCallVideoEnabled(false);
    } catch {
      /* Server recovery still runs. */
    }
    if (shouldRecover) recoverVideo(state.active);
  }, [callGeneration, focusOwner, recoverVideo]);
  useFocusEffect(
    useCallback(() => {
      const state = useLiveCallStore.getState();
      if (state.generation !== callGeneration) return;
      focused.current = true;
      setScreenActive(true);
      setFocusEpoch((previous) => previous + 1);
      state.setVideoControls({
        videoScreenActive: true,
        videoScreenOwner: focusOwner,
      });
      if (state.active !== null && state.videoSuspended)
        recoverVideo(state.active);
      return () => {
        focused.current = false;
        setScreenActive(false);
        screenGeneration.current += 1;
        for (const controller of screenReads.current) controller.abort();
        screenReads.current.clear();
        audioRequest.current?.abort();
        audioRequest.current = null;
        suspendVideo();
        if (
          useLiveCallStore.getState().generation === callGeneration &&
          useLiveCallStore.getState().videoScreenOwner === focusOwner
        )
          useLiveCallStore.getState().setVideoControls({
            videoScreenActive: false,
            videoScreenOwner: null,
          });
        pendingVideo.current = null;
        pendingEnd.current = false;
        setVideoOperation(null);
        setConnecting(false);
        setEnding(false);
        setVideoReady(false);
      };
    }, [callGeneration, focusOwner, recoverVideo, suspendVideo]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setForeground(state === 'active');
      const callState = useLiveCallStore.getState().media?.state;
      if (
        state !== 'active' &&
        (callState === 'ACTIVE_VIDEO' || callState === 'VIDEO_SWITCH_PENDING')
      ) {
        suspendVideo();
        setVideoReady(false);
      } else if (
        state === 'active' &&
        useLiveCallStore.getState().videoSuspended
      ) {
        const call = useLiveCallStore.getState().active;
        if (call !== null) recoverVideo(call);
      }
    });
    return () => {
      subscription.remove();
    };
  }, [recoverVideo, suspendVideo]);

  useEffect(() => {
    if (active !== null || !screenActive) return;
    let cancelled = false;
    const controller = new AbortController();
    const reads = screenReads.current;
    reads.add(controller);
    const isCurrent = () =>
      !cancelled &&
      focused.current &&
      useLiveCallStore.getState().videoScreenOwner === focusOwner &&
      useLiveCallStore.getState().generation === callGeneration &&
      useLiveCallStore.getState().active === null;
    void getActiveCall(controller.signal)
      .then((call) => {
        if (isCurrent()) setActive(call);
      })
      .catch((cause: unknown) => {
        if (isCurrent()) setError(messageFor(cause));
      })
      .finally(() => {
        if (isCurrent()) setChecking(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
      reads.delete(controller);
    };
  }, [
    active,
    callGeneration,
    focusEpoch,
    focusOwner,
    screenActive,
    setActive,
    setError,
  ]);

  useEffect(() => {
    const current = useLiveCallStore.getState().active;
    if (
      current === null ||
      !screenActive ||
      pendingEnd.current ||
      current.token === null ||
      current.appId === null ||
      isVoiceMediaConnected(current.sessionId)
    )
      return;
    const isCurrent = captureScope(current);
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled || !isCurrent() || pendingEnd.current) return;
      setConnecting(true);
      try {
        await connectVoiceMedia(current);
      } catch (cause: unknown) {
        if (!cancelled && isCurrent()) setError(messageFor(cause));
      } finally {
        if (!cancelled && isCurrent()) setConnecting(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    activeSessionId,
    callGeneration,
    captureScope,
    mediaReady,
    focusEpoch,
    screenActive,
    setError,
  ]);

  useEffect(() => {
    if (activeSessionId === null || !screenActive) return;
    const call = useLiveCallStore.getState().active;
    if (call === null) return;
    const isCurrent = captureScope(call);
    const controller = new AbortController();
    const reads = screenReads.current;
    reads.add(controller);
    let pending = false;
    let cancelled = false;
    const refresh = async () => {
      if (pending || cancelled || !isCurrent()) return;
      pending = true;
      try {
        const next = await getVoiceMediaState(
          activeSessionId,
          controller.signal,
        );
        if (cancelled || !isCurrent()) return;
        setMedia(next);
        if (['ENDED', 'REJECTED', 'MISSED', 'FAILED'].includes(next.state)) {
          disconnectVoiceMedia();
          router.replace({
            pathname: appRoutes.callSummary.path,
            params: { sessionId: activeSessionId },
          });
        }
      } catch (cause) {
        if (!cancelled && isCurrent()) setError(messageFor(cause));
      } finally {
        pending = false;
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 4_000);
    const clock = setInterval(() => {
      setNow(Date.now());
    }, 1_000);
    return () => {
      cancelled = true;
      controller.abort();
      reads.delete(controller);
      clearInterval(timer);
      clearInterval(clock);
    };
  }, [
    activeSessionId,
    callGeneration,
    focusEpoch,
    captureScope,
    router,
    screenActive,
    setError,
    setMedia,
  ]);

  useEffect(() => {
    if (
      activeSessionId === null ||
      connecting ||
      !screenActive ||
      useLiveCallStore.getState().videoScreenOwner !== focusOwner ||
      !isVoiceMediaConnected(activeSessionId)
    )
      return;
    if (
      media?.state !== 'ACTIVE_VIDEO' ||
      !foreground ||
      appIsInactive() ||
      videoSuspended
    ) {
      if (
        media?.state === 'ACTIVE_VIDEO' &&
        !videoSuspended &&
        canContinueCallVideo(activeSessionId)
      )
        return;
      try {
        setCallVideoEnabled(false);
      } catch {
        /* Audio may still be connecting. */
      }
      return;
    }
    let cancelled = false;
    const call = useLiveCallStore.getState().active;
    if (call === null) return;
    const isCurrent = captureScope(call);
    if (!isCurrent()) return;
    if (cameraMuted) return;
    void ensureCallCameraPermission()
      .then(async (granted) => {
        if (
          cancelled ||
          !isCurrent() ||
          pendingEnd.current ||
          useLiveCallStore.getState().cameraPaused
        )
          return;
        if (!granted)
          throw new Error('Camera permission is required for video.');
        const backgroundReady = await startCallForegroundService(
          call.sessionId,
          true,
          () => isCurrent() && !pendingEnd.current,
        );
        if (
          cancelled ||
          !isCurrent() ||
          pendingEnd.current ||
          useLiveCallStore.getState().cameraPaused
        )
          return;
        setCallVideoEnabled(true);
        setVideoReady(true);
        if (
          !backgroundReady &&
          Platform.OS === 'android' &&
          useLiveCallStore.getState().error === null
        )
          setError(
            'Background video is unavailable. Keep the app open during your video call.',
          );
      })
      .catch((cause: unknown) => {
        if (cancelled || !isCurrent()) return;
        setError(messageFor(cause));
        useLiveCallStore.getState().setVideoControls({ videoSuspended: true });
        setVideoReady(false);
        void settleSuspendedCallVideo(call)
          .then(async (next) => {
            if (!isCurrent() || next === null) return;
            setMedia(next);
            const call = useLiveCallStore.getState().active;
            if (
              call?.sessionId === activeSessionId &&
              !pendingEnd.current &&
              !isVoiceMediaConnected(activeSessionId)
            )
              await connectVoiceMedia(call);
          })
          .catch(() => {
            if (isCurrent())
              setError('Video could not start. Return to voice and retry.');
          });
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeSessionId,
    callGeneration,
    captureScope,
    cameraMuted,
    connecting,
    foreground,
    focusEpoch,
    focusOwner,
    media?.state,
    screenActive,
    videoSuspended,
    setError,
    setMedia,
  ]);

  const end = async () => {
    if (active === null || ending || pendingEnd.current) return;
    const isCurrent = captureScope(active);
    if (!isCurrent()) return;
    pendingEnd.current = true;
    setEnding(true);
    setError(null);
    audioRequest.current?.abort();
    disconnectVoiceMedia();
    try {
      const result = await endVoiceCall(active.sessionId);
      if (!isCurrent()) return;
      useLiveCallStore.getState().setEnded(result);
      haptics.success();
      router.replace({
        pathname: appRoutes.callSummary.path,
        params: { sessionId: result.sessionId },
      });
    } catch (cause) {
      if (!isCurrent()) return;
      setError(
        `Could not confirm the call ended. ${messageFor(cause)} Retry ending the call.`,
      );
      haptics.reject();
    } finally {
      if (isCurrent()) {
        pendingEnd.current = false;
        setEnding(false);
      }
    }
  };
  const retryAudio = async () => {
    if (
      active === null ||
      connecting ||
      pendingEnd.current ||
      audioRequest.current !== null
    )
      return;
    const isCurrent = captureScope(active);
    if (!isCurrent()) return;
    const controller = new AbortController();
    audioRequest.current = controller;
    setConnecting(true);
    setError(null);
    try {
      const current = await getActiveCall(controller.signal);
      if (!isCurrent() || controller.signal.aborted || pendingEnd.current)
        return;
      if (
        current?.sessionId !== active.sessionId ||
        current.userId !== active.userId
      )
        throw new Error('This call is no longer active.');
      setActive(current);
      disconnectVoiceMedia();
      await connectVoiceMedia(current);
    } catch (cause) {
      if (isCurrent()) setError(messageFor(cause));
    } finally {
      if (audioRequest.current === controller) audioRequest.current = null;
      if (isCurrent()) setConnecting(false);
    }
  };
  const toggleMuted = () => {
    try {
      setVoiceMuted(!muted);
      haptics.selection();
    } catch (cause) {
      setError(messageFor(cause));
    }
  };
  const toggleSpeaker = () => {
    try {
      setVoiceSpeaker(!speaker);
      haptics.selection();
    } catch (cause) {
      setError(messageFor(cause));
    }
  };
  const requestVideo = async () => {
    if (active === null || videoBusy || !featureAllowed('videoCalls')) return;
    const action = beginVideoAction(active);
    if (action === null) return;
    useLiveCallStore.getState().setVideoControls({ videoSuspended: false });
    setVideoReady(false);
    setCameraMuted(false);
    setError(null);
    try {
      const granted = await ensureCallCameraPermission();
      if (!action.isCurrent()) return;
      if (!granted)
        throw new Error('Allow camera access before requesting video.');
      if (!featureAllowed('videoCalls'))
        throw new Error('Video upgrades are currently unavailable.');
      if (appIsInactive())
        throw new Error('Return to the app before requesting video.');
      const next = await requestCallVideo(active.sessionId);
      if (!action.isCurrent()) return;
      setMedia(next);
      if (appIsInactive()) {
        useLiveCallStore.getState().setVideoControls({ videoSuspended: true });
        const cancelled = await respondCallVideo(
          active.sessionId,
          false,
          next.videoRequestId,
        );
        if (!action.isCurrent()) return;
        setMedia(cancelled);
        useLiveCallStore.getState().setVideoControls({ videoSuspended: false });
      }
      haptics.selection();
    } catch (cause) {
      if (!action.isCurrent()) return;
      setError(messageFor(cause));
      haptics.reject();
    } finally {
      action.finish();
    }
  };
  const answerVideo = async (accept: boolean) => {
    if (
      active === null ||
      videoBusy ||
      (accept && !featureAllowed('videoCalls'))
    )
      return;
    const videoRequestId = media?.videoRequestId;
    const action = beginVideoAction(active);
    if (action === null) return;
    useLiveCallStore.getState().setVideoControls({ videoSuspended: !accept });
    setVideoReady(false);
    if (accept) setCameraMuted(false);
    setError(null);
    try {
      if (accept) {
        const granted = await ensureCallCameraPermission();
        if (!action.isCurrent()) return;
        if (!granted)
          throw new Error('Allow camera access before accepting video.');
      }
      if (accept && appIsInactive())
        throw new Error('Return to the app before accepting video.');
      if (accept && !featureAllowed('videoCalls'))
        throw new Error('Video upgrades are currently unavailable.');
      const next = await respondCallVideo(
        active.sessionId,
        accept,
        videoRequestId,
      );
      if (!action.isCurrent()) return;
      setMedia(next);
      if (accept && appIsInactive()) {
        useLiveCallStore.getState().setVideoControls({ videoSuspended: true });
        const voice = await returnCallToVoice(active.sessionId);
        if (!action.isCurrent()) return;
        setMedia(voice);
        useLiveCallStore.getState().setVideoControls({ videoSuspended: false });
      }
      if (accept) haptics.success();
      else haptics.reject();
    } catch (cause) {
      if (!action.isCurrent()) return;
      if (!accept) {
        const recovered = await settleSuspendedCallVideo(active).catch(
          () => null,
        );
        if (!action.isCurrent()) return;
        if (
          recovered !== null &&
          recovered.state !== 'ACTIVE_VIDEO' &&
          recovered.state !== 'VIDEO_SWITCH_PENDING'
        ) {
          haptics.selection();
          return;
        }
      }
      setError(messageFor(cause));
      haptics.reject();
    } finally {
      action.finish();
    }
  };
  const downgradeVideo = async () => {
    if (active === null || videoBusy) return;
    const action = beginVideoAction(active);
    if (action === null) return;
    setError(null);
    useLiveCallStore.getState().setVideoControls({ videoSuspended: true });
    setVideoReady(false);
    let cameraError: Error | undefined;
    try {
      setCallVideoEnabled(false);
    } catch (cause) {
      cameraError =
        cause instanceof Error ? cause : new Error('Camera shutdown failed.');
    }
    try {
      const voice = await settleSuspendedCallVideo(active);
      if (!action.isCurrent() || voice === null) return;
      setMedia(voice);
      const current = useLiveCallStore.getState().active;
      if (
        current?.sessionId === active.sessionId &&
        !isVoiceMediaConnected(active.sessionId)
      )
        await connectVoiceMedia(current);
      if (!action.isCurrent()) return;
      if (cameraError) throw cameraError;
      haptics.selection();
    } catch (cause) {
      if (!action.isCurrent()) return;
      setError(messageFor(cause));
      haptics.reject();
    } finally {
      action.finish();
    }
  };
  const toggleCamera = () => {
    if (active === null || !captureScope(active)()) return;
    try {
      setCallCameraMuted(!cameraMuted);
      haptics.selection();
    } catch (cause) {
      setError(messageFor(cause));
    }
  };
  const fundedSeconds =
    now === 0 ||
    media?.fundedUntilAt === null ||
    media?.fundedUntilAt === undefined
      ? null
      : Math.max(
          0,
          Math.ceil((new Date(media.fundedUntilAt).getTime() - now) / 1_000),
        );
  const elapsed =
    clock === null
      ? null
      : formatLiveCallElapsed(
          clock.connectedAt,
          clock.serverNow,
          clock.receivedAt,
          now,
        );
  const callControls =
    active === null ? undefined : (
      <View style={styles.callControls}>
        <View style={styles.callControlRow}>
          <CallControlButton
            label={muted ? 'Unmute' : 'Mute'}
            icon={muted ? MicOff : Mic}
            onPress={toggleMuted}
            disabled={!peerConnected}
            selected={muted}
            testID="live-call-mute"
          />
          <CallControlButton
            label={speaker ? 'Earpiece' : 'Speaker'}
            icon={Volume2}
            onPress={toggleSpeaker}
            disabled={!peerConnected}
            selected={speaker}
            testID="live-call-speaker"
          />
          {media?.state === 'ACTIVE_VIDEO' ? (
            <>
              <CallControlButton
                label={cameraMuted ? 'Camera on' : 'Camera off'}
                icon={cameraMuted ? CameraOff : Camera}
                onPress={toggleCamera}
                disabled={!videoReady}
                selected={cameraMuted}
                testID="live-video-camera"
              />
              <CallControlButton
                label="Switch camera"
                icon={SwitchCamera}
                onPress={() => {
                  try {
                    switchCallCamera();
                    haptics.selection();
                  } catch (cause) {
                    setError(messageFor(cause));
                  }
                }}
                disabled={!videoReady || cameraMuted}
                testID="live-video-switch-camera"
              />
            </>
          ) : null}
        </View>
        {(media?.state === 'ACTIVE_VOICE' ||
          media?.state === 'CONNECTED_GRACE') &&
        role !== 'host' ? (
          <>
            <Button
              title={
                videoBusy
                  ? 'Requesting…'
                  : `Request video · ₹${String(media.videoRatePerMinInr)}/min`
              }
              icon={Video}
              onPress={() => void requestVideo()}
              disabled={
                media.state !== 'ACTIVE_VOICE' ||
                videoBusy ||
                !peerConnected ||
                !videoAllowed
              }
              testID="live-video-request"
            />
            {media.state === 'CONNECTED_GRACE' ? (
              <Text style={styles.callControlHint}>
                Video is available after the first 10 connected seconds.
              </Text>
            ) : null}
          </>
        ) : null}
        {media?.state === 'ACTIVE_VIDEO' ? (
          <>
            {Platform.OS === 'ios' ? (
              <Button
                title="Picture-in-picture"
                onPress={() => {
                  try {
                    startCallPictureInPicture();
                  } catch (cause) {
                    setError(messageFor(cause));
                  }
                }}
                disabled={
                  videoBusy || !videoReady || cameraMuted || remoteUid === null
                }
                testID="live-video-picture-in-picture"
              />
            ) : null}
            <Button
              title={videoBusy ? 'Switching…' : 'Return to voice'}
              onPress={() => void downgradeVideo()}
              disabled={videoBusy}
              testID="live-video-to-voice"
            />
          </>
        ) : null}
        <SwipeCallAction
          label={ending ? 'Ending…' : 'Swipe to end call'}
          destructive
          disabled={ending}
          onComplete={end}
          testID="live-call-end"
        />
        {role !== 'host' ? (
          <Button
            title="Report this call"
            variant="secondary"
            onPress={() => {
              router.push({
                pathname: appRoutes.callReport.path,
                params: { sessionId: active.sessionId },
              });
            }}
            testID="live-call-report"
          />
        ) : null}
      </View>
    );
  return (
    <CallScreen
      testID="live-active-voice-call-screen"
      background={<CallAtmosphere />}
      callTintColor={ui.color.background.app}
      controlsUnframed
      controlsTint="light"
      controlsOverlayColor="rgba(255,255,255,0.85)"
      controls={callControls}
    >
      <CallHeader
        title={media?.state === 'ACTIVE_VIDEO' ? 'Video call' : 'Voice call'}
        backLabel={active === null ? 'Go back' : 'Minimize call'}
        onBack={() => {
          if (active === null && router.canGoBack()) router.back();
          else
            router.replace(
              role === 'host'
                ? appRoutes.hostDashboard.path
                : appRoutes.customerHome.path,
            );
        }}
      />
      {active === null ? (
        <>
          {checking ? (
            <Card>
              <Skeleton lines={4} />
            </Card>
          ) : (
            <EmptyState
              title="No active call"
              message="Your current call has ended or is no longer available."
            />
          )}
          {error !== null ? <Text style={styles.error}>{error}</Text> : null}
          <Button
            title="Return home"
            onPress={() => {
              router.replace(
                role === 'host'
                  ? appRoutes.hostDashboard.path
                  : appRoutes.customerHome.path,
              );
            }}
          />
        </>
      ) : (
        <>
          <CallStatus
            title={active?.peerDisplayName ?? 'Connecting…'}
            avatarUrl={active?.peerAvatarUrl}
            compact={media?.state === 'ACTIVE_VIDEO'}
            message={
              ending
                ? 'Ending call…'
                : media?.state === 'RECONNECTING'
                  ? 'Reconnecting audio. Billing is paused during the recovery window.'
                  : peerConnected
                    ? (elapsed ?? 'Connected')
                    : connecting
                      ? 'Connecting audio…'
                      : 'Waiting for the other person to connect…'
            }
          />
          {fundedSeconds !== null ? (
            <Text style={[styles.body, styles.callInset, styles.callMeta]}>
              Funded time remaining: {String(fundedSeconds)}s
            </Text>
          ) : null}
          {media !== null ? (
            <Text style={[styles.body, styles.callInset, styles.callMeta]}>
              {media.state === 'ACTIVE_VIDEO' ? 'Video' : 'Voice'} rate: ₹
              {String(media.ratePerMinInr)}/min
            </Text>
          ) : null}
          {media?.state === 'VIDEO_SWITCH_PENDING' ? (
            <Card style={[styles.card, styles.callInset]} variant="strong">
              <Text style={styles.title}>Video request</Text>
              <Text style={styles.body}>
                {media.videoRequestedBy === active.userId
                  ? 'Waiting for the host to accept. Voice continues until then.'
                  : `The caller wants to switch to video at ₹${String(media.videoRatePerMinInr)}/min. ${media.videoRequestExpiresAt && now > 0 ? `Expires in ${String(Math.max(0, Math.ceil((Date.parse(media.videoRequestExpiresAt) - now) / 1000)))}s.` : ''}`}
              </Text>
              <View style={styles.row}>
                {media.videoRequestedBy !== active.userId ? (
                  <Button
                    title="Accept video"
                    icon={Video}
                    onPress={() => void answerVideo(true)}
                    disabled={videoBusy || !peerConnected || !videoAllowed}
                    testID="live-video-accept"
                  />
                ) : null}
                <Button
                  title={
                    media.videoRequestedBy === active.userId
                      ? 'Cancel request'
                      : 'Decline'
                  }
                  onPress={() => void answerVideo(false)}
                  disabled={videoBusy}
                  testID="live-video-decline"
                />
              </View>
            </Card>
          ) : null}
          {media?.state === 'ACTIVE_VIDEO' ? (
            <View style={styles.videoStage}>
              {remoteUid === null ? (
                <Text style={styles.videoHint}>Waiting for video…</Text>
              ) : (
                <RtcSurfaceView
                  canvas={{ uid: remoteUid }}
                  style={styles.remoteVideo}
                  testID="live-video-remote"
                />
              )}
              {!cameraMuted && foreground && videoReady ? (
                <RtcSurfaceView
                  canvas={{ uid: 0 }}
                  style={styles.localVideo}
                  zOrderMediaOverlay
                  testID="live-video-local"
                />
              ) : (
                <Text style={styles.videoHint}>
                  {cameraMuted ? 'Camera paused' : 'Connecting camera…'}
                </Text>
              )}
            </View>
          ) : null}
          {connecting ? (
            <ActivityIndicator color={ui.color.brand.primary} />
          ) : null}
          {error !== null ? <Text style={styles.error}>{error}</Text> : null}
          {error !== null && !connecting && !peerConnected && mediaReady ? (
            <Button
              title="Retry audio"
              onPress={() => void retryAudio()}
              testID="live-call-retry-audio"
            />
          ) : null}
        </>
      )}
    </CallScreen>
  );
}

export function LiveCallSummaryScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const authSessionId = useAuthStore((state) => state.sessionId);
  const params = useLocalSearchParams<{ sessionId?: string }>();
  const sessionId =
    single(params.sessionId) ??
    useLiveCallStore.getState().ended?.sessionId ??
    null;
  const role = useAuthStore((state) => state.role);
  const receipt = useQuery({
    enabled: sessionId !== null && authSessionId !== null,
    queryKey: ['voice-call-receipt', authSessionId, sessionId],
    queryFn: async ({ signal }) => {
      if (sessionId === null) throw new Error('A call ID is required.');
      const result = await getVoiceCallReceipt(sessionId, signal);
      if (useAuthStore.getState().sessionId !== authSessionId)
        throw new Error('Your account changed. Reopen the call receipt.');
      return result;
    },
    retry: 2,
  });
  const completed = receipt.data?.state === 'ENDED';
  useEffect(() => {
    if (!completed || role !== 'host' || authSessionId === null) return;
    void queryClient.invalidateQueries({ queryKey: ['host', authSessionId] });
    void queryClient.invalidateQueries({
      queryKey: ['live-host-dashboard', authSessionId],
    });
  }, [completed, role, authSessionId, sessionId, queryClient]);
  return (
    <ScrollScreen testID="live-call-summary-screen">
      <Text accessibilityRole="header" style={styles.heading}>
        Call summary
      </Text>
      {sessionId === null ? (
        <EmptyState
          title="Call unavailable"
          message="No completed call was selected."
        />
      ) : null}
      {receipt.isPending && sessionId !== null ? (
        <Card>
          <Skeleton lines={6} />
        </Card>
      ) : null}
      {receipt.isError ? (
        <ErrorState
          title="Could not load receipt"
          message="Your call record is safe. Try loading it again."
          onRetry={() => void receipt.refetch()}
        />
      ) : null}
      {receipt.data !== undefined ? (
        <Card style={styles.card} variant="strong">
          <Text style={styles.title}>
            {receipt.data.peerDisplayName ?? 'Voice call'}
          </Text>
          <Text style={styles.body}>
            Status: {receipt.data.state.toLowerCase()}
          </Text>
          <Text style={styles.body}>
            Voice duration: {receipt.data.receipt.voiceMinutesFormatted}
          </Text>
          <Text style={styles.body}>
            {role === 'host' ? 'Earned' : 'Charged'}:{' '}
            {money(
              receipt.data.amountPaise ??
                Math.round(receipt.data.chargedInr * 100),
            )}
          </Text>
          {receipt.data.isRefunded ? (
            <Text style={styles.body}>Refunded</Text>
          ) : null}
          {role === 'host' &&
          receipt.data.state === 'ENDED' &&
          !receipt.data.isRefunded &&
          receipt.data.hostBonusPaise !== undefined &&
          receipt.data.amountPaise !== undefined &&
          receipt.data.hostBonusPaise <= receipt.data.amountPaise ? (
            <EarnedBonusCelebration
              key={sessionId}
              bonusPaise={receipt.data.hostBonusPaise}
            />
          ) : null}
        </Card>
      ) : null}
      {role !== 'host' &&
      receipt.data?.state === 'ENDED' &&
      sessionId !== null ? (
        <LiveFeedbackCard
          sessionId={sessionId}
          onSupport={(issue) => {
            router.push({
              pathname: appRoutes.customerSupport.path,
              params: { callId: sessionId, ...(issue ? { issue } : {}) },
            });
          }}
        />
      ) : null}
      {role !== 'host' && receipt.data !== undefined && sessionId !== null ? (
        <Button
          title="Report this call"
          variant="secondary"
          onPress={() => {
            router.push({
              pathname: appRoutes.callReport.path,
              params: { sessionId },
            });
          }}
          testID="live-summary-report"
        />
      ) : null}
      <Button
        title={role === 'host' ? 'Host dashboard' : 'Return home'}
        onPress={() => {
          router.replace(
            role === 'host'
              ? appRoutes.hostDashboard.path
              : appRoutes.customerHome.path,
          );
        }}
        testID="live-summary-home"
      />
      {role !== 'host' && sessionId !== null ? (
        <Button
          title="View in Recents"
          onPress={() => {
            router.push({
              pathname: appRoutes.customerCallDetail.path,
              params: { callId: sessionId },
            });
          }}
          testID="live-summary-recents"
        />
      ) : null}
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  callAtmosphere: { ...StyleSheet.absoluteFill },
  callHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 20,
    marginTop: 12,
  },
  callBack: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ui.color.background.elevated,
  },
  callHeaderTitle: {
    color: ui.color.text.inverse,
    fontSize: 20,
    fontWeight: '700',
  },
  callControls: { gap: 10 },
  callControlHint: {
    color: ui.color.text.inverse,
    fontSize: 13,
    textAlign: 'center',
  },
  callInset: { marginHorizontal: 20 },
  callOnDark: { color: ui.color.text.inverse, marginTop: 16 },
  callMeta: {
    alignSelf: 'flex-start',
    backgroundColor: ui.color.text.inverse,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  callControlRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  callAvatarRing: {
    alignItems: 'center',
    backgroundColor: ui.color.background.elevated,
    borderColor: ui.color.text.inverse,
    borderRadius: 76,
    borderWidth: 1,
    height: 144,
    justifyContent: 'center',
    width: 144,
  },
  callAvatarPulse: {
    position: 'absolute',
    width: 164,
    height: 164,
    borderRadius: 82,
    borderWidth: 2,
    borderColor: ui.color.text.inverse,
  },
  callAvatarHalo: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 164,
    height: 164,
    borderRadius: 82,
    borderWidth: 1,
    borderColor: ui.color.background.elevated,
  },
  callEyebrow: {
    color: ui.color.text.inverse,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2,
    marginTop: 24,
  },
  callHero: {
    alignItems: 'center',
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 36,
  },
  callHeroCompact: { flexGrow: 0, paddingVertical: 8 },
  callHeroMessage: {
    color: ui.color.text.inverse,
    fontSize: 16,
    lineHeight: 24,
    flexShrink: 1,
    textAlign: 'center',
  },
  callStatusPill: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 24,
    backgroundColor: ui.color.brand.primaryPressed,
  },
  callStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: ui.color.text.inverse,
  },
  callHeroTitle: {
    color: ui.color.text.inverse,
    fontSize: 26,
    fontWeight: '700',
    marginTop: 8,
    textAlign: 'center',
  },
  callHeroTitleCompact: { marginTop: 0 },
  body: {
    color: ui.color.text.secondary,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 8,
  },
  card: { marginBottom: 18, padding: 20 },
  error: { color: ui.color.status.error, fontSize: 15, marginBottom: 16 },
  heading: {
    color: ui.color.text.primary,
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 20,
  },
  row: { flexDirection: 'row', gap: 12, marginBottom: 18 },
  title: { color: ui.color.text.primary, fontSize: 23, fontWeight: '700' },
  videoStage: {
    backgroundColor: '#14121b',
    borderRadius: 20,
    height: 360,
    marginBottom: 18,
    overflow: 'hidden',
  },
  remoteVideo: { height: '100%', width: '100%' },
  localVideo: {
    borderColor: '#fff',
    borderRadius: 12,
    borderWidth: 2,
    bottom: 12,
    height: 120,
    overflow: 'hidden',
    position: 'absolute',
    right: 12,
    width: 90,
  },
  videoHint: { color: '#fff', padding: 16 },
});
