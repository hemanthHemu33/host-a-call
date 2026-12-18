import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { customerNotificationNativeBridge } from '@/features/customer/customer-account.native';

import {
  createMobileQueryClient,
  installAuthQueryIsolation,
  installReactNativeQueryManagers,
} from './query-client';

export function MobileQueryProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState<QueryClient>(() => createMobileQueryClient());

  useEffect(() => {
    const removeManagers = installReactNativeQueryManagers();
    const removeAuthIsolation = installAuthQueryIsolation(queryClient);
    return () => {
      removeAuthIsolation();
      removeManagers();
    };
  }, [queryClient]);

  useEffect(
    () =>
      customerNotificationNativeBridge.subscribeToForegroundNotifications(
        (deepLink) => {
          void queryClient.invalidateQueries({
            queryKey: ['account-notifications'],
          });
          void customerNotificationNativeBridge.scheduleLocalNotification({
            title: 'Connecto update',
            body: 'You have a new account notification.',
            deepLink,
          });
        },
      ),
    [queryClient],
  );

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
