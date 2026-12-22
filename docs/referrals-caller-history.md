# Caller referral overview and reward history

M20 readiness batch 89, 2026-11-23. The existing Caller overview/detail screens
read stored Caller pilot promises and rewards. This does not activate invitations,
processing or sharing. Host referrals remain disabled at the approved ₹100 budget,
preserving the ₹100 plus ₹100 pair. Existing closure, welcome credit, cash/debt,
refund and Host earning rules remain.

## Owner API

All paths below are relative to the existing API prefix. They require a current
Caller JWT/session and return private, no-store responses. The server derives the
owner from authentication. No account, campaign, code or qualification assertion
is accepted from the client.

| Method and path                      | Behavior                                                                                                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /referrals/me/overview           | Stored own code, applied Caller pilot code, nullable saved offer amounts, safe rules, pinned joining reward, first history page and availability flags.                               |
| GET /referrals/me/history?cursor=... | At most 20 owned records, descending immutable ObjectId order and nullable nextCursor. Page size is fixed; no unbounded limit is accepted.                                            |
| GET /referrals/me/history/:id        | One owned promise's beneficiary-specific reward, saved timeline, safe review notice and verified own wallet transaction link. A foreign and missing id receive the same 404 response. |
| POST /referrals/me/code              | Existing idempotent code-allocation contract; used only if overview finds that this Caller has no saved code. GET reads do not allocate a code.                                       |

The overview has ownerId, ownReferralCode, appliedReferralCode, history,
joinedReward, nextCursor, rewardAmounts, rules, programAvailable,
sharingAvailable, shareLink and shareMessage. A database without a saved Caller
offer returns null rewardAmounts and an honest availability rule. A database
without a Caller pilot attribution returns no joining reward; legacy Host promises
are not converted into new Caller rewards by this read path.

Program and sharing flags remain false, and public links/messages remain null.
Saved offer amounts come from validated immutable database campaign definitions.
Rules distinguish the separate ₹15 welcome credit, cash qualification, earning
window, saved referrer limit and cumulative review threshold. Historical record
amounts use their own saved definition, not today's offer or local mock constants.

## Integrity, privacy and bounded reads

Selection reuses the unique invitee index and the compatibility referrer/id index.
It reads one joining promise and at most 21 invited promises before selecting a
20-row page. Joining reward visibility does not depend on whether it falls within
that page. Each response uses a read-only transaction and batched reward, receipt
and wallet-owner lookups. Reads have existing database/transaction deadlines;
they never refresh provider evidence or qualification, credit rewards, expire
promises, release reservations or initialize historical work.

Strict native readers validate attribution identities, immutable terms/window,
distinct reward roles, paid/released parent accounting, exact promotional ledger
receipts, wallet ownership and retained recovery proof. Missing or conflicting
evidence produces an error instead of an invented successful reward. Saved
qualification is informational progress, not authority to issue money. Reaching
the deadline alone does not turn an unprocessed reward into an expired one;
expiry is shown only after its stored transition commits. Paid history and a
later retained recovery notice can coexist without an automatic clawback.

Responses disclose no other account id, name, phone number, cash balance,
spending total, internal source/recovery reason or provider data. The subject is
labelled Invited Caller; each perspective receives only its own reward amount
and verified transaction link. The invited Caller can see saved personal
qualification progress. Referrer progress does not reveal the other Caller's
intermediate financial activity. Individual source timestamps are not fabricated
when a saved snapshot contains only a combined milestone time.

## Existing mobile behavior

The connected adapter uses Samvad authentication, bounded token refresh,
cancellation and account-version checks. It never calls the retired prototype
customer/wallet paths, derives a production code from a name, or falls back to
mock history. An empty code is allocated once through the existing explicit POST
and then re-read. Normal overviews need only one GET request.

The existing cards, styles, navigation, loading/error/empty components and
wallet-detail action are reused. History pages append through the existing
button design. A failed later page keeps existing rows visible and offers retry;
it does not replace the screen with an empty success. Initial errors use the
existing retry state. Both invitation buttons remain disabled, and direct calls
to the connected sharing/copy actions also reject unavailable invitations.

Response parsing checks owner identity, ids, bounded pages, strictly descending
cursors, exact timeline keys and beneficiary amounts, and paid receipt/time
consistency. Foreign-owner, stale-session or malformed 200 responses are rejected.
Celebration markers are scoped to the current account and serialized to preserve
concurrent markers. Device-global prototype markers are never reused for a live
account. A local persistence failure does not become an unhandled promise.

## Verification and release gates

See [batch 89 evidence](evidence/dev-qa/readiness-batch89-2026-11-23.md) for actual
commands and results. Backend tests exercise real JWT/session/HTTP/MongoDB and
wallet/reward transactions. Mobile component/contract tests control native and
transport boundaries; they do not prove a physical device or external-provider
journey. No production or real historical snapshot was accessed.

Admin exception detail/actions, reviewed historical reconciliation and operator/
consumed-credit recovery policy remain engineering work. Approved dates/public
domain, controlled index/work/event rollout, supported-client and representative
load/alert/Redis/provider/native acceptance remain release gates. Existing named
indexes must be reviewed and present; this batch adds no production index DDL.
The Caller processing gate stays hard closed. M20 and the whole product are not
release ready.
