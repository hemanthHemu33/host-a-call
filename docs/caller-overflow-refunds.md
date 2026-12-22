# Caller payments that cannot be credited

Status: implemented in M09 on 2026-11-21. The requirements below remain the
acceptance contract. See [implementation and operations](m09-payments-operations.md)
and [batch 24 evidence](evidence/dev-qa/readiness-batch24-2026-11-21.md) for current
checks and external acceptance limits. No real money movement is authorized here.

## Approved rule

On 2026-11-21 the user selected **refund the uncredited payment** when an active
Caller's captured payment cannot fit within the ₹10,000 cash-wallet cap. Do not
hold it for later wallet credit, partially credit it, increase the cap or forfeit
the active Caller's payment. Refund the full captured amount through the provider.
Existing closed-account late-capture forfeiture remains unchanged.

The batch 23 checkpoint predates this answer. Batch 24 replaces its old
retry-for-credit behavior and assertion with the approved full-refund obligation.
Local regression checks are separate from real-provider/native acceptance.

## Required implementation

1. Distinguish the wallet-capacity business error from persistence, notification,
   lock and provider failures. Only a verified captured payment that has not been
   credited is eligible. An exception alone must never authorize a refund.
2. Inside the capture transaction, check closure first and commit the full refund
   obligation with immutable source/payment/amount/INR details and a stable UUID
   request key. No wallet debit, recharge ledger row or partial credit is created.
   A committed refund cannot later switch to wallet credit if capacity frees up.
3. Separate provider capture from wallet disposition. Preserve compatibility so
   an older finalizer cannot credit an obligation already committed to refund.
   Distinguish credited, forfeited and refund-required captures without labeling
   a refund as forfeiture. Keep provider requests outside Mongo transactions.
4. Use a durable refund record, expiring UUID claims, bounded provider requests
   and the same stored payload/key for an uncertain retry. Validate full amount,
   INR, payment ID, provider ID and request identity. A timeout or absent receipt
   never proves success or authorizes a new request key.
5. Signed refund webhooks and reconciliation must handle response loss,
   duplicates, reordered events and process crashes. Processed state cannot be
   downgraded by a stale event. Ambiguous/failed outcomes remain visible for
   investigation and audited recovery.
6. A refund obligation committed while the Caller is active stays distinct from
   forfeitable wallet money if the account later closes. Preserve immediate
   Caller closure and completion of already owed/provider-started refunds; never
   recreate wallet credit or cancel an uncertain external transfer blindly.
7. Extend owned order status and existing mobile result components with clear
   refund-pending/processed states. Do not show a wallet recharge success, reopen
   checkout or invent a bank-posting ETA. Preserve layout and account isolation.
8. Add bounded Admin visibility and audited recovery using existing financial
   patterns. A status check cannot override amount/recipient or create a second
   refund. General credited-wallet refunds/disputes remain broader M10 work.
9. Replace the old capacity-retry assertion and add provider, real-Mongo
   transaction/concurrency, HTTP/webhook, Admin and mobile cases. Prove that later
   capacity cannot turn refund into credit, and preserve closed-account handling.
   Sandbox/native acceptance stays a separate gate; use no real orders.

## Provider contract checked

Razorpay documents normal refund creation with `X-Refund-Idempotency`, a stable
key and unchanged payload. Concurrent identical requests may return 409. The
documentation does not establish a retention duration here; do not borrow the
separate RazorpayX payout-key lifetime or invent refund-key replacement rules.
[Official refund idempotency contract](https://github.com/razorpay/markdown-docs/blob/master/api/refunds/normal-refunds-idempotent.md).

Refund reads/statuses are documented separately. Confirm only validated provider
results; provider processing does not promise immediate bank posting.
[Official SDK refund contract](https://github.com/razorpay/razorpay-node/blob/master/documents/refund.md).

No real provider order/refund, deployment or dependency installation was used.
The approved rule is implemented; the remaining release gates are recorded in
the current operations and evidence documents.
