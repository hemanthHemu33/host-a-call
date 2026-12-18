import * as Notifications from 'expo-notifications';
import {
  getInitialNotification,
  getMessaging,
  onMessage,
  onNotificationOpenedApp,
} from '@react-native-firebase/messaging';

import type { NotificationResponse } from 'expo-notifications';
import { mobileRuntimeConfig } from '@/config/runtime';
import { notificationDeepLinkFromPayload } from './notification-deep-link';

type NotificationScheduleInput = {
  body: string;
  deepLink: string;
  title: string;
};

let handlerInstalled = false;

const ensureNotificationHandler = () => {
  if (handlerInstalled) {
    return true;
  }

  Notifications.setNotificationHandler({
    handleNotification: () =>
      Promise.resolve({
        shouldPlaySound: false,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
  });
  handlerInstalled = true;

  return true;
};

const extractDeepLink = (response: NotificationResponse | null | undefined) => {
  return notificationDeepLinkFromPayload(
    response?.notification.request.content.data,
  );
};

export const customerNotificationNativeBridge = {
  async getInitialDeepLink() {
    if (mobileRuntimeConfig.providerMode !== 'mock') {
      try {
        const message = await getInitialNotification(getMessaging());
        const deepLink = notificationDeepLinkFromPayload(message?.data);
        if (deepLink) return deepLink;
      } catch {
        // A local notification response can still supply the destination.
      }
    }
    try {
      const deepLink = extractDeepLink(
        Notifications.getLastNotificationResponse(),
      );
      if (deepLink) Notifications.clearLastNotificationResponse();
      return deepLink;
    } catch {
      return null;
    }
  },
  scheduleLocalNotification: async (input: NotificationScheduleInput) => {
    if (!ensureNotificationHandler()) {
      return false;
    }

    try {
      const permission = await Notifications.getPermissionsAsync();

      if (!permission.granted) {
        return false;
      }

      await Notifications.scheduleNotificationAsync({
        content: {
          body: input.body,
          data: {
            deepLink: input.deepLink,
          },
          title: input.title,
        },
        trigger: null,
      });

      return true;
    } catch {
      return false;
    }
  },
  subscribeToDeepLinks(listener: (deepLink: string) => void) {
    let unsubscribeRemote: () => void = () => undefined;
    try {
      ensureNotificationHandler();
      const subscription =
        Notifications.addNotificationResponseReceivedListener((response) => {
          const deepLink = extractDeepLink(response);

          if (deepLink !== null) {
            listener(deepLink);
          }
        });

      if (mobileRuntimeConfig.providerMode !== 'mock') {
        try {
          unsubscribeRemote = onNotificationOpenedApp(
            getMessaging(),
            (message) => {
              const deepLink = notificationDeepLinkFromPayload(message.data);
              if (deepLink) listener(deepLink);
            },
          );
        } catch {
          // Expo's local notification listener remains available.
        }
      }

      return () => {
        subscription.remove();
        unsubscribeRemote();
      };
    } catch {
      return () => undefined;
    }
  },
  subscribeToForegroundNotifications(listener: (deepLink: string) => void) {
    if (mobileRuntimeConfig.providerMode === 'mock') return () => undefined;
    try {
      return onMessage(getMessaging(), (message) => {
        const deepLink = notificationDeepLinkFromPayload(message.data);
        if (deepLink) listener(deepLink);
      });
    } catch {
      return () => undefined;
    }
  },
};
