import { z } from 'zod';

const flag = (value: string | undefined, fallback: boolean) => {
  if (value === undefined || value.trim() === '') return fallback;
  if (value !== 'true' && value !== 'false')
    throw new Error('Runtime flags must be true or false.');
  return value === 'true';
};

export const parseMobileRuntimeConfig = (
  input: Record<string, string | undefined>,
) => {
  const environment = z
    .enum(['development', 'preview', 'production'])
    .parse(input.EXPO_PUBLIC_CONNECTO_ENV ?? 'development');
  const mockMode = flag(input.EXPO_PUBLIC_CONNECTO_MOCK_MODE, false);
  const dummyOtpEnabled = flag(
    input.EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED,
    false,
  );
  const provider = z
    .enum(['mock', 'staging', 'production'])
    .parse(input.EXPO_PUBLIC_CONNECTO_PROVIDER ?? 'staging');
  const apiBaseUrl =
    input.EXPO_PUBLIC_CONNECTO_API_BASE_URL?.trim() ||
    'http://10.0.2.2:4000/api/v1';
  const apiUrl = new URL(apiBaseUrl);
  if (
    !['http:', 'https:'].includes(apiUrl.protocol) ||
    apiUrl.username ||
    apiUrl.password ||
    apiUrl.search ||
    apiUrl.hash
  ) {
    throw new Error(
      'The API URL must be an HTTP(S) URL without credentials, query or fragment.',
    );
  }
  if (!mockMode && provider === 'mock')
    throw new Error('The mock provider requires explicit mock mode.');
  if (
    environment === 'production' &&
    (mockMode ||
      dummyOtpEnabled ||
      provider !== 'production' ||
      !input.EXPO_PUBLIC_CONNECTO_API_BASE_URL?.trim() ||
      apiUrl.protocol !== 'https:' ||
      ['localhost', '127.0.0.1', '[::1]', '10.0.2.2'].includes(apiUrl.hostname))
  ) {
    throw new Error(
      'Production requires an explicit HTTPS API URL, production provider, and disabled mock mode and development OTP.',
    );
  }
  const dummyOtpCode =
    input.EXPO_PUBLIC_CONNECTO_DUMMY_OTP_CODE?.trim() || '246810';
  if (dummyOtpEnabled && !/^\d{6}$/.test(dummyOtpCode))
    throw new Error('The development OTP must contain 6 digits.');
  return {
    agoraAppId: input.EXPO_PUBLIC_CONNECTO_AGORA_APP_ID?.trim() ?? '',
    androidUpdateUrl:
      input.EXPO_PUBLIC_CONNECTO_ANDROID_UPDATE_URL?.trim() || null,
    apiBaseUrl: apiBaseUrl.replace(/\/+$/, ''),
    deepLinkHost:
      input.EXPO_PUBLIC_CONNECTO_DEEP_LINK_HOST?.trim() || 'connecto.local',
    dummyOtp: { code: dummyOtpCode, enabled: dummyOtpEnabled },
    environment,
    featureFlags: {
      developerScenarios: environment !== 'production',
      analyticsEnabled: flag(
        input.EXPO_PUBLIC_CONNECTO_ENABLE_ANALYTICS,
        false,
      ),
      referrals: flag(input.EXPO_PUBLIC_CONNECTO_ENABLE_REFERRALS, true),
      riveEnabled: flag(input.EXPO_PUBLIC_CONNECTO_ENABLE_RIVE, true),
      skiaHeavyVisualsEnabled: flag(
        input.EXPO_PUBLIC_CONNECTO_ENABLE_SKIA_HEAVY_VISUALS,
        true,
      ),
      videoCalls: flag(input.EXPO_PUBLIC_CONNECTO_ENABLE_VIDEO_UPGRADE, true),
    },
    iosUpdateUrl: input.EXPO_PUBLIC_CONNECTO_IOS_UPDATE_URL?.trim() || null,
    mockMode,
    providerMode: mockMode ? ('mock' as const) : provider,
  };
};
