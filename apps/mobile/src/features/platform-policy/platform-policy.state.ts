import { create } from 'zustand';
import { mobileRuntimeConfig } from '@/config/runtime';
import type { SamvadAppConfig } from '@/features/auth/samvad-auth.api';

export type PolicyState = {
  phase: 'loading' | 'ready' | 'error';
  policy: SamvadAppConfig | null;
};
export const usePlatformPolicy = create<PolicyState>(() => ({
  phase: 'loading',
  policy: null,
}));
export type PolicyFeature = keyof SamvadAppConfig['featureFlags'];
export const policyEnabled = mobileRuntimeConfig.providerMode !== 'mock';
export function featureAllowed(
  feature: PolicyFeature,
  state = usePlatformPolicy.getState(),
) {
  if (!mobileRuntimeConfig.featureFlags[feature]) return false;
  if (!policyEnabled) return true;
  return (
    state.phase === 'ready' &&
    state.policy !== null &&
    !state.policy.maintenance.active &&
    !state.policy.update.required &&
    state.policy.featureFlags[feature]
  );
}
export const usePolicyFeature = (feature: PolicyFeature) =>
  usePlatformPolicy((state) => featureAllowed(feature, state));

// Kept explicit so a future write route cannot accidentally inherit an exemption.
const recoveryRoutes = new Set([
  '/(auth)/login',
  '/(auth)/otp',
  '/(auth)/blocked-account',
  '/(auth)/suspended-account',
  '/account-status',
  '/(customer)/device-sessions',
  '/(host)/device-sessions',
  '/(customer)/delete-account',
  '/(host)/delete-account',
  '/link/payment-result',
  '/call/summary',
  '/call/report',
  '/call/incoming',
  '/call/outgoing',
  '/(customer)/payment-states',
  '/(host)/withdrawals/[payoutId]',
  '/(customer)/support-ticket/[ticketId]',
  '/(host)/support-ticket/[ticketId]',
  '/link/support-ticket/[ticketId]',
]);
export function policyBlock(
  state: PolicyState,
  route: string,
  continuingCall: boolean,
): 'loading' | 'error' | 'update' | 'maintenance' | 'feature' | null {
  if (!policyEnabled) return null;
  if (
    continuingCall &&
    ['/call/voice', '/call/video', '/call/reconnecting'].includes(route)
  )
    return null;
  if (
    state.phase === 'ready' &&
    state.policy?.update.required &&
    ['/(auth)/login', '/(auth)/otp'].includes(route)
  )
    return 'update';
  // Recovery and safety stay usable when policy cannot be fetched.
  if (
    recoveryRoutes.has(route) ||
    route.startsWith('/legal/') ||
    /^\/\((customer|host)\)\/(support(?:\/.*)?|blocked-users|notifications(?:\/.*)?)$/.test(
      route,
    )
  )
    return null;
  if (state.phase !== 'ready') return state.phase;
  if (state.policy === null) return 'error';
  if (state.policy?.update.required) return 'update';
  if (state.policy?.maintenance.active) return 'maintenance';
  if (
    (route.includes('/referrals') ||
      route.startsWith('/referral/') ||
      route === '/(auth)/referral-code') &&
    !featureAllowed('referrals', state)
  )
    return 'feature';
  return null;
}

export function createPolicyLoader(
  load: (signal: AbortSignal) => Promise<SamvadAppConfig>,
  write: (state: PolicyState) => void,
  clock = () => performance.now(),
  wallClock = () => Date.now(),
) {
  let controller: AbortController | null = null;
  let pending: Promise<void> | null = null;
  let current: SamvadAppConfig | null = null;
  let startedAt = 0;
  let wallStartedAt = 0;
  let expiresAt = 0;
  let wallExpiresAt = 0;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  const isFresh = () => {
    const now = clock();
    const wall = wallClock();
    return (
      current !== null &&
      now >= startedAt &&
      now < expiresAt &&
      wall >= wallStartedAt &&
      wall < wallExpiresAt
    );
  };
  const cancelPending = () => {
    controller?.abort();
    controller = null;
    pending = null;
  };
  const invalidate = () => {
    cancelPending();
    if (isFresh()) return;
    clearTimeout(expiry);
    expiresAt = 0;
    wallExpiresAt = 0;
    write({ phase: 'loading', policy: current });
  };
  const stop = () => {
    cancelPending();
    clearTimeout(expiry);
    expiresAt = 0;
    wallExpiresAt = 0;
    write({ phase: 'loading', policy: current });
  };
  const refresh = (force = false): Promise<void> => {
    if (force) invalidate();
    if (pending) return pending;
    const request = new AbortController();
    controller = request;
    const started = clock();
    const wallStarted = wallClock();
    if (!isFresh()) {
      clearTimeout(expiry);
      expiresAt = 0;
      wallExpiresAt = 0;
      write({ phase: 'loading', policy: current });
    }
    const work = (async () => {
      try {
        const policy = await load(request.signal);
        if (controller !== request || request.signal.aborted) return;
        if (
          policy.revision < (current?.revision ?? 0) ||
          clock() < started ||
          clock() - started >= 60_000 ||
          wallClock() < wallStarted ||
          wallClock() - wallStarted >= 60_000
        )
          throw new Error('Policy response is stale.');
        current = policy;
        startedAt = started;
        wallStartedAt = wallStarted;
        expiresAt = started + 60_000;
        wallExpiresAt = wallStarted + 60_000;
        write({ phase: 'ready', policy });
        clearTimeout(expiry);
        expiry = setTimeout(
          () => {
            expiresAt = 0;
            wallExpiresAt = 0;
            write({ phase: pending ? 'loading' : 'error', policy: current });
          },
          Math.max(
            0,
            Math.min(expiresAt - clock(), wallExpiresAt - wallClock()),
          ),
        );
      } catch {
        if (controller === request && !request.signal.aborted) {
          expiresAt = 0;
          wallExpiresAt = 0;
          clearTimeout(expiry);
          write({ phase: 'error', policy: current });
        }
      } finally {
        if (controller === request) {
          controller = null;
          pending = null;
        }
      }
    })();
    pending = work;
    return work;
  };
  const ensureFresh = () => (isFresh() ? Promise.resolve() : refresh());
  return { refresh, ensureFresh, invalidate, stop };
}
