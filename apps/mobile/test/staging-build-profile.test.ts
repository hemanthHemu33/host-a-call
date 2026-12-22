import { describe, expect, it } from 'vitest';
import { loadExpoConfig } from './app-config-fixture';
describe('isolated native staging builds', () => {
  const staging = {
    CONNECTO_NATIVE_VARIANT: 'staging',
    EXPO_PUBLIC_CONNECTO_ENV: 'preview',
    EXPO_PUBLIC_CONNECTO_PROVIDER: 'production',
    EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'false',
    EXPO_PUBLIC_CONNECTO_API_BASE_URL: 'https://staging.example.test/api/v1',
  };
  it('uses separate install identity, deep-link scheme and Firebase files', () => {
    const result = loadExpoConfig(staging);
    expect(result.android?.package).toBe('com.connecto.mobile.staging');
    expect(result.ios?.bundleIdentifier).toBe('com.connecto.mobile.staging');
    expect(result.android?.googleServicesFile).toBe(
      './google-services.staging.json',
    );
    expect(result.ios?.googleServicesFile).toBe(
      './GoogleService-Info.staging.plist',
    );
    expect(result.scheme).toBe('connecto-staging');
  });
  it('preserves production application IDs', () => {
    const result = loadExpoConfig({
      ...staging,
      CONNECTO_NATIVE_VARIANT: 'production',
      EXPO_PUBLIC_CONNECTO_ENV: 'production',
    });
    expect(result.android?.package).toBe('com.connecto.mobile');
    expect(result.ios?.bundleIdentifier).toBe('com.connecto.mobile');
    expect(result.scheme).toBe('connecto');
  });
  it('rejects staging application identity with production runtime', () => {
    expect(() =>
      loadExpoConfig({ ...staging, EXPO_PUBLIC_CONNECTO_ENV: 'production' }),
    ).toThrow('staging native build');
  });
  it('does not silently accept an unknown build variant', () => {
    expect(() =>
      loadExpoConfig({ ...staging, CONNECTO_NATIVE_VARIANT: 'invalid' }),
    ).toThrow();
  });
  it('does not use production Firebase files when staging files are absent', () => {
    expect(() =>
      loadExpoConfig(staging, {
        android: true,
        ios: true,
        stagingAndroid: false,
        stagingIos: false,
      }),
    ).toThrow();
  });
});
