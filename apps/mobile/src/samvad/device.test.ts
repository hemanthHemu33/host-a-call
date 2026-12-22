import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({
  get: vi.fn<() => Promise<string | null>>(),
  set: vi.fn<() => Promise<void>>(),
}));
const notifications = vi.hoisted(() => ({
  channel: vi.fn<
    (_id: string, _options: Record<string, unknown>) => Promise<void>
  >(() => Promise.resolve()),
  permission: vi.fn(() => Promise.resolve({ granted: true })),
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3, MAX: 5 },
  getPermissionsAsync: notifications.permission,
  setNotificationChannelAsync: notifications.channel,
}));
vi.mock('@/platform/secure-storage', () => ({
  secureStorage: { getItemAsync: storage.get, setItemAsync: storage.set },
}));
vi.mock('expo-constants', () => ({
  default: { expoConfig: { name: 'Connecto' } },
}));
vi.mock('@react-native-firebase/messaging', () => ({
  getMessaging: vi.fn(),
  getToken: vi.fn(() => Promise.resolve('synthetic-device-token')),
  onTokenRefresh: vi.fn(),
}));
vi.mock('@/features/notifications/notifications.api', () => ({
  registerNotificationDevice: vi.fn(),
}));

describe('installation identity', () => {
  beforeEach(() => {
    vi.resetModules();
    storage.get.mockReset().mockResolvedValue(null);
    storage.set.mockReset().mockResolvedValue();
  });
  it('shares one identity and one write across concurrent first reads', async () => {
    const { getDeviceFingerprint } = await import('./device');
    const identities = await Promise.all(
      Array.from({ length: 10 }, getDeviceFingerprint),
    );
    expect(new Set(identities).size).toBe(1);
    expect(identities[0]).toMatch(/^install_/);
    expect(storage.get).toHaveBeenCalledTimes(1);
    expect(storage.set).toHaveBeenCalledTimes(1);
  });
  it('preserves an existing installation identifier', async () => {
    storage.get.mockResolvedValue('install-existing-identity');
    const { getDeviceFingerprint } = await import('./device');
    expect(await getDeviceFingerprint()).toBe('install-existing-identity');
    expect(storage.set).not.toHaveBeenCalled();
  });
  it('does not wait for notification setup when preparing sign-in identity', async () => {
    notifications.permission.mockClear();
    const { getSamvadDeviceContext } = await import('./device');
    const device = await getSamvadDeviceContext(false);
    expect(device.deviceFingerprint).toMatch(/^install_/);
    expect(device.platform).toBe('android');
    expect(notifications.permission).not.toHaveBeenCalled();
  });
  it('does not return an unpersisted identity and permits retry after a storage failure', async () => {
    storage.set.mockRejectedValueOnce(new Error('Storage unavailable'));
    const { getDeviceFingerprint } = await import('./device');
    await expect(getDeviceFingerprint()).rejects.toThrow('Storage unavailable');
    await expect(getDeviceFingerprint()).resolves.toMatch(/^install_/);
    expect(storage.set).toHaveBeenCalledTimes(2);
  });
  it('permits retry after a synchronous secure-storage failure', async () => {
    storage.get.mockImplementationOnce(() => {
      throw new Error('Native storage unavailable');
    });
    const { getDeviceFingerprint } = await import('./device');
    await expect(getDeviceFingerprint()).rejects.toThrow(
      'Native storage unavailable',
    );
    await expect(getDeviceFingerprint()).resolves.toMatch(/^install_/);
    expect(storage.set).toHaveBeenCalledTimes(1);
  });
});

describe('Android incoming-call notifications', () => {
  it('uses the operating system default sound without a custom resource', async () => {
    const { getNativeNotificationToken } = await import('./device');
    await expect(getNativeNotificationToken()).resolves.toBe(
      'synthetic-device-token',
    );
    const incoming = notifications.channel.mock.calls.find(
      ([id]) => id === 'incoming-calls',
    );
    expect(incoming).toBeDefined();
    expect(incoming?.[1]).toMatchObject({
      name: 'Incoming calls',
      importance: 5,
      vibrationPattern: [0, 500, 250, 500],
    });
    expect(incoming?.[1]).not.toHaveProperty('sound');
  });
});
