import {
  getVoiceMediaState,
  respondCallVideo,
  returnCallToVoice,
  type ActiveCall,
  type CallMediaState,
} from './voice-call.api';
import { captureLiveCallScope, useLiveCallStore } from './voice-call.state';

let inFlight: {
  generation: number;
  promise: Promise<CallMediaState | null>;
} | null = null;

export const settleSuspendedCallVideo = (
  call: ActiveCall,
): Promise<CallMediaState | null> => {
  const isCurrent = captureLiveCallScope(call);
  if (!isCurrent()) return Promise.resolve(null);
  const generation = useLiveCallStore.getState().generation;
  if (inFlight?.generation === generation) return inFlight.promise;
  const controller = new AbortController();
  const unsubscribe = useLiveCallStore.subscribe(() => {
    if (!isCurrent()) controller.abort();
  });
  useLiveCallStore.getState().setVideoControls({ videoRecoveryPending: true });
  const recover = async () => {
    const current = await getVoiceMediaState(call.sessionId, controller.signal);
    if (!isCurrent()) return null;
    let next = current;
    if (
      current.state === 'ACTIVE_VIDEO' ||
      current.state === 'VIDEO_SWITCH_PENDING'
    ) {
      try {
        next =
          current.state === 'ACTIVE_VIDEO'
            ? await returnCallToVoice(call.sessionId)
            : await respondCallVideo(
                call.sessionId,
                false,
                current.videoRequestId,
              );
      } catch (cause) {
        if (!isCurrent()) return null;
        const confirmed = await getVoiceMediaState(
          call.sessionId,
          controller.signal,
        ).catch(() => null);
        if (!isCurrent()) return null;
        if (
          confirmed === null ||
          !['ACTIVE_VOICE', 'ENDED', 'REJECTED', 'MISSED', 'FAILED'].includes(
            confirmed.state,
          )
        )
          throw cause;
        next = confirmed;
      }
    }
    if (!isCurrent()) return null;
    useLiveCallStore.getState().setMedia(next);
    return next;
  };
  const promise = recover().finally(() => {
    unsubscribe();
    if (isCurrent())
      useLiveCallStore
        .getState()
        .setVideoControls({ videoRecoveryPending: false });
    if (inFlight?.generation === generation) inFlight = null;
  });
  inFlight = { generation, promise };
  return promise;
};
