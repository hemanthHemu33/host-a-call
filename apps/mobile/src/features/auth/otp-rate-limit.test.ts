import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getOtpErrorMessage,
  getOtpRetryAfterSeconds,
  getOtpResendRemainingSeconds,
} from './auth.models';
import {
  requestSamvadPhoneOtp,
  SamvadApiError,
  verifyFirebasePhoneIdentity,
} from './samvad-auth.api';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const reservation = {
  provider: 'firebase-client',
  remainingResends: 2,
  requestId: 'test-request',
  resendAfterSeconds: 30,
  success: true,
};

describe('OTP API rate limits and deadlines', () => {
  it('does not shorten an explicit server retry period when Firebase is throttled', () => {
    expect(
      getOtpRetryAfterSeconds({
        code: 'auth/too-many-requests',
        status: 429,
        retryAfterSeconds: 180,
      }),
    ).toBe(180);
  });
  it.each([
    [
      'OTP_PROOF_EXPIRED',
      401,
      'Your phone verification expired. Request a new code.',
    ],
    [
      'OTP_EXCHANGE_REPLAY',
      409,
      'This sign-in attempt was already processed. Please try Verify again.',
    ],
  ] as const)(
    'preserves %s and displays a safe recovery action',
    async (code, status, message) => {
      const fetchMock = vi.fn<typeof fetch>(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({ code, message: 'Internal provider details' }),
            { status },
          ),
        ),
      );
      vi.stubGlobal('fetch', fetchMock);
      const input = {
        phoneNumber: '+919876543210',
        idToken: 'synthetic-token',
        deviceFingerprint: 'synthetic-install',
        exchangeAttempt: 2,
      };
      const failure = await verifyFirebasePhoneIdentity(input).catch(
        (error: unknown) => error,
      );
      expect(failure).toMatchObject({ code, status });
      expect(getOtpErrorMessage(failure, 'verify')).toBe(message);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const body = fetchMock.mock.calls[0]?.[1]?.body;
      if (typeof body !== 'string')
        throw new Error('Expected a JSON request body.');
      expect(JSON.parse(body) as unknown).toEqual(input);
    },
  );
  it('does not lengthen a server cooldown when the view clock lags behind the last request', () => {
    expect(getOtpResendRemainingSeconds(1000, 0, 30)).toBe(30);
  });
  it('validates a successful reservation before the native send can proceed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify(reservation), { status: 201 }),
        ),
      ),
    );
    await expect(requestSamvadPhoneOtp('+919876543210')).resolves.toEqual(
      reservation,
    );
  });

  it.each([
    { ...reservation, remainingResends: -1 },
    { ...reservation, remainingResends: 4 },
    { ...reservation, resendAfterSeconds: 0 },
    { ...reservation, resendAfterSeconds: 901 },
    { ...reservation, requestId: '' },
    { ...reservation, provider: 'mock' },
    { ...reservation, success: false },
  ])('rejects malformed successful reservation %j', async (payload) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify(payload), { status: 201 })),
      ),
    );
    await expect(requestSamvadPhoneOtp('+919876543210')).rejects.toThrow();
  });

  it('preserves validated retry metadata and chooses the later server limit', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({ message: 'Throttled', retryAfterSeconds: 90 }),
            {
              status: 429,
              headers: { 'Retry-After': '120' },
            },
          ),
        ),
      ),
    );
    const failure = await requestSamvadPhoneOtp('+919876543210').catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(SamvadApiError);
    expect(getOtpRetryAfterSeconds(failure)).toBe(120);
    expect(getOtpErrorMessage(failure, 'send')).toContain('120 seconds');
  });

  it.each([0, -1, 86_401, 0.5, '120', null])(
    'ignores invalid body retry values %j',
    async (value) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve(
            new Response(JSON.stringify({ retryAfterSeconds: value }), {
              status: 429,
            }),
          ),
        ),
      );
      const failure = await requestSamvadPhoneOtp('+919876543210').catch(
        (error: unknown) => error,
      );
      expect(getOtpRetryAfterSeconds(failure)).toBeNull();
    },
  );

  it.each(['send', 'verify'])(
    'aborts a hung %s request at the deadline and clears its timer',
    async (operation) => {
      vi.useFakeTimers();
      const fetchMock = vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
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
      const pending =
        operation === 'send'
          ? requestSamvadPhoneOtp('+919876543210')
          : verifyFirebasePhoneIdentity({
              deviceFingerprint: 'test-device',
              idToken: 'test-token',
              phoneNumber: '+919876543210',
            });
      const rejected = expect(pending).rejects.toMatchObject({
        name: 'AbortError',
      });
      await vi.advanceTimersByTimeAsync(15_000);
      await rejected;
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('does not present rate-limit metadata from unrelated failures as an OTP cooldown', () => {
    expect(
      getOtpRetryAfterSeconds(new SamvadApiError('unavailable', 503, 30)),
    ).toBeNull();
    expect(
      getOtpErrorMessage(new SamvadApiError('private details', 503), 'send'),
    ).toBe('Phone verification is temporarily unavailable. Please try again.');
  });

  it.each(['send', 'verify'])(
    'does not start a cancelled %s request',
    async (operation) => {
      const controller = new AbortController();
      controller.abort();
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      const pending =
        operation === 'send'
          ? requestSamvadPhoneOtp('+919876543210', controller.signal)
          : verifyFirebasePhoneIdentity(
              {
                deviceFingerprint: 'test-device',
                idToken: 'test-token',
                phoneNumber: '+919876543210',
              },
              controller.signal,
            );
      await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('forwards cancellation to fetch and removes its listener and deadline after completion', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    let release!: (response: Response) => void;
    const fetchMock = vi.fn<
      (url: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const pending = requestSamvadPhoneOtp('+919876543210', controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    controller.abort();
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    release(new Response(JSON.stringify(reservation), { status: 201 }));
    await rejected;
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });
});
