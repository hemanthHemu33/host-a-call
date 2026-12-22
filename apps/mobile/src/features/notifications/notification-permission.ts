import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';

import { syncCurrentSamvadDevice } from '@/features/auth/auth.adapters';

type PermissionState = 'granted' | 'denied' | 'unknown';

const statusFromPermission = (
  value: Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>,
): PermissionState =>
  value.granted ||
  value.ios?.status === Notifications.IosAuthorizationStatus.AUTHORIZED ||
  value.ios?.status === Notifications.IosAuthorizationStatus.EPHEMERAL ||
  value.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL
    ? 'granted'
    : 'denied';

export function useDeviceNotificationPermission() {
  const [permission, setPermission] = useState<PermissionState>('unknown');
  const refresh = useCallback(async () => {
    try {
      const value = await Notifications.getPermissionsAsync();
      setPermission(statusFromPermission(value));
      return value;
    } catch {
      setPermission('unknown');
      return null;
    }
  }, []);

  useEffect(() => {
    void refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refresh();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [refresh]);

  const enable = useCallback(async () => {
    try {
      const current = await refresh();
      if (!current) return;
      const next =
        statusFromPermission(current) === 'granted' || !current.canAskAgain
          ? current
          : await Notifications.requestPermissionsAsync();
      const status = statusFromPermission(next);
      setPermission(status);
      if (status === 'granted') {
        void syncCurrentSamvadDevice().catch(() => undefined);
      } else if (!next.canAskAgain) {
        await Linking.openSettings();
      }
    } catch {
      setPermission('unknown');
    }
  }, [refresh]);

  return { permission, enable };
}
