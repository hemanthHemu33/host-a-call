import { describe, expect, it, vi } from 'vitest';
import { AppState } from 'react-native';
import { focusManager } from '@tanstack/react-query';

import { queryKeys } from '@connecto/domain';

import {
  createMobileQueryClient,
  installAuthQueryIsolation,
  installReactNativeQueryManagers,
  invalidateDomainQueries,
} from './query-client';
import { useAuthStore } from '@/store/auth.store';

describe('mobile query client', () => {
  it('clears private cached data when only the principal role changes', () => {
    const original = {
      sessionId: useAuthStore.getState().sessionId,
      role: useAuthStore.getState().role,
    };
    useAuthStore.setState({ sessionId: 'same-account', role: 'host' });
    const client = createMobileQueryClient();
    const stop = installAuthQueryIsolation(client);
    try {
      client.setQueryData(['host-rank', 'same-account'], { private: true });
      useAuthStore.setState({ role: 'customer' });
      expect(
        client.getQueryData(['host-rank', 'same-account']),
      ).toBeUndefined();
    } finally {
      stop();
      client.clear();
      useAuthStore.setState(original);
    }
  });

  it('aborts an old role read and does not cache its late response', async () => {
    const original = {
      sessionId: useAuthStore.getState().sessionId,
      role: useAuthStore.getState().role,
    };
    useAuthStore.setState({ sessionId: 'same-account', role: 'host' });
    const client = createMobileQueryClient();
    const stop = installAuthQueryIsolation(client);
    const pending: { signal?: AbortSignal; resolve?: (value: string) => void } =
      {};
    try {
      const result = client
        .fetchQuery({
          queryKey: ['host-rank', 'same-account'],
          queryFn: ({ signal }) => {
            pending.signal = signal;
            return new Promise<string>((resolve) => {
              pending.resolve = resolve;
            });
          },
        })
        .then(
          () => 'completed',
          () => 'cancelled',
        );
      await Promise.resolve();
      expect(pending.signal?.aborted).toBe(false);
      useAuthStore.setState({ role: 'customer' });
      expect(pending.signal?.aborted).toBe(true);
      expect(await result).toBe('cancelled');
      pending.resolve?.('old-role-data');
      await Promise.resolve();
      expect(
        client.getQueryData(['host-rank', 'same-account']),
      ).toBeUndefined();
    } finally {
      stop();
      client.clear();
      useAuthStore.setState(original);
    }
  });

  it('keeps cache when identity and role are unchanged by an ordinary state update', () => {
    const original = useAuthStore.getState().customerRouteTarget;
    const client = createMobileQueryClient();
    const stop = installAuthQueryIsolation(client);
    try {
      client.setQueryData(['owned-data'], { retained: true });
      useAuthStore.setState({ customerRouteTarget: 'home' });
      expect(client.getQueryData(['owned-data'])).toEqual({ retained: true });
    } finally {
      stop();
      client.clear();
      useAuthStore.setState({ customerRouteTarget: original });
    }
  });
  it('starts paused when native state is background and observes the first active event', () => {
    const original = AppState.currentState;
    AppState.currentState = 'background';
    const remove = vi.fn();
    const listen = vi
      .spyOn(AppState, 'addEventListener')
      .mockReturnValue({ remove });
    const stop = installReactNativeQueryManagers();
    try {
      expect(focusManager.isFocused()).toBe(false);
      listen.mock.calls[0]?.[1]('active');
      expect(focusManager.isFocused()).toBe(true);
    } finally {
      stop();
      expect(remove).toHaveBeenCalledOnce();
      listen.mockRestore();
      AppState.currentState = original;
      focusManager.setFocused(undefined);
    }
  });
  it.each(['payment', 'wallet'] as const)(
    'refreshes the Home wallet snapshot after %s changes without invalidating discovery filters',
    async (scope) => {
      const queryClient = createMobileQueryClient();
      const home = ['discovery', 'home', 'caller_one', 'context'];
      const filters = ['discovery', 'home', 'caller_one', 'metadata'];
      const hosts = [
        'discovery',
        'home',
        'caller_one',
        { language: 'English' },
      ];
      const legacy = ['discovery', 'home', 'caller_legacy'];
      queryClient.setQueryData(home, { wallet: { balance: 1000 } });
      queryClient.setQueryData(filters, { languages: ['English'] });
      queryClient.setQueryData(hosts, { pages: [], pageParams: [] });
      queryClient.setQueryData(legacy, { wallet: { balance: 1000 } });
      await invalidateDomainQueries(queryClient, scope);
      expect(queryClient.getQueryState(home)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(filters)?.isInvalidated).toBe(false);
      expect(queryClient.getQueryState(hosts)?.isInvalidated).toBe(false);
      expect(queryClient.getQueryState(legacy)?.isInvalidated).toBe(true);
    },
  );
  it.each(['payment', 'wallet'] as const)(
    'refreshes active call preflight after %s changes',
    async (scope) => {
      const client = createMobileQueryClient();
      const target = ['discovery', 'call-target', 'caller_one', 'host_one'];
      client.setQueryData(target, { wallet: { balance: 1000 } });
      await invalidateDomainQueries(client, scope);
      expect(client.getQueryState(target)?.isInvalidated).toBe(true);
    },
  );
  it('invalidates related wallet queries through domain policy', async () => {
    const queryClient = createMobileQueryClient();
    queryClient.setQueryData(queryKeys.wallet.detail('customer_1'), {
      balance: 1,
    });

    await invalidateDomainQueries(queryClient, 'wallet');

    expect(
      queryClient.getQueryState(queryKeys.wallet.detail('customer_1'))
        ?.isInvalidated,
    ).toBe(true);
  });

  it('drops cached caller data whenever the authenticated account changes', () => {
    const originalSessionId = useAuthStore.getState().sessionId;
    const queryClient = createMobileQueryClient();
    const stop = installAuthQueryIsolation(queryClient);
    try {
      queryClient.setQueryData(
        ['customer-account', 'support-tickets', 'caller-a'],
        [{ id: 'private-ticket' }],
      );
      useAuthStore.setState({ sessionId: 'caller-b' });
      expect(
        queryClient.getQueryData([
          'customer-account',
          'support-tickets',
          'caller-a',
        ]),
      ).toBeUndefined();
    } finally {
      stop();
      useAuthStore.setState({ sessionId: originalSessionId });
    }
  });
});
