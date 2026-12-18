import React, { act, useEffect, useState } from 'react';
import {
  notifyManager,
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiscoveryHome, DiscoveryHost } from './discovery.types';
import type { DiscoveryFilters } from './discovery.models';

const api = vi.hoisted(() => ({
  home: vi.fn(),
  page: vi.fn(),
  target: vi.fn(),
  metadata: vi.fn(),
}));
vi.mock('./discovery.adapters', () => ({
  loadDiscoveryContext: api.home,
  loadDiscoveryPage: api.page,
  loadDiscoveryCallTarget: api.target,
  loadDiscoveryFilterPage: api.metadata,
}));

import {
  useDiscoveryHomeQuery,
  useDiscoveryCallTargetQuery,
} from './discovery.hooks';
import { defaultDiscoveryFilters } from './discovery.models';
import { discoveryContinuationDelayMs } from './discovery.continuation';
import { resetAuthStore, useAuthStore } from '@/store/auth.store';
import { invalidateDomainQueries } from '@/data/query-client';

const cursor = '111111111111111111111111';
const host = (id: string): DiscoveryHost => ({
  id,
  displayName: id,
  language: 'English',
  languages: ['English'],
  availability: 'online',
  rank: 'bronze',
  rating: null,
  voiceRate: { currency: 'INR', amountPaise: 500 },
  videoRate: { currency: 'INR', amountPaise: 1000 },
});
const home: DiscoveryHome = {
  hosts: [host('first')],
  nextCursor: cursor,
  filters: { languages: ['English'], intents: ['Friendship'] },
  preferredLanguages: ['English'],
  wallet: {
    id: 'owned-wallet',
    balance: { currency: 'INR', amountPaise: 1500 },
  },
};
let query: ReturnType<typeof useDiscoveryHomeQuery>;
let client: QueryClient;
let view: Awaited<ReturnType<typeof render>> | undefined;
let changeFilters: (filters: DiscoveryFilters) => void;
let targetQuery: ReturnType<typeof useDiscoveryCallTargetQuery>;

function TargetHarness({ hostId }: { hostId?: string }) {
  const result = useDiscoveryCallTargetQuery(hostId);
  useEffect(() => {
    targetQuery = result;
  });
  return null;
}

function Harness({
  filters = defaultDiscoveryFilters,
  enabled = true,
}: {
  filters?: DiscoveryFilters;
  enabled?: boolean;
}) {
  const [activeFilters, setActiveFilters] = useState(filters);
  const result = useDiscoveryHomeQuery(activeFilters, null, enabled);
  useEffect(() => {
    query = result;
    changeFilters = setActiveFilters;
  }, [result]);
  return null;
}

async function mount(filters = defaultDiscoveryFilters, enabled = true) {
  view = await render(
    <QueryClientProvider client={client}>
      <Harness filters={filters} enabled={enabled} />
    </QueryClientProvider>,
  );
}

describe('account-scoped discovery pagination', () => {
  beforeEach(() => {
    notifyManager.setNotifyFunction((callback) => {
      act(callback);
    });
    resetAuthStore();
    useAuthStore.setState({ sessionId: 'caller-A', role: 'customer' });
    client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    api.home.mockReset().mockResolvedValue(home);
    api.metadata.mockReset().mockResolvedValue({
      ...home.filters,
      nextCursor: null,
      mode: 'catalog',
    });
    api.target
      .mockReset()
      .mockResolvedValue({ host: host('later-host'), wallet: home.wallet });
    api.page
      .mockReset()
      .mockResolvedValueOnce({ hosts: home.hosts, nextCursor: cursor })
      .mockResolvedValue({
        hosts: [host('first'), host('second')],
        nextCursor: null,
      });
  });
  afterEach(async () => {
    await view?.unmount();
    await act(async () => {
      await client.cancelQueries();
      client.clear();
      resetAuthStore();
    });
    notifyManager.setNotifyFunction((callback) => {
      callback();
    });
    onlineManager.setOnline(true);
    vi.useRealTimers();
  });

  it('appends and deduplicates pages without fetching wallet/profile again', async () => {
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts).toHaveLength(1);
    });
    await act(async () => {
      await query.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.data?.hosts.map((item) => item.id)).toEqual([
        'first',
        'second',
      ]);
    });
    expect(query.data?.wallet.id).toBe('owned-wallet');
    expect(query.hasNextPage).toBe(false);
    expect(api.home).toHaveBeenCalledTimes(1);
    expect(api.metadata).toHaveBeenCalledTimes(1);
    expect(api.page).toHaveBeenCalledWith(
      {},
      cursor,
      expect.any(AbortSignal),
      undefined,
    );
  });

  it('retains at most 250 Hosts while recovering all earlier and later ranges', async () => {
    const id = (index: number) => index.toString(16).padStart(24, '0');
    api.page
      .mockReset()
      .mockImplementation(
        (
          _filters: unknown,
          after: string | undefined,
          _signal: AbortSignal,
          before: string | undefined,
        ) => {
          const index = before
            ? Number.parseInt(before, 16) - 1
            : after
              ? Number.parseInt(after, 16)
              : 0;
          return Promise.resolve({
            hosts: Array.from({ length: 50 }, (_, i) =>
              host(`Host ${String(index * 50 + i)}`),
            ),
            previousCursor: index === 0 ? null : id(index),
            nextCursor: index === 11 ? null : id(index + 1),
          });
        },
      );
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts).toHaveLength(50);
    });
    const seen = new Set(query.data?.hosts.map((item) => item.id));
    for (let index = 1; index < 12; index += 1) {
      await act(async () => {
        await query.fetchNextPage();
      });
      await waitFor(() => {
        expect(query.data?.hosts.at(-1)?.id).toBe(
          `Host ${String(index * 50 + 49)}`,
        );
      });
      query.data?.hosts.forEach((item) => seen.add(item.id));
      expect(query.data?.hosts.length).toBeLessThanOrEqual(250);
    }
    expect(seen.size).toBe(600);
    expect(query.hasNextPage).toBe(false);
    for (let index = 6; index >= 0; index -= 1) {
      await act(async () => {
        await query.fetchPreviousPage();
      });
      await waitFor(() => {
        expect(query.data?.hosts[0]?.id).toBe(`Host ${String(index * 50)}`);
      });
      expect(query.data?.hosts.length).toBeLessThanOrEqual(250);
    }
    expect(query.hasPreviousPage).toBe(false);
    expect(query.continuationIsPrevious).toBe(true);
    await act(async () => {
      await query.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.data?.hosts.at(-1)?.id).toBe('Host 299');
    });
    expect(query.continuationIsPrevious).toBe(false);
    expect(api.home).toHaveBeenCalledOnce();
    expect(api.metadata).toHaveBeenCalledOnce();
    process.stdout.write(
      'DISCOVERY_ACTIVE_WINDOW ' +
        JSON.stringify({
          traversed: seen.size,
          retained: query.data?.hosts.length,
          earlierRecovered: true,
        }) +
        '\n',
    );
  });

  it('compacts empty later ranges without evicting every already loaded Host', async () => {
    const id = (index: number) => index.toString(16).padStart(24, '0');
    let index = 0;
    api.page.mockReset().mockImplementation(() => {
      const current = index++;
      return Promise.resolve({
        hosts: current === 0 ? [host('kept')] : [],
        previousCursor: current === 0 ? null : id(current),
        nextCursor: current === 12 ? null : id(current + 1),
      });
    });
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts[0]?.id).toBe('kept');
    });
    for (let page = 1; page <= 12; page += 1) {
      await act(async () => {
        await query.fetchNextPage();
      });
      await waitFor(() => {
        expect(query.data?.nextCursor).toBe(page === 12 ? null : id(page + 1));
      });
      expect(query.data?.hosts.map((item) => item.id)).toEqual(['kept']);
    }
    expect(query.needsContinuation).toBe(true);
    expect(query.hasContinuationPage).toBe(false);
    expect(query.hasPreviousPage).toBe(false);
    expect(api.page).toHaveBeenCalledTimes(13);
  });

  it('advances empty reverse ranges without losing every loaded Host', async () => {
    const id = (index: number) => index.toString(16).padStart(24, '0');
    api.page
      .mockReset()
      .mockImplementation(
        (
          _filters: unknown,
          after: string | undefined,
          _signal: AbortSignal,
          before: string | undefined,
        ) => {
          const index = before
            ? Number.parseInt(before, 16) - 1
            : after
              ? Number.parseInt(after, 16)
              : 0;
          return Promise.resolve({
            hosts: before
              ? []
              : Array.from({ length: 50 }, (_, i) =>
                  host(`Host ${String(index * 50 + i)}`),
                ),
            previousCursor: index === 0 ? null : id(index),
            nextCursor: index === 6 ? null : id(index + 1),
          });
        },
      );
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts).toHaveLength(50);
    });
    for (let index = 1; index <= 6; index += 1) {
      await act(async () => {
        await query.fetchNextPage();
      });
      await waitFor(() => {
        expect(query.data?.hosts.at(-1)?.id).toBe(
          `Host ${String(index * 50 + 49)}`,
        );
      });
    }
    await act(async () => {
      await query.fetchPreviousPage();
    });
    await waitFor(() => {
      expect(query.continuationCursor).toBe(id(1));
    });
    expect(query.needsContinuation).toBe(true);
    expect(query.hasContinuationPage).toBe(true);
    expect(query.data?.hosts.length).toBeGreaterThan(0);
    await act(async () => {
      await query.fetchContinuationPage();
    });
    await waitFor(() => {
      expect(query.hasPreviousPage).toBe(false);
    });
    expect(query.hasContinuationPage).toBe(false);
    expect(query.data?.hosts.length).toBeGreaterThan(0);
    expect(query.data?.hosts.length).toBeLessThanOrEqual(250);
    expect(query.hasNextPage).toBe(true);
  });

  it('starts Host refresh at the beginning and preserves a compacted range through failure', async () => {
    api.page
      .mockReset()
      .mockResolvedValueOnce({
        hosts: [host('kept')],
        previousCursor: null,
        nextCursor: cursor,
      })
      .mockResolvedValueOnce({
        hosts: [],
        previousCursor: cursor,
        nextCursor: null,
      });
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts[0]?.id).toBe('kept');
    });
    await act(async () => {
      await query.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.data?.nextCursor).toBeNull();
    });
    api.page.mockRejectedValueOnce(new Error('Latest Hosts unavailable'));
    await act(async () => {
      await query.refetch();
    });
    await waitFor(() => {
      expect(query.isError).toBe(true);
    });
    expect(query.data?.hosts.map((item) => item.id)).toEqual(['kept']);
    expect(api.page.mock.calls.at(-1)?.[1]).toBeUndefined();
    expect(api.page.mock.calls.at(-1)?.[3]).toBeUndefined();
    api.page.mockResolvedValueOnce({
      hosts: [host('fresh')],
      nextCursor: null,
      previousCursor: null,
    });
    await act(async () => {
      await query.refetch();
    });
    await waitFor(() => {
      expect(query.data?.hosts.map((item) => item.id)).toEqual(['fresh']);
    });
  });

  it('resets backward continuation when the filter scope changes at the same generation', async () => {
    const id = (index: number) => index.toString(16).padStart(24, '0');
    api.page
      .mockReset()
      .mockImplementation(
        (
          filters: { hostLevel?: string },
          after: string | undefined,
          _signal: AbortSignal,
          before: string | undefined,
        ) => {
          const index = before
            ? Number.parseInt(before, 16) - 1
            : after
              ? Number.parseInt(after, 16)
              : 0;
          return Promise.resolve({
            hosts:
              filters.hostLevel === 'PRO'
                ? []
                : Array.from({ length: 50 }, (_, i) =>
                    host(`Host ${String(index * 50 + i)}`),
                  ),
            previousCursor: index === 0 ? null : id(index),
            nextCursor: id(index + 1),
          });
        },
      );
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts).toHaveLength(50);
    });
    for (let index = 0; index < 5; index += 1)
      await act(async () => {
        await query.fetchNextPage();
      });
    await waitFor(() => {
      expect(query.hasPreviousPage).toBe(true);
    });
    await act(async () => {
      await query.fetchPreviousPage();
    });
    await waitFor(() => {
      expect(query.continuationIsPrevious).toBe(true);
    });
    act(() => {
      changeFilters({ ...defaultDiscoveryFilters, rank: 'gold' });
    });
    await waitFor(() => {
      expect(query.data?.hosts).toEqual([]);
    });
    expect(query.continuationIsPrevious).toBe(false);
    expect(query.hasContinuationPage).toBe(true);
    expect(query.needsContinuation).toBe(true);
  });

  it('appends metadata independently without reloading Hosts, wallet or preferences', async () => {
    api.metadata
      .mockReset()
      .mockResolvedValueOnce({
        ...home.filters,
        nextCursor: 'meta-A',
        mode: 'catalog',
      })
      .mockResolvedValue({
        intents: ['Advice', 'Friendship'],
        languages: ['Hindi'],
        nextCursor: null,
        mode: 'catalog',
      });
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts).toHaveLength(1);
    });
    await act(async () => {
      await query.metadata.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.data?.filters.intents).toEqual(['Friendship', 'Advice']);
    });
    expect(query.data?.filters.languages).toEqual(['English', 'Hindi']);
    expect(query.data?.wallet.id).toBe('owned-wallet');
    expect(api.home).toHaveBeenCalledTimes(1);
    expect(api.page).toHaveBeenCalledTimes(1);
  });

  it.each(['payment', 'wallet'] as const)(
    'refreshes wallet context and preflight without replaying loaded lists after %s',
    async (scope) => {
      const updatedWallet = {
        ...home.wallet,
        balance: { amountPaise: 3500, currency: 'INR' as const },
      };
      api.home
        .mockReset()
        .mockResolvedValueOnce(home)
        .mockResolvedValue({ ...home, wallet: updatedWallet });
      api.target
        .mockReset()
        .mockResolvedValueOnce({
          host: host('later-host'),
          wallet: home.wallet,
        })
        .mockResolvedValue({ host: host('later-host'), wallet: updatedWallet });
      api.metadata
        .mockReset()
        .mockResolvedValueOnce({
          ...home.filters,
          nextCursor: 'meta-A',
          mode: 'catalog',
        })
        .mockResolvedValue({
          intents: ['Advice'],
          languages: ['Hindi'],
          nextCursor: null,
          mode: 'catalog',
        });
      view = await render(
        <QueryClientProvider client={client}>
          <Harness />
          <TargetHarness hostId="later-host" />
        </QueryClientProvider>,
      );
      await waitFor(() => {
        expect(query.data?.hosts).toHaveLength(1);
        expect(targetQuery.data?.wallet.id).toBe('owned-wallet');
      });
      await act(async () => {
        await query.fetchNextPage();
        await query.metadata.fetchNextPage();
      });
      const before = {
        context: api.home.mock.calls.length,
        hosts: api.page.mock.calls.length,
        metadata: api.metadata.mock.calls.length,
        target: api.target.mock.calls.length,
      };
      await act(async () => {
        await invalidateDomainQueries(client, scope);
      });
      await waitFor(() => {
        expect(query.data?.wallet.balance.amountPaise).toBe(3500);
        expect(targetQuery.data?.wallet.balance.amountPaise).toBe(3500);
      });
      expect(query.data?.hosts).toHaveLength(2);
      expect(query.data?.filters.intents).toEqual(['Friendship', 'Advice']);
      expect(api.home).toHaveBeenCalledTimes(2);
      expect(api.target).toHaveBeenCalledTimes(2);
      expect(api.page).toHaveBeenCalledTimes(2);
      expect(api.metadata).toHaveBeenCalledTimes(2);
      process.stdout.write(
        'WALLET_DISCOVERY_REFRESH_COUNTS ' +
          JSON.stringify({
            scope,
            before,
            after: {
              context: api.home.mock.calls.length,
              hosts: api.page.mock.calls.length,
              metadata: api.metadata.mock.calls.length,
              target: api.target.mock.calls.length,
            },
          }) +
          '\n',
      );
    },
  );

  it('bounds active metadata while all earlier and later choices remain reachable', async () => {
    api.metadata.mockImplementation(
      (
        after: string | undefined,
        _signal: AbortSignal,
        before: string | undefined,
      ) => {
        const index = before
          ? Number(before.slice(5)) - 1
          : after
            ? Number(after.slice(5))
            : 0;
        return Promise.resolve({
          mode: 'catalog',
          intents: Array.from(
            { length: 49 },
            (_, i) => `Topic ${String(index * 49 + i)}`,
          ),
          languages: index === 0 ? ['English'] : [],
          previousCursor: index === 0 ? null : `page-${String(index)}`,
          nextCursor: index === 9 ? null : `page-${String(index + 1)}`,
        });
      },
    );
    await mount();
    await waitFor(() => {
      expect(query.data?.filters.intents).toHaveLength(49);
    });
    const seen = new Set(query.data?.filters.intents);
    for (let page = 1; page < 10; page += 1) {
      await act(async () => {
        await query.metadata.fetchNextPage();
      });
      await waitFor(() => {
        expect(query.data?.filters.intents).toContain(
          `Topic ${String(page * 49)}`,
        );
      });
      query.data?.filters.intents.forEach((topic) => seen.add(topic));
      expect(query.metadata.data?.pages.length).toBeLessThanOrEqual(5);
      expect(query.data?.filters.intents.length).toBeLessThanOrEqual(245);
      expect(query.data?.filters.languages).toEqual(['English']);
    }
    expect(seen.size).toBe(490);
    expect(query.data?.filters.intents).not.toContain('Topic 0');
    expect(query.metadata.hasNextPage).toBe(false);
    for (let page = 4; page >= 0; page -= 1) {
      await act(async () => {
        await query.metadata.fetchPreviousPage();
      });
      await waitFor(() => {
        expect(query.data?.filters.intents).toContain(
          `Topic ${String(page * 49)}`,
        );
      });
      expect(query.metadata.data?.pages.length).toBeLessThanOrEqual(5);
    }
    expect(query.metadata.hasPreviousPage).toBe(false);
    expect(query.metadata.hasNextPage).toBe(true);
    const earlierChoicesRecovered =
      query.data?.filters.intents.includes('Topic 0');
    await act(async () => {
      await query.metadata.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.data?.filters.intents).toContain('Topic 245');
    });
    expect(query.metadata.isError).toBe(false);
    expect(api.home).toHaveBeenCalledOnce();
    expect(api.page).toHaveBeenCalledOnce();
    process.stdout.write(
      'METADATA_ACTIVE_WINDOW ' +
        JSON.stringify({
          traversedTopics: seen.size,
          retainedPages: query.metadata.data?.pages.length,
          retainedTopics: query.data?.filters.intents.length,
          earlierChoicesRecovered,
        }) +
        '\n',
    );
  });

  it('refreshes from the beginning and keeps the window during failure and rollback recovery', async () => {
    api.metadata
      .mockReset()
      .mockResolvedValueOnce({
        ...home.filters,
        mode: 'catalog',
        previousCursor: null,
        nextCursor: 'meta-A',
      })
      .mockResolvedValueOnce({
        intents: ['Advice'],
        languages: [],
        mode: 'catalog',
        previousCursor: 'meta-B',
        nextCursor: null,
      });
    await mount();
    await waitFor(() => {
      expect(query.data?.filters.intents).toEqual(['Friendship']);
    });
    await act(async () => {
      await query.metadata.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.data?.filters.intents).toEqual(['Friendship', 'Advice']);
    });
    api.metadata.mockRejectedValueOnce(
      new Error('First-page read unavailable'),
    );
    await act(async () => {
      await query.metadata.refetch();
    });
    expect(query.data?.filters.intents).toEqual(['Friendship', 'Advice']);
    expect(query.isError).toBe(false);
    expect(query.metadata.isError).toBe(true);
    let release: ((value: unknown) => void) | undefined;
    api.metadata.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    let pending: ReturnType<typeof query.metadata.refetch>;
    act(() => {
      pending = query.metadata.refetch();
    });
    await waitFor(() => {
      expect(query.metadata.isRefreshingFromStart).toBe(true);
    });
    expect(query.data?.filters.intents).toEqual(['Friendship', 'Advice']);
    await act(async () => {
      release?.({
        mode: 'legacy',
        intents: ['Restored DB topic'],
        languages: ['Hindi'],
        nextCursor: null,
        previousCursor: null,
      });
      await pending;
    });
    await waitFor(() => {
      expect(query.data?.filters.intents).toEqual(['Restored DB topic']);
    });
    expect(query.metadata.data?.pages).toHaveLength(1);
    expect(query.metadata.generation).toBe(2);
    expect(
      api.metadata.mock.calls
        .slice(2)
        .every((args) => args[0] === undefined && args[2] === undefined),
    ).toBe(true);
  });

  it('retains a bounded window if a mixed backend loses reverse-paging support', async () => {
    api.metadata
      .mockReset()
      .mockResolvedValueOnce({
        ...home.filters,
        mode: 'catalog',
        previousCursor: null,
        nextCursor: 'meta-A',
      })
      .mockResolvedValue({
        intents: ['Advice'],
        languages: [],
        mode: 'catalog',
        nextCursor: 'meta-B',
      });
    await mount();
    await waitFor(() => {
      expect(query.data?.filters.intents).toEqual(['Friendship']);
    });
    await act(async () => {
      await query.metadata.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.metadata.isFetchNextPageError).toBe(true);
    });
    expect(query.data?.filters.intents).toEqual(['Friendship']);
    expect(query.metadata.data?.pages).toHaveLength(1);
  });

  it('paces native edge demand and cancels it when the account changes', async () => {
    vi.useFakeTimers();
    api.metadata.mockResolvedValue({
      ...home.filters,
      mode: 'catalog',
      previousCursor: null,
      nextCursor: 'meta-A',
    });
    await mount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    act(() => {
      query.metadata.requestNextPage();
      query.metadata.requestNextPage();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(discoveryContinuationDelayMs - 1);
    });
    expect(api.metadata).toHaveBeenCalledOnce();
    act(() => {
      useAuthStore.setState({ sessionId: 'caller-B' });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(discoveryContinuationDelayMs + 1);
    });
    expect(api.metadata).toHaveBeenCalledTimes(2);
    expect(api.metadata.mock.calls.every((args) => args[0] === undefined)).toBe(
      true,
    );
  });

  it.each(['forward', 'backward'] as const)(
    'prioritizes full-refresh retry after a %s continuation failure',
    async (side) => {
      api.metadata
        .mockReset()
        .mockResolvedValueOnce({
          ...home.filters,
          mode: 'catalog',
          previousCursor: 'meta-B',
          nextCursor: 'meta-A',
        })
        .mockRejectedValue(new Error('Metadata unavailable'));
      await mount();
      await waitFor(() => {
        expect(query.data?.filters.intents).toEqual(['Friendship']);
      });
      await act(async () => {
        await (side === 'forward'
          ? query.metadata.fetchNextPage()
          : query.metadata.fetchPreviousPage());
      });
      expect(
        side === 'forward'
          ? query.metadata.isFetchNextPageError
          : query.metadata.isFetchPreviousPageError,
      ).toBe(true);
      api.metadata.mockRejectedValueOnce(
        new Error('Fresh metadata unavailable'),
      );
      await act(async () => {
        await query.metadata.refetch();
      });
      await waitFor(() => {
        expect(query.metadata.isError).toBe(true);
        expect(query.metadata.error).toMatchObject({
          message: 'Fresh metadata unavailable',
        });
        expect(query.metadata.isFetchNextPageError).toBe(false);
        expect(query.metadata.isFetchPreviousPageError).toBe(false);
      });
      expect(query.data?.filters.intents).toEqual(['Friendship']);
      api.metadata.mockResolvedValue({
        ...home.filters,
        mode: 'catalog',
        previousCursor: null,
        nextCursor: null,
      });
      await act(async () => {
        await query.metadata.refetch();
      });
      await waitFor(() => {
        expect(query.metadata.isError).toBe(false);
      });
      expect(api.metadata.mock.calls.at(-1)?.[0]).toBeUndefined();
      expect(api.metadata.mock.calls.at(-1)?.[2]).toBeUndefined();
    },
  );

  it('does not repopulate an old account window when its cancelled first read resolves late', async () => {
    let release: ((value: unknown) => void) | undefined;
    api.metadata
      .mockReset()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      )
      .mockResolvedValue({
        mode: 'catalog',
        intents: ['Caller B topic'],
        languages: [],
        previousCursor: null,
        nextCursor: null,
      });
    await mount();
    await waitFor(() => {
      expect(api.metadata).toHaveBeenCalledOnce();
    });
    act(() => {
      useAuthStore.setState({ sessionId: 'caller-B' });
    });
    await waitFor(() => {
      expect(query.data?.filters.intents).toEqual(['Caller B topic']);
    });
    await act(async () => {
      release?.({
        mode: 'catalog',
        intents: ['Caller A private topic'],
        languages: [],
        previousCursor: null,
        nextCursor: null,
      });
      await Promise.resolve();
    });
    expect(query.data?.filters.intents).toEqual(['Caller B topic']);
    expect(
      client.getQueryData([
        'discovery',
        'home',
        'caller-A',
        'metadata',
        'window-v1',
      ]),
    ).toBeUndefined();
  });

  it('compacts duplicate ranges while pacing through more than five raw pages', async () => {
    vi.useFakeTimers();
    let index = 0;
    api.metadata.mockImplementation(() =>
      Promise.resolve({
        mode: 'catalog',
        intents: [index === 9 ? 'Friendship' : 'Advice'],
        languages: index === 0 ? ['English'] : [],
        previousCursor: index === 0 ? null : `page-${String(index)}`,
        nextCursor: index++ === 9 ? null : `page-${String(index)}`,
      }),
    );
    await mount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    act(() => {
      query.metadata.requestNextPage();
    });
    for (let page = 1; page < 10; page += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(discoveryContinuationDelayMs + 1);
      });
      expect(api.metadata).toHaveBeenCalledTimes(page + 1);
      expect(query.metadata.data?.pages).toHaveLength(1);
    }
    expect(query.data?.filters.intents).toEqual(['Advice', 'Friendship']);
    expect(query.data?.filters.languages).toEqual(['English']);
    expect(query.metadata.hasPreviousPage).toBe(false);
    expect(query.metadata.hasNextPage).toBe(false);
  });

  it('continues empty metadata prefixes without inventing a complete empty result', async () => {
    vi.useFakeTimers();
    api.metadata
      .mockReset()
      .mockResolvedValueOnce({
        intents: [],
        languages: ['English'],
        nextCursor: 'meta-A',
        mode: 'catalog',
      })
      .mockResolvedValueOnce({
        intents: [],
        languages: ['Hindi'],
        nextCursor: 'meta-B',
        mode: 'catalog',
      })
      .mockResolvedValue({
        intents: ['Friendship'],
        languages: [],
        nextCursor: null,
        mode: 'catalog',
      });
    await mount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(api.metadata).toHaveBeenCalledOnce();
    for (let page = 0; page < 2; page += 1)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(discoveryContinuationDelayMs + 1);
      });
    expect(query.data?.filters.intents).toEqual(['Friendship']);
    expect(api.metadata).toHaveBeenCalledTimes(3);
    expect(api.home).toHaveBeenCalledTimes(1);
    expect(api.page).toHaveBeenCalledTimes(1);
  });

  it('continues duplicate-only metadata pages when the user reaches the strip edge', async () => {
    vi.useFakeTimers();
    api.metadata
      .mockReset()
      .mockResolvedValueOnce({
        ...home.filters,
        nextCursor: 'meta-A',
        mode: 'catalog',
      })
      .mockResolvedValueOnce({
        ...home.filters,
        nextCursor: 'meta-B',
        mode: 'catalog',
      })
      .mockResolvedValue({
        intents: ['Advice'],
        languages: [],
        nextCursor: null,
        mode: 'catalog',
      });
    await mount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(query.data?.filters.intents).toEqual(['Friendship']);
    await act(async () => {
      await query.metadata.fetchNextPage();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(discoveryContinuationDelayMs + 1);
    });
    expect(query.data?.filters.intents).toEqual(['Friendship', 'Advice']);
    expect(api.metadata).toHaveBeenCalledTimes(3);
  });

  it('keeps loaded cards and categories on metadata failure and supports retry', async () => {
    api.metadata
      .mockReset()
      .mockResolvedValueOnce({
        ...home.filters,
        nextCursor: 'meta-A',
        mode: 'catalog',
      })
      .mockRejectedValueOnce(new Error('Later metadata failed'));
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts).toHaveLength(1);
    });
    await act(async () => {
      await query.metadata.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.metadata.isFetchNextPageError).toBe(true);
    });
    expect(query.isError).toBe(false);
    expect(query.data?.filters.intents).toEqual(['Friendship']);
    expect(query.data?.hosts).toHaveLength(1);
    api.metadata.mockResolvedValue({
      intents: ['Advice'],
      languages: [],
      nextCursor: null,
      mode: 'catalog',
    });
    await act(async () => {
      await query.metadata.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.data?.filters.intents).toEqual(['Friendship', 'Advice']);
    });
    expect(api.home).toHaveBeenCalledTimes(1);
  });

  it('shows an offline error instead of permanent initial loading when all requests are paused', async () => {
    onlineManager.setOnline(false);
    await mount();
    await waitFor(() => {
      expect(query.isError).toBe(true);
    });
    expect(query.isPending).toBe(false);
    expect(query.error).toMatchObject({ apiError: { code: 'offline' } });
    expect(api.home).not.toHaveBeenCalled();
    expect(api.page).not.toHaveBeenCalled();
    expect(api.metadata).not.toHaveBeenCalled();
    expect(useAuthStore.getState().sessionId).toBe('caller-A');
  });

  it('retains loaded Hosts and wallet while an offline continuation is paused', async () => {
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts).toHaveLength(1);
    });
    act(() => {
      onlineManager.setOnline(false);
    });
    const pending = query.fetchNextPage();
    await waitFor(() => {
      expect(query.isPaused).toBe(true);
    });
    expect(query.isError).toBe(false);
    expect(query.data?.wallet.id).toBe('owned-wallet');
    expect(query.data?.hosts[0]?.id).toBe('first');
    await client.cancelQueries();
    await pending;
  });

  it('rejects a repeated metadata cursor instead of looping empty continuations', async () => {
    api.metadata
      .mockReset()
      .mockResolvedValueOnce({
        ...home.filters,
        nextCursor: 'meta-A',
        mode: 'catalog',
      })
      .mockResolvedValueOnce({
        intents: ['Advice'],
        languages: [],
        nextCursor: 'meta-B',
        mode: 'catalog',
      })
      .mockResolvedValue({
        intents: [],
        languages: [],
        nextCursor: 'meta-A',
        mode: 'catalog',
      });
    await mount();
    await waitFor(() => {
      expect(query.data?.filters.intents).toEqual(['Friendship']);
    });
    await act(async () => {
      await query.metadata.fetchNextPage();
    });
    await act(async () => {
      await query.metadata.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.metadata.isFetchNextPageError).toBe(true);
    });
    expect(query.data?.filters.intents).toEqual(['Friendship', 'Advice']);
    expect(api.metadata).toHaveBeenCalledTimes(3);
  });

  it('does not publish an old accounts metadata after switching accounts', async () => {
    let finish: ((value: object) => void) | undefined;
    api.metadata
      .mockReset()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue({
        intents: ['Caller B topic'],
        languages: ['Hindi'],
        nextCursor: null,
        mode: 'catalog',
      });
    await mount();
    await waitFor(() => {
      expect(api.metadata).toHaveBeenCalledTimes(1);
    });
    act(() => {
      useAuthStore.setState({ sessionId: 'caller-B' });
    });
    await waitFor(() => {
      expect(query.data?.filters.intents).toEqual(['Caller B topic']);
    });
    await act(async () => {
      finish?.({ ...home.filters, nextCursor: null, mode: 'catalog' });
      await Promise.resolve();
    });
    expect(query.data?.filters.intents).toEqual(['Caller B topic']);
  });

  it('preserves loaded cards when a later page fails', async () => {
    api.page
      .mockReset()
      .mockResolvedValueOnce({ hosts: home.hosts, nextCursor: cursor })
      .mockRejectedValue(new Error('Later page failed'));
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts).toHaveLength(1);
    });
    await act(async () => {
      await query.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.isFetchNextPageError).toBe(true);
    });
    expect(query.data?.hosts.map((item) => item.id)).toEqual(['first']);
  });

  it('uses new filters and sessions without displaying the previous query data', async () => {
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts).toHaveLength(1);
    });
    api.page.mockResolvedValue({ hosts: [], nextCursor: null });
    act(() => {
      changeFilters({ ...defaultDiscoveryFilters, onlineOnly: true });
    });
    await waitFor(() => {
      expect(query.data?.hosts).toEqual([]);
    });
    expect(api.page).toHaveBeenLastCalledWith(
      { onlineOnly: true },
      undefined,
      expect.any(AbortSignal),
      undefined,
    );
    expect(api.home).toHaveBeenCalledTimes(1);
    act(() => {
      useAuthStore.setState({ sessionId: 'caller-B' });
    });
    await waitFor(() => {
      expect(api.home).toHaveBeenCalledTimes(2);
    });
  });

  it('fetches the exact call target independently of the loaded discovery page', async () => {
    view = await render(
      <QueryClientProvider client={client}>
        <TargetHarness hostId="later-host" />
      </QueryClientProvider>,
    );
    await waitFor(() => {
      expect(targetQuery.data?.host.id).toBe('later-host');
    });
    expect(api.target).toHaveBeenCalledWith(
      'later-host',
      expect.any(AbortSignal),
    );
    expect(api.home).not.toHaveBeenCalled();
    expect(api.page).not.toHaveBeenCalled();
  });

  it('waits for fresh call-target data and never reuses a failed cached wallet preflight', async () => {
    client.setQueryData(
      ['discovery', 'call-target', 'caller-A', 'later-host'],
      { host: host('later-host'), wallet: home.wallet },
    );
    let finish:
      | ((value: {
          host: DiscoveryHost;
          wallet: DiscoveryHome['wallet'];
        }) => void)
      | undefined;
    api.target.mockImplementationOnce(
      () =>
        new Promise<{ host: DiscoveryHost; wallet: DiscoveryHome['wallet'] }>(
          (resolve) => {
            finish = resolve;
          },
        ),
    );
    view = await render(
      <QueryClientProvider client={client}>
        <TargetHarness hostId="later-host" />
      </QueryClientProvider>,
    );
    expect(targetQuery.data).toBeUndefined();
    expect(targetQuery.isPending).toBe(true);
    act(() => {
      finish?.({
        host: host('later-host'),
        wallet: {
          ...home.wallet,
          balance: { amountPaise: 2200, currency: 'INR' },
        },
      });
    });
    await waitFor(() => {
      expect(targetQuery.data?.wallet.balance.amountPaise).toBe(2200);
    });
    api.target.mockRejectedValue(new Error('Fresh wallet unavailable'));
    await act(async () => {
      await targetQuery.refetch();
    });
    await waitFor(() => {
      expect(targetQuery.isError).toBe(true);
      expect(targetQuery.data).toBeUndefined();
    });
  });

  it('does not leave an empty call route in a permanent loading state', async () => {
    view = await render(
      <QueryClientProvider client={client}>
        <TargetHarness />
      </QueryClientProvider>,
    );
    expect(targetQuery.isPending).toBe(false);
    expect(api.target).not.toHaveBeenCalled();
  });

  it('bounds inactive filter variants while retaining active lists and another account cache', async () => {
    client.setQueryData(
      ['discovery', 'home', 'other-account', { language: 'Hindi' }],
      { pages: [], pageParams: [] },
    );
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts).toHaveLength(1);
    });
    const ranks = ['bronze', 'silver', 'gold', 'platinum', 'diamond'] as const;
    for (const [index, rank] of ranks.entries()) {
      act(() => {
        changeFilters({ ...defaultDiscoveryFilters, rank });
      });
      await waitFor(() => {
        expect(api.page).toHaveBeenCalledTimes(index + 2);
        expect(query.data?.hosts).toHaveLength(2);
      });
    }
    await waitFor(() => {
      const inactive = client.getQueryCache().findAll({
        queryKey: ['discovery', 'home', 'caller-A'],
        type: 'inactive',
        predicate: (entry) =>
          typeof entry.queryKey[3] === 'object' &&
          entry.getObserversCount() === 0,
      });
      const variants = new Set(
        inactive.map((entry) => JSON.stringify(entry.queryKey.slice(0, 4))),
      );
      expect(variants.size).toBe(4);
      expect(inactive.length).toBeLessThanOrEqual(8);
    });
    expect(query.data?.hosts).toHaveLength(2);
    expect(
      client.getQueryData([
        'discovery',
        'home',
        'other-account',
        { language: 'Hindi' },
      ]),
    ).toBeDefined();
    expect(api.home).toHaveBeenCalledTimes(1);
  });

  it('discards an unobserved call-target preflight instead of retaining wallet data', async () => {
    view = await render(
      <QueryClientProvider client={client}>
        <TargetHarness hostId="later-host" />
      </QueryClientProvider>,
    );
    await waitFor(() => {
      expect(targetQuery.data?.host.id).toBe('later-host');
    });
    await view.unmount();
    view = undefined;
    await waitFor(() => {
      expect(
        client.getQueryData([
          'discovery',
          'call-target',
          'caller-A',
          'later-host',
        ]),
      ).toBeUndefined();
    });
  });

  it('waits for preferences before loading', async () => {
    await mount(defaultDiscoveryFilters, false);
    expect(api.home).not.toHaveBeenCalled();
    expect(api.page).not.toHaveBeenCalled();
    expect(api.metadata).not.toHaveBeenCalled();
  });

  it('surfaces a context failure while the Host page is still pending', async () => {
    api.home.mockRejectedValue(new Error('Wallet context unavailable'));
    let finish:
      | ((value: { hosts: DiscoveryHost[]; nextCursor: null }) => void)
      | undefined;
    api.page.mockReset().mockImplementationOnce(
      () =>
        new Promise<{ hosts: DiscoveryHost[]; nextCursor: null }>((resolve) => {
          finish = resolve;
        }),
    );
    await mount();
    await waitFor(() => {
      expect(query.isError).toBe(true);
      expect(query.isPending).toBe(false);
    });
    expect(query.data).toBeUndefined();
    act(() => {
      finish?.({ hosts: [], nextCursor: null });
    });
  });

  it('refreshes shared metadata and Hosts together on an explicit refresh', async () => {
    await mount();
    await waitFor(() => {
      expect(query.data?.hosts).toHaveLength(1);
    });
    api.home.mockResolvedValue({
      ...home,
      wallet: {
        ...home.wallet,
        balance: { amountPaise: 2200, currency: 'INR' },
      },
    });
    await act(async () => {
      await query.refetch();
    });
    await waitFor(() => {
      expect(query.data?.wallet.balance.amountPaise).toBe(2200);
    });
    expect(api.home).toHaveBeenCalledTimes(2);
  });

  it('does not expose cached metadata from the previous Caller while the next context loads', async () => {
    await mount();
    await waitFor(() => {
      expect(query.data?.wallet.id).toBe('owned-wallet');
    });
    let finish: ((value: DiscoveryHome) => void) | undefined;
    api.home.mockImplementationOnce(
      () =>
        new Promise<DiscoveryHome>((resolve) => {
          finish = resolve;
        }),
    );
    act(() => {
      useAuthStore.setState({ sessionId: 'caller-B' });
    });
    await waitFor(() => {
      expect(api.home).toHaveBeenCalledTimes(2);
      expect(query.data).toBeUndefined();
    });
    act(() => {
      finish?.({ ...home, wallet: { ...home.wallet, id: 'caller-B-wallet' } });
    });
    await waitFor(() => {
      expect(query.data?.wallet.id).toBe('caller-B-wallet');
    });
  });
});
