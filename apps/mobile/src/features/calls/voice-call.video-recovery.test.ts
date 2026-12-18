import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActiveCall, CallMediaState } from './voice-call.api';

const api = vi.hoisted(() => ({
  state: vi.fn(),
  respond: vi.fn(),
  downgrade: vi.fn(),
}));
vi.mock('./voice-call.api', () => ({
  getVoiceMediaState: api.state,
  respondCallVideo: api.respond,
  returnCallToVoice: api.downgrade,
}));
import { useLiveCallStore } from './voice-call.state';
import { settleSuspendedCallVideo } from './voice-call.video-recovery';

const sessionId = '9c7e3f01-7b37-41a7-b290-6cbb5d7d4755';
const now = '2026-11-24T12:00:00.000Z';
const call: ActiveCall = {
  acceptedAt: now,
  appId: 'synthetic-app',
  channelName: 'synthetic-channel',
  peerDisplayName: 'Peer',
  peerId: 'host',
  requestedAt: now,
  ringDurationSeconds: 30,
  sessionId,
  state: 'ACTIVE_VIDEO',
  token: 'synthetic-token',
  userId: 'caller',
};
const video: CallMediaState = {
  billingPaused: false,
  endReason: null,
  fundedUntilAt: null,
  ratePerMinInr: 10,
  videoRatePerMinInr: 10,
  reconnectDeadlineAt: null,
  reconnectId: null,
  revision: 2,
  serverNow: now,
  sessionId,
  state: 'ACTIVE_VIDEO',
  videoRequestExpiresAt: null,
  videoRequestedBy: null,
};
const voice: CallMediaState = {
  ...video,
  ratePerMinInr: 5,
  revision: 3,
  state: 'ACTIVE_VOICE',
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe('call-owned video recovery', () => {
  it.each(['ACTIVE_VIDEO', 'VIDEO_SWITCH_PENDING', 'RECONNECTING'] as const)(
    'does not claim voice recovery when confirmation still reports %s',
    async (state) => {
      const original = new Error('Synthetic mutation failure');
      api.downgrade.mockRejectedValueOnce(original);
      api.state
        .mockResolvedValueOnce(video)
        .mockResolvedValueOnce({ ...video, state });
      await expect(settleSuspendedCallVideo(call)).rejects.toBe(original);
      expect(api.state).toHaveBeenCalledTimes(2);
      expect(api.downgrade).toHaveBeenCalledOnce();
      expect(api.respond).not.toHaveBeenCalled();
      expect(useLiveCallStore.getState().videoSuspended).toBe(true);
    },
  );

  it.each(['ENDED', 'REJECTED', 'MISSED', 'FAILED'] as const)(
    'recognizes confirmed terminal state %s after an ambiguous mutation',
    async (state) => {
      api.state
        .mockResolvedValueOnce(video)
        .mockResolvedValueOnce({ ...voice, state });
      api.downgrade.mockRejectedValueOnce(new Error('Synthetic lost reply'));
      expect((await settleSuspendedCallVideo(call))?.state).toBe(state);
      expect(api.downgrade).toHaveBeenCalledOnce();
    },
  );

  it('preserves the mutation error when its confirmation read also fails', async () => {
    const original = new Error('Synthetic lost mutation response');
    api.state
      .mockResolvedValueOnce(video)
      .mockRejectedValueOnce(new Error('Synthetic confirmation failure'));
    api.downgrade.mockRejectedValueOnce(original);
    await expect(settleSuspendedCallVideo(call)).rejects.toBe(original);
    expect(api.state).toHaveBeenCalledTimes(2);
    expect(useLiveCallStore.getState().videoRecoveryPending).toBe(false);
  });

  it('ignores a confirmation read after its call generation is replaced', async () => {
    const pending = deferred<CallMediaState>();
    api.state.mockResolvedValueOnce(video).mockReturnValueOnce(pending.promise);
    api.downgrade.mockRejectedValueOnce(new Error('Synthetic lost reply'));
    const work = settleSuspendedCallVideo(call);
    await vi.waitFor(() => {
      expect(api.state).toHaveBeenCalledTimes(2);
    });
    useLiveCallStore.getState().reset();
    useLiveCallStore.getState().setActive(call);
    useLiveCallStore.getState().setMedia(video);
    pending.resolve(voice);
    expect(await work).toBeNull();
    expect(useLiveCallStore.getState().media).toBe(video);
  });
  it.each(['downgrade', 'decline'])(
    'confirms voice after a committed %s response is lost',
    async (action) => {
      api.state
        .mockResolvedValueOnce(
          action === 'downgrade'
            ? video
            : {
                ...video,
                state: 'VIDEO_SWITCH_PENDING',
                videoRequestId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
              },
        )
        .mockResolvedValueOnce(voice);
      (action === 'downgrade'
        ? api.downgrade
        : api.respond
      ).mockRejectedValueOnce(new Error('Synthetic lost response'));
      await expect(settleSuspendedCallVideo(call)).resolves.toEqual(voice);
      expect(api.state).toHaveBeenCalledTimes(2);
      expect(
        api.downgrade.mock.calls.length + api.respond.mock.calls.length,
      ).toBe(1);
      expect(useLiveCallStore.getState()).toMatchObject({
        media: voice,
        videoSuspended: true,
        videoRecoveryPending: false,
      });
    },
  );

  beforeEach(() => {
    useLiveCallStore.getState().reset();
    useLiveCallStore.getState().setActive(call);
    useLiveCallStore.getState().setMedia(video);
    useLiveCallStore.getState().setVideoControls({ videoSuspended: true });
    api.state.mockReset().mockResolvedValue(video);
    api.respond.mockReset().mockResolvedValue(voice);
    api.downgrade.mockReset().mockResolvedValue(voice);
  });

  it('coalesces recovery from screen exit, focus and signaling without clearing suspension', async () => {
    const pending = deferred<CallMediaState>();
    api.state.mockReturnValueOnce(pending.promise);
    const first = settleSuspendedCallVideo(call);
    const second = settleSuspendedCallVideo(call);
    expect(first).toBe(second);
    expect(api.state).toHaveBeenCalledOnce();
    expect(useLiveCallStore.getState().videoRecoveryPending).toBe(true);
    pending.resolve(video);
    expect(await first).toEqual(voice);
    expect(api.downgrade).toHaveBeenCalledExactlyOnceWith(sessionId);
    expect(useLiveCallStore.getState()).toMatchObject({
      media: voice,
      videoSuspended: true,
      videoRecoveryPending: false,
    });
  });

  it('declines only the currently returned pending request proof', async () => {
    const pending = {
      ...video,
      state: 'VIDEO_SWITCH_PENDING',
      videoRequestId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
    };
    api.state.mockResolvedValue(pending);
    await settleSuspendedCallVideo(call);
    expect(api.respond).toHaveBeenCalledExactlyOnceWith(
      sessionId,
      false,
      pending.videoRequestId,
    );
    expect(api.downgrade).not.toHaveBeenCalled();
  });

  it.each(['ACTIVE_VOICE', 'RECONNECTING', 'ENDED'] as const)(
    'does not send a video mutation for %s',
    async (state) => {
      const result = { ...voice, state };
      api.state.mockResolvedValue(result);
      expect(await settleSuspendedCallVideo(call)).toEqual(result);
      expect(api.respond).not.toHaveBeenCalled();
      expect(api.downgrade).not.toHaveBeenCalled();
    },
  );

  it.each(['read', 'mutation'])(
    'keeps suspension after a failed %s and permits a later retry',
    async (stage) => {
      (stage === 'read' ? api.state : api.downgrade).mockRejectedValueOnce(
        new Error('Synthetic recovery failure'),
      );
      await expect(settleSuspendedCallVideo(call)).rejects.toThrow(
        'Synthetic recovery failure',
      );
      expect(useLiveCallStore.getState()).toMatchObject({
        videoSuspended: true,
        videoRecoveryPending: false,
      });
      expect(await settleSuspendedCallVideo(call)).toEqual(voice);
    },
  );

  it.each(['call', 'participant', 'restore'])(
    'aborts an older read and ignores its later result after %s changes',
    async (change) => {
      const pending = deferred<CallMediaState>();
      api.state.mockReturnValueOnce(pending.promise);
      const work = settleSuspendedCallVideo(call);
      if (change === 'restore') useLiveCallStore.getState().reset();
      const next = {
        ...call,
        ...(change === 'call'
          ? { sessionId: 'e80a06c6-b7b0-4e94-ae64-e5eafdfb9f74' }
          : {}),
        ...(change === 'participant' ? { userId: 'host' } : {}),
      };
      useLiveCallStore.getState().setActive(next);
      const currentMedia = { ...voice, sessionId: next.sessionId };
      useLiveCallStore.getState().setMedia(currentMedia);
      expect((api.state.mock.calls[0]?.[1] as AbortSignal).aborted).toBe(true);
      pending.resolve(video);
      expect(await work).toBeNull();
      expect(api.downgrade).not.toHaveBeenCalled();
      expect(api.respond).not.toHaveBeenCalled();
      expect(useLiveCallStore.getState().media).toBe(currentMedia);
      expect(useLiveCallStore.getState().videoRecoveryPending).toBe(false);
    },
  );

  it('does not let an old mutation clear a newer call recovery task', async () => {
    const oldMutation = deferred<CallMediaState>();
    api.downgrade.mockReturnValueOnce(oldMutation.promise);
    const previous = settleSuspendedCallVideo(call);
    await vi.waitFor(() => {
      expect(api.downgrade).toHaveBeenCalledOnce();
    });
    useLiveCallStore.getState().reset();
    useLiveCallStore.getState().setActive(call);
    useLiveCallStore.getState().setVideoControls({ videoSuspended: true });
    const newRead = deferred<CallMediaState>();
    api.state.mockReturnValueOnce(newRead.promise);
    const current = settleSuspendedCallVideo(call);
    oldMutation.resolve(voice);
    expect(await previous).toBeNull();
    expect(useLiveCallStore.getState().videoRecoveryPending).toBe(true);
    expect(settleSuspendedCallVideo(call)).toBe(current);
    newRead.resolve(video);
    expect(await current).toEqual(voice);
    expect(useLiveCallStore.getState().videoRecoveryPending).toBe(false);
  });

  it('does not start recovery for an inactive participant', async () => {
    useLiveCallStore.getState().reset();
    expect(await settleSuspendedCallVideo(call)).toBeNull();
    expect(api.state).not.toHaveBeenCalled();
    expect(api.downgrade).not.toHaveBeenCalled();
  });
});
