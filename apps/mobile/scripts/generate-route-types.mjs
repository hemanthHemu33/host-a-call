import { statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const mobile = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
require.resolve('typescript');
require.resolve('@types/react/package.json');
const cli = path.join(
  path.dirname(require.resolve('expo/package.json')),
  'bin/cli',
);
const declaration = path.join(mobile, '.expo/types/router.d.ts');
const before = statSync(declaration, { bigint: true, throwIfNoEntry: false });

const result = spawnSync(
  process.execPath,
  [cli, 'customize', 'tsconfig.json'],
  {
    cwd: mobile,
    stdio: 'inherit',
    windowsHide: true,
    env: {
      ...process.env,
      CI: '1',
      EXPO_OFFLINE: '1',
      EXPO_NO_DOTENV: '1',
      // This child generates declarations only; it never builds or starts the app.
      // Analysis must not require native Firebase files or read local credentials.
      EXPO_PUBLIC_CONNECTO_ENV: 'development',
      EXPO_PUBLIC_CONNECTO_PROVIDER: 'staging',
      EXPO_PUBLIC_CONNECTO_MOCK_MODE: 'true',
      EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED: 'false',
      EXPO_PUBLIC_CONNECTO_API_BASE_URL: 'http://127.0.0.1:4000/api/v1',
    },
  },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

const after = statSync(declaration, { bigint: true, throwIfNoEntry: false });
if (
  !after?.isFile() ||
  after.size === 0n ||
  before?.mtimeNs === after.mtimeNs
) {
  throw new Error('Expo did not refresh its generated route declarations.');
}
