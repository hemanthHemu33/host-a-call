import { describe, expect, it } from 'vitest';

import { parseMobileRuntimeConfig } from './runtime';

describe('mobile runtime dummy OTP', () => {
  it('enables the explicit development-only OTP', () => {
    const config = parseMobileRuntimeConfig({
      EXPO_PUBLIC_CONNECTO_DUMMY_OTP_CODE: '123456',
      EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED: 'true',
      EXPO_PUBLIC_CONNECTO_ENV: 'development',
    });

    expect(config.dummyOtp).toEqual({ code: '123456', enabled: true });
  });

  it('rejects a production build with development OTP enabled', () => {
    expect(() =>
      parseMobileRuntimeConfig({
        EXPO_PUBLIC_CONNECTO_DUMMY_OTP_CODE: '123456',
        EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED: 'true',
        EXPO_PUBLIC_CONNECTO_ENV: 'production',
      }),
    ).toThrow('Production requires');
  });
});
