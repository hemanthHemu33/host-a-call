# Admin referral exception investigation

Batch 91 adds a separate gated approval action and per-reward revisions. See the
[approval guide](referrals-admin-approval.md). This guide describes investigation
GET behavior; normal readiness is still closed and no decision is enabled in
the running product.

Batch 92 adds a separate operational summary above the investigation panel and
refreshes it after a confirmed approval. See the
[summary/operator guide](referrals-admin-summary.md). It distinguishes saved
case/reward counters from loaded exception pages and bounded work samples.
Summary GET performs no initialization, approval or financial reconciliation.

Batch 90 adds investigation reads beneath the existing Admin Referrals campaign
screen. It uses the existing table, card, button and paging design. Mobile screens,
navigation and financial rules are unchanged. This is saved evidence inspection;
it does not approve a reward, resolve a recovery, release a reservation or enable
the pilot.

## API and authority

| Endpoint                    | Contract                                                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET /admin/referrals/review | Optional status ALL, HELD, RECOVERY or PROCESSING; optional native case-id cursor. At most 20 cases, descending id, next cursor and observed unproven source references. |
| GET /admin/referrals/:id    | Saved case, terms, qualification, both beneficiary reward states, verified paid ledger references, retained recovery and processing timestamps. No query assertions.     |

Both routes require a current saved Admin account and session through the existing
JWT and role guards. All seven current Admin roles can investigate. Caller,
unsigned and revoked sessions cannot. Unknown input, operator objects and invalid
ids are rejected. Responses use private, no-store caching. These GET routes
accept no client amount/account assertions and do not change money. The separate
gated approval route does not enable general rejection or recovery decisions.

Only case and campaign ids, masked account suffixes, stored terms, safe enums,
counts and relevant dates are returned. Names, phone numbers, full account ids,
provider ids and private source/recovery reason text are excluded. Paid ledger
references must pass the same reward, attribution, exact receipt and wallet-owner
proof used for Caller history. Caller responses retain their existing narrower
owner projection; the shared internal proof does not expose the other beneficiary.

## Evidence and failure behavior

Queue observations are NOT_CHECKED or UNPROVEN. Detail is CONSISTENT only when
the saved attribution, paired rewards, liability conservation, qualification,
recovery and ledger evidence pass validation. This is internal consistency of a
saved observation, not a fresh eligibility determination or financial approval.
Unverified amounts are null and display as Unverified, rather than invented zero.

A typed internal evidence error allows corrupt records to remain investigable.
Database operations stay outside that conversion: a database read failure fails
the request instead of returning a successful empty or unproven result. Missing
detail returns 404. Queue selection reports orphaned or malformed references;
an empty page with those warnings is not a clean queue. Sparse pages can continue
with an advancing source cursor. The UI shows those warnings, retained stale rows
after a failed refresh, retry controls, loading and genuine API empty states.
The existing cursor store handles cancellation, duplicate loads, stale selections
and stopped views. Admin session changes invalidate in-flight responses.

Reads execute in snapshot transactions with bounded queries and five-second
database execution limits. The ALL view merges and deduplicates bounded held,
recovery and processing lanes. It does not scan every healthy attribution or
calculate global financial totals. Corrupt excess reward rows are bounded and
keep a case unproven; they cannot inflate an unbounded response. Cases containing
multiple exception types appear once and remain selectable in each relevant
filter. Loaded counts are explicitly local to the current loaded pages.

## Required index rollout

These additional schema indexes must be reviewed and provisioned before deploying
this code to production. This task performs no production DDL or migration.

| Collection                   | Index name                          | Ordered keys                                               |
| ---------------------------- | ----------------------------------- | ---------------------------------------------------------- |
| Caller referral rewards      | caller_referral_reward_review_queue | status ascending, attributionId descending, role ascending |
| Caller referral attributions | caller_referral_recovery_queue      | recoveryReview.status ascending, _id descending            |
| Caller referral attributions | caller_referral_failure_queue       | processLastError ascending, _id descending                 |

All three are ordinary nonunique, visible indexes without partial filters or
sparse behavior, with
simple collation. Production startup verifies exact metadata without calling
model initialization or creating an index. Missing or incompatible metadata
prevents startup. Development/tests use normal model initialization. Existing
reward identity, ledger and owner indexes remain required. Do not discard or
rewrite old records to make index rollout succeed. An index rollback must account
for older deployed readers before removing any index; keep the readiness gate
closed throughout controlled rollout and recovery.

## Verification and remaining work

The backend regression fixture exercises actual loopback MongoDB transactions,
HTTP, JWT and saved Admin sessions; it creates disposable registrations, captured
funding, settled cash calls and reward/reversal evidence. Test-only readiness spies
do not create an HTTP or environment bypass. Tests cover every Admin role, mixed
held/recovery cases, wallet-capacity holds, corrupted data, orphaned references,
malformed input and index metadata. A 25-case paging test includes 1,500 unrelated
records and checks a bounded index-backed execution plan. That is query evidence,
not a million-user throughput claim.

Admin contract/component/store tests cover validation, masked rendering, loading,
failure, paging, cancellation and session replacement. The separate connected
acceptance exercises the actual Admin client, JWT, HTTP and MongoDB plus server
rendering. Its saved promise is explicitly a synthetic fixture; real source and
reward writers are exercised in the backend suite. Neither test is a physical
device or interactive browser screenshot run. Exact commands, failures and final
results are recorded in [batch 90 evidence](evidence/dev-qa/readiness-batch90-2026-11-23.md).

The gated approval implementation now reuses fresh eligibility, account/session,
budget and receipt checks with an atomic idempotent audit. Remaining engineering
includes rejection state and reservation/cap effects and safe paid-recovery
handling, alongside the remaining reconciliation and rollout requirements.
The unpaid rejection rule and consumed promotional-credit recovery policy need
answers before their dependent writes. Investigation reads do not choose either
policy. Actual historical snapshot/promise review and guarded reconciliation,
campaign dates/public domain, supported clients, controlled indexes/work rollout
and representative workload, alert, Redis, provider and device acceptance remain.
The Caller processing prerequisite stays hard closed. Host referrals remain
disabled at the approved ₹100 budget, preserving the ₹100 plus ₹100 promise.
M20 and the whole product are not release ready.
