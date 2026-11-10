import { z } from 'zod';

const environmentSchema = z.enum(['development', 'preview', 'production']);
const providerModeSchema = z.enum(['mock', 'staging', 'production']);

const parseBoolean = (value: string | undefined, fallback: boolean) =>
  value === 'true' ? true : value === 'false' ? false : fallback;

const optionalUrl = (value: string | undefined) => {
  const normalized = value?.trim();
  return normalized === undefined || normalized.length === 0
    ? null
    : normalized;
};

export const parseMobileRuntimeConfig = (
  input: Record<string, string | undefined>,
) => {
  const environment = environmentSchema
    .catch('development')
    .parse(input.EXPO_PUBLIC_CONNECTO_ENV);
  const mockMode = parseBoolean(input.EXPO_PUBLIC_CONNECTO_MOCK_MODE, false);
  const dummyOtpCode =
    input.EXPO_PUBLIC_CONNECTO_DUMMY_OTP_CODE?.trim() || '123456';
  const dummyOtpEnabled =
    environment !== 'production' &&
    parseBoolean(input.EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED, false);

  if (dummyOtpEnabled && !/^\d{6}$/.test(dummyOtpCode)) {
    throw new Error('EXPO_PUBLIC_CONNECTO_DUMMY_OTP_CODE must be 6 digits.');
  }

  return {
    agoraAppId: input.EXPO_PUBLIC_CONNECTO_AGORA_APP_ID?.trim() || null,
    androidUpdateUrl: optionalUrl(
      input.EXPO_PUBLIC_CONNECTO_ANDROID_UPDATE_URL,
    ),
    apiBaseUrl: z
      .url()
      .parse(
        input.EXPO_PUBLIC_CONNECTO_API_BASE_URL?.trim() ||
          'http://10.0.2.2:4000/api/v1',
      ),
    deepLinkHost:
      input.EXPO_PUBLIC_CONNECTO_DEEP_LINK_HOST?.trim() || 'connecto.local',
    dummyOtp: {
      code: dummyOtpCode,
      enabled: dummyOtpEnabled,
    },
    environment,
    featureFlags: {
      analytics: parseBoolean(
        input.EXPO_PUBLIC_CONNECTO_ENABLE_ANALYTICS,
        false,
      ),
      referrals: parseBoolean(
        input.EXPO_PUBLIC_CONNECTO_ENABLE_REFERRALS,
        true,
      ),
      rive: parseBoolean(input.EXPO_PUBLIC_CONNECTO_ENABLE_RIVE, true),
      skiaHeavyVisuals: parseBoolean(
        input.EXPO_PUBLIC_CONNECTO_ENABLE_SKIA_HEAVY_VISUALS,
        true,
      ),
      videoUpgrade: parseBoolean(
        input.EXPO_PUBLIC_CONNECTO_ENABLE_VIDEO_UPGRADE,
        true,
      ),
    },
    iosUpdateUrl: optionalUrl(input.EXPO_PUBLIC_CONNECTO_IOS_UPDATE_URL),
    mockMode,
    providerMode: mockMode
      ? 'mock'
      : providerModeSchema
          .catch('staging')
          .parse(input.EXPO_PUBLIC_CONNECTO_PROVIDER),
  } as const;
};

// Expo only inlines EXPO_PUBLIC_* values when they are referenced with dot
// notation. Passing process.env directly works in Metro development, but leaves
// these values undefined in a standalone bundle.
const bundledPublicEnv = {
  EXPO_PUBLIC_CONNECTO_AGORA_APP_ID:
    process.env.EXPO_PUBLIC_CONNECTO_AGORA_APP_ID,
  EXPO_PUBLIC_CONNECTO_ANDROID_UPDATE_URL:
    process.env.EXPO_PUBLIC_CONNECTO_ANDROID_UPDATE_URL,
  EXPO_PUBLIC_CONNECTO_API_BASE_URL:
    process.env.EXPO_PUBLIC_CONNECTO_API_BASE_URL,
  EXPO_PUBLIC_CONNECTO_DEEP_LINK_HOST:
    process.env.EXPO_PUBLIC_CONNECTO_DEEP_LINK_HOST,
  EXPO_PUBLIC_CONNECTO_DUMMY_OTP_CODE:
    process.env.EXPO_PUBLIC_CONNECTO_DUMMY_OTP_CODE,
  EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED:
    process.env.EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED,
  EXPO_PUBLIC_CONNECTO_ENABLE_ANALYTICS:
    process.env.EXPO_PUBLIC_CONNECTO_ENABLE_ANALYTICS,
  EXPO_PUBLIC_CONNECTO_ENABLE_REFERRALS:
    process.env.EXPO_PUBLIC_CONNECTO_ENABLE_REFERRALS,
  EXPO_PUBLIC_CONNECTO_ENABLE_RIVE:
    process.env.EXPO_PUBLIC_CONNECTO_ENABLE_RIVE,
  EXPO_PUBLIC_CONNECTO_ENABLE_SKIA_HEAVY_VISUALS:
    process.env.EXPO_PUBLIC_CONNECTO_ENABLE_SKIA_HEAVY_VISUALS,
  EXPO_PUBLIC_CONNECTO_ENABLE_VIDEO_UPGRADE:
    process.env.EXPO_PUBLIC_CONNECTO_ENABLE_VIDEO_UPGRADE,
  EXPO_PUBLIC_CONNECTO_ENV: process.env.EXPO_PUBLIC_CONNECTO_ENV,
  EXPO_PUBLIC_CONNECTO_IOS_UPDATE_URL:
    process.env.EXPO_PUBLIC_CONNECTO_IOS_UPDATE_URL,
  EXPO_PUBLIC_CONNECTO_MOCK_MODE:
    process.env.EXPO_PUBLIC_CONNECTO_MOCK_MODE,
  EXPO_PUBLIC_CONNECTO_PROVIDER:
    process.env.EXPO_PUBLIC_CONNECTO_PROVIDER,
};

export const mobileRuntimeConfig = parseMobileRuntimeConfig(bundledPublicEnv);
