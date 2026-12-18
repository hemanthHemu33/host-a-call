import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkLocalDeviceConfig } from './two-device-config.mjs';

const envFile = `EXPO_PUBLIC_CONNECTO_MOCK_MODE=false
EXPO_PUBLIC_CONNECTO_PROVIDER=staging
EXPO_PUBLIC_CONNECTO_API_BASE_URL=http://10.0.2.2:4000/api/v1
`;

test('accepts the live voice route without obsolete adapter settings', () => {
  assert.doesNotThrow(() => checkLocalDeviceConfig(envFile));
});

test('checks explicit process overrides before saved file values', () => {
  assert.throws(
    () =>
      checkLocalDeviceConfig(envFile, {
        EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'true',
      }),
    /MOCK_MODE=false/,
  );
  assert.doesNotThrow(() =>
    checkLocalDeviceConfig(
      envFile.replace('MOCK_MODE=false', 'MOCK_MODE=true'),
      {
        EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'false',
      },
    ),
  );
});

test('rejects nonlocal URLs, mock mode, and nonstaging providers', () => {
  for (const override of [
    { EXPO_PUBLIC_CONNECTO_API_BASE_URL: 'https://example.test/api/v1' },
    {
      EXPO_PUBLIC_CONNECTO_API_BASE_URL:
        'http://127.0.0.1.evil.test:4000/api/v1',
    },
    { EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'true' },
    { EXPO_PUBLIC_CONNECTO_PROVIDER: 'production' },
  ]) {
    assert.throws(() => checkLocalDeviceConfig(envFile, override));
  }
});
