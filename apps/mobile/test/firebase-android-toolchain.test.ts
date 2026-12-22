import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const source = readFileSync(
  new URL(
    '../plugins/with-compatible-firebase-android-bom.js',
    import.meta.url,
  ),
  'utf8',
);
type GradleConfig = {
  extra: { environment: string };
  modResults: { contents: string };
};
type Plugin = (config: GradleConfig) => GradleConfig;

function apply(contents: string, testApk = false, environment = 'preview') {
  const module = { exports: undefined as Plugin | undefined };
  runInNewContext(source, {
    module,
    process: { env: { CONNECTO_ANDROID_TEST_APK: testApk ? '1' : undefined } },
    require: (name: string) => {
      if (name === 'expo/config-plugins')
        return {
          withProjectBuildGradle: (
            config: GradleConfig,
            action: (value: GradleConfig) => GradleConfig,
          ) => action(config),
        };
      if (name === '@react-native-firebase/app/package.json')
        return { sdkVersions: { android: { firebase: '35.0.2' } } };
      throw new Error('Unexpected plugin dependency');
    },
  });
  if (!module.exports) throw new Error('Missing config plugin');
  return module.exports({ extra: { environment }, modResults: { contents } })
    .modResults.contents;
}

const template = `// Keep project customizations
buildscript {
  dependencies {
    classpath('org.jetbrains.kotlin:kotlin-gradle-plugin')
  }
}
`;

describe('Firebase Android build toolchain', () => {
  it('aligns the compiler and Expo toolchain with the Firebase metadata', () => {
    const result = apply(template);
    expect(result).toContain('kotlinVersion = "2.4.0"');
    expect(result).toContain('kspVersion = "2.3.12"');
    expect(result).toContain('org.jetbrains.kotlin:kotlin-gradle-plugin:2.4.0');
    expect(result).toContain('bom: "35.0.2"');
    expect(result).toContain('// Keep project customizations');
  });

  it('is idempotent when native generation is repeated', () => {
    const once = apply(template);
    expect(apply(once)).toBe(once);
  });

  it('keeps the unsupported Expo-compatible compiler explicitly test-only', () => {
    const result = apply(template, true);
    expect(result).toContain('kotlinVersion = "2.3.20"');
    expect(result).toContain('kspVersion = "2.3.7"');
    expect(result).toContain(
      'org.jetbrains.kotlin:kotlin-gradle-plugin:2.3.20',
    );
    expect(apply(result, true)).toBe(result);
    expect(() => apply(template, true, 'production')).toThrow(
      'The test Android toolchain requires a non-production environment.',
    );
  });

  it('fails for an unknown Gradle template instead of leaving an old compiler', () => {
    expect(() => apply('buildscript { dependencies {} }')).toThrow();
  });
});
