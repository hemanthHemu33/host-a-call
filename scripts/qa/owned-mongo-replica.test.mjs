import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  readOwnedReplicaManifest,
  startOwnedMongoReplica,
} from './owned-mongo-replica.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
for (const args of [
  [],
  ['--all'],
  ['unused-before-validation', 'extra'],
  ['unused-before-validation', '--hard-stop'],
  ['unused-before-validation', '--restore=/unapproved'],
]) {
  test(`wallet backup rejects unsupported arguments before starting services: ${args.join(' ')}`, () => {
    const child = spawnSync(
      process.execPath,
      ['scripts/qa/run-wallet-backup.mjs', ...args],
      { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 10_000 },
    );
    assert.notEqual(child.status, 0);
    assert.match(child.stderr, /Usage: node scripts\/qa\/run-wallet-backup/);
    assert.doesNotMatch(child.stdout, /OWNED_BACKUP_MEMBERS/);
  });
}

for (const flags of [
  ['--hard-stop', '--hard-stop'],
  ['--all'],
  ['--hard-stop', 'extra'],
  ['--hard-stop=true'],
  ['--all', '--hard-stop'],
]) {
  test(`wallet crash mode rejects unsupported arguments before starting services: ${flags.join(' ')}`, () => {
    const child = spawnSync(
      process.execPath,
      [
        'scripts/qa/run-wallet-failover.mjs',
        'unused-before-validation',
        ...flags,
      ],
      { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 10_000 },
    );
    assert.notEqual(child.status, 0);
    assert.match(child.stderr, /Usage: node scripts\/qa\/run-wallet-failover/);
    assert.doesNotMatch(child.stdout, /Running wallet recovery/);
  });
}
let directory;
let filename;
const metadata = () => ({
  version: 1,
  ownerPid: process.pid,
  directory,
  replica: 'connecto_test_54311',
  members: [54311, 54312, 54313].map((port, index) => ({
    port,
    pid: 1000 + index,
    dbpath: path.join(directory, `member-${index}`),
  })),
});
test.before(async () => {
  await mkdir(path.join(root, '.tmp-test-services'), { recursive: true });
  directory = await mkdtemp(path.join(root, '.tmp-test-services/mongo-run-'));
  filename = path.join(directory, 'owned-replica.json');
});

for (const members of [0, 2, 4, '3']) {
  test(`rejects unsupported replica size ${members} before launching a process`, async () => {
    await assert.rejects(
      startOwnedMongoReplica(process.execPath, { members }),
      /one or three/,
    );
  });
}
for (const binary of [undefined, '', '--all']) {
  test(`rejects missing or option-like binary ${String(binary)}`, async () => {
    await assert.rejects(
      startOwnedMongoReplica(binary),
      /approved local mongod/,
    );
  });
}
test('an already aborted request does not start a replica', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    startOwnedMongoReplica(process.execPath, { signal: controller.signal }),
    { name: 'AbortError' },
  );
});
test('failed child startup is reaped before the owned replica rejects', async () => {
  await assert.rejects(
    startOwnedMongoReplica(process.execPath, { members: 3 }),
    /MongoDB exited during startup/,
  );
});
test('rejects a manifest path outside owned storage before reading it', async () => {
  await assert.rejects(
    readOwnedReplicaManifest(path.join(root, 'package.json')),
    /inside its owned/,
  );
});
test('parses scoped manifest metadata; live process ownership must still be checked', async () => {
  const value = metadata();
  await writeFile(filename, JSON.stringify(value));
  assert.deepEqual(await readOwnedReplicaManifest(filename), value);
});
test('malformed manifest errors do not echo file contents', async () => {
  await writeFile(filename, 'not-json-fixture');
  await assert.rejects(readOwnedReplicaManifest(filename), (error) => {
    assert.match(error.message, /Invalid owned replica manifest JSON/);
    assert.doesNotMatch(error.message, /not-json-fixture/);
    return true;
  });
});
for (const [label, mutate] of [
  ['null document', () => null],
  ['array document', () => []],
  ['array owner PID', (value) => ({ ...value, ownerPid: [1] })],
  ['array replica name', (value) => ({ ...value, replica: [value.replica] })],
  [
    'missing member',
    (value) => ({ ...value, members: value.members.slice(1) }),
  ],
  [
    'null member',
    (value) => ({ ...value, members: [null, ...value.members.slice(1)] }),
  ],
  [
    'array port',
    (value) => ({
      ...value,
      members: [
        { ...value.members[0], port: [54311] },
        ...value.members.slice(1),
      ],
    }),
  ],
  [
    'duplicate port',
    (value) => ({
      ...value,
      members: value.members.map((node) => ({ ...node, port: 54311 })),
    }),
  ],
  [
    'duplicate PID',
    (value) => ({
      ...value,
      members: value.members.map((node) => ({ ...node, pid: 1000 })),
    }),
  ],
  [
    'external data directory',
    (value) => ({
      ...value,
      members: [
        { ...value.members[0], dbpath: root },
        ...value.members.slice(1),
      ],
    }),
  ],
  [
    'mismatched replica name',
    (value) => ({ ...value, replica: 'connecto_test_54314' }),
  ],
  [
    'string port',
    (value) => ({
      ...value,
      members: [
        { ...value.members[0], port: '54311' },
        ...value.members.slice(1),
      ],
    }),
  ],
]) {
  test(`refuses unproven replica metadata: ${label}`, async () => {
    await writeFile(filename, JSON.stringify(mutate(metadata())));
    await assert.rejects(
      readOwnedReplicaManifest(filename),
      /Invalid owned replica manifest metadata/,
    );
  });
}
