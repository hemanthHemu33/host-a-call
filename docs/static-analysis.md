# Static analysis of Admin SSR tests

Run `pnpm knip` from the repository root with the pinned Node runtime. The dynamic
configuration is `knip.config.js`; it preserves the prior JSON settings and adds
one compiler for Admin test `.mjs` files. No issue filters, public tags, dependency
ignores or application entry points are added.

Admin tests load components and clients through Vite's `ssrLoadModule` API. Those
calls are not standard module imports. Knip previously reported seven exports as
unused despite real test consumers. Its supported
[compiler interface](https://knip.dev/features/compilers) lets the analysis graph
represent those consumers without changing the test runtime.

`scripts/qa/knip-ssr-imports.cjs` parses source with the already installed
TypeScript library. Only calls inside the configured Admin `test` directory are
adapted. The compiler adds named imports for the selected destructured exports;
it retains the original loader call, receiver, options, comments and other
dependency expressions. Side-effect loads add a side-effect import. Nothing
writes the transformed source back to disk or executes the tests during analysis.

The supported contract uses a literal `/src/` module ID and explicit named
destructuring with declarations or assignments. Renames, default exports and
side-effect loads are covered, with dot or literal bracket method access.
Dynamic IDs, path escapes, query/encoded IDs,
namespace results, rest bindings and computed export selection fail analysis
with an actionable message. Other loader APIs or aliases need their own coverage;
this compiler does not claim general JavaScript runtime dependency discovery.

The regression suite invokes native Knip against a disposable local project. It
checks the original missing graph, named/default consumption, an unused sibling,
reappearance after the consumer is removed, and failure on unsupported coverage.
The suite runs through the existing `test:admin:fixture` command. Root checks and
CI that invoke that command therefore include it.

Do not add whole modules as public entry points merely to remove an export
finding. A runtime test consumer can select only part of a module. The native
fixture verifies that unselected exports remain reportable.

## Owned Admin UI fixture lifecycle

The separate `scripts/qa/admin-queues-fixture.mjs` serves synthetic scenarios on
loopback. Its shutdown awaits Vite and HTTP closure and releases the bundler
service from Vite's own installed dependency context. This dedicated process owns
that service; it does not stop unrelated development servers or other processes.
No dependency or lockfile update is needed. The existing lifecycle test still
requires natural exit with code zero within its original five-second fallback.

This is test-tooling behavior, not a production API or a substitute for device,
provider, Redis, capacity, disaster-recovery or release acceptance.

## Genuine unused exports

Batch 111 separately removes twelve confirmed unused external exports across
eight files. The retained orb renderer still uses its fallback, and the referral
approval parent still renders its private child. Ten exported schemas/constants
were used only to infer types; they and two newly orphaned private schemas become
explicit types rather than unused private runtime values. Existing runtime
request/response validators remain in place.

Before/after compiler checks confirm mutual assignability for all twelve affected
types, and an AST comparison preserves all 100 executable function bodies. Full
mobile and Admin tests, the owned MongoDB payout-monitor suite, type checks and
builds provide separate regression evidence. No application screen or route is
removed, and the seven real SSR consumers from batch 110 remain represented.

Knip still exits 1: twenty-one export and twenty-four file findings remain.
Several retained alternate screens have real consumers outside the active entry
graph; do not delete established UI or add blanket ignores to make analysis green.
See [batch 111 evidence](evidence/dev-qa/readiness-batch111-2026-11-24.md) for the
exact removed issue keys, commands, scope and limitations.
