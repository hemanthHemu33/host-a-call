import { focusManager, onlineManager } from '@tanstack/react-query';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useAuthStore } from '@/store/auth.store';

export const discoveryContinuationDelayMs = 1000;
const canContinue = () => focusManager.isFocused() && onlineManager.isOnline();
const subscribeAvailability = (notify: () => void) => {
  const stopFocus = focusManager.subscribe(notify);
  const stopOnline = onlineManager.subscribe(notify);
  return () => {
    stopFocus();
    stopOnline();
  };
};

export const usePacedDiscoveryContinuation = ({
  enabled,
  sessionId,
  identity,
  cursor,
  fetchNextPage,
}: {
  enabled: boolean;
  sessionId: string | null;
  identity: unknown;
  cursor: string | null | undefined;
  fetchNextPage: (options: { cancelRefetch: false }) => Promise<unknown>;
}) => {
  const available = useSyncExternalStore(
    subscribeAvailability,
    canContinue,
    () => false,
  );
  const waiting = enabled && sessionId !== null && cursor != null && available;
  const fetchCurrentPage = useRef(fetchNextPage);
  useEffect(() => {
    fetchCurrentPage.current = fetchNextPage;
  }, [fetchNextPage]);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      if (canContinue() && sessionId === useAuthStore.getState().sessionId)
        void fetchCurrentPage.current({ cancelRefetch: false });
    }, discoveryContinuationDelayMs);
    return () => {
      clearTimeout(timer);
    };
  }, [waiting, sessionId, identity, cursor]);
  return waiting;
};
