import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import {
  getMessaging,
  getToken,
  onTokenRefresh,
} from '@react-native-firebase/messaging';
import { Platform } from 'react-native';

import { secureStorage } from '@/platform/secure-storage';

import type { SamvadDeviceContext } from './api';
import { registerNotificationDevice } from '@/features/notifications/notifications.api';

const fingerprintStorageKey = 'connecto.samvad.device-fingerprint';

const createInstallFingerprint = () =>
  `install_${Date.now().toString(36)}_${Array.from({ length: 4 }, () =>
    Math.random().toString(36).slice(2),
  ).join('_')}`;

let pendingFingerprint: Promise<string> | null = null;
export const getDeviceFingerprint = () => {
  pendingFingerprint ??= (async () => {
    const existing = await secureStorage.getItemAsync(fingerprintStorageKey);
    if (existing !== null && existing.length >= 16) return existing;
    const created = createInstallFingerprint();
    await secureStorage.setItemAsync(fingerprintStorageKey, created);
    return created;
  })().finally(() => {
    pendingFingerprint = null;
  });
  return pendingFingerprint;
};

const hasNotificationPermission = (
  permission: Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>,
) =>
  permission.granted ||
  permission.ios?.status === Notifications.IosAuthorizationStatus.AUTHORIZED ||
  permission.ios?.status === Notifications.IosAuthorizationStatus.EPHEMERAL ||
  permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;

export const getNativeNotificationToken = async () => {
  if (Platform.OS === 'web') return null;
  try {
    const permission = await Notifications.getPermissionsAsync();
    if (!hasNotificationPermission(permission)) return null;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('account-updates', {
        name: 'Account updates',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
      await Notifications.setNotificationChannelAsync('incoming-calls', {
        name: 'Incoming calls',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 500, 250, 500],
      });
    }
    // FCM token APIs remain required while the app uses token-based device delivery.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    const token = await getToken(getMessaging());
    return typeof token === 'string' && token.length >= 16 ? token : null;
  } catch {
    return null;
  }
};

export const getSamvadDeviceContext = async (
  includeNotificationToken = true,
): Promise<SamvadDeviceContext> => {
  const platform = ['android', 'ios', 'web'].includes(Platform.OS)
    ? (Platform.OS as 'android' | 'ios' | 'web')
    : 'unknown';
  const [deviceFingerprint, fcmToken] = await Promise.all([
    getDeviceFingerprint(),
    includeNotificationToken ? getNativeNotificationToken() : null,
  ]);

  return {
    deviceFingerprint,
    deviceName: `${Constants.expoConfig?.name ?? 'Connecto'} on ${Platform.OS}`,
    ...(fcmToken === null ? {} : { fcmToken }),
    platform,
  };
};

export const watchNotificationTokenChanges = () => {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios')
    return () => undefined;
  try {
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    return onTokenRefresh(getMessaging(), (token) => {
      void getDeviceFingerprint()
        .then((installationId) =>
          registerNotificationDevice({
            installationId,
            token,
            platform: Platform.OS as 'android' | 'ios',
          }),
        )
        .catch(() => undefined);
    });
  } catch {
    return () => undefined;
  }
};
