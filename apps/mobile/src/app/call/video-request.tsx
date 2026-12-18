import { VideoRequestScreen } from '@/features/calls/CallScreens';
import { Redirect } from 'expo-router';
import { mobileRuntimeConfig } from '@/config/runtime';

export default function VideoRequestRoute() {
  return mobileRuntimeConfig.providerMode === 'mock' ? (
    <VideoRequestScreen />
  ) : (
    <Redirect href="/call/voice" />
  );
}
