# M10 refunds, reversals and disputes

Updated 2026-11-24. **In progress; not release ready.** M09 automatic uncredited
overflow refunds remain implemented separately. This document tracks the complete
M10 outcome, not only the event-intake foundation.

## Approved business rules

The user selected these rules on 2026-11-21:

- An active Caller may request a **full original recharge refund** only when
  available cash covers it. Promotional credit is never refundable. Partial
  voluntary recharge refunds are not part of the approved flow.
- **Two distinct current Finance or Super Admins** are required for every
  voluntary refund, including Caller-originated requests. One proposes and another
  approves. An Admin request creator cannot approve it.
- A bank chargeback shortfall becomes **Caller debt**, blocking new calls until
  resolved. Do not automatically claw back Host earnings.
- Future captured cash recharges repay debt first; only the remainder becomes
  available wallet cash. Promotional credit cannot repay debt.
- Deletion remains immediate, but existing chargeback debt must carry into a new
  Caller account registered with the same phone number. The user approved this
  on 2026-11-21. The private canonical identity handoff is implemented and used
  by authoritative financial projection; debt is not stranded in a closed wallet.
- If a later dispute win restores cash beyond wallet capacity, retain the excess
  as a visible pending cash restoration and release it as capacity becomes
  available. Do not silently discard it or turn it into promotional credit.
- Preserve the established account-closure policy: remaining wallet funds and
  late captures are forfeited. An already committed refund obligation remains
  distinct from wallet money and is still owed after closure.
- An external refund made directly through Razorpay also consumes cash and makes
  any shortfall Caller debt. Promotional credit and Host earnings remain intact.
- A dispute win for an original deleted Caller cancels remaining debt up to the
  verified liability reduction and forfeits surplus restoration, even after
  same-phone registration. It does not restore forfeited cash to the new account.
- Preserve the existing visual design and navigation. Reuse current wallet,
  transaction, support and Admin ledger components; do not introduce mock runtime
  data or change call pricing, recharge limits, onboarding credit or payout rules.

## Current implementation: verified event intake

The existing raw-body Razorpay HMAC gate runs before new intake. Three refund
events and six dispute events are recognized. Required IDs, event/status pairing,
integer paise, INR, deduction bounds and timestamps are validated at intake.

Known M09 refund receipts continue through the existing atomic refund handler.
External/unmatched refunds and dispute events are durably recorded for accounting
review, including partial external refunds and refunds without a merchant receipt.
Recording an event does **not** claim that its money has been accounted for.

`PaymentFinancialEvent` uses a unique provider event key, normalized financial
fingerprint, majority-acknowledged upsert and bounded queries. When an event ID is
absent, the financial fingerprint supplies a deterministic retry key. Duplicate
deliveries do not create duplicate records; reused IDs with different financial
content are rejected. Out-of-order snapshots remain separate immutable entries,
so a late open event cannot overwrite a recorded lost/won event. Connected
accounting reconciles the authoritative resource rather than inferring the latest
state from arrival order. Original snapshots remain immutable; operational review
and accounting fields are separate.

Full payment payloads, card/contact data, evidence and webhook signatures are not
retained. Public review rows omit internal keys, fingerprints and merchant
receipts. The queue links recorded payments by provider payment ID, never by
untrusted Caller metadata, and explicitly flags missing payments or amount
mismatches.

`GET /api/v1/admin/payments/financial-events?cursor=…&scope=pending` returns at most 25 rows,
with descending ObjectId pagination and private/no-store responses. Current active
Super Admin, Finance, Operations and Fraud/Risk roles may read; Caller, Host,
Support and Moderator cannot. Approval uses the narrower current Finance/Super
Admin policy.

The existing Admin Wallet & Ledger screen displays the database queue, checked
history, current provider state, deduction and check time with its existing cards,
buttons and table styles. No unverified deduction is displayed as zero. Loading,
failure/retry, paging, session changes, cancellation and deadlines use current
shared client helpers. Wallet inspection follows the current canonical Caller;
the original payment owner remains visible. No mobile screen is redesigned.

Production index readiness includes this collection. Provision its unique and
queue indexes through an approved release process before enabling the new build;
the application checks indexes and never creates/drops/synchronizes them in
production. No production index or data operation has run.

## Connected voluntary refund workflow

Batch 27 connects requests, independent approval, cash compensation and durable
provider obligations. Requests and proposals do not reserve funds. Only committed
approval removes cash; provider completion is a separate state.

| Endpoint under `/api/v1`                                  | Current behavior                                                                                                                                                       |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /payments/orders/:orderId/refund-request`            | Caller-owned original payment, current eligibility and latest stored request; private/no-store.                                                                        |
| `POST /payments/orders/:orderId/refund-requests`          | Caller request with UUID v4 `requestId` and trimmed 8–500 character `reason`; no client amount or approval fields.                                                     |
| `POST /admin/payments/:orderId/refund-requests`           | Current Finance/Super Admin proposal; immutable maker identity and transactional audit.                                                                                |
| `GET /admin/recharge-refund-requests?cursor=…`            | Current Finance/Super Admin/Operations/Fraud Risk reads, at most 25 pending rows, explicit missing/mismatched payment linkage.                                         |
| `POST /admin/recharge-refund-requests/:requestId/propose` | Current Finance/Super Admin records a proposal against an expected `revision` and reason; no money movement.                                                           |
| `POST /admin/recharge-refund-requests/:requestId/reject`  | Current Finance/Super Admin records rejection, audit and durable notification in one transaction; no money movement.                                                   |
| `GET /admin/recharge-refund-requests/:requestId`          | Current financial readers inspect the original request and recovery state.                                                                                             |
| `POST /admin/recharge-refund-requests/:requestId/approve` | Different current Finance/Super Admin, expected revision and reason; atomic full cash debit, immutable obligation, decision, audit and notification. No client amount. |

The list supports `scope=pending` (default) and `scope=all` for retained reviewed
history. Both use the same bounded descending cursor page.

Intake requires the original captured INR recharge, its matching completed
recharge ledger entry, an active Caller without a closure record, and enough
cash for the **entire** original amount. Existing refunds and corrupt/duplicate
wallets fail closed. Promotional credit cannot cover a cash shortfall.
Intake does not reserve funds; cash availability must be checked again at approval.
The account-version write serializes creation against account closure.

Request identity is canonicalized to lowercase. Matching retries return the stored
request; changed details under the same key conflict. A reviewed unique partial
index prevents more than one active full refund request for a payment. Rejected
requests remain in history; a new request may be made if current eligibility
permits it. Proposal/rejection replay requires the same actor, reason and prior
revision. Competing or stale reviews return 409. Current Admin roles are reloaded
from the database; a stale JWT role does not grant financial write permission.

Caller responses omit Admin identities and private proposal/decision notes.
Rejection reasons remain visible to the owner. Notifications describe a request
or rejection without claiming a refund or completed money movement.

The new `WalletService.refundRechargeCash` primitive requires an active database transaction,
debits only cash and appends a separate negative `RECHARGE_REFUND` entry. Its
idempotent replay validates owner, original reference, amount, type, completed
status and balance arithmetic. Wallet and ledger writes roll back together.
The production approval transaction now calls this primitive and preserves the
original credit. It never uses the promotional-first call-spending helper.

The mobile request client validates owned response identity and consistent
request/status/amount fields, strips Admin-only fields, and reuses existing
session, abort and deadline protection. Existing Caller Transaction Detail uses
current card/form components for a reason, immutable request retry and stored
review/refund states. Approved queued/submitted states poll every 30 seconds only
in the foreground; errors, human review and final states require a manual check.
There is no fabricated completion, bank ETA or success haptic.

Admin Wallet & Ledger uses existing card/table/form styles for proposals,
independent approval, rejection, history and recovery. An explicit confirmation
names the full cash debit. Read-only financial roles have no write controls.
Unknown decisions read the original request; approval is never blindly retried.
Confirmed approval refreshes the ledger alone, suppressing stale pagination and
session responses. Request-creation retries retain the same UUID and body.

Approval reads the original provider capture and complete refund list outside
database transactions. Exact INR/payment/order/amount identity, captured state,
zero refunded amount and no prior refund are required. A 60-second claim and
30-second check cooldown limit competing/repeated provider checks. The final
retried database-only transaction rechecks current roles, independent identities,
revision/claim, active account, original credit, cash, financial events and all
active/unsettled call states. User, wallet and per-payment version writes fence
closure, admission, spending, webhook intake and capture linkage. Expired or
replaced claims cannot overwrite a newer decision. Failed preflight/commit leaves
cash unchanged.

That transaction commits `CUSTOMER_REQUEST`, the full original amount, stable
refund key/body/receipt, `QUEUED` obligation, negative ledger entry, audit and
durable notification. The existing bounded worker dispatches and recovers the
original request after commit. Uncertainty does not issue a replacement refund.
A later financial event holds every unsubmitted obligation, including M09 overflow,
in `REVIEW`;
an already submitted refund may still be read and confirmed. A committed refund
remains owed after closure. Once a verified zero-liability resolution clears all
review holds, an obligation never submitted to the provider resumes with the
original key/body. It does not become a second refund.

Production startup checks eight financial models: Payment, order intent,
financial event, financial resource, financial lock, refund request, wallet and ledger, including when the provider
is disabled: request intake can still write financial records. Provision the
reviewed additive indexes before rolling out this build. No automatic index
synchronization or production data change was performed.

The Caller-originated approval question is resolved: two distinct financial
Admins are always required. No direct single-Admin approval is exposed.

## Remaining implementation sequence

### Wallet accounting foundation delivered in batch 28

`CallerWallet` now records nonnegative safe-integer `debtBalancePaise` and
`pendingCashRestorationPaise`. Missing legacy fields mean zero; corrupt values,
duplicate BSON/string wallets, unsafe totals or cash/pending alongside debt fail
closed. Pending cash is separate from spendable cash; debt blocks new voice/video
call admission even when promotional credit exists. The authoritative check and
wallet version write execute inside call admission's transaction, so a stale
snapshot retries after a concurrent reversal. Existing call settlement continues
to charge its actual collected usage; past Host earnings are not clawed back.

The internal transaction-only `adjustPaymentCash` primitive records a cash-only
reversal, preserves promotional credit, uses owed pending cash before creating a
shortfall and restores reduced liability by cancelling debt before restoring cash.
Excess restoration stays pending. Stable keys bind owner, direction, amount and
resource; cash, debt, pending changes and immutable compensating entries commit or
roll back together. No client endpoint accepts an arbitrary adjustment amount.
The batch 30 financial-event worker now calls this primitive after an authoritative
provider check and a fenced database transaction. Events become `APPLIED` only
after the accounting transaction commits; receipt alone remains `REVIEW_PENDING`.

Captured cash payments now repay recorded debt first. The ledger retains the full
original `RECHARGE` and a separate negative `DEBT_REPAYMENT`; their arithmetic
matches the final wallet. `Payment` stores `walletCreditedPaise`/`debtRepaidPaise`,
and owned order/verification responses and notifications expose the actual split.
An all-debt repayment is a confirmed capture with zero cash credit, not an overflow
refund. Promotional credits never repay debt. Existing full overflow refunds remain
unchanged when a cash credit cannot fit.

Cash capacity freed by call spending, a cash refund or a new financial adjustment
releases owed pending restoration atomically through `CASH_RESTORATION_RELEASE`.
Promotional-only spending does not free cash capacity. Replaying the original
operation cannot release the pending amount twice. No background scan or mutating
GET is needed for these capacity-changing paths.

The existing Caller wallet/result/transaction components display debt, pending
cash, recharge allocation and whitelisted numeric accounting details. Financial
amounts retain paise; old formatting/layout/navigation remain. Admin wallet
inspection shows debt and pending cash without changing them. Unknown/private
ledger metadata is omitted from owned public responses.

Account deletion explicitly confirms the current pending cash restoration before
forfeiting it with the remaining wallet funds. A changed amount requires review
again. Zero spendable funds plus pending forfeiture records zero cash movement,
not a fabricated cash debit. Debt remains due in the closed wallet and is recorded
on the closure. Duplicate/corrupt wallets block deletion rather than discarding
balances. The approved cross-account identity handoff is implemented below.

See [batch 28 evidence](evidence/dev-qa/readiness-batch28-2026-11-21.md) for actual
checks and the distinction between implemented accounting primitives, connected
repayment/UI and pending provider/identity work.

### Batch 29: same-phone financial identity

Caller registration now binds a private canonical financial identity using the
server-verified phone number. Deletion remains immediate and forfeits cash,
promotional credit, pending restoration and late captures as before. A new
Caller registered with the same phone inherits the remaining debt exactly once;
the old wallet debt is cleared and both sides have immutable transfer entries.
Available cash/pending cash can repay carried debt; promotional credit cannot.
Re-registration never grants another welcome credit. The original closure and
payment receipts remain historical records.

Binding runs in the same MongoDB transaction as onboarding, capture, call
admission and closure. Wallet/history reads and order creation ensure binding
first; ordinary bound reads avoid mutation. Concurrent onboarding requests,
late financial adjustments and closure share persisted write fences. The
financial-owner resolver routes old payment identities to the current canonical
owner and is now connected to authoritative external-event projection below.
Already-captured legacy payments can settle without a completed profile;
uncompleted onboarding cannot start new calls or new checkouts. Suspended/Banned
Callers can still have already-captured funds accounted for, without call access.

`CALLER_PHONE_FINGERPRINT_KEYS` is required explicitly in production. Retain every
historical key when rotating: new key first, historical keys after it. The
singleton key policy stores HMAC key identifiers, never keys. Startup and binding
fail closed if a registered historical key is removed. A reviewed first rollout
must include all keys used by older closures, including a former refresh secret;
the application cannot infer or recover a key lost before this registry existed.
No secret was read, generated, rotated or provisioned for this development.

Provision the two unique financial-identity indexes (`phoneFingerprints` and
`currentCallerId`) before production startup; startup checks them and never creates
production indexes. The key-policy singleton uses its built-in `_id` unique index.
Legacy bootstrap supports BSON/string wallet owners, uses indexed lookups and a
five-second query limit, and refuses more than 50 historical closed accounts
for one phone pending a reviewed migration. It does not silently truncate debt.
Duplicates, invalid balances, missing closure records, conflicting aliases and an
active prior owner require integrity review with no partial transfer. Normal
canonical binding avoids scanning historical accounts. Bootstrap fences and links
zero-debt closures too so a concurrent late adjustment cannot strand new debt on
an old account. Binding also creates a missing zero wallet transactionally.

The existing mobile transaction components accept `DEBT_TRANSFER_IN` and
`DEBT_TRANSFER_OUT` and describe carried debt, including zero cash movement.
Deletion copy explains same-phone carry-forward; layout/navigation are unchanged.
Deploy compatible clients before emitting the new ledger types. Canonical IDs,
phone fingerprints, key identifiers and other account IDs are not added to public
wallet metadata. Admin ledger already accepts string transaction types.

See [batch 29 evidence](evidence/dev-qa/readiness-batch29-2026-11-21.md).

### Batch 30: authoritative financial projection and recovery

`PaymentFinancialResource` binds one dispute/refund resource to its immutable
payment and amount. Signed intake queues that resource in the same transaction as
the event, review hold and version fence. Existing unqueued historical events are
bootstrapped in pages of 25; conflicting identities are quarantined for review so
one bad row cannot starve subsequent work.

The worker reads at most 10 due resources every minute. A 90-second persisted
claim and per-payment revision fence protect multiple workers and concurrent
webhooks/capture/refund review. Provider requests run outside retried transactions,
using the existing eight-second, one-megabyte, redirect-rejecting reader and shared
Mongo-backed request budget. Open/under-review/created resources recheck after five
minutes; outstanding dispute deductions recheck daily. Retryable outages retain
queued work; mismatched identities or accounting integrity failures remain held.
An expired/replaced claim cannot overwrite a newer result.

Projection checks the resource and original captured INR payment/order/amount.
It uses the capture's authoritative `amount_refunded` total plus current known
dispute `amount_deducted`, not the disputed headline amount, arrival order or a
status-only assumption that `won`/`closed` means zero deduction. Decreasing refund
totals and overlapping liabilities beyond the original capture fail closed for
review. More than 100 dispute resources for one payment also requires review;
the bounded query never silently truncates money.

The final transaction validates the immutable original recharge journal, resolves
the canonical financial owner, applies only the liability delta and commits wallet,
compensating ledger, notification and projection together. Shortfalls create debt;
liability reductions cancel debt first, then restore eligible cash/pending cash.
Promo and Host earnings are untouched. A forfeited late capture was never credited
and creates no Caller debt. Existing managed refunds retain their original cash
compensation and provider obligation rather than being debited again.

For a payment whose original Caller was deleted, liability reduction cancels
remaining canonical debt up to the reduction and forfeits the surplus. Closure
records retain cumulative late forfeiture, and a zero-cash compensating ledger
entry explains it. A persisted per-payment forfeiture reserve is consumed before
collecting again after a later loss, preventing loss/win/loss double collection.
Existing mobile detail components expose the safe numeric forfeiture fields;
zero cash movement displays `₹0.00`. No original receipt/journal is rewritten.

Current financial readers may call
`POST /api/v1/admin/payments/financial-events/:eventId/reconcile` with an empty
body. The operation is audited, bound to the stored event/resource/payment and
limited to a 30-second manual-check cooldown. It accepts no balance, recipient or
provider-action override. `CHECKED` confirms current accounting, not receipt of a
bank refund, acceptance/contestation of a dispute or voluntary-refund approval.
`PENDING`, `BUSY` and `REVIEW` remain honest intermediate outcomes. A cooldown
response does not relabel a prior check as a new success.

Admin pending/all history and existing wallet inspection show checked status,
current deduction/time, actionable review failures and the current Caller after
re-registration. Confirmed accounting refreshes the ledger without resetting
unrelated workflow state. Client deadlines, unmount/session cancellation and
shared busy guards prevent duplicate clicks and stale display updates.

The recovery monitor now exposes `stalledFinancialRecovery` and
`financialReviewRequired`, including quarantined legacy events, through the
existing health/log path. Financial-resource identity, due-work, status and
payment/kind indexes and event resource/review/bootstrap indexes are additive
production preflight requirements. The indexed local regression checks bounded
lookups among 1,500 terminal resources; it is not a production capacity test.

See [batch 30 verification and screenshots](evidence/dev-qa/readiness-batch30-2026-11-21.md).

### Batch 128: current-session admission and original-credit evidence

New refund requests, proposals, rejections and both approval phases require the
acting account's current session inside the writing transaction. Caller intake
reuses the mobile account/session fence. Financial Admin actions reuse the
transactional Admin role/session fence already used by payment recovery. Its
shared implementation preserves the recovery role list and audit boundary;
voluntary refund writers remain limited to Finance and Super Admin.

The writing transactions explicitly use snapshot reads and majority writes.
Revocation or role changes that win a concurrent write force a retry and denial;
provider checks remain outside retried transactions. The final money transaction
rechecks the approving session after those checks. Signing out a proposer does
not invalidate their otherwise eligible proposal. An already approved provider
obligation continues through recovery even after the approver signs out.

Original-credit eligibility now reads the raw ledger evidence through the same
bounded indexed lookup. It requires a scalar owner, exact key and original
payment reference, completed recharge type/status, the exact numeric amount and
consistent safe nonnegative balances. Array matching and hydration cannot supply
missing proof. The existing public blocked reason remains; no damaged credit is
rewritten. Intake and final approval both use this check.

The initial session reproduction fails thirteen cases and passes two controls.
The raw-credit reproduction fails nine and passes three controls. After the
corrections, the focused HTTP/JWT/MongoDB run passes all 179 selected cases,
including transaction conflicts, expiry/replacement, final-credit rechecks and
healthy post-logout recovery. These are disposable local database tests with
controlled provider/Redis boundaries, not live provider acceptance.

The complete backend command passes 4,863 cases but fails two existing
resource-sensitive cases, with 57 Redis cases explicitly deferred. An index-plan
fixture exceeds the default five-second test deadline; native push-budget
operations exceed their one-second server budget during concurrent admission.
Both cases pass isolated, then both complete fixtures pass all 516 cases with the
normal timeout and unchanged source/assertions. The failed full command remains
failed. Reliable whole-run capacity/timing acceptance remains open in M01/M22;
passing observations from different runs are not a single green release gate.

No mobile or Admin design, public endpoint, schema, index, dependency, amount,
debt rule, promotional allocation or closure forfeiture changes. The approved
24-hour unlinked voice-retention policy remains. Final checks and review are
recorded in [batch 128 evidence](evidence/dev-qa/readiness-batch128-2026-11-24.md).

### Remaining release gates and operational limits

The approved accounting/request/review/recovery paths are connected in this
checkout. No confirmed code defect remains from this batch's scoped review.
M10 remains **in progress for release acceptance**, not release ready:

1. Complete approved Razorpay sandbox/native checkout, provider dispute/refund
   fixtures and signed webhook delivery, plus Android/iOS process-death and
   device-switching acceptance. Local provider doubles do not establish this.
2. Run deferred real-Redis acceptance, compatible mobile rollout, reviewed
   additive index/keyring rollout, production-scale recovery/load checks, alert
   routing and release/security review. No production operation is authorized by
   this document. Global Knip and reliable whole-run gates remain separate and red.
3. Finance must resolve unmatched payments, conflicting/corrupt records and
   overlapping provider liabilities through provider investigation and an approved
   targeted repair when needed, then recheck. The app does not invent an arbitrary
   balance adjustment or accept/contest bank disputes on an Admin's behalf.

## Provider references

The intake follows the official [dispute event payloads](https://razorpay.com/docs/webhooks/disputes),
[refund events](https://github.com/razorpay/markdown-docs/blob/master/payments/refunds/subscribe-to-webhooks.md)
and [duplicate/out-of-order webhook contract](https://github.com/razorpay/markdown-docs/blob/master/webhooks/validate-test.md).
The [official dispute read contract](https://github.com/razorpay/markdown-docs/blob/master/api/disputes/fetch.md)
and [SDK resource](https://github.com/razorpay/razorpay-node/blob/master/lib/resources/disputes.js)
support the authenticated `GET /disputes/:id` reader. The examples distinguish
`amount` from `amount_deducted` and include `respond_by`; projection validates the
numeric deduction rather than substituting a status label. No provider dispute
action, real refund or production operation has been performed.

Batch 27 exact local checks, screenshots, the corrected ledger refresh and
remaining engineering are in [the evidence report](evidence/dev-qa/readiness-batch27-2026-11-21.md).
