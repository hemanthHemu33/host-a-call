import React, { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react-native';
import type * as Runtime from '@/config/runtime';
import { initialAuthStore, useAuthStore } from '@/store/auth.store';
import {
  clearSamvadTokens,
  loadSamvadTokens,
  saveSamvadTokens,
} from './samvad-session.storage';
import { requestProfileForAccount } from './profile-request';
import {
  useProfileFormSession,
  useProfileMutationScope,
} from './profile-mutation-scope';

const focus = vi.hoisted(() => ({ blur: null as (() => void) | null }));
vi.mock('expo-router', () => ({
  useFocusEffect: (effect: () => (() => void) | undefined) => {
    React.useEffect(() => {
      const release = effect();
      focus.blur = release ?? null;
      return release;
    }, [effect]);
  },
}));
vi.mock('@/config/runtime', async (original) => {
  const actual = await original<typeof Runtime>();
  return {
    ...actual,
    mobileRuntimeConfig: {
      ...actual.mobileRuntimeConfig,
      providerMode: 'staging',
    },
  };
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const flush = async () => {
  for (let index = 0; index < 6; index++) await Promise.resolve();
};

describe('profile mutation ownership and cancellation', () => {
  let view: Awaited<ReturnType<typeof render>> | undefined;
  let scope: ReturnType<typeof useProfileMutationScope>;
  let sequence = 0;
  async function signIn(userId: string) {
    await saveSamvadTokens({
      accessToken: `access-${userId}-${String(++sequence)}`,
      refreshToken: `refresh-${userId}-${String(sequence)}`,
      tokenType: 'Bearer',
    });
    useAuthStore.setState({
      ...initialAuthStore,
      sessionId: userId,
      role: 'host',
    });
  }
  beforeEach(async () => {
    await clearSamvadTokens();
    await signIn('host-a');
    focus.blur = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('Unexpected external transport.'))),
    );
  });
  afterEach(async () => {
    await view?.unmount();
    view = undefined;
    await clearSamvadTokens();
    useAuthStore.setState(initialAuthStore);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  async function show() {
    function Probe() {
      const owner = useProfileFormSession();
      scope = useProfileMutationScope(owner.userId, 'host', owner.version);
      return null;
    }
    view = await render(<Probe />);
  }
  function begin() {
    const task = scope.begin();
    if (!task) throw new Error('Expected a current focused profile task.');
    return task;
  }
  it('allows one task and preserves the captured account through each operation', async () => {
    await show();
    const task = begin();
    expect(task.signal.aborted).toBe(false);
    expect(scope.begin()).toBeNull();
    const operation = vi.fn((token: string, signal: AbortSignal) =>
      Promise.resolve({ token, aborted: signal.aborted }),
    );
    const result = await task.request(operation);
    expect(result.token).toContain('access-host-a');
    expect(result.aborted).toBe(false);
    task.assertCurrent();
    task.finish();
    expect(task.signal.aborted).toBe(true);
    expect(task.isCurrent()).toBe(false);
    expect(scope.begin()).not.toBeNull();
  });
  it('aborts an in-flight transport and ignores its late completion on blur', async () => {
    await show();
    const task = begin();
    const late = deferred<string>();
    let signal: AbortSignal | undefined;
    const pending = task.request((_token, value) => {
      signal = value;
      return late.promise;
    });
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    await flush();
    focus.blur?.();
    await rejected;
    expect(signal?.aborted).toBe(true);
    expect(scope.begin()).toBeNull();
    late.resolve('obsolete');
    await flush();
    expect(task.isCurrent()).toBe(false);
  });
  it('aborts an active task when its component unmounts', async () => {
    await show();
    const task = begin();
    const late = deferred<string>();
    const pending = task.request(() => late.promise);
    const rejected = expect(pending).rejects.toMatchObject({
      name: 'AbortError',
    });
    await flush();
    await view?.unmount();
    view = undefined;
    await rejected;
    late.resolve('late');
    await flush();
    expect(task.isCurrent()).toBe(false);
  });
  it('does not reuse an old task after signing into B and then A again', async () => {
    await show();
    const task = begin();
    await act(async () => {
      await signIn('host-b');
    });
    await act(async () => {
      await signIn('host-a');
    });
    const operation = vi.fn(() => Promise.resolve('wrong session'));
    await expect(task.request(operation)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(operation).not.toHaveBeenCalled();
  });
  it('does not let an old completion clear the new account task', async () => {
    await show();
    const old = begin();
    await act(async () => {
      await signIn('host-b');
    });
    const current = begin();
    old.finish();
    expect(current.isCurrent()).toBe(true);
    expect(scope.begin()).toBeNull();
    current.finish();
  });
  it('rejects role changes and mismatched owners before any request', async () => {
    await show();
    const task = begin();
    act(() => {
      useAuthStore.setState({ role: 'customer' });
    });
    const operation = vi.fn(() => Promise.resolve('unowned'));
    await expect(task.request(operation)).rejects.toMatchObject({
      name: 'AbortError',
    });
    await expect(
      requestProfileForAccount('host-b', 'host', operation),
    ).rejects.toMatchObject({ name: 'AbortError' });
    await expect(
      requestProfileForAccount(null, 'host', operation),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(operation).not.toHaveBeenCalled();
  });
  it('settles the caller after fifteen seconds even if transport ignores abort', async () => {
    await show();
    vi.useFakeTimers();
    const task = begin();
    const late = deferred<string>();
    let signal: AbortSignal | undefined;
    const pending = task.request((_token, value) => {
      signal = value;
      return late.promise;
    });
    const rejected = expect(pending).rejects.toThrow('timed out');
    await flush();
    await vi.advanceTimersByTimeAsync(15_000);
    await rejected;
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(task.isCurrent()).toBe(true);
    task.finish();
    late.resolve('late');
    await flush();
    expect((await loadSamvadTokens())?.accessToken).toContain('access-host-a');
  });
  it('does not start a request with an already cancelled signal', async () => {
    const controller = new AbortController();
    controller.abort();
    const operation = vi.fn(() => Promise.resolve('late'));
    await expect(
      requestProfileForAccount('host-a', 'host', operation, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(operation).not.toHaveBeenCalled();
  });
  it('does not send a second save step after the first acknowledgement belongs to an obsolete account', async () => {
    await show();
    const task = begin();
    await expect(
      task.request(() => Promise.resolve('profile saved')),
    ).resolves.toBe('profile saved');
    await act(async () => {
      await signIn('host-b');
    });
    const upi = vi.fn(() => Promise.resolve('should not send'));
    await expect(task.request(upi)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(upi).not.toHaveBeenCalled();
  });
});
