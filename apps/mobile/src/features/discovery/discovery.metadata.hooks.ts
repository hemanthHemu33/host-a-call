import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { normalizeApiError } from '@connecto/domain';
import { useAuthStore } from '@/store/auth.store';
import { loadDiscoveryFilterPage } from './discovery.adapters';
import { usePacedDiscoveryContinuation } from './discovery.continuation';
import {
  compactMetadataWindow,
  metadataPageError,
  metadataWindowSize,
  prepareMetadataPage,
  type MetadataCursor,
  type MetadataPage,
  type MetadataWindow,
} from './discovery.metadata';

const retry = (count: number, error: unknown) =>
  count < 2 && normalizeApiError(error).retryable;
type Direction = 'forward' | 'backward';

export const useDiscoveryMetadataQuery = (enabled: boolean) => {
  const sessionId = useAuthStore((state) => state.sessionId);
  const client = useQueryClient();
  const key = [
    'discovery',
    'home',
    sessionId,
    'metadata',
    'window-v1',
  ] as const;
  const sourceKey = [
    'discovery',
    'home',
    sessionId,
    'metadata-source',
    'window-v1',
  ] as const;
  const source = useQuery({
    queryKey: sourceKey,
    enabled: enabled && sessionId !== null,
    queryFn: async ({ signal }) => {
      const first = await loadDiscoveryFilterPage(undefined, signal);
      await client.cancelQueries({ queryKey: key, exact: true });
      if (signal.aborted || sessionId !== useAuthStore.getState().sessionId) {
        const error = new Error('Metadata read cancelled.');
        error.name = 'AbortError';
        throw error;
      }
      const previous = client.getQueryData<{ generation: number }>(sourceKey);
      // Refresh from the beginning, retaining the current window until the read succeeds.
      client.setQueryData<MetadataWindow>(key, {
        pages: [prepareMetadataPage(first)],
        pageParams: [undefined],
      });
      return {
        generation: (previous?.generation ?? 0) + 1,
        windowed:
          first.mode === 'catalog' && first.previousCursor !== undefined,
      };
    },
    staleTime: 30_000,
    gcTime: 60_000,
    retry,
  });
  const windowed = source.data?.windowed === true;
  const window = useInfiniteQuery<
    MetadataPage,
    Error,
    MetadataWindow,
    typeof key,
    MetadataCursor
  >({
    queryKey: key,
    // Only the first-page source refreshes automatically; compacted ranges cannot be replayed as raw pages.
    enabled: false,
    initialPageParam: undefined as MetadataCursor,
    queryFn: async ({ signal, pageParam }) => {
      const page = await loadDiscoveryFilterPage(
        pageParam?.after,
        signal,
        pageParam?.before,
      );
      if (
        windowed &&
        (page.mode !== 'catalog' || page.previousCursor === undefined)
      )
        throw metadataPageError();
      return prepareMetadataPage(
        page,
        pageParam,
        client.getQueryData<MetadataWindow>(key),
      );
    },
    getNextPageParam: (page): MetadataCursor =>
      page.nextCursor ? { after: page.nextCursor } : undefined,
    getPreviousPageParam: (page): MetadataCursor =>
      page.previousCursor ? { before: page.previousCursor } : undefined,
    maxPages: windowed ? metadataWindowSize : 0,
    staleTime: 30_000,
    gcTime: 60_000,
    retry,
  });
  useEffect(() => {
    if (!windowed || !window.data) return;
    const compacted = compactMetadataWindow(window.data);
    if (compacted !== window.data)
      client.setQueryData<MetadataWindow>(key, (current) =>
        current === window.data ? compacted : current,
      );
  }, [client, windowed, window.data, sessionId]);
  const generation = source.data?.generation ?? 0;
  const revision = `${sessionId ?? ''}:${String(generation)}`;
  const [direction, setDirection] = useState<{
    revision: string;
    side: Direction;
  }>({ revision: '', side: 'forward' });
  const [demand, setDemand] = useState<{
    revision: string;
    side: Direction;
    cursor: string | null | undefined;
  }>();
  const side = direction.revision === revision ? direction.side : 'forward';
  const edge =
    side === 'forward' ? window.data?.pages.at(-1) : window.data?.pages[0];
  const cursor = side === 'forward' ? edge?.nextCursor : edge?.previousCursor;
  const failed = source.isError || window.isError;
  const fetching = source.isFetching || window.isFetching;
  const hasMore =
    side === 'forward' ? window.hasNextPage : window.hasPreviousPage;
  const continuing =
    side === 'forward' ? edge?.continueForward : edge?.continueBackward;
  const waiting = usePacedDiscoveryContinuation({
    enabled:
      enabled &&
      hasMore &&
      !fetching &&
      !failed &&
      (continuing === true ||
        (demand?.revision === revision &&
          demand.side === side &&
          demand.cursor === cursor)),
    sessionId,
    identity: window.data,
    cursor,
    fetchNextPage:
      side === 'forward' ? window.fetchNextPage : window.fetchPreviousPage,
  });
  const requestPage = (side: Direction) => {
    if (fetching || failed) return;
    setDirection({ revision, side });
    setDemand({
      revision,
      side,
      cursor:
        side === 'forward'
          ? window.data?.pages.at(-1)?.nextCursor
          : window.data?.pages[0]?.previousCursor,
    });
  };
  const fetchPage = (
    side: Direction,
    options?: { cancelRefetch?: boolean },
  ) => {
    if (
      !enabled ||
      sessionId === null ||
      source.isFetching ||
      sessionId !== useAuthStore.getState().sessionId
    )
      return Promise.resolve();
    setDirection({ revision, side });
    return side === 'forward'
      ? window.fetchNextPage(options)
      : window.fetchPreviousPage(options);
  };
  return {
    ...window,
    generation,
    revision,
    isError: failed,
    isFetchPreviousPageError:
      !source.isError && !source.isFetching && window.isFetchPreviousPageError,
    isFetchNextPageError:
      !source.isError && !source.isFetching && window.isFetchNextPageError,
    error: source.error ?? window.error,
    isFetching: fetching,
    isPaused: source.isPaused || window.isPaused,
    isRefetching: source.isFetching,
    isRefreshingFromStart: source.isFetching,
    isContinuingAutomatically: waiting && side === 'forward',
    isContinuingBackward: waiting && side === 'backward',
    requestNextPage: () => {
      requestPage('forward');
    },
    requestPreviousPage: () => {
      requestPage('backward');
    },
    fetchNextPage: (options?: { cancelRefetch?: boolean }) =>
      fetchPage('forward', options),
    fetchPreviousPage: (options?: { cancelRefetch?: boolean }) =>
      fetchPage('backward', options),
    refetch: () => source.refetch({ cancelRefetch: false }),
  };
};
