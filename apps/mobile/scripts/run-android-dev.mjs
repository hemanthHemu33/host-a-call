import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobileRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const expoRoot = dirname(require.resolve('expo/package.json'));
const expoCli = join(expoRoot, 'bin', 'cli');
const port = '8081';
const sdkRoot =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  (process.platform === 'win32' && process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, 'Android', 'Sdk')
    : null);
const adbCandidate = sdkRoot
  ? join(
      sdkRoot,
      'platform-tools',
      process.platform === 'win32' ? 'adb.exe' : 'adb',
    )
  : null;
const adb = adbCandidate && existsSync(adbCandidate) ? adbCandidate : 'adb';

const reverse = spawnSync(adb, ['reverse', `tcp:${port}`, `tcp:${port}`], {
  stdio: 'inherit',
  windowsHide: true,
});

if (reverse.error || reverse.status !== 0) {
  throw new Error(
    'Could not route Android localhost to Metro. Start one emulator or connect one device, then retry.',
    { cause: reverse.error },
  );
}

const run = spawnSync(
  process.execPath,
  [expoCli, 'run:android', '--port', port],
  {
    cwd: mobileRoot,
    env: {
      ...process.env,
      REACT_NATIVE_PACKAGER_HOSTNAME: 'localhost',
    },
    stdio: 'inherit',
  },
);

if (run.error) {
  throw run.error;
}

process.exit(run.status ?? 1);
