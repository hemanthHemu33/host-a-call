import React, { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  QueryClient,
  QueryClientProvider,
  notifyManager,
} from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react-native';
import type * as Runtime from '@/config/runtime';
import { initialAuthStore, useAuthStore } from '@/store/auth.store';
import {
  clearSamvadTokens,
  saveSamvadTokens,
  getSamvadSessionVersion,
} from '@/features/auth/samvad-session.storage';
import { getSafetyReports } from '@/features/safety/safety.api';
import { useCustomerProfileSettingsQuery } from './customer-account.hooks';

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
const response = {
  user: { id: 'caller-query', role: 'CALLER' },
  profile: {
    displayName: 'Query caller',
    avatarUrl: 'asset://connecto/customer-avatar/male/01',
    gender: 'MALE',
    ageConfirmed: true,
    joinedAt: '2026-01-01T00:00:00.000Z',
    preferredLanguages: ['English'],
    conversationIntents: [],
    stateCity: '',
  },
};

describe('Caller owner profile query', () => {
  let view: Awaited<ReturnType<typeof render>> | undefined;
  let client: QueryClient;
  let current: ReturnType<typeof useCustomerProfileSettingsQuery>;
  beforeEach(async () => {
    useAuthStore.setState({
      ...initialAuthStore,
      sessionId: response.user.id,
      role: 'customer',
    });
    await clearSamvadTokens();
    await saveSamvadTokens({
      accessToken: 'synthetic-query-access',
      refreshToken: 'synthetic-query-refresh',
      tokenType: 'Bearer',
    });
    client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    notifyManager.setScheduler((callback) => {
      act(() => {
        callback();
      });
    });
  });
  afterEach(async () => {
    await view?.unmount();
    client.clear();
    await clearSamvadTokens();
    useAuthStore.setState(initialAuthStore);
    notifyManager.setScheduler((callback) => {
      setTimeout(callback, 0);
    });
    vi.unstubAllGlobals();
  });
  async function show(dateOfBirth: unknown, preferredLanguages = ['English']) {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ...response,
            profile: { ...response.profile, dateOfBirth, preferredLanguages },
          }),
          { status: 200 },
        ),
      ),
    );
    function Probe() {
      current = useCustomerProfileSettingsQuery();
      return null;
    }
    view = await render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
  }
  it.each(['2000-01-01', '2000-01-01T00:00:00.000Z'])(
    'maps actual DOB into the existing locked details: %s',
    async (dateOfBirth) => {
      await show(dateOfBirth);
      await waitFor(() => {
        expect(current.data?.dateOfBirthIso).toBe('2000-01-01');
      });
    },
  );
  it('keeps an absent DOB missing instead of inventing one', async () => {
    await show(null);
    await waitFor(() => {
      expect(current.isSuccess).toBe(true);
    });
    expect(current.data?.dateOfBirthIso).toBeUndefined();
  });
  it('rejects malformed stored DOB instead of silently treating it as absent', async () => {
    await show('2000-02-30');
    await waitFor(() => {
      expect(current.isError).toBe(true);
    });
    expect(current.data).toBeUndefined();
  });
  it('rejects unsupported stored languages instead of silently discarding them', async () => {
    await show(null, ['Unsupported language']);
    await waitFor(() => {
      expect(current.isError).toBe(true);
    });
    expect(current.data).toBeUndefined();
  });
  it('binds the profile report reader to its captured account and forwards cancellation', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(
        new Response(JSON.stringify({ items: [], nextCursor: null }), {
          status: 200,
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const result = await getSafetyReports(undefined, undefined, 5, {
      userId: response.user.id,
      role: 'customer',
      version: getSamvadSessionVersion(),
    });
    expect(result.items).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toEqual(
      expect.stringContaining('safety/reports?limit=5'),
    );
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });
  it('does not start a profile report read after replacement credentials arrive', async () => {
    const owner = {
      userId: response.user.id,
      role: 'customer' as const,
      version: getSamvadSessionVersion(),
    };
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await saveSamvadTokens({
      accessToken: 'synthetic-replacement-access',
      refreshToken: 'synthetic-replacement-refresh',
      tokenType: 'Bearer',
    });
    await expect(
      getSafetyReports(undefined, undefined, 5, owner),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
