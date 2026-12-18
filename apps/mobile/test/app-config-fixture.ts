import type { ExpoConfig } from 'expo/config';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const mobile = fileURLToPath(new URL('../', import.meta.url));
const appSource = ts.transpileModule(
  readFileSync(new URL('../app.config.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;

export function loadExpoConfig(
  env: Record<string, string>,
  files: {
    android: boolean;
    ios: boolean;
    stagingAndroid?: boolean;
    stagingIos?: boolean;
  } = { android: true, ios: true },
): ExpoConfig {
  const output: { default?: ExpoConfig } = {};
  runInNewContext(appSource, {
    __dirname: mobile,
    module: { exports: output },
    exports: output,
    process: { env },
    URL,
    require: (name: string) => {
      if (name === 'node:fs') {
        return {
          existsSync: (file: string) => {
            const normalized = path.normalize(file);
            if (
              normalized === path.join(mobile, 'google-services.staging.json')
            )
              return files.stagingAndroid ?? files.android;
            if (
              normalized ===
              path.join(mobile, 'GoogleService-Info.staging.plist')
            )
              return files.stagingIos ?? files.ios;
            if (normalized === path.join(mobile, 'google-services.json'))
              return files.android;
            if (normalized === path.join(mobile, 'GoogleService-Info.plist'))
              return files.ios;
            throw new Error('Unexpected config-file presence check');
          },
        };
      }
      if (name === 'node:path') return path;
      throw new Error('Unexpected app config dependency');
    },
  });
  if (!output.default) throw new Error('Missing Expo config');
  return output.default;
}
