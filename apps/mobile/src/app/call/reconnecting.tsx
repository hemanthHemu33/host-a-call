import { ReconnectingCallScreen } from '@/features/calls/CallScreens';
import { Redirect } from 'expo-router';
import { mobileRuntimeConfig } from '@/config/runtime';

export default function ReconnectingRoute() {
  return mobileRuntimeConfig.providerMode === 'mock' ? (
    <ReconnectingCallScreen />
  ) : (
    <Redirect href="/call/voice" />
  );
}
