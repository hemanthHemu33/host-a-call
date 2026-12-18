# Host bank and UPI validation recovery

Updated: 2026-11-21. Batch 36 implementation; live-provider and production
acceptance are separate gates.

## Flow and financial boundaries

Host screens/routes are unchanged. A submitted validation stays pending while
its receipt is unknown. Recovery makes GET requests and never creates a replacement
validation or payout. Automatic matching requires the same attempt note and fund
account; existing provider/name/status checks decide verification.

Admin reset still requires an aged attempt and explicit confirmation that no
validation was accepted. A partial history search returns 409 with a progress
message and preserves the method/attempt. The same action can continue the search.
A matching receipt requires the existing attach-ID workflow. Absence alone never
automatically resets a method or proves that money was not sent. Withdrawal
holds, forfeiture, allowances, payout idempotency and roles are unchanged.

## Durable traversal

`payout_validation_workers` contains one BANK and one UPI record per Host profile
collection, keyed `<profile collection>:BANK` or `:UPI`. Fields are `_id`, `cursor`
(last fully considered profile ObjectId or null), `ceiling` (fixed upper profile
ObjectId for this cycle, or null), `claimId` (worker token or null)
and `leaseUntil` (Date or null). Test collection names isolate disposable fixtures.
No bank number, UPI address, name or provider body is stored here.

An atomic pipeline acquires a ninety-second lease using MongoDB time. Position
updates require the same token and an unexpired lease; release requires the token.
An expired worker cannot advance or release a replacement owner's position.
A stopped worker's lease can expire normally. Corrupt positions fail safely and
need authorized review; they are not silently reset.

Each loop selects at most 100 approved pending/validating candidates, ordered by
`_id` after the durable cursor. It checks eligibility after this bounded query
and advances past fresh/unsubmitted/invalid-owner candidates. Fully considered
profiles checkpoint immediately. Quota denial or an elapsed claim budget leaves
the incomplete profile for the next run. End-of-queue wraps to the beginning.
Bank/UPI loops are independent; progress survives a new service instance.
Each cycle captures an indexed upper profile ID, so continuous new arrivals
cannot prevent revisiting older profiles that become eligible later. A legacy
position without a bound starts a new bounded cycle; malformed or reversed
bounds fail safely. Completing a cycle clears both position and bound.

Full candidate pages log informational continuation, not an overdue eligible
backlog. Existing lag monitoring retains its documented diagnostic meaning.
Native operations have five-second server execution bounds; loops check their
45-second budget between items. Network stalls and already-started work may end
later. This is not a hard end-to-end deadline.

## Required indexes

Four additional full, visible indexes support candidate traversal and correlated
receipt lookup. Candidate queries explicitly select their queue index:

```text
{ status: 1, "payoutMethods.status": 1, _id: 1 }
{ status: 1, payoutUpiStatus: 1, _id: 1 }
{ status: 1, "payoutMethods.providerFundAccountId": 1 }
{ status: 1, payoutUpiFundAccountId: 1 }
```

Production startup rejects missing, hidden, sparse, partial or unique alternatives.
It does not create/repair indexes. Provision reviewed indexes before deployment.
The operational collection uses ordinary MongoDB `_id` identity; application
writes may create its two state records. No production DDL or data access occurred.

## Provider search checkpoints

The integration uses documented date-window and offset pagination, with a maximum
page size of 100. See
[Razorpay's API contract](https://razorpay.com/docs/api/x/account-validation/fetch-all-transactions/).
One invocation makes one GET. The former 2,000-record loop ceiling is removed.

Progress is optional `payoutMethods[].verificationSearch` or
`payoutUpiVerificationSearch`: `attemptId`, `fundAccountId`, exact `startedAtIso`,
`fromEpoch`, `toEpoch`, and `skip`. A different attempt restarts its own search;
invalid metadata is rejected before claiming a check. Public payout-method
responses exclude checkpoints.

An offset page retains its upper date bound. A full unmatched page advances by 100. Finishing an old window creates a catch-up window with one second of overlap
and remains incomplete. A new first page captures the current upper bound. Only
a finished current window reports completion; progress then clears so a later
sweep can revisit older records that became visible late. This reduces drift;
it is not a provider database snapshot or immediate-consistency guarantee.

Oversized/malformed pages and duplicate matches fail safely. Matching proof
clears progress. Positive direct reads, callbacks, Admin attachment, reset and
new attempts clear their applicable checkpoint. Progress/reset comparisons include
the old checkpoint and method identity, preventing late pages from replacing
another attempt's progress/result. Positive proof checks method identity without
depending on cursor progress, so a concurrent page cannot discard a valid receipt.
Callback lookup requires receipt/attempt and fund correlation before selecting a
profile; a different receipt cannot replace an existing pin through its old
attempt note. Callback reads have a five-second server execution bound.
Pre-HTTP denial retains durable progress and
restores check age when storage permits; failed restoration remains an error.
Missing correlation/start data does not invent a provider check.

## Rollout and remaining acceptance

- Review/provision all four indexes before deploying. No destructive migration or
  bulk rewrite is included; missing checkpoint fields remain compatible.
- Update all replicas before relying on shared traversal/category isolation.
  Older workers do not observe these leases/checkpoints. Preserve metadata on
  rollback; do not clear reservations or reset methods to clear a warning.
- Retain webhook and manual exact-receipt recovery. Investigate corrupt metadata
  and repeated storage/lease failures through approved operations access.
- Merchant/category capacity, provider ordering/visibility, clocks, network
  behavior and live bank/UPI acceptance still need approved verification.
  Arrival above provider capacity cannot be solved by cursor paging.
- External alerts, data/index rollout, native/provider/Redis and product release
  gates remain open. No release-ready claim is implied.

See [batch 36 evidence](evidence/dev-qa/readiness-batch36-2026-11-21.md).
