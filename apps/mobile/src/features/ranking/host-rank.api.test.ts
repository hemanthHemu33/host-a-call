import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestMock = vi.hoisted(() => vi.fn());
vi.mock('@/features/auth/samvad-auth.api', () => ({
  requestSamvadApi: requestMock,
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  withSamvadTokenRefresh: async (
    operation: (token: string) => Promise<unknown>,
  ) => ({
    result: await operation('host-token'),
  }),
}));

import { getHostRank, getHostRankEvent } from './host-rank.api';

describe('host rank API', () => {
  beforeEach(() => requestMock.mockReset());

  it('rejects a different event returned by a successful detail request', async () => {
    requestMock.mockResolvedValue({
      id: '507f1f77bcf86cd799439012',
      previousLevel: 'STARTER',
      newLevel: 'ACTIVE',
      direction: 'INCREASED',
      trigger: 'CALL',
      qualifyingMinutes: 500,
      ratedCallsCount: 10,
      rolling90DayRating: 4,
      createdAtIso: '2026-11-19T00:00:00.000Z',
    });
    await expect(
      getHostRankEvent('507f1f77bcf86cd799439011'),
    ).rejects.toThrow();
  });

  it('accepts equivalent uppercase event identity and requests its canonical path', async () => {
    const id = 'abcdef1234567890abcdef12';
    requestMock.mockResolvedValue({
      id,
      previousLevel: 'PRO',
      newLevel: 'ACTIVE',
      direction: 'DECREASED',
      trigger: 'RATING_EXPIRY',
      qualifyingMinutes: 2000,
      ratedCallsCount: 31,
      rolling90DayRating: null,
      createdAtIso: '2026-11-19T00:00:00.000Z',
    });
    await expect(getHostRankEvent(id.toUpperCase())).resolves.toMatchObject({
      id,
    });
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: `hosts/rank-events/${id}` }),
    );
  });

  it.each([
    { previousLevel: 'ACTIVE', newLevel: 'ACTIVE', direction: 'INCREASED' },
    { previousLevel: 'PRO', newLevel: 'ACTIVE', direction: 'INCREASED' },
  ])(
    'rejects contradictory saved transition $previousLevel to $newLevel',
    async (transition) => {
      const id = '507f1f77bcf86cd799439011';
      requestMock.mockResolvedValue({
        id,
        ...transition,
        trigger: 'CALL',
        qualifyingMinutes: 500,
        ratedCallsCount: 10,
        rolling90DayRating: 4,
        createdAtIso: '2026-11-19T00:00:00.000Z',
      });
      await expect(getHostRankEvent(id)).rejects.toThrow();
    },
  );

  it('rejects duplicate level rules instead of rendering fabricated completeness', async () => {
    requestMock.mockResolvedValue({
      progress: {
        currentLevel: 'STARTER',
        basePayoutPercent: 40,
        voiceEarningPerMinInr: 2,
        videoEarningPerMinInr: 4,
        lifetimeQualifyingMinutes: 0,
        rollingRating: null,
        ratingCount: 0,
        nextLevel: null,
      },
      rules: Array.from({ length: 5 }, () => ({
        level: 'STARTER',
        requiredMinutes: 0,
        requiredRating: 0,
        requiredRatedCalls: 0,
        basePayoutPercent: 40,
      })),
    });
    await expect(getHostRank()).rejects.toThrow();
  });

  it('reads the authenticated rank and configured level rules', async () => {
    requestMock.mockResolvedValue({
      progress: {
        currentLevel: 'ACTIVE',
        basePayoutPercent: 42,
        voiceEarningPerMinInr: 2.1,
        videoEarningPerMinInr: 4.2,
        lifetimeQualifyingMinutes: 600,
        rollingRating: 4.1,
        ratingCount: 12,
        nextLevel: {
          level: 'PRO',
          requiredMinutes: 1500,
          requiredRating: 4.2,
          requiredRatedCalls: 30,
          minutesRemaining: 900,
        },
      },
      rules: ['STARTER', 'ACTIVE', 'PRO', 'EXPERT', 'ELITE'].map((level) => ({
        level,
        requiredMinutes: 0,
        requiredRating: 0,
        requiredRatedCalls: 0,
        basePayoutPercent: 40,
      })),
    });
    await expect(getHostRank()).resolves.toMatchObject({
      progress: { currentLevel: 'ACTIVE' },
    });
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'host-token',
        method: 'GET',
        path: 'hosts/rank',
        cache: 'no-store',
      }),
    );
  });

  it('rejects malformed rank data instead of showing fabricated progress', async () => {
    requestMock.mockResolvedValue({
      progress: { currentLevel: 'UNKNOWN' },
      rules: [],
    });
    await expect(getHostRank()).rejects.toThrow('unreadable rank');
  });

  it.each(['RATING_EXPIRY', 'METRICS_RECONCILIATION'])(
    'loads an owned %s event with its saved transition snapshot',
    async (trigger) => {
      const eventId = '507f1f77bcf86cd799439011';
      requestMock.mockResolvedValue({
        id: eventId,
        previousLevel: 'PRO',
        newLevel: 'ACTIVE',
        direction: 'DECREASED',
        trigger,
        qualifyingMinutes: 2000,
        ratedCallsCount: 40,
        rolling90DayRating: 4.1,
        createdAtIso: '2026-11-19T00:00:00.000Z',
      });
      await expect(getHostRankEvent(eventId)).resolves.toMatchObject({
        newLevel: 'ACTIVE',
      });
      expect(requestMock).toHaveBeenCalledWith(
        expect.objectContaining({
          accessToken: 'host-token',
          path: `hosts/rank-events/${eventId}`,
        }),
      );
    },
  );

  it('rejects invalid event IDs before making a request', async () => {
    await expect(getHostRankEvent('bad-id')).rejects.toThrow('unavailable');
    expect(requestMock).not.toHaveBeenCalled();
  });
});
