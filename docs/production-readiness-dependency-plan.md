# Verified dependency cleanup plan

Status: approved cleanup implemented locally in batch 95; verification evidence is
recorded in [the batch 95 report](evidence/dev-qa/readiness-batch95-2026-11-23.md). Inspected on
2026-11-23 against root `7d5055b`, API `c01e02f`, admin `f11d4f8`, plus the existing
working-tree integrations. This is a local dependency correction, not a release.

## Exact approved changes

| Package boundary                     | Approved change                                                | Evidence                                                                                                                                                                                             |
| ------------------------------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Root pnpm, `packages/eslint-config`  | Remove `@next/eslint-plugin-next` (`16.2.10`).                 | No import or consumer remains in the shared ESLint configuration. The actual admin app uses Vite.                                                                                                    |
| Admin npm, `apps/admin/samvad-admin` | Remove `react-router-dom` (`^6.26.2`).                         | The app's established navigation is implemented in `App.tsx`; no source or test imports this dependency. Do not rewrite navigation or screens.                                                       |
| API npm, `backend/samvad-api`        | Remove `bullmq` (`^5.20.0`).                                   | No source, test or worker imports BullMQ. Current workers use existing scheduled services and persistence. This does not add queue processing or remove Redis coordination.                          |
| API npm                              | Remove `razorpay` (`^2.9.4`).                                  | The connected checkout/refund adapter uses the existing bounded HTTP transport and signature verification. No source or test imports the unused Node SDK. The required mobile SDK remains unchanged. |
| API npm                              | Remove `@types/uuid` (`^10.0.0`).                              | The installed `uuid` package has its own types. No caller needs the obsolete external declarations.                                                                                                  |
| API npm                              | Remove `rimraf` (`^6.0.1`).                                    | No package script or source imports this direct dependency. Nest's own dependency graph remains managed by npm.                                                                                      |
| API npm                              | Declare `@jest/globals` as an exact dev dependency (`30.5.2`). | ESM backend tests import it explicitly. That exact version is already installed and locked transitively with Jest `30.5.2`; no new version or package code is needed.                                |

Keep `@types/multer`: source and integration tests use its ambient
`Express.Multer.File` declarations for upload validation. Keep `ts-node`: the
existing `worker:dev` script invokes it under the external Doppler CLI. Keep
Doppler as an external prerequisite, not an invented npm dependency.

The mobile Windows preparation script intentionally resolves
`expo-modules-autolinking` relative to the installed `expo` package. Keep that
Expo-owned version rather than introduce a second independently pinned copy.

The DigiLocker controller's Express import is now type-only. Its existing
`@types/express` declaration is sufficient for that import; no direct runtime
Express dependency is proposed. Express remains supplied by the existing Nest
platform adapter. This cleanup does not change the installed Express or its type
version; reviewing their version alignment remains separate work.

## Execution boundaries

- Use the pinned Node `24.19.0`, pnpm `11.7.0` for the root and npm for each
  submodule. Preserve the three independent lockfiles.
- Use offline, script-disabled manifest/lockfile updates. Do not refresh unrelated
  resolutions, fetch packages, run native build hooks, change global tools or use
  credentials. If the local cache cannot resolve the exact existing graph, stop
  the dependency operation and record the failure.
- Compare the complete before/after manifest and lockfile graphs. Only the listed
  direct dependencies, unreachable transitive records and resulting development-only
  classification may change; remaining versions and integrity values must stay the same.
- Run Knip, formatting, lint, expanded type checking, relevant tests and the admin
  and API production builds. A successful check on the current installed tree is
  distinct from a future clean-install check; report both accurately.
- Do not commit, publish, merge, deploy or access external services.

## Analyzer corrections already implemented

Knip now recognizes the real npm submodules, API/worker entrypoints, native Expo
plugins and manual QA entrypoints. Obsolete backend path suppressions are removed.
The newly added dependency exceptions are limited to the actual ambient Multer
types, Doppler-wrapped `ts-node`, and Expo-owned autolinking described above.
Removed the former blanket mobile source export/file/type exception. The expanded
scan initially exposed 24 mobile file flags, 161 export flags and 55 type flags.
Batch 17 makes 119 verified internal symbols private, leaving 24 file flags,
65 export flags and 32 type flags for review. These include old alternate routes,
remaining unused helpers and inferred public types; this is not an approved
deletion list. Do not remove preserved UI or public declarations only to make the
command green. These analyzer counts describe the historical batch 17 checkpoint;
the refreshed inventory below supersedes them.

At that checkpoint, the dependency portion of the report contained five proposed unused
direct dependencies and the missing direct `@jest/globals` declaration. Required startup files, admin
React/Vite dependencies and private implementation symbols no longer appear as
unused or unlisted. No code was deleted based only on the original mis-scoped
report.

## Refreshed inventory — batch 95

The complete 2026-11-23 Knip scan, after correcting Metro configuration discovery,
flags six unused direct dependencies. The first scan failed while loading runtime
Metro configuration from the root; its apparent `expo-blur` finding was invalid.
Expo and `expo-blur` remain installed, required and unchanged. The corrected scan
also flags 84 existing backend test imports of `@jest/globals` that need the direct
dev dependency above.

| Package                    | Currently installed   | Proposed action                     |
| -------------------------- | --------------------- | ----------------------------------- |
| `@next/eslint-plugin-next` | `16.2.10`             | Remove unused direct dependency     |
| `react-router-dom`         | `6.30.6`              | Remove unused direct dependency     |
| `bullmq`                   | `5.81.5`              | Remove unused direct dependency     |
| `razorpay`                 | `2.9.8`               | Remove unused direct dependency     |
| `@types/uuid`              | `10.0.0`              | Remove unused direct dev dependency |
| `rimraf`                   | `6.1.3`               | Remove unused direct dev dependency |
| `@jest/globals`            | `30.5.2` (transitive) | Declare exact direct dev dependency |

The concrete proposed manifest operations are recorded in
[the batch 95 proposal](evidence/dev-qa/m01-2026-11-23/batch95-proposed-dependency-changes.json).
The user explicitly approved this exact offline cleanup under `AGENTS.md`. All
three manifests and their independent locks are updated, and the scoped pnpm and
two npm installs completed offline with lifecycle scripts disabled. Surviving
versions, integrity values and dependency edges are unchanged. Eight surviving
backend records now correctly carry development-only classification because the
removed production dependencies no longer reach them. The comparison verifies
that none remains reachable from the production dependency graph.

The first root-wide offline install stopped because the package store lacks the
mobile Razorpay tarball; it did not change the root lock. The narrowed ESLint
workspace install then succeeded without touching the mobile dependency graph.
The installed official mobile SDK remains at `3.0.0`. A clean full-workspace
offline installation has therefore not passed and still needs the missing
package cache. No package was downloaded and no install script was run.

The completed Knip inventory and exact graph comparison are recorded in the
batch 95 evidence. Design-file and dynamic-test export findings remain a separate
source review; they are not an approved deletion list. Current advisory scanning,
clean installation and hosted CI remain separate release checks.

Batch 96 changes no manifest, lockfile or installed dependency. It reviews actual
consumers and removes 13 unused implementation exports, leaving 72 export and 24
file findings. Existing type-contract, dynamic-test and preserved-screen exports
remain for targeted review; no analyzer ignore was added. See
[batch 96 evidence](evidence/dev-qa/readiness-batch96-2026-11-23.md).

Batch 97 also changes no dependency or analyzer configuration. It removes 26
unreferenced mobile helpers/data declarations and six redundant barrel bindings,
then makes three still-used underlying values private. Consumer and structural
review preserve the remaining implementations and executable module order.
Knip now reports 40 export and 24 file findings; all dependency, undeclared-package,
unresolved-import and type-export counts remain zero. Expanded types, full lint,
all 843 mobile cases and a direct offline Expo web export pass. The export uses
mock-disabled preview/staging configuration with a loopback API and no dotenv
read; it is not production-configuration or native/provider acceptance. The
native prebuild lifecycle was not invoked. Clean-install and advisory/CI gates
above remain open. See [batch 97 evidence](evidence/dev-qa/readiness-batch97-2026-11-23.md).
