import { expect, it } from 'vitest';
import { loadExpoConfig } from './app-config-fixture';

it('configures background audio and the Android ongoing-call service', () => {
  const config = loadExpoConfig({ EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'true' });
  expect(config.ios?.infoPlist?.UIBackgroundModes).toContain('audio');
  expect(config.plugins).toContain('./plugins/with-call-foreground-service');
});
