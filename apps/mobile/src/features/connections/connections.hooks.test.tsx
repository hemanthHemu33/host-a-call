import React, { act, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAuthStore, useAuthStore } from '@/store/auth.store';

const api = vi.hoisted(() => ({
  page: vi.fn(),
  remove: vi.fn(),
  block: vi.fn(),
  unblock: vi.fn(),
}));
vi.mock('./connections.api', () => ({
  getCallerConnectionsPage: api.page,
  removeCallerConnection: api.remove,
}));
vi.mock('@/features/safety/safety.api', () => ({
  blockUser: api.block,
  unblockUser: api.unblock,
  getBlockedUsersPage: vi.fn(),
  getBlockedUserStatus: vi.fn(),
  getSafetyReports: vi.fn(),
}));
import { useCallerConnections } from './connections.hooks';
import {
  useBlockUserMutation,
  useUnblockUserMutation,
} from '@/features/safety/safety.hooks';

let query: ReturnType<typeof useCallerConnections>;
let block: ReturnType<typeof useBlockUserMutation>;
let unblock: ReturnType<typeof useUnblockUserMutation>;
let client: QueryClient;
let view: Awaited<ReturnType<typeof render>> | undefined;
function Harness() {
  const current = useCallerConnections(),
    blockMutation = useBlockUserMutation(),
    unblockMutation = useUnblockUserMutation();
  useEffect(() => {
    query = current;
    block = blockMutation;
    unblock = unblockMutation;
  });
  return null;
}
async function mount() {
  view = await render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  );
}
describe('account-scoped Connections coordination', () => {
  beforeEach(() => {
    resetAuthStore();
    useAuthStore.setState({ sessionId: 'caller-A', role: 'customer' });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    api.page.mockReset().mockResolvedValue({ items: [], nextCursor: null });
    api.remove.mockReset().mockResolvedValue({ success: true });
    api.block.mockReset().mockResolvedValue({ success: true });
    api.unblock.mockReset().mockResolvedValue({ success: true });
  });
  afterEach(async () => {
    await view?.unmount();
    await client.cancelQueries();
    client.clear();
    resetAuthStore();
  });

  it.each(['signed-out', 'host'])(
    'does not fetch Caller Connections for %s',
    async (mode) => {
      useAuthStore.setState(
        mode === 'signed-out' ? { sessionId: null } : { role: 'host' },
      );
      await mount();
      expect(api.page).not.toHaveBeenCalled();
    },
  );

  it('rejects a stale-account removal intent before a write', async () => {
    await mount();
    await waitFor(() => {
      expect(query.query.isSuccess).toBe(true);
    });
    act(() => {
      useAuthStore.setState({ sessionId: 'caller-B' });
    });
    await waitFor(() => {
      expect(api.page).toHaveBeenCalledTimes(2);
    });
    await act(async () => {
      await expect(
        query.removal.mutateAsync({
          hostId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
          sessionId: 'caller-A',
        }),
      ).rejects.toThrow('Sign in again');
    });
    expect(api.remove).not.toHaveBeenCalled();
  });

  it.each(['block', 'unblock'])(
    'refreshes saved Connections after an owned %s',
    async (kind) => {
      await mount();
      await waitFor(() => {
        expect(query.query.isSuccess).toBe(true);
      });
      await act(async () => {
        await (kind === 'block' ? block : unblock).mutateAsync(
          'aaaaaaaaaaaaaaaaaaaaaaaa',
        );
      });
      await waitFor(() => {
        expect(api.page).toHaveBeenCalledTimes(2);
      });
    },
  );
});
