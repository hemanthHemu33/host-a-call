# Host payout integration

## Original withdrawal replay and financial reads (2026-11-24)

Batch 132 completes the scoped M12 read/replay engineering review. Existing-key
withdrawal responses require the original raw scalar owner, amount, method,
destination, receipt, status and request identity behind the existing transaction
session fence. No second reservation or provider creation occurs on retry.

Host financial pages validate returned records, dates and the extra cursor marker
before serialization. Admin pages and recovery inspection validate provider IDs,
dispatch counts and ledger references. Weekly income rejects malformed matching
raw records instead of accepting a misleading sum. Invalid records require
reconciliation; no stored balances or historical data are repaired. The existing
Admin null representation of unknown legacy dates/status remains. The bounded
owned profile lookup prevents ambiguous summary selection. Empty/repeated cursors
are invalid. Page execution deadlines are five seconds.

The final focused run passes 446 cases /three suites. The broader run passes
1,470 cases /23 suites, zero failures or skips, retaining all 1,402 previous cases
and adding 68. Types, scoped lint, Nest build, mobile payout clients (ten), Admin
clients (222) and the compiled local HTTP/JWT/database smoke journey pass. The
smoke uses explicit provider doubles and creates zero provider payouts.

Source review preserves reservation arithmetic, payout creation, settlement and
provider recovery. No UI, route, DTO, schema, role or financial-policy changes.
The latest whole-backend gate remains failed from batch 128; Knip still reports
the same 45 findings. Native/provider/Redis, capacity, alerts, controlled rollout
and release acceptance remain. Engineering review completion is not release
certification. See [batch 132 evidence](evidence/dev-qa/readiness-batch132-2026-11-24.md).

## Profile ownership and payout destination integrity (2026-11-24)

Batch 131 reuses the existing bounded ownership reader for verification profiles,
approved identity names, withdrawal preflight/reservation and earnings reads.
Ambiguous BSON/string profiles, array ownership and missing required indexes are
held for review. Single valid BSON and canonical string owners remain supported.
The reader's runtime body is unchanged; its type contract also accepts Host
applications and a transaction-free preflight read.

Verification claims, provider-result writes, allowance accounting, refresh and
Admin resolution/retirement target the exact profile ID and scalar owner. Legacy
retirement preserves raw timestamps and its original evidence rules. Receipt
lookup admits at most two candidates; proof shared across owners or methods is
held. Already-admitted receipt recovery still works after logout.

A shared payout-method check holds duplicate/malformed bank identifiers and
records exceeding the existing two-bank limit. Metadata, verification and
withdrawals reuse it. New reservations require a valid provider destination and
the same profile ID inside their transaction. Masked labels use that current
profile. Monetary arithmetic, provider dispatch, request keys and closure rules
remain. No UI, DTO, endpoint, schema/index DDL, package or lockfile changes.

The broader run passes 1,402 cases in 23 suites, including all 1,319 previous
selected cases and 83 new ones. The corrected focused run passes 405 cases in
six suites. Types, scoped lint, Nest build and local connected smoke pass;
mobile payout clients pass ten cases and Admin clients pass 222. See
[batch 131 evidence](evidence/dev-qa/readiness-batch131-2026-11-24.md).

M12 remains in progress pending final original-payout read/replay integrity
review and acceptance. The latest whole-backend command remains batch 128's
failed gate; Knip retains the same 45 findings. Native/provider/Redis, capacity,
controlled data/index/writer rollout, alerts and release checks remain open.
Approved 24-hour unlinked voice retention is unchanged.

## Bank/UPI verification and Admin review admission (2026-11-24)

Batch 130 supplies the verified session identity to all four existing Host
bank/UPI submit and refresh routes. The service admits the current active Host
and device through the existing account/session fence in a database-only
snapshot/majority transaction. Provider work begins after that admission commits;
it is never replayed by a transaction retry. Internal receipt reconciliation
retains its trusted service paths, so already-submitted verification can recover
after sign-out. Admitted work may finish after a subsequent sign-out, while the
next request must authenticate again.

Admin attach, reset and retirement requests now carry the verified principal.
The existing current Admin/session fence and exact review-attempt audit share
one snapshot/majority admission transaction. Provider lookup and the existing
snapshot-checked resolution/retirement run afterward. Audit failure rolls back
admission and prevents provider access or profile mutation. All seven existing
Admin roles retain their permissions. No provider matching, name check, allowance,
uncertain-result hold, retirement, payout reservation or money rule changes.

The valid-input pre-change HTTP/JWT/database run proves 38 stale-session
admissions and passes 30 controls. The corrected four-suite run passes 275 cases;
the broader 23-suite run passes 1,319 cases, preserving all 1,239 earlier selected
cases and adding 80. Mobile payout clients pass ten cases and Admin clients pass 222. The shared disposable HTTP smoke journey still passes with zero provider
payout creations. Types, scoped lint and Nest build pass. The UI, public URLs,
request bodies and response shapes remain unchanged.

M12 remains in progress pending profile/method integrity and concurrency review.
The latest whole-backend command remains batch 128's failed gate; the selected
passing run does not replace it. Knip retains the same 45 findings. Live/native/
provider/Redis acceptance, capacity, hosting alerts and controlled rollout remain
open. Approved 24-hour unlinked voice retention and linked-recording protection
are preserved. See
[batch 130 evidence](evidence/dev-qa/readiness-batch130-2026-11-24.md).

## Withdrawal and Admin financial-action admission (2026-11-24)

Batch 129 carries the verified session identity through the existing withdrawal,
Admin retry and Admin reconciliation endpoints. A new reservation checks the
current active Host/session inside its writing transaction. Existing-key and
race-recovery replays re-read the original request behind the same session fence;
they cannot return success to a revoked or replaced device. The existing cash
reservation, bank/UPI destination snapshot, request-key conflict and amount rules
remain.

Admin retry and reconciliation reuse the shared current Admin/session fence in
their writing transactions. All seven existing Admin roles retain these
permissions. Role/account/session checks, retry or cooldown and audit share
snapshot reads and majority commit. A winning revocation forces a transaction
retry and denial. Provider reads remain outside retried work. A provider reversal
already admitted may finish accounting after sign-out; the original obligation
is not cancelled and no replacement payout is created.

The focused HTTP/JWT/MongoDB and unit run passes 114 cases, including 34 new
regressions and controls. A corrected valid-input pre-change reproduction proves
ten Host admissions; the first reproduction proves six Admin admissions. An
initial Host fixture used a non-UUID bank ID and was corrected without weakening
the DTO. The connected disposable fixture verifies the recent Caller refund
intake, payout reversal, original payout retry and revoked-session rejection with
zero provider creations. Its opt-in `CONNECTO_ADMIN_FIXTURE_SMOKE=1` mode closes
its API/Vite servers after these assertions; `--admin-browser` continues to own
and stop the disposable MongoDB process. No browser-render acceptance is implied.

Host bank/UPI verification submission/refresh, Admin resolution/retirement and
method/profile concurrency still require the next scoped review. This phase does
not declare M12 complete or release ready. Native/provider/Redis, capacity,
alerts, controlled rollout and reliable full-product quality gates remain.
See [batch 129 evidence](evidence/dev-qa/readiness-batch129-2026-11-24.md).

## Current metadata ownership and session boundary (2026-11-24)

Batch 120 moves the five existing Host bank/UPI metadata operations into
`HostPayoutMethodsService`. The controller supplies the verified session ID;
clients send the same requests to the same URLs. Current account/session/role,
scalar profile ownership, index prerequisites and approval are checked before a
write. An exact profile target and the existing account fence share one
snapshot/majority transaction. Reads use one consistent account/profile snapshot.
Malformed/ambiguous ownership is held for integrity review; no guessed repair or
provider reset occurs.

Bank full-fingerprint retry identity, saved IDs, the two-method limit, masked
responses, pending verification and existing terminal retirement/primary/UPI
payloads remain. Majority durability is now requested at transaction commit with
the shared ten-second client deadline; this supersedes batch 119's per-statement
write-concern timeout. Statement limits are still requested. Cancellation cannot
reverse a server transaction already committed, and an earlier authorized read
may finish with its coherent pre-closure snapshot.

The relevant fifteen-suite run passes 673 tests, including current-session,
legacy owner, rollback, index recovery, accounting, verification, reserved
withdrawal destination, controller and call regressions. No external payout or
real bank validation is exercised. See
[batch 120 evidence](evidence/dev-qa/readiness-batch120-2026-11-24.md). Native/
provider/Redis/capacity, alerts and controlled data/index/writer rollout remain
release gates. Financial/forfeiture and approved voice-retention rules are
unchanged.

## Profile bank-save retry recovery (2026-11-24)

Batch 119 preserves the existing save-pending, verify and withdraw workflow and
UI. The bank-create endpoint still returns masked methods plus its UUID
`createdBankId`. The mobile parser requires that acknowledgement before moving
on, and a failed primary selection retries only the saved ID. Delayed dialogs,
queries and mutation callbacks remain bound to their originating Host session;
no ordinary automatic write retry is added.

The backend atomic insert excludes the existing full account fingerprint and
keeps the approved-Host and two-method conditions. It waits for majority write
acknowledgement, with five-second write-concern/statement bounds. A retry finds
only the current approved Host's exact fingerprint: identical details return the
same saved ID, changed labels return 409, and duplicate legacy fingerprint
matches return a controlled 503 requiring review. Saved primary/verification
state is not reset. Two distinct account numbers sharing their last four digits
remain distinct, and different Hosts remain separate retry scopes.

No new provider call, raw bank storage, schema/index DDL, monetary change or data
repair is introduced. Old methods without a fingerprint cannot be matched safely
from their masked suffix; their reconciliation stays a controlled data-review
item. This retry rule does not establish account ownership through the bank
provider or replace the existing withdrawal/verification gates.

See [batch 119 evidence](evidence/dev-qa/readiness-batch119-2026-11-24.md) for the
original failed concurrency/retry cases, final checks and limitations. Remaining
payout metadata owner/session/index assessment, native/RazorpayX/Redis/capacity,
alerts and controlled rollout requirements remain; this change is not module or
product release approval.

## Durable validation traversal and history search (2026-11-21)

Batch 36 replaces repeated first-page validation selection with durable,
database-leased BANK/UPI cursors with a fixed upper ID per cycle. Bounded indexed
candidate pages advance past
fresh/unsubmitted methods; progress survives a new worker instance. Four profile
indexes support traversal and receipt lookup and are required at production
startup; no live provisioning was performed.

Uncertain-validation history now makes one GET per check and persists an
attempt/fund/start-bound checkpoint. Fixed/catch-up windows continue beyond the
former 2,000-record ceiling without restarting on quota denial. Partial searches
leave methods pending and block Admin reset with 409; existing age/confirmation
and proof gates remain. Public responses, financial rules and screens are unchanged.
Positive receipts survive cursor-only races, while a pinned receipt cannot be
replaced by another ID sharing its old attempt note. Callback lookup applies
correlation before selecting a profile and has a server execution bound.

The [validation recovery runbook](host-payout-validation-recovery.md) covers
fields, leases, indexes, rollout and consistency limits. See
[batch 36 evidence](evidence/dev-qa/readiness-batch36-2026-11-21.md).
Capacity, approved data/index rollout, external alerts, provider/native and
deferred Redis acceptance remain release gates. Earlier traversal/search gap
lists are historical where superseded here.

## Merchant capacity isolation and unsent checks (2026-11-21)

Batch 35 partitions the existing `RAZORPAYX_REQUESTS_PER_MINUTE` budget between
submissions, open payout reads, completed payout reads, bank validation reads and
UPI validation reads. Every outbound HTTP request names its category. A single
atomic MongoDB counter retains the total cap; only admitted requests increment
the total and category counters. Each category admits at most one request per
database second, retaining the five-request total second cap. A category can
wait once for one second before HTTP for a multi-step submission; this never
retries a provider POST. Storage failures fail closed.

The minute cap is divided equally. Database-minute rotation allocates any
remainder, so caps below five do not permanently exclude a category. At the
default cap of sixty, each category has twelve HTTP requests per minute. Unused
shares are not borrowed: this trades peak single-category throughput for
reserved recovery capacity and needs merchant-specific capacity acceptance.
All replicas must use the same cap and this implementation; older workers can
still consume the shared total without respecting category reservations.

Workers stop on pre-HTTP capacity denial. Dispatch retains its retry delay and
does not spend a dispatch attempt. Open/completed recovery restores the previous
check age with an ownership predicate; completed recovery also releases its
claim without replacing its due schedule or prior warning. Bank/UPI checks use
their existing method snapshots to restore the prior check timestamp and cannot
overwrite a concurrent completed verification. Receipt-less withdrawal holds,
account forfeiture, provider idempotency and ledger/notification rules do not
change.

Bank and UPI background loops now run independently, each checking a 45-second
claim budget and sharing the scheduler's local overlap guard. They await both
outcomes before releasing that guard. This is a between-item claim budget;
in-flight provider work can finish later. It is not a global lease or a hard
end-to-end request deadline.

Remaining engineering includes fair traversal within large validation queues
and resumable uncertain-validation history searches. The existing bounded
history search restarts at its first page; a lookup needing more requests than
its category allowance can repeatedly defer. Capacity isolation does not solve
that record-level recovery gap. Provider/native/Redis acceptance, approved
index/data rollout, external alert delivery and release gates remain open.
See [batch 35 evidence](evidence/dev-qa/readiness-batch35-2026-11-21.md).

## Recovery lag status and alert signals (2026-11-21)

Batch 34 adds an Admin-only read-only recovery health endpoint and integrates its
loading/overdue/clear/unavailable states into the existing payout review page.
Ten indexed projected reads return at most eight diagnostic reasons covering
dispatch, open/completed checks, settlement and submitted bank/UPI validation.
The fifteen-minute operations window never changes financial eligibility or
releases receipt-less holds. Four additive indexes require reviewed provisioning;
production startup checks their coverage/visibility without creating them.

The five-minute observer emits checked heartbeats, stalled-work JSON or a fixed
unavailable event through the existing logger. It makes no provider call or
financial write. External routing is an explicit deployment dependency, not a
delivered alert claim. The [monitoring runbook](host-payout-recovery-monitoring.md)
defines every reason, response, index, event and routing handoff. Exact checks and
failure corrections are in [batch 34 evidence](evidence/dev-qa/readiness-batch34-2026-11-21.md).
Queue fairness/capacity, approved data/index rollout, provider/native acceptance
and release gates remain open. Earlier checkpoint gaps are historical where
superseded by this section.

## Receipt ownership and completed recovery review (2026-11-21)

Batch 33 adds a partial unique index on nonempty string `providerPayoutId` values.
One provider receipt cannot belong to two withdrawals, including concurrent
deliveries for different Hosts. Null, missing and empty unconfirmed IDs can
coexist. A native ownership check uses the same partial predicate and explicitly
selects that index with a five-second query limit; the unique constraint remains
the concurrency authority. Conflicts return 409 without raw database details and
roll back the reservation transfer and journal together.

Dispatch, provider lookup and authoritative receipt application also validate
the raw stored withdrawal identity before trusting ORM values. Positive exact
paise, scalar matching Host ownership, method, status, fund ID and saved receipt
identity must agree with the loaded snapshot. Text amounts and malformed IDs are
not converted into financial evidence. Legacy scalar string Host IDs and blank
receipt reference recovery remain supported. Existing HMAC/reference/amount/fund
checks, original withdrawal journal validation, idempotency, account forfeiture
and receipt-less reservation holds remain in force.

Original reversal journals are also read natively through their unique key. The
raw owner/key/type/amount/reference and a literal settled boolean must match;
text money/booleans and array owners/keys cannot authorize restoration. A verified
unchanged completed receipt clears a recorded review warning and schedules the
next daily check in the same transaction, including through the existing manual
provider check, without repeating a journal or notification.

The existing Admin payout review API/table now includes completed payouts whose
backup check recorded `RECEIPT_NOT_FOUND` or `PROVIDER_CHECK_FAILED`. The additive
fields are `recoveryError`, `lastCheckedAt` and `nextCheckAt`. Completed rows are
never eligible for dispatch Retry. Inspect recovery opens the existing Host
finance panel, where the existing audited Check provider flow remains available.
There is no new payment, manual balance override or release action. Old servers
without these optional metadata fields remain readable. The table columns,
navigation and mobile screens keep their existing design.

Review paging remains fifty rows with a 51-row lookahead, ascending ObjectId
cursor, narrow projection and five-second database limit. A new
`status,reconciliationError,_id` index supports the completed-error branch.
Completed-worker review logs now carry a fixed event, withdrawal ID and reason,
only after the owned conditional write succeeds. They do not include bank data,
provider bodies or credentials. Automated lag/alert routing remains separate work.

Production already disables automatic index creation; startup checks now require
all declared payout, Host wallet and Host earning journal indexes, including both
additional indexes. Provision them under an approved rollout before this
build is enabled. Review duplicate, whitespace/malformed and conflicting legacy
receipt IDs first; do not erase receipts, invent balances or drop constraints to
force a rollout. No production data/index operation or automatic data repair was
performed. MongoDB documents the [scope of partial unique constraints](https://www.mongodb.com/docs/manual/core/index-partial/).
Actual local tests, failures fixed, query plans, browser screenshots and remaining
gates are in [batch 33 evidence](evidence/dev-qa/readiness-batch33-2026-11-21.md).

## Wallet integrity and receipt-less holds (2026-11-21)

Batch 32 extends the same stored-wallet integrity rule across Host earnings,
withdrawal reservations, provider completion/failure/reversal, matured earnings,
call income, active referrer commission, dashboard/Admin balances and Host
closure checks. The shared reader uses a native indexed owner lookup with a
two-row bound, a five-second execution limit and a narrow projection. Both BSON
and legacy string owner IDs are supported; duplicate variants, array owners and
foreign/malformed identity fail closed. Financial transfers and credits target
the validated wallet ID inside the existing transaction; closure repeats the
unique-wallet check inside its account transaction.

All five stored counters must exist as nonnegative safe-integer paise:
settled, pending, reserved, withdrawn and lifetime earned. Their aggregate must
remain safe and settled + pending + reserved + withdrawn cannot exceed lifetime
earned. Historical forfeiture can make this total smaller. Each proposed money
change validates the opening and resulting values before writing. Missing fields
are never supplied with ORM defaults, and strings/nulls are never coerced into
balances. Duplicate ownership returns 409; corrupt balances return 503 with
reconciliation guidance. Missing-wallet behavior remains explicit in each API;
Admin can return a genuine absent wallet as null, never an invented zero.

Matured settlement uses the transaction's actually claimed Host and amount,
including validation after the batch snapshot. Invalid Host/referrer data rolls
back call charging, income and journals together, leaving the call recoverable.
Closure revalidates stored balances inside its transaction; missing/corrupt or
concurrently changed earnings cannot bypass the existing confirmation or erase
the account. Valid closure still forfeits all remaining earnings without Admin
approval and waits for calls/settlement/in-progress payouts as previously approved.

The user approved keeping old receipt-less withdrawals **reserved until a
matching provider receipt is available**. A missing exact-reference lookup is
not proof of nonpayment. No expiry, forced release, cancellation or replacement
payment was added. Existing read-only provider checks and workers retain this
hold; a verified matching receipt alone can use the existing status/accounting
path. The review queue now adds `canRetry`, calculated by the backend's existing
bounded retry window and provider-ID rule. Admin shows a hold message instead of
Retry for ineligible or unknown eligibility. Older servers without this additive
field remain readable but offer no retry. The server always rechecks eligibility
when the action arrives, including after a displayed page ages. The established
table layout, mobile screens and navigation remain unchanged.

Owned-Mongo regressions first reproduced duplicate wallets allowing a new
withdrawal and provider completion, then verified both reject without changing
money. Further cases cover corrupt/missing raw counters, overflow, legacy string
owners, transaction rollback, stale earning claims, account closure/concurrent
credits and bounded lookup among 1,500 unrelated wallets. A local browser check
shows held rows without a retry button using a clearly isolated synthetic API;
it is not provider or connected database acceptance. See
[batch 32 evidence](evidence/dev-qa/readiness-batch32-2026-11-21.md).

Before rollout, review and reconcile any legacy duplicate, missing or invalid
wallet counters against immutable journals under an approved data-repair process.
There is no automatic repair/backfill, data rewrite or production inspection in
this change. Do not replace missing financial evidence with zeroes to unblock a
wallet. The unconnected legacy referral activation-bonus method remains M20 work;
it was not enabled or changed here. Receipt identity constraints, actionable
recovery failure/lag visibility, provider/native acceptance, capacity, monitoring
and reviewed index/rollout gates remain open. Earlier checkpoint gap lists are
historical where superseded by this section.

## Completed payout recovery and provider protection (2026-11-21)

Batch 31 adds automatic recovery for a missed reversal callback **after** a payout
was marked completed. Previously only requested, processing and under-review
payouts were scanned; the existing Admin Host Finance check was the only route to
discover a missed completed-payout reversal. Webhooks remain the primary delivery
path. Mobile and Admin layouts, navigation, withdrawal limits and closure policy
are unchanged.

The completed-receipt worker has a separate queue from open payout recovery,
claims at most ten records per invocation (once a minute per worker) and stops
claiming after 45 seconds. A
90-second stored claim/lease and conditional cleanup protect concurrent workers,
restarts and replacement claims. Newly completed payouts are scheduled for a
daily backup check; missing legacy schedules are eligible immediately. Failed
reads or missing receipts retry after five minutes without changing balances.
Successful unchanged receipts defer another day. These are scheduling intervals,
not delivery guarantees under backlog or provider quota exhaustion.

Reads use the saved provider payout ID or exact original reference. Blank legacy
IDs use reference recovery; nonblank conflicting IDs remain rejected. Verified
reversals reuse the existing atomic wallet, immutable reversal ledger and
notification path. The original completed withdrawal debit must match the Host,
amount, type, reference and settled state before any restoration. Missing/corrupt
journals fail closed. A deleted Host gets the existing reversal plus forfeiture
entries without reopening their balance. Duplicate/late completion deliveries do
not repeat money movement. A late UTR fills a missing bank reference without
changing funds, replacing an already saved reference or repeating a notification.

The additive index is
`status,nextReconciliationAt,_id,reconciliationLeaseUntil`. Production startup
checks reviewed payout indexes, including existing unique request identity;
startup never creates, drops or synchronizes them. Provision indexes through an
approved rollout before enabling this build. No production index/data operation
was performed. A disposable Mongo query-plan regression bounds the actual due
read among 1,500 future records; it is not a load or capacity acceptance test.

All RazorpayX HTTP operations now consume one shared Mongo-backed request budget
across API/worker instances. `RAZORPAYX_REQUESTS_PER_MINUTE` defaults to **60**,
accepts safe integers from 1 through 100,000, and must be identical across
instances and below the approved merchant quota. A separate hard ceiling permits
five requests per database-second bucket. The effective limit is the tighter of
these gates. Budget state uses database time and one fixed counter record; an
unavailable/corrupt budget fails before provider HTTP. Payment Gateway keeps its
separate existing counter/configuration; both services reuse the atomic counter
implementation. No secret or provider setting was provisioned here.

The transport rejects redirects, keeps its ten-second deadline through body read,
cancels failed/oversized bodies and limits JSON responses to one megabyte. Shared
bounded reading is reused by the payment client without changing its eight-second
deadline. Payout parsing requires valid IDs, positive exact paise, INR, bounded
reference/UTR and string status. Provider errors never expose raw response bodies.
No transport layer automatically retries a financial POST.

Signed payout callbacks reuse that parser and validate event/status pairing.
Downtime/unrelated events are acknowledged without treating them as payout
receipts. The HMAC gate still runs first, and account-validation events retain
their existing path. A quota/storage rejection explicitly known to happen before
HTTP does not consume a payout dispatch attempt. If a bank/UPI validation was not
sent, its owned submission marker and validation allowance are released atomically
for retry. Real network uncertainty still retains its original attempt and must
be reconciled before another submission.

Owned-Mongo tests cover actual signed Nest HTTP completion, rejected signatures,
invalid currency/status, missed reversal recovery, duplicate/out-of-order delivery,
Host detail/history, rollback, deleted-Host forfeiture, corrupt original journals,
claims, deadlines, paging/index bounds and shared quota enforcement. No real
payout, account validation charge or production record was used. Exact final
results and remaining work are in
[batch 31 evidence](evidence/dev-qa/readiness-batch31-2026-11-21.md).

The provider documents [processed-to-reversed transitions and webhook-first
delivery](https://github.com/razorpay/markdown-docs/blob/master/x/payouts/best-practices.md)
and [signed payout event payloads](https://github.com/razorpay/markdown-docs/blob/master/webhooks/payouts.md).
The backup recovery schedule is our operational safeguard, not a provider SLA.
Merchant throughput, backlog monitoring/alert routing, real provider/native
acceptance, reviewed rollout and the remaining financial integrity/operator gaps
still require completion before release readiness. Earlier sections are historical
checkpoints; their statements that automatic completed reversal recovery or a
global provider budget are absent are superseded by this section.

## Legacy verification recovery follow-up (2026-11-20)

Admin payout-method review now includes submitted validations with a missing, malformed, epoch or future start time. Unknown timestamps are shown as Unknown instead of being presented as genuine dates. Unsubmitted pending methods still do not consume review pages. The existing 50-Host keyset/150-method page bounds and five-second queries remain; the internal bank fingerprint is selected only to compute eligibility and is never returned.

The existing resolve endpoint adds `retire: true` with `confirmedRetirement: true` and meaningful trimmed review notes. Exactly one of attach, reset or retire may be selected. Retirement is limited to in-progress legacy methods lacking a fund ID, a usable start time or, for banks, a stored account fingerprint. Healthy recoverable metadata must use attach/reset; newly saved unsubmitted methods and terminal methods cannot be retired through this action. Reset requires a known positive non-future timestamp at least one hour old. It no longer treats an unknown timestamp as 1970.

Retirement sets the existing `VERIFICATION_FAILED` state, clears verified eligibility and records `PAYOUT_METHOD_RETIRED` evidence in the same retryable Mongo transaction. The archive contains the actor, reason, method/type, prior status and existing contact/fund/validation/attempt/submission/start references, without bank numbers, holder names or fingerprints. A failed audit rolls back the state change. Raw legacy date values are matched exactly using the collection update API so Mongoose cannot coerce away the evidence being compared. The write remains scoped to the approved Host and full method/attempt snapshot. Concurrent retirement creates one terminal archive, and older provider reads/webhooks cannot restore eligibility.

The action does not call the provider, mark an unverified method verified, create/cancel a payout, release a reservation or reset validation allowances. Existing withdrawals retain their saved destination. The Host uses the existing bank removal/re-add or corrected UPI workflow, then explicitly starts normal provider verification. A later validation can incur the existing provider validation charge; retirement itself makes no provider request. The operator never attaches an arbitrary fund account to incomplete legacy identity data.

The existing admin review form keeps its layout and attach/reset controls, adds an explicit retirement confirmation and displays the resulting failed-state guidance. Previously disabled missing-fund rows can now be reviewed. Requests use cancellation/deadlines/no-cache and validate the returned resolution; unmount or account change cannot publish a stale success. Mobile screens, navigation and the established Host flow did not change.

The new owned-Mongo cases cover both method types through retirement, archival, correction and explicit re-verification with provider doubles. A local browser run used real Nest JWT/admin sessions and database records: Finance confirmed retirement, reload preserved it, sign-out revoked the session, and Operations saw the empty review queue without the previous action notice. The existing queued payout and all balances/ledger counts were unchanged; provider reads and creations were both zero. Screenshots were displayed inline, with no exported file artifact. Full results and remaining gates are in `docs/evidence/dev-qa/readiness-batch12-2026-11-20.md`. These checks do not certify real provider or native acceptance.

## Host financial administration follow-up (2026-11-20)

The existing admin Payout review page now includes a Host-ID lookup for stored balances, the complete paginated Host earnings ledger and withdrawal history. It retains the Caller Wallet & Ledger page and existing payout/method review controls. The new fields use the existing admin styles; no mobile screen or flow changed. Missing wallets and historical timestamps are explicitly absent rather than invented zero balances or current dates. Legacy blank provider IDs appear as unconfirmed. Invalid balances and duplicate BSON/string wallets fail for reconciliation.

All four `/admin/host-finance/:hostId` endpoints require the current authenticated ADMIN role. Existing policy permits every staff role to use financial administration. Ledger and withdrawal reads accept bounded filters and stable `_id` cursors, return at most 50 records, use five-second Mongo query limits and select public financial fields only. Responses are private/no-store. The admin client validates returned Host ownership, money, dates, states and cursors before rendering. Existing cancellable cursor resources handle refresh, stale reads, pagination and error recovery.

**Check provider** first matches the requested Host and withdrawal, then commits a thirty-second database claim together with `PAYOUT_RECONCILIATION_REQUESTED` audit evidence. Audit failure rolls back the claim and prevents provider access. Concurrent or recently checked rows return 429. The action uses the existing exact-reference/provider-ID GET and authoritative payout accounting; it never creates another provider payout. Matching processed-to-reversed evidence restores funds with the existing immutable reversal ledger transition, including its closed-account forfeiture policy. A missing receipt leaves the existing status/reservation unchanged and explicitly returns `receiptFound: false`. Mismatch, provider failure and database failure do not authorize releasing funds. The UI refreshes stored records after success or uncertain failure and rejects responses belonging to an old admin session.

The owned-Mongo HTTP suite and admin client/render tests cover these boundaries. A local Chrome journey used actual Nest controllers, JWT/admin sessions and Mongo records with simulated provider receipts: 54 ledger entries and 53 withdrawals paged successfully, filters applied, one missed reversal restored ₹500 and appended one ledger entry, and provider failure preserved the remaining ₹500 reservation. Provider creation calls remained zero. Browser control failed during a subsequent retry; read-failure recovery, cooldown presentation and account switching were not completed in that browser run. The final post-error refresh and blank-ID follow-up were not visually rechecked. Screenshots were displayed inline by the browser tool; an exported screenshot file is not available. Exact commands, failures and final results are recorded in `docs/evidence/dev-qa/readiness-batch11-2026-11-20.md`.

This supplies a manual recovery entry point for a missed completed-payout reversal, not automatic discovery of every missed callback. Legacy validation repair, explicit operator resolution of old receipt-less reservations, global provider quotas/backpressure, query-plan/capacity checks, provider/native acceptance and the product quality backlog remain. No real provider request, payment, production record, migration, package install or Git publication was performed.

## Worker retry and receipt recovery follow-up (2026-11-20)

Dispatch retains a failed request's existing two-minute claim instead of clearing it and immediately retrying the same row. A stale worker cannot clear a newer claim. Each payout receives at most ten dispatch claims before review, and the final claim must age out before escalation. Known provider IDs are fetched, not submitted again; an unknown provider status keeps the reservation and enters `UNDER_REVIEW`. Dispatch and reconciliation each stop claiming work after 100 rows or 45 seconds. Claims/backlog writes have a five-second database execution bound. The installed scheduler prevents the same job overlapping within one process; Mongo claims coordinate instances. In-flight provider/transaction work can finish after the claim budget, and this is not a global provider-rate or capacity guarantee.

[Razorpay idempotency keys](https://d6xcmfyh68wv8.cloudfront.net/docs/api/x/payout-idempotency/) have a finite seven-day lifetime. Creation retries now use request creation time as a conservative upper bound, reserving one minute for request time/clock skew. Older, missing-date or future-date requests cannot issue another payout POST. They enter review and use the provider's [reference-filtered payout lookup](https://d6xcmfyh68wv8.cloudfront.net/docs/api/x/payouts/) instead. A matching receipt is applied through the existing amount/destination/reference/ID checks; absent, ambiguous or malformed results retain the reservation. An absent receipt does not authorize resubmission outside that window.

Admin retry enforces the same age boundary and supports legacy blank/null provider IDs. It returns 409 with an actionable reconciliation message for unsafe requests, without changing status or writing a successful retry audit. Safe retries retain the original request key/body and remain transactionally audited. No screen layout or route shape changed.

Open reconciliation now covers previously attempted `REQUESTED` rows and review rows without response IDs, even when new payout submissions are disabled. It looks up one exact reference within the configured source account, requests at most two results and fails closed on multiple or mismatched receipts. Neither reference lookup nor missing-response recovery calls payout creation. Credentials remain required for reads. Completed payouts are still excluded from the automatic open-payout job; a missed later reversal callback requires separate recovery/operations work.

Twenty-two additional regressions cover database dispatch/recovery races, expiry/margin and admin HTTP/audit boundaries, provider lookup contracts and both job budgets. Final results and outstanding work are in `docs/evidence/dev-qa/readiness-batch10-2026-11-20.md`. No real provider account or payment was used. The remaining Host financial admin view, legacy verification repair, callback-loss recovery and global throughput/index/provider acceptance gates still prevent a release-ready claim.

## Withdrawal accounting follow-up (2026-11-20)

Withdrawal reservation, provider-status accounting and earnings settlement now use a database-only transaction helper backed by the installed MongoDB driver's `withTransaction` retry handling, with a ten-second transaction timeout. Provider calls remain outside transactions. This helper is opt-in: other modules keep their existing transaction behavior. Duplicate request keys retain their original amount/destination, concurrent affordable withdrawals can succeed, overspending cannot consume pending earnings, and payout/ledger/notification failures roll back the financial transition.

[Razorpay's payout lifecycle](https://github.com/razorpay/markdown-docs/blob/master/x/payouts/states-life-cycle.md) allows a processed payout to reverse later. The service now handles that transition instead of ignoring it as an immutable completion. It preserves the original withdrawal debit, appends one positive `WITHDRAWAL_REVERSAL` ledger row, decreases net withdrawn money and restores available funds. The existing public payout status becomes `FAILED`; a late duplicate processed/reversed event cannot withdraw or credit it again. The original processing timestamp/reference remain in financial storage; the existing failed-detail projection hides a completed-only reference. Provider fees/taxes are not Host earnings and are not credited by this transition.

A late reversal for an explicitly deleted Host records the compensating credit and an equal `ACCOUNT_CLOSURE_FORFEITURE` ledger adjustment, leaves spendable funds at zero and does not create a new notification. This applies the approved no-release/forfeit policy; it does not reopen the account. A missing profile or inconsistent withdrawal total fails for reconciliation rather than inventing an account state.

The mobile activity parser accepts the new ledger type and labels it **Withdrawal reversal** in the existing row. Withdrawals includes debit/reversal entries; Earnings, weekly totals and Host dashboard earned totals include only actual income types. There is no screen redesign, new navigation or payout-limit change. Deploy compatible backend and mobile contracts together: older clients do not recognize the new ledger type. The admin wallet ledger currently covers caller transactions; an operational Host earning/reversal ledger view remains product work.

Bank removal and UPI replacement retain methods with active/uncertain verification, including pending submissions whose provider response ID is missing. The database write enforces this rule atomically. Terminal verified/failed methods can be changed; saved payout requests retain their original destination. A submission marker is exposed through the existing `verificationSubmitted` booleans so the app offers status refresh. Short UPI local parts are masked in the stored payout snapshot.

`payouts.integration.spec.ts` covers these accounting and method-edit behaviors using owned MongoDB and actual Mongoose models, with provider/notification boundaries doubled. The notification failure case proves rollback when that boundary rejects; it does not certify persisted notification delivery or provider/webhook acceptance. Exact results are recorded in `docs/evidence/dev-qa/readiness-batch9-2026-11-20.md`.

Next engineering gates include legacy missing-fund verification recovery, worker dispatch/backpressure and unknown-status handling, recovery for a missed reversal webhook, broader Host financial administration and capacity/index validation. Completed payouts are not automatically polled by the existing open-payout reconciliation job, so callback/reconciliation operations remain a release dependency. None of those gates is implied complete by the local transaction suite.

## Verification integrity follow-up (2026-11-20)

The backend binds method verification writes to the approved Host, method, current status, fund account, validation ID, attempt and submission/start timestamps. A delayed admin reset, poll or validation callback cannot overwrite a newer attempt. Bank review uses bank metadata only. An initial contact/fund-account request retains its `VERIFYING` lock for fifteen minutes; an unknown start remains blocked for manual review. Each provider phase checks persistence ownership before proceeding to a paid validation. Submission markers also prevent an uncertain pending request from being submitted again. Provider responses with a different nonempty attempt ID, or an admin lookup returning a different validation ID, are rejected.

The existing thirty-second provider-read cooldown is claimed atomically in MongoDB before reading the provider and records failures as well as successes. This suppresses concurrent reads during that window across processes. A provider read lasting longer than the window can overlap another read; the checked timestamp and method snapshot prevent an older result from replacing a newer claimant's result. This is not an indefinite distributed lease or a capacity guarantee.

Null, missing, whitespace and array validation IDs do not qualify as provider evidence for pending review/worker queries. A recorded submission marker does qualify even if its response ID is missing. Stale uncertain pending submissions remain visible after one hour. Unknown-start `VERIFYING` banks are now visible like UPI methods. The admin queue still pages fifty Hosts, with up to 150 public method rows, and does not return bank numbers/fingerprints. Empty, repeated or malformed cursors return 400. Queue/worker reads have a five-second database execution bound and limited projections. Workers exclude unapproved Hosts; final writes cannot restore verification on a suspended profile.

Focused regression coverage uses actual Mongoose models, disposable loopback MongoDB, the real admin controller/role guard and synthetic provider boundaries. It covers delayed resets/webhooks, new claims, provider-read concurrency/failure, method isolation, queue bounds, role denial, malformed cursors and time cutoffs. No provider call, real verification fee or payout is made. See `docs/evidence/dev-qa/readiness-batch8-2026-11-20.md` for exact final results and limitations.

Legacy `VERIFYING` records with neither a known start nor a saved fund account still require a designed recovery workflow: the current admin form disables review without a fund ID, and automatic reset would assume facts the record cannot prove. Provider acceptance, payout-reservation/reversal transaction tests, worker backpressure and controlled index/capacity validation remain separate gates. This change does not make the whole payout module release ready.

## Admin queue reliability (2026-11-20)

The existing payout and method-review tables use guarded cursor reads with request cancellation, 15-second deadlines, no-store, response validation and stale-session protection. Refresh supersedes older pages, duplicate Load more calls are suppressed and later-page failures retain loaded records for retry. Empty, loading and unavailable states are distinct. Retry and verification resolution prevent overlapping submissions; original provider idempotency and confirmation decisions are unchanged.

Payout pages accept at most 50 rows. Verification pages are bounded by 50 Host profiles, so the client permits up to 150 method rows (two banks and one UPI per Host), keyed by Host and method together. Numeric money/attempt fields, method types, status fields, cursors and nullable provider/date fields are checked before display. These are admin-only projections; the mobile privacy contract is unchanged. No database model, provider behavior or server endpoint changed in this batch.

Current evidence is in `docs/evidence/dev-qa/readiness-batch7-2026-11-20.md`. The local browser DOM check loaded 63 unique synthetic payouts and 60 unique synthetic methods, including failure/retry. The provider-action dialog and screenshot checks did not complete; this is not RazorpayX, database-backed or visual acceptance.

## Scope and flow

Approved Hosts save up to two bank methods and one UPI ID in the existing Profile screens. A bank number is retained only as its last four digits plus a server-keyed HMAC fingerprint; the full number must be re-entered for verification. A bank method, including a verified method, can be retired unless verification is active or uncertain. UPI replacement follows the same protection; saving the same ID preserves its verification state. The remaining bank becomes primary. Existing payout requests retain their fund-account snapshot and continue processing. Methods saved before fingerprint support must be removed and re-added after their verification state is safe to edit.

Verification creates a RazorpayX contact and fund account, then checks the provider validation result against the approved Host KYC legal name. Each validation submission records a durable attempt ID before the provider call and sends that ID as a provider note. If the response is lost, the method remains `VERIFYING`; the backend reconciles it against provider validation history rather than submitting a second paid request. Signed validation webhooks and the minute-based reconciliation job also refresh pending results. Only a completed validation with an active account and exact normalized legal-name match becomes `VERIFIED`. Pending, failed, or unavailable validation cannot receive withdrawals. The Host can refresh an in-progress validation from Profile. The API returns no provider IDs, full bank numbers, or secret keys to the mobile app.

The backend allows at most ten new bank or UPI validation submissions per Host in each 24-hour window starting with the first attempt, and returns HTTP 429 before another provider validation call. Manual status refreshes are served from the recent result for 30 seconds to avoid provider-read floods.

The Withdrawal screen submits ₹500–₹10,000 in paise against a verified saved method. A client UUID is saved per Host before the network call, so an app restart reuses the same request instead of creating a duplicate. The backend reserves settled earnings in a MongoDB transaction before creating a payout. A bounded worker sends the payout to RazorpayX with the same provider idempotency key on retries. Signed webhooks and reconciliation fetches update the payout and wallet exactly once. Failed or reversed payouts release the reservation; processed payouts record a withdrawal ledger entry. The Host sees account-scoped, paginated history. Admins can view a paginated exception queue and retry an unresolved dispatch using its original key; a provider payout already known to RazorpayX is reconciled instead of retried.

The withdrawal detail screen opens from history or a payout notification. It reads the current status, method type, request and processing times, and completed payout reference from an owned, no-store API response. Bank numbers and provider account or payout IDs are never returned.

The Withdrawal screen reviews the exact amount and verified destination before submitting. No request or local retry intent is created when the Host opens or cancels the review sheet. Confirming saves the Host-scoped idempotency key before the API call. If the outcome is uncertain, Retry reuses that saved amount, method, and key without another review; it cannot create a second payout. A confirmed request shows a submitted state with a direct status link instead of leaving the submit button active.

## Routes

| Method        | Path                                                                                     | Access                                                           |
| ------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `GET`, `POST` | `/api/v1/hosts/profile/payout-methods`                                                   | Approved Host for write                                          |
| `PATCH`       | `/api/v1/hosts/profile/payout-methods/:id/primary`                                       | Approved Host                                                    |
| `DELETE`      | `/api/v1/hosts/profile/payout-methods/:id`                                               | Approved Host; any bank not actively verifying                   |
| `PATCH`       | `/api/v1/hosts/profile/upi`                                                              | Approved Host                                                    |
| `POST`        | `/api/v1/hosts/profile/payout-methods/:id/verify`                                        | Approved Host; full bank number required                         |
| `POST`        | `/api/v1/hosts/profile/payout-methods/:id/refresh-verification`                          | Approved Host                                                    |
| `POST`        | `/api/v1/hosts/profile/upi/verify`, `/api/v1/hosts/profile/upi/refresh-verification`     | Approved Host                                                    |
| `GET`         | `/api/v1/hosts/earnings`, `/api/v1/hosts/earnings/activity`, `/api/v1/hosts/withdrawals` | Host                                                             |
| `GET`         | `/api/v1/hosts/withdrawals/:payoutId`                                                    | Host; owned withdrawal only, private no-store                    |
| `POST`        | `/api/v1/hosts/withdrawals`                                                              | Approved Host, verified method                                   |
| `POST`        | `/api/v1/payouts/webhook`                                                                | RazorpayX payout and validation events, signed raw body          |
| `GET`         | `/api/v1/admin/payouts/review`                                                           | Admin                                                            |
| `POST`        | `/api/v1/admin/payouts/:id/retry`                                                        | Admin, audited                                                   |
| `GET`         | `/api/v1/admin/payout-verifications/review`                                              | Admin; stale validation queue                                    |
| `POST`        | `/api/v1/admin/payout-verifications/:hostId/:methodId/resolve`                           | Admin; attach provider validation or reset after review, audited |

## Configuration and release conditions

The backend requires `PAYOUT_ACCOUNT_FINGERPRINT_KEY` (at least 32 characters) before saving a bank method. Provision it through the approved secret store and keep it stable; changing it invalidates existing method fingerprints. RazorpayX uses `RAZORPAYX_KEY_ID`, `RAZORPAYX_KEY_SECRET`, `RAZORPAYX_SOURCE_ACCOUNT`, and `RAZORPAYX_WEBHOOK_SECRET`. `RAZORPAYX_ACCOUNT_VALIDATION_ENABLED=1` and `RAZORPAYX_PAYOUTS_ENABLED=1` are separate gates for **new submissions**. Neither is enabled by this code change. Keep provider credentials and the webhook secret available while existing validations or payouts are in flight: signed callbacks and status reconciliation continue even after new submissions are disabled. Verify provider account activation, callback subscription, payout account funding, webhook delivery, and the legal/compliance payout policy before enabling live funds. Do not reuse caller checkout credentials as an implicit RazorpayX authorization.

RazorpayX does not support Fund Account Validation in test mode. With sandbox keys, verification stays unavailable and the app cannot truthfully mark bank or UPI methods verified. Local/unit tests can exercise state transitions with isolated provider test doubles, but they do not prove a live provider validation or money movement. An approved live-mode validation and payout acceptance run remains necessary before a production launch. Existing methods saved without a fingerprint must be removed and re-added after the fingerprint key is configured.

## Operational behavior

Payouts with uncertain dispatch outcomes retain their reserved balance and use the original idempotency key only inside the conservative retry window. A response containing a provider payout ID is reconciled by fetch; a missing ID can be recovered by exact reference. Ten unsuccessful dispatch claims move a payout to admin review after the final claim expires. Admin creation retry requires no stored provider ID and a safe request age. Older requests stay reserved for reconciliation. Provider `pending` and unknown states remain under review. API responses mask bank details and paginate Host/admin histories.

Validation attempts with no saved provider ID are matched by the attempt note and fund-account ID when the provider list is available. Methods still `VERIFYING` after 15 minutes (or with an unknown start), or pending with a provider ID/submission marker after one hour, appear in the admin review queue. An admin may attach an exact provider validation ID after checking its fund account and identity result, or reset after at least one hour if provider history confirms no attempt. A reset requires an explicit confirmation and recorded reason. Legacy attempts without an attempt note require manual provider inspection. A reset never marks a method verified; the Host must submit a new validation.

Earnings settlement runs each minute, pages eligible transactions, and claims each one atomically before moving funds. Payout dispatch and reconciliation also run each minute. The workers log warnings when their bounded run budget or reconciliation batch is full; connect those warnings to the operations alert channel and monitor oldest eligible transaction, request, and validation ages. Multiple API instances may run the jobs concurrently; transaction claims and provider payout idempotency protect balances.

Host Earnings Activity reads the existing immutable ledger in pages of at most 50, ordered by MongoDB ID. The `hostId, _id` compound index supports account-scoped paging; ensure that index is present before serving high-volume traffic. The activity API does not initiate payouts or alter balances. Its Withdrawals filter shows completed ledger debits; requests still in progress appear in the separate withdrawal history.
