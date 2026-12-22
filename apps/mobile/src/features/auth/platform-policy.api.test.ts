import { afterEach, describe, expect, it, vi } from 'vitest';

import { getSamvadAppConfig, SamvadApiError } from './samvad-auth.api';

vi.mock('@/config/runtime', () => ({
  mobileRuntimeConfig: { apiBaseUrl: 'https://api.example.test/api/v1/' },
}));

const policy = () => ({
  revision: 12,
  serverTimeIso: '2026-11-25T12:00:00.000Z',
  maintenance: { active: false, message: 'Service is available.' },
  featureFlags: { analyticsEnabled: false, referrals: false, videoCalls: true },
  update: {
    minimumVersion: '1.2.3',
    minimumBuild: '42',
    required: true,
    url: 'https://play.google.com/store/apps/details?id=com.connecto.mobile',
  },
});
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });
const fixture = (payload: unknown = policy()) => {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(json(payload));
  vi.stubGlobal('fetch', fetchMock);
  return {
    fetchMock,
    getAppConfig: getSamvadAppConfig,
  };
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Public platform policy client', () => {
  it('retains the published policy and sends the native build without account credentials', async () => {
    const f = fixture();
    const result = await f.getAppConfig('android', '1.2.3', {
      build: '42',
    });
    expect(result).toEqual(policy());
    const [url, init] = f.fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      'https://api.example.test/api/v1/auth/app-config?platform=android&version=1.2.3&build=42',
    );
    expect(init?.method).toBe('GET');
    expect(init?.cache).toBe('no-store');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(new Headers(init?.headers).get('Authorization')).toBeNull();
    expect(init?.body).toBeUndefined();
  });

  it('preserves the existing two-argument call without inventing a build', async () => {
    const f = fixture();
    await expect(f.getAppConfig('android', '1.2.3')).resolves.toEqual(policy());
    expect(f.fetchMock.mock.calls[0]?.[0]).toBe(
      'https://api.example.test/api/v1/auth/app-config?platform=android&version=1.2.3',
    );
  });

  it('encodes query values without permitting extra query parameters', async () => {
    const f = fixture();
    await f.getAppConfig('android', '1.2.3&platform=web', {
      build: '42&version=0.0.0',
    });
    const input = f.fetchMock.mock.calls[0]?.[0];
    if (typeof input !== 'string') throw new Error('Expected a URL string.');
    const url = new URL(input);
    expect([...url.searchParams.entries()]).toEqual([
      ['platform', 'android'],
      ['version', '1.2.3&platform=web'],
      ['build', '42&version=0.0.0'],
    ]);
  });

  it('accepts the iOS build and official listing contract', async () => {
    const payload = policy();
    payload.update.minimumBuild = '42.2.1';
    payload.update.url = 'https://apps.apple.com/in/app/connecto/id123456789';
    const f = fixture(payload);
    await expect(
      f.getAppConfig('ios', '1.2.3', { build: '42.2.1' }),
    ).resolves.toEqual(payload);
  });

  it.each([
    'https://apps.apple.com/app/id123456789?redirect=https://example.test',
    'https://apps.apple.com.example.test/app/id123456789',
    'https://apps.apple.com/in/app/connecto',
    'https://play.google.com/store/apps/details?id=com.connecto.mobile',
  ])('rejects an invalid iOS listing %s', async (url) => {
    const payload = policy();
    payload.update.url = url;
    const f = fixture(payload);
    await expect(f.getAppConfig('ios', '1.2.3')).rejects.toMatchObject({
      status: 502,
    });
  });

  it('strips unexpected response metadata without losing published fields', async () => {
    const f = fixture({ ...policy(), authorId: 'synthetic-staff-id' });
    await expect(f.getAppConfig('android', '1.2.3')).resolves.toEqual(policy());
  });

  it('accepts the web policy without applying native store admission', async () => {
    const payload = {
      ...policy(),
      update: {
        minimumVersion: '0.0.0',
        minimumBuild: null,
        required: false,
        url: '',
      },
    };
    const f = fixture(payload);
    await expect(f.getAppConfig('web', '1.2.3')).resolves.toEqual(payload);
  });

  it('permits a disabled native update with no store URL or build minimum', async () => {
    const payload = {
      ...policy(),
      update: {
        minimumVersion: '0.0.0',
        minimumBuild: null,
        required: false,
        url: '',
      },
    };
    const f = fixture(payload);
    await expect(f.getAppConfig('android', '1.2.3')).resolves.toEqual(payload);
  });

  it.each([
    ['missing revision', { ...policy(), revision: undefined }],
    ['unsafe revision', { ...policy(), revision: Number.MAX_SAFE_INTEGER + 1 }],
    ['zero revision', { ...policy(), revision: 0 }],
    ['invalid server time', { ...policy(), serverTimeIso: 'yesterday' }],
    ['missing feature flags', { ...policy(), featureFlags: undefined }],
    [
      'nonboolean feature',
      {
        ...policy(),
        featureFlags: { ...policy().featureFlags, referrals: 'false' },
      },
    ],
    [
      'blank maintenance message',
      { ...policy(), maintenance: { active: false, message: '  ' } },
    ],
    [
      'oversized maintenance message',
      { ...policy(), maintenance: { active: false, message: 'x'.repeat(301) } },
    ],
    [
      'malformed release version',
      { ...policy(), update: { ...policy().update, minimumVersion: 'next' } },
    ],
    [
      'missing build minimum',
      {
        ...policy(),
        update: {
          minimumVersion: '1.2.3',
          required: true,
          url: policy().update.url,
        },
      },
    ],
    [
      'invalid Android minimum build',
      { ...policy(), update: { ...policy().update, minimumBuild: '42.1' } },
    ],
    [
      'zero Android minimum build',
      { ...policy(), update: { ...policy().update, minimumBuild: '0' } },
    ],
    [
      'oversized Android minimum build',
      {
        ...policy(),
        update: { ...policy().update, minimumBuild: '2100000001' },
      },
    ],
    [
      'required update without URL',
      { ...policy(), update: { ...policy().update, url: '' } },
    ],
  ])(
    'rejects %s instead of supplying policy defaults',
    async (_label, payload) => {
      const f = fixture(payload);
      await expect(f.getAppConfig('android', '1.2.3')).rejects.toEqual(
        new SamvadApiError('Samvad returned an invalid response.', 502),
      );
    },
  );

  it.each([
    'javascript:alert(1)',
    'http://play.google.com/store/apps/details?id=com.connecto.mobile',
    'https://play.google.com.example.test/store/apps/details?id=com.connecto.mobile',
    'https://user:password@play.google.com/store/apps/details?id=com.connecto.mobile',
    'https://play.google.com:444/store/apps/details?id=com.connecto.mobile',
    'https://play.google.com/store/apps/details?id=com.connecto.mobile#redirect',
    'https://play.google.com/store/apps/details?id=com.connecto.mobile&redirect=https://example.test',
    'https://play.google.com/store/apps/details?id=com.connecto.mobile&id=com.other.app',
    'https://play.google.com/store/apps/details',
    'https://apps.apple.com/app/id123456789',
  ])('rejects an invalid Android store destination %s', async (url) => {
    const f = fixture({ ...policy(), update: { ...policy().update, url } });
    await expect(f.getAppConfig('android', '1.2.3')).rejects.toMatchObject({
      status: 502,
    });
  });

  it('does not accept native update enforcement for web', async () => {
    const f = fixture();
    await expect(f.getAppConfig('web', '1.2.3')).rejects.toMatchObject({
      status: 502,
    });
  });

  it('preserves an unavailable policy response and never invents a successful fallback', async () => {
    const f = fixture();
    f.fetchMock.mockResolvedValueOnce(
      json({ message: 'Policy unavailable.', code: 'POLICY_UNAVAILABLE' }, 503),
    );
    await expect(f.getAppConfig('android', '1.2.3')).rejects.toMatchObject({
      status: 503,
      code: 'POLICY_UNAVAILABLE',
    });
    expect(f.fetchMock).toHaveBeenCalledTimes(1);
    await expect(f.getAppConfig('android', '1.2.3')).resolves.toEqual(policy());
    expect(f.fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not start transport after caller cancellation', async () => {
    const f = fixture();
    const controller = new AbortController();
    controller.abort();
    await expect(
      f.getAppConfig('android', '1.2.3', { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(f.fetchMock).not.toHaveBeenCalled();
  });

  it('settles cancellation even if the transport ignores abort and removes its listener', async () => {
    vi.useFakeTimers();
    const f = fixture();
    f.fetchMock.mockImplementationOnce(() => new Promise(() => undefined));
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    const pending = f.getAppConfig('android', '1.2.3', {
      signal: controller.signal,
    });
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    controller.abort();
    await rejected;
    expect(f.fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['headers', 'body'] as const)(
    'bounds a stalled %s phase with one deadline',
    async (phase) => {
      vi.useFakeTimers();
      const f = fixture();
      if (phase === 'headers')
        f.fetchMock.mockImplementationOnce(() => new Promise(() => undefined));
      else {
        const response = json(policy());
        vi.spyOn(response, 'text').mockImplementation(
          () => new Promise(() => undefined),
        );
        f.fetchMock.mockResolvedValueOnce(response);
      }
      const pending = f.getAppConfig('android', '1.2.3');
      const rejected = expect(pending).rejects.toMatchObject({
        message: 'The request timed out. Check your connection and try again.',
      });
      await vi.advanceTimersByTimeAsync(15_000);
      await rejected;
      expect(f.fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('uses the remaining deadline for the body after delayed headers', async () => {
    vi.useFakeTimers();
    const f = fixture();
    const response = json(policy());
    vi.spyOn(response, 'text').mockImplementation(
      () => new Promise(() => undefined),
    );
    f.fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) =>
          setTimeout(() => {
            resolve(response);
          }, 10_000),
        ),
    );
    const pending = f.getAppConfig('android', '1.2.3');
    let settled = false;
    void pending.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    const rejected = expect(pending).rejects.toMatchObject({
      message: 'The request timed out. Check your connection and try again.',
    });
    await vi.advanceTimersByTimeAsync(14_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await rejected;
    expect(f.fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not publish a late body after caller cancellation', async () => {
    vi.useFakeTimers();
    const f = fixture();
    const response = json(policy());
    let finishBody!: (value: string) => void;
    vi.spyOn(response, 'text').mockImplementation(
      () =>
        new Promise((resolve) => {
          finishBody = resolve;
        }),
    );
    f.fetchMock.mockResolvedValueOnce(response);
    const controller = new AbortController();
    const pending = f.getAppConfig('android', '1.2.3', {
      signal: controller.signal,
    });
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await rejected;
    finishBody(JSON.stringify(policy()));
    await vi.advanceTimersByTimeAsync(0);
    expect(f.fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the deadline on success and network failure', async () => {
    vi.useFakeTimers();
    const f = fixture();
    await f.getAppConfig('android', '1.2.3');
    expect(vi.getTimerCount()).toBe(0);
    const offline = new TypeError('Synthetic offline transport');
    f.fetchMock.mockRejectedValueOnce(offline);
    await expect(f.getAppConfig('android', '1.2.3')).rejects.toBe(offline);
    expect(vi.getTimerCount()).toBe(0);
  });
});
