import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import fs from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { createSsrCompiler } from './knip-ssr-imports.cjs';
import config from '../../knip.config.js';

const workspace = fileURLToPath(new URL('../../', import.meta.url));
const app = path.join(workspace, 'apps/admin/samvad-admin');
const filename = path.join(app, 'test/example.mjs');
const compile = createSsrCompiler(app);

function importedNames(source) {
  const tree = ts.createSourceFile(
    'example.mjs',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  return tree.statements.filter(ts.isImportDeclaration).flatMap((node) => {
    const bindings = node.importClause?.namedBindings;
    return bindings && ts.isNamedImports(bindings)
      ? bindings.elements.map(
          (element) => (element.propertyName ?? element.name).text,
        )
      : [];
  });
}

test('project configuration connects the real Admin SSR test consumers', async () => {
  const file = path.join(app, 'test/api.test.mjs');
  const source = await fs.readFile(file, 'utf8');
  const names = new Set(importedNames(config.compilers.mjs(source, file)));
  for (const name of [
    'ReferralCampaignTerms',
    'ReferralCampaignTable',
    'ReferralExceptionTable',
    'ReferralExceptionEvidence',
    'ReferralSummaryContent',
    'referralSummaryKeys',
    'approveReferralReward',
  ])
    assert.ok(names.has(name), name);
});

test('tracks explicit SSR exports in declarations and assignments while preserving receiver and option imports', () => {
  const source = `let Foo; ({Foo} = await server.ssrLoadModule('/src/pages/Foo.tsx'));
const {Bar: renamed, default: Page} = await ui['ssrLoadModule']('/src/pages/Bar.tsx', {loader: import('./options.mjs')});
console.log(Foo, renamed, Page);`;
  const output = compile(source, filename);
  assert.deepEqual(importedNames(output), ['Foo', 'Bar', 'default']);
  assert.ok(output.includes("server.ssrLoadModule('/src/pages/Foo.tsx')"));
  assert.ok(output.includes("{loader: import('./options.mjs')}"));
  assert.ok(output.includes('../src/pages/Foo.tsx'));
});

test('leaves comments, strings and files outside Admin test scope byte-identical', () => {
  const source = `// server.ssrLoadModule('/src/Foo.tsx')
const text = "server.ssrLoadModule('/src/Foo.tsx')";`;
  assert.equal(compile(source, filename), source);
  const actual = `const {Foo} = await server.ssrLoadModule('/src/Foo.tsx');`;
  for (const file of [
    path.join(app, 'src/example.mjs'),
    path.join(app, 'testing/example.mjs'),
    path.join(workspace, 'scripts/example.mjs'),
  ])
    assert.equal(compile(actual, file), actual);
});

test('preserves a hashbang, avoids existing binding names and records side-effect loads', () => {
  const source = `#!/usr/bin/env node
const __knip_ssr_0 = 1;
const {Foo} = await server.ssrLoadModule('/src/Foo.tsx');
await server.ssrLoadModule('/src/setup.ts');`;
  const output = compile(source, filename);
  assert.ok(output.startsWith('#!/usr/bin/env node\nimport'));
  assert.match(output, /Foo as __knip_ssr_1/);
  assert.match(output, /import \{\} from "\.\.\/src\/setup\.ts";/);
  assert.ok(output.includes("await server.ssrLoadModule('/src/setup.ts');"));
});

for (const source of [
  `const {Foo} = await server.ssrLoadModule(id);`,
  `const {Foo} = await server.ssrLoadModule('/src/../../outside.ts');`,
  `const {Foo} = await server.ssrLoadModule('https://outside.invalid/a.ts');`,
  `const {Foo} = await server.ssrLoadModule('/src/Foo.ts?raw');`,
  `const {Foo} = await server.ssrLoadModule('/src/%2e%2e/outside.ts');`,
  `const ns = await server.ssrLoadModule('/src/Foo.ts');`,
  `const {Foo, ...rest} = await server.ssrLoadModule('/src/Foo.ts');`,
  `const {[key]: Foo} = await server.ssrLoadModule('/src/Foo.ts');`,
])
  test('refuses incomplete SSR graph coverage: ' + source, () => {
    assert.throws(() => compile(source, filename), /Unsupported SSR import/);
  });

test('native Knip consumes only selected SSR exports and still finds an unused sibling', async () => {
  const parent = path.join(workspace, '.tmp-test-services/knip-ssr-fixtures');
  await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'run-'));
  await fs.mkdir(path.join(root, 'src'));
  await fs.mkdir(path.join(root, 'test'));
  await fs.writeFile(
    path.join(root, 'package.json'),
    JSON.stringify({ name: 'knip-ssr-fixture', private: true, type: 'module' }),
  );
  await fs.writeFile(
    path.join(root, 'src/value.mjs'),
    'export const used = 1; export const unused = 2; export default 3;',
  );
  await fs.writeFile(path.join(root, 'src/main.mjs'), `import './value.mjs';`);
  await fs.writeFile(
    path.join(root, 'test/consumer.mjs'),
    `let used; ({used} = await server.ssrLoadModule('/src/value.mjs'));
const {default: Page, used: renamed} = await server['ssrLoadModule']('/src/value.mjs');
console.log(used, Page, renamed);`,
  );
  const helper = pathToFileURL(
    path.join(workspace, 'scripts/qa/knip-ssr-imports.cjs'),
  ).href;
  await fs.writeFile(
    path.join(root, 'fixture.config.mjs'),
    `import {createSsrCompiler} from ${JSON.stringify(helper)};
export default {entry:['src/main.mjs','test/consumer.mjs'],project:['src/**/*.mjs','test/**/*.mjs'],compilers:{mjs:createSsrCompiler(${JSON.stringify(root)})}};`,
  );
  await fs.writeFile(
    path.join(root, 'control.config.mjs'),
    `export default {entry:['src/main.mjs','test/consumer.mjs'],project:['src/**/*.mjs','test/**/*.mjs']};`,
  );
  const run = (config) =>
    spawnSync(
      process.execPath,
      [
        path.join(workspace, 'node_modules/knip/bin/knip.js'),
        '--directory',
        root,
        '--config',
        path.join(root, config),
        '--no-gitignore',
        '--include',
        'exports',
        '--reporter',
        'json',
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 30000 },
    );
  const names = (result) => {
    assert.equal(result.error, undefined, result.stderr);
    assert.equal(result.status, 1, result.stderr);
    return JSON.parse(result.stdout)
      .issues.flatMap((row) => row.exports ?? [])
      .map((item) => item.name)
      .sort();
  };
  assert.deepEqual(names(run('control.config.mjs')), [
    'default',
    'unused',
    'used',
  ]);
  assert.deepEqual(names(run('fixture.config.mjs')), ['unused']);
  await fs.writeFile(
    path.join(root, 'test/consumer.mjs'),
    `await server.ssrLoadModule('/src/value.mjs');`,
  );
  assert.deepEqual(names(run('fixture.config.mjs')), [
    'default',
    'unused',
    'used',
  ]);
  await fs.writeFile(
    path.join(root, 'test/consumer.mjs'),
    `const ns = await server.ssrLoadModule('/src/value.mjs');`,
  );
  const invalid = run('fixture.config.mjs');
  assert.equal(invalid.error, undefined, invalid.stderr);
  assert.ok(
    Number.isInteger(invalid.status) && invalid.status !== 0,
    invalid.stderr,
  );
  assert.match(invalid.stdout + invalid.stderr, /Unsupported SSR import/);
});
