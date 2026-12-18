import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startOwnedMongoReplica } from './owned-mongo-replica.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const backend = join(root, 'backend', 'samvad-api');
const binary = process.argv[2];
const jestArguments = process.argv.slice(3);
const browserIndex = jestArguments.indexOf('--admin-browser');
if (browserIndex >= 0) jestArguments.splice(browserIndex, 1);
const browserSmokeIndex = jestArguments.indexOf('--admin-browser-smoke');
const adminBrowserSmoke = browserSmokeIndex >= 0;
if (adminBrowserSmoke) jestArguments.splice(browserSmokeIndex, 1);
const adminBrowser = browserIndex >= 0 || adminBrowserSmoke;
if (browserIndex >= 0 && adminBrowserSmoke)
  throw new Error(
    '--admin-browser-smoke cannot be combined with --admin-browser.',
  );
const integrityIndex = jestArguments.indexOf('--integrity-audit');
const integrityAudit = integrityIndex >= 0;
if (integrityAudit) jestArguments.splice(integrityIndex, 1);
const referralsIndex = jestArguments.indexOf('--admin-referrals');
const adminReferrals = referralsIndex >= 0;
if (adminReferrals) jestArguments.splice(referralsIndex, 1);
const redisIndex = jestArguments.indexOf('--with-redis');
const withRedis = redisIndex >= 0;
if (withRedis) jestArguments.splice(redisIndex, 1);
if (
  adminReferrals &&
  (adminBrowser || integrityAudit || withRedis || jestArguments.length)
)
  throw new Error(
    '--admin-referrals runs only the connected local Admin Referrals acceptance suite.',
  );
if (adminBrowser && (withRedis || jestArguments.length))
  throw new Error(
    '--admin-browser runs its own fixture and cannot be combined with Jest or Redis options.',
  );
if (integrityAudit && (adminBrowser || withRedis || jestArguments.length))
  throw new Error(
    '--integrity-audit runs only the compiled CLI acceptance suite.',
  );
const redisUri = withRedis ? process.env.PRESENCE_TEST_REDIS_URL : undefined;
if (withRedis) {
  let url;
  try {
    url = new URL(redisUri);
  } catch {
    throw new Error(
      'Set a disposable loopback PRESENCE_TEST_REDIS_URL before using --with-redis.',
    );
  }
  if (
    url.protocol !== 'redis:' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    !/^\/([1-9]|1[0-5])$/.test(url.pathname) ||
    url.search ||
    url.hash
  )
    throw new Error(
      '--with-redis requires loopback Redis with a dedicated nonzero database and no query overrides.',
    );
}
if (!binary || binary.startsWith('--')) {
  throw new Error(
    'Usage: node scripts/qa/run-mongo-integration.mjs <mongod-binary> [Jest arguments]',
  );
}
let replicaSet;
let testProcess;
let stopping = false;
const controller = new AbortController();
const interrupt = () => {
  stopping = true;
  process.exitCode = 130;
  controller.abort();
  testProcess?.kill();
};
process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);

try {
  replicaSet = await startOwnedMongoReplica(binary, {
    signal: controller.signal,
  });
  const { port, replica } = replicaSet;
  const env = { ...process.env, NODE_ENV: 'test' };
  if (adminBrowserSmoke) env.CONNECTO_ADMIN_FIXTURE_SMOKE = '1';
  if (withRedis) env.PRESENCE_TEST_REDIS_URL = redisUri;
  else delete env.PRESENCE_TEST_REDIS_URL;
  for (const [key, database] of Object.entries({
    HOSTS_TEST_MONGODB_URI: 'connecto_test_hosts',
    HOST_PROFILE_TEST_MONGODB_URI: 'connecto_test_profile',
    SETTLEMENT_TEST_MONGODB_URI: 'connecto_test_settlement',
    FEEDBACK_TEST_MONGODB_URI: 'feedback_test',
    ADMIN_AUTH_TEST_MONGODB_URI: 'connecto_test_admin_auth',
    INTEGRITY_AUDIT_TEST_MONGODB_URI: 'connecto_test_integrity',
  }))
    env[key] =
      `mongodb://127.0.0.1:${port}/${database}?replicaSet=${replica}&directConnection=true`;
  console.log(
    `Running ${adminReferrals ? 'connected Admin Referrals acceptance' : integrityAudit ? 'integrity CLI acceptance' : adminBrowserSmoke ? 'connected Admin fixture smoke' : 'backend tests'} against owned loopback MongoDB on port ${port}. Redis tests ${withRedis ? 'enabled' : 'remain opt-in'}.`,
  );
  testProcess = spawn(
    process.execPath,
    adminReferrals
      ? [
          '--test',
          join(
            root,
            'apps/admin/samvad-admin/test/referral-campaigns.connected.test.mjs',
          ),
        ]
      : integrityAudit
        ? ['--test', join(backend, 'scripts', 'audit-integrity.live.test.cjs')]
        : adminBrowser
          ? [join(root, 'scripts', 'qa', 'admin-browser-fixture.mjs')]
          : [
              '--experimental-vm-modules',
              join(backend, 'node_modules/jest/bin/jest.js'),
              '--config',
              'jest.config.json',
              '--runInBand',
              ...jestArguments,
            ],
    { cwd: backend, env, windowsHide: true, stdio: 'inherit' },
  );
  const [code] = await once(testProcess, 'exit');
  process.exitCode = stopping ? 130 : (code ?? 1);
} finally {
  process.removeListener('SIGINT', interrupt);
  process.removeListener('SIGTERM', interrupt);
  if (replicaSet) {
    await replicaSet.close();
    console.log(
      'Stopped the owned test MongoDB process. Test data and logs remain in the ignored workspace folder.',
    );
  }
}
