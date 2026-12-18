# Admin referral campaign controls

Status: readiness batches 78–80, 2026-11-22. The Admin console now connects the existing
campaign list, immutable version history and pause APIs. This is the campaign
control part of M20. Attribution, reward accounting and the exception review queue
remain incomplete; the pilot stays disabled. Existing mobile screens and legacy
commission/closed-account rules are unchanged.

## Operator workflow

1. Sign in to the Admin console and choose **Referrals**. Campaigns load when the
   tab opens. They are not added to the global dashboard data request. The page
   uses the established table, status badge, form, button and error styles.
2. Read the stored track, status, version, budget, reserved/paid liability and
   unallocated amount. These are saved draft counters, not certification that a
   reward ledger or qualification processor is connected. No campaign, amount,
   count or date is fabricated when the API returns no data or fails.
3. Choose **View Caller campaign** or **View Host campaign** for saved terms,
   qualification requirements, UTC dates, earning window, referral cap and
   definition hash. Saved versions load independently and page in bounded
   descending order. An error retains previously loaded rows and offers retry.
4. For a DRAFT or proven ACTIVE campaign, enter a 10–500-character reason and choose **Confirm
   pause**. The exact reason, expected revision and request key are retained after
   an uncertain failure. **Retry pause** confirms the same action. It does not
   create a fresh intent with a different reason or revision.
5. A confirmed pause displays the authoritative PAUSED record and reloads the
   list. A server conflict requires closing and reloading before selecting newer
   terms. Existing PAUSED rows show their stored time/reason without a new pause
   form. Closing, switching tabs/campaigns or changing accounts cancels local
   requests; a committed server operation is not undone by cancellation.

The page's **Reload campaigns**, history reload and the top header Refresh use
the existing cursor controller's cancellation/stale-response protection. Header
Refresh reloads this module rather than triggering unrelated dashboard reads.
Selected details remain a revision snapshot until a record is selected again;
the server rechecks that revision before writing. A late result cannot replace a
different/newer selection or reopen a closed detail.

The current backend permits all authenticated Admin roles to read and pause.
Every pause still rechecks the active Admin and session transactionally and writes
an audit record. There is no activation, resume, campaign editor, budget increase,
arbitrary credit or reward decision action on this page. A narrower permission
would need an explicit policy change before introducing additional financial
actions.

Batch 80 adds compatibility for stored ACTIVE Caller state and its activation
provenance, and the existing pause form can stop that state. There is still no
activation action or enabled enrollment path. The internal transition is blocked
by the application's readiness prerequisite. Synthetic tests substitute that
prerequisite to exercise the future transition; no operating environment was
activated. Optional proof metadata is validated against revision/hash/time rules;
the backend checks its original child version. Missing or inconsistent proof is
unavailable data, and older DRAFT/PAUSED records keep their original response shape.

## Data and disabled-offer boundaries

All displayed terms/counters come through the existing strict Admin API client:

- `GET /api/v1/admin/referral-campaigns`
- `GET /api/v1/admin/referral-campaigns/:id/versions`
- `POST /api/v1/admin/referral-campaigns/:id/pause`

The existing transport attaches the session token, disables caching, applies a
read/write timeout, supports cancellation and refuses responses crossing an Admin
session change. Pause responses must match the requested campaign, reason,
revision and replay contract. There is no automatic write retry.

Both `activationEnabled` and `accountingAvailable` remain false. The approved Host
track remains disabled at its stated ₹100 budget; no synthetic Host row or reduced
reward was introduced. No business configuration was provisioned. A missing Host
row means no stored campaign was returned, not an active offer or zero liability.
The current draft validator requires enough budget for a full reward pair, so do
not provision a ₹100 Host draft merely to make a row appear. No effective dates or
approved public domain have been invented.

Policy v2 now records the approved ₹250 cumulative beneficiary review rule in
immutable definitions. The existing terms display explains its cross-version
scope and strict greater-than comparison, separately from the campaign budget.
Legacy v1 terms explicitly say the rule was not recorded; they are not silently
upgraded or rehashed. The accounting/attribution engine must still enforce the
rule before activation. Older Admin readers refuse v2, so coordinate rollout as
described in the [configuration guide](referrals-campaign-configuration.md).
Existing promises need the approved
legacy inventory/treatment decision. See the full
[Referrals integration plan](referrals-integration-plan.md).

## Verification and local reproduction

Use the pinned Node runtime and existing package managers. No installation or
normal `.env` loading is required by the connected test. It requires the installed
backend and Admin dependencies and a fresh backend build. From the repository
root, the exact command shapes are:

```powershell
npm --prefix backend/samvad-api run build
npm --prefix apps/admin/samvad-admin test
pnpm run test:admin:fixture
node scripts/qa/run-mongo-integration.mjs <approved-local-mongod-binary> --admin-referrals
```

The last command owns its loopback MongoDB replica set, sets disposable test URLs,
runs `apps/admin/samvad-admin/test/referral-campaigns.connected.test.mjs` and stops
only its owned process. It does not use Redis, normal application environments,
real providers, existing accounts or real orders. Its mode refuses combination
with browser, Redis, integrity-CLI or Jest arguments before starting any service.
The four guard cases run in the existing default `test:admin:fixture` command.
That root script change adds no dependency or lockfile change.

The connected journey uses the actual Admin client/action controller, real JWT
validation, Nest HTTP controller and MongoDB services. It verifies an honest empty
list, 31 immutable versions across two pages (legacy v1 followed by policy v2), actual stored terms rendered into
the existing table, a pause plus one audit record, idempotent replay, stale-action
rejection, unchanged liabilities, no Host campaign and expired-session rejection.
It now verifies default activation denial, a test-only prerequisite substitution
for the internal Caller transition, ACTIVE reads and a real Admin pause, followed
by version 32 with different dates and preserved historical activation proof. The
HTTP activation route remains 404. The substituted prerequisite is not evidence
that application enrollment is ready; normal activation remains closed.
Only browser storage is an in-memory platform substitute; API/database responses
are not mocked. Separate Admin tests cover view states, cancellation, lost
acknowledgement, concurrent submit suppression, selection/session changes and
malformed responses. None of this is browser interaction or visual acceptance.

See [batch 78 evidence](evidence/dev-qa/readiness-batch78-2026-11-22.md),
[batch 79 evidence](evidence/dev-qa/readiness-batch79-2026-11-22.md) and
[batch 80 evidence](evidence/dev-qa/readiness-batch80-2026-11-22.md) for actual
commands, results, scope, failures and remaining limitations. The earlier skipped
browser/native/provider and Redis acceptance remain open; no screenshots were
taken in this batch.
