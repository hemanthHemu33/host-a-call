import React, { act, useEffect } from 'react';
import {
  notifyManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type BlockPage = {
  items: { userId: string; displayName: string }[];
  nextCursor: string | null;
};
const api = vi.hoisted(() => ({
  pages: vi.fn<(before?: string, signal?: AbortSignal) => Promise<BlockPage>>(),
  status:
    vi.fn<
      (userId: string, signal?: AbortSignal) => Promise<{ blocked: boolean }>
    >(),
  reports: vi.fn<() => Promise<{ items: never[]; nextCursor: null }>>(),
  block: vi.fn(),
  unblock: vi.fn(),
}));
vi.mock('./safety.api', () => ({
  getBlockedUsersPage: api.pages,
  getBlockedUserStatus: api.status,
  getSafetyReports: api.reports,
  blockUser: api.block,
  unblockUser: api.unblock,
}));

import { resetAuthStore, useAuthStore } from '@/store/auth.store';
import {
  useBlockedUsersQuery,
  useBlockedUserStatusQuery,
  useSafetyReportsQuery,
  useUnblockUserMutation,
} from './safety.hooks';

const accountA = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const accountB = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const peer = 'cccccccccccccccccccccccc';
const cursor = 'dddddddddddddddddddddddd';
const clients: QueryClient[] = [];
const views: Awaited<ReturnType<typeof render>>[] = [];
let hooks: {
  blocks: ReturnType<typeof useBlockedUsersQuery>;
  status: ReturnType<typeof useBlockedUserStatusQuery>;
  reports: ReturnType<typeof useSafetyReportsQuery>;
  unblock: ReturnType<typeof useUnblockUserMutation>;
};
function Harness() {
  const snapshot = {
    blocks: { ...useBlockedUsersQuery() },
    status: { ...useBlockedUserStatusQuery(peer) },
    reports: { ...useSafetyReportsQuery() },
    unblock: useUnblockUserMutation(),
  };
  useEffect(() => {
    hooks = snapshot;
  });
  return null;
}
async function mount() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
  clients.push(client);
  const view = await render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  );
  views.push(view);
  return view;
}

describe('account-scoped safety queries', () => {
  beforeEach(() => {
    notifyManager.setNotifyFunction((callback) => {
      act(callback);
    });
    resetAuthStore();
    useAuthStore.setState({ sessionId: accountA, role: 'customer' });
    api.pages.mockReset().mockResolvedValue({ items: [], nextCursor: null });
    api.status.mockReset().mockResolvedValue({ blocked: false });
    api.reports.mockReset().mockResolvedValue({ items: [], nextCursor: null });
    api.unblock.mockReset().mockResolvedValue({ success: true });
  });
  afterEach(async () => {
    for (const view of views.splice(0)) await view.unmount();
    await act(async () => {
      for (const client of clients.splice(0)) {
        await client.cancelQueries();
        client.clear();
      }
      resetAuthStore();
    });
    notifyManager.setNotifyFunction((callback) => {
      callback();
    });
  });

  it('does not request safety data while signed out', async () => {
    useAuthStore.setState({ sessionId: null });
    await mount();
    expect(api.pages).not.toHaveBeenCalled();
    expect(api.status).not.toHaveBeenCalled();
    expect(api.reports).not.toHaveBeenCalled();
  });

  it('loads pages lazily and deduplicates historical peer representations', async () => {
    api.pages
      .mockResolvedValueOnce({
        items: [{ userId: peer, displayName: 'First' }],
        nextCursor: cursor,
      })
      .mockResolvedValueOnce({
        items: [
          { userId: peer.toUpperCase(), displayName: 'Updated' },
          { userId: accountB, displayName: 'Second' },
        ],
        nextCursor: null,
      });
    await mount();
    await waitFor(() => {
      expect(hooks.blocks.data).toHaveLength(1);
    });
    expect(api.pages).toHaveBeenCalledTimes(1);
    await act(async () => {
      await hooks.blocks.fetchNextPage({ cancelRefetch: false });
    });
    await waitFor(() => {
      expect(hooks.blocks.data).toHaveLength(2);
    });
    expect(hooks.blocks.data?.map((item) => item.displayName)).toEqual([
      'Updated',
      'Second',
    ]);
    expect(api.pages).toHaveBeenLastCalledWith(cursor, expect.any(AbortSignal));
    expect(hooks.blocks.hasNextPage).toBe(false);
    expect(api.status).toHaveBeenCalledWith(peer, expect.any(AbortSignal));
  });

  it('retains loaded rows after a next-page failure and retries that cursor', async () => {
    api.pages
      .mockResolvedValueOnce({
        items: [{ userId: peer, displayName: 'Loaded' }],
        nextCursor: cursor,
      })
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce({
        items: [{ userId: accountB, displayName: 'More' }],
        nextCursor: null,
      });
    await mount();
    await waitFor(() => {
      expect(hooks.blocks.data).toHaveLength(1);
    });
    await act(async () => {
      await hooks.blocks.fetchNextPage({ cancelRefetch: false });
    });
    expect(api.pages.mock.calls.map((call) => call[0])).toEqual([
      undefined,
      cursor,
    ]);
    await waitFor(() => {
      expect(hooks.blocks.isFetchNextPageError).toBe(true);
    });
    expect(hooks.blocks.data?.[0]?.displayName).toBe('Loaded');
    await act(async () => {
      await hooks.blocks.fetchNextPage({ cancelRefetch: false });
    });
    await waitFor(() => {
      expect(hooks.blocks.data).toHaveLength(2);
    });
    expect(api.pages.mock.calls.slice(1).map((call) => call[0])).toEqual([
      cursor,
      cursor,
    ]);
  });

  it('does not display a late previous-account page after switching accounts', async () => {
    let finish!: (value: BlockPage) => void;
    const old = new Promise<BlockPage>((resolve) => {
      finish = resolve;
    });
    api.pages.mockImplementation(() =>
      useAuthStore.getState().sessionId === accountA
        ? old
        : Promise.resolve({
            items: [{ userId: peer, displayName: 'Account B' }],
            nextCursor: null,
          }),
    );
    await mount();
    await waitFor(() => {
      expect(api.pages).toHaveBeenCalledTimes(1);
    });
    act(() => {
      useAuthStore.setState({ sessionId: accountB });
    });
    await waitFor(() => {
      expect(hooks.blocks.data?.[0]?.displayName).toBe('Account B');
    });
    await act(async () => {
      finish({
        items: [{ userId: peer, displayName: 'Account A' }],
        nextCursor: null,
      });
      await old;
    });
    expect(hooks.blocks.data?.[0]?.displayName).toBe('Account B');
    expect(api.status).toHaveBeenCalledTimes(2);
    expect(api.reports).toHaveBeenCalledTimes(2);
  });

  it('refreshes both block pages and the peer status after unblocking', async () => {
    await mount();
    await waitFor(() => {
      expect(hooks.blocks.isSuccess).toBe(true);
      expect(hooks.status.isSuccess).toBe(true);
    });
    await act(async () => {
      await hooks.unblock.mutateAsync(peer);
    });
    expect(api.unblock).toHaveBeenCalledWith(peer, expect.anything());
    expect(api.pages).toHaveBeenCalledTimes(2);
    expect(api.status).toHaveBeenCalledTimes(2);
  });
});
