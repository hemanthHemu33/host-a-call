import { describe, expect, it } from 'vitest';
import { createFrontendAdapters, createFrontendServices } from './index';
import { parseMobileRuntimeConfig } from './runtime';

const production = {
  EXPO_PUBLIC_CONNECTO_ENV: 'production',
  EXPO_PUBLIC_CONNECTO_PROVIDER: 'production',
  EXPO_PUBLIC_CONNECTO_API_BASE_URL: 'https://api.example.test/api/v1',
};

describe('production runtime boundaries', () => {
  it('defaults to real services with development OTP disabled', () => {
    expect(parseMobileRuntimeConfig({})).toMatchObject({
      mockMode: false,
      providerMode: 'staging',
      dummyOtp: { enabled: false },
    });
  });
  it.each([
    { EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'true' },
    { EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED: 'true' },
    { EXPO_PUBLIC_CONNECTO_API_BASE_URL: '' },
    { EXPO_PUBLIC_CONNECTO_API_BASE_URL: 'http://api.example.test/api/v1' },
    { EXPO_PUBLIC_CONNECTO_PROVIDER: 'staging' },
    { EXPO_PUBLIC_CONNECTO_PROVIDER: 'mock' },
  ])('rejects unsafe production configuration %j', (overrides) => {
    expect(() =>
      parseMobileRuntimeConfig({ ...production, ...overrides }),
    ).toThrow();
  });
  it('parses the real feature flags and disables internal routes in production', () => {
    expect(
      parseMobileRuntimeConfig({
        ...production,
        EXPO_PUBLIC_CONNECTO_ENABLE_REFERRALS: 'false',
        EXPO_PUBLIC_CONNECTO_ENABLE_VIDEO_UPGRADE: 'false',
      }),
    ).toMatchObject({
      providerMode: 'production',
      featureFlags: {
        developerScenarios: false,
        referrals: false,
        videoCalls: false,
      },
    });
  });
  it.each([
    'file:///tmp/api',
    'https://user:secret@api.example.test',
    'https://api.example.test?token=value',
  ])('rejects invalid API endpoints %s', (url) => {
    expect(() =>
      parseMobileRuntimeConfig({ EXPO_PUBLIC_CONNECTO_API_BASE_URL: url }),
    ).toThrow();
  });
  it.each(['staging', 'production'] as const)(
    'never returns fake profile, money or call data in %s',
    async (mode) => {
      const services = createFrontendServices(mode);
      await expect(services.customer.getProfile('account')).rejects.toThrow(
        'unavailable',
      );
      await expect(services.wallet.getWallet('account')).rejects.toThrow(
        'unavailable',
      );
      await expect(
        services.payment.verifyPayment({ paymentId: 'payment' }),
      ).rejects.toThrow('unavailable');
      await expect(
        createFrontendAdapters(mode).calls.completeCall('call'),
      ).rejects.toThrow('unavailable');
    },
  );
});
