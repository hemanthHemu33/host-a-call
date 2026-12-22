import type * as RuntimeConfig from '@/config/runtime';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createPolicyLoader,
  featureAllowed,
  policyBlock,
  type PolicyState,
} from './platform-policy.state';
import { validateAppIdentity } from './installed-app';
import type { SamvadAppConfig } from '@/features/auth/samvad-auth.api';
vi.mock('@/config/runtime', async (original) => ({
  ...(await original<typeof RuntimeConfig>()),
  mobileRuntimeConfig: {
    providerMode: 'staging',
    featureFlags: {
      videoCalls: true,
      referrals: true,
      analyticsEnabled: false,
    },
  },
}));
vi.mock('expo-application', () => ({
  nativeApplicationVersion: '1.2.3',
  nativeBuildVersion: '77',
}));
vi.mock('expo-constants', () => ({
  default: { expoConfig: { version: '1.2.3' } },
}));
const policy = (revision = 1): SamvadAppConfig => ({
  revision,
  serverTimeIso: '2026-12-05T00:00:00.000Z',
  maintenance: { active: false, message: 'Available' },
  featureFlags: { referrals: true, videoCalls: true, analyticsEnabled: true },
  update: {
    required: false,
    minimumVersion: '1.0.0',
    minimumBuild: null,
    url: '',
  },
});
const ready = () =>
  ({ phase: 'ready', policy: policy() }) satisfies PolicyState;
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { resolve, promise };
};
afterEach(() => vi.useRealTimers());
describe('installed binary identity', () => {
  it('uses native identity without falling back to bundle configuration', () => {
    expect(validateAppIdentity('android', '2.3.4', '77', '99.0.0')).toEqual({
      platform: 'android',
      version: '2.3.4',
      build: '77',
    });
    expect(() =>
      validateAppIdentity('android', null, '77', '99.0.0'),
    ).toThrow();
    expect(() => validateAppIdentity('ios', '2.3.4', null, '99.0.0')).toThrow();
    expect(validateAppIdentity('web', null, null, '1.2.3')).toEqual({
      platform: 'web',
      version: '1.2.3',
    });
  });
  it.each(['0', '2100000001', '1.2', 'wrong'])(
    'refuses Android build %s',
    (build) => {
      expect(() =>
        validateAppIdentity('android', '1.2.3', build, null),
      ).toThrow();
    },
  );
  it('accepts the bounded iOS build format and refuses invalid versions/platforms', () => {
    expect(validateAppIdentity('ios', '1.2.3', '1.2.0', null).build).toBe(
      '1.2.0',
    );
    expect(() =>
      validateAppIdentity('ios', '1.2.3', '1.2.3.4', null),
    ).toThrow();
    expect(() => validateAppIdentity('ios', 'beta', '1', null)).toThrow();
    expect(() => validateAppIdentity('windows', '1.2.3', '1', null)).toThrow();
  });
});
describe('policy routing and feature decisions', () => {
  it('blocks unknown/failed policy and update on direct routes; never promotes a disabled local feature', () => {
    expect(
      policyBlock(
        { phase: 'loading', policy: null },
        '/(customer)/home',
        false,
      ),
    ).toBe('loading');
    expect(
      policyBlock(
        { phase: 'error', policy: policy() },
        '/(customer)/add-money',
        false,
      ),
    ).toBe('error');
    const state = ready();
    state.policy.update.required = true;
    expect(policyBlock(state, '/(customer)/home', false)).toBe('update');
    expect(policyBlock(state, '/(auth)/login', false)).toBe('update');
    expect(featureAllowed('videoCalls', state)).toBe(false);
    expect(featureAllowed('analyticsEnabled', ready())).toBe(false);
  });
  it('blocks maintenance submissions and new upgrades but lets an existing call finish', () => {
    const state = ready();
    state.policy.maintenance.active = true;
    expect(policyBlock(state, '/(host)/withdrawal', false)).toBe('maintenance');
    expect(policyBlock(state, '/call/voice', true)).toBeNull();
    expect(policyBlock(state, '/call/voice', false)).toBe('maintenance');
    expect(featureAllowed('videoCalls', state)).toBe(false);
    expect(
      policyBlock({ phase: 'error', policy: null }, '/call/reconnecting', true),
    ).toBeNull();
  });
  it.each([
    '/link/payment-result',
    '/(host)/withdrawals/[payoutId]',
    '/(customer)/device-sessions',
    '/(host)/delete-account',
    '/(customer)/support-ticket/[ticketId]',
    '/call/report',
    '/call/summary',
    '/legal/privacy',
  ])('preserves security/recovery route %s during a policy outage', (route) => {
    expect(
      policyBlock({ phase: 'error', policy: null }, route, false),
    ).toBeNull();
  });
  it.each([
    '/(customer)/referrals',
    '/referral/[code]',
    '/(auth)/referral-code',
  ])('blocks disabled referral entry %s', (route) => {
    const state = ready();
    state.policy.featureFlags.referrals = false;
    expect(policyBlock(state, route, false)).toBe('feature');
    expect(featureAllowed('referrals', state)).toBe(false);
  });
});
describe('policy refresh lifecycle', () => {
  it('reuses a fresh policy during navigation and reloads after expiry', async () => {
    let now = 1_000;
    const load = vi
      .fn<(signal: AbortSignal) => Promise<SamvadAppConfig>>()
      .mockResolvedValue(policy(1));
    const runtime = createPolicyLoader(
      load,
      vi.fn(),
      () => now,
      () => now,
    );
    await runtime.refresh();
    now += 1_000;
    await runtime.ensureFresh();
    await runtime.ensureFresh();
    expect(load).toHaveBeenCalledTimes(1);
    now += 60_000;
    await runtime.ensureFresh();
    expect(load).toHaveBeenCalledTimes(2);
    runtime.stop();
  });
  it('keeps a fresh policy visible during foreground refresh and applies new maintenance immediately', async () => {
    vi.useFakeTimers();
    let now = 0;
    const next = deferred<SamvadAppConfig>();
    const load = vi
      .fn<(signal: AbortSignal) => Promise<SamvadAppConfig>>()
      .mockResolvedValueOnce(policy(1))
      .mockReturnValueOnce(next.promise);
    const write = vi.fn();
    const runtime = createPolicyLoader(load, write, () => now);
    await runtime.refresh();
    now = 10_000;
    runtime.invalidate();
    const refreshing = runtime.refresh(true);
    expect(write).toHaveBeenLastCalledWith({
      phase: 'ready',
      policy: policy(1),
    });
    const maintenance = policy(2);
    maintenance.maintenance = { active: true, message: 'Maintenance' };
    next.resolve(maintenance);
    await refreshing;
    expect(write).toHaveBeenLastCalledWith({
      phase: 'ready',
      policy: maintenance,
    });
    runtime.stop();
  });
  it('blocks after the original freshness deadline while a refresh is still pending', async () => {
    vi.useFakeTimers();
    let now = 0;
    const next = deferred<SamvadAppConfig>();
    const load = vi
      .fn<(signal: AbortSignal) => Promise<SamvadAppConfig>>()
      .mockResolvedValueOnce(policy(1))
      .mockReturnValueOnce(next.promise);
    const write = vi.fn();
    const runtime = createPolicyLoader(load, write, () => now);
    await runtime.refresh();
    now = 59_000;
    await vi.advanceTimersByTimeAsync(59_000);
    const refreshing = runtime.refresh(true);
    expect(write).toHaveBeenLastCalledWith({
      phase: 'ready',
      policy: policy(1),
    });
    now = 60_000;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(write).toHaveBeenLastCalledWith({
      phase: 'loading',
      policy: policy(1),
    });
    next.resolve(policy(2));
    await refreshing;
    expect(write).toHaveBeenLastCalledWith({
      phase: 'ready',
      policy: policy(2),
    });
    runtime.stop();
  });
  it('expires a cached policy after device sleep even if the monotonic clock pauses', async () => {
    vi.useFakeTimers();
    let monotonic = 1_000;
    let wall = 1_000_000;
    const load = vi
      .fn<(signal: AbortSignal) => Promise<SamvadAppConfig>>()
      .mockResolvedValueOnce(policy(1));
    const write = vi.fn();
    const runtime = createPolicyLoader(
      load,
      write,
      () => monotonic,
      () => wall,
    );
    await runtime.refresh();
    monotonic += 1_000;
    wall += 61_000;
    runtime.invalidate();
    expect(write).toHaveBeenLastCalledWith({
      phase: 'loading',
      policy: policy(1),
    });
    runtime.stop();
  });
  it('invalidates the cached policy if the device wall clock moves backwards', async () => {
    let monotonic = 1_000;
    let wall = 1_000_000;
    const write = vi.fn();
    const runtime = createPolicyLoader(
      () => Promise.resolve(policy(1)),
      write,
      () => monotonic,
      () => wall,
    );
    await runtime.refresh();
    monotonic += 1_000;
    wall -= 1;
    runtime.invalidate();
    expect(write).toHaveBeenLastCalledWith({
      phase: 'loading',
      policy: policy(1),
    });
    runtime.stop();
  });
  it('deduplicates refresh and ignores an older response after foreground/link invalidation', async () => {
    const first = deferred<SamvadAppConfig>();
    const second = deferred<SamvadAppConfig>();
    const load = vi
      .fn<(signal: AbortSignal) => Promise<SamvadAppConfig>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const write = vi.fn();
    const runtime = createPolicyLoader(load, write);
    const old = runtime.refresh();
    expect(runtime.refresh()).toBe(old);
    const next = runtime.refresh(true);
    expect(load.mock.calls[0]?.[0].aborted).toBe(true);
    second.resolve(policy(2));
    await next;
    first.resolve(policy(1));
    await old;
    expect(write).toHaveBeenLastCalledWith({
      phase: 'ready',
      policy: policy(2),
    });
    runtime.stop();
  });
  it('does not apply a result after stop, and fails closed on errors and revision rollback', async () => {
    const load = vi
      .fn<(signal: AbortSignal) => Promise<SamvadAppConfig>>()
      .mockResolvedValueOnce(policy(2))
      .mockResolvedValueOnce(policy(1))
      .mockRejectedValueOnce(new Error('offline'));
    const write = vi.fn();
    const runtime = createPolicyLoader(load, write);
    await runtime.refresh();
    await runtime.refresh();
    expect(write).toHaveBeenLastCalledWith({
      phase: 'error',
      policy: policy(2),
    });
    await runtime.refresh();
    expect(write).toHaveBeenLastCalledWith({
      phase: 'error',
      policy: policy(2),
    });
    const pending = deferred<SamvadAppConfig>();
    load.mockReturnValueOnce(pending.promise);
    const work = runtime.refresh();
    runtime.stop();
    write.mockClear();
    pending.resolve(policy(3));
    await work;
    expect(write).not.toHaveBeenCalled();
  });
  it('expires unrefreshed policy within 60 seconds from request start, including loading time', async () => {
    vi.useFakeTimers();
    let now = 0;
    const pending = deferred<SamvadAppConfig>();
    const write = vi.fn();
    const runtime = createPolicyLoader(
      () => pending.promise,
      write,
      () => now,
    );
    const work = runtime.refresh();
    now = 10_000;
    pending.resolve(policy());
    await work;
    await vi.advanceTimersByTimeAsync(49_999);
    expect(write).toHaveBeenLastCalledWith({
      phase: 'ready',
      policy: policy(),
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(write).toHaveBeenLastCalledWith({
      phase: 'error',
      policy: policy(),
    });
    runtime.stop();
  });
});
