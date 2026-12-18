// cspell:words SYSTEMROOT WINDIR
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startOwnedMongoReplica } from './owned-mongo-replica.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const backend = path.join(root, 'backend/samvad-api');
const [binary, ...extra] = process.argv.slice(2);
const hardStop = extra.length === 1 && extra[0] === '--hard-stop';
if (!binary || binary.startsWith('--') || (extra.length && !hardStop))
  throw new Error(
    'Usage: node scripts/qa/run-wallet-failover.mjs <approved-local-mongod-binary> [--hard-stop]',
  );
await access(path.join(backend, 'dist/modules/wallet/wallet.service.js'));
await access(path.join(backend, 'dist/database/transaction.helper.js'));

let replica;
let child;
const controller = new AbortController();
const interrupt = () => {
  process.exitCode = 130;
  controller.abort();
  child?.kill();
};
process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);
try {
  replica = await startOwnedMongoReplica(binary, {
    members: 3,
    signal: controller.signal,
  });
  const manifest = path.join(replica.directory, 'owned-replica.json');
  await writeFile(
    manifest,
    JSON.stringify({
      version: 1,
      ownerPid: process.pid,
      directory: replica.directory,
      replica: replica.replica,
      members: replica.members,
    }),
    { flag: 'wx', mode: 0o600 },
  );
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(([key]) =>
        /^(PATH|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|LANG|LC_ALL|TZ|NO_COLOR|FORCE_COLOR)$/i.test(
          key,
        ),
      ),
    ),
    NODE_ENV: 'test',
    WALLET_FAILOVER_TEST_MANIFEST: manifest,
  };
  console.log(
    `Running wallet recovery against three owned loopback MongoDB members: ${replica.members.map((node) => node.port).join(', ')}.`,
  );
  if (hardStop) {
    process.env = env;
    const { default: runWalletCrashTests } =
      await import('../../backend/samvad-api/scripts/wallet-crash.live.test.cjs');
    try {
      await runWalletCrashTests(replica, manifest, binary, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      if (controller.signal.aborted) process.exitCode = 130;
    }
  } else {
    child = spawn(
      process.execPath,
      [
        '--test',
        '--test-isolation=none',
        path.join(backend, 'scripts/wallet-failover.live.test.cjs'),
      ],
      { cwd: backend, env, windowsHide: true, stdio: 'inherit' },
    );
    const [code] = await once(child, 'exit');
    process.exitCode = controller.signal.aborted ? 130 : (code ?? 1);
  }
} finally {
  process.removeListener('SIGINT', interrupt);
  process.removeListener('SIGTERM', interrupt);
  if (replica) {
    await replica.close();
    console.log(
      'Stopped all three owned MongoDB members. Disposable data and logs remain in the ignored workspace folder.',
    );
  }
}
