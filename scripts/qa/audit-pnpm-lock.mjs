import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const lock = readFileSync(resolve(root, 'pnpm-lock.yaml'), 'utf8');
const packageBlock = lock
  .split(/^packages:\s*$/m)[1]
  ?.split(/^snapshots:\s*$/m)[0];
if (!packageBlock) throw new Error('Cannot locate the pnpm package inventory.');

const inventory = {};
for (const line of packageBlock.split(/\r?\n/)) {
  const match = line.match(/^  ('?)([^\s].*)\1:\s*$/);
  if (!match) continue;
  const key = match[2];
  const separator = key.lastIndexOf('@');
  if (separator < 1) continue;
  const name = key.slice(0, separator);
  const version = key.slice(separator + 1);
  if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) continue;
  (inventory[name] ??= []).push(version);
}
if (Object.keys(inventory).length < 100)
  throw new Error('pnpm inventory is unexpectedly small.');

const response = await fetch(
  'https://registry.npmjs.org/-/npm/v1/security/advisories/bulk',
  {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(inventory),
    signal: AbortSignal.timeout(30_000),
  },
);
if (!response.ok)
  throw new Error(`Public npm advisory endpoint returned ${response.status}.`);
const advisories = await response.json();
const rawPath = resolve(
  root,
  'docs/evidence/dev-qa/readiness-2026-11-26-workspace-bulk-advisories.json',
);
writeFileSync(rawPath, `${JSON.stringify(advisories, null, 2)}\n`);
const records = Object.values(advisories).flat();
const severity = {};
for (const advisory of records)
  severity[advisory.severity] = (severity[advisory.severity] ?? 0) + 1;
console.log(
  JSON.stringify(
    {
      packageNames: Object.keys(inventory).length,
      advisoryPackages: Object.keys(advisories).length,
      advisoryRecords: records.length,
      severity,
      rawPath,
    },
    null,
    2,
  ),
);
