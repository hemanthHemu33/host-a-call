import { afterEach, describe, expect, it, vi } from 'vitest';

// cspell:ignore QSUM

import type { SamvadDiscoveryHost } from '@/features/auth/samvad-auth.api';
import {
  clearSamvadTokens,
  saveSamvadTokens,
  loadSamvadTokens,
} from '@/features/auth/samvad-session.storage';

import {
  loadDiscoveryContext,
  loadDiscoveryPage,
  loadDiscoveryFilterPage,
  loadDiscoveryCallTarget,
  mapSamvadDiscoveryHost,
} from './discovery.adapters';

const requestUrl = (input: RequestInfo | URL) =>
  typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.href
      : input.url;

const backendHost = {
  avatarUrl: 'https://cdn.example.test/host.jpg',
  bio: 'Friendly conversations',
  categories: ['Relationship'],
  displayName: 'Anjali',
  hostLevel: 'PRO',
  id: 'host-1',
  languages: ['Telugu', 'English'],
  presence: 'ONLINE',
  rating: 4.8,
  ratingCount: 24,
  videoRatePerMinInr: 10,
  voiceIntroDurationSeconds: 18,
  voiceIntroUrl: 'https://cdn.example.test/voice.m4a',
  voiceRatePerMinInr: 5,
} satisfies SamvadDiscoveryHost;

describe('Samvad discovery adapter', () => {
  it.each(['page', 'call-target'])(
    'cancels every pending %s read while retaining the account',
    async (kind) => {
      const tokens = {
        accessToken: 'caller-access-token',
        refreshToken: 'caller-refresh-token',
        tokenType: 'Bearer' as const,
      };
      await saveSamvadTokens(tokens);
      vi.useFakeTimers();
      try {
        const signals: AbortSignal[] = [];
        vi.stubGlobal(
          'fetch',
          vi.fn((_url: unknown, init?: RequestInit) => {
            if (init?.signal) signals.push(init.signal);
            return new Promise<Response>(() => undefined);
          }),
        );
        const controller = new AbortController();
        const result = (
          kind === 'page'
            ? loadDiscoveryPage({}, undefined, controller.signal)
            : loadDiscoveryCallTarget(
                '111111111111111111111111',
                controller.signal,
              )
        ).then(
          () => 'unexpected success',
          (error: unknown) => error,
        );
        await vi.advanceTimersByTimeAsync(0);
        expect(signals).toHaveLength(kind === 'page' ? 1 : 2);
        expect(signals.every((signal) => !signal.aborted)).toBe(true);
        controller.abort();
        await vi.advanceTimersByTimeAsync(0);
        expect(await result).toBeInstanceOf(Error);
        expect(signals.every((signal) => signal.aborted)).toBe(true);
        expect(await loadSamvadTokens()).toEqual(tokens);
        expect(vi.getTimerCount()).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it.each([
    {
      status: 429,
      code: 'DISCOVERY_RATE_LIMITED',
      message: 'Discovery is busy. Please wait 7 seconds and try again.',
    },
    {
      status: 503,
      code: 'DISCOVERY_BUDGET_UNAVAILABLE',
      message:
        'Discovery is temporarily unavailable. Please try again shortly.',
    },
  ])(
    'keeps the account and avoids automatic retry eligibility for $code',
    async ({ status, code, message }) => {
      const tokens = {
        accessToken: 'caller-access-token',
        refreshToken: 'caller-refresh-token',
        tokenType: 'Bearer' as const,
      };
      await saveSamvadTokens(tokens);
      const fetchMock = vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              statusCode: status,
              code,
              message,
              retryAfterSeconds: status === 429 ? 7 : 3,
            }),
            { status, headers: { 'Retry-After': status === 429 ? '7' : '3' } },
          ),
        ),
      );
      vi.stubGlobal('fetch', fetchMock);
      await expect(loadDiscoveryPage({})).rejects.toMatchObject({
        apiError: { message, retryable: false },
      });
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(await loadSamvadTokens()).toEqual(tokens);
    },
  );
  afterEach(async () => {
    vi.unstubAllGlobals();
    await clearSamvadTokens();
  });

  it('maps backend authority into the Home screen model', () => {
    expect(mapSamvadDiscoveryHost(backendHost)).toEqual({
      availability: 'online',
      categories: ['Relationship'],
      displayName: 'Anjali',
      id: 'host-1',
      isNewHost: false,
      language: 'Telugu',
      languages: ['Telugu', 'English'],
      profileImageUri: 'https://cdn.example.test/host.jpg',
      rank: 'gold',
      rating: 4.8,
      ratingCount: 24,
      videoRate: { amountPaise: 1000, currency: 'INR' },
      voiceIntro: {
        durationSeconds: 18,
        recordingUri: 'https://cdn.example.test/voice.m4a',
      },
      voiceRate: { amountPaise: 500, currency: 'INR' },
    });
  });

  it('does not manufacture a voice intro when the backend omits it', () => {
    const host = mapSamvadDiscoveryHost({
      ...backendHost,
      rating: null,
      ratingCount: 0,
      voiceIntroDurationSeconds: undefined,
      voiceIntroUrl: null,
    });

    expect(host).not.toBeNull();
    if (host === null) {
      throw new Error('Expected a supported Host language.');
    }

    expect(host.isNewHost).toBe(true);
    expect(host.rating).toBeNull();
    expect(host.voiceIntro).toBeUndefined();
  });

  it('canonicalizes language casing and ignores unusable Host records', () => {
    expect(
      mapSamvadDiscoveryHost({ ...backendHost, languages: ['telugu'] }),
    ).toMatchObject({ language: 'Telugu', languages: ['Telugu'] });
    expect(
      mapSamvadDiscoveryHost({ ...backendHost, languages: ['Unsupported'] }),
    ).toBeNull();
  });

  it('preserves both Host range cursors after filtering unsupported records', async () => {
    await saveSamvadTokens({
      accessToken: 'caller-access-token',
      refreshToken: 'caller-refresh-token',
      tokenType: 'Bearer',
    });
    const before = '333333333333333333333333',
      previousCursor = '111111111111111111111111';
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(
        new Response(
          JSON.stringify({
            hosts: [{ ...backendHost, languages: ['Unsupported'] }],
            nextCursor: '222222222222222222222222',
            previousCursor,
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    await expect(
      loadDiscoveryPage({}, undefined, controller.signal, before),
    ).resolves.toEqual({
      hosts: [],
      nextCursor: '222222222222222222222222',
      previousCursor,
    });
    expect(requestUrl(fetchMock.mock.calls[0][0])).toContain(
      `before=${before}`,
    );
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('loads the complete authenticated Home payload from the backend APIs', async () => {
    await saveSamvadTokens({
      accessToken: 'caller-access-token',
      refreshToken: 'caller-refresh-token',
      tokenType: 'Bearer',
    });
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >((input) => {
      if (typeof input !== 'string') {
        throw new TypeError('Expected a URL string.');
      }

      const url = input;

      if (url.includes('/discovery/hosts/page?')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              hosts: [
                {
                  ...backendHost,
                  categories: [' Relationship ', 'Relationship'],
                },
                {
                  ...backendHost,
                  id: 'host-with-invalid-language',
                  languages: ['Unsupported'],
                },
              ],
              nextCursor: null,
            }),
            { status: 200 },
          ),
        );
      }

      if (url.includes('/discovery/filters/page?')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              intents: [' Relationship ', 'Relationship', 'All'],
              languages: ['telugu', 'Telugu', 'Unsupported'],
              nextCursor: null,
              mode: 'legacy',
            }),
            { status: 200 },
          ),
        );
      }

      if (url.endsWith('/wallet')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              cashBalancePaise: 12550,
              customerId: 'caller-1',
              promotionalBalancePaise: 0,
              promotionalExpiresAt: null,
              totalUsablePaise: 12550,
              walletId: 'wallet-1',
            }),
            { status: 200 },
          ),
        );
      }

      if (url.endsWith('/auth/me')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              profile: { preferredLanguages: ['telugu', 'Telugu'] },
              user: {},
            }),
            { status: 200 },
          ),
        );
      }

      return Promise.resolve(new Response(null, { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const [context, page, metadata] = await Promise.all([
      loadDiscoveryContext(),
      loadDiscoveryPage({}),
      loadDiscoveryFilterPage(),
    ]);
    expect({ ...context, ...page, filters: metadata }).toMatchObject({
      filters: {
        intents: ['Relationship'],
        languages: ['Telugu'],
      },
      hosts: [
        {
          categories: ['Relationship'],
          displayName: 'Anjali',
          id: 'host-1',
        },
      ],
      preferredLanguages: ['Telugu'],
      wallet: {
        balance: { amountPaise: 12550, currency: 'INR' },
        id: 'wallet-1',
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(
      fetchMock.mock.calls.every(
        ([, init]) =>
          (init?.headers as Record<string, string> | undefined)
            ?.Authorization === 'Bearer caller-access-token' &&
          init?.cache === 'no-store',
      ),
    ).toBe(true);
  });

  it('preserves a genuinely empty host list and the caller welcome balance', async () => {
    await saveSamvadTokens({
      accessToken: 'caller-access-token',
      refreshToken: 'caller-refresh-token',
      tokenType: 'Bearer',
    });
    const fetchMock = vi.fn<(input: RequestInfo | URL) => Promise<Response>>(
      (input) => {
        const path = requestUrl(input);
        const body = path.includes('/discovery/hosts/page?')
          ? { hosts: [], nextCursor: null }
          : path.includes('/discovery/filters/page?')
            ? { intents: [], languages: [], nextCursor: null, mode: 'catalog' }
            : path.endsWith('/wallet')
              ? {
                  cashBalancePaise: 0,
                  customerId: 'caller-1',
                  promotionalBalancePaise: 1500,
                  promotionalExpiresAt: null,
                  totalUsablePaise: 1500,
                  walletId: 'wallet-1',
                }
              : { profile: { preferredLanguages: ['Hindi'] }, user: {} };
        return Promise.resolve(
          new Response(JSON.stringify(body), { status: 200 }),
        );
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    const [context, page] = await Promise.all([
      loadDiscoveryContext(),
      loadDiscoveryPage({}),
    ]);
    expect(page.hosts).toEqual([]);
    expect(context.wallet.balance.amountPaise).toBe(1500);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('prepares an exact selected Host and fresh wallet without downloading discovery pages or taxonomy', async () => {
    await saveSamvadTokens({
      accessToken: 'caller-access-token',
      refreshToken: 'caller-refresh-token',
      tokenType: 'Bearer',
    });
    const targetId = 'ffffffffffffffffffffffff';
    const controller = new AbortController();
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >((input) => {
      const path = requestUrl(input);
      const body = path.endsWith(`/discovery/hosts/${targetId}`)
        ? { ...backendHost, id: targetId }
        : path.endsWith('/wallet')
          ? {
              cashBalancePaise: 0,
              customerId: 'caller-1',
              promotionalBalancePaise: 1500,
              promotionalExpiresAt: null,
              totalUsablePaise: 1500,
              walletId: 'wallet-1',
            }
          : undefined;
      if (body === undefined)
        throw new Error('Unexpected global discovery request');
      return Promise.resolve(
        new Response(JSON.stringify(body), { status: 200 }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      loadDiscoveryCallTarget(targetId, controller.signal),
    ).resolves.toMatchObject({
      host: { id: targetId, voiceRate: { amountPaise: 500 } },
      wallet: { balance: { amountPaise: 1500 } },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      fetchMock.mock.calls.every(
        ([, init]) =>
          init?.cache === 'no-store' && init.signal instanceof AbortSignal,
      ),
    ).toBe(true);
  });

  it.each([
    { id: 'different-host', languages: ['English'] },
    { id: 'ffffffffffffffffffffffff', languages: ['Unsupported'] },
  ])('rejects an unusable or mismatched selected Host $id', async (profile) => {
    await saveSamvadTokens({
      accessToken: 'caller-access-token',
      refreshToken: 'caller-refresh-token',
      tokenType: 'Bearer',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn<(input: RequestInfo | URL) => Promise<Response>>((input) =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              requestUrl(input).endsWith('/wallet')
                ? {
                    cashBalancePaise: 0,
                    customerId: 'caller-1',
                    promotionalBalancePaise: 1500,
                    promotionalExpiresAt: null,
                    totalUsablePaise: 1500,
                    walletId: 'wallet-1',
                  }
                : { ...backendHost, ...profile },
            ),
            { status: 200 },
          ),
        ),
      ),
    );
    await expect(
      loadDiscoveryCallTarget('ffffffffffffffffffffffff'),
    ).rejects.toThrow('This Host is unavailable');
  });

  it('surfaces an API failure without substituting local hosts', async () => {
    await saveSamvadTokens({
      accessToken: 'caller-access-token',
      refreshToken: 'caller-refresh-token',
      tokenType: 'Bearer',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn<(input: RequestInfo | URL) => Promise<Response>>((input) =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              requestUrl(input).includes('/discovery/hosts/page?')
                ? { message: 'Host service unavailable' }
                : {},
            ),
            {
              status: requestUrl(input).includes('/discovery/hosts/page?')
                ? 503
                : 200,
            },
          ),
        ),
      ),
    );

    await expect(loadDiscoveryPage({})).rejects.toThrow(
      'Host service unavailable',
    );
  });

  it('loads a normalized metadata continuation with authentication, cancellation and no shared cache', async () => {
    await saveSamvadTokens({
      accessToken: 'caller-access-token',
      refreshToken: 'caller-refresh-token',
      tokenType: 'Bearer',
    });
    const controller = new AbortController();
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            mode: 'catalog',
            intents: [' Advice ', 'Advice'],
            languages: ['english'],
            nextCursor: 'VE9QSUM6Qg',
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      loadDiscoveryFilterPage('VE9QSUM6QQ', controller.signal),
    ).resolves.toEqual({
      mode: 'catalog',
      intents: ['Advice'],
      languages: ['English'],
      nextCursor: 'VE9QSUM6Qg',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [input, init] = fetchMock.mock.calls[0];
    expect(requestUrl(input)).toContain(
      '/discovery/filters/page?limit=50&after=VE9QSUM6QQ',
    );
    expect(init).toMatchObject({
      cache: 'no-store',
      signal: controller.signal,
      headers: { Authorization: 'Bearer caller-access-token' },
    });
  });

  it('loads earlier metadata with the same owned cancellable request contract', async () => {
    await saveSamvadTokens({
      accessToken: 'caller-access-token',
      refreshToken: 'caller-refresh-token',
      tokenType: 'Bearer',
    });
    const controller = new AbortController();
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            mode: 'catalog',
            intents: ['Advice'],
            languages: ['English'],
            previousCursor: null,
            nextCursor: 'VE9QSUM6QQ',
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      loadDiscoveryFilterPage(undefined, controller.signal, 'VE9QSUM6Qg'),
    ).resolves.toMatchObject({ previousCursor: null, intents: ['Advice'] });
    const [input, init] = fetchMock.mock.calls[0];
    expect(requestUrl(input)).toContain(
      '/discovery/filters/page?limit=50&before=VE9QSUM6Qg',
    );
    expect(init).toMatchObject({
      cache: 'no-store',
      signal: controller.signal,
      headers: { Authorization: 'Bearer caller-access-token' },
    });
    await expect(
      loadDiscoveryFilterPage('VE9QSUM6QQ', controller.signal, 'VE9QSUM6Qg'),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each([
    {
      mode: 'catalog',
      intents: [],
      languages: [],
      previousCursor: 'VE9QSUM6QQ',
      nextCursor: null,
    },
    {
      mode: 'catalog',
      intents: [],
      languages: [],
      previousCursor: '!',
      nextCursor: null,
    },
    { mode: 'catalog', intents: [], languages: [], nextCursor: null },
    {
      mode: 'legacy',
      intents: [],
      languages: [],
      previousCursor: null,
      nextCursor: null,
    },
  ])(
    'rejects malformed, old or non-progressing reverse metadata %#',
    async (payload) => {
      await saveSamvadTokens({
        accessToken: 'caller-access-token',
        refreshToken: 'caller-refresh-token',
        tokenType: 'Bearer',
      });
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve(
            new Response(JSON.stringify(payload), { status: 200 }),
          ),
        ),
      );
      await expect(
        loadDiscoveryFilterPage(undefined, undefined, 'VE9QSUM6QQ'),
      ).rejects.toThrow('Home data could not be loaded');
    },
  );

  it.each([
    {
      mode: 'catalog',
      intents: Array<string>(51).fill('Advice'),
      languages: [],
      nextCursor: null,
    },
    {
      mode: 'catalog',
      intents: ['x'.repeat(241)],
      languages: [],
      nextCursor: null,
    },
    { mode: 'catalog', intents: [], languages: [], nextCursor: '!' },
    { mode: 'catalog', intents: [], languages: [], nextCursor: 'VE9QSUM6QQ' },
    { mode: 'legacy', intents: [], languages: [], nextCursor: 'VE9QSUM6Qg' },
  ])(
    'rejects malformed or non-progressing metadata response %#',
    async (payload) => {
      await saveSamvadTokens({
        accessToken: 'caller-access-token',
        refreshToken: 'caller-refresh-token',
        tokenType: 'Bearer',
      });
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve(
            new Response(JSON.stringify(payload), { status: 200 }),
          ),
        ),
      );
      await expect(loadDiscoveryFilterPage('VE9QSUM6QQ')).rejects.toThrow(
        'Home data could not be loaded',
      );
    },
  );
});
