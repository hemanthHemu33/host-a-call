import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const mobile = fileURLToPath(new URL('../', import.meta.url));
const source = readFileSync(
  new URL('../metro.config.js', import.meta.url),
  'utf8',
);

function cacheVersion(env: Record<string, string>, version = 'sdk-cache') {
  const module: { exports: { cacheVersion?: string } } = { exports: {} };
  runInNewContext(source, {
    __dirname: mobile,
    module,
    process: { env, cwd: () => mobile },
    require: (name: string) => {
      if (name === 'node:path') return path;
      if (name === 'node:crypto') return { createHash };
      if (name === 'expo/metro-config') {
        return {
          getDefaultConfig: () => ({
            cacheVersion: version,
            transformer: {},
            resolver: { assetExts: [] },
          }),
        };
      }
      if (name === 'nativewind/metro') {
        return { withNativeWind: (config: unknown) => config };
      }
      throw new Error(`Unexpected Metro dependency: ${name}`);
    },
  });
  return module.exports.cacheVersion;
}

describe('Metro public build profile cache', () => {
  it('reuses the cache for the same public values regardless of insertion order', () => {
    expect(
      cacheVersion({ EXPO_PUBLIC_API: 'a', EXPO_PUBLIC_FEATURE: 'true' }),
    ).toBe(cacheVersion({ EXPO_PUBLIC_FEATURE: 'true', EXPO_PUBLIC_API: 'a' }));
  });

  it.each<[Record<string, string>, Record<string, string>]>([
    [
      { EXPO_PUBLIC_CONNECTO_API_BASE_URL: 'https://api-a.qa.invalid/api' },
      { EXPO_PUBLIC_CONNECTO_API_BASE_URL: 'https://api-b.qa.invalid/api' },
    ],
    [
      { EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'true' },
      { EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'false' },
    ],
    [{ EXPO_PUBLIC_OPTION: '' }, {}],
  ])('isolates different public profiles: %j and %j', (first, second) => {
    expect(cacheVersion(first)).not.toBe(cacheVersion(second));
  });

  it('ignores unrelated private process configuration', () => {
    expect(
      cacheVersion({ EXPO_PUBLIC_API: 'a', PRIVATE_QA_NOTE: 'first' }),
    ).toBe(cacheVersion({ EXPO_PUBLIC_API: 'a', PRIVATE_QA_NOTE: 'second' }));
  });

  it('preserves the SDK cache version as part of the key', () => {
    expect(cacheVersion({}, 'sdk-a')).not.toBe(cacheVersion({}, 'sdk-b'));
  });
});
