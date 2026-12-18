import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { ESLint } from 'eslint';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const root = fileURLToPath(new URL('../../', import.meta.url));

test('the JavaScript Admin fixture supplies required policy-service constructor dependencies', async () => {
  const servicePath =
    'backend/samvad-api/src/modules/platform-policy/platform-policy.service.ts';
  const service = ts.createSourceFile(
    servicePath,
    await readFile(root + servicePath, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const declaration = service.statements.find(
    (node) =>
      ts.isClassDeclaration(node) &&
      node.name?.text === 'PlatformPolicyService',
  );
  assert.ok(declaration);
  const constructor = declaration.members.find(ts.isConstructorDeclaration);
  assert.ok(constructor);
  const required = constructor.parameters.filter(
    (parameter) =>
      !parameter.questionToken &&
      !parameter.initializer &&
      !parameter.dotDotDotToken,
  ).length;
  const fixture = ts.createSourceFile(
    'admin-browser-fixture.mjs',
    await readFile(root + 'scripts/qa/admin-browser-fixture.mjs', 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  let calls = 0;
  const visit = (node) => {
    if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'PlatformPolicyService'
    ) {
      calls += 1;
      assert.ok(
        (node.arguments?.length ?? 0) >= required,
        'The compiled Admin fixture is missing a required policy-service dependency.',
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(fixture);
  assert.equal(calls, 1);
});

for (const option of [
  '--admin-browser',
  '--admin-browser-smoke',
  '--integrity-audit',
  '--with-redis',
  '--runInBand',
]) {
  test(`connected Admin Referrals runner refuses ${option} before starting any service`, () => {
    const child = spawnSync(
      process.execPath,
      [
        'scripts/qa/run-mongo-integration.mjs',
        'unused-before-validation',
        '--admin-referrals',
        option,
      ],
      { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 10000 },
    );
    assert.notEqual(child.status, 0);
    assert.match(
      child.stderr,
      /--admin-referrals runs only the connected local Admin Referrals acceptance suite/,
    );
    assert.doesNotMatch(
      child.stdout,
      /Running .* against owned loopback MongoDB/,
    );
  });
}

for (const [option, message] of [
  ['--admin-browser', /--admin-browser-smoke cannot be combined/],
  ['--integrity-audit', /--integrity-audit runs only/],
  ['--with-redis', /--admin-browser runs its own fixture/],
  ['--runInBand', /--admin-browser runs its own fixture/],
]) {
  test(`connected Admin smoke runner refuses ${option} before starting any service`, () => {
    const child = spawnSync(
      process.execPath,
      [
        'scripts/qa/run-mongo-integration.mjs',
        'unused-before-validation',
        '--admin-browser-smoke',
        option,
      ],
      { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 10000 },
    );
    assert.notEqual(child.status, 0);
    assert.match(child.stderr, message);
    assert.doesNotMatch(
      child.stdout,
      /Running .* against owned loopback MongoDB/,
    );
  });
}

const quality = new ESLint({
  cwd: root,
  overrideConfigFile: fileURLToPath(
    new URL('../../eslint.config.mjs', import.meta.url),
  ),
});
test('root lint ignores owned service backups while retaining source under similarly named app directories', async () => {
  assert.equal(
    await quality.isPathIgnored(
      root +
        '.tmp-test-services/readiness-batch95/before/apps/mobile/src/config/runtime.ts',
    ),
    true,
  );
  assert.equal(
    await quality.isPathIgnored(
      root + 'apps/mobile/src/.tmp-test-services/example.ts',
    ),
    false,
  );
});
for (const file of [
  'apps/mobile/src/config/runtime.ts',
  'apps/admin/samvad-admin/src/services/api.ts',
  'backend/samvad-api/src/modules/payments/payment-recovery-monitor.service.ts',
  'backend/samvad-api/src/modules/payments/payments.reconciliation.integration.spec.ts',
]) {
  test(`root lint keeps strict checks active for ${file}`, async () => {
    assert.equal(await quality.isPathIgnored(root + file), false);
    const config = await quality.calculateConfigForFile(root + file);
    assert.ok(config);
    assert.equal(config.rules['@typescript-eslint/no-floating-promises'][0], 2);
    assert.equal(config.rules['@typescript-eslint/no-unsafe-assignment'][0], 2);
  });
  test(`root lint rejects a deliberately unsafe type in ${file}`, async () => {
    const result = await quality.lintText('export const unsafe: any = 1;\n', {
      filePath: root + file,
    });
    assert.ok(
      result.some((row) =>
        row.messages.some(
          (message) =>
            message.ruleId === '@typescript-eslint/no-explicit-any' &&
            message.severity === 2,
        ),
      ),
    );
  });
}
