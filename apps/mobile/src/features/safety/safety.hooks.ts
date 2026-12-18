import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import {
  blockUser,
  getBlockedUsersPage,
  getBlockedUserStatus,
  getSafetyReports,
  unblockUser,
} from './safety.api';
import type { BlockedUser } from './safety.api';
import { useAuthStore } from '@/store/auth.store';
import { callerConnectionsKey } from '@/features/connections/connections.hooks';

export const safetyKeys = {
  blocks: ['safety', 'blocks'] as const,
  reports: ['safety', 'reports'] as const,
  blockStatus: ['safety', 'block-status'] as const,
};

const blockedUsersFromPages = (data: { pages: { items: BlockedUser[] }[] }) => [
  ...new Map(
    data.pages
      .flatMap((page) => page.items)
      .map((user) => [user.userId.toLowerCase(), user]),
  ).values(),
];

export const useBlockedUsersQuery = () => {
  const sessionId = useAuthStore((state) => state.sessionId);
  return useInfiniteQuery({
    enabled: sessionId !== null,
    queryKey: [...safetyKeys.blocks, sessionId],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => getBlockedUsersPage(pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    select: blockedUsersFromPages,
    staleTime: 15_000,
  });
};

export const useBlockedUserStatusQuery = (peerId: string | null) => {
  const sessionId = useAuthStore((state) => state.sessionId);
  return useQuery({
    enabled: sessionId !== null && peerId !== null,
    queryKey: [...safetyKeys.blockStatus, sessionId, peerId],
    queryFn: ({ signal }) => {
      if (peerId === null)
        throw new Error('A peer is required to check block status.');
      return getBlockedUserStatus(peerId, signal);
    },
    staleTime: 15_000,
  });
};

export const useSafetyReportsQuery = () => {
  const sessionId = useAuthStore((state) => state.sessionId);
  return useInfiniteQuery({
    enabled: sessionId !== null,
    queryKey: [...safetyKeys.reports, sessionId],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => getSafetyReports(pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    staleTime: 15_000,
  });
};

export const useBlockUserMutation = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: blockUser,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: safetyKeys.blocks }),
        client.invalidateQueries({ queryKey: safetyKeys.blockStatus }),
        client.invalidateQueries({ queryKey: ['discovery'] }),
        client.invalidateQueries({ queryKey: callerConnectionsKey }),
      ]);
    },
  });
};

export const useUnblockUserMutation = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: unblockUser,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: safetyKeys.blocks }),
        client.invalidateQueries({ queryKey: safetyKeys.blockStatus }),
        client.invalidateQueries({ queryKey: ['discovery'] }),
        client.invalidateQueries({ queryKey: callerConnectionsKey }),
      ]);
    },
  });
};
