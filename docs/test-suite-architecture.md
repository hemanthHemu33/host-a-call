# Samvad module test architecture

This document separates **written automated checks** from **real-device acceptance**. It describes the current NestJS API, Expo mobile app, and Vite admin console. Synthetic fixtures in test code never appear in application runtime data. A green unit suite does not certify a live call, payment, KYC provider, or complete mobile journey.

## Owned MongoDB wallet failover

The optional M22 recovery suite builds the backend and runs its real WalletService
and TransactionHelper against three disposable voting MongoDB members:

```sh
pnpm test:wallet:failover "<approved-local-mongod-binary>"
```

Use Node 24.19.0 and the already approved local MongoDB binary. No tool or package
is downloaded by this command. It does not load normal backend `.env` files or use
payment providers, Firebase, Redis, cloud storage or production data. The suite
exercises the existing transaction-bound credit path used by payment accounting;
Redis access is a failing assertion, so this is not distributed-lock acceptance.

The shared owned-service helper preserves the existing single-node runner and
adds the three-node topology. It reserves distinct loopback ports, creates unique
workspace data directories, verifies each MongoDB PID before replica changes and
closes every owned member on normal completion or handled failure. Failed startup
and pre-start cancellation have automated guard coverage. Unexpected hard process
termination and platform-specific signal delivery remain separate recovery work.

Before any wallet write or fault command, the live suite checks its owning parent,
manifest location, server PIDs, exact data directories, loopback binding, replica
name and every member address through direct connections. Only then does it open
a discovery-enabled connection to that proven topology. The original generic
integration URL guard still requires directConnection=true; it is not relaxed.

The suite verifies four boundaries:

1. A real primary step-down after transactional wallet/ledger writes causes the
   native transaction callback to replay. Cash repays debt first; promotional
   credit is preserved. Final credit and debt receipts exist once, and an exact
   replay leaves the wallet unchanged.
2. A controlled client acknowledgement failure after a successful real commit
   causes commit retry, with no callback replay or duplicate credit. This uses a
   labelled driver error at the acknowledgement boundary; it does not claim a
   physical network-partition or packet-loss test.
3. An uncertain acknowledgement beyond the existing automatic retry budget returns
   an error; a later caller retry resolves the committed receipt without adding
   money again. The test retains the production helper's ten-second budget.
4. An application exception after wallet writes commits neither balance nor
   receipt. Production transaction deadlines and business rules are unchanged.

The three-node test uses a shorter election interval and a 0.25 GB maximum
WiredTiger cache per member for local testing. These are fixture settings, not a
production cluster configuration or a hosting/capacity recommendation. The
driver's documented [transaction error handling](https://www.mongodb.com/docs/drivers/node/v6.x/crud/transactions/)
distinguishes callback retry from commit retry; the suite observes both paths.

The original loopback MongoDB runner still supports its existing Jest, integrity,
Admin fixture and optional Redis modes. Ordinary QA includes metadata, invalid
argument, cancellation and failed-process guards; the live three-node command
remains explicit because it requires the approved database binary. Data and logs
remain under the ignored workspace test-services directory for evidence. No
user database or file is removed during cleanup.

See the production readiness tracker for current results. These tests advance
local M22 recovery coverage; real provider, Redis, multi-host failure, backup/
restore, hosted load, rollout and release acceptance remain separate gates.

## Static analyzer coverage and spelling checkpoint (2026-11-20)

Batch 17 traces the mobile flags against all mobile source/tests and makes only
119 module-internal symbols private across 28 files. It preserves 43 other reviewed
source files, including the alternate screens. Saved original text, an exact
export-only comparison before formatting, and an emitted executable-AST comparison
after formatting verify bodies, validation, JSX text/styles and values are retained.
Negative controls detect numeric and JSX style changes. The first lint run exposed
nine schemas used only for inferred types; restored their original exports before
the final 408-case mobile test run and full zero-error/warning lint. No test or rule
was weakened and no new runtime branch was introduced. Expanded typecheck and the
production-mode web export also pass; the export is not a native/device/provider
acceptance run. Final Knip remains red at 24 files, 65 exports, 32 types, five unused
dependencies and 53 undeclared direct Jest imports. See batch 17 evidence for exact
commands, the automatic existing-dependency reconciliation and deferred scope.

Batch 16 corrects Knip's package boundaries and framework/manual entrypoints for
the actual npm submodules and Expo plugins, removes retired backend exceptions,
and exposes the formerly excluded mobile source files/exports/types. A local
negative self-check creates one owned unused file in each submodule, asserts both
are reported while real startup files and declared admin dependencies are retained,
then removes only those exact owned probes. The primary report remains red:
24 mobile file flags, 161 exports, 55 types, five unused direct dependencies and
53 imports of undeclared direct `@jest/globals`. Review candidates before deletion.
The manifest/lockfile correction is documented and awaits approval.

Spelling now passes after reviewed vocabulary, existing British English support,
scoped binary/fixture identifiers and generated emulator exclusions. Four stdin
self-checks cover documentation, mobile, admin and backend: correct product terms
pass; ordinary misspellings and misspelled URL text next to encoded bytes fail.
No probe files or formal runtime tests were added for reversible configuration
and export-only changes. Existing backend coverage passed 694 cases with 313
service-dependent cases skipped; all 57 admin tests passed. Formatting, lint,
expanded typecheck and both API/admin builds passed. Native, provider, MongoDB,
Redis and full mobile acceptance were not repeated. See
`docs/evidence/dev-qa/readiness-batch16-2026-11-20.md` for exact commands and rework.

## Format preservation and full regression checkpoint (2026-11-20)

Batch 15 normalized all 181 files in the formatter inventory. The local verification artifact compares emitted executable ASTs, parsed JSON/YAML values and Markdown/HTML structure/text with saved pre-edit contents. Positive/negative self-checks ensure it detects changed code literals and UI style values. Five explicit JSX text literals preserve the exact pre-format emitted text-child structure in two Host-level screens. Only document line endings and soft wrapping are normalized in text comparisons. Lockfile dependency graphs, configuration values, visible text and business rules remain unchanged; no new runtime test was added solely for formatting.

Full formatting, lint and expanded typecheck passed. The root aggregate passed mobile 408/shared 20/admin 57/fixture one/backend 694, with 313 backend opt-in cases skipped in that command. Owned-Mongo verification separately passed 997 backend cases across 74 suites, with ten Redis cases skipped. Both API/admin builds passed. Two final mobile test-file formatter follow-ups passed focused lint and nine cases; their executable ASTs still match. These overlapping counts are not added together.

Unused-code analysis and spelling failed at the batch 15 checkpoint; the batch 16 section above supersedes those inventories and scope errors. No emulator/browser/native/provider acceptance was performed for formatting-only edits, and no screenshot is claimed. Exact commands, checker boundaries and intermediate failures are in `docs/evidence/dev-qa/readiness-batch15-2026-11-20.md`.

## Backend quality and lifecycle coverage (2026-11-20)

The fourteenth batch adds 40 cases: five wallet replay cases (including four reproduced foreign-account/call/type failures), four stored-campaign recipient cases (two reproduced null/missing failures), eight entrypoint lifecycle cases, five RTC adapter cases, six avatar-cache failure/retry cases, five malformed onboarding-language cases and seven bank/UPI DTO cases. The entrypoint tests execute the real TypeScript startup scripts in an isolated VM with Nest/process doubles; they do not open a listener or certify OS signal delivery. RTC token building and object storage are explicit local doubles, not provider acceptance.

All remaining backend lint findings were repaired without disabling rules. Test fixtures now retain Promise results, use declared mock contracts and opaque `unknown` matcher values, validate captured JSON bodies and inspect route metadata without binding away its identity. Ownership, role, accounting and rollback assertions remain. Two stricter fixture contracts exposed a missing nullable validation `attemptId` and an untyped Redis getter; both were corrected. Host identity DB tests still refuse absent/unapproved service configuration and preserve exact BSON/string owner assertions.

The complete root aggregate passed (mobile 408, shared 20, admin 57, fixture one, backend 692 with 313 opt-in cases skipped). After the final fixture changes, the owned-Mongo backend run passed 997 cases across 74 suites, with ten Redis cases skipped. Expanded workspace/admin/backend source-and-test typecheck and full root ESLint passed. The formatter had 181 failing files at that checkpoint; batch 15 above supersedes that inventory. These are separate gates; there is no release-ready claim. Detailed commands, intermediate failures and provider/native/Redis limitations are in `docs/evidence/dev-qa/readiness-batch14-2026-11-20.md`.

## Bonus campaign administration coverage (2026-11-20)

`bonus-campaign.integration.spec.ts` adds 34 owned-Mongo HTTP cases covering strict request/query validation, campaign/audit rollback, timestamp-independent IDs, concurrent keyed replay, conflicting reuse, per-admin ownership, normalized weekday ordering, public projections and complete 50/3 paging. Actual Nest controllers, DTOs, RolesGuard, services, schemas, indexes and transactions run; identity establishment is a guarded principal double. Do not describe that suite alone as JWT acceptance.

Five additional admin API/render tests cover bounded/cancelable/no-cache reads, malformed records, create-result validation, key preservation, session changes and honest initial loading. Existing cursor-resource race tests remain applicable. The admin queue fixture understands the new page endpoint. The real-Mongo browser fixture seeds 53 campaigns and can replace a committed creation's success response with a controlled 503; these QA controls are never registered in the product API.

The thirteenth-batch Chrome journey used actual disposable Finance/Operations JWT sessions. It loaded 50 then all 53 distinct records, retained the form after the injected error, retried to the same campaign, restored persistence after reload and cleared the previous admin's unsaved draft on account switching. Mongo ended with 54 campaigns and exactly one creation audit, with no provider reads/creates or financial changes. Native screenshots were displayed inline only; no exported screenshot file is available. Calendar/overlap/settlement acceptance remains pending business decisions and implementation. Exact checks and limitations are in `docs/evidence/dev-qa/readiness-batch13-2026-11-20.md`.

## Host financial admin coverage (2026-11-20)

Legacy verification recovery adds 22 cases to `payout-verification.integration.spec.ts` using actual DTO/role/controller/AdminService/verification service, Mongo models, transactions and audit persistence. Identity establishment and provider responses remain test doubles. The cases reproduce unknown-start queue/reset defects and cover raw malformed/epoch/future timestamps, incomplete bank/UPI retirement, private archive fields, confirmation/meaningful-reason validation, audit rollback, concurrency, stale reads/events and the existing correction/re-verification flow. Four admin contract cases cover retirement eligibility, confirmed/cancellable/no-cache transport, result validation and old-session success rejection. Existing unit/admin fixtures and the browser fixture constructor wiring were updated for the required audit/transaction dependencies.

The twelfth-batch browser run exercised actual disposable Finance/Operations sign-in, confirmed retirement, persisted queue removal after reload, sign-out and account switching without stale action state. Mongo retained one retirement archive; financial balances/ledger/payouts and provider-call counters were unchanged. It does not certify Host native correction or real bank/UPI validation. Final results and limitations are in `docs/evidence/dev-qa/readiness-batch12-2026-11-20.md`. Inline screenshots have no exported file artifact.

`host-finance-admin.integration.spec.ts` exercises actual Nest routes, DTO validation, RolesGuard, Mongoose models and Mongo transactions in uniquely owned collections. Identity establishment and provider/notification delivery are doubles. Cases cover stored/missing/orphan/duplicate/corrupt balances, legacy provider IDs, 50-row keyset paging and filters, selected-field privacy, invalid input, denied caller/Host roles, missing identity, completed-payout reversal accounting, absent/mismatched/unavailable receipts, audit rollback, ownership and concurrent thirty-second claims. This does not claim real JWT or provider acceptance.

The admin Node suite adds financial response-contract, cancellation, no-cache, signed-money/date/state/cursor validation, stale successful mutation rejection and honest SSR loading checks. It reuses the existing cursor-resource lifecycle/race tests. `admin-browser-fixture.mjs` now provisions consistent financial records and real Host finance controllers/services alongside the existing JWT/admin-session fixture. Provider create is forbidden; receipt reads are deterministic test doubles. The fixture asserts seed counts/balances before serving and exposes only loopback QA controls.

The local Chrome run verified actual sign-in, invalid/valid Host lookup, complete ledger/withdrawal paging, filters, a missed reversal and preserved balances on provider failure. Browser control failed before read-failure recovery/account switching/cooldown presentation could be completed. The final UI refresh-after-error follow-up was not visually rechecked. Native/provider/Redis acceptance remains pending. Exact results and boundaries are recorded in `docs/evidence/dev-qa/readiness-batch11-2026-11-20.md`; inline browser screenshots have no exported artifact file.

## Execution rules

- Use a disposable **local** MongoDB replica set, Redis, object store, and provider sandbox where the scenario requires them. Never point test variables at a development shared database or production service. The opt-in Mongo tests check for loopback hosts and test database names before connecting.
- Use two distinct synthetic phone identities: caller on emulator A and host on emulator B. Configure Firebase test phone numbers or the backend's development OTP provider only in a nonproduction environment. Do not put OTPs, JWTs, admin passwords, Razorpay secrets, or real identity documents in the repository or evidence.
- Create accounts through onboarding first. The new caller must receive exactly 1,500 paise promotional credit once. Complete host onboarding and review through the admin console using synthetic KYC material in the isolated environment. Only an approved host should appear in discovery.
- Run one API, one Metro instance, the admin app, and two Android emulators. Specify `adb -s <serial>` for **every** device action. The existing `dev:android` command uses an unqualified `adb reverse`; configure Metro routing separately for each emulator when running the two-device suite.
- Set `EXPO_PUBLIC_CONNECTO_MOCK_MODE=false`, `EXPO_PUBLIC_CONNECTO_PROVIDER=staging`, the local API URL, and live call provider, HTTP backend and native media bridge values in `apps/mobile/.env`. The two-device helper refuses mock mode and nonlocal API URLs.
- Keep evidence under the ignored `docs/evidence/dev-qa/` directory. Review and redact screenshots before sharing; they must contain only synthetic accounts. Record each scenario's module, API status/response shape, database record ID, caller/host screenshot, and failure trace without tokens or personal data.

## Layers and commands

The owned-Mongo payout accounting suite is `backend/samvad-api/src/modules/payouts/payouts.integration.spec.ts`, selected with `node scripts/qa/run-mongo-integration.mjs <owned-mongod-path> payouts.integration --silent`. It owns five randomly named collections and runs actual transactions and Mongoose hooks. Its 37 cases cover reservations, identical/distinct concurrent requests, overspending, duplicate/concurrent completion, failure/reversal holds, rollback, late reversal/forfeiture, method edits, worker retry/overlap/fairness, known/missing receipt recovery and safe expiry margins. The admin read suite additionally owns a payout collection and exercises fresh/expired/near-expiry retry HTTP responses and successful audit persistence. Typed provider-client tests verify exact reference lookup, ambiguity and malformed responses; unit cases check both job claim budgets. Provider and notification boundaries remain doubled; this is not a real RazorpayX or native UI journey. Mobile parser/activity tests cover reversal rows with the established layout. Exact results are in the batch-ten evidence.

The payout-verification suite `backend/samvad-api/src/modules/payouts/payout-verification.integration.spec.ts` is opt-in through `HOSTS_TEST_MONGODB_URI`, guarded to disposable loopback databases. Run `node scripts/qa/run-mongo-integration.mjs <owned-mongod-path> payout-verification --silent` under the pinned Node runtime. The runner owns and stops its replica set; the suite creates/drops only randomly named collections. It exercises actual persistence and the admin queue's Nest controller/role guard while replacing JWT establishment and the RazorpayX boundary with synthetic test doubles. It verifies concurrency, stale callbacks/reviews, uncertain submission recovery, bounded pagination/projection and invalid/denied requests. It does not certify real JWT login, provider callbacks/signatures, funds or native UI acceptance. Exact final counts are recorded in the readiness batch-eight evidence.

The root `pnpm test` also runs `npm run test:admin:fixture`, which starts and stops its own loopback-only Vite/synthetic-HTTP fixture through `scripts/qa/admin-queues-fixture.test.mjs`. It checks fixture isolation, origin rejection, bounded pages, injected failure/retry and cleanup, without a database, provider or real account. This does not connect to an existing API environment.

For interactive admin queue checks, run `node scripts/qa/admin-queues-fixture.mjs` under the pinned Node version. It prints its owned UI and `/qa/status` URLs. The fixture-only sign-in identities are `qa-ops@example.test` and `qa-super@example.test`; the password field accepts a disposable nonempty test value. These are synthetic strings, not provisioned credentials. Use `/qa/control` to configure one queue read failure or a bounded delay and `/qa/finish` to stop both owned servers. Do not count its in-memory mutation responses as backend/provider, permission or financial acceptance. The harness is never imported into the application or product API. Real MongoDB/admin authorization journeys remain separate.

| Layer             | What it proves                                                                            | Written command                                                                                                       | Important limit                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Mobile Vitest     | Runtime configuration, API parsing, screen states, adapters, haptics and failure behavior | `pnpm --filter @connecto/mobile test`                                                                                 | HTTP stubs are synthetic; no device or server                                   |
| Backend Jest      | Auth, ownership, business rules, billing, KYC, referrals, payouts, role boundaries        | `npm run test:backend`                                                                                                | Most tests use model doubles; opt-in suites need disposable infrastructure      |
| Admin Node tests  | Authenticated API routes, session handling, rendered KYC/calls/ledger states              | `npm run test:admin`                                                                                                  | Server rendering cannot verify clicks, popups or browser permissions            |
| Root aggregate    | All configured suites, including admin submodule                                          | `pnpm test`                                                                                                           | Does not start external services                                                |
| Local API journey | Real read-only HTTP and DB-backed reconciliation after a synthetic call                   | `pnpm test:api:local`                                                                                                 | Opt-in; requires local API, three test tokens, host ID and completed session ID |
| Device preflight  | Two booted devices and live mobile configuration                                          | `node scripts/qa/two-device-evidence.mjs preflight --caller emulator-5554 --host emulator-5556`                       | Does not authenticate or prove API health                                       |
| Screenshot pair   | Same journey step on caller and host                                                      | `node scripts/qa/two-device-evidence.mjs capture --caller emulator-5554 --host emulator-5556 --label voice-connected` | Screenshot only; pair with API and DB evidence                                  |

The backend's opt-in suites use `HOSTS_TEST_MONGODB_URI`, `HOST_PROFILE_TEST_MONGODB_URI`, `SETTLEMENT_TEST_MONGODB_URI`, `FEEDBACK_TEST_MONGODB_URI`, `ADMIN_AUTH_TEST_MONGODB_URI`, and `PRESENCE_TEST_REDIS_URL`. Set them only to disposable loopback services. MongoDB names must contain `test`; feedback requires `feedback_test` or its supported suffixed form. MongoDB URI options are restricted to `replicaSet` and `directConnection`. Redis requires a dedicated nonzero database (1-15), with no query overrides. Malformed URLs are rejected without echoing potential credentials.

### Portable MongoDB test runner

`pnpm typecheck` now checks workspace/mobile sources, the strict admin application, and backend source **and test files**. The component commands are `pnpm typecheck:workspace`, `npm run typecheck:admin`, and `npm run typecheck:backend`. The backend command is `npm --prefix backend/samvad-api run typecheck:tests`. Jest execution and the Nest build do not replace this compiler gate: the build excludes test files and Jest can transpile invalid test fixtures. The initial expanded gate exposed 295 errors; its repaired result must be recorded with the regression run.

`pnpm test:mongo <absolute-mongod-binary> [Jest arguments]` starts an isolated loopback replica set on an ephemeral port, runs backend tests and stops only its own process. The binary must already be installed and approved. The runner uses the backend's installed driver and Jest; it does not load `.env`, change PATH, register Windows services or open firewall rules. It checks the server PID before initializing or shutting down the replica set. Data and logs remain under ignored `.tmp-test-services/`; it does not recursively delete directories. A startup-failure smoke check verifies that a bad binary fails without hanging.

Extra Jest arguments select a focused suite, for example `src/modules/auth --silent`. By default the runner clears inherited Redis test configuration and leaves Redis suites skipped. To include an approved disposable local Redis, inject `PRESENCE_TEST_REDIS_URL` into the local environment and append `--with-redis`. That flag validates loopback addressing and database isolation before starting MongoDB. It does not install or provision Redis.

Admin authentication has real HTTP/JWT/bcrypt boundary tests and opt-in MongoDB transaction tests. Coverage includes login/logout audits, revocation, audit-failure rollback, current-role/deactivation checks, ownership, mobile refresh rotation/replay, and string/BSON identity compatibility. Admin login limiting has HTTP failure/timeout/header tests plus Redis concurrency and expiry cases; Redis cases remain unverified until that service is available.

### OTP admission and retry regressions

OTP admission has HTTP boundary regressions for safe 429/503 responses,
allowance metadata, canonical phone/IP keys, proxy trust, deadlines, malformed
Redis results and no provider work after rejection. Mobile regressions cover
receipt validation, HTTP deadlines, existing-button/countdown behavior, retained
valid OTPs after exchange failure, and stale Firebase SMS/confirmation/token
responses. Six opt-in Redis cases exercise atomic admission across instances,
phone/IP quotas, cooldowns, expiry and corrupt persistent counters. They remain
untested while Redis acceptance is deferred; HTTP doubles do not prove Lua behavior.
Admin-only fixtures override the OTP guard because they neither test nor invoke
mobile OTP; product controllers retain the real guard.

Active auth lifecycle tests also cover cancellation before Firebase send and
identity work, reversed preflight order, blur/unmount, native storage writes,
snapshot clear ordering, retention of a newer login, referral/account publication,
verified startup hydration and static cold-start destination restoration. These
use delayed boundary promises and actual session/snapshot helpers. They do not
claim SMS cancellation, backend rollback, native deep-link acceptance or real
hardware secure-storage fault recovery.

### Mobile sessions and settlement cutoffs

Mobile session policy now has real-Mongo transaction tests and HTTP/JWT checks in
the auth suites. They cover newest-session replacement, concurrency, rollback,
safe metadata, legacy current lookup, ownership/role denial, refresh rejection
and credential reissue without extending expiry. The HTTP fixture replaces only
Firebase verification and Redis admission; those provider boundaries remain
unverified. Call-settlement integration tests revoke Caller/Host sessions,
advance the billing clock five minutes, recover twice, and assert one debit and
one Host earning at the original cutoff. These do not certify remote-device UI,
native media termination. Batch 21 adds database-backed phone-proof replay,
revocation/recreation, lost-response ordering, atomic User/session rollback and
in-flight Caller/Host admission cases, plus mobile screen/API and global
invalidation regressions. These verify application logic with a synthetic Google
boundary, not Firebase or Agora provider acceptance.

### Disposable admin browser journey

For a headless connected smoke check, first run `pnpm build:backend`, then
`pnpm test:mongo <approved-mongod-binary> --admin-browser-smoke` under the pinned
runtime. This separate mode uses the actual compiled backend and real owned
MongoDB/JWT/HTTP. It checks the existing caller-refund/payout fixture journey plus
Super Admin login, empty policy, a committed publication with a lost response,
idempotent replay, a newer revision, restoration, public bootstrap and rejected
post-logout publication. Exactly three policy records and three publication
audits remain in the disposable database. No credential values are printed.

The mode stops itself and closes its owned servers/replica while retaining data
and logs. It cannot be combined with the interactive browser mode, Referrals,
integrity, Redis or Jest selections; invalid combinations fail before service
startup. Headless smoke disables Vite dependency discovery using its installed
supported option, avoiding a canceled background scan at shutdown. Interactive
Vite defaults are preserved. Provider adapters and Redis login limiting remain
explicit fixture boundaries; this does not verify real provider behavior or
render the Admin page. The root QA constructor-contract test independently guards
the manually constructed policy service against missing required dependencies.

After building the backend, append `--admin-browser` to the portable Mongo runner. This mode cannot be combined with Jest selection or Redis opt-in. It starts the actual Vite console and Nest authentication/review controllers against its owned loopback replica set, without reading application `.env` files. The printed UI and QA-control URLs use local ports. Only synthetic Host applications and Operations/Finance identities are created; the dummy login values are defined in the fixture script for this environment only.

The fixture uses real bcrypt login, JWT validation, persisted sessions, application/profile transactions, audits and notification records. Redis login admission, object-store signing/voice/document content and push delivery are explicit test boundaries. Do not present this run as acceptance for those providers. `/qa/control` injects a queue failure or bounded filter delay; `/qa/status` exposes only synthetic request/counter evidence; `/qa/finish` stops the fixture. These routes belong to the standalone QA harness and are never registered in the product API.

Exercise first-page loading, load more, all verification filters, delayed stale responses, failed reads and retry, duplicate review prevention, approval, required rejection reason, document popup, voice playback, account switching, startup restoration and confirmed sign-out. Confirm audit/notification counts and zero live sessions before finishing the harness. Keep screenshots and the boundary report in `docs/evidence/dev-qa/`. This browser journey complements the real-Mongo HTTP suite in `admin-reads.integration.spec.ts`, including paging under new inserts, authorization, projections, metrics failures, legacy owners, rollback and conflicting reviews.

The local API journey requires `QA_API_BASE_URL` (loopback `/api/v1` only), `QA_CALLER_TOKEN`, `QA_HOST_TOKEN`, `QA_ADMIN_TOKEN`, `QA_HOST_ID`, and `QA_COMPLETED_SESSION_ID`. Supply these in the local process environment after the caller submits feedback; never commit or print them. The script is read-only. It is intentionally excluded from `pnpm test` so a normal unit run never connects to a service.

## Module acceptance matrix

The cited tests are **code present**, not a claim that they passed in this change. “Device gate” means the stated acceptance still needs real execution with synthetic accounts.

| Module                          | Automated code present                                                                                                                                                 | Device/API acceptance gate                                                                                                                                                                                       |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth and caller onboarding      | Mobile `samvad/auth-flow`, `features/auth/samvad-auth.api`; backend `auth.service`, `account.service`, `caller-welcome-bonus`, OTP provider                            | New caller, existing caller, expired OTP, token refresh, logout; one 1,500-paise bonus and no second credit                                                                                                      |
| Host onboarding and KYC         | Mobile onboarding/KYC screen tests; backend `hosts.application-status`, `hosts.identity.integration`, `storage`, DigiLocker; admin KYC service and rendered page tests | Upload synthetic document/voice, pending review, approved/rejected states, private signed download, audit and retention; negative access by caller                                                               |
| Discovery and Home              | Mobile `discovery.adapters`, `discovery.hooks`; backend `discovery.service` and role tests                                                                             | Approved online host shown; blocked, offline, unapproved and unsupported-language hosts hidden; empty/error/retry states                                                                                         |
| Wallet and recharge             | Mobile `finance` and `samvad-auth.api`; backend `wallet`, `payments`                                                                                                   | ₹15 bonus, ₹20 and ₹10,000 bounds, sandbox checkout capture, duplicate verification, declined/cancelled payment, immutable ledger reconciliation                                                                 |
| Host presence/dashboard         | Mobile host dashboard flow and existing call adapters; backend `hosts.service`, Redis presence integration                                                             | Host toggles online/offline, incoming call claims busy, disconnect returns correct presence, dashboard reflects DB                                                                                               |
| Live voice call                 | Mobile `voice-call.api`, `voice-call.media`, call screen/interruptions; backend `calls.service`, `calls.gateway`, `call-billing`, settlement integration               | Caller initiates, host accepts, both hear audio, 3-minute welcome-bonus exhaustion ends call, reconnect/reject/timeout, receipt/ledger agree                                                                     |
| Caller Recents and detail       | Mobile `CallerRecentsScreens`, `samvad-auth.api`; backend calls history/ownership tests                                                                                | Empty and populated history, newest-first pagination, own detail only, refresh and API failure/retry, amount equals receipt                                                                                      |
| Feedback and connections        | Mobile `live-feedback.api`, `LiveFeedbackCard`; backend `connections.feedback`, feedback Mongo integration                                                             | Eligible ended call, submit/reopen persisted feedback, duplicate rejection, foreign-session denial, 90-day host rating updates                                                                                   |
| Safety and moderation           | Mobile call safety; backend `safety.service`, admin moderation service; admin API tests                                                                                | Block/unblock/report, caller cannot discover blocked host, moderator sees report, ban audit and account access restriction                                                                                       |
| Referrals and activation bonus  | Mobile referral adapter/model tests; backend `referrals.service`                                                                                                       | Referral attribution, threshold, one activation bonus, commission settlement, user-visible statistics; transaction fault and concurrency tests pending                                                           |
| Host payout                     | Backend `payouts.service`; admin ledger API/render tests                                                                                                               | Verified bank, ₹500 minimum, insufficient settled balance, pending hold, request/ledger reconciliation, failed transfer recovery; owned-Mongo transaction/concurrency suite present; provider acceptance pending |
| Admin operations                | Admin API and rendered KYC/call/ledger tests; backend admin service/role tests                                                                                         | Login, role denial, KYC review, call inspection, campaign, ledger, moderation; browser interaction and live audit verification pending                                                                           |
| Video upgrade and later modules | Existing mobile `video-upgrade` and backend call media DTO tests                                                                                                       | Treat as a separate future integration gate: native two-party media switch, permissions, rejection, billing and recovery; add focused tests at the time of API integration                                       |

## End-to-end run order for a later test turn

1. Confirm isolated services and provider sandbox availability. Record service versions and the exact test database name. Run formatting, targeted type/lint and automated suites; classify each failure before proceeding.
2. Boot both emulators and run the preflight command. Verify the bundled mobile configuration at runtime, API health, Mongo/Redis availability, and admin login. Use synthetic caller and host identities.
3. Onboard caller and host through the app. Check caller wallet and transaction rows for **one** welcome bonus. Submit the host application and review it through the admin console. Check that the private KYC object key is absent from list responses and document access creates an audit row.
4. Bring the approved host online. From caller Home, open discovery detail and initiate voice. Exercise accept, audio permission, connected state, end, receipt and wallet debit. Capture both devices at ringing, connected, and ended states. Repeat with host reject, offline, timeout, network interruption and insufficient balance.
5. Open caller Recents and detail. Submit feedback, reopen it, and verify one database rating and the updated discovery score. Check that a second caller cannot fetch this call or submit feedback for it.
6. Exercise recharge in the provider **test** environment, then the admin ledger. Test boundary amounts and provider failure; compare payment, wallet and ledger IDs. Exercise safety, host referrals and payouts only after their isolated fixtures and provider prerequisites are ready.
7. Run the root aggregate, relevant opt-in integration suites and `pnpm test:api:local`. Preserve the command transcript, status code, redacted response shape, synthetic DB IDs and paired screenshots for each module. Mark anything not executed as **not run**, not passed.

## Remaining automation work and release gates

- Browser interaction coverage for admin review buttons, popup blocked/allowed behavior, login navigation, loading/error states and accessibility needs a browser runner. No new dependency was installed for this change.
- A full two-emulator UI driver and local fixture provisioning/cleanup are not yet automated. The evidence helper handles preflight and paired screenshots only. Device journey completion requires a future run with local services and synthetic accounts.
- Agora media, Firebase phone, Razorpay checkout/webhooks, DigiLocker, push delivery and object storage require provider sandbox or isolated emulators. Unit tests cannot certify those boundaries.
- The payout service's owned-Mongo accounting suite covers financial rollback/concurrency and late processed-payout reversal. Provider/webhook acceptance, complete HTTP/identity and device journeys, notification persistence/delivery, worker throughput and callback-loss recovery remain separate gates. Referral pilot accounting remains deferred; legacy referral tests do not certify that pilot. A unit success assertion alone does not establish atomicity or exactly-once behavior.
- Discovery currently uses the caller's search text as a MongoDB regular expression. Add input bounding/escaping and adversarial-query coverage before treating search as production hardened.
- Payout request validation/reservation, concurrency, reversals, worker retry/receipt recovery and the Host financial admin API have opt-in real-database coverage. Manual reversal recovery is available; automatic callback-loss discovery, global rate/backpressure, legacy operator repair, provider and native acceptance remain gates before certifying the module.
- Future API integrations must add API contract, role/ownership, failure/retry, persistence and device scenarios to this matrix before declaring a module complete.
