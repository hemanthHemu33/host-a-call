# Admin approval of a held Caller referral reward

Batch 91 implements the approved approval branch of referral exception review.
The rejection and paid-recovery rules still need answers. This does not activate
the pilot: normal Caller readiness remains hard false, Host referrals stay
disabled at ₹100, and the promised reward amounts and closed-account rules remain.

## Request and result

POST /admin/referrals/:id/resolve accepts only:

- action APPROVE and beneficiary INVITEE or REFERRER;
- expectedRevision from the saved case and expectedRewardRevision from that reward;
- a version-four requestKey UUID and a trimmed reason of 10–500 characters.

The amount, account, campaign and receipt are resolved on the server. Unknown
fields, arbitrary amounts, unsafe revisions, unsupported actions including REJECT,
and malformed ids are rejected. A current saved Admin and session are required.
All seven existing Admin roles retain the approved referral Admin authority.
That authority is fenced again inside the financial transaction, including scalar
role/active/session types and session expiry. Caller or revoked sessions cannot
approve. If operations later needs separation of duties, that requires an approved
referral permission policy; this does not inherit M10's separate cash-refund rule.

The successful response identifies the case, beneficiary, original revisions,
request key, reward id, audit id, verified ledger transaction, approval timestamp
and replayed flag. It contains no other account identity or private source reason.
Responses remain private and no-store. Both initial success and an identical
confirmed replay use the existing POST success status, with the replay flag
distinguishing them. The gate returns 503 while the pilot is closed.

## Atomic behavior

The Admin transaction first checks saved attribution/reward/receipt/wallet-owner
proof. It refuses stale case or reward versions and any target that is no longer
HELD. It then uses the same reward engine as automatic processing, in the same
MongoDB transaction, to refresh source eligibility and fence source accounts,
reversal state, campaign accounting and work claims. Only the selected beneficiary
is processed by this approval. It cannot override a source review, unearned
milestone, retained paid recovery, unsafe accounting or an occupied work claim.

An explicit approved review may cross the saved cumulative review threshold; it
does not increase the campaign budget or change either promised amount. Fresh
qualification must still prove the milestone. The engine uses the original
stable wallet key and promotional-credit path, updates beneficiary totals and
reserved/paid liability, and settles the existing referrer slot when applicable.
The other beneficiary is not approved by this action. Normal later automatic
processing continues to use its existing clean-qualification rules.

The Admin audit commits with the wallet receipt, reward and counters. It records
actor, role, reason, original revisions, immutable campaign/terms references,
beneficiary, exact amount and resulting receipt. Audit failure rolls all these
changes and source refresh back. A full wallet returns conflict without a saved
approval; it cannot turn a failed credit into a successful decision. Existing
cash, debt, forfeiture and Host earnings rules remain unchanged.

## Retry and concurrency

The existing AuditLog primary-key index provides a deterministic identity for
one Admin's request key. The stored full hash binds its canonical intent across
case ids and beneficiaries; JSON property ordering does not change the intent.
A conflicting key or hash, including a hypothetical truncated-key collision,
fails rather than overwriting another decision. No new index or collection is
introduced for this approval receipt.

An identical retry with a current valid Admin session proves the saved audit
against the actual paid reward and ledger before acknowledging it. It does not
refresh source qualification or credit again. A changed reason, case, beneficiary
or version with that key conflicts. Corrupt saved audit terms, reason, date or
receipt cannot become a confirmed replay. A missing audit after a paid reward
cannot cause a second grant: the target must still be HELD for a new approval.

MongoDB write fences serialize concurrent Admin actions and accounting. One of
two different decisions at the same reviewed version wins; the other conflicts.
Concurrent identical retries return one original result and its replay. No
external provider or notification request occurs inside this retryable callback.

## Existing Admin interface

The exception detail now includes reward revisions and a narrow approvalAvailable
flag. It is true only when readiness and internally consistent held evidence
permit presenting an approval request with safe revisions and no retained
recovery. The legacy general decisionsAvailable field stays false; general
resolution/rejection/recovery controls remain unavailable. Older responses without
the new flag or revisions remain readable but cannot enable an approval.

The existing Referrals detail uses its current form, textarea and button design.
It names the selected beneficiary, explains fresh verification and requires an
explicit confirmation with a reason. After an attempt, the intent/reason/key stay
fixed. Duplicate clicks and automatic write retries are suppressed. Lost responses
can retry the same intent; conflicts require reloading/review. Stale, closed or
replaced Admin views cannot confirm another selected case. Successful confirmation
closes that review and refreshes the exception list. Failed or stale detail never
offers an action. Mobile screens, styles and navigation were not changed.

## Verification and rollout limits

Regression coverage exercises actual saved Admin sessions, JWT HTTP and owned
loopback MongoDB transactions, all Admin roles, threshold approval, fresh adverse
source/account/budget changes, capacity, stale revisions, rollback, audit corruption,
concurrent decisions and replay. An isolated Node/Vite client helper connects the
actual Admin approval client to that same HTTP fixture and proves both the first
grant and replay against the actual ledger. It receives only synthetic credentials
over private test IPC, rejects external fetches, loads no environment files and
closes its owned resources. No production or real provider order is used.

The full source/reward/owner/module regression, strict builds/types and Admin
contract/render/store checks are recorded with exact commands and failures in
[batch 91 evidence](evidence/dev-qa/readiness-batch91-2026-11-23.md). Static rendering
and the real HTTP client bridge are not interactive browser or device acceptance.

Remaining M20 work includes rejection state/reservation/cap behavior, approved
consumed-credit recovery policy and its workflow, actual historical promise review
and guarded reconciliation, global operational summaries, effective dates/public
HTTPS domain, reviewed index/work/source rollout, compatible clients and
representative workload/alert/Redis/provider/native/device acceptance. Keep the
readiness gate closed until those requirements and release gates are satisfied.
Roll back by retaining the gate/pause and history; do not delete audits, receipts,
reservations or promised rewards. M20 and the entire product remain incomplete.
