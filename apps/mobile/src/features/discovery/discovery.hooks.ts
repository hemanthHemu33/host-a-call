import { hashKey, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import {
  normalizeApiError,
  createApiError,
  FrontendApiError,
} from '@connecto/domain';

import { useAuthStore } from '@/store/auth.store';
import { useCursorWindow } from '@/data/cursor-window';
import { compactHostWindow } from './discovery.host-window';
import type { DiscoveryHostPage } from './discovery.types';

import {
  loadDiscoveryContext,
  loadDiscoveryPage,
  loadDiscoveryCallTarget,
} from './discovery.adapters';
import {
  defaultDiscoveryFilters,
  type DiscoveryFilters,
} from './discovery.models';
import type { SamvadDiscoveryQuery } from '@/features/auth/samvad-auth.api';
import { useDiscoveryMetadataQuery } from './discovery.metadata.hooks';

const levelByRank = {
  bronze: 'STARTER',
  silver: 'ACTIVE',
  gold: 'PRO',
  platinum: 'EXPERT',
  diamond: 'ELITE',
} as const;

export const discoveryApiFilters = (
  filters: DiscoveryFilters,
  intent: string | null,
): SamvadDiscoveryQuery => ({
  ...(filters.language === 'all' ? {} : { language: filters.language }),
  ...(filters.rank === 'all' ? {} : { hostLevel: levelByRank[filters.rank] }),
  ...(filters.topRated ? { minRating: 4.7 } : {}),
  ...(filters.onlineOnly ? { onlineOnly: true } : {}),
  ...(filters.newHostsOnly ? { newHostsOnly: true } : {}),
  ...(intent === null ? {} : { intent }),
});

export const shouldRetryDiscoveryHome = (
  failureCount: number,
  error: unknown,
) => failureCount < 2 && normalizeApiError(error).retryable;

export const useDiscoveryHomeQuery = (
  filters = defaultDiscoveryFilters,
  intent: string | null = null,
  enabled = true,
) => {
  const sessionId = useAuthStore((state) => state.sessionId);
  const client = useQueryClient();
  const apiFilters = useMemo(
    () => discoveryApiFilters(filters, intent),
    [filters, intent],
  );
  const context = useQuery({
    enabled: sessionId !== null && enabled,
    queryKey: ['discovery', 'home', sessionId, 'context'] as const,
    queryFn: ({ signal }) => loadDiscoveryContext(signal),
    retry: shouldRetryDiscoveryHome,
    staleTime: 30_000,
  });

  const metadata = useDiscoveryMetadataQuery(enabled);
  const metadataFilters = useMemo(
    () => ({
      intents: [
        ...new Set(metadata.data?.pages.flatMap((page) => page.intents) ?? []),
      ],
      languages: [
        ...new Set(
          metadata.data?.pages.flatMap((page) => page.languages) ?? [],
        ),
      ],
    }),
    [metadata.data],
  );

  const hostKey = useMemo(
    () => ['discovery', 'home', sessionId, apiFilters] as const,
    [sessionId, apiFilters],
  );
  const query = useCursorWindow<DiscoveryHostPage>({
    enabled: sessionId !== null && enabled,
    sessionId,
    queryKey: hostKey,
    // Host IDs ascend; the shared window's next/previous transport slots map to after/before.
    loadPage: async (cursor, signal) => {
      const page = await loadDiscoveryPage(
        apiFilters,
        cursor?.before,
        signal,
        cursor?.after,
      );
      return {
        ...page,
        nextEmpty: page.hosts.length === 0,
        previousEmpty: page.hosts.length === 0,
      };
    },
    compact: compactHostWindow,
    staleTime: 30_000,
  });
  const [direction, setDirection] = useState<{
    revision: string;
    previous: boolean;
  }>({ revision: '', previous: false });
  const backwards = direction.revision === query.revision && direction.previous;
  const continuationIdentity = useMemo(
    () => ({ data: query.data, backwards, revision: query.revision }),
    [query.data, backwards, query.revision],
  );
  const edge = backwards ? query.data?.pages[0] : query.data?.pages.at(-1);
  const fetchNextPage = (options?: { cancelRefetch?: boolean }) => {
    setDirection({ revision: query.revision, previous: false });
    return query.fetchNextPage(options);
  };
  const fetchPreviousPage = (options?: { cancelRefetch?: boolean }) => {
    setDirection({ revision: query.revision, previous: true });
    return query.fetchPreviousPage(options);
  };
  useEffect(() => {
    if (sessionId === null) return;
    const variants = new Map<
      string,
      { key: unknown[]; hash: string; updatedAt: number; unused: boolean }
    >();
    for (const entry of client
      .getQueryCache()
      .findAll({ queryKey: ['discovery', 'home', sessionId] })) {
      if (typeof entry.queryKey[3] !== 'object' || entry.queryKey[3] === null)
        continue;
      const key = entry.queryKey.slice(0, 4),
        id = hashKey(key);
      const variant = variants.get(id) ?? {
        key,
        hash: id,
        updatedAt: 0,
        unused: true,
      };
      variant.updatedAt = Math.max(
        variant.updatedAt,
        entry.state.dataUpdatedAt,
      );
      variant.unused &&=
        entry.getObserversCount() === 0 && entry.state.fetchStatus === 'idle';
      variants.set(id, variant);
    }
    const unused = [...variants.values()]
      .filter((variant) => variant.unused)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    for (const variant of unused.slice(4))
      client.removeQueries({
        queryKey: variant.key,
        predicate: (entry) =>
          hashKey(entry.queryKey.slice(0, 4)) === variant.hash &&
          entry.getObserversCount() === 0 &&
          entry.state.fetchStatus === 'idle',
      });
  }, [client, sessionId, apiFilters, query.dataUpdatedAt]);
  const hosts = useMemo(
    () => [
      ...new Map(
        query.data?.pages
          .flatMap((page) => page.hosts)
          .map((host) => [host.id, host]) ?? [],
      ).values(),
    ],
    [query.data],
  );
  const metadataBlocksHome =
    metadata.isError &&
    (metadata.data === undefined ||
      normalizeApiError(metadata.error).code === 'unauthorized');
  const offlineWithoutData =
    (query.isPaused || context.isPaused || metadata.isPaused) &&
    (query.data === undefined ||
      context.data === undefined ||
      metadata.data === undefined);
  const isError =
    query.isError ||
    context.isError ||
    metadataBlocksHome ||
    offlineWithoutData;
  return {
    ...query,
    fetchNextPage,
    fetchPreviousPage,
    continuationIdentity,
    continuationIsPrevious: backwards,
    continuationCursor: backwards ? edge?.previousCursor : edge?.nextCursor,
    hasContinuationPage: backwards ? query.hasPreviousPage : query.hasNextPage,
    needsContinuation: backwards
      ? edge?.previousEmpty === true
      : edge?.nextEmpty === true,
    fetchContinuationPage: backwards ? fetchPreviousPage : fetchNextPage,
    isPending:
      !isError && (query.isPending || context.isPending || metadata.isPending),
    isFetching: query.isFetching || context.isFetching,
    isRefetching:
      query.isRefetching || context.isRefetching || metadata.isRefetching,
    isError,
    error:
      context.error ??
      query.error ??
      (metadataBlocksHome ? metadata.error : null) ??
      (offlineWithoutData
        ? new FrontendApiError(
            createApiError({
              code: 'offline',
              message: 'Connect to the internet and try again.',
              retryable: true,
            }),
          )
        : null),
    metadata,
    refetch: () =>
      Promise.all([context.refetch(), query.refetch(), metadata.refetch()]),
    data:
      query.data === undefined ||
      context.data === undefined ||
      metadata.data === undefined
        ? undefined
        : {
            ...context.data,
            filters: metadataFilters,
            hosts,
            nextCursor:
              query.data.pages[query.data.pages.length - 1].nextCursor,
          },
  };
};

export const useDiscoveryCallTargetQuery = (hostId: string | undefined) => {
  const sessionId = useAuthStore((state) => state.sessionId);
  const query = useQuery({
    enabled: sessionId !== null && hostId !== undefined,
    queryKey: ['discovery', 'call-target', sessionId, hostId] as const,
    queryFn: ({ signal }) => {
      if (hostId === undefined)
        throw new Error('Choose a Host before preparing a call.');
      return loadDiscoveryCallTarget(hostId, signal);
    },
    retry: shouldRetryDiscoveryHome,
    staleTime: 0,
    gcTime: 0,
  });
  return {
    ...query,
    data: query.isFetching || query.isError ? undefined : query.data,
    isPending:
      hostId !== undefined &&
      !query.isError &&
      (query.isPending || query.isFetching),
  };
};
