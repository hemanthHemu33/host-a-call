import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestMock = vi.hoisted(() => vi.fn());

vi.mock('@/features/auth/samvad-auth.api', () => ({
  requestSamvadApi: requestMock,
  SamvadApiError: class SamvadApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  },
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  withSamvadTokenRefresh: async (
    operation: (token: string) => Promise<unknown>,
  ) => ({
    result: await operation('access-token'),
  }),
}));

import {
  getActiveCall,
  getLiveHostDashboard,
  getLiveHostLeaderboard,
  getVoiceCallReceipt,
  initiateVoiceCall,
  normalizeHostDashboardError,
  reportVoiceMediaConnection,
  requestCallVideo,
  respondCallVideo,
  returnCallToVoice,
  setLiveHostPresence,
} from './voice-call.api';
import { SamvadApiError } from '@/features/auth/samvad-auth.api';

const sessionId = '9c7e3f01-7b37-41a7-b290-6cbb5d7d4755';
const now = '2026-11-12T09:00:00.000Z';

describe('live voice API contracts', () => {
  beforeEach(() => requestMock.mockReset());

  it.each([undefined, null, '', 'not-a-proof'])(
    'does not send video consent without a valid request proof: %s',
    async (proof) => {
      await expect(respondCallVideo(sessionId, true, proof)).rejects.toThrow(
        'video request changed',
      );
      expect(requestMock).not.toHaveBeenCalled();
    },
  );

  it('rejects a pending request response from a backend that omitted the request proof', async () => {
    requestMock.mockResolvedValue({
      billingPaused: false,
      endReason: null,
      fundedUntilAt: now,
      revision: 1,
      ratePerMinInr: 5,
      videoRatePerMinInr: 10,
      reconnectDeadlineAt: null,
      reconnectId: null,
      serverNow: now,
      sessionId,
      state: 'VIDEO_SWITCH_PENDING',
      videoRequestExpiresAt: now,
      videoRequestedBy: 'caller-id',
    });
    await expect(requestCallVideo(sessionId)).rejects.toThrow(
      'unreadable response',
    );
  });

  it('accepts the backend active-call response and keeps RTC credentials scoped to the caller', async () => {
    requestMock.mockResolvedValue({
      acceptedAt: now,
      appId: 'agora-app',
      channelName: 'private-channel',
      peerDisplayName: 'Host',
      peerLanguage: 'Hindi',
      voiceRatePaise: 500,
      peerId: 'host-id',
      requestedAt: now,
      ringDurationSeconds: 0,
      sessionId,
      state: 'CONNECTING',
      token: 'signed-rtc-token',
      userId: 'caller-id',
    });
    await expect(getActiveCall()).resolves.toMatchObject({
      token: 'signed-rtc-token',
      userId: 'caller-id',
      peerLanguage: 'Hindi',
      voiceRatePaise: 500,
    });
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'access-token',
        cache: 'no-store',
        method: 'GET',
        path: 'calls/active',
      }),
    );
  });

  it('rejects a successful HTTP response with a malformed call payload', async () => {
    requestMock.mockResolvedValue({ sessionId, state: 'CONNECTING' });
    await expect(getActiveCall()).rejects.toThrow();
  });

  it('sends initiation and host presence with authenticated request bodies', async () => {
    requestMock
      .mockResolvedValueOnce({
        agoraChannelName: 'private-channel',
        ringDurationSeconds: 30,
        sessionId,
        state: 'RINGING',
      })
      .mockResolvedValueOnce({
        isOnline: true,
        presence: 'ONLINE',
        userId: 'host-id',
      });
    await initiateVoiceCall('host-id');
    await setLiveHostPresence(true);
    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        method: 'POST',
        path: 'calls/initiate',
        body: { hostId: 'host-id' },
      }),
    );
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        method: 'POST',
        path: 'hosts/presence',
        body: { isOnline: true },
      }),
    );
  });

  it('accepts actual dashboard and leaderboard earnings without estimating from call rates', async () => {
    requestMock
      .mockResolvedValueOnce({
        host: {
          id: 'profile-1',
          displayName: 'Host',
          avatarUrl: '',
          currentLevel: 'PRO',
          presence: 'ONLINE',
          status: 'APPROVED',
        },
        today: { callsCompleted: 2, earningsPaise: 650 },
        wallet: {
          lifetimeEarnedPaise: 1420,
          pendingBalancePaise: 200,
          settledBalancePaise: 1220,
        },
      })
      .mockResolvedValueOnce({
        currentHost: {
          id: 'profile-1',
          displayName: 'Host',
          avatarUrl: '',
          language: 'Hindi',
          level: 'PRO',
          earningsPaise: 1420,
          callsCompleted: 4,
          position: 1,
        },
        items: [
          {
            id: 'profile-1',
            displayName: 'Host',
            avatarUrl: '',
            language: 'Hindi',
            level: 'PRO',
            earningsPaise: 1420,
            callsCompleted: 4,
            position: 1,
          },
        ],
      });

    await expect(getLiveHostDashboard()).resolves.toMatchObject({
      wallet: { lifetimeEarnedPaise: 1420 },
    });
    await expect(getLiveHostLeaderboard()).resolves.toMatchObject({
      items: [{ earningsPaise: 1420 }],
    });
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ method: 'GET', path: 'hosts/leaderboard' }),
    );
  });

  it('accepts the older local dashboard response with the level nested outside host', async () => {
    requestMock.mockResolvedValue({
      host: {
        id: 'profile-1',
        displayName: 'Host',
        presence: 'OFFLINE',
        status: 'APPROVED',
      },
      level: { currentLevel: 'STARTER' },
      today: { callsCompleted: 0, earningsPaise: 0 },
      wallet: {
        lifetimeEarnedPaise: 0,
        pendingBalancePaise: 0,
        settledBalancePaise: 0,
      },
    });

    await expect(getLiveHostDashboard()).resolves.toMatchObject({
      host: { currentLevel: 'STARTER', displayName: 'Host' },
      today: { earningsPaise: 0 },
    });
  });

  it('rejects a dashboard without any valid host level using a readable error', async () => {
    requestMock.mockResolvedValue({
      host: {
        id: 'profile-1',
        displayName: 'Host',
        presence: 'OFFLINE',
        status: 'APPROVED',
      },
      today: { callsCompleted: 0, earningsPaise: 0 },
      wallet: {
        lifetimeEarnedPaise: 0,
        pendingBalancePaise: 0,
        settledBalancePaise: 0,
      },
    });

    await expect(getLiveHostDashboard()).rejects.toThrow('unreadable response');
  });

  it('rejects a malformed leaderboard payload even if HTTP succeeds', async () => {
    requestMock.mockResolvedValue({
      items: [{ id: 'profile-1', earningsPaise: '1420' }],
    });
    await expect(getLiveHostLeaderboard()).rejects.toThrow(
      'unreadable response',
    );
  });

  it('shows a readable dashboard error when the API cannot be reached', () => {
    const error = normalizeHostDashboardError(
      new TypeError('fetch failed: java.net.ConnectException'),
      'hosts/dashboard',
    );
    expect(error.message).toBe(
      'Could not reach the service. Check your connection and retry.',
    );
  });

  it('shows a readable leaderboard error when an older API has no route', () => {
    const error = normalizeHostDashboardError(
      new SamvadApiError('Cannot GET /api/v1/hosts/leaderboard', 404),
      'hosts/leaderboard',
    );
    expect(error.message).toBe(
      'Leaderboard is temporarily unavailable. Please try again later.',
    );
  });

  it('parses a terminal receipt and a media reconnect response', async () => {
    requestMock
      .mockResolvedValueOnce({
        amountKind: 'CALLER_CHARGE',
        amountPaise: 500,
        chargedInr: 5,
        endReason: 'Hangup',
        hostEarnedInr: 2,
        isRefunded: false,
        peerDisplayName: 'Host',
        receipt: {
          totalChargeInr: 5,
          videoMinutesFormatted: '0m 0s',
          videoRate: '₹10/min',
          voiceMinutesFormatted: '1m 0s',
          voiceRate: '₹5/min',
        },
        sessionId,
        state: 'ENDED',
        videoSeconds: 0,
        voiceSeconds: 60,
      })
      .mockResolvedValueOnce({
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
      });
    await expect(getVoiceCallReceipt(sessionId)).resolves.toMatchObject({
      amountPaise: 500,
      state: 'ENDED',
    });
    await expect(
      reportVoiceMediaConnection(sessionId, false),
    ).resolves.toMatchObject({ billingPaused: true });
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        method: 'POST',
        path: `calls/${sessionId}/media-connection`,
        body: { connected: false },
      }),
    );
  });

  it('uses the authenticated video request, consent, and downgrade routes', async () => {
    const state = {
      billingPaused: false,
      endReason: null,
      fundedUntilAt: now,
      revision: 1,
      ratePerMinInr: 5,
      videoRatePerMinInr: 10,
      reconnectDeadlineAt: null,
      reconnectId: null,
      serverNow: now,
      sessionId,
      state: 'VIDEO_SWITCH_PENDING',
      videoRequestExpiresAt: now,
      videoRequestedBy: 'caller-id',
      videoRequestId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
    };
    requestMock.mockResolvedValue(state);
    await requestCallVideo(sessionId);
    await respondCallVideo(sessionId, true, state.videoRequestId);
    await returnCallToVoice(sessionId);
    expect(requestMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        method: 'POST',
        path: `calls/${sessionId}/video/request`,
      }),
    );
    expect(requestMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        method: 'POST',
        path: `calls/${sessionId}/video/respond`,
        body: { accept: true, videoRequestId: state.videoRequestId },
      }),
    );
    expect(requestMock).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        method: 'POST',
        path: `calls/${sessionId}/video/to-voice`,
      }),
    );
  });
});
