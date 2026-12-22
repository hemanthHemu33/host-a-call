import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { useAuthStore } from '@/store/auth.store';
import { useCursorWindow } from '@/data/cursor-window';
import {
  getCallerConnectionsPage,
  removeCallerConnection,
  type CallerConnection,
} from './connections.api';

export const callerConnectionsKey = ['caller', 'connections'] as const;

export const useCallerConnections = () => {
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const client = useQueryClient();
  const queryKey = [...callerConnectionsKey, sessionId];
  const query = useCursorWindow({
    enabled: sessionId !== null && role === 'customer',
    queryKey,
    sessionId,
    loadPage: (cursor, signal) =>
      getCallerConnectionsPage(cursor?.before, signal, cursor?.after),
  });
  const removal = useMutation({
    mutationKey: [...queryKey, 'remove'],
    retry: false,
    mutationFn: async (input: { hostId: string; sessionId: string | null }) => {
      if (
        input.sessionId === null ||
        input.sessionId !== useAuthStore.getState().sessionId ||
        useAuthStore.getState().role !== 'customer'
      )
        throw new Error('Sign in again to manage Connections.');
      return removeCallerConnection(input.hostId);
    },
    onSettled: async (_data, _error, input) => {
      if (input.sessionId === useAuthStore.getState().sessionId)
        await client.invalidateQueries({
          queryKey: [...callerConnectionsKey, input.sessionId],
        });
    },
  });
  const { reset } = removal;
  useEffect(() => {
    reset();
  }, [sessionId, reset]);
  const records = useMemo(() => {
    const unique = new Map<string, CallerConnection>();
    for (const page of query.data?.pages ?? [])
      for (const item of page.items)
        if (!unique.has(item.hostId)) unique.set(item.hostId, item);
    return [...unique.values()];
  }, [query.data]);
  return { query, removal, records };
};
