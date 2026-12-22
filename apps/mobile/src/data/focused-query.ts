import {
  useQueryClient,
  type QueryKey,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useLayoutEffect, useRef } from 'react';

export function useFocusedQueryRefresh(
  query: Pick<UseQueryResult, 'isEnabled' | 'refetch'>,
  queryKey: QueryKey,
) {
  const client = useQueryClient();
  const { isEnabled, refetch } = query;
  const current = useRef({ isEnabled, queryKey, refetch });
  useLayoutEffect(() => {
    current.current = { isEnabled, queryKey, refetch };
  }, [isEnabled, queryKey, refetch]);
  useFocusEffect(
    useCallback(() => {
      const latest = current.current;
      if (!latest.isEnabled) return;
      const cached = client
        .getQueryCache()
        .find({ queryKey: latest.queryKey, exact: true });
      if (!cached) return;
      // These screens share the client's freshness policy; hidden routes may be frozen.
      const configured = client.defaultQueryOptions({
        queryKey: latest.queryKey,
      }).staleTime;
      const staleTime =
        typeof configured === 'function' ? configured(cached) : configured;
      if (cached.isStaleByTime(staleTime))
        void latest.refetch({ cancelRefetch: false });
    }, [client]),
  );
}
