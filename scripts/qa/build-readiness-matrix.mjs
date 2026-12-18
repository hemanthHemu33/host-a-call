import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const api = join(root, 'backend/samvad-api');
const mobile = join(root, 'apps/mobile');
const admin = join(root, 'apps/admin/samvad-admin');
const output = join(root, 'docs/production-readiness-evidence-matrix.csv');
const decisions = {
  M05: 'Product/security: staff-management roles, enrollment and revocation policy',
  M06: 'Legal/product: approved document copy and evidence-retention wording',
  M07: 'Product: maintenance during an active call; engineering: native identity dependency approval',
  M11: 'Finance/product: overlap, billing-time selection and overnight weekday eligibility',
  M15: 'Product: direct-video start remains outside the approved voice-first scope',
  M17: 'Product/operations: Admin status and retry presentation',
  M19: 'Operations/product: acknowledgement, resend and escalation policy',
  M20: 'Product/finance: Caller rejection, paid recovery and historical promise; Host budget approved but disabled',
  M22: 'Security/release: material dependency changes, infrastructure and release approval',
};
const columns = [
  'id',
  'kind',
  'module',
  'approved_behavior',
  'actual_implementation',
  'remaining_gap',
  'owner_or_product_decision',
  'tests_run',
  'real_environment_acceptance',
  'rollout_and_recovery',
  'status',
];
const rows = [];
const source = (file, line = 1) =>
  `${relative(root, file).replaceAll('\\', '/')}:${line}`;
const textOf = (node, file) => (node ? node.getText(file) : '');
const stringArg = (call) => {
  const first = call?.arguments?.[0];
  return first && ts.isStringLiteral(first) ? first.text : '';
};
const decorators = (node) =>
  ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : [];
const decoratorCall = (decorator) =>
  ts.isCallExpression(decorator.expression) ? decorator.expression : null;
const decoratorName = (call) => call?.expression.getText() ?? '';
const files = (directory, predicate = () => true) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory()
      ? files(path, predicate)
      : predicate(path)
        ? [path]
        : [];
  });
const parse = (path) =>
  ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
const moduleFor = (path, key = '') => {
  const p = `${relative(root, path).replaceAll('\\', '/').toLowerCase()}/${key.toLowerCase()}`;
  if (/audit-media|media-bucket/.test(p)) return 'M04';
  if (/referral/.test(p)) return 'M20';
  if (/notification|campaign/.test(p)) return 'M19';
  if (/support|ticket/.test(p)) return 'M18';
  if (/safety|moderation|block|report-history/.test(p)) return 'M17';
  if (/rank|leaderboard|feedback|history|recent|event/.test(p)) return 'M16';
  if (/video/.test(p)) return 'M15';
  if (/call|rtc|agora|signaling/.test(p)) return 'M14';
  if (/discover|connection|filter/.test(p)) return 'M13';
  if (/payout|withdraw|bank-account/.test(p)) return 'M12';
  if (/earning|settlement|bonus/.test(p)) return 'M11';
  if (/refund|dispute|reversal/.test(p)) return 'M10';
  if (/payment|wallet|ledger|add-money|transaction/.test(p)) return 'M09';
  if (/profile|avatar|preference|settings/.test(p)) return 'M08';
  if (/platform-policy|app-config|mandatory-update|maintenance/.test(p))
    return 'M07';
  if (/legal|consent|privacy|terms/.test(p)) return 'M06';
  if (/dashboard|metrics/.test(p)) return 'M21';
  if (/admin/.test(p)) return 'M05';
  if (/user.?schema|auth.?session|otp/.test(p)) return 'M03';
  if (/host|kyc|storage|voice-upload|voice-verification/.test(p)) return 'M04';
  if (/auth|session|login|otp|onboarding/.test(p)) return 'M03';
  if (/runtime|config|device/.test(p)) return 'M02';
  return 'M22';
};
const add = (kind, key, path, line = 1, detail = '') => {
  const module = moduleFor(path, key);
  const location = source(path, line);
  rows.push({
    id: `${kind}:${key}`,
    kind,
    module,
    approved_behavior: `${kind} ${key} must fulfil the ${module} requirement and preserve its active contract; item-level behavior requires review`,
    actual_implementation: `${location}${detail ? ` — ${detail}` : ''}`,
    remaining_gap:
      'Behavior, authorization, failure/retry, and ownership evidence require item-level review',
    owner_or_product_decision:
      decisions[module] ??
      'Engineering; see module gate for any unresolved decision',
    tests_run: 'Not run for this item in this inventory batch',
    real_environment_acceptance:
      'Pending applicable native, browser, provider, or disposable infrastructure run',
    rollout_and_recovery:
      'Pending item-level compatibility, monitoring, and recovery review',
    status: 'Source inventoried; acceptance open',
  });
};

const tracker = readFileSync(
  join(root, 'docs/production-readiness-tracker.md'),
  'utf8',
);
const register =
  tracker.split('## Module register')[1]?.split('## Evidence log')[0] ?? '';
for (const line of register.split(/\r?\n/)) {
  const match = line.match(/^\| (M\d{2})\s*\| ([^|]+)\| ([^|]+)\| ([^|]+)\|/);
  if (!match) continue;
  const [, id, title, status, gate] = match.map((value) => value.trim());
  rows.push({
    id,
    kind: 'module',
    module: id,
    approved_behavior: title,
    actual_implementation: `Tracker module register; ${status}`,
    remaining_gap: gate,
    owner_or_product_decision:
      decisions[id] ??
      'Engineering; external acceptance remains with the environment owner',
    tests_run: 'See dated tracker evidence; not rerun by this inventory',
    real_environment_acceptance:
      'Open unless separately evidenced for this exact environment',
    rollout_and_recovery: 'See module gate and deployment/runbook evidence',
    status: status,
  });
}
if (rows.length !== 22)
  throw new Error(`Expected 22 module rows, found ${rows.length}`);

for (const path of files(
  join(mobile, 'src/app'),
  (file) =>
    file.endsWith('.tsx') &&
    !file.endsWith('/_layout.tsx') &&
    !file.endsWith('\\_layout.tsx'),
)) {
  add(
    'mobile-screen',
    relative(join(mobile, 'src/app'), path).replaceAll('\\', '/'),
    path,
  );
}

// Only count Admin components reachable through static imports from the live Vite entry point.
const reachable = new Set();
const queue = [join(admin, 'src/main.tsx')];
while (queue.length) {
  const path = queue.pop();
  if (reachable.has(path) || !existsSync(path)) continue;
  reachable.add(path);
  const file = parse(path);
  file.forEachChild((node) => {
    if (
      !ts.isImportDeclaration(node) ||
      !ts.isStringLiteral(node.moduleSpecifier)
    )
      return;
    const specifier = node.moduleSpecifier.text;
    if (!specifier.startsWith('.')) return;
    const target = resolve(dirname(path), specifier);
    for (const candidate of [
      `${target}.tsx`,
      `${target}.ts`,
      join(target, 'index.tsx'),
    ]) {
      if (existsSync(candidate)) {
        queue.push(candidate);
        break;
      }
    }
  });
}
for (const path of [...reachable].sort()) {
  if (
    /[/\\]src[/\\]pages[/\\].*\.tsx$/.test(path) ||
    path.endsWith('AdminLogin.tsx')
  ) {
    add(
      'admin-screen',
      relative(join(admin, 'src'), path).replaceAll('\\', '/'),
      path,
    );
    add(
      'operator-workflow',
      relative(join(admin, 'src'), path).replaceAll('\\', '/'),
      path,
    );
  }
}

for (const path of files(
  join(api, 'src'),
  (file) =>
    file.endsWith('.ts') &&
    !file.endsWith('.spec.ts') &&
    !file.endsWith('.test.ts'),
)) {
  const file = parse(path);
  const visit = (node) => {
    if (ts.isClassDeclaration(node)) {
      const base = decorators(node)
        .map(decoratorCall)
        .find((call) => decoratorName(call) === 'Controller');
      if (base) {
        const prefix = stringArg(base);
        for (const method of node.members) {
          if (!ts.isMethodDeclaration(method)) continue;
          for (const decorator of decorators(method)) {
            const call = decoratorCall(decorator);
            const verb = decoratorName(call);
            if (!['Get', 'Post', 'Put', 'Patch', 'Delete'].includes(verb))
              continue;
            const suffix = stringArg(call);
            const route = `/api/v1/${[prefix, suffix].filter(Boolean).join('/')}`;
            add(
              'api-endpoint',
              `${verb.toUpperCase()} ${route}`,
              path,
              file.getLineAndCharacterOfPosition(method.getStart(file)).line +
                1,
              `${node.name?.text ?? 'Controller'}.${textOf(method.name, file)}`,
            );
          }
        }
      }
      if (
        decorators(node)
          .map(decoratorCall)
          .some((call) => decoratorName(call) === 'Schema')
      ) {
        add(
          'data-model',
          node.name?.text ?? source(path),
          path,
          file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
        );
      }
    }
    if (ts.isMethodDeclaration(node)) {
      for (const decorator of decorators(node)) {
        const call = decoratorCall(decorator);
        if (decoratorName(call) === 'SubscribeMessage') {
          add(
            'websocket-event',
            stringArg(call) || textOf(node.name, file),
            path,
            file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
            textOf(node.name, file),
          );
        }
        if (!['Cron', 'Interval', 'Timeout'].includes(decoratorName(call)))
          continue;
        add(
          'scheduled-worker',
          `${source(path)}:${textOf(node.name, file)}`,
          path,
          file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
          decorator.expression.getText(file),
        );
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'index'
    ) {
      const target = node.expression.expression.getText(file);
      if (/Schema$/.test(target))
        add(
          'data-index',
          `${source(path)}:${target}`,
          path,
          file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
          node.arguments
            .map((arg) => arg.getText(file).replace(/\s+/g, ' ').slice(0, 180))
            .join('; '),
        );
    }
    if (ts.isPropertyDeclaration(node)) {
      for (const decorator of decorators(node)) {
        const call = decoratorCall(decorator);
        if (decoratorName(call) !== 'Prop') continue;
        const options = call?.arguments?.[0]?.getText(file) ?? '';
        if (!/\bindex\s*:\s*true\b/.test(options)) continue;
        add(
          'data-index',
          `${source(path)}:${textOf(node.name, file)}`,
          path,
          file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
          'Mongoose property index',
        );
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
}

for (const [name, path, detail] of [
  [
    'Firebase phone identity',
    'src/modules/auth/otp.provider.ts',
    'M03 phone proof',
  ],
  [
    'DigiLocker identity',
    'src/modules/verification/digilocker.service.ts',
    'M04 KYC',
  ],
  ['Agora media', 'src/modules/calls/rtc.provider.ts', 'M14/M15 RTC'],
  [
    'Razorpay payments',
    'src/modules/payments/razorpay-payment.provider.ts',
    'M09/M10 money',
  ],
  [
    'RazorpayX payouts',
    'src/modules/payouts/razorpayx.client.ts',
    'M12 payouts',
  ],
  [
    'Object storage',
    'src/modules/storage/storage.service.ts',
    'M04/M08 private media',
  ],
  [
    'Push delivery',
    'src/common/push-notification.service.ts',
    'M19 notifications',
  ],
  [
    'Redis coordination',
    'src/common/redis.service.ts',
    'M03/M13/M14/M19 distributed state',
  ],
]) {
  const full = join(api, path);
  if (existsSync(full)) add('provider-boundary', name, full, 1, detail);
}
for (const [scriptName, command] of Object.entries(
  JSON.parse(readFileSync(join(api, 'package.json'), 'utf8')).scripts,
)) {
  if (!/^(audit|seed):/.test(scriptName)) continue;
  const match = command.match(/(?:node|ts-node)\s+([^\s]+)/);
  const path = match ? join(api, match[1]) : join(api, 'package.json');
  add(
    'operator-workflow',
    scriptName,
    existsSync(path) ? path : join(api, 'package.json'),
    1,
    command,
  );
}

const idCounts = new Map();
for (const row of rows) {
  const count = idCounts.get(row.id) ?? 0;
  idCounts.set(row.id, count + 1);
  if (count) row.id = `${row.id}#${count + 1}`;
}
const csv = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
writeFileSync(
  output,
  [
    columns.join(','),
    ...rows.map((row) => columns.map((column) => csv(row[column])).join(',')),
  ].join('\n') + '\n',
);
const counts = Object.fromEntries(
  [...new Set(rows.map((row) => row.kind))]
    .sort()
    .map((kind) => [kind, rows.filter((row) => row.kind === kind).length]),
);
console.log(
  JSON.stringify(
    { output: source(output), total: rows.length, counts },
    null,
    2,
  ),
);
