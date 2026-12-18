import NetInfo from '@react-native-community/netinfo';
import {
  focusManager,
  onlineManager,
  QueryClient,
  type QueryClient as QueryClientType,
} from '@tanstack/react-query';
import { AppState } from 'react-native';

import {
  invalidationPolicy,
  normalizeApiError,
  type InvalidationScope,
} from '@connecto/domain';
import { useAuthStore } from '@/store/auth.store';

export const createMobileQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      mutations: {
        retry: false,
      },
      queries: {
        refetchOnReconnect: true,
        retry: (failureCount, error) =>
          failureCount < 2 && normalizeApiError(error).retryable,
        staleTime: 30_000,
      },
    },
  });

export const installAuthQueryIsolation = (queryClient: QueryClientType) =>
  useAuthStore.subscribe((current, previous) => {
    if (
      current.sessionId !== previous.sessionId ||
      current.role !== previous.role
    )
      queryClient.clear();
  });

export const installReactNativeQueryManagers = () => {
  focusManager.setFocused(AppState.currentState === 'active');
  const appStateSubscription = AppState.addEventListener('change', (status) => {
    focusManager.setFocused(status === 'active');
  });
  const unsubscribeNetInfo = NetInfo.addEventListener((state) => {
    onlineManager.setOnline(state.isConnected !== false);
  });

  return () => {
    appStateSubscription.remove();
    unsubscribeNetInfo();
  };
};

export const invalidateDomainQueries = async (
  queryClient: QueryClientType,
  scope: InvalidationScope,
) => {
  const walletChange = scope === 'payment' || scope === 'wallet';
  await Promise.all(
    [
      ...invalidationPolicy[scope],
      ...(walletChange ? [['discovery', 'call-target']] : []),
    ].map((queryKey) =>
      queryClient.invalidateQueries({
        queryKey: [...queryKey],
        ...(walletChange &&
        queryKey[0] === 'discovery' &&
        queryKey[1] === 'home'
          ? {
              predicate: ({ queryKey: cachedKey }) =>
                cachedKey.length < 4 || cachedKey[3] === 'context',
            }
          : {}),
      }),
    ),
  );
};
