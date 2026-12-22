# M09 Caller payments, recovery and overflow refunds

Updated 2026-11-24. M09's scoped engineering review and complete local backend
Jest/CLI checks pass. External acceptance and global quality gates remain; this
is not a production release certificate.

## Recharge creation and recovery lifecycle

Batch 121 confirms and fixes mobile recharge request races. A mounted form keeps
its original Caller ID, role and credential generation. Field edits and unrelated
redraws cannot adopt replacement credentials. Existing focused-operation guards
prevent stale or duplicate actions; leaving the screen aborts transport and stops
late navigation or query invalidation. The shared operation exposes its existing
abort signal, while payment transport retains its thirty-second deadline and
token-refresh policy. Ordinary failures have no automatic mutation retry.

Local intent reads, creation and matching removal are serialized per Caller.
Concurrent attempts reuse one durable UUID, conflicting amounts cannot replace
it, and a successful old request or definite 422 rejection cannot delete a newer
intent. Independent accounts are not serialized together. Failed writes release
the queue and leave the failure visible. Uncertain responses retain the original
intent for recovery. This is in-process ordering around durable AsyncStorage;
the backend remains authoritative for financial idempotency across devices.

The original request recovery cards capture the same owner/session, forward
cancellation and validate the recovered response's Caller and amount before
clearing local state or opening checkout. Late completion after blur, account
replacement or unmount cannot open checkout. No screens, layout, money policy,
provider payload, backend endpoint or database schema changes in this batch.

See [batch 121 verification](evidence/dev-qa/readiness-batch121-2026-11-24.md).
These client regressions do not certify backend admission or Admin recovery.

## Backend recharge admission

Batch 122 passes the JWT-verified session ID internally through the existing
create-order endpoint. Before accepting a new intent or a Caller retry, a
snapshot/majority transaction rechecks the active Caller session and role,
fences the account, proves scalar and unambiguous Caller profile ownership,
checks closure, joins financial-identity binding and checks wallet integrity and
cash capacity. The original request ID and amount remain immutable. A race with
a writer on the previous version may retry admission once; the stored receipt
remains fixed across retries. There is no new client session field or schema.

Financial identity can join the caller's existing transaction; other callers
retain the existing standalone path. A failed intent write or rejected capacity
check rolls back lazy identity binding and the account fence. Independent
accounts use separate document fences. This does not reserve pending checkout
amounts or change the approved overflow-refund policy.

Provider I/O starts after the intent commits. An accepted intent remains
recoverable after sign-out or later suspension, while a revoked device cannot
admit a new request. Existing closure checks, capture settlement, refund/debt
accounting and late-capture forfeiture remain unchanged.

The historical batch 122 full backend run fails with 4,448 passing, 78 failing and 57 deferred Redis
cases. Of the failures, 75 are setup-hook timeouts, two are CLI subprocess
deadlines and one is module startup. The unchanged isolated rerun passes 77 and
still fails the five-second module-startup limit. Fixture corrections parallelize
independent wallet setup/cleanup and use explicit cold-start budgets: twenty
seconds for affected setup/startup, forty-five seconds per summary CLI command
and a matching bounded journey allowance. Production I/O/transaction deadlines
and all business assertions stay unchanged.

The final selected verification passes 101 cases, including every original
failure and all twenty-five new cases; 682 cases are filtered by the explicit
test-name selection. This does not turn the previous full command green. A fresh
complete gate was still required at that checkpoint. Batch 127 now supplies a
fresh complete Jest gate with 4,832 passes, zero failures and the same 57 deferred
Redis cases, plus 17 passing CLI cases. Its scoped receipt engineering review is
complete; native/provider and operational release acceptance remain.
Batch 123 addresses the Admin recovery boundary below; batches 124–127 complete
the scoped raw financial-data review. See
[batch 122 evidence](evidence/dev-qa/readiness-batch122-2026-11-24.md).

## Stored recharge evidence and idempotent recovery

Batch 126 validates raw stored intent evidence during admission, recovery and the
final checkout response. Mongoose hydration must not turn malformed amounts,
owners or identifiers into acceptable financial evidence. Invalid or ambiguous
recovery requests enter `REVIEW`, release their lease and stop automatic retries;
their original amount, owner, request, receipt and order are retained. Caller
admission returns an integrity error instead of opening another checkout.

UUID letter-case variants identify the same recharge. A bounded two-record
aggregation detects BSON/string owner aliases and duplicate requests with the
matching case-insensitive collation. String/array intent owners remain invalid;
there is no automatic data conversion or merge. Historical uppercase UUIDs and
their original receipts are preserved when valid. Provider calls remain outside
the admission transaction and use the original amount and receipt.

Before rollout, provision the additive, nonunique
`payment_intent_owner_request_compat` index on `{ userId: 1, requestId: 1 }` with
`{ locale: 'en', strength: 2 }`, without hidden, sparse or partial options. Keep the
existing unique binary request index. Startup validates the exact compatibility
index and fails closed if it is missing or unsafe. The application does not
create, drop or synchronize production indexes. Deploy compatible API/worker
versions together so an old writer cannot create another UUID-case variant.
The lookup is hinted, limited to two records and capped at five seconds.

Raw payment evidence must match before an intent becomes `RECORDED`. Recovery
sets timestamps only when inserting a payment and leaves existing records intact,
including rejected records. The public checkout response, provider creation
payloads, accepted-request recovery after sign-out, closure handling, cash/debt
accounting and forfeiture rules remain unchanged.

Receipt validation follows the provider's
[40-character ASCII receipt contract](https://razorpay.com/docs/api/orders/create/).
This is a local regression correction, not external-provider acceptance. See
[batch 126 evidence](evidence/dev-qa/readiness-batch126-2026-11-24.md).

## Raw ledger replay and payment binding

Batch 127 reads saved credit, promotion, debit, cash reversal/restoration, refund
and repayment receipts before Mongoose hydration can cast values or apply defaults.
The shared reader uses the existing idempotency lookup, the same transaction
session and a five-second ceiling. Each workflow validates its original owner,
key, reference, amount, completion and accounting evidence against the raw record.
Array metadata and malformed ownership cannot be treated as historical defaults.
Valid receipts are hydrated only after validation so callers retain the existing
document interface. New financial mutation branches and allocation rules remain.

Call debit replay also requires nonnegative safe balance endpoints, consistent
signed arithmetic, a completed receipt and collection no greater than the original
request. Valid unmarked historical funding stays unknown; no cash/promotional split
is invented. A corrupt replay cannot spend again or stand in for a confirmed
recharge. The existing HTTP reconciliation response remains pending if finalization
fails, with durable recovery metadata and no success notification.

Before recording a recovered intent, its raw payment must have the exact scalar
order and `recharge:<orderId>` key and a known payment status. Valid existing
`CREATED`, `CAPTURED` and `FAILED` records can be linked without modifying the
payment or creating another provider order. Mismatches retain the original request
for recovery and leave the financial record unchanged. No automatic data repair,
balance rewrite or new index is introduced. See
[batch 127 evidence](evidence/dev-qa/readiness-batch127-2026-11-24.md).

## Admin recovery admission

The existing order, intent and financial-event recheck actions, plus audited
wallet integrity inspection, recheck the saved active Admin role and current
unexpired session before accepting work. A snapshot/majority database-only
transaction fences the Admin and session documents and persists the existing
audit atomically. Revocation or role removal before admission rejects recovery;
audit persistence failure rolls back both fences and starts no recovery work.
Provider I/O remains outside the transaction. A recovery accepted before later
revocation can finish its existing financial obligation.

The four existing allowed roles remain Super Admin, Finance, Operations and
Fraud/Risk. This does not change the separate two-financial-Admin rule for
voluntary refunds. Routes, request/response mapping, audit payloads, UI and
financial rules remain unchanged. Database operations retain five-second query
ceilings and the transaction helper's ten-second retry budget.

The real local HTTP/JWT/Mongo reproduction fails 36 changed-session/role cases
before the fix, with 16 healthy cases passing. Final verification passes all
315 reconciliation cases and 39 related Admin authentication cases, including
59 new regressions. The matching indexed session lookup examines one key and
one document among 1,000 unrelated sessions; this is not capacity certification.
See [batch 123 evidence](evidence/dev-qa/readiness-batch123-2026-11-24.md).
The raw financial-data review and fresh complete gate that remained at this
checkpoint are now covered by batch 127.

## Raw wallet integrity

Batch 124 confirms that Mongoose hydration can cast stored strings/booleans or
apply defaults before balance checks. The original expanded local reproduction
fails 40 cases and passes two across wallet display, recharge admission and
capture recovery. Malformed persisted data is the prerequisite; no public
arbitrary database-write capability is demonstrated.

The shared wallet integrity check now reads at most two owner-matching records,
selects only the required accounting/ownership/expiry/version fields, uses the
existing transaction session and keeps its five-second query ceiling. It checks
raw scalar ownership, record identity, ambiguity, required cash/promotional
balances and integer version data before allowing work. Missing optional debt,
pending-restoration and version fields retain their existing legacy defaults.
An unsaved new wallet is permitted; an existing wallet missing during validation
requires review. Wallet display uses the validated raw snapshot.

The same check protects credits, promotional credits, call admission/debits,
reversals, refunds and debt transfer. Rejected capture recovery remains pending;
malformed wallets do not trigger capacity refunds. No stored money is coerced,
repaired, reset or automatically merged. The existing Admin inspection reports
`INVALID_OWNER` and `INVALID` owner encoding for malformed ownership. Its updated
client accepts that status using the existing layout and inspection flow. Ship
the compatible Admin client with the backend; older clients safely reject the
new diagnostic rather than confirming the wallet is healthy.

Relevant verification passes 1,331 backend cases in fourteen suites plus 222
Admin cases. This includes 87 new backend cases and one Admin case, with all
1,244 previous selected backend case occurrences retained. The raw read's cloned
execution plan examines one document and at most three keys among 1,000 unrelated
wallets. BSON and legacy string ranges may inspect their boundary keys; this
does not certify production load or the full backend gate. See
[batch 124 evidence](evidence/dev-qa/readiness-batch124-2026-11-24.md).
Batch 127 now covers the receipt review and complete gate pending at this checkpoint.

## Legacy wallet-owner case and index readiness

Batch 125 confirms that a case-sensitive lookup can miss an uppercase legacy
wallet owner or one member of a duplicate set. The original local reproduction
fails fifteen cases and passes one. Wallet reads, lazy identity binding or capture
could create a second wallet or use an incomplete record set, while Admin
inspection could report no wallet or a healthy single wallet.

Owner lookups now use the existing `referral_wallet_owner_compat` index with its
reviewed English strength-two collation, the current transaction session and a
five-second ceiling. Bounded raw reads detect case variants and duplicates.
Canonical BSON and lowercase-string owner records remain supported. Uppercase
account-ID inputs continue resolving to the same Caller; unsupported stored
owner strings require financial integrity review. No owner IDs or balances are
rewritten or merged.

Wallet creation uses a compatibility lookup first. Financial identity checks
wallet ownership before a cached binding can return or a lazy binding can write.
Debt transfer checks for legacy matches before concluding there is no source
wallet. Existing deletion, capture and financial workflows retain their original
rules; failed integrity checks leave the account, debt and wallet money intact.
Admin inspection reports the existing invalid-owner or duplicate status using
the current UI contract.

Payment startup verifies the exact index name/key, visibility, non-unique,
non-sparse, complete coverage and matching collation semantics. Missing or unsafe
metadata prevents payment enablement. The gate reads metadata with a five-second
ceiling and performs no index creation or deletion. Provision and inventory the
reviewed existing index/data through the approved rollout process before release.

Relevant regression passes all 1,372 cases in fourteen backend suites, including
all 1,331 previous selected case occurrences and 41 new cases. The existing wallet
query-plan regression also passes with the hinted compatibility query. See
[batch 125 evidence](evidence/dev-qa/readiness-batch125-2026-11-24.md).
Batch 127 now covers the receipt review and complete gate pending at this checkpoint.

## Business and persistence

Recharges remain whole rupees ₹20–₹10,000, with a ₹10,000 cash-wallet cap.
Promotional credit does not consume recharge capacity. A provider-confirmed
capture that cannot fit becomes a **full normal refund**, with no partial credit,
wallet debit or recharge ledger entry. Later capacity cannot change this decision.
Only the typed wallet-capacity error permits a refund; database, notification,
lock, malformed-provider or wallet-integrity failures do not.

Provider `Payment.status` stays `CAPTURED`. `creditDisposition` distinguishes
`WALLET` and `REFUND`, preserving the legacy finalizer's no-second-credit barrier.
The existing `accountClosureForfeited` flag retains its separate meaning. Refund
key, receipt, exact stored request, provider ID, queued timestamp, next check,
claim, lease and safe failure code live on the same durable payment document.
The capture decision and notification commit atomically in a retryable DB-only
transaction. Provider requests occur afterward, outside the transaction.

Refunds progress `QUEUED → SUBMITTED → PROCESSED`; failed or ambiguous outcomes
remain `REVIEW`. Processed is terminal. Duplicate/reordered signed webhooks and
late worker errors cannot downgrade it. Lost responses trigger an authoritative
read and retries reuse the original key and unchanged stored payload. Unrelated
or partial refunds stop automatic submission for investigation.

Closed-account late captures retain the approved forfeiture behavior. A refund
obligation committed while active is not wallet money: it remains owed after
immediate closure and does not block deletion. No historical balances are merged
or rewritten automatically.

`PaymentOrderIntent` records Caller, UUID request ID, immutable amount/receipt,
provider order ID, `NEW/UNCERTAIN/RECORDED/REVIEW` state, lease and next check before
any order POST. Replays recover the original order. Unknown responses use receipt
lookup; any POST retry uses the identical unique receipt and payload, never a new
receipt. A recorded provider ID survives payment-record persistence failure.
Closed-account recovery can record a previously created order but does not submit
a new provider order. New requests for a closed account are rejected.

## HTTP contract

All paths below use `/api/v1`. Protected responses use private/no-store.

| Actor           | Method and path                                  | Behavior                                                                                                                                                                                                                                                                                      |
| --------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Caller          | `POST /payments/create-order`                    | `{amountInr, requestId}`; UUID v4 persisted on the client before submission. Optional server-generated ID preserves older clients. New clients reuse the original ID after uncertainty. Capacity rejection before creation is 422; the client can safely clear that unsubmitted local intent. |
| Caller          | `GET /payments/orders?cursor=…`                  | Owned uncredited/failed orders and refund receipts, 25 rows and an opaque descending cursor; credited recharges remain in wallet activity.                                                                                                                                                    |
| Caller          | `GET /payments/intents?cursor=…`                 | Owned unresolved creation requests, 25 rows.                                                                                                                                                                                                                                                  |
| Caller          | `GET /payments/orders/:orderId`                  | Recorded financial status, public checkout key and nullable cooldown.                                                                                                                                                                                                                         |
| Caller          | `POST /payments/orders/:orderId/reconcile`       | No financial body. Rechecks the original capture or already-authorized refund obligation.                                                                                                                                                                                                     |
| Caller          | `POST /payments/verify`                          | Existing signed callback; validates provider ID/order/full amount/INR/capture. `success` is true only for wallet credit.                                                                                                                                                                      |
| Provider        | `POST /payments/webhook`                         | Existing raw-body HMAC; accepts capture and refund created/processed/failed events.                                                                                                                                                                                                           |
| Financial Admin | `GET /admin/payments/review?cursor=…`            | Pending/uncredited payments and refunds, 25 rows.                                                                                                                                                                                                                                             |
| Financial Admin | `GET /admin/payments/intents?cursor=…`           | Unresolved creation requests, 25 rows.                                                                                                                                                                                                                                                        |
| Financial Admin | `POST /admin/payments/:orderId/reconcile`        | Audited original-request check; no amount, recipient or key overrides.                                                                                                                                                                                                                        |
| Financial Admin | `POST /admin/payment-intents/:id/reconcile`      | Audited original creation recovery.                                                                                                                                                                                                                                                           |
| Financial Admin | `GET /admin/payments/wallet-integrity/:callerId` | Audited, bounded inspection of physical wallet rows; no repair or money mutation.                                                                                                                                                                                                             |
| Financial Admin | `GET /admin/payments/health`                     | Stalled capture, overdue refund, refund review and stalled creation flags.                                                                                                                                                                                                                    |

Financial Admin means the current active `SUPER_ADMIN`, `FINANCE`, `OPERATIONS`
or `FRAUD_RISK` principal, checked server-side. Other roles and mobile principals
are rejected. Audit failure prevents operator-triggered provider access.

Public order status includes `CREATED`, `CAPTURED`, `FAILED`,
`CAPTURED_FORFEITED`, `REFUND_PENDING` and `REFUNDED`. Private signatures, refund
keys, claims and request payloads are not exposed. Caller creation request IDs
are separate from private provider refund keys.

## Existing UI and reliability

The current payment result cards display pending/processed refunds without wallet
success copy/haptics or a second checkout. No bank-posting ETA is invented. Recovery rows use readable payment/refund labels; paid recharges are not duplicated alongside their wallet ledger entries. The
existing wallet/history layout retrieves owned DB payment rows after restart or
sign-in on another device. Creation IDs and original amounts survive local
restart; malformed stored requests are not silently replaced. Account/order
scopes, cancellation, deadlines and stale-response guards protect navigation.
The existing Admin Wallet & Ledger layout hosts the recovery tables and wallet
inspection controls. No screen redesign, new navigation flow or runtime mock data
was introduced. Synthetic records/provider doubles exist only in QA fixtures.

Capture recovery scans at most 50 candidates; creation/refund workers at most 25.
Runs stop claiming after 45 seconds. UUID claims expire after 60 seconds and stale
acknowledgements cannot clear a replacement claim. Explicit provider checks have
a 30-second per-order cooldown. HTTP reads and POSTs use an eight-second abort,
redirect rejection and a one-megabyte streamed-response limit.

Every production payment-provider request shares a Mongo-backed per-minute
budget across API/worker instances, using Mongo's clock.
`RAZORPAY_PAYMENT_REQUESTS_PER_MINUTE` defaults to 60; valid integers are
1–100,000. Configure below the approved merchant quota and validate throughput.
The monitor emits `PAYMENT_RECOVERY_STALLED` every five minutes for capture
failures, queued refunds or unknown creations older than 15 minutes, or refund
review states. Monitor read failure emits `PAYMENT_RECOVERY_MONITOR_UNAVAILABLE`.
Connect these events to deployment alert routing; no external monitor was changed.

Readiness batch 94 adds a PAYMENT_RECOVERY_CHECKED successful heartbeat, shared
in-flight status reads, failure-drain behavior, explicit existing index hints and
production metadata verification. It keeps all six flags, the fifteen-minute
threshold and every financial rule. Failed observations now return a safe 503.
The scheduled observer uses the existing five-minute Cron convention with local
overlap protection. No new index, dependency or UI is introduced. See the
[payment monitoring runbook](payment-recovery-monitoring.md) for exact probe keys,
hosting-platform missing-heartbeat rules and unverified acceptance gates.

## Release and exception handling

M10 now records a captured recharge's `debtRepaidPaise` and
`walletCreditedPaise`. Cash repays recorded chargeback debt first; only the
remainder becomes available cash. The original full recharge and separate debt
repayment ledger remain visible. An all-debt repayment is a confirmed payment,
not a wallet overflow refund. Use this allocation when investigating a capture;
do not assume the whole provider amount increased spendable cash. Promotional
credit and closed-account late-capture forfeiture remain unchanged. See the
[current M10 scope](m10-refunds-disputes.md) for connected authoritative accounting
and remaining acceptance gates.

Every unsubmitted refund, including automatic overflow, now honors a pending
financial-event review hold. An already submitted obligation can still be read
and confirmed. A verified zero-liability resolution with no other pending event
requeues only an obligation never submitted, using its original key/body. No
second cash debit or replacement refund is created. Monitor output also includes
stalled financial reconciliation and integrity-review flags.

1. Review/provision additive schema indexes before enabling payments. Production
   disables automatic index creation. Startup checks Payment, intent,
   financial-event, financial-resource, financial-lock, refund-request, wallet and ledger indexes and fails closed if missing,
   including when the provider is disabled because M10 request intake can write.
   The checker
   never builds, drops or synchronizes indexes. Preflight legacy duplicates before
   building unique provider-payment/refund/receipt indexes. No production index
   or financial-data operation was performed here.
2. Deploy compatible API/workers together. An older API can mislabel a provider
   capture as credit; do not roll back over refund obligations. Prefer forward
   repair and retain all original provider IDs/keys and financial records.
3. For uncertainty, check the existing order/refund ID and original receipt.
   Never reset a key, issue a blind replacement or mark money refunded without
   authoritative provider evidence. A failed refund remains owed in `REVIEW`;
   Finance investigates with the provider. M10 now connects credited-wallet full
   refunds through two distinct financial Admins and the same durable dispatch.
   M10 authoritative external reversal/dispute accounting and operator rechecks
   are connected; provider conflicts remain held for investigation.
4. Duplicate BSON/string wallets block wallet reads/credits/debits. Use audited
   inspection, compare ledger/provider evidence, prepare a targeted repair and
   obtain approval before changing data. Do not add balances or delete history.
5. Complete real Razorpay sandbox/native checkout and signed webhook acceptance,
   Android/iOS process-death/device switching, real Redis, reviewed index rollout,
   alert routing and production capacity validation before release approval.
   The local indexed scan test uses 1,500 terminal rows; it is not million-user
   capacity proof.

The adapter follows the [official refund idempotency contract](https://github.com/razorpay/markdown-docs/blob/master/api/refunds/normal-refunds-idempotent.md),
[unique order receipt contract](https://github.com/razorpay/markdown-docs/blob/master/api/orders/create.md),
[receipt lookup](https://github.com/razorpay/markdown-docs/blob/master/api/orders/fetch-all.md)
and [refund read contract](https://github.com/razorpay/razorpay-node/blob/master/documents/refund.md).
No refund-key retention duration is invented or borrowed from RazorpayX.

See [batch 24 evidence](evidence/dev-qa/readiness-batch24-2026-11-21.md).
