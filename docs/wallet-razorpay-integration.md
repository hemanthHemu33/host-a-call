# Customer Wallet and Razorpay Integration

## Business rules

- A caller receives one ₹15 promotional credit when caller onboarding is first
  completed.
- The onboarding record, promotional wallet credit, and immutable ledger entry
  are committed in the same MongoDB transaction.
- The welcome credit uses the idempotency key `caller-welcome:<userId>` and
  covers three voice minutes at ₹5 per minute.
- A recharge must be a whole-rupee amount from ₹20 through ₹10,000 inclusive.
- Paid cash balance is capped at ₹10,000. Order creation rejects a recharge that
  does not fit the caller's remaining cash capacity before opening Razorpay;
  promotional balance does not reduce that paid-cash capacity.
- The amount captured by Razorpay must exactly match the recorded order. Cash is credited only when capacity permits; a verified overflow becomes a full refund. The
  mobile app does not calculate taxes, discounts, coupons, bonuses, or cashback.

## Production flow

The admin Wallet Ledger table reads `GET /api/v1/admin/ledger/page?limit=50`
and follows `nextCursor` with `before=<cursor>` to reach older entries. The
admin API requires an authenticated Admin and returns only display fields;
ledger metadata and idempotency keys stay private. The previous offset route
remains available for existing clients. Admin list responses use `no-store`.

1. The signed-in caller loads `GET /api/v1/wallet` and the latest 100 ledger
   entries through `GET /api/v1/wallet/transactions` with automatic one-time
   token refresh. The full archive uses caller-owned cursor pages from
   `GET /api/v1/wallet/transactions/page?limit=20&before=<cursor>`; a direct
   transaction link uses `GET /api/v1/wallet/transactions/:transactionId`.
   These responses omit internal ledger metadata and are never cached. The
   legacy offset list is bounded; new archive clients use cursor pagination.
2. The app sends `{ "amountInr": <whole rupees>, "requestId": <persisted UUID v4> }` to `POST
/api/v1/payments/create-order`.
3. The backend durably records the owned creation intent before contacting Razorpay, recovers unknown outcomes by the same receipt and returns the provider order ID plus
   the public key ID. Secret keys never reach the app.
   Before checkout, the existing result screen loads the caller-owned stored
   order; native checkout uses that DB amount and server key rather than link
   parameters. Already credited orders show their recorded result without opening
   checkout again. A currently claimed order waits for its server check.
4. `react-native-razorpay@3.0.0` opens native checkout with the provider order ID
   and amount in paise.
5. On success, the app sends the returned order ID, payment ID, and signature to
   `POST /api/v1/payments/verify`.
6. The backend validates the HMAC in constant time, fetches the provider payment,
   and checks captured status, order, currency, and exact amount.
7. Payment capture state and its wallet-credit, full-refund or closed-account-forfeiture decision are committed in one Mongo
   transaction under a Redis lock. Checkout and webhook finalization use the same
   `recharge:<orderId>` idempotency key.
8. The app invalidates and reloads payment, wallet, and transaction queries, then
   returns to the wallet or interrupted call with result haptics.
9. If confirmation is unavailable, the existing screen shows a pending result.
   Its primary action checks the original order instead of creating another
   recharge. Closing checkout does not assert that no bank debit occurred. Reads
   and confirmation are bounded, cancel on navigation/account changes and discard
   late responses. Account/order changes remount the payment flow with fresh
   local state; a late SDK callback cannot verify under the next account.

## Lost-confirmation recovery

`GET /api/v1/payments/orders/:orderId` reads only the authenticated Caller's DB
record. `POST /api/v1/payments/orders/:orderId/reconcile` asks the backend to check
that same stored order. Both enforce Caller identity/ownership and no-store.
Foreign orders return 404 before provider access. The POST accepts no amount,
capture status or payment ID assertion. It does not open a checkout, create a new
order or capture money. For an existing overflow obligation it can dispatch/reconcile only the already-authorized original refund.

Public status fields are `orderId`, `customerId`, `amountPaise`, `currency`,
nullable `paymentId`, public `razorpayKeyId`, `status` and nullable
`nextCheckAtIso`. The status is `CREATED`, `CAPTURED`, `FAILED` or
`CAPTURED_FORFEITED`, `REFUND_PENDING` or `REFUNDED`. Signatures, request/idempotency keys, leases and internal
failure metadata remain private. A public CAPTURED result is returned only after
the existing atomic wallet/ledger/payment transaction succeeds. Forfeited late
captures are not shown as active-wallet credit.

The minute worker now considers both active and closed accounts, including old
null/missing scheduling fields. Its per-run limit is 50 candidates and it stops
claiming after a 45-second budget. Each order has a UUID claim and 60-second
database lease; multiple processes cannot concurrently own the same claim. A
crashed claim expires, and an old failure acknowledgement cannot overwrite a
newer claim. Explicit pending checks are limited to one provider read per order
per 30 seconds and return a cooldown for the existing button.

Payment lookup and order/refund POSTs use the bounded transport. Payment lookup uses Razorpay's read APIs with an eight-second abort deadline,
redirect rejection and a one-megabyte streamed-response bound. Collections must
be complete, bounded and unambiguous. Capture IDs, order, INR currency and exact
integer amounts must match the stored order. Multiple captures, duplicate IDs or
mismatched responses remain pending rather than creating credit. The lookup
contract follows [Razorpay's official order-payment documentation](https://github.com/razorpay/razorpay-node/blob/master/documents/order.md#fetch-payments-for-an-order).

Confirmed capture reuses the same idempotent transactional finalizer as checkout
and signed webhooks. Retryable database-only transactions handle write conflicts;
wallet, immutable ledger, Payment and notification creation commit together.
Closed-account forfeiture stays as approved. Owner lookups accept the repository's
existing BSON/string representations, including the closure check; a stored BSON
wallet is reused rather than replaced by another string-owner wallet. Concurrent
first-wallet creation re-reads the winner after a duplicate-key race.

Uncaptured recent orders are checked after five minutes, older active orders back
off to hourly/daily checks, and closed-account uncaptured orders remain daily.
Provider/finalization failures retry after five minutes. Age alone never invents
payment failure or cancels a potential capture. No automatic capture/refund or
wallet-limit change is introduced. The existing `closureReconcileAt` field is
retained as the generic next-check timestamp for compatibility. Additional fields
are `reconcileClaimId`, `reconcileLeaseUntil`, `reconcileLastCheckedAt` and a bounded
`reconcileError` code. Provision `payment_reconciliation_due`
`(status, closureReconcileAt, _id)` before enabling this scan at scale. No production
index or data migration was run; old indexes are not automatically dropped.

## Configuration

Backend secret store:

```env
PAYMENT_PROVIDER=razorpay
RAZORPAY_KEY_ID=rzp_test_or_live_public_key
RAZORPAY_KEY_SECRET=server_only_secret
RAZORPAY_WEBHOOK_SECRET=server_only_webhook_secret
```

The mobile app needs only the Samvad API base URL. Do not add Razorpay secrets or
even a static public key to mobile environment files; the public key is returned
with each server-created order.

After installing or updating the native package, regenerate and rebuild the Expo
development client. iOS must include the supported UPI query schemes (`tez`,
`phonepe`, and `paytmmp`), which are configured in `app.config.ts`.

## Verification checklist

- Mobile unit/integration: range validation, authenticated response parsing,
  wallet/ledger mapping, native checkout options, cancellation, signed callback
  submission, one verification call, wallet query invalidation, and return-to-call.
- Backend unit/integration: welcome-credit idempotency and transaction scope,
  recharge boundary validation, forged signature rejection, provider capture
  checks, raw webhook signature, and one atomic/idempotent wallet credit.
- Build checks: mobile TypeScript/lint/tests, backend build/tests, Expo prebuild,
  Android native compile, and dependency audit.
- Environment smoke: real Razorpay test order, test payment, signed verification,
  webhook delivery, balance increment, and exactly one ledger row. This requires
  valid Razorpay test credentials and cannot be replaced by mock runtime data.

## Current implementation and release gates

Durable creation, full overflow refunds, pending-order visibility, financial Admin recovery, wallet-integrity protection, shared provider quotas and backlog health are implemented. The original UI layout/components and closed-account forfeiture remain.

See [M09 contracts, operations and rollout](m09-payments-operations.md) and [batch 24 evidence](evidence/dev-qa/readiness-batch24-2026-11-21.md). Real Razorpay/native acceptance, deferred real Redis, managed index deployment, historical-data preflight, alert routing and production capacity verification remain release gates. The local checks do not certify these external conditions; no real financial transaction was performed.
