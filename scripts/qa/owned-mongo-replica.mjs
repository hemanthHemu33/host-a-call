import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  access,
  cp,
  mkdir,
  mkdtemp,
  lstat,
  readFile,
  readdir,
  realpath,
} from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const requireBackend = createRequire(
  path.join(root, 'backend/samvad-api/package.json'),
);
const { MongoClient } = requireBackend('mongoose').mongo;
const live = (node) =>
  node.process.exitCode === null && node.process.signalCode === null;

async function snapshotInventory(directory, signal) {
  signal?.throwIfAborted();
  if ((await realpath(directory)) !== directory)
    throw new Error('Owned backup directories must not be links.');
  const files = [];
  let bytes = 0;
  const visit = async (folder) => {
    for (const name of await readdir(folder)) {
      signal?.throwIfAborted();
      const filename = path.join(folder, name);
      const status = await lstat(filename);
      if (status.isSymbolicLink())
        throw new Error('Owned backups refuse symbolic links.');
      if (status.isDirectory()) {
        await visit(filename);
        continue;
      }
      if (!status.isFile() || status.nlink !== 1)
        throw new Error('Owned backups refuse special files and hard links.');
      bytes += status.size;
      if (bytes > 512 * 1024 * 1024 || files.length >= 10_000)
        throw new Error('Owned backup exceeds the disposable fixture limit.');
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(filename)) {
        signal?.throwIfAborted();
        hash.update(chunk);
      }
      files.push({
        file: path.relative(directory, filename).split(path.sep).join('/'),
        bytes: status.size,
        sha256: hash.digest('hex'),
      });
    }
  };
  await visit(directory);
  files.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return { bytes, files };
}

async function copySnapshot(source, destination, expected, signal) {
  for (const name of await readdir(source)) {
    await cp(path.join(source, name), path.join(destination, name), {
      recursive: true,
      force: false,
      errorOnExist: true,
      filter: () => {
        signal?.throwIfAborted();
        return true;
      },
    });
  }
  const actual = await snapshotInventory(destination, signal);
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new Error('Owned backup copy integrity check failed.');
}

export async function startOwnedMongoReplica(binary, options = {}) {
  return startReplica(binary, options);
}

async function startReplica(binary, { members = 1, signal } = {}, snapshot) {
  if (typeof binary !== 'string' || !binary || binary.startsWith('--'))
    throw new Error('An approved local mongod binary is required.');
  if (![1, 3].includes(members))
    throw new Error('Owned MongoDB supports one or three members.');
  signal?.throwIfAborted();
  await access(path.resolve(binary));
  if (
    snapshot &&
    JSON.stringify(await snapshotInventory(snapshot.directory, signal)) !==
      JSON.stringify(snapshot.inventory)
  )
    throw new Error('Owned backup integrity check failed before restore.');
  const reservations = [];
  const nodes = [];
  let stopping;
  let backupStarted = false;
  const close = () =>
    (stopping ??= (async () => {
      const results = await Promise.allSettled(
        nodes.map(async (node) => {
          if (node.owned && live(node)) {
            try {
              const status = await node.client
                .db('admin')
                .command({ serverStatus: 1 });
              if (status.pid === node.process.pid)
                await node.client
                  .db('admin')
                  .command({ shutdown: 1, force: true, timeoutSecs: 1 });
            } catch {
              /* An owned shutdown closes its connection. */
            }
          }
          try {
            await node.client.close();
          } finally {
            if (live(node)) {
              await Promise.race([
                node.closed,
                delay(5000, undefined, { ref: false }),
              ]);
              if (live(node)) node.process.kill();
              await node.closed;
            }
          }
        }),
      );
      const failures = results.filter((result) => result.status === 'rejected');
      if (failures.length)
        throw new AggregateError(
          failures.map((result) => result.reason),
          'Owned MongoDB cleanup failed.',
        );
    })());

  try {
    for (let index = 0; index < members; index++) {
      const server = createServer();
      reservations.push(server);
      server.listen(snapshot?.port ?? 0, '127.0.0.1');
      await once(server, 'listening');
    }
    const ports = reservations.map((server) => server.address().port);
    await Promise.all(
      reservations.map(
        (server) =>
          new Promise((done, reject) =>
            server.close((error) => (error ? reject(error) : done())),
          ),
      ),
    );
    const directory = path.join(root, '.tmp-test-services');
    await mkdir(directory, { recursive: true });
    const data = await mkdtemp(path.join(directory, 'mongo-run-'));
    if (snapshot)
      await copySnapshot(snapshot.directory, data, snapshot.inventory, signal);
    const replica = snapshot?.replica ?? `connecto_test_${ports[0]}`;
    for (const [index, port] of ports.entries()) {
      signal?.throwIfAborted();
      const dbpath = members === 1 ? data : path.join(data, `member-${index}`);
      await mkdir(dbpath, { recursive: true });
      const child = spawn(
        path.resolve(binary),
        [
          '--dbpath',
          dbpath,
          '--port',
          String(port),
          '--bind_ip',
          '127.0.0.1',
          '--replSet',
          replica,
          '--logpath',
          path.join(dbpath, 'mongod.log'),
          '--quiet',
          ...(members === 3 ? ['--wiredTigerCacheSizeGB', '0.25'] : []),
        ],
        { windowsHide: true, stdio: 'ignore' },
      );
      const node = {
        port,
        dbpath,
        process: child,
        owned: false,
        error: undefined,
        client: new MongoClient(
          `mongodb://127.0.0.1:${port}/?directConnection=true`,
          { serverSelectionTimeoutMS: 1000, socketTimeoutMS: 5000 },
        ),
      };
      node.closed = new Promise((done) => {
        child.once('exit', done);
        child.once('error', (error) => {
          node.error = error;
          done();
        });
      });
      nodes.push(node);
    }
    const check = () => {
      signal?.throwIfAborted();
      const failed = nodes.find((node) => node.error || !live(node));
      if (failed)
        throw (
          failed.error ??
          new Error(
            `Owned MongoDB exited during startup. Inspect ${failed.dbpath}`,
          )
        );
    };
    const deadline = Date.now() + 30_000;
    for (const node of nodes) {
      while (!node.owned) {
        check();
        try {
          await node.client.connect();
          const status = await node.client
            .db('admin')
            .command({ serverStatus: 1 });
          if (status.pid !== node.process.pid)
            throw new Error(
              'Selected port is not owned by the test MongoDB process.',
            );
          node.owned = true;
        } catch (error) {
          if (Date.now() >= deadline || /not owned/.test(error.message))
            throw error;
          await delay(250);
        }
      }
    }
    if (!snapshot)
      await nodes[0].client.db('admin').command({
        replSetInitiate: {
          _id: replica,
          members: nodes.map((node, index) => ({
            _id: index,
            host: `127.0.0.1:${node.port}`,
          })),
          ...(members === 3
            ? {
                settings: {
                  electionTimeoutMillis: 2000,
                  heartbeatIntervalMillis: 500,
                },
              }
            : {}),
        },
      });
    else {
      const config = await nodes[0].client
        .db('admin')
        .command({ replSetGetConfig: 1 });
      if (
        config.config?._id !== replica ||
        config.config?.members?.length !== 1 ||
        config.config.members[0].host !== `127.0.0.1:${ports[0]}`
      )
        throw new Error('Restored replica identity does not match its owner.');
    }
    const primaryDeadline = Date.now() + 30_000;
    while (true) {
      check();
      const states = await Promise.all(
        nodes.map((node) => node.client.db('admin').command({ hello: 1 })),
      );
      if (
        states.some((state) => state.isWritablePrimary) &&
        states.every((state) => state.isWritablePrimary || state.secondary)
      )
        break;
      if (Date.now() >= primaryDeadline)
        throw new Error('Owned MongoDB did not elect a healthy replica set.');
      await delay(250);
    }
    return {
      port: ports[0],
      replica,
      directory: data,
      members: nodes.map((node) => ({
        port: node.port,
        pid: node.process.pid,
        dbpath: node.dbpath,
      })),
      async coldBackup() {
        signal?.throwIfAborted();
        if (members !== 1 || stopping || !nodes[0].owned || !live(nodes[0]))
          throw new Error('Cold backup requires one live owned member.');
        if (backupStarted)
          throw new Error(
            'Cold backup was already requested for this fixture.',
          );
        backupStarted = true;
        const node = nodes[0];
        const [status, options, config] = await Promise.all([
          node.client.db('admin').command({ serverStatus: 1 }),
          node.client.db('admin').command({ getCmdLineOpts: 1 }),
          node.client.db('admin').command({ replSetGetConfig: 1 }),
        ]);
        if (
          status.pid !== node.process.pid ||
          options.parsed?.storage?.dbPath !== node.dbpath ||
          options.parsed?.net?.bindIp !== '127.0.0.1' ||
          options.parsed?.replication?.replSet !== replica ||
          config.config?._id !== replica ||
          config.config?.members?.length !== 1 ||
          config.config.members[0].host !== `127.0.0.1:${node.port}`
        )
          throw new Error('Cold backup ownership proof failed.');
        signal?.throwIfAborted();
        await close();
        signal?.throwIfAborted();
        if (node.process.exitCode !== 0 || node.process.signalCode !== null)
          throw new Error('Cold backup requires a clean owned shutdown.');
        const inventory = await snapshotInventory(data, signal);
        const destination = await mkdtemp(
          path.join(directory, 'mongo-backup-'),
        );
        await copySnapshot(data, destination, inventory, signal);
        return Object.freeze({
          directory: destination,
          bytes: inventory.bytes,
          files: inventory.files.length,
          restore: () =>
            startReplica(
              binary,
              { members: 1, signal },
              { directory: destination, inventory, replica, port: node.port },
            ),
        });
      },
      async crashPrimary() {
        signal?.throwIfAborted();
        if (
          members !== 3 ||
          stopping ||
          nodes.some((node) => !node.owned || !live(node))
        )
          throw new Error('Fault injection requires three live owned members.');
        const states = await Promise.all(
          nodes.map((node) => node.client.db('admin').command({ hello: 1 })),
        );
        const primaries = nodes.filter(
          (_node, index) => states[index].isWritablePrimary,
        );
        if (primaries.length !== 1)
          throw new Error(
            'Fault injection requires exactly one owned primary.',
          );
        const node = primaries[0];
        const [status, options, config] = await Promise.all([
          node.client.db('admin').command({ serverStatus: 1 }),
          node.client.db('admin').command({ getCmdLineOpts: 1 }),
          node.client.db('admin').command({ replSetGetConfig: 1 }),
        ]);
        const hosts = config.config?.members;
        const expected = nodes
          .map((member) => `127.0.0.1:${member.port}`)
          .sort();
        if (
          status.pid !== node.process.pid ||
          options.parsed?.storage?.dbPath !== node.dbpath ||
          options.parsed?.net?.bindIp !== '127.0.0.1' ||
          options.parsed?.replication?.replSet !== replica ||
          config.config?._id !== replica ||
          !Array.isArray(hosts) ||
          hosts.length !== 3 ||
          !hosts
            .map((member) => member.host)
            .sort()
            .every((host, index) => host === expected[index])
        )
          throw new Error('Fault injection ownership proof failed.');
        signal?.throwIfAborted();
        if (!live(node) || !node.process.kill('SIGKILL'))
          throw new Error('The owned primary could not be terminated.');
        await Promise.race([
          node.closed,
          delay(5000, undefined, { ref: false }).then(() => {
            throw new Error('The owned primary did not terminate.');
          }),
        ]);
        if (live(node)) throw new Error('The owned primary is still running.');
        return {
          port: node.port,
          pid: node.process.pid,
          requestedSignal: 'SIGKILL',
          exitCode: node.process.exitCode,
          signalCode: node.process.signalCode,
        };
      },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  } finally {
    await Promise.all(
      reservations
        .filter((server) => server.listening)
        .map((server) => new Promise((done) => server.close(done))),
    );
  }
}

export async function readOwnedReplicaManifest(filename) {
  if (typeof filename !== 'string')
    throw new Error('An owned replica manifest is required.');
  const expectedRoot = await realpath(path.join(root, '.tmp-test-services'));
  const file = path.resolve(filename);
  const directory = path.dirname(file);
  if (
    path.basename(file) !== 'owned-replica.json' ||
    path.dirname(directory) !== expectedRoot ||
    !/^mongo-run-[A-Za-z0-9_-]+$/.test(path.basename(directory))
  )
    throw new Error(
      'The replica manifest must be inside its owned test directory.',
    );
  const status = await lstat(file);
  if (
    !status.isFile() ||
    status.isSymbolicLink() ||
    status.size > 16_384 ||
    (await realpath(directory)) !== directory
  )
    throw new Error('Invalid owned replica manifest file.');
  let value;
  try {
    value = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    throw new Error('Invalid owned replica manifest JSON.');
  }
  const positive = (number) => Number.isSafeInteger(number) && number > 0;
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value.version !== 1 ||
    value.directory !== directory ||
    !positive(value.ownerPid) ||
    typeof value.replica !== 'string' ||
    !/^connecto_test_\d+$/.test(value.replica) ||
    !Array.isArray(value.members) ||
    value.members.length !== 3 ||
    value.members.some(
      (node, index) =>
        !node ||
        typeof node !== 'object' ||
        Array.isArray(node) ||
        !positive(node.pid) ||
        !positive(node.port) ||
        node.port < 1024 ||
        node.port > 65535 ||
        node.dbpath !== path.join(directory, `member-${index}`),
    ) ||
    new Set(value.members.map((node) => node.port)).size !== 3 ||
    new Set(value.members.map((node) => node.pid)).size !== 3 ||
    value.replica !== `connecto_test_${value.members[0].port}`
  )
    throw new Error('Invalid owned replica manifest metadata.');
  return value;
}
