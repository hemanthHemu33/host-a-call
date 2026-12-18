import React, { act, useEffect } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  notifyManager,
  onlineManager,
} from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react-native';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore, resetAuthStore } from '@/store/auth.store';
import { useCursorWindow, type WindowCursor } from './cursor-window';

type Page = {
  items: string[];
  nextCursor: string | null;
  previousCursor?: string | null;
};
const api =
  vi.fn<(cursor: WindowCursor, signal: AbortSignal) => Promise<Page>>();
let query: ReturnType<typeof useCursorWindow<Page>>;
let client: QueryClient;
let view: Awaited<ReturnType<typeof render>> | undefined;
function Harness({ enabled = true }: { enabled?: boolean }) {
  const sessionId = useAuthStore((state) => state.sessionId);
  const result = useCursorWindow({
    queryKey: ['window-test', sessionId],
    sessionId,
    enabled,
    loadPage: api,
  });
  useEffect(() => {
    query = result;
  });
  return null;
}
async function mount(enabled = true) {
  view = await render(
    <QueryClientProvider client={client}>
      <Harness enabled={enabled} />
    </QueryClientProvider>,
  );
}
const page = (index: number): Page => ({
  items: Array.from(
    { length: 20 },
    (_, item) => `Record ${String(index * 20 + item)}`,
  ),
  nextCursor: index === 11 ? null : `page-${String(index + 1)}`,
  previousCursor: index === 0 ? null : `page-${String(index)}`,
});

describe('bounded owned cursor windows', () => {
  beforeEach(() => {
    notifyManager.setNotifyFunction((callback) => {
      act(callback);
    });
    resetAuthStore();
    useAuthStore.setState({ sessionId: 'account-A', role: 'customer' });
    client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    api
      .mockReset()
      .mockImplementation((cursor) =>
        Promise.resolve(
          page(
            cursor?.after
              ? Number(cursor.after.slice(5)) - 1
              : cursor?.before
                ? Number(cursor.before.slice(5))
                : 0,
          ),
        ),
      );
  });
  afterEach(async () => {
    await view?.unmount();
    await client.cancelQueries();
    client.clear();
    resetAuthStore();
    onlineManager.setOnline(true);
    notifyManager.setNotifyFunction((callback) => {
      callback();
    });
  });

  it('reaches all 240 records with at most 100 retained and can return in either direction', async () => {
    await mount();
    await waitFor(() => {
      expect(query.isSuccess).toBe(true);
    });
    const refresh = query.refetch;
    const seen = new Set(query.data?.pages.flatMap((entry) => entry.items));
    for (let index = 1; index < 12; index += 1) {
      await act(async () => {
        await query.fetchNextPage();
      });
      await waitFor(() => {
        expect(query.data?.pages.at(-1)?.items[0]).toBe(
          `Record ${String(index * 20)}`,
        );
      });
      query.data?.pages
        .flatMap((entry) => entry.items)
        .forEach((item) => seen.add(item));
      expect(query.data?.pages.length).toBeLessThanOrEqual(5);
      expect(
        query.data?.pages.flatMap((entry) => entry.items).length,
      ).toBeLessThanOrEqual(100);
    }
    expect(seen.size).toBe(240);
    expect(query.hasNextPage).toBe(false);
    for (let index = 6; index >= 0; index -= 1) {
      await act(async () => {
        await query.fetchPreviousPage();
      });
      await waitFor(() => {
        expect(query.data?.pages[0]?.items[0]).toBe(
          `Record ${String(index * 20)}`,
        );
      });
      expect(query.data?.pages).toHaveLength(5);
    }
    expect(query.hasPreviousPage).toBe(false);
    await act(async () => {
      await query.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.data?.pages.at(-1)?.items[0]).toBe('Record 100');
    });
    expect(query.refetch).toBe(refresh);
    process.stdout.write(
      'OWNED_CURSOR_WINDOW ' +
        JSON.stringify({
          traversed: seen.size,
          retainedPages: query.data?.pages.length,
          retainedRecords: query.data?.pages.flatMap((entry) => entry.items)
            .length,
          backwardRecovered: true,
        }) +
        '\n',
    );
  });

  it('retains the complete window through a failed refresh and replaces it only on success', async () => {
    await mount();
    await waitFor(() => {
      expect(query.isSuccess).toBe(true);
    });
    for (let index = 0; index < 6; index += 1)
      await act(async () => {
        await query.fetchNextPage();
      });
    await waitFor(() => {
      expect(query.data?.pages).toHaveLength(5);
      expect(query.data?.pages.at(-1)?.items[0]).toBe('Record 120');
    });
    const previous = query.data;
    api.mockRejectedValueOnce(new Error('Refresh failed'));
    await act(async () => {
      await query.refetch();
    });
    await waitFor(() => {
      expect(query.error).toMatchObject({ message: 'Refresh failed' });
    });
    expect(query.data).toBe(previous);
    let release: ((value: Page) => void) | undefined;
    api.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    let pending: ReturnType<typeof query.refetch> | undefined;
    act(() => {
      pending = query.refetch();
    });
    await waitFor(() => {
      expect(query.isRefreshingFromStart).toBe(true);
    });
    const reads = api.mock.calls.length;
    await act(async () => {
      await query.fetchNextPage();
      await query.fetchPreviousPage();
    });
    expect(api).toHaveBeenCalledTimes(reads);
    expect(query.data).toBe(previous);
    await act(async () => {
      release?.(page(0));
      await pending;
    });
    await waitFor(() => {
      expect(query.isError).toBe(false);
      expect(query.data?.pages).toHaveLength(1);
    });
    expect(query.data?.pages[0]?.items[0]).toBe('Record 0');
    expect(
      api.mock.calls.slice(-2).every(([cursor]) => cursor === undefined),
    ).toBe(true);
  });

  it('invalidates the latest source instead of replaying an evicted first page', async () => {
    await mount();
    await waitFor(() => {
      expect(query.isSuccess).toBe(true);
    });
    for (let index = 0; index < 7; index += 1)
      await act(async () => {
        await query.fetchNextPage();
      });
    const count = api.mock.calls.length;
    await act(async () => {
      await client.invalidateQueries({
        queryKey: ['window-test', 'account-A'],
      });
    });
    await waitFor(() => {
      expect(query.data?.pages).toHaveLength(1);
    });
    expect(api).toHaveBeenCalledTimes(count + 1);
    expect(api.mock.calls.at(-1)?.[0]).toBeUndefined();
  });

  it('rejects stale account actions and ignores a late cancelled first read', async () => {
    let release: ((value: Page) => void) | undefined;
    api.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    await mount();
    await waitFor(() => {
      expect(api).toHaveBeenCalledOnce();
    });
    const oldMore = query.fetchNextPage,
      oldRefresh = query.refetch;
    act(() => {
      useAuthStore.setState({ sessionId: 'account-B' });
    });
    await waitFor(() => {
      expect(query.isSuccess).toBe(true);
    });
    const count = api.mock.calls.length;
    await act(async () => {
      await oldMore();
      await oldRefresh();
      release?.({ ...page(0), items: ['Private A'] });
    });
    expect(api).toHaveBeenCalledTimes(count);
    expect(query.data?.pages[0]?.items).not.toContain('Private A');
    expect(
      client.getQueryData(['window-test', 'account-A', 'window-v1']),
    ).toBeUndefined();
  });

  it('preserves forward access on older responses and rejects losing reverse support mid-window', async () => {
    api.mockImplementation((cursor) =>
      Promise.resolve({ ...page(cursor ? 1 : 0), previousCursor: undefined }),
    );
    await mount();
    await waitFor(() => {
      expect(query.isSuccess).toBe(true);
    });
    for (let index = 0; index < 7; index += 1)
      await act(async () => {
        await query.fetchNextPage();
      });
    await waitFor(() => {
      expect(query.data?.pages).toHaveLength(8);
    });
    api.mockResolvedValueOnce(page(0));
    await act(async () => {
      await query.refetch();
    });
    await waitFor(() => {
      expect(query.data?.pages).toHaveLength(1);
    });
    await act(async () => {
      await query.fetchNextPage();
    });
    await waitFor(() => {
      expect(query.isFetchNextPageError).toBe(true);
    });
    expect(query.data?.pages).toHaveLength(1);
  });

  it.each(['older', 'newer'] as const)(
    'prioritizes a fresh read over an earlier %s page error',
    async (direction) => {
      api
        .mockResolvedValueOnce({ ...page(0), previousCursor: 'page-1' })
        .mockRejectedValue(new Error('Page failed'));
      await mount();
      await waitFor(() => {
        expect(query.isSuccess).toBe(true);
      });
      await act(async () => {
        await (direction === 'older'
          ? query.fetchNextPage()
          : query.fetchPreviousPage());
      });
      await waitFor(() => {
        expect(
          direction === 'older'
            ? query.isFetchNextPageError
            : query.isFetchPreviousPageError,
        ).toBe(true);
      });
      api.mockRejectedValueOnce(new Error('Latest failed'));
      await act(async () => {
        await query.refetch();
      });
      await waitFor(() => {
        expect(query.error).toMatchObject({ message: 'Latest failed' });
        expect(query.isFetchNextPageError).toBe(false);
        expect(query.isFetchPreviousPageError).toBe(false);
      });
      expect(query.data?.pages[0]?.items).toEqual(page(0).items);
      api.mockResolvedValueOnce(page(0));
      await act(async () => {
        await query.refetch();
      });
      await waitFor(() => {
        expect(query.isSuccess).toBe(true);
      });
    },
  );

  it('shows initial offline failure without signing out or inventing records', async () => {
    onlineManager.setOnline(false);
    await mount();
    await waitFor(() => {
      expect(query.isError).toBe(true);
    });
    expect(query.isPending).toBe(false);
    expect(query.error).toMatchObject({ apiError: { code: 'offline' } });
    expect(api).not.toHaveBeenCalled();
    expect(useAuthStore.getState().sessionId).toBe('account-A');
  });

  it.each(['disabled', 'signed-out'])(
    'does not read a %s list',
    async (mode) => {
      if (mode === 'signed-out') useAuthStore.setState({ sessionId: null });
      await mount(mode !== 'disabled');
      expect(api).not.toHaveBeenCalled();
    },
  );
});
