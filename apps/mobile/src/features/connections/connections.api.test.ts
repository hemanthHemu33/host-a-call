import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearSamvadTokens,
  saveSamvadTokens,
} from '@/features/auth/samvad-session.storage';
import {
  getCallerConnectionsPage,
  removeCallerConnection,
} from './connections.api';

const saved = {
  hostId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  displayName: 'Saved Host',
  avatarUrl: null,
  languages: ['english', 'English', 'Unsupported'],
  rating: 4.8,
  ratingCount: 10,
  presence: 'ONLINE',
  totalCallsCount: 1,
  totalDurationSeconds: 120,
  lastCallAt: '2026-11-21T00:00:00.000Z',
  myVideoPreference: false,
  mutualVideoEligible: false,
  voiceRatePerMinInr: 5,
  videoRatePerMinInr: 10,
};
const signIn = () =>
  saveSamvadTokens({
    accessToken: 'caller-token',
    refreshToken: 'caller-refresh',
    tokenType: 'Bearer',
  });
const response = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), { status });
const requestUrl = (input: RequestInfo | URL) =>
  typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.href
      : input.url;

describe('Caller Connections HTTP contract', () => {
  afterEach(async () => {
    vi.unstubAllGlobals();
    await clearSamvadTokens();
  });

  it('fetches the owned page with authentication, no-store and cancellation', async () => {
    await signIn();
    const controller = new AbortController();
    const fetch = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() => Promise.resolve(response({ items: [saved], nextCursor: null })));
    vi.stubGlobal('fetch', fetch);
    const result = await getCallerConnectionsPage(
      'BBBBBBBBBBBBBBBBBBBBBBBB',
      controller.signal,
    );
    expect(result.items[0]).toMatchObject({ ...saved, languages: ['English'] });
    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0];
    expect(requestUrl(url)).toContain(
      '/connections/page?limit=20&before=bbbbbbbbbbbbbbbbbbbbbbbb',
    );
    expect(init).toMatchObject({
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: { Authorization: 'Bearer caller-token' },
    });
  });

  it('preserves empty continuations and omits unusable languages without substituting a Host', async () => {
    await signIn();
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          response({
            items: [{ ...saved, languages: ['Unsupported'] }],
            nextCursor: '111111111111111111111111',
          }),
        ),
      ),
    );
    await expect(getCallerConnectionsPage()).resolves.toEqual({
      items: [],
      nextCursor: '111111111111111111111111',
    });
  });

  it.each([
    { items: [saved], nextCursor: 'bbbbbbbbbbbbbbbbbbbbbbbb' },
    { items: [saved], nextCursor: 'cccccccccccccccccccccccc' },
    { items: [saved], nextCursor: 'invalid' },
    { items: Array(21).fill(saved), nextCursor: null },
    { items: [{ ...saved, hostId: 'invalid' }], nextCursor: null },
    { items: [{ ...saved, totalDurationSeconds: -1 }], nextCursor: null },
    { items: [{ ...saved, lastCallAt: 'invalid' }], nextCursor: null },
    { items: [{ ...saved, presence: 'UNKNOWN' }], nextCursor: null },
  ])('rejects malformed or non-progressing response %#', async (payload) => {
    await signIn();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(response(payload))),
    );
    await expect(
      getCallerConnectionsPage('bbbbbbbbbbbbbbbbbbbbbbbb'),
    ).rejects.toThrow();
  });

  it('rejects invalid peer and page identifiers before network work', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(getCallerConnectionsPage('invalid')).rejects.toThrow();
    await expect(removeCallerConnection('invalid')).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('loads a newer owned page and rejects ambiguous directions before another request', async () => {
    await signIn();
    const controller = new AbortController();
    const fetch = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        response({
          items: [saved],
          nextCursor: 'aaaaaaaaaaaaaaaaaaaaaaaa',
          previousCursor: 'cccccccccccccccccccccccc',
        }),
      ),
    );
    vi.stubGlobal('fetch', fetch);
    await expect(
      getCallerConnectionsPage(
        undefined,
        controller.signal,
        'BBBBBBBBBBBBBBBBBBBBBBBB',
      ),
    ).resolves.toMatchObject({
      items: [{ hostId: saved.hostId }],
      previousCursor: 'cccccccccccccccccccccccc',
    });
    expect(requestUrl(fetch.mock.calls[0][0])).toContain(
      '/connections/page?limit=20&after=bbbbbbbbbbbbbbbbbbbbbbbb',
    );
    expect(fetch.mock.calls[0][1]).toMatchObject({
      signal: controller.signal,
      cache: 'no-store',
      headers: { Authorization: 'Bearer caller-token' },
    });
    await expect(
      getCallerConnectionsPage(
        'aaaaaaaaaaaaaaaaaaaaaaaa',
        undefined,
        'bbbbbbbbbbbbbbbbbbbbbbbb',
      ),
    ).rejects.toThrow();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each([
    undefined,
    'aaaaaaaaaaaaaaaaaaaaaaaa',
    'bbbbbbbbbbbbbbbbbbbbbbbb',
    'invalid',
  ])(
    'rejects invalid or non-progressing newer cursor %s',
    async (previousCursor) => {
      await signIn();
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve(
            response({ items: [saved], nextCursor: null, previousCursor }),
          ),
        ),
      );
      await expect(
        getCallerConnectionsPage(
          undefined,
          undefined,
          'bbbbbbbbbbbbbbbbbbbbbbbb',
        ),
      ).rejects.toThrow();
    },
  );

  it('only confirms an authenticated DELETE after the server confirms success', async () => {
    await signIn();
    const fetch = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() => Promise.resolve(response({ success: true })));
    vi.stubGlobal('fetch', fetch);
    await expect(removeCallerConnection(saved.hostId)).resolves.toEqual({
      success: true,
    });
    const [url, init] = fetch.mock.calls[0];
    expect(requestUrl(url)).toContain(`/connections/${saved.hostId}`);
    expect(init).toMatchObject({
      method: 'DELETE',
      cache: 'no-store',
      headers: { Authorization: 'Bearer caller-token' },
    });
    expect(init?.body).toBeUndefined();
  });

  it('does not replay an uncertain DELETE or invent success', async () => {
    await signIn();
    const fetch = vi.fn(() =>
      Promise.resolve(response({ message: 'Temporarily unavailable' }, 503)),
    );
    vi.stubGlobal('fetch', fetch);
    await expect(removeCallerConnection(saved.hostId)).rejects.toThrow(
      'Temporarily unavailable',
    );
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('does not publish an old account response after switching sign-ins', async () => {
    await signIn();
    let finish: ((value: Response) => void) | undefined;
    const fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetch);
    const pending = getCallerConnectionsPage();
    const rejected = expect(pending).rejects.toThrow();
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalledOnce();
    });
    await clearSamvadTokens();
    await saveSamvadTokens({
      accessToken: 'caller-B-token',
      refreshToken: 'caller-B-refresh',
      tokenType: 'Bearer',
    });
    finish?.(response({ items: [saved], nextCursor: null }));
    await rejected;
  });

  it('honors an aborted query before making a request', async () => {
    await signIn();
    const controller = new AbortController();
    controller.abort();
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(
      getCallerConnectionsPage(undefined, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).not.toHaveBeenCalled();
  });
});
