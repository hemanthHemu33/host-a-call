import { beforeEach, describe, expect, it, vi } from 'vitest';

const firebase = vi.hoisted(() => ({
  confirm: vi.fn(),
  signInWithPhoneNumber: vi.fn(),
}));

vi.mock('@/config/runtime', () => ({
  mobileRuntimeConfig: { dummyOtp: { enabled: false, code: '000000' } },
}));
vi.mock('@react-native-firebase/auth', () => ({
  getAuth: () => ({}),
  signInWithPhoneNumber: firebase.signInWithPhoneNumber,
  signOut: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/samvad/device', () => ({ getSamvadDeviceContext: vi.fn() }));

import {
  clearFirebasePhoneSession,
  confirmFirebasePhoneOtp,
  requestFirebasePhoneOtp,
} from './firebase-phone-auth';
import { createSamvadCustomerAuthAdapter } from './auth.adapters';

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
};

describe('Firebase OTP exchange retry', () => {
  beforeEach(async () => {
    await clearFirebasePhoneSession();
    vi.clearAllMocks();
  });

  it('does not let an older SMS request replace the newest phone challenge', async () => {
    const staleConfirm = vi.fn();
    const old = deferred<{ confirm: typeof staleConfirm }>();
    firebase.signInWithPhoneNumber
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({
        confirm: () =>
          Promise.resolve({
            user: { getIdToken: () => Promise.resolve('new-token') },
          }),
      });
    const previous = requestFirebasePhoneOtp('+919876543210');
    await requestFirebasePhoneOtp('+919876543211');
    const rejected = expect(previous).rejects.toThrow(/changed|expired/i);
    old.resolve({ confirm: staleConfirm });
    await rejected;
    expect(await confirmFirebasePhoneOtp('654321')).toBe('new-token');
    expect(staleConfirm).not.toHaveBeenCalled();
  });

  it('does not restore a challenge after clearing the Firebase session', async () => {
    const old = deferred<{ confirm: typeof firebase.confirm }>();
    firebase.signInWithPhoneNumber.mockReturnValueOnce(old.promise);
    const previous = requestFirebasePhoneOtp('+919876543210');
    await clearFirebasePhoneSession();
    const rejected = expect(previous).rejects.toThrow(/changed|expired/i);
    old.resolve({ confirm: firebase.confirm });
    await rejected;
    await expect(confirmFirebasePhoneOtp('123456')).rejects.toThrow(/expired/i);
  });

  it('does not cache an old verification after a newer challenge has started', async () => {
    const getOldToken = vi.fn(() => Promise.resolve('old-token'));
    const old = deferred<{ user: { getIdToken: typeof getOldToken } }>();
    firebase.signInWithPhoneNumber
      .mockResolvedValueOnce({ confirm: () => old.promise })
      .mockResolvedValueOnce({
        confirm: () =>
          Promise.resolve({
            user: { getIdToken: () => Promise.resolve('new-token') },
          }),
      });
    await requestFirebasePhoneOtp('+919876543210');
    const previous = confirmFirebasePhoneOtp('123456');
    const rejected = expect(previous).rejects.toThrow(/changed|expired/i);
    await requestFirebasePhoneOtp('+919876543211');
    old.resolve({ user: { getIdToken: getOldToken } });
    await rejected;
    expect(getOldToken).not.toHaveBeenCalled();
    expect(await confirmFirebasePhoneOtp('654321')).toBe('new-token');
  });

  it('does not return an old identity token after the session was cleared', async () => {
    const token = deferred<string>();
    firebase.signInWithPhoneNumber.mockResolvedValueOnce({
      confirm: () =>
        Promise.resolve({ user: { getIdToken: () => token.promise } }),
    });
    await requestFirebasePhoneOtp('+919876543210');
    const previous = confirmFirebasePhoneOtp('123456');
    const rejected = expect(previous).rejects.toThrow(/changed|expired/i);
    await Promise.resolve();
    await clearFirebasePhoneSession();
    token.resolve('old-token');
    await rejected;
  });

  it('reuses a verified Firebase user when the backend identity exchange must be retried', async () => {
    const getIdToken = vi
      .fn()
      .mockResolvedValueOnce('first-token')
      .mockResolvedValueOnce('fresh-token');
    firebase.confirm.mockResolvedValue({ user: { getIdToken } });
    firebase.signInWithPhoneNumber.mockResolvedValue({
      confirm: firebase.confirm,
    });

    await requestFirebasePhoneOtp('+919876543210');
    expect(await confirmFirebasePhoneOtp('123456')).toBe('first-token');
    expect(await confirmFirebasePhoneOtp('123456')).toBe('fresh-token');
    expect(firebase.confirm).toHaveBeenCalledTimes(1);
    expect(getIdToken).toHaveBeenCalledTimes(2);
  });

  it('does not send an SMS after a cancelled backend preflight finishes late', async () => {
    const reserved = deferred<{
      provider: 'firebase-client';
      remainingResends: number;
      requestId: string;
      resendAfterSeconds: number;
      success: true;
    }>();
    const send = vi.fn(() => Promise.resolve({ requestId: 'unused' }));
    const adapter = createSamvadCustomerAuthAdapter(
      () => reserved.promise,
      send,
    );
    const controller = new AbortController();
    const input = { phoneNumber: '+919876543210', signal: controller.signal };
    const pending = adapter.requestOtp(input);
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    controller.abort();
    reserved.resolve({
      provider: 'firebase-client',
      remainingResends: 3,
      requestId: 'late',
      resendAfterSeconds: 30,
      success: true,
    });
    await rejected;
    expect(send).not.toHaveBeenCalled();
  });

  it('does not let an older preflight start an SMS after a newer request', async () => {
    const first = deferred<{
      provider: 'firebase-client';
      remainingResends: number;
      requestId: string;
      resendAfterSeconds: number;
      success: true;
    }>();
    const receipt = {
      provider: 'firebase-client' as const,
      remainingResends: 3,
      requestId: 'new',
      resendAfterSeconds: 30,
      success: true as const,
    };
    const reserve = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(receipt);
    const send = vi.fn((phone: string) =>
      Promise.resolve({ requestId: phone }),
    );
    const adapter = createSamvadCustomerAuthAdapter(reserve, send);
    const pending = adapter.requestOtp({ phoneNumber: '+919876543210' });
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    await adapter.requestOtp({ phoneNumber: '+919876543211' });
    first.resolve(receipt);
    await rejected;
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0]).toBe('+919876543211');
  });

  it('does not cache an SMS challenge cancelled while Firebase was sending', async () => {
    const late = deferred<{ confirm: typeof firebase.confirm }>();
    firebase.signInWithPhoneNumber.mockReturnValueOnce(late.promise);
    const controller = new AbortController();
    const pending = requestFirebasePhoneOtp('+919876543210', controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    controller.abort();
    late.resolve({ confirm: firebase.confirm });
    await rejected;
    await expect(confirmFirebasePhoneOtp('123456')).rejects.toThrow(/expired/i);
    expect(firebase.confirm).not.toHaveBeenCalled();
  });

  it('discards the verified identity when requesting a different OTP', async () => {
    const getIdToken = vi.fn().mockResolvedValue('token');
    firebase.confirm.mockResolvedValue({ user: { getIdToken } });
    firebase.signInWithPhoneNumber.mockResolvedValue({
      confirm: firebase.confirm,
    });
    await requestFirebasePhoneOtp('+919876543210');
    await confirmFirebasePhoneOtp('123456');
    await requestFirebasePhoneOtp('+919876543211');
    await confirmFirebasePhoneOtp('654321');
    expect(firebase.confirm).toHaveBeenCalledTimes(2);
  });

  it('loads device context while confirming OTP and does not exchange after cancellation', async () => {
    const token = deferred<string>();
    firebase.confirm.mockResolvedValue({
      user: { getIdToken: () => token.promise },
    });
    firebase.signInWithPhoneNumber.mockResolvedValue({
      confirm: firebase.confirm,
    });
    await requestFirebasePhoneOtp('+919876543210');
    const device = vi.fn(() =>
      Promise.resolve({
        deviceFingerprint: 'device-1',
        deviceName: 'Test Android',
        platform: 'android' as const,
      }),
    );
    const exchange = vi.fn();
    const adapter = createSamvadCustomerAuthAdapter(
      undefined,
      undefined,
      device,
      exchange,
    );
    const controller = new AbortController();
    const pending = adapter.verifyOtp({
      code: '123456',
      phoneNumber: '+919876543210',
      requestId: 'request-1',
      signal: controller.signal,
    });
    expect(device).toHaveBeenCalledOnce();
    expect(exchange).not.toHaveBeenCalled();
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    controller.abort();
    token.resolve('verified-token');
    await rejected;
    expect(exchange).not.toHaveBeenCalled();
  });

  it('retries backend identity exchange without consuming the Firebase confirmation again', async () => {
    firebase.confirm.mockResolvedValue({
      user: { getIdToken: () => Promise.resolve('verified-token') },
    });
    firebase.signInWithPhoneNumber.mockResolvedValue({
      confirm: firebase.confirm,
    });
    await requestFirebasePhoneOtp('+919876543210');
    const exchange = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce({
        user: {
          id: 'caller-1',
          phoneNumber: '+919876543210',
          role: 'CALLER',
          isProfileComplete: false,
        },
        profile: null,
        tokens: {
          accessToken: 'access',
          refreshToken: 'refresh',
          tokenType: 'Bearer',
        },
      });
    const adapter = createSamvadCustomerAuthAdapter(
      vi.fn(),
      vi.fn(),
      () =>
        Promise.resolve({
          deviceFingerprint: 'device-1',
          deviceName: 'Test Android',
          platform: 'android',
        }),
      exchange,
    );
    const input = {
      code: '123456',
      phoneNumber: '+919876543210',
      requestId: 'request-1',
    };
    await expect(adapter.verifyOtp(input)).rejects.toThrow(
      'Network request failed',
    );
    await expect(adapter.verifyOtp(input)).resolves.toMatchObject({
      kind: 'success',
      sessionId: 'caller-1',
    });
    expect(firebase.confirm).toHaveBeenCalledTimes(1);
    expect(exchange).toHaveBeenCalledTimes(2);
  });
});
