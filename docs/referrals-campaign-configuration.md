# Referrals campaign configuration and rollout

Status: disabled M20 foundation, readiness batches 75–87, 2026-11-23. This guide does
not approve a deployment, index operation, budget, reward or pilot activation.
The existing Admin Referrals page connects saved terms/history and pause controls.
Its design and the existing mobile screens are preserved. Batch 79 adds an
explicit reviewed policy version. Internal Caller accounting, scheduling and
source-event processing now exist behind a closed prerequisite; pilot activation
and public reward workflows remain unavailable.

## Explicit backend configuration

`REFERRAL_PILOT_DRAFTS_JSON` is optional backend-only configuration, not a secret
and not an Expo/Vite public environment variable. Unset, empty string or an empty
JSON array provisions nothing. Existing saved campaigns remain readable. There
are no invented budgets, referral caps or date defaults. The user clarified a
₹250 total Caller budget (`totalBudgetPaise: 25000`) and a cap of 100 rewarded
referrals per referrer for each track. These planning values have not been
configured or activated. The Host budget is ₹100, below the ₹200 needed for one
full pair. The user explicitly chose to keep Host referrals disabled: do not
include a Host entry in pilot configuration. Effective dates are unset. Caller full-pair liability is
₹30, so ₹250 permits eight full pairs with ₹10 left; the global budget binds
before the per-referrer cap of 100.

The user confirmed holding a reward before it takes an account's cumulative
referral rewards above ₹250 within its campaign across versions. This is a review
threshold, not extra budget. Batch 79 persists its exact semantics in explicit
`referral-pilot-v2` definitions and displays them in Admin. The gated issuer now
snapshots and enforces this rule atomically. Admin exception decisions and the
remaining rollout and acceptance work still prevent activation.

Supply only reviewed JSON after approving every operating value. The legacy
six-field format below still reconstructs exactly `referral-pilot-v1` for existing
configuration/replay compatibility. It does not invent a missing review rule.
For new reviewed terms, include the same six fields plus exactly
`"policyVersion": "referral-pilot-v2"`. No other configuration fields are accepted.

| Field                     | Validation                                                                                                           |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `track`                   | `CALLER` or `HOST`. One shared campaign root per track.                                                              |
| `version`                 | Positive safe integer; start at one, then contiguous versions.                                                       |
| `totalBudgetPaise`        | Positive safe integer INR paise; minimum 3,000 for Caller or 20,000 for Host, covering one full reward pair.         |
| `maxReferralsPerReferrer` | Positive safe integer; its full pair liability must remain within safe integer arithmetic. Not an unlimited default. |
| `startsAt`                | Canonical UTC ISO timestamp with milliseconds, such as the format `YYYY-MM-DDTHH:mm:ss.sssZ`.                        |
| `endsAt`                  | Same format and strictly after `startsAt`.                                                                           |

The array is limited to 20 entries and 32 KiB UTF-8, with no duplicate track/version.
Malformed JSON, unknown fields, strings instead of numeric amounts, unsafe
integers, invalid dates and insufficient pair budgets refuse startup. This guide
intentionally supplies no runnable campaign with unresolved business values.

The server supplies fixed qualification/reward terms from the
[approved plan](referrals-integration-plan.md). Configuration does not accept
arbitrary rewards or review overrides, even when the asserted value matches the
approved rule. Policy v2 adds these immutable fields to its saved definition:

| Field                             | Fixed value and meaning                                                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `beneficiaryReviewThresholdPaise` | `25000`: ₹250 in that beneficiary's cumulative campaign referral rewards. Applies separately to invited and referring accounts. |
| `beneficiaryReviewScope`          | `CAMPAIGN_ALL_VERSIONS`: the same campaign root across all operating versions, not a fresh allowance per version.               |
| `beneficiaryReviewComparison`     | `GREATER_THAN`: hold the reward that would exceed the threshold; equality itself does not trigger review.                       |

The threshold is not an increased campaign budget, automatic rejection, forfeiture
or permission to issue a reward. It does not include welcome credit or unrelated
earnings. The internal accounting engine serializes each beneficiary's cumulative
decision and preserves these terms on attribution before issuing. It does not
approve an exception or clear an existing review automatically.
Malformed/missing review fields or altered semantics make stored definitions
untrusted; backend reads/replay and the Admin client refuse them.

Policy identifiers and operating version numbers are separate. A new root can
start operating version 1 under policy v2. An existing root must use its next
contiguous version; it cannot rewrite version 1's policy, terms or hash. Replaying
old v1 definitions remains safe and does not add v2 fields. Once v2 is saved as
the latest policy, a new version cannot remove it by returning to v1. Earlier
immutable v1 versions remain readable/replayable. Dates remain planned enrollment
terms; no activation or enrollment evaluator is provided by this change.

## Persistence and concurrency

`referral_campaigns` stores a stable root ID, track, latest version, shared cap,
reserved/paid liabilities, revision and pause state. `referral_campaign_versions`
stores immutable child definitions and canonical SHA-256 hashes. Version records
are not independent campaigns and cannot reset liability or bypass a pause.

The configured batch commits in one MongoDB transaction. Identical startup
replays preserve IDs/state. An existing version with a different definition
refuses startup; provision a new contiguous approved version instead. New
versions preserve root pause, pause acknowledgement and all liability, and cannot
lower the cap below reserved plus paid. Bounded retries cover only competing
track/version unique inserts; unrelated database errors are not swallowed.

Removing configuration does not remove, reset, pause or unpause persisted state.
Configuration changes use the deployment's approved configuration change-control
process. Immutable version/hash/time records retain their definition history;
they do not invent an authenticated Admin actor for provisioning. Admin pause has
its own atomic actor/reason/revision audit.

`activationEnabled: false` and `accountingAvailable: false` are explicit API fields.
There is no reward issuer, reservation writer, activation/resume API or editor.
Production-created drafts start with zero counters, but zeros are not evidence
that the future reward accounting has been implemented or reconciled. Synthetic
tests inject liabilities only to verify preservation across version changes.

## Caller lifecycle prerequisite

Batch 80 adds the internal `DRAFT → ACTIVE → PAUSED` Caller state transition so
future attribution can require a proven active offer. It is not a deployable
activation workflow. `ReferralPilotReadiness.assertCallerEnrollmentReady()`
unconditionally refuses activation in the application, including test/development
environments unless the test harness explicitly substitutes that dependency.
There is no environment toggle, configuration activation field, HTTP activation
endpoint or Admin activation button. Existing program/sharing flags stay off.
Attribution, budget reservation, reward/reversal processing and controlled rollout
must be connected before that readiness prerequisite can be satisfied.

The internal `activateCaller(id, expectedRevision, definitionHash)` transition
requires a Caller v2 campaign, matching revision/hash, an open enrollment window
and enough unallocated budget for one full pair. It atomically saves one
activation proof under the same root: server `at`, immutable operating `version`,
`definitionHash` and transition `revision`. The schema protects that proof from
ordinary model updates; the one guarded transition uses a native conditional
write inside the existing transaction. It does not reserve, credit or release
money. New configuration still creates only DRAFT records.

Exact internal retries acknowledge that original transition even after newer
terms or a pause; they never reactivate or replace the proof. A stale/different
request conflicts. Concurrent activation and pause against the same draft revision
cannot both succeed. Host activation is refused, preserving the approved disabled
₹100 track. No authenticated Admin activation audit is invented for this internal
component; the proof records server provenance. An approved future activation
entry point/change-control and operational acceptance remain required.

Readers validate the proof against its actual saved child version, including its
v2 policy, canonical hash, creation time and enrollment window. Later operating
dates do not retroactively invalidate an earlier activation. Inconsistent/missing
proof holds list/history/pause instead of producing trusted state. Every extra
historical-version read uses the existing named index and five-second limit.
The existing Admin pause path now accepts DRAFT or proven ACTIVE and preserves
the proof, all liabilities and actor/session/revision/audit safeguards.

Optional `activation` metadata is returned only when a proof exists. Legacy
DRAFT/PAUSED responses keep their original shape. `ACTIVE` is a stored lifecycle
marker, not evidence that enrollment is currently available: the readiness gate,
dates, budget and future admission checks are separate. `activationEnabled:false`
still means no console activation capability; accounting remains unavailable.
Older readers do not understand ACTIVE/provenance, so compatible readers must
precede any separately approved future writer. Retain state/proof on rollback.

## Caller registration and full-pair reservation (batch 81)

The existing Caller registration endpoint now connects prospective Caller-to-Caller
attribution inside its existing MongoDB transaction. The normal readiness gate
still rejects enrollment; controlled tests replace only that prerequisite. No
configuration or public route can turn it on, and no real campaign was activated.

Only genuine first phone authentication writes the private pending-registration
marker. First onboarding consumes it into a server-owned immutable registration
ID; existing profiles and Host onboarding close it. These optional fields have no
schema default or historical backfill. Unproven legacy accounts can still onboard
normally but cannot acquire a new pilot attribution. The profile binds the
registration and attribution IDs; clients cannot supply them and registration
responses omit them. Previously closed financial identities cannot enroll again.

The saved code must belong to one active adult Caller with one unambiguous Caller
profile and no Host profile. The invited Caller must also be an adult at the saved
registration time, with its current signed-in session. Native ownership reads
support the existing account-ID compatibility policy, while stored registry
owners are canonical strings. Self-referrals, malformed/future evidence, inactive
owners and registry/legacy-code collisions are refused. A historical Host code in
the new-looking namespace still follows the approved legacy path; legacy pairing,
commissions and `referredByUserId` semantics do not change.

Each new Caller attribution stores its code, parties, original profile/registration
IDs, campaign/version, exact v2 definition/hash, registration clock and 30-day
deadline. The transaction reserves the complete ₹10 + ₹20 pair and one referrer
slot shared across all versions. At ₹250, eight pairs can reserve ₹240; the ninth
cannot consume the remaining ₹10. Reserved plus rewarded slots must stay below
the saved per-referrer limit. Reservation updates share the campaign document
with pause/terms updates, so MongoDB retries serialize competing operations.
Reservations do not change the configuration revision or issue wallet rewards.

Profile creation, financial binding, proof consumption, reservation, referrer
counter, attribution, normal ₹15 welcome credit, own code and session refresh all
commit or roll back together. Existing-profile registration ignores replacement
codes; exact internal attribution retries cannot reserve twice. Mongo transient
labels remain available to the transaction driver. There are no provider calls
inside this transaction. Campaign admission serializes on its shared budget:
this protects the approved small pilot but is not a million-user capacity claim.

Provision these additional unique, full, visible, non-sparse, non-partial indexes
with the exact existing `CAMPAIGN_PROFILE_COLLATION` (en, strength 2 and compatibility
options) before production startup. Startup only inspects metadata in production;
it does not create or repair indexes.

| Collection                     | Index                            | Ordered keys                 |
| ------------------------------ | -------------------------------- | ---------------------------- |
| `caller_referral_attributions` | `caller_referral_invitee_unique` | `inviteeId:1`                |
| `referral_referrer_limits`     | `referral_referrer_limit_unique` | `campaignId:1, referrerId:1` |

No TTL deletes financial promises. Qualification, safe expiry/release, rewards,
the cumulative ₹250 review engine, reversals and reconciliation still need to be
connected before readiness can open. A passed registration deadline alone must
not release a reservation whose qualifying evidence has not yet been processed.
Rollback must retain attribution, proof, counters and liabilities; never reset
the registration marker, erase an attribution or zero a reserved balance.

## Private payment capture provenance (batch 82)

Existing captured-payment rows did not prove Test/Live mode or a referral earning
window. Checkout verification, signed capture webhooks and order recovery now save
an optional private `Payment.captureEvidence` in the same financial transaction.
The object binds version, order/payment, INR amount, mode, provider creation time,
first server confirmation time, mode verification time and confirmation source.
There is no new public response field, payment dependency, provider call or index.

Razorpay's `created_at` describes payment creation, not an exact capture timestamp.
See the [official Payments entity](https://razorpay.com/docs/api/payments/entity).
The implementation treats creation as a lower bound and the first verified
server observation as an upper bound. A capture is proved within a registration
window only when the entire known interval is inside `[registeredAt, expiresAt)`.
Missing/invalid creation clocks and intervals crossing a boundary remain unknown;
an old order's timestamps or a late fetch must not manufacture an earlier capture.
The window helper alone does not authorize a reward or establish cash provenance.

Authenticated provider reads establish mode from the backend client's recognised
Test/Live key namespace; no key is stored in the proof. Razorpay uses separate
[Test and Live keys](https://razorpay.com/docs/payments/dashboard/account-settings/api-keys).
In this implementation a webhook secret is an independent configuration input,
so a signed webhook deliberately records mode `UNKNOWN`. It cannot borrow a Live
classification from an unrelated API key. A later authenticated checkout/read
can fill the mode while retaining the original signed observation's upper bound.
Known modes cannot be downgraded or switched, conflicting creation evidence is
held with a generic integrity error, and retries cannot repeat money or notices.

Legacy proof remains null/unknown until an actual new confirmation is observed.
New reads cannot backfill an earlier capture time from `createdAt`/`updatedAt`.
Missing optional provider clock data does not prevent the original recharge;
it prevents treating that clock as known eligibility evidence. Existing refund,
overflow, debt and closed-account forfeiture semantics remain unchanged. Ordinary
Payment reads omit the proof, and normal saves retain its private stored value.

Still required before qualification/rewards: a bounded durable evaluator must
read this evidence with the owned recharge ledger, current financial lock/events,
refund/dispute state and completed non-refunded cash-funded calls. Test captures
must not count; unknown mode/time/funding must not be silently treated as Live,
cash-only, zero or disqualified forever. Webhook-only records still need an
authenticated provider read through the future eligibility/reconciliation path.
No reward is eligible merely because `Payment.status` is CAPTURED or its interval
is within the deadline. Runtime provider/device acceptance remains separate.

## Caller qualification snapshots (batch 83)

`CallerReferralQualificationService.refresh(id)` is an internal, database-only
operation behind the same closed readiness prerequisite. It validates the
immutable attribution against its saved campaign child version/activation,
registration proof, original profile, code and current adult Caller parties.
Existing admission retries reuse the same attribution parser. Pausing a campaign
does not erase an admitted promise or its observed activity; this reader grants
no permission to issue a reward.

The evaluator reads one consistent retryable transaction. Owned wallet history
is projected and paged by `(createdAt, _id)`, at most 100 rows per page, using
the compatibility collation. A recharge must match its original owned captured
INR Payment, immutable recharge receipt, credited/debt amounts, private Live
capture/window proof and clear financial lock/events/resources. It must not be
forfeited or queued for a refund. Test, unknown, financially adjusted or
inconsistent cash provenance enters REVIEW rather than becoming eligible cash.

Calls count only their recorded cash debit, never total price or promotional
spending. A debit must match its original settled, non-refunded owned call,
requested/collected/shortfall amounts and exact versioned funding split. Calls
and debits must fall inside the earning window, with a chronological pool of
proved cash credits covering each debit. The reverse call scan detects missing
receipts instead of presenting a chargeable ended call as proven zero activity.
Free calls with a proved zero charge do not invent a required debit receipt.
Existing promotional credits may omit empty metadata; cash/recharge funding
metadata remains mandatory.

The saved private qualification snapshot has an as-of time, schema version,
independent invitee/referrer flags, cash spend/call/recharge progress and bounded
safe reason codes. Clean progress can reach the invitee milestone before the
referrer's ₹100 milestone. ₹99.99 is insufficient; exactly ₹100 qualifies that
threshold. After the deadline, earned flags remain earned while unearned flags
are expired. In REVIEW, monetary progress/flags are null, not fabricated zero.
Current restrictions, later financial review or missing proof can replace a
previous observed qualification with REVIEW; no money is moved by this reader.

User/profile, wallet, payment/financial-lock and call version fences serialize
the snapshot with restrictions, new debits, refunds and financial changes.
Snapshot persistence and fences commit together. Failed writes leave the prior
snapshot and balances intact. Refresh revisions are conditional; a missing
prospective revision is initialized once without rewriting attribution. There is
no provider request inside a transaction, no reward ledger, reservation release,
new HTTP route, scheduled worker or screen change in this checkpoint.

Three additional full, visible, non-unique, non-sparse, non-partial compatibility
indexes are required before startup, even while enrollment remains closed:

| Model             | Index                            | Ordered keys                   |
| ----------------- | -------------------------------- | ------------------------------ |
| CallerWallet      | `referral_wallet_owner_compat`   | `userId:1`                     |
| WalletTransaction | `referral_wallet_history_compat` | `userId:1, createdAt:1, _id:1` |
| CallSession       | `referral_call_window_compat`    | `callerId:1, endedAt:1, _id:1` |

Use the existing en/strength-2 compatibility options. Startup also checks the
existing full simple unique order, call-session, debit-idempotency and financial
lock indexes plus financial event/resource lookup indexes. Production startup
only checks metadata; no production index operation is authorized or performed.
Preserve all indexes, admitted promises, snapshots and liabilities on rollback.

Each source query has a five-second server execution bound and the transaction
uses the existing ten-second retry budget. Exact point lookups avoid global
source scans, and histories are paged rather than returned as an unbounded array.
An actual small MongoDB plan verifies the owned history index/page bound; it does
not establish fleet capacity. Large histories, provider refresh outside the
transaction, fair durable scheduling/leases and workload acceptance remain work
for the processor before pilot enablement. A timeout must preserve prior state
and retry; it must not become a financial rejection or release a reservation.

The future issuer must re-evaluate/fence current evidence in its own atomic
credit transaction; a cached QUALIFIED snapshot is never authority to pay.
Immutable beneficiary milestone/reward records, the cumulative ₹250 review
threshold, capacity/idempotency handling, reversal/reconciliation, safe expiry
release and Admin/mobile integration remain. Refund/adjustment cases whose cash
provenance cannot yet be established remain under review. This checkpoint does
not silently decide the pending spent-referral-credit reversal policy.

## Required index rollout

The normal production database configuration disables automatic index creation.
Before deploying this version of ReferralsModule, use an approved additive index
rollout and verify all three exact named indexes. Startup verifies full, visible,
non-sparse, non-partial indexes with simple collation and these ordered keys:

| Collection                   | Index                                 | Ordered keys                | Unique |
| ---------------------------- | ------------------------------------- | --------------------------- | ------ |
| `referral_campaigns`         | `referral_campaign_track_unique`      | `track: 1`                  | Yes    |
| `referral_campaign_versions` | `referral_campaign_definition_unique` | `campaignId: 1, version: 1` | Yes    |
| `referral_campaign_versions` | `referral_campaign_version_page`      | `campaignId: 1, _id: -1`    | No     |

Missing/unsafe index metadata refuses startup even when no draft configuration
is supplied. Do not deploy first and expect the disabled pilot to bypass this
gate. No production index or data operation was performed by batch 75. Confirm
collections and any existing data in the approved environment before rollout;
do not drop or replace conflicting indexes without separate approval.

The list/history APIs return at most 30 items, with five-second server execution
limits and explicit projections/hints on list and version lookup/page queries.
They are current observations, not a financial snapshot certificate. Local
fixtures and bounded response size do not establish production workload capacity
or bound connection-pool/network wait.

## Admin transport and rollback

All Admin roles may list, read history or pause through the existing protected
Admin API. Pause requires a current account/session, expected revision, UUID and
10–500 character reason. Exact actor-bound retries acknowledge the original pause
without repeating the audit, including after newer versions. Conflicting/stale
actions return 409. State, account/session fences and audit commit together.

Roll out the compatible Admin reader before provisioning v2, then the compatible
backend, then any separately approved v2 configuration. Older Admin readers reject
v2 rather than guessing at its rules. An older backend does not understand saved
v2 terms and may fail campaign reads or configured startup replay. Removing the
configuration does not convert the saved definitions back to v1. Application
rollback must retain a v2-capable reader; do not edit/delete immutable history or
attempt a v1 downgrade to make old code accept the data.

Retain collections,
indexes, immutable history and shared pause/liability if reverting an application
version. An older backend does not serve these controls; rollback is not a reason
to delete state or silently enable a paused campaign. This batch does not
authorize any deployment or rollback operation.

## Remaining before reward activation

- Supply Caller effective dates. Preserve its approved ₹250 budget and the cap
  of 100 per referrer for each track; keep Host referrals disabled by the explicit
  ₹100-budget decision. Connect the tested internal cumulative ₹250 review accounting to the durable processor and Admin review workflow. Inventory
  existing legacy promises before deciding their treatment.
- Public sharing remains unavailable: the approved HTTPS domain is not ready.
- Define how long an unapproved Host application may hold a reservation; its
  approved 60-day earning clock begins only at approval.
- Finish registry migration, milestone provenance, idempotent reward ledgers,
  safe reservation expiry/release, reversal/reconciliation and
  exception decisions with audit. Activation must be coordinated with these paths.
- Finish the Admin exception/reward and mobile screens using stored data, preserving the design,
  and verify supported-client rollout, indexes, actual Redis, workload and sandbox
  device/provider journeys. None is certified by foundation tests alone.

Evidence: [batch 75](evidence/dev-qa/readiness-batch75-2026-11-22.md),
[Admin integration batch 78](evidence/dev-qa/readiness-batch78-2026-11-22.md) and
[versioned review terms batch 79](evidence/dev-qa/readiness-batch79-2026-11-22.md).

Lifecycle evidence: [batch 80](evidence/dev-qa/readiness-batch80-2026-11-22.md).

Registration/reservation evidence: [batch 81](evidence/dev-qa/readiness-batch81-2026-11-22.md).

Capture provenance evidence: [batch 82](evidence/dev-qa/readiness-batch82-2026-11-22.md).

Qualification evidence: [batch 83](evidence/dev-qa/readiness-batch83-2026-11-23.md).

## Gated Caller reward accounting — batch 84

The internal issuer re-evaluates committed source evidence inside the reward
transaction. It saves each beneficiary's original amount, stable key, milestone
receipt time, paid time and wallet ledger link. Wallet promotional credit,
attribution reserved/paid liability, campaign reserved/paid liability, cumulative
beneficiary total and the rewarded-referrer slot commit or roll back together.
Only the referrer payout consumes the reserved referral slot. A campaign pause
blocks new attribution while preserving its existing promised rewards.

The cumulative total includes both beneficiary roles and every version of the
same campaign. ₹250 is allowed; the reward that would exceed ₹250 is HELD for
CUMULATIVE_REVIEW. Source review and wallet-capacity holds keep the money reserved.
Paid receipt replay does not credit again. Missing, orphaned, mismatched or
understated accounting is refused rather than reconstructed from incomplete data.
Gross issued totals are not reduced by later source review. Recovery decisions
for consumed promotional credit remain unresolved; the issuer never creates debt
or changes Host earnings for that case.

New collections are caller_referral_rewards and referral_beneficiary_totals.
Before production startup, review/apply the declared reward identity, campaign/
beneficiary paging and beneficiary-total unique indexes. Application startup
checks their exact metadata; it does not create production indexes. No production
index operation or data migration ran in this batch. Old fully reserved
attributions without paidLiabilityPaise mean zero paid, not an inferred receipt.

The application prerequisite stays closed. This internal engine is not yet a
scheduled worker, reversal processor, reservation-expiry workflow, Admin approval
workflow or mobile reward timeline. Do not activate it as a complete pilot.
Host referrals remain disabled with the explicitly approved ₹100 total budget;
the promised ₹100 plus ₹100 reward pair is unchanged. No public domain is ready.

Evidence: [batch 84](evidence/dev-qa/readiness-batch84-2026-11-23.md).

## Scheduled Caller processing and expiry — batch 85

CallerReferralProcessingService is registered in the existing Nest scheduler.
The application prerequisite remains false; it logs DISABLED without claiming
records or contacting a provider. There is no new activation flag or public
worker endpoint. An enabled prerequisite in controlled tests exercises the actual
worker, issuer, capture recovery and MongoDB transactions.

New attributions receive private due time, attempts, claim/lease and failure
metadata in their registration transaction. Each minute, processing selects up to
25 jobs within a 45-second loop budget, ordered by due time and ObjectId. Claims
move the due time to a 90-second lease deadline. The owning claim is checked
before and after the issuer transaction; a stale or expired owner cannot commit
credits or releases. A bookkeeping failure after money commits is recoverable
from immutable receipts. An in-process guard and scheduler completion option
prevent overlapping ticks, while database leases handle other instances.

Before financial work, up to three owned capture records needing evidence are
selected fairly by last refresh and ObjectId. PaymentsService enriches existing
private capture evidence with an authenticated provider fetch outside the
financial transaction. It preserves the first confirmation bound and refuses
provider/identity conflicts. It does not backfill an absent historical bound or
change balances, refunds, forfeiture or notifications. A private refresh timestamp
provides a 30-second request cooldown; the existing provider request budget and
eight-second HTTP bound also apply. Unknown provenance stays unknown.

At the saved earning deadline, the issuer may expire an independently unearned
role only after current evidence is complete. Each release saves EXPIRED,
releasedAt and EARNING_WINDOW_EXPIRED, updates parent paid/reserved/released
conservation and releases that portion of the campaign reservation atomically.
An expired referrer promise releases its reserved slot without incrementing the
rewarded count. Earned rewards remain payable after the deadline; source review,
capacity and cumulative-review holds retain their reservation.

Unsettled earning-window calls prevent expiry. A proven zero-charge, zero-duration
MISSED, REJECTED or FAILED attempt with valid completion time is not an unsettled
cash call. Missing or inconsistent billing/clock fields remain under review.
Expiry proof is validated on replay; it cannot free a budget twice or authorize
a later duplicate grant. This does not introduce promotional-credit expiration
or change existing account-closure forfeiture rules.

Ordinary progress and failures back off from one minute to one hour, capped at
the earning deadline while it is in the future. Source/capacity review is retried
after 15 minutes and cumulative review after one day. Completed work has no due
time. Structured CALLER_REFERRAL_PROCESSING_HEARTBEAT logs report DISABLED,
CHECKED or UNAVAILABLE and safe counts. Hosting-platform alert configuration and
missing-heartbeat acceptance remain operational work.

Review/apply caller_referral_work_due on attribution due time/ObjectId and
referral_capture_refresh_compat on payment owner/last-refresh/ObjectId with
compatibility collation before production startup. Production checks metadata
without creating indexes. Attribution identity checks still require both original
unique indexes; the processing service owns the new non-unique index checks.
Existing foundation attributions with missing job metadata require reviewed
inventory/initialization before activation; the scan does not invent their state.

Still required before activation: event-driven wakeups and financial-reversal
invalidation, approved consumed-credit recovery/reconciliation, Admin decisions
and mobile timelines, legacy inventory/migration, approved effective dates/domain,
compatible rollout and representative backlog/provider/native acceptance. This
bounded scheduler is not workload proof for millions of accounts. Host referrals
remain disabled at ₹100 with the original ₹100 plus ₹100 promise.

Evidence: [batch 85](evidence/dev-qa/readiness-batch85-2026-11-23.md).

## Transactional source wakeups and paid review — batch 86

The shared ReferralSourceEventsModule connects capture/proof changes, finalized
calls, signed financial-event intake and financial projection to durable source
events. It imports only persistence, readiness and the transaction helper, so
Calls and Payments do not acquire a dependency on the reward issuer. Source
events are hints to re-evaluate current evidence; they cannot authorize a grant.

Capture, billed or free call settlement, financial intake and projection persist
their event in the existing source transaction. Non-billable terminal attempts
use the existing persisted terminal-effects marker as their recovery handoff;
delivery records the event before acknowledging that marker. A failed event
write rolls back transactional accounting or leaves that marker pending. The
closed prerequisite avoids source ownership queries, outbox writes and the extra
terminal handoff transaction. Existing forfeiture and financial rules are intact.

An immutable source kind/id/version key deduplicates retries and separately binds
the original owner. A point ownership lookup skips non-referred Callers without
parsing their attribution, so corrupted referral metadata does not itself block
source completion. The consumer validates stored attribution and event proof;
malformed data retains a safe DELIVERY_REVIEW code with backoff. Source events
use no provider calls, public endpoint or new enablement flag.

The minute consumer selects at most 50 due events within a 20-second loop budget.
Each database transaction acknowledges its event and increments the attribution's
private wake revision together. An active processing lease remains owned by its
worker. A newer wake revision forces a worker finishing older evidence to leave
the job due immediately, including when both reward receipts have already paid.
Duplicate consumers and restarted delivery do not increment the revision twice.
These loop limits are not representative fleet-capacity evidence.

When current evidence invalidates a paid role, the issuer persists OPEN recovery
review with verified paid receipt ids, the gross amount under review, original
observation/reasons and latest observation/reasons. An unpaid sibling is held as
RECOVERY_REVIEW; its reservation stays intact. Review remains open if evidence
later becomes clear. This amount is not new Caller debt. Paid receipts, wallet
promotional credit, gross issued totals and Host earnings remain untouched by
referral review. Existing payment-dispute accounting still applies its separately
approved cash/debt rules. Consumed promotional-credit recovery and operator
resolution remain undecided and are not implemented as automatic deductions.

Before production startup, review/apply referral_source_identity (unique eventKey,
simple collation) and referral_source_due (status/nextAttemptAt/ObjectId, simple
collation). Startup validates exact metadata without production DDL. Inventory
existing attributions before initializing processWakeRevision/processWakePending;
do not infer missing job state or replay historical money. Existing terminal
markers can recover their handoff, but no bulk historical source backfill ran.
CALLER_REFERRAL_SOURCE_HEARTBEAT emits safe counts; hosting-platform delivery and
missing-heartbeat alert rules still require operational configuration/acceptance.

The prerequisite remains closed. Account/safety invalidation coverage,
historical reconciliation, approved recovery decisions, Admin exceptions and
mobile histories, legacy promise inventory, dates/domain and supported-client,
index, provider/native/Redis and workload acceptance remain before activation.
The Host track remains disabled at ₹100 with its ₹100 plus ₹100 promise intact.

The current source audit found call refund reads/flags but no production call
refund writer. Reconcile historical flags and connect any future approved refund
workflow; do not invent a new money-changing flow. Account/safety events must
cover both invited and referring parties with indexed, bounded fanout.

Evidence: [batch 86](evidence/dev-qa/readiness-batch86-2026-11-23.md).

## Account and safety source coverage — batch 87

Caller self-service deletion, Admin safety BAN and verified historical-ban
recovery now persist ACCOUNT_STATE in their existing source transaction. The
event binds the saved account id to DELETED, a BANNED report id or a LEGACY_BAN
audit id; arbitrary account state/version or a different owner id is refused.
The source contains no phone number, session token or financial amount. The
closed prerequisite returns before any referral ownership query or event write.

Account events cover both the owner's own invited promise and every promise
where that account is the referrer. An indexed referrer lookup admits a source
even if the referrer was never an invitee. Delivery wakes the invited promise at
most once, then at most 25 referrer rows per transaction, reading one extra row
to detect another page. Native BSON cursor, invited-delivery marker and wake count
commit with all selected work revisions. A partial page stays pending/due; its
retry counter resets after committed progress. Restart, competing consumers and
failed checkpoint writes preserve the last committed page and existing leases.
Heartbeat counts distinguish progressed pages from completed events.

Each page validates saved attribution and work metadata. An unsafe row retains
the page for review/backoff rather than skipping unknown evidence. This can delay
later promises for that owner; other due events remain selectable. Immutable
terms and fresh account/source fences still authorize each financial decision.
An inactive participant puts unpaid promises under source review and may open
paid recovery review. This adds no automatic promise cancellation, reservation
release, refund, referral debt, promotional clawback or change to Host earnings.

Deletion still forfeits its confirmed available cash/promotional/restoration
amounts, preserves accounting records and approved debt handling, and requires no
Admin approval. Existing call/payout admission and account/session restrictions
are unchanged. Every existing Admin role retains its safety authority. DISMISS,
unauthorized actions and closed-readiness writers do not create referral events.
A failed new event rolls back deletion/forfeiture or ban/report/audit work too.

Review/apply caller_referral_referrer_source on referrerId/ObjectId with the
existing compatibility collation before production startup. Startup checks keys,
uniqueness, visibility, sparsity, partial filters and collation without production
DDL. New event progress fields are inviteeDelivered, referrerCursor and
wokenAttributions. Only complete old ordinary-event shapes with all three absent
have a provable single-invitee interpretation; incomplete new account progress
stays untrusted. No historical source/event/work backfill ran.

The controlled query-plan fixture examines 26 records for a 26-record page with
1,500 unrelated rows present and no collection scan. It uses 53 child
registrations plus one invited-parent promise to exercise three pages, a larger
synthetic test budget only, and no external payment. This is indexed-selection
evidence, not representative fleet or million-account capacity acceptance.

The prerequisite remains closed. Historical reconciliation and legacy inventory,
approved recovery/operator decisions, Admin/mobile reward workflows, dates/domain,
reviewed rollout and workload/alert/Redis/provider/native acceptance remain. No
production call-refund writer exists; reconcile historical flags and connect any
future approved workflow without inventing its refund policy. Host referrals stay
disabled at ₹100 with their original ₹100 plus ₹100 promise.

Evidence: [batch 87](evidence/dev-qa/readiness-batch87-2026-11-23.md).

## Caller historical inventory and counter safety — batch 88

The existing opt-in integrity CLI now adds a read-only Caller pilot inventory to
its legacy observations. It checks immutable attribution/registration evidence,
paired reward receipts, wallet ownership, gross totals, referrer slots, work/source
metadata and required lookup indexes. Exact observed paise strings and root
before/after comparison are explicitly observational; no report proves financial
reconciliation, approves a decision, initializes work or repairs money. No actual
historical snapshot or production service was accessed. See the
[Caller reconciliation runbook](referrals-caller-reconciliation.md).

Connected regressions reproduced unsafe final counter increments and a malformed
retry counter stopping a batch. Delivery now refuses those increments and retains
malformed metadata for review while later healthy events can proceed. Failure
updates fence the observed counter/version using literals, preserving newer page
commits. No automatic reset, credit recovery or reservation release is inferred.

The hard readiness gate and Host ₹100 disabled decision remain. Actual historical
promise review, approved recovery/operator rules, Admin/mobile reward workflows,
dates/domain, controlled rollout and workload/alert/Redis/provider/native
acceptance remain required. Evidence: [batch 88](evidence/dev-qa/readiness-batch88-2026-11-23.md).

## Caller owner reads — batch 89

The existing Caller overview/detail screens now read owner-only saved promises,
rewards, safe qualification/recovery progress and verified own wallet receipts.
Saved current offer definitions supply amounts and rules; absent campaign data
returns an honest unavailable state. No generated code, prototype customer path,
wallet scan or mock history is used by the connected adapter. Pagination uses
bounded existing owner indexes and stable native ids; proof reads are batched in
a read-only transaction. The own joining reward stays visible independently of
the current history page. Shared device celebration state is replaced by an
account scope, and stale/cancelled responses cannot cross account boundaries.

Readiness, sharing and public-link flags remain disabled. GET does not allocate
codes or write qualification/work/money; a missing code is allocated only by the
existing idempotent POST. Existing screen styles/navigation and all financial/
closure rules remain. Admin exceptions, approved recovery/historical review,
dates/domain, controlled rollout and workload/alert/Redis/provider/native
acceptance remain. See [Caller history](referrals-caller-history.md) and
[batch 89](evidence/dev-qa/readiness-batch89-2026-11-23.md).

## Admin exception observations — batch 90

The existing Admin Referrals screen now reads held rewards, paid recovery reviews
and supported processing failures through private authenticated queue/detail
contracts. It shows masked identities, nullable unverified amounts, stored terms,
qualification, reward receipts and work dates. No global queue total or fresh
eligibility approval is implied. A missing/corrupt reference remains an explicit
warning; database failures remain failed requests. The cursor store preserves
loaded rows on failure and cancels stale requests. Mobile UI and existing Admin
campaign actions/styles remain.

Three additional ordinary simple-collation queue indexes require reviewed
provisioning before production startup. The startup guard checks exact metadata
and performs no production initialization/DDL. See the
[Admin investigation guide](referrals-admin-exceptions.md) for ordered keys,
query bounds, privacy and rollout limits, and
[batch 90](evidence/dev-qa/readiness-batch90-2026-11-23.md) for exact local evidence.

There are no approve/reject/recovery controls yet. Pending unpaid rejection and
consumed-credit recovery policy answers must precede those financial writes.
Historical review, controlled reconciliation/rollout, dates/domain and workload,
alert, Redis, provider and device acceptance remain. No configuration activation
or automatic budget change occurs: the Caller prerequisite stays hard closed and
the Host ₹100 track stays disabled with its promised pair unchanged.

## Gated Caller reward approval — batch 91

The approval branch is now implemented behind the existing hard closed readiness
gate. The Admin resolve API accepts one held beneficiary with saved case/reward
revisions, reason and idempotency key. Fresh source eligibility, current saved
Admin/session, campaign accounting, wallet capacity and exact receipt checks
remain authoritative. The same reward engine and promotional wallet path issue
the fixed amount; the audit and all accounting commit together. Replays prove the
same audit/receipt instead of issuing another credit. This adds no new collection,
index, package, configuration flag or environment bypass.

The existing Admin detail uses a narrow approvalAvailable flag and reward
revisions; old response metadata keeps its controls disabled. The existing design
is reused. The real client/JWT/HTTP/MongoDB approval/replay bridge is covered by
local acceptance. The backend CI job must install both existing npm boundaries;
no new dependency or lockfile is introduced.

Rejection and paid recovery remain unavailable pending policy answers. Global
summaries, historical promise review/reconciliation, dates/domain, reviewed
indexes/work/source rollout and workload/alert/Redis/provider/native/device
acceptance still precede activation. Caller readiness remains hard false and
Host referrals remain disabled at ₹100 with their original pair unchanged.
See [approval](referrals-admin-approval.md) and
[batch 91 evidence](evidence/dev-qa/readiness-batch91-2026-11-23.md).

## Caller operational summaries — batch 92

New Caller campaign namespaces include a versioned empty summary. Existing
campaign versions and legacy roots are retained without automatic initialization.
Registration, qualification and rewards maintain aggregate counts and per-case
projections in their existing transactions. GET /admin/referrals/summary returns
these saved counts and saved budgets; it does not scan all history per refresh
or certify ledger reconciliation. Host counts are explicitly unsupported. Missing,
building and malformed Caller metadata produce unavailable counts, never zeros.

The Admin Referrals page uses its existing styles to show those observations and
bounded due/failure age samples. Rejected remains unavailable until its workflow
is approved. Approval confirmation refreshes the summary. Current Admin sessions,
strict response validation, cancellation, no-store and identity masking remain.

An explicit read-only-by-default operator inspects or initializes missing Caller
summary metadata. Apply checkpoints at most ten cases per transaction, validates
saved evidence and resumes without resetting a valid epoch. It performs no
financial repair, index creation, activation or offer edit. Deployment requires
reviewed campaign/failure indexes and compatible writers; keep the readiness
gate closed through index, writer and historical initialization review.

See the [summary/operator guide](referrals-admin-summary.md) for exact commands,
indexes, exit codes and rollback boundaries, and
[batch 92 evidence](evidence/dev-qa/readiness-batch92-2026-11-23.md) for local results.
Actual historical promise/financial reconciliation, rejection/recovery decisions,
dates/domain, controlled rollout, representative load/alerts and Redis/provider/
browser/device acceptance remain. Caller readiness is hard false and the Host
₹100 budget stays disabled with the original ₹100 plus ₹100 promise preserved.
