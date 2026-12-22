# Host Settings and account management

## Connected behavior

The existing Host Settings layout is retained. Motion stays on-device, Notifications uses the connected notification service, Logout revokes the current backend session, and the version label comes from Expo app configuration. FAQs opens the shared support screen with Host-specific answers from `GET /api/v1/support/tickets/faqs`. Host support tickets use the existing one-request, one-resolution API and local encrypted draft storage. The API accepts both authenticated mobile roles, checks linked-call ownership by the requester's role, and keeps every ticket scoped to its requester. The admin support queue labels Caller versus Host and sends resolution notifications to the correct role and Host ticket route.

Host Delete Account opens a Host-only screen and uses `GET /api/v1/auth/host/account/deletion` for fresh eligibility and exact forfeiture values. The confirmation sends `POST /api/v1/auth/host/account/deletion` with that amount and `host-deletion-v1` copy version. A mismatch requires the Host to review the new balance. No admin approval is needed. A live call, unsettled terminal call, in-progress RazorpayX payout, or reserved payout amount blocks deletion. Available and pending earnings are forfeited, including amounts below the ₹500 withdrawal minimum, as selected for this product. A completed payout remains in the historical ledger.

Deletion first reserves Host presence in Redis so another session cannot go online or accept a new call. A MongoDB transaction then anonymizes the public Host profile and application, zeros eligible earnings, marks pending earnings entries settled, writes a negative account-closure ledger entry, stores the confirmed amount and a hashed session identifier in `HostAccountClosure`, revokes all auth sessions and notification device tokens, and marks the user `DELETED`. The phone number becomes a non-phone tombstone so that it is no longer stored on the user record. KYC media is scheduled for the existing storage cleanup worker; voice introductions are retried by the Host account cleanup worker. Failed transactions release the Redis deletion reservation and leave the account active.

## Validation and boundaries

- Test eligibility with zero, available, pending, and reserved earnings; active and unsettled calls; and each nonterminal payout status.
- Test stale confirmation amounts, duplicate requests, transaction rollback, session revocation, caller access denial, and Host ticket ownership and admin resolution routing.
- On a disposable signed-in Host device, inspect Settings, FAQs, support submission and resolution, logout, blocked deletion, and eligible deletion. Do not use a real account or payment.

## Pending release requirement

Approved Terms, Privacy Policy, and Community Guidelines are not yet supplied. The live app shows an honest unavailable state instead of the old mock-stage legal text. The legal entity, address, contact, governing location, retention periods, and approved treatment of forfeited earnings must be finalized before release. Historical financial, support, safety, and call records currently remain for operational/accounting purposes; an approved retention and erasure policy is needed before claiming full data erasure.
