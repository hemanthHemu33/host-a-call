import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLocalDeviceConfig } from './two-device-config.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const mobileEnv = join(projectRoot, 'apps/mobile/.env');
const evidenceRoot = join(projectRoot, 'docs/evidence/dev-qa');
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function fail(message) {
  throw new Error(message);
}

function option(name) {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
}

function adb(args, encoding = 'utf8') {
  const sdkRoot = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  const candidate = sdkRoot
    ? join(
        sdkRoot,
        'platform-tools',
        process.platform === 'win32' ? 'adb.exe' : 'adb',
      )
    : undefined;
  const binary = candidate && existsSync(candidate) ? candidate : 'adb';
  return execFileSync(binary, args, {
    encoding,
    maxBuffer: 24 * 1024 * 1024,
    timeout: 30_000,
    windowsHide: true,
  });
}

function readMobileEnv() {
  if (!existsSync(mobileEnv))
    fail('apps/mobile/.env is required for the device suite.');
  checkLocalDeviceConfig(readFileSync(mobileEnv, 'utf8'), process.env);
}

function connectedDevices() {
  return new Set(
    adb(['devices'])
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.match(/^([^\s]+)\s+device$/)?.[1])
      .filter(Boolean),
  );
}

const action = process.argv[2];
if (!['preflight', 'capture'].includes(action)) {
  fail(
    'Usage: node scripts/qa/two-device-evidence.mjs preflight|capture --caller emulator-5554 --host emulator-5556 [--label discovery]',
  );
}
const caller = option('--caller');
const host = option('--host');
if (!caller || !host || caller === host)
  fail('Supply two distinct caller and host ADB serials.');
readMobileEnv();
const devices = connectedDevices();
for (const serial of [caller, host]) {
  if (!devices.has(serial))
    fail(`${serial} is not an authorized, connected ADB device.`);
  if (
    adb(['-s', serial, 'shell', 'getprop', 'sys.boot_completed']).trim() !== '1'
  ) {
    fail(`${serial} has not finished booting.`);
  }
}

if (action === 'preflight') {
  process.stdout.write(
    'Local configuration inputs passed; both devices are booted. The installed app configuration and media are not verified.\n',
  );
} else {
  const label = option('--label');
  if (!label || !/^[a-z0-9][a-z0-9_-]{0,50}$/.test(label)) {
    fail(
      'Capture requires a short --label using lowercase letters, numbers, hyphens or underscores.',
    );
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const directory = join(evidenceRoot, `${timestamp}-${label}`);
  mkdirSync(directory, { recursive: true });
  for (const [role, serial] of [
    ['caller', caller],
    ['host', host],
  ]) {
    const bytes = adb(['-s', serial, 'exec-out', 'screencap', '-p'], null);
    if (!bytes.subarray(0, 8).equals(pngSignature))
      fail(`${role} screenshot is not a PNG.`);
    writeFileSync(join(directory, `${role}.png`), bytes);
  }
  writeFileSync(
    join(directory, 'manifest.json'),
    `${JSON.stringify({ capturedAt: new Date().toISOString(), label, devices: { caller, host }, runtimeConfigVerified: false, files: ['caller.png', 'host.png'] }, null, 2)}\n`,
  );
  process.stdout.write(`Captured two-device screenshots in ${directory}\n`);
}
