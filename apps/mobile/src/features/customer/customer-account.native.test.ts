import { beforeEach, describe, expect, it, vi } from 'vitest';

const messaging = vi.hoisted(() => ({
  initial: vi.fn(),
  opened: vi.fn(),
  foreground: vi.fn(),
}));
const expo = vi.hoisted(() => ({
  last: vi.fn(),
  clear: vi.fn(),
  response: vi.fn(),
  handler: vi.fn(),
}));

vi.mock('@/config/runtime', () => ({
  mobileRuntimeConfig: { providerMode: 'samvad' },
}));
vi.mock('@react-native-firebase/messaging', () => ({
  getMessaging: () => ({}),
  getInitialNotification: messaging.initial,
  onNotificationOpenedApp: messaging.opened,
  onMessage: messaging.foreground,
}));
vi.mock('expo-notifications', () => ({
  getLastNotificationResponse: expo.last,
  clearLastNotificationResponse: expo.clear,
  addNotificationResponseReceivedListener: expo.response,
  setNotificationHandler: expo.handler,
}));

import { customerNotificationNativeBridge } from './customer-account.native';

const link = '/link/notification/open?notificationId=0123456789abcdef01234567';

describe('native notification routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    expo.last.mockReturnValue(null);
    expo.response.mockReturnValue({ remove: vi.fn() });
    messaging.opened.mockReturnValue(vi.fn());
    messaging.foreground.mockReturnValue(vi.fn());
  });

  it('opens a validated FCM notification after a cold start', async () => {
    messaging.initial.mockResolvedValue({ data: { deepLink: link } });
    await expect(
      customerNotificationNativeBridge.getInitialDeepLink(),
    ).resolves.toBe(link);
  });

  it('opens a Host incoming call after a terminated-app notification tap', async () => {
    messaging.initial.mockResolvedValue({
      data: { deepLink: '/call/incoming' },
    });
    await expect(
      customerNotificationNativeBridge.getInitialDeepLink(),
    ).resolves.toBe('/call/incoming');
  });

  it('uses the local response when FCM has no initial notification', async () => {
    messaging.initial.mockResolvedValue(null);
    expo.last.mockReturnValue({
      notification: { request: { content: { data: { deepLink: link } } } },
    });
    await expect(
      customerNotificationNativeBridge.getInitialDeepLink(),
    ).resolves.toBe(link);
    expect(expo.clear).toHaveBeenCalledOnce();
  });

  it('ignores arbitrary FCM routes and unsubscribes background listeners', () => {
    const listener = vi.fn();
    const unsubscribe = vi.fn();
    messaging.opened.mockReturnValue(unsubscribe);
    const stop =
      customerNotificationNativeBridge.subscribeToDeepLinks(listener);
    const opened = messaging.opened.mock.calls[0]?.[1] as (
      message: unknown,
    ) => void;
    opened({ data: { deepLink: '/(host)/settings' } });
    opened({ data: { deepLink: link } });
    expect(listener).toHaveBeenCalledExactlyOnceWith(link);
    stop();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('emits a validated foreground message for inbox refresh', () => {
    const listener = vi.fn();
    customerNotificationNativeBridge.subscribeToForegroundNotifications(
      listener,
    );
    const onMessage = messaging.foreground.mock.calls[0]?.[1] as (
      message: unknown,
    ) => void;
    onMessage({ data: { deepLink: link } });
    onMessage({ data: { deepLink: 'https://example.com' } });
    expect(listener).toHaveBeenCalledExactlyOnceWith(link);
  });
});
