import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

export function validateAppIdentity(
  platform: string,
  version: string | null | undefined,
  build: string | null | undefined,
  webVersion: string | null | undefined,
) {
  const release = platform === 'web' ? webVersion : version;
  if (
    !['android', 'ios', 'web'].includes(platform) ||
    typeof release !== 'string' ||
    !/^(0|[1-9]\d{0,9})\.(0|[1-9]\d{0,9})\.(0|[1-9]\d{0,9})$/.test(release)
  )
    throw new Error('Installed application version is unavailable.');
  if (
    platform !== 'web' &&
    (typeof build !== 'string' ||
      (platform === 'android'
        ? !/^\d{1,10}$/.test(build) ||
          Number(build) < 1 ||
          Number(build) > 2_100_000_000
        : !/^\d{1,10}(?:\.\d{1,10}){0,2}$/.test(build)))
  )
    throw new Error('Installed application build is unavailable.');
  return {
    platform: platform as 'android' | 'ios' | 'web',
    version: release,
    ...(platform === 'web' ? {} : { build: build as string }),
  };
}
export const installedAppIdentity = () =>
  validateAppIdentity(
    Platform.OS,
    Application.nativeApplicationVersion,
    Application.nativeBuildVersion,
    Constants.expoConfig?.version,
  );
