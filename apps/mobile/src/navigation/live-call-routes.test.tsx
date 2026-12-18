import { describe, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({ providerMode: 'staging' }));
vi.mock('@/config/runtime', () => ({ mobileRuntimeConfig: runtime }));
vi.mock('expo-router', () => ({ Redirect: () => null }));
vi.mock('@/features/calls/VideoCallScreen', () => ({
  VideoCallScreen: () => null,
}));
vi.mock('@/features/calls/CallScreens', () => ({
  VideoRequestScreen: () => null,
  ReconnectingCallScreen: () => null,
}));

import VideoRoute from '../app/call/video';
import VideoRequestRoute from '../app/call/video-request';
import ReconnectingRoute from '../app/call/reconnecting';

describe('live call route isolation', () => {
  it.each(['staging', 'production'])(
    'routes old links to the real session in %s',
    (mode) => {
      runtime.providerMode = mode;
      for (const route of [VideoRoute, VideoRequestRoute, ReconnectingRoute]) {
        expect(route().props).toMatchObject({ href: '/call/voice' });
      }
    },
  );
  it('keeps the demo call screens available only in explicit mock mode', () => {
    runtime.providerMode = 'mock';
    for (const route of [VideoRoute, VideoRequestRoute, ReconnectingRoute]) {
      expect(route().props).not.toHaveProperty('href');
    }
  });
});
