import { useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';

import { runAfterInitialRender } from '@/utils/defer';
import { pushAppRoute } from '@/navigation/typed-navigation';
import { useAuthStore } from '@/store/auth.store';

import { customerNotificationNativeBridge } from './customer-account.native';

export const useCustomerNotificationRoutingBoundary = () => {
  const router = useRouter();
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const lastHandledRef = useRef<{ link: string; at: number } | null>(null);

  useEffect(() => {
    if (sessionId === null) return;
    let active = true;
    let unsubscribe: () => void = () => undefined;
    const canOpen = (deepLink: string) =>
      deepLink !== '/call/incoming' || role === 'host';
    const open = (deepLink: string) => {
      if (!canOpen(deepLink)) return;
      const previous = lastHandledRef.current;
      if (
        previous?.link === deepLink &&
        (deepLink !== '/call/incoming' || Date.now() - previous.at < 1_000)
      )
        return;
      lastHandledRef.current = { link: deepLink, at: Date.now() };
      pushAppRoute(router, deepLink);
    };

    const task = runAfterInitialRender(() => {
      if (!active) {
        return;
      }

      customerNotificationNativeBridge
        .getInitialDeepLink()
        .then((deepLink) => {
          if (active && deepLink !== null) open(deepLink);
        })
        .catch(() => undefined);

      unsubscribe = customerNotificationNativeBridge.subscribeToDeepLinks(open);
    });

    return () => {
      active = false;
      task.cancel();
      unsubscribe();
    };
  }, [role, router, sessionId]);
};
