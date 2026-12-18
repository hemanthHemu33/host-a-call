# Caller Settings and account management

The existing Caller Settings and Delete account screens retain their layout. Motion remains on-device; Notifications, support, logout, and version use their existing connected services. FAQs now load Caller-specific answers from `GET /api/v1/support/tickets/faqs`. Live deletion uses backend data, not the old local request state.

`GET /api/v1/auth/caller/account/deletion` returns the Caller’s cash and promotional balances and blocks deletion while a call is active or its terminal effects remain unsettled. The screen shows both forfeitable amounts and explicitly says that neither is refunded. A second confirmation sends those exact displayed amounts and `caller-deletion-v1` to `POST /api/v1/auth/caller/account/deletion`. Changed amounts return 409 so the Caller must review them again. There is no admin approval or pending state in the live flow.

The backend reserves Caller call admission in Redis and rechecks call and wallet state inside a MongoDB transaction. Closure zeros the wallet, writes an immutable negative forfeiture transaction, anonymizes the Caller profile, marks the User deleted, stores a closure audit with a hashed session ID, revokes all auth sessions and notification device tokens, and releases the reservation on rollback. A keyed one-way phone fingerprint on the deleted User record prevents a later signup using the same phone from collecting the first-time ₹15 credit again. `CALLER_PHONE_FINGERPRINT_KEYS` is a comma-separated keyring: the first key signs new closures, and all keys are searched at registration. Before changing `JWT_REFRESH_SECRET`, provision the keyring in the secret store with a new dedicated key first and the old refresh secret second. Keep every retired fingerprint key needed for existing deleted accounts; their original phone numbers cannot be recovered for rehashing. The app clears the encrypted support draft, local tokens, auth state, and query cache and returns to sign-in.

Per the selected business rule, unfinished Razorpay checkout does not delay closure. A later provider-confirmed capture is marked `CAPTURED_FORFEITED` on the Payment and added to the closure’s `lateCapturedPaise` audit total. It is idempotent on webhook retries and never reopens or credits the wallet. Closure schedules all outstanding orders for reconciliation. A bounded minute scan claims due orders, checks whether their caller closed, and fetches Razorpay payments for the order. Captures use the same transactional finalizer as checkout and webhooks. Uncaptured closed orders are rechecked daily; provider errors retry after five minutes. Historical payment and ledger records remain for accounting.
The named `payment_reconciliation_due` index on `(status, closureReconcileAt, _id)` must be built before enabling the reconciliation worker at scale. The worker also recovers active-account captures and uses expiring UUID claims; it does not skip active Callers or assume that a missing callback means failure. Owner/closure checks accept both existing BSON and string account IDs. Monitor reconciliation lag and provider errors; unresolved old records need an accounting review. See [payment recovery](wallet-razorpay-integration.md#lost-confirmation-recovery).

## Verification

M10 now retains a private canonical financial identity across Caller closure and
same-phone registration. Remaining chargeback debt moves atomically to the new
Caller with immutable transfer entries; funds and late captures are still
forfeited and welcome credit is not repeated. Deletion copy explains the debt
carry-forward. Pending restoration must be confirmed and is forfeited with cash
and promo. Retained financial fingerprint keys and reviewed unique identity
indexes are startup requirements; see [M10](m10-refunds-disputes.md).

- Backend unit tests cover exact-balance confirmation, active/unsettled calls, call admission exclusion, zero-balance closure, idempotent late capture, webhook-free reconciliation, and fingerprint key rotation.
- Mobile API tests cover authenticated state and exact-amount requests. Run mobile typecheck/lint and backend build after changes.
- A device run needs a disposable Caller on a nonproduction backend with MongoDB transactions, Redis, and Razorpay sandbox. Check Settings, FAQs, blocked/eligible deletion, stale balance rejection, sign-out after closure, and a sandbox late-capture webhook. Do not delete a real account or use a real order.

## Release limitation

Approved Terms, Privacy Policy, Community Guidelines, retention periods, legal entity and contact details, and final forfeiture wording are still pending. The live legal screen shows an unavailable state. Historical financial, support, safety, and call records remain under existing operational retention; do not claim full data erasure until the policy and erasure workflow are approved.

A full uncredited overflow refund committed before closure remains an owed provider obligation, separate from forfeitable wallet cash/promotion. It does not block immediate closure or become late-capture forfeiture. See [M09 refund operations](m09-payments-operations.md).
