import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const source = readFileSync(
  new URL('../plugins/with-android-signing-safeguard.js', import.meta.url),
  'utf8',
);
type Config = {
  extra: { environment: string };
  modResults: { contents: string };
};
type Plugin = (config: Config) => Config;

function apply(contents: string, environment = 'preview', testApk = false) {
  const module = { exports: undefined as Plugin | undefined };
  runInNewContext(source, {
    module,
    process: { env: { CONNECTO_ANDROID_TEST_APK: testApk ? '1' : undefined } },
    require: (name: string) => {
      if (name !== 'expo/config-plugins')
        throw new Error('Unexpected dependency');
      return {
        withAppBuildGradle: (
          config: Config,
          action: (value: Config) => Config,
        ) => action(config),
      };
    },
  });
  if (!module.exports) throw new Error('Missing config plugin');
  return module.exports({ extra: { environment }, modResults: { contents } })
    .modResults.contents;
}

const template = `android {
  signingConfigs { debug { /* existing debug configuration */ } }
  buildTypes {
    debug { signingConfig signingConfigs.debug }
    release {
      // Existing application settings
      signingConfig signingConfigs.debug
      minifyEnabled false
    }
  }
}`;

describe('Android release signing safeguard', () => {
  it('requires explicit test mode or configured release signing', () => {
    const result = apply(template);
    expect(result).toContain(
      "System.getenv('CONNECTO_ANDROID_TEST_APK') == '1'",
    );
    expect(result).toContain("signingConfigs.create('connectoRelease')");
    expect(result).toContain('Release signing configuration is required.');
    expect(result).toContain('connectoTestApk ? signingConfigs.debug');
    expect(result).toContain('minifyEnabled false');
  });

  it('does not permit a production environment with test signing', () => {
    expect(() => apply(template, 'production', true)).toThrow(
      'A test APK requires a non-production mobile environment.',
    );
  });

  it('is idempotent and refuses unknown release-signing templates', () => {
    const once = apply(template);
    expect(apply(once)).toBe(once);
    expect(() => apply('android { buildTypes { release {} } }')).toThrow();
  });
});
