import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDeviceSessions, revokeDeviceSession } from './device-sessions.api';
import {
  clearSamvadTokens,
  getSamvadSessionVersion,
  loadSamvadTokens,
  saveSamvadTokens,
  subscribeSamvadSessionInvalidation,
} from './samvad-session.storage';

const id = 'e8108219-55ad-4686-8eb9-220aa468024e';
const record = {
  id,
  current: true,
  deviceName: 'Synthetic Android',
  platform: 'android',
  createdAt: '2026-11-20T00:00:00.000Z',
  lastSeenAt: '2026-11-20T01:00:00.000Z',
};
const tokens = {
  accessToken: 'synthetic-access',
  refreshToken: 'synthetic-refresh',
  tokenType: 'Bearer' as const,
};
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe('device-session API boundary', () => {
  beforeEach(async () => {
    await clearSamvadTokens();
    await saveSamvadTokens(tokens);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('fetches current server metadata with no-store and strips unexpected fields', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      response({
        sessions: [{ ...record, refreshTokenHash: 'must-not-render' }],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await getDeviceSessions()).toEqual([record]);
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(/auth\/sessions$/);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'GET',
      cache: 'no-store',
      headers: { Authorization: 'Bearer synthetic-access' },
    });
  });

  it.each([
    { ...record, current: false },
    { ...record, id: 'foreign/path' },
    { ...record, lastSeenAt: 'bad-date' },
    { ...record, platform: 'invented' },
  ])('rejects malformed current-session records %j', async (invalid) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(response({ sessions: [invalid] })),
    );
    await expect(getDeviceSessions()).rejects.toThrow();
  });

  it.each([id, 'all'])(
    'revokes %s and invalidates the owning local session only after a validated response',
    async (target) => {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
        response({
          success: true,
          currentSessionRevoked: true,
          callSettlementPending: true,
        }),
      );
      vi.stubGlobal('fetch', fetchMock);
      const listener = vi.fn();
      const stop = subscribeSamvadSessionInvalidation(listener);
      await expect(revokeDeviceSession(target)).resolves.toMatchObject({
        callSettlementPending: true,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0]?.[1]?.method).toBe(
        target === 'all' ? 'POST' : 'DELETE',
      );
      expect(await loadSamvadTokens()).toBeNull();
      expect(listener).toHaveBeenCalledTimes(1);
      stop();
    },
  );

  it('rejects an old confirmation after a newer sign-in without sending a request', async () => {
    const version = getSamvadSessionVersion();
    const newer = {
      ...tokens,
      accessToken: 'newer-access',
      refreshToken: 'newer-refresh',
    };
    await saveSamvadTokens(newer);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(revokeDeviceSession('all', version)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await loadSamvadTokens()).toEqual(newer);
  });

  it.each([404, 503])(
    'preserves retryable local authorization after HTTP %s',
    async (status) => {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(response({ message: 'Synthetic failure' }, status));
      vi.stubGlobal('fetch', fetchMock);
      await expect(revokeDeviceSession(id)).rejects.toMatchObject({ status });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(await loadSamvadTokens()).toEqual(tokens);
    },
  );

  it('does not assume malformed success revoked the session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(response({ success: true })),
    );
    await expect(revokeDeviceSession(id)).rejects.toThrow();
    expect(await loadSamvadTokens()).toEqual(tokens);
  });

  it('bounds a hung request and does not retry a destructive action automatically', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => {
              reject(new DOMException('Aborted', 'AbortError'));
            },
            { once: true },
          );
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const request = revokeDeviceSession('all');
    const rejected = expect(request).rejects.toMatchObject({
      name: 'AbortError',
    });
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    await vi.advanceTimersByTimeAsync(15_000);
    await rejected;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(await loadSamvadTokens()).toEqual(tokens);
  });
});
