import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { loadExpoConfig } from './app-config-fixture';

const mobile = fileURLToPath(new URL('../', import.meta.url));
const pluginSource = readFileSync(
  new URL('../plugins/with-local-api-network-security.js', import.meta.url),
  'utf8',
);
const resource = '@xml/network_security_config';
const pluginName = './plugins/with-local-api-network-security';
type ModConfig = {
  modResults: { application: { $: Record<string, string> } };
  modRequest: { platformProjectRoot: string };
};
type Plugin = (config: ModConfig, options?: { enabled: boolean }) => ModConfig;

function apply(attributes: Record<string, string>, enabled?: boolean) {
  const copies: { source: string; destination: string }[] = [];
  let writeResource: ((config: ModConfig) => Promise<ModConfig>) | undefined;
  const module: { exports?: Plugin } = {};
  runInNewContext(pluginSource, {
    __dirname: path.join(mobile, 'plugins'),
    module,
    require: (name: string) => {
      if (name === 'node:fs') {
        return {
          mkdirSync: () => undefined,
          copyFileSync: (source: string, destination: string) =>
            copies.push({ source, destination }),
        };
      }
      if (name === 'node:path') return path;
      if (name === 'expo/config-plugins') {
        return {
          AndroidConfig: {
            Manifest: {
              getMainApplicationOrThrow: (manifest: ModConfig['modResults']) =>
                manifest.application,
            },
          },
          withAndroidManifest: (
            config: ModConfig,
            action: (value: ModConfig) => ModConfig,
          ) => action(config),
          withDangerousMod: (
            config: ModConfig,
            [, action]: [string, (value: ModConfig) => Promise<ModConfig>],
          ) => {
            writeResource = action;
            return config;
          },
        };
      }
      throw new Error('Unexpected network policy dependency');
    },
  });
  if (!module.exports) throw new Error('Missing network policy plugin');
  const config = module.exports(
    {
      modResults: { application: { $: { ...attributes } } },
      modRequest: {
        platformProjectRoot: path.join(mobile, 'owned-fixture-android'),
      },
    },
    enabled === undefined ? undefined : { enabled },
  );
  return {
    attributes: config.modResults.application.$,
    hasResourceWriter: Boolean(writeResource),
    copies,
    write: async () => {
      await writeResource?.(config);
    },
  };
}

const environment = (name: string, url: string) => ({
  EXPO_PUBLIC_CONNECTO_ENV: name,
  EXPO_PUBLIC_CONNECTO_PROVIDER:
    name === 'production' ? 'production' : 'staging',
  EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'false',
  EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED: 'false',
  EXPO_PUBLIC_CONNECTO_API_BASE_URL: url,
});

describe('local API Android network profile', () => {
  it.each([
    ['development', 'http://10.0.2.2:4000/api/v1', true],
    ['preview', 'http://10.0.2.2:4000/api/v1', true],
    ['development', 'https://api.example.test/api/v1', false],
    ['preview', 'https://api.example.test/api/v1', false],
    ['production', 'https://api.example.test/api/v1', false],
  ] as const)(
    'registers the cleanup owner for %s %s with enabled=%s',
    (name, url, enabled) => {
      const configured = loadExpoConfig(environment(name, url)).plugins?.find(
        (item) => (Array.isArray(item) ? item[0] : item) === pluginName,
      );
      expect(configured).toEqual([pluginName, { enabled }]);
    },
  );

  it.each([
    { EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'true' },
    { EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED: 'true' },
    { EXPO_PUBLIC_CONNECTO_API_BASE_URL: 'http://10.0.2.2:4000/api/v1' },
  ])('retains production admission guards for %j', (override) => {
    expect(() =>
      loadExpoConfig({
        ...environment('production', 'https://api.example.test/api/v1'),
        ...override,
      }),
    ).toThrow('Production requires');
  });

  it('keeps the local exception disabled by default without writing a resource', () => {
    const result = apply({ 'android:label': 'Existing label' });
    expect(result.attributes['android:networkSecurityConfig']).toBeUndefined();
    expect(result.attributes['android:label']).toBe('Existing label');
    expect(result.hasResourceWriter).toBe(false);
  });

  it('removes the owned reference and denies stale global cleartext when disabled', () => {
    const result = apply(
      {
        'android:networkSecurityConfig': resource,
        'android:usesCleartextTraffic': 'true',
        'android:theme': 'Existing theme',
      },
      false,
    );
    expect(result.attributes['android:networkSecurityConfig']).toBeUndefined();
    expect(result.attributes['android:usesCleartextTraffic']).toBe('false');
    expect(result.attributes['android:theme']).toBe('Existing theme');
    expect(result.hasResourceWriter).toBe(false);
  });

  it('preserves a different custom network policy while disabled', () => {
    const result = apply(
      {
        'android:networkSecurityConfig': '@xml/custom_policy',
        'android:theme': 'Existing theme',
      },
      false,
    );
    expect(result.attributes['android:networkSecurityConfig']).toBe(
      '@xml/custom_policy',
    );
    expect(result.attributes['android:theme']).toBe('Existing theme');
    expect(result.hasResourceWriter).toBe(false);
  });

  it('writes the existing bounded local policy only when explicitly enabled', async () => {
    const result = apply({ 'android:theme': 'Existing theme' }, true);
    expect(result.attributes['android:networkSecurityConfig']).toBe(resource);
    expect(result.attributes['android:theme']).toBe('Existing theme');
    await result.write();
    expect(result.copies).toEqual([
      {
        source: path.join(mobile, 'plugins/local-api-network-security.xml'),
        destination: path.join(
          mobile,
          'owned-fixture-android/app/src/main/res/xml/network_security_config.xml',
        ),
      },
    ]);
  });

  it('restores the strict profile after local generation without another resource write', () => {
    const local = apply({}, true);
    const strict = apply(local.attributes, false);
    expect(strict.attributes['android:networkSecurityConfig']).toBeUndefined();
    expect(strict.attributes['android:usesCleartextTraffic']).toBe('false');
    expect(strict.hasResourceWriter).toBe(false);
  });

  it('can re-enable the bounded local policy after restoring the strict profile', () => {
    const strict = apply({ 'android:networkSecurityConfig': resource }, false);
    expect(
      apply(strict.attributes, true).attributes[
        'android:networkSecurityConfig'
      ],
    ).toBe(resource);
  });

  it('is idempotent for the disabled profile', () => {
    const once = apply({ 'android:networkSecurityConfig': resource }, false);
    expect(apply(once.attributes, false).attributes).toEqual(once.attributes);
  });
});
