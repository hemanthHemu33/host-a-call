import { VideoCallScreen } from '@/features/calls/VideoCallScreen';
import { Redirect } from 'expo-router';
import { mobileRuntimeConfig } from '@/config/runtime';

export default function VideoRoute() {
  return mobileRuntimeConfig.providerMode === 'mock' ? (
    <VideoCallScreen />
  ) : (
    <Redirect href="/call/voice" />
  );
}
