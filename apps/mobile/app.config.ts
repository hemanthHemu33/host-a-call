import type { ExpoConfig } from 'expo/config';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const parseBoolean = (value: string | undefined, fallback: boolean) =>
  value === 'true' ? true : value === 'false' ? false : fallback;
const optionalUrl = (value: string | undefined) => {
  const normalized = value?.trim();
  return normalized === undefined || normalized.length === 0
    ? null
    : normalized;
};
const parseMobileRuntimeConfig = (
  input: Record<string, string | undefined>,
) => {
  const environment = ['development', 'preview', 'production'].includes(
    input.EXPO_PUBLIC_CONNECTO_ENV ?? '',
  )
    ? (input.EXPO_PUBLIC_CONNECTO_ENV as
        'development' | 'preview' | 'production')
    : 'development';
  const mockMode = parseBoolean(input.EXPO_PUBLIC_CONNECTO_MOCK_MODE, false);
  const apiBaseUrl =
    input.EXPO_PUBLIC_CONNECTO_API_BASE_URL?.trim() ||
    'http://10.0.2.2:4000/api/v1';

  const apiUrl = new URL(apiBaseUrl);
  if (
    environment === 'production' &&
    (mockMode ||
      input.EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED === 'true' ||
      input.EXPO_PUBLIC_CONNECTO_PROVIDER !== 'production' ||
      !input.EXPO_PUBLIC_CONNECTO_API_BASE_URL?.trim() ||
      apiUrl.protocol !== 'https:' ||
      apiUrl.username ||
      apiUrl.password ||
      apiUrl.search ||
      apiUrl.hash ||
      ['localhost', '127.0.0.1', '[::1]', '10.0.2.2'].includes(apiUrl.hostname))
  ) {
    throw new Error(
      'Production requires an explicit HTTPS API URL, production provider, and disabled mock mode and development OTP.',
    );
  }

  return {
    apiBaseUrl,
    deepLinkHost:
      input.EXPO_PUBLIC_CONNECTO_DEEP_LINK_HOST?.trim() || 'connecto.local',
    environment,
    iosUpdateUrl: optionalUrl(input.EXPO_PUBLIC_CONNECTO_IOS_UPDATE_URL),
    mockMode,
    providerMode: mockMode
      ? 'mock'
      : input.EXPO_PUBLIC_CONNECTO_PROVIDER === 'production'
        ? 'production'
        : 'staging',
    androidUpdateUrl: optionalUrl(
      input.EXPO_PUBLIC_CONNECTO_ANDROID_UPDATE_URL,
    ),
  } as const;
};

const runtimeConfig = parseMobileRuntimeConfig(process.env);
const nativeVariant = process.env.CONNECTO_NATIVE_VARIANT ?? 'production';
if (!['production', 'staging'].includes(nativeVariant)) {
  throw new Error('CONNECTO_NATIVE_VARIANT must be production or staging.');
}
if (nativeVariant === 'staging' && runtimeConfig.environment === 'production') {
  throw new Error(
    'A staging native build cannot use the production environment.',
  );
}
const nativeApplicationId =
  nativeVariant === 'staging'
    ? 'com.connecto.mobile.staging'
    : 'com.connecto.mobile';
const runtimeApiUrl = new URL(runtimeConfig.apiBaseUrl);
const usesAndroidEmulatorApi =
  runtimeConfig.environment !== 'production' &&
  runtimeApiUrl.protocol === 'http:' &&
  runtimeApiUrl.hostname === '10.0.2.2';
const androidGoogleServicesFile =
  nativeVariant === 'staging'
    ? './google-services.staging.json'
    : './google-services.json';
const iosGoogleServicesFile =
  nativeVariant === 'staging'
    ? './GoogleService-Info.staging.plist'
    : './GoogleService-Info.plist';
const hasAndroidGoogleServices = existsSync(
  join(__dirname, androidGoogleServicesFile),
);
const hasIosGoogleServices = existsSync(join(__dirname, iosGoogleServicesFile));

if (
  !runtimeConfig.mockMode &&
  !hasAndroidGoogleServices &&
  !hasIosGoogleServices
) {
  throw new Error(
    `Samvad phone authentication requires apps/mobile/${androidGoogleServicesFile.slice(2)} for Android or apps/mobile/${iosGoogleServicesFile.slice(2)} for iOS from the configured Firebase project.`,
  );
}

const firebasePlugins =
  hasAndroidGoogleServices || hasIosGoogleServices
    ? [
        '@react-native-firebase/app',
        '@react-native-firebase/auth',
        '@react-native-firebase/messaging',
        './plugins/with-compatible-firebase-android-bom',
      ]
    : [];

const config: ExpoConfig = {
  name: nativeVariant === 'staging' ? 'Connecto Staging' : 'Connecto',
  slug: 'connecto',
  scheme: nativeVariant === 'staging' ? 'connecto-staging' : 'connecto',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  experiments: {
    typedRoutes: true,
  },
  plugins: [
    ['expo-router', { root: './src/app' }],
    'expo-dev-client',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#ffffff',
        android: {
          drawable: {
            icon: './assets/splash-screen.xml',
          },
        },
      },
    ],
    './plugins/with-phone-number-hint',
    './plugins/with-call-foreground-service',
    './plugins/with-android-signing-safeguard',
    [
      './plugins/with-local-api-network-security',
      { enabled: usesAndroidEmulatorApi },
    ],
    ...firebasePlugins,
    [
      './plugins/with-mock-firebase-autolinking',
      { excludeFirebase: runtimeConfig.mockMode },
    ],
    'expo-status-bar',
    'expo-font',
    [
      'expo-image-picker',
      {
        cameraPermission: 'Allow Connecto to use your camera for video calls.',
        photosPermission:
          'Allow Connecto to access your photos for your profile and KYC identity document during onboarding.',
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: 'Allow Connecto to use your camera for video calls.',
      },
    ],
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Allow Connecto to detect your city or region from this phone for safer matching.',
      },
    ],
    [
      'expo-notifications',
      {
        mode:
          runtimeConfig.environment === 'production'
            ? 'production'
            : 'development',
      },
    ],
    [
      'expo-audio',
      {
        enableBackgroundPlayback: false,
        enableBackgroundRecording: false,
        microphonePermission:
          'Allow Connecto to use your microphone for voice calls after you start a call.',
        recordAudioAndroid: true,
      },
    ],
    'expo-asset',
    'expo-secure-store',
  ],
  ios: {
    associatedDomains: [`applinks:${runtimeConfig.deepLinkHost}`],
    bundleIdentifier: nativeApplicationId,
    entitlements: {
      'com.apple.developer.avfoundation.multitasking-camera-access': true,
    },
    infoPlist: {
      LSApplicationQueriesSchemes: ['tez', 'phonepe', 'paytmmp'],
      UIBackgroundModes: ['audio'],
    },
    ...(hasIosGoogleServices
      ? { googleServicesFile: iosGoogleServicesFile }
      : {}),
    supportsTablet: false,
  },
  android: {
    intentFilters: [
      {
        action: 'VIEW',
        category: ['BROWSABLE', 'DEFAULT'],
        data: [
          {
            host: runtimeConfig.deepLinkHost,
            scheme: 'https',
          },
        ],
      },
    ],
    package: nativeApplicationId,
    ...(hasAndroidGoogleServices
      ? { googleServicesFile: androidGoogleServicesFile }
      : {}),
  },
  extra: {
    apiBaseUrl: runtimeConfig.apiBaseUrl,
    environment: runtimeConfig.environment,
    mockMode: runtimeConfig.mockMode,
    provider: runtimeConfig.providerMode,
  },
};

export default config;
