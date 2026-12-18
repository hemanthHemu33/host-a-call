import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as AuthApi from './samvad-auth.api';

const native = vi.hoisted(() => ({
  data: new Map<string, string>(),
  get: vi.fn<(key: string) => Promise<string | null>>(),
  set: vi.fn<(key: string, value: string) => Promise<void>>(),
  remove: vi.fn<(key: string) => Promise<void>>(),
  refresh: vi.fn(),
}));

vi.mock('@/platform/secure-storage', () => ({
  secureStorage: {
    getItemAsync: native.get,
    setItemAsync: native.set,
    deleteItemAsync: native.remove,
  },
}));
vi.mock('./samvad-auth.api', async (original) => ({
  ...(await original<typeof AuthApi>()),
  refreshSamvadTokens: native.refresh,
}));

import { SamvadApiError, type SamvadTokens } from './samvad-auth.api';

const key = 'connecto.samvad.tokens';
const first: SamvadTokens = {
  accessToken: 'account-a',
  refreshToken: 'refresh-a',
  tokenType: 'Bearer',
};
const rotated: SamvadTokens = {
  accessToken: 'account-a-new',
  refreshToken: 'refresh-a-new',
  tokenType: 'Bearer',
};
const second: SamvadTokens = {
  accessToken: 'account-b',
  refreshToken: 'refresh-b',
  tokenType: 'Bearer',
};
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const expired = () => new SamvadApiError('Expired', 401);

describe('shared backend credential lifecycle', () => {
  it('invalidates a remotely revoked account once and clears persisted credentials', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    const version = session.getSamvadSessionVersion();
    const listener = vi.fn();
    const stop = session.subscribeSamvadSessionInvalidation(listener);
    native.refresh.mockRejectedValueOnce(expired());
    await expect(
      session.withSamvadTokenRefresh(() => Promise.reject(expired())),
    ).rejects.toMatchObject({ status: 401 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(session.isSamvadSessionInvalidated(version)).toBe(true);
    expect(await session.loadSamvadTokens()).toBeNull();
    expect(native.data.has(key)).toBe(false);
    expect(await session.invalidateSamvadSession(version)).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });

  it.each([new Error('Offline'), new SamvadApiError('Unavailable', 503)])(
    'retains the account after retryable refresh failure %s',
    async (failure) => {
      const session = await import('./samvad-session.storage');
      await session.saveSamvadTokens(first);
      const listener = vi.fn();
      const stop = session.subscribeSamvadSessionInvalidation(listener);
      native.refresh.mockRejectedValueOnce(failure);
      await expect(
        session.withSamvadTokenRefresh(() => Promise.reject(expired())),
      ).rejects.toBe(failure);
      expect(listener).not.toHaveBeenCalled();
      expect(await session.loadSamvadTokens()).toEqual(first);
      stop();
    },
  );

  it('invalidates if a refreshed credential is also rejected, without another refresh loop', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    const listener = vi.fn();
    const stop = session.subscribeSamvadSessionInvalidation(listener);
    const operation = vi.fn(() => Promise.reject(expired()));
    await expect(
      session.withSamvadTokenRefresh(operation),
    ).rejects.toMatchObject({ status: 401 });
    expect(native.refresh).toHaveBeenCalledTimes(1);
    expect(operation).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(await session.loadSamvadTokens()).toBeNull();
    stop();
  });

  it('never invalidates a new login because an old refresh was rejected late', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    const version = session.getSamvadSessionVersion();
    const listener = vi.fn();
    const stop = session.subscribeSamvadSessionInvalidation(listener);
    const gate = deferred<SamvadTokens>();
    native.refresh.mockReturnValueOnce(gate.promise);
    const request = session.withSamvadTokenRefresh(() =>
      Promise.reject(expired()),
    );
    const rejected = expect(request).rejects.toMatchObject({
      name: 'AbortError',
    });
    await vi.waitFor(() => {
      expect(native.refresh).toHaveBeenCalledTimes(1);
    });
    await session.saveSamvadTokens(second);
    gate.reject(expired());
    await rejected;
    expect(await session.invalidateSamvadSession(version)).toBe(false);
    expect(await session.loadSamvadTokens()).toEqual(second);
    expect(listener).not.toHaveBeenCalled();
    stop();
  });

  it('clears in-memory authorization even if persisted token removal fails', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    const listener = vi.fn();
    const stop = session.subscribeSamvadSessionInvalidation(listener);
    native.remove.mockRejectedValueOnce(new Error('Storage unavailable'));
    await expect(
      session.invalidateSamvadSession(session.getSamvadSessionVersion()),
    ).rejects.toThrow('Storage unavailable');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(await session.loadSamvadTokens()).toBeNull();
    stop();
  });

  beforeEach(() => {
    vi.resetModules();
    native.data.clear();
    native.get
      .mockReset()
      .mockImplementation((name) =>
        Promise.resolve(native.data.get(name) ?? null),
      );
    native.set.mockReset().mockImplementation((name, value) => {
      native.data.set(name, value);
      return Promise.resolve();
    });
    native.remove.mockReset().mockImplementation((name) => {
      native.data.delete(name);
      return Promise.resolve();
    });
    native.refresh.mockReset().mockResolvedValue(rotated);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shares a single refresh across concurrent unauthorized requests', async () => {
    const session = await import('./samvad-session.storage');
    const gate = deferred<SamvadTokens>();
    native.refresh.mockReturnValue(gate.promise);
    await session.saveSamvadTokens(first);
    const operation = vi.fn((token: string) =>
      token === first.accessToken
        ? Promise.reject(expired())
        : Promise.resolve(token),
    );
    const requests = [
      session.withSamvadTokenRefresh(operation),
      session.withSamvadTokenRefresh(operation),
    ];
    await vi.waitFor(() => {
      expect(native.refresh).toHaveBeenCalledTimes(1);
    });
    gate.resolve(rotated);
    expect(await Promise.all(requests)).toEqual([
      { result: rotated.accessToken, tokens: rotated },
      { result: rotated.accessToken, tokens: rotated },
    ]);
    expect(native.set).toHaveBeenCalledTimes(2);
  });

  it('uses the already rotated credential when an older request returns 401 late', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    const gate = deferred<string>();
    const operation = vi
      .fn()
      .mockReturnValueOnce(gate.promise)
      .mockResolvedValue('late success');
    const late = session.withSamvadTokenRefresh(operation);
    await vi.waitFor(() => {
      expect(operation).toHaveBeenCalledTimes(1);
    });
    await session.withSamvadTokenRefresh((token) =>
      token === first.accessToken
        ? Promise.reject(expired())
        : Promise.resolve('success'),
    );
    gate.reject(expired());
    await expect(late).resolves.toMatchObject({
      result: 'late success',
      tokens: rotated,
    });
    expect(native.refresh).toHaveBeenCalledTimes(1);
    expect(operation).toHaveBeenLastCalledWith(rotated.accessToken);
  });

  it('cancels one waiter without aborting the refresh needed by another', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    const gate = deferred<SamvadTokens>();
    native.refresh.mockReturnValue(gate.promise);
    const controller = new AbortController();
    const operation = (token: string) =>
      token === first.accessToken
        ? Promise.reject(expired())
        : Promise.resolve('success');
    const cancelled = session.withSamvadTokenRefresh(
      operation,
      controller.signal,
    );
    const rejected = expect(cancelled).rejects.toMatchObject({
      name: 'AbortError',
    });
    const other = session.withSamvadTokenRefresh(operation);
    await vi.waitFor(() => {
      expect(native.refresh).toHaveBeenCalledTimes(1);
    });
    controller.abort();
    await rejected;
    expect((native.refresh.mock.calls[0]?.[1] as AbortSignal).aborted).toBe(
      false,
    );
    gate.resolve(rotated);
    await expect(other).resolves.toMatchObject({ result: 'success' });
  });

  it.each(['logout', 'account switch'])(
    'never restores old credentials after %s during refresh',
    async (change) => {
      const session = await import('./samvad-session.storage');
      await session.saveSamvadTokens(first);
      const gate = deferred<SamvadTokens>();
      native.refresh.mockReturnValue(gate.promise);
      const pending = session.withSamvadTokenRefresh(() =>
        Promise.reject(expired()),
      );
      const rejected = expect(pending).rejects.toMatchObject({
        name: 'AbortError',
      });
      await vi.waitFor(() => {
        expect(native.refresh).toHaveBeenCalledTimes(1);
      });
      if (change === 'logout') await session.clearSamvadTokens();
      else await session.saveSamvadTokens(second);
      expect((native.refresh.mock.calls[0]?.[1] as AbortSignal).aborted).toBe(
        true,
      );
      gate.resolve(rotated);
      await rejected;
      expect(await session.loadSamvadTokens()).toEqual(
        change === 'logout' ? null : second,
      );
      expect(native.data.get(key)).toBe(
        change === 'logout' ? undefined : JSON.stringify(second),
      );
    },
  );

  it('rejects a successful old-account response after switching accounts', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    const gate = deferred<string>();
    const operation = vi.fn(() => gate.promise);
    const pending = session.withSamvadTokenRefresh(operation);
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    await vi.waitFor(() => {
      expect(operation).toHaveBeenCalledTimes(1);
    });
    await session.saveSamvadTokens(second);
    gate.resolve('private account A response');
    await rejected;
    expect(await session.loadSamvadTokens()).toEqual(second);
  });

  it('serializes a logout behind an in-flight native refresh write', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    const gate = deferred<undefined>();
    native.set.mockImplementationOnce(async (name, value) => {
      await gate.promise;
      native.data.set(name, value);
    });
    const pending = session.withSamvadTokenRefresh(() =>
      Promise.reject(expired()),
    );
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    await vi.waitFor(() => {
      expect(native.set).toHaveBeenCalledTimes(2);
    });
    const logout = session.clearSamvadTokens();
    gate.resolve(undefined);
    await Promise.all([rejected, logout]);
    expect(native.data.has(key)).toBe(false);
    expect(await session.loadSamvadTokens()).toBeNull();
  });

  it('serializes competing native saves so the newest login wins', async () => {
    const session = await import('./samvad-session.storage');
    const gate = deferred<undefined>();
    native.set.mockImplementationOnce(async (name, value) => {
      await gate.promise;
      native.data.set(name, value);
    });
    const old = session.saveSamvadTokens(first);
    const rejected = expect(old).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => {
      expect(native.set).toHaveBeenCalledTimes(1);
    });
    const current = session.saveSamvadTokens(second);
    gate.resolve(undefined);
    await Promise.all([rejected, current]);
    expect(native.data.get(key)).toBe(JSON.stringify(second));
    expect(await session.loadSamvadTokens()).toEqual(second);
  });

  it('removes credentials when the owning OTP attempt is cancelled during a native save', async () => {
    const session = await import('./samvad-session.storage');
    const gate = deferred<undefined>();
    const controller = new AbortController();
    native.set.mockImplementationOnce(async (name, value) => {
      await gate.promise;
      native.data.set(name, value);
    });
    const pending = session.saveSamvadTokens(
      first,
      session.getSamvadSessionVersion(),
      controller.signal,
    );
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    await vi.waitFor(() => {
      expect(native.set).toHaveBeenCalledTimes(1);
    });
    controller.abort();
    gate.resolve(undefined);
    await rejected;
    expect(await session.loadSamvadTokens()).toBeNull();
    expect(native.data.has(key)).toBe(false);
  });

  it.each(['old tokens', 'invalid JSON'])(
    'ignores a stale disk read containing %s after login',
    async (value) => {
      const session = await import('./samvad-session.storage');
      const gate = deferred<string | null>();
      native.get.mockReturnValueOnce(gate.promise);
      const reading = session.loadSamvadTokens();
      await vi.waitFor(() => {
        expect(native.get).toHaveBeenCalledTimes(1);
      });
      await session.saveSamvadTokens(second);
      gate.resolve(value === 'old tokens' ? JSON.stringify(first) : '{broken');
      await expect(reading).resolves.toEqual(second);
      expect(native.data.get(key)).toBe(JSON.stringify(second));
      expect(native.remove).not.toHaveBeenCalled();
    },
  );

  it('cleans invalid disk data and returns an unauthenticated session', async () => {
    const session = await import('./samvad-session.storage');
    native.data.set(key, '[]');
    await expect(session.loadSamvadTokens()).resolves.toBeNull();
    expect(native.data.has(key)).toBe(false);
    expect(session.getSamvadSessionVersion()).toBe(0);
  });

  it('does not call the backend without credentials', async () => {
    const session = await import('./samvad-session.storage');
    const operation = vi.fn();
    await expect(
      session.withSamvadTokenRefresh(operation),
    ).rejects.toMatchObject({ status: 401 });
    expect(operation).not.toHaveBeenCalled();
    expect(native.refresh).not.toHaveBeenCalled();
  });

  it('fails closed when rotated credentials cannot be saved', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    native.set.mockRejectedValueOnce(new Error('Storage unavailable'));
    await expect(
      session.withSamvadTokenRefresh(() => Promise.reject(expired())),
    ).rejects.toThrow();
    expect(await session.loadSamvadTokens()).toBeNull();
    expect(native.data.has(key)).toBe(false);
  });

  it('bounds a hung refresh and ignores credentials arriving after its timeout', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    vi.useFakeTimers();
    const gate = deferred<SamvadTokens>();
    native.refresh.mockReturnValueOnce(gate.promise);
    const pending = session.withSamvadTokenRefresh(() =>
      Promise.reject(expired()),
    );
    const timedOut = expect(pending).rejects.toMatchObject({ status: 504 });
    await vi.waitFor(() => {
      expect(native.refresh).toHaveBeenCalledTimes(1);
    });
    await vi.advanceTimersByTimeAsync(15_000);
    await timedOut;
    gate.resolve(rotated);
    await Promise.resolve();
    expect(await session.loadSamvadTokens()).toEqual(first);
    expect(native.set).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed refresh responses without replacing durable credentials', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    native.refresh.mockResolvedValue({ accessToken: 'incomplete' });
    await expect(
      session.withSamvadTokenRefresh(() => Promise.reject(expired())),
    ).rejects.toMatchObject({ status: 502 });
    expect(await session.loadSamvadTokens()).toEqual(first);
  });

  it('does not let a stale clear or registration save replace the new account', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    const version = session.getSamvadSessionVersion();
    await session.saveSamvadTokens(second);
    await expect(session.clearSamvadTokens(version)).resolves.toBe(false);
    await expect(
      session.saveSamvadTokens(first, version),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(await session.loadSamvadTokens()).toEqual(second);
  });

  it('does not save a revoked pre-rotation token returned by an earlier request', async () => {
    const session = await import('./samvad-session.storage');
    await session.saveSamvadTokens(first);
    await session.withSamvadTokenRefresh((token) =>
      token === first.accessToken
        ? Promise.reject(expired())
        : Promise.resolve('success'),
    );
    await expect(session.saveSamvadTokens(first)).resolves.toEqual(rotated);
    expect(native.data.get(key)).toBe(JSON.stringify(rotated));
  });

  it('uses one credential authority for legacy and modern requests', async () => {
    const modern = await import('./samvad-session.storage');
    const legacy = await import('@/samvad/session');
    const { samvadApi } = await import('@/samvad/api');
    const { SamvadApiError: LegacyError } = await import('@/samvad/api');
    const gate = deferred<SamvadTokens>();
    const legacyRefresh = vi
      .spyOn(samvadApi, 'refresh')
      .mockReturnValue(gate.promise);
    await legacy.saveSamvadTokens(first);
    const oldRequest = legacy.withSamvadTokenRefresh(first, (token) =>
      token === first.accessToken
        ? Promise.reject(new LegacyError('Expired', 401))
        : Promise.resolve('legacy'),
    );
    await vi.waitFor(() => {
      expect(legacyRefresh).toHaveBeenCalledTimes(1);
    });
    const newRequest = modern.withSamvadTokenRefresh((token) =>
      token === first.accessToken
        ? Promise.reject(expired())
        : Promise.resolve('modern'),
    );
    gate.resolve(rotated);
    expect(await Promise.all([oldRequest, newRequest])).toEqual([
      { result: 'legacy', tokens: rotated },
      { result: 'modern', tokens: rotated },
    ]);
    expect(native.refresh).not.toHaveBeenCalled();
    legacyRefresh.mockRestore();
    await modern.saveSamvadTokens(second);
    const foreign = vi.fn();
    await expect(
      legacy.withSamvadTokenRefresh(first, foreign),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(foreign).not.toHaveBeenCalled();
  });
});
