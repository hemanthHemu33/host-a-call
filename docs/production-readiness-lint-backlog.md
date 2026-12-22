# Production readiness lint backlog

Snapshot: 2026-11-23, batch 100. Root `7d5055b`, API `c01e02f`, admin `f11d4f8`, plus the preserved working-tree integrations.

**Latest executed full ESLint result: zero errors, zero warnings; exit 0, batch 100.** Mobile, Admin, backend source and backend tests remain included. The previous 218-error backlog is resolved; the product is not release ready.

Latest completed full command on the refreshed dependency graph:
`pnpm run lint --format json --output-file .tmp-readiness-batch100-final-full-lint.json`,
under isolated Node 24.19.0. It checked 864 files with zero errors/warnings, exit 0.
Batch 97's initial refresh also traversed 607 historical backup files beneath the ignored
local test-services directory and reported 2,113 errors, all outside live source.
The root flat configuration now excludes only that root artifact directory.
Regression tests confirm that similarly named app directories and live mobile,
Admin, backend source and backend tests remain checked, and intentionally unsafe
types still fail. No lint rule was weakened. Earlier inventories are historical.

## Scope totals

| Scope                  | Errors | Warnings |
| ---------------------- | -----: | -------: |
| Mobile                 |      0 |        0 |
| Admin                  |      0 |        0 |
| Backend source         |      0 |        0 |
| Backend tests          |      0 |        0 |
| Other configured files |      0 |        0 |

## Repair history

Earlier checkpoints contained 1,891 errors / one warning, then 1,561, 1,324, 501, 458, 376, 325, 311, 257 and 218 errors / zero warnings. Those raw inventories remain historical evidence; they are not current findings.

The fourteenth batch reduced 218 errors in 43 files to 122 test-only findings, then two final fixture findings, then zero. Production source repairs cover typed transforms, enum role boundaries, persisted timestamp declarations, storage-error narrowing, RTC rejection handling, lifecycle promises and safe numeric formatting. Two unwired legacy KYC classes that fabricated success were removed, rather than repaired for reuse.

Test repairs preserve role/ownership/accounting/rollback assertions. Model and provider doubles have declared signatures, promise-returning fixtures retain asynchronous results, captured JSON bodies are validated, metadata reads preserve handler identity and untyped Jest matcher results are used as opaque `unknown` values. A real module-init assertion replaces an empty fixture module. No rule was disabled or loosened, and no dependency was added.

The expanded compiler exposed two fixture mismatches during this cleanup: a payout validation response lacked nullable `attemptId`, and the DigiLocker Redis getter needed an explicit signature. Both were corrected before final verification. The final full owned-Mongo run passed 997 backend cases with ten Redis cases skipped; expanded typecheck also passed. See [batch 14 evidence](evidence/dev-qa/readiness-batch14-2026-11-20.md).

## Remaining quality gates

Batch 95 refreshes the real quality inventory and preserves unsuccessful commands
alongside the final results in [the evidence report](evidence/dev-qa/readiness-batch95-2026-11-23.md).

- Full `pnpm format:check` now passes (exit 0). Batch 15 normalized the 181-file inventory, including the tracked report covered by that gate. Executable AST, parsed JSON/YAML and Markdown/HTML structure/text checks match the preserved pre-format content. No dependency graph, business policy or UI design changed. See [batch 15 evidence](evidence/dev-qa/readiness-batch15-2026-11-20.md).
- `pnpm knip --reporter json` still fails (exit 1): **24 file / 40 value-export findings** remain after batch 97. Compiler-symbol and module-specific import review removes 26 unreferenced helpers/data declarations and six redundant reexports. Three runtime-used implementation values exposed by the reexport removal become private; their bodies remain. The exact 32 removed findings match that scope, with no added findings or analyzer suppression. Screens, routes, styles, remaining declarations and executable import order are preserved. Ten type-contract exports retained in batch 96 remain. Dynamic Vite-test and preserved-view consumers still require review. Metro discovery and runtime configuration remain as verified in batch 95, including `expo-blur`. See [batch 97 evidence](evidence/dev-qa/readiness-batch97-2026-11-23.md).
- All six unused direct dependencies were removed with explicit user approval, and already installed `@jest/globals@30.5.2` is now declared directly for backend tests. Scoped offline installs succeeded across pnpm and both npm boundaries with scripts disabled. Surviving versions and integrity values are unchanged. The final analyzer has **zero dependency, undeclared-package, unresolved-import and type-export findings**. Six used internal declarations became private, 29 entirely unused inferred aliases and three unused type-only reexports were removed. Runtime schemas remain intact; all 16 affected files emit identical JavaScript using their own project compiler options. See [the completed dependency plan](production-readiness-dependency-plan.md).
- `pnpm spellcheck` now passes (exit 0): zero findings across 769 checked / four skipped files before completion documentation. Accepted reviewed product/provider names and technical vocabulary, enabled the installed British English dictionary, scoped synthetic identifiers and MP4 box names, and excluded generated emulator carrier profiles already outside the formatter scope. Percent-encoded bytes are ignored while surrounding URL words remain checked. Four negative stdin probes confirm ordinary and encoded-URL misspellings still fail in docs, mobile, admin and backend. No product copy or UI values changed.
- Dependency/security, CI/release and capacity/recovery checks still need current verification and remediation.
- Native/device/provider acceptance and module-specific engineering remain in the [delivery tracker](production-readiness-tracker.md).
- Redis acceptance stays explicitly deferred. A full root offline installation stopped because the package store lacks the mobile Razorpay tarball; the narrowed approved ESLint workspace install succeeded afterward. The installed official mobile SDK remains at `3.0.0`. Clean full installation, current advisory scanning and hosted CI remain unverified. No package download, install hook, production access or publication occurred in batch 95.

Do not suppress these remaining gates or label an unexecuted check passed. Keep the existing screen design, financial decisions and package-manager boundaries while continuing independent work.
