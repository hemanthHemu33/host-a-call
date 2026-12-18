import { describe, expect, it } from 'vitest';
import { loadExpoConfig } from './app-config-fixture';

const production = {
  EXPO_PUBLIC_CONNECTO_ENV: 'production',
  EXPO_PUBLIC_CONNECTO_PROVIDER: 'production',
  EXPO_PUBLIC_CONNECTO_API_BASE_URL: 'https://api.example.test/api/v1',
  EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'false',
  EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED: 'false',
};
const firebasePlugins = [
  '@react-native-firebase/app',
  '@react-native-firebase/auth',
  '@react-native-firebase/messaging',
];

describe('platform Firebase configuration selection', () => {
  it.each([
    { android: true, ios: false },
    { android: false, ios: true },
    { android: true, ios: true },
  ])('accepts the available native platform configuration: %j', (files) => {
    const config = loadExpoConfig(production, files);
    expect(config.android?.googleServicesFile).toBe(
      files.android ? './google-services.json' : undefined,
    );
    expect(config.ios?.googleServicesFile).toBe(
      files.ios ? './GoogleService-Info.plist' : undefined,
    );
    for (const name of firebasePlugins) expect(config.plugins).toContain(name);
    expect(config.extra).toMatchObject({
      environment: 'production',
      provider: 'production',
      mockMode: false,
    });
  });

  it('requires configuration for at least one native platform outside mock mode', () => {
    expect(() =>
      loadExpoConfig(production, { android: false, ios: false }),
    ).toThrow('phone authentication requires');
  });

  it('allows the explicit development mock profile without native Firebase files', () => {
    const config = loadExpoConfig(
      {
        ...production,
        EXPO_PUBLIC_CONNECTO_ENV: 'development',
        EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'true',
      },
      { android: false, ios: false },
    );
    expect(config.extra?.mockMode).toBe(true);
    for (const name of firebasePlugins)
      expect(config.plugins).not.toContain(name);
    expect(config.android?.googleServicesFile).toBeUndefined();
    expect(config.ios?.googleServicesFile).toBeUndefined();
  });

  it.each([
    { EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'true' },
    { EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED: 'true' },
    { EXPO_PUBLIC_CONNECTO_API_BASE_URL: 'http://10.0.2.2:4000/api/v1' },
  ])(
    'preserves production admission before platform selection: %j',
    (override) => {
      expect(() =>
        loadExpoConfig(
          { ...production, ...override },
          { android: false, ios: true },
        ),
      ).toThrow('Production requires');
    },
  );
});
