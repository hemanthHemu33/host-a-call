// cspell:words SYSTEMROOT WINDIR
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startOwnedMongoReplica } from './owned-mongo-replica.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const backend = path.join(root, 'backend/samvad-api');
const [binary, ...extra] = process.argv.slice(2);
if (!binary || binary.startsWith('--') || extra.length)
  throw new Error(
    'Usage: node scripts/qa/run-wallet-backup.mjs <approved-local-mongod-binary>',
  );
await access(path.join(backend, 'dist/modules/wallet/wallet.service.js'));
await access(path.join(backend, 'dist/database/transaction.helper.js'));
process.env = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      /^(PATH|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|LANG|LC_ALL|TZ|NO_COLOR|FORCE_COLOR)$/i.test(
        key,
      ),
    ),
  ),
  NODE_ENV: 'test',
};
const controller = new AbortController();
const fixtures = new Set();
const interrupt = () => {
  process.exitCode = 130;
  controller.abort();
};
process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);
try {
  const { default: runWalletBackupTests } =
    await import('../../backend/samvad-api/scripts/wallet-backup.live.test.cjs');
  await runWalletBackupTests({
    signal: controller.signal,
    start: async (options = {}) => {
      const fixture = await startOwnedMongoReplica(binary, {
        ...options,
        signal: options.signal
          ? AbortSignal.any([controller.signal, options.signal])
          : controller.signal,
      });
      fixtures.add(fixture);
      console.log('OWNED_BACKUP_MEMBERS', JSON.stringify(fixture.members));
      return fixture;
    },
    restore: async (backup) => {
      const fixture = await backup.restore();
      fixtures.add(fixture);
      console.log('OWNED_BACKUP_MEMBERS', JSON.stringify(fixture.members));
      return fixture;
    },
  });
} catch (error) {
  if (!controller.signal.aborted) throw error;
} finally {
  const results = await Promise.allSettled(
    [...fixtures].map((fixture) => fixture.close()),
  );
  process.removeListener('SIGINT', interrupt);
  process.removeListener('SIGTERM', interrupt);
  if (controller.signal.aborted) process.exitCode = 130;
  const failures = results.filter((result) => result.status === 'rejected');
  if (failures.length)
    throw new AggregateError(
      failures.map((result) => result.reason),
      'Owned backup fixture cleanup failed.',
    );
  console.log(
    'Stopped all owned backup/restore fixtures. Disposable data and backups remain in the ignored workspace folder.',
  );
}
