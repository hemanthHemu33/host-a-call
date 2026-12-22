<!-- cspell:words smol firestore xcpretty -->

# Security dependency upgrade plan

Status: proposed, awaiting explicit dependency-change approval. Refreshed on 2026-11-26 against the current working checkout. No manifest, lockfile or installed package is changed by this review.

The fresh read-only [batch 189 audit](evidence/dev-qa/readiness-batch189-2026-11-26.md)
finds 32 backend npm vulnerability entries (6 high, 23 moderate, 3 low) and
two Admin entries (one high, one moderate). A public npm bulk response for 1,066
workspace lockfile package names contains 83 advisory-range records across 24
names (3 critical, 45 high, 27 moderate, 8 low). These methods count different
things and must not be summed. The built-in `pnpm audit --json` did not finish in
the bounded attempt; its result is not claimed. The earlier 2026-11-25 snapshot
below remains historical. Mongoose 8.24.5 and Zod 4.4.3 remain within the
current high-severity ranges. Admin npm now proposes Vite 8.3.8 as its available
remediation, a major migration from the locked 5.4.21; the earlier Vite 6.4.4
candidate must not be assumed to clear the refreshed findings. Compatible patch
work and exact lock diffs remain approval-gated and unexecuted.

## Observed gate

The three lockfiles contain 2,054 package records across 1,535 public package names. A credential-free request to the fixed public npm bulk advisory endpoint returns matching ranges for 32 package names: 110 advisory-range records, covering 95 distinct advisory URLs. Range-record severity counts are 3 critical, 52 high, 41 moderate and 14 low. Multiple ranges can refer to one advisory; these are not counts of independently exploitable application defects.

The recorded read-only gate fails at the high/critical threshold. This is a direct version/range comparison, not the full npm meta-vulnerability calculation. Exact lock hashes, returned ranges, dependency paths and response hash appear in the [batch 162 evidence index](evidence/dev-qa/m22-2026-11-25-batch162-index.json).

The [npm protocol documentation](https://docs.npmjs.com/cli/audit/) describes the public endpoint. Only public module names and versions were sent, without repository names, source, paths, customer data or credentials. The first response analysis rejects an omitted redundant name field; corrected analysis uses the authoritative outer package key and replays the identical saved response without another advisory request. No range is omitted.

## Priorities and limits

1. Backend runtime: Mongoose 8.24.5 matches four advisory ranges. Prioritize its compatible 8.24.7 patch before another release. The [connection-option advisory](https://github.com/advisories/GHSA-gg4r-jv3p-qx3c) and [inherited-property advisory](https://github.com/advisories/GHSA-8332-j7wj-wjw4) identify 8.24.7 as patched. This review confirms the affected dependency; it does not establish an authorization bypass in this app. Do not replace existing DTO validation, explicit filters or resource ownership with a library option.

2. Mobile/shared runtime: direct Zod 4.4.3 matches a resource-exhaustion advisory. Its [published patch is 4.6.6](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). Preserve established schemas and UI; test large rejected collections, response limits and normal contracts. An Expo CLI branch also holds Zod 3.25.76, which cannot be forced to v4 without parent compatibility work.

3. Build/development supply chain: Handlebars 4.7.9 enters through the ESLint boundaries plugin; critical shell-quote 1.10.0 enters through React Native developer tools. Their [Handlebars](https://github.com/advisories/GHSA-p8wg-vrv2-v86f) and [shell-quote](https://github.com/advisories/GHSA-pqg4-j6r4-53mv) advisories have specific attacker-input prerequisites. Neither establishes a production call/API exploit here. Update the compatible dependency paths and test actual consumers.

4. Admin Vite 5.4.21 and its esbuild branch need a separately reviewed toolchain migration: the observed Vite fixes are outside major 5. Do not silently force a major upgrade. The root Vitest/Vite path is independent of the Admin npm boundary.

A package reachable from a declared dependencies edge can still be a build tool: Expo includes CLI/config tooling this way, and packages/eslint-config supplies development tooling. The graph field productionReachable means non-development lock-graph reachability only; it does not prove presence in a shipped native/web bundle or an external exploit. The shortest paths below are examples, not a complete list of every parent.

## Complete affected-version inventory

Candidates are published stable versions outside the ranges returned for the currently locked versions. They are planning inputs, not installed or approved selections. New versions can introduce different advisory ranges; re-audit every proposed final graph. Same-major does not guarantee compatibility, especially for 0.x packages. Preserve the pinned Expo 57.0.7 / React Native 0.86.0 baseline unless a separate reviewed migration is approved.

| Package                    | Affected boundary and locked version                   | Observed severities | Candidate from observed ranges                                                                                                    | Distinct advisory URLs |
| -------------------------- | ------------------------------------------------------ | ------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------: |
| `@grpc/grpc-js`            | workspace `1.9.16`                                     | high, low           | `1.9.16` → `1.13.6`                                                                                                               |                      2 |
| `@vitest/mocker`           | workspace `4.1.10`                                     | moderate            | `4.1.10` → `4.1.12`                                                                                                               |                      2 |
| `@xmldom/xmldom`           | workspace `0.9.10`; workspace `0.8.13`                 | moderate, high      | `0.9.10` → `0.9.12` (compatibility review); `0.8.13` → `0.8.15` (compatibility review)                                            |                     14 |
| `ajv`                      | backend `8.12.0`                                       | moderate            | `8.12.0` → `8.18.0`                                                                                                               |                      1 |
| `baseline-browser-mapping` | workspace `2.10.43`                                    | moderate            | `2.10.43` → `2.11.0`                                                                                                              |                      1 |
| `brace-expansion`          | workspace `5.0.7`                                      | high, moderate      | `5.0.7` → `5.0.12`                                                                                                                |                      5 |
| `browserslist`             | workspace `4.28.6`                                     | high                | `4.28.6` → `4.28.7`                                                                                                               |                      2 |
| `compression`              | workspace `1.8.1`                                      | high                | `1.8.1` → `1.8.2`                                                                                                                 |                      1 |
| `decode-uri-component`     | workspace `0.2.2`                                      | high, moderate      | `0.2.2` → `0.5.1` (compatibility review)                                                                                          |                      2 |
| `esbuild`                  | admin `0.21.5`                                         | moderate            | `0.21.5` → `0.25.0` (compatibility review)                                                                                        |                      1 |
| `fast-uri`                 | backend `3.1.8`                                        | moderate, low       | `3.1.8` → `3.1.9`                                                                                                                 |                      4 |
| `glob`                     | backend `10.4.5`; workspace `13.0.6`; backend `13.0.6` | high, moderate      | `10.4.5` → `14.0.2` (compatibility review); `13.0.6` → `14.0.2` (compatibility review)                                            |                      2 |
| `handlebars`               | workspace `4.7.9`                                      | critical, moderate  | `4.7.9` → `4.7.10`                                                                                                                |                      3 |
| `image-size`               | workspace `1.2.1`                                      | high                | `1.2.1` → `2.0.3` (compatibility review)                                                                                          |                      2 |
| `js-yaml`                  | workspace `4.3.0`                                      | high                | `4.3.0` → `4.3.2`                                                                                                                 |                      2 |
| `lodash`                   | backend `4.17.21`                                      | high, moderate      | `4.17.21` → `4.18.0`                                                                                                              |                      2 |
| `minimatch`                | workspace `10.2.5`; backend `10.2.6`; backend `9.0.9`  | moderate            | `10.2.5` → `11.0.1` (compatibility review); `10.2.6` → `11.0.1` (compatibility review); `9.0.9` → `11.0.1` (compatibility review) |                      1 |
| `mongoose`                 | backend `8.24.5`                                       | high, moderate      | `8.24.5` → `8.24.7`                                                                                                               |                      4 |
| `nanoid`                   | workspace `3.3.16`                                     | high                | `3.3.16` → `3.3.18`                                                                                                               |                      1 |
| `node-forge`               | workspace `1.4.0`                                      | high, low, moderate | `1.4.0` → `1.4.3`                                                                                                                 |                     21 |
| `picomatch`                | backend `4.0.1`                                        | moderate, high      | `4.0.1` → `4.0.4`                                                                                                                 |                      2 |
| `postcss`                  | workspace `8.5.19`                                     | moderate            | `8.5.19` → `8.5.23`                                                                                                               |                      1 |
| `postcss-selector-parser`  | workspace `6.1.4`                                      | moderate            | `6.1.4` → `6.1.5`                                                                                                                 |                      1 |
| `shell-quote`              | workspace `1.10.0`                                     | critical            | `1.10.0` → `1.11.0`                                                                                                               |                      1 |
| `smol-toml`                | workspace `1.7.0`                                      | high, moderate      | `1.7.0` → `1.9.0`                                                                                                                 |                      2 |
| `source-map-js`            | workspace `1.2.1`                                      | high                | `1.2.1` → `1.2.2`                                                                                                                 |                      1 |
| `tmp`                      | backend `0.0.33`                                       | low, high           | `0.0.33` → `0.2.6` (compatibility review)                                                                                         |                      2 |
| `uuid`                     | workspace `7.0.3`                                      | moderate            | `7.0.3` → `11.1.1` (compatibility review)                                                                                         |                      1 |
| `vite`                     | admin `5.4.21`; workspace `8.1.4`                      | moderate, low, high | Admin npm now proposes `8.3.8` (major compatibility review); workspace `8.1.4` → `8.1.6`                                          |                      8 |
| `vitest`                   | workspace `4.1.10`                                     | moderate            | `4.1.10` → `4.1.11`                                                                                                               |                      1 |
| `webpack`                  | backend `5.97.1`                                       | low                 | `5.97.1` → `5.104.1`                                                                                                              |                      2 |
| `zod`                      | workspace `3.25.76`; workspace `4.4.3`                 | high                | `3.25.76` → `4.6.6` (compatibility review); `4.4.3` → `4.6.6`                                                                     |                      1 |

## Implementation stages

1. Snapshot all three manifests/locks and relevant installed versions. Record package paths, parent ranges, Node engines, peer constraints and exact intended changes. Keep pnpm at root/mobile and npm inside each submodule. Retain unrelated dirty work and all existing financial/UI contracts.

2. After explicit approval, apply same-major security updates that satisfy parent compatibility. Start with Mongoose 8.24.7 and direct/shared Zod 4.6.6; coordinate every direct Vitest declaration and its mocker/Vite dependencies. Prefer compatible parent resolutions to unnecessary permanent overrides. Use scripts-disabled operations and review any required lifecycle script before running it. Do not use audit fix --force or refresh unrelated packages.

3. Review the legacy branches separately: Expo CLI Zod 3, xcode UUID 7, older XML/image/URI parsers, backend editor temporary-file dependencies and Admin Vite/esbuild. A candidate outside the parent range requires a proven compatible parent update or an explicitly approved major migration. Do not hide the advisory with an ignore, mutate vendored files or force an incompatible transitive major. No waiver is inferred.

4. Inspect every lockfile diff for changed versions, integrity, dependency edges, development classification, peer selection and install scripts. Stop if unrelated graph changes or unsupported engines appear. No production resource, provider credential or real payment is required.

5. Run a clean isolated install using the resulting locks, then fresh advisory checks in all boundaries. The previous offline full-workspace install lacked the Razorpay tarball; approval for network package downloads is needed if the approved cache cannot supply an exact package. Keep the official mobile Razorpay SDK and Firebase/Agora integration intact.

6. Run full formatting, lint, expanded source/test types, Knip, spelling, workspace/mobile/Admin tests, isolated MongoDB backend/CLI regression and all production builds. Add focused consumer regressions for confirmed reachable behavior. Inspect generated bundles and run native build/device checks under the approved sandbox when available. Redis/device/provider checks remain explicit separate gates.

7. Verify no new high/critical advisory ranges remain or present any unresolved item with its exact path and exploit prerequisites for a human decision. A passing functional suite alone does not clear this gate. Record exact revisions, commands, raw results and hashes; do not commit, push, merge or deploy.

## Dependency paths

- `workspace:zod@4.4.3` — `apps/mobile → zod` (dependencies).
- `workspace:vitest@4.1.10` — `apps/mobile → vitest` (devDependencies).
- `workspace:minimatch@10.2.5` — `. → eslint → minimatch` (devDependencies).
- `workspace:smol-toml@1.7.0` — `. → knip → smol-toml` (devDependencies).
- `workspace:nanoid@3.3.16` — `apps/mobile → expo-router → nanoid` (dependencies).
- `workspace:postcss@8.5.19` — `apps/mobile → tailwindcss → postcss` (dependencies).
- `workspace:postcss-selector-parser@6.1.4` — `apps/mobile → tailwindcss → postcss-selector-parser` (dependencies).
- `workspace:@vitest/mocker@4.1.10` — `apps/mobile → vitest → @vitest/mocker` (devDependencies).
- `workspace:vite@8.1.4` — `apps/mobile → vitest → vite` (devDependencies).
- `workspace:handlebars@4.7.9` — `packages/eslint-config → eslint-plugin-boundaries → handlebars` (dependencies).
- `workspace:brace-expansion@5.0.7` — `. → eslint → minimatch → brace-expansion` (devDependencies).
- `workspace:@xmldom/xmldom@0.8.13` — `apps/mobile → @react-native-firebase/auth → @expo/plist → @xmldom/xmldom` (dependencies).
- `workspace:compression@1.8.1` — `apps/mobile → expo → @expo/cli → compression` (dependencies).
- `workspace:glob@13.0.6` — `apps/mobile → expo → @expo/cli → glob` (dependencies).
- `workspace:node-forge@1.4.0` — `apps/mobile → expo → @expo/cli → node-forge` (dependencies).
- `workspace:zod@3.25.76` — `apps/mobile → expo → @expo/cli → zod` (dependencies).
- `workspace:browserslist@4.28.6` — `apps/mobile → expo → @expo/metro-config → browserslist` (dependencies).
- `workspace:decode-uri-component@0.2.2` — `apps/mobile → expo-router → query-string → decode-uri-component` (dependencies).
- `workspace:shell-quote@1.10.0` — `apps/mobile → react-native → react-devtools-core → shell-quote` (dependencies).
- `workspace:source-map-js@1.2.1` — `apps/mobile → tailwindcss → postcss → source-map-js` (dependencies).
- `workspace:@grpc/grpc-js@1.9.16` — `apps/mobile → @react-native-firebase/app → firebase → @firebase/firestore → @grpc/grpc-js` (dependencies).
- `workspace:js-yaml@4.3.0` — `apps/mobile → expo → @expo/cli → @expo/xcpretty → js-yaml` (dependencies).
- `workspace:uuid@7.0.3` — `apps/mobile → expo → @expo/config-plugins → xcode → uuid` (dependencies).
- `workspace:image-size@1.2.1` — `apps/mobile → expo → @expo/metro → metro → image-size` (dependencies).
- `workspace:baseline-browser-mapping@2.10.43` — `apps/mobile → expo → @expo/metro-config → browserslist → baseline-browser-mapping` (dependencies).
- `workspace:@xmldom/xmldom@0.9.10` — `apps/mobile → expo → @expo/config-plugins → xcode → simple-plist → plist → @xmldom/xmldom` (dependencies).
- `backend:mongoose@8.24.5` — `backend → mongoose` (dependencies).
- `backend:glob@10.4.5` — `backend → @nestjs/cli → glob` (devDependencies).
- `backend:webpack@5.97.1` — `backend → @nestjs/cli → webpack` (devDependencies).
- `backend:ajv@8.12.0` — `backend → @nestjs/cli → @angular-devkit/core → ajv` (devDependencies).
- `backend:picomatch@4.0.1` — `backend → @nestjs/cli → @angular-devkit/core → picomatch` (devDependencies).
- `backend:minimatch@9.0.9` — `backend → @nestjs/cli → glob → minimatch` (devDependencies).
- `backend:lodash@4.17.21` — `backend → @nestjs/cli → inquirer → lodash` (devDependencies).
- `backend:tmp@0.0.33` — `backend → @nestjs/cli → inquirer → external-editor → tmp` (devDependencies).
- `backend:glob@13.0.6` — `backend → jest → @jest/core → @jest/reporters → glob` (devDependencies).
- `backend:minimatch@10.2.6` — `backend → jest → @jest/core → @jest/reporters → glob → minimatch` (devDependencies).
- `backend:fast-uri@3.1.8` — `backend → @nestjs/cli → webpack → terser-webpack-plugin → schema-utils → ajv → fast-uri` (devDependencies).
- `admin:vite@5.4.21` — `admin → vite` (devDependencies).
- `admin:esbuild@0.21.5` — `admin → vite → esbuild` (devDependencies).

## Approval boundary

AGENTS.md requires explicit approval before a material dependency install or lockfile change that has not already been authorized. The prior six-package offline cleanup approval does not cover these security upgrades. Approval requested first covers compatible same-major security updates in this document, associated parent resolutions within their declared compatibility ranges, package downloads and lockfile updates with lifecycle scripts disabled. It does not authorize major migrations, changes to Expo/React Native baseline, secrets, live systems, financial rules, UI changes or deployment. Legacy/major migration selections will be made concrete for separate review.

Until that approval arrives, continue independent application and verification work. Keep the dependency gate failed; do not describe the product as release ready.
