import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryKey,
  hashKey,
} from '@tanstack/react-query';
import { useCallback, useEffect, useMemo } from 'react';
import { createApiError, FrontendApiError } from '@connecto/domain';
import { useAuthStore } from '@/store/auth.store';

export type WindowCursor = { before?: string; after?: string } | undefined;
type WindowPage = { nextCursor: string | null; previousCursor?: string | null };
const cursorWindowPages = 5;

export const useCursorWindow = <Page extends WindowPage>({
  queryKey,
  sessionId,
  enabled,
  loadPage,
  compact,
  staleTime = 15_000,
}: {
  queryKey: QueryKey;
  sessionId: string | null;
  enabled: boolean;
  loadPage: (cursor: WindowCursor, signal: AbortSignal) => Promise<Page>;
  compact?: (
    data: InfiniteData<Page, WindowCursor>,
  ) => InfiniteData<Page, WindowCursor>;
  staleTime?: number;
}) => {
  const client = useQueryClient();
  const windowKey = useMemo(() => [...queryKey, 'window-v1'], [queryKey]);
  const sourceKey = useMemo(() => [...windowKey, 'source'], [windowKey]);
  const assertActive = (signal: AbortSignal) => {
    if (
      !enabled ||
      sessionId === null ||
      signal.aborted ||
      sessionId !== useAuthStore.getState().sessionId
    ) {
      const error = new Error('List read cancelled.');
      error.name = 'AbortError';
      throw error;
    }
  };
  const source = useQuery({
    queryKey: sourceKey,
    enabled: enabled && sessionId !== null,
    staleTime,
    gcTime: 60_000,
    queryFn: async ({ signal }) => {
      assertActive(signal);
      const first = await loadPage(undefined, signal);
      await client.cancelQueries({ queryKey: windowKey, exact: true });
      assertActive(signal);
      const previous = client.getQueryData<{ generation: number }>(sourceKey);
      // Keep the current window until a new first page has succeeded.
      client.setQueryData<InfiniteData<Page, WindowCursor>>(windowKey, {
        pages: [first],
        pageParams: [undefined],
      });
      return {
        generation: (previous?.generation ?? 0) + 1,
        windowed: first.previousCursor !== undefined,
      };
    },
  });
  const windowed = source.data?.windowed === true;
  const window = useInfiniteQuery<
    Page,
    Error,
    InfiniteData<Page, WindowCursor>,
    QueryKey,
    WindowCursor
  >({
    queryKey: windowKey,
    enabled: false,
    initialPageParam: undefined,
    queryFn: async ({ signal, pageParam }) => {
      assertActive(signal);
      const page = await loadPage(pageParam, signal);
      assertActive(signal);
      if (windowed && page.previousCursor === undefined)
        throw new Error('Please refresh to load this list again.');
      return page;
    },
    getNextPageParam: (page) =>
      page.nextCursor ? { before: page.nextCursor } : undefined,
    getPreviousPageParam: (page) =>
      page.previousCursor ? { after: page.previousCursor } : undefined,
    maxPages: windowed ? cursorWindowPages : 0,
    staleTime,
    gcTime: 60_000,
  });
  const offline =
    (source.isPaused || window.isPaused) && window.data === undefined;
  const isError = source.isError || window.isError || offline;
  const error =
    source.error ??
    window.error ??
    (offline
      ? new FrontendApiError(
          createApiError({
            code: 'offline',
            message: 'Connect to the internet and try again.',
            retryable: true,
          }),
        )
      : null);
  const canFetch = () => {
    const state = client.getQueryState(sourceKey);
    return (
      enabled &&
      sessionId !== null &&
      sessionId === useAuthStore.getState().sessionId &&
      state?.fetchStatus === 'idle' &&
      state.status === 'success'
    );
  };
  const refreshSource = source.refetch;
  useEffect(() => {
    if (!compact || !windowed || !window.data) return;
    const next = compact(window.data);
    if (next !== window.data)
      client.setQueryData<InfiniteData<Page, WindowCursor>>(
        windowKey,
        (current) => (current === window.data ? next : current),
      );
  }, [client, compact, windowed, window.data, windowKey]);
  const refetch = useCallback(
    () =>
      enabled &&
      sessionId !== null &&
      sessionId === useAuthStore.getState().sessionId
        ? refreshSource({ cancelRefetch: false })
        : Promise.resolve(),
    [refreshSource, enabled, sessionId],
  );
  return {
    ...window,
    data: enabled ? window.data : undefined,
    revision: `${hashKey(queryKey)}:${String(source.data?.generation ?? 0)}`,
    generation: source.data?.generation ?? 0,
    isPending: !isError && window.isPending,
    isSuccess: !isError && window.isSuccess,
    isError,
    error,
    isFetching: source.isFetching || window.isFetching,
    isPaused: source.isPaused || window.isPaused,
    isRefetching: source.isFetching,
    isRefreshingFromStart: source.isFetching,
    isFetchNextPageError:
      !source.isError && !source.isFetching && window.isFetchNextPageError,
    isFetchPreviousPageError:
      !source.isError && !source.isFetching && window.isFetchPreviousPageError,
    fetchNextPage: (options?: { cancelRefetch?: boolean }) =>
      canFetch()
        ? window.fetchNextPage({ cancelRefetch: false, ...options })
        : Promise.resolve(),
    fetchPreviousPage: (options?: { cancelRefetch?: boolean }) =>
      canFetch()
        ? window.fetchPreviousPage({ cancelRefetch: false, ...options })
        : Promise.resolve(),
    refetch,
  };
};
