import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import test from 'node:test';

const mobile = createRequire(
  new URL('../../apps/mobile/package.json', import.meta.url),
);
const expo = createRequire(mobile.resolve('expo/package.json'));
const cliDirectory = dirname(expo.resolve('@expo/cli/package.json'));

test('patched URL decoder preserves the existing query-string API', () => {
  const query = expo('query-string');
  assert.deepEqual(
    { ...query.parse('q=%E2%82%AC&code=SAMVAD-C-12345678') },
    {
      code: 'SAMVAD-C-12345678',
      q: '€',
    },
  );
  assert.equal(
    query.stringify({ code: 'SAMVAD-C-12345678' }),
    'code=SAMVAD-C-12345678',
  );
  assert.doesNotThrow(() => query.parse(`bad=${'%FE'.repeat(20_000)}`));
  assert.equal(query.parse('value=hello+world').value, 'hello world');
});

test('Expo CLI plugin and command schemas work with the patched Zod version', () => {
  const { PluginSchema, DevToolsPluginOutputSchema } = expo(
    join(cliDirectory, 'build/src/start/server/DevToolsPlugin.schema.js'),
  );
  const { createMCPDevToolsExtensionSchema } = expo(
    join(
      cliDirectory,
      'build/src/start/server/createMCPDevToolsExtensionSchema.js',
    ),
  );
  const plugin = PluginSchema.parse({
    packageName: 'synthetic-security-check',
    packageRoot: '/synthetic',
    cliExtensions: {
      description: 'Local validation only',
      entryPoint: 'index.js',
      commands: [
        {
          name: 'inspect',
          title: 'Inspect',
          environments: ['cli', 'mcp'],
          parameters: [
            { name: 'count', type: 'number' },
            { name: 'confirmed', type: 'confirm' },
            { name: 'label', type: 'text' },
          ],
        },
      ],
    },
  });
  const command = createMCPDevToolsExtensionSchema(plugin);
  assert.equal(
    command.safeParse({
      command: 'inspect',
      count: 2,
      confirmed: true,
      label: 'QA',
    }).success,
    true,
  );
  for (const invalid of [
    { command: 'unknown' },
    { command: 'inspect', count: '2' },
    { command: 'inspect', extra: true },
  ]) {
    assert.equal(command.safeParse(invalid).success, false);
  }
  assert.equal(
    PluginSchema.safeParse({ packageName: '', packageRoot: '/synthetic' })
      .success,
    false,
  );
  assert.equal(
    DevToolsPluginOutputSchema.safeParse([
      { type: 'text', text: 'QA', level: 'info' },
    ]).success,
    true,
  );
  assert.equal(
    DevToolsPluginOutputSchema.safeParse([{ type: 'audio', url: 'invalid' }])
      .success,
    false,
  );
});

test('Metro asset parsing and xcode IDs retain their public behavior', () => {
  const { getAssetSize } = expo('metro/private/Assets');
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN0cAAAAASUVORK5CYII=',
    'base64',
  );
  assert.deepEqual(getAssetSize('png', png, 'synthetic.png'), {
    width: 1,
    height: 1,
  });
  assert.throws(() => getAssetSize('png', Buffer.alloc(0), 'synthetic.png'));
  const project = expo('xcode').project('/synthetic/project.pbxproj');
  project.hash = { project: { objects: {} } };
  const id = project.generateUuid();
  assert.match(id, /^[A-F0-9]{24}$/);
  assert.notEqual(project.generateUuid(), id);
});

test('Faye uses the fixed WebSocket driver for a loopback message exchange', async () => {
  const Faye = expo('faye-websocket');
  const sockets = new Set();
  const server = createServer();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  server.on('upgrade', (request, socket, head) => {
    const peer = new Faye(request, socket, head);
    peer.on('message', (event) => peer.send(event.data));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let client;
  let timer;
  try {
    const received = await new Promise((resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error('Loopback WebSocket timed out')),
        5000,
      );
      client = new Faye.Client(`ws://127.0.0.1:${server.address().port}`);
      client.on('open', () => client.send('synthetic-security-check'));
      client.on('message', (event) => resolve(event.data));
      client.on('error', reject);
    });
    assert.equal(received, 'synthetic-security-check');
  } finally {
    clearTimeout(timer);
    client?.close();
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  }
});
