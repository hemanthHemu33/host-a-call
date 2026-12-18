# Read-only Caller referral reconciliation inventory

Status: M20 readiness batches 88 and 93, 2026-11-23. This extends the existing
opt-in integrity audit with observations of stored Caller pilot accounting,
work and materialized summary consistency.
It does not activate the pilot, repair records, approve recovery, establish
external promises or certify a completed financial reconciliation.

## Input and execution

Use an explicitly approved disposable loopback snapshot and pinned Node 24.19.0.
The existing CLI requires INTEGRITY_AUDIT_MONGODB_URI provisioned outside command
arguments. It accepts only its guarded local test database namespace and supported
connection options. It does not load the application .env or start providers.
Never use this command to access production or copy credentials into reports.
No real historical snapshot was accessed during this batch.

From the repository root, with the pinned runtime on PATH:

```powershell
npm --prefix backend/samvad-api run build
npm --prefix backend/samvad-api run audit:integrity -- --referrals --max-findings 10000
```

The existing --referrals option now runs both the legacy inventory and Caller
pilot inventory after the existing integrity checks. No new flag or dependency
was introduced. The existing manifest scope INTEGRITY_AND_LEGACY_REFERRALS stays
compatible; callerReferrals and referrals:caller-inventory are additive facts.
Output remains under the ignored .tmp-test-services/integrity-audits directory.
Only a completed, zero-finding scan returns exit 0; completed findings return 2.
An incomplete scan retains its partial report and returns 3. Configuration,
startup or unrecoverable report/shutdown errors return 1. A partial file is
never a clean completed audit.

## Checks and observations

| Area               | Observed checks                                                                                                                                                                                                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Attribution        | Strict native stored identity, immutable terms/hash and earning window; consumed registration proof and profile/code ownership pointers; reserved/paid/released conservation.                                                                                                           |
| Campaign           | Required root/version lookup indexes, root bounds, saved terms timing/version, root observations before and after traversal.                                                                                                                                                            |
| Rewards            | Zero untouched rewards or exactly two distinct beneficiary roles; parent identity/terms/amount; paid and expired receipt sums; retained recovery-review proof.                                                                                                                          |
| Wallet receipts    | Exact promotional credit, beneficiary and wallet ownership, ledger identity/metadata/balance delta/time; missing/conflicting paid receipts and pilot-marked orphan receipts. Legacy credits are not classified as pilot receipts merely because they have a generic referral reference. |
| Beneficiary totals | Gross credited paise compared with stored paid Caller rewards across both beneficiary roles and all versions in that campaign. This does not reduce gross totals for reversals.                                                                                                         |
| Referrer limits    | Saved reserved/rewarded slots compared with observed promises and the referrer reward status. Expired unpaid roles release their slot; paid roles count as rewarded.                                                                                                                    |
| Work               | Missing/partial work fields, native counters, due/wake combinations, claim/lease/time/error shape and recovery-compatible lease metadata.                                                                                                                                               |
| Sources            | Existing immutable source identity/progress reader and pending counter increment boundary; malformed/exhausted rows require review.                                                                                                                                                     |
| Indexes            | Required named key order, uniqueness, visibility, sparse/partial and compatibility collation metadata for populated lookup collections. No index is created.                                                                                                                            |

Traversal streams batches of 100 with bounded database operations and indexed
point/owner queries. It retains no unbounded map of accounts. Findings contain
fixed codes and record ids, never raw codes, phone numbers, names, document data,
invalid stored values or driver errors. Absent collections are not created;
missing evidence is reported, not filled with schema defaults or coerced values.

callerReferrals.version is caller-referral-inventory-v1. attributions, rewards,
sources, beneficiaryTotals and referrerLimits have observed row/valid/invalid
counts. Attribution and reward subtotals are exact BigInt decimal paise strings.
Structural subtotals exclude malformed rows and do not establish eligibility or
unique financial entitlement. Do not coerce large totals into JavaScript numbers.

budget.sourceStable compares the root version, revision, liability counters and
latest version before/after the scan. budget.compared is false if that anchor or
the attribution evidence is unsafe; budget.matches is then null. Even a stable
matching root is observational, not a transactionally consistent snapshot of
every collection. Run on a quiescent approved snapshot for an operator review.
financialReconciliationProven, repairsPerformed and operatorDecisionsReviewed
are always false. Query or output failures never become completed clean reports.

## Materialized summary observations — batch 93

The same read-only --referrals audit now compares READY Caller summary metadata
with the attribution and reward rows already traversed. It reuses the live
writer's classification rules and the existing bounded reward reads. It retains
18 BigInt counters, not an account-sized map or a second full-history result set.
Per-case projection version, epoch, exact count shape and last-counted state
must match the observed case. Root summary metadata is compared before/after the
scan, even if an out-of-band change did not increment the root nonce.

callerReferrals.callerSummary is additive, version caller-summary-inventory-v1.
Its status describes saved metadata: ABSENT, NOT_INITIALIZED, BUILDING, READY or
UNPROVEN. READY alone does not prove consistency. compared is true only when the
root observations are stable, required summary indexes are compatible, all
attribution/reward evidence is safe and every projection is accounted for.
matches then compares all 18 observed counters with the saved values. Otherwise
matches and observedCounts are null. Comparable counts are exact decimal strings.
projections contains observed row/valid/invalid counts. A matching summary remains
an observational result; financialReconciliationProven is still false.

Fixed finding codes distinguish missing/building/invalid metadata, unsupported
source classification, invalid or stale projections, changed observations and
valid-shaped aggregate drift. No private source values or epoch identifiers are
included. A missing or partial summary is a finding requiring operator follow-up,
not a successful zero card. The compiled CLI returns its existing completed-with-
findings exit 2. Absent campaigns/collections stay absent and create no finding
or database object merely because this additive check exists.

The audit also checks caller_summary_campaign_page and caller_summary_failure_age
metadata when attributions are populated. These are the same ordinary visible,
nonunique, simple-collation indexes required by the summary writer/read path,
without sparse behavior or partial filters. It creates no index. See the
[summary runbook](referrals-admin-summary.md) for ordered keys and rollout.

Review drift before any activation or initialization decision. The audit never
repairs counters, resets an epoch, starts an initializer, changes money or
authorizes a recovery decision. Run on an approved quiescent snapshot; matching
before/after anchors do not establish a serializable global snapshot or detect
every arbitrary out-of-band account write. Preserve findings and seek approval
for any later repair. Actual historical promise review remains separate.

## Delivery counter corrections

Source delivery now refuses an increment that would create a counter the next
reader rejects. Malformed retry counters are preserved for review instead of
being incremented, allowing later healthy due events to proceed. Failure/backoff
updates compare the observed attempts and version as literal values, so an older
failure cannot overwrite a newly committed page. No bulk counter reset, source
replay, job initialization, reservation release or financial repair is performed.

## Operator follow-up and activation gates

Review findings with saved receipts, approved terms and external promise records.
Resolve ambiguous legacy promises and consumed-credit recovery policy before any
money-changing repair or Admin decision action. Re-run the read-only audit after
any separately approved repair; preserve both reports. This tool itself offers no
repair option, HTTP action, activation toggle or automatic approval.

Caller processing remains hard disabled. Host referrals remain disabled at the
approved ₹100 budget, preserving the ₹100 plus ₹100 promised pair. The Caller
₹250 budget, 100-referral limit and hold before cumulative rewards exceed ₹250
remain. Public domain/effective dates, approved historical review and guarded
rollout, remaining rejection/recovery actions, representative workload/alerts and
Redis/provider/native acceptance are still required. Caller owner history and
Admin investigation/approval/summary are connected behind the closed gate. Existing
screens, wallet/refund/debt rules, closure forfeiture and Host earnings remain.

Evidence: [batch 88](evidence/dev-qa/readiness-batch88-2026-11-23.md) and
[batch 93](evidence/dev-qa/readiness-batch93-2026-11-23.md).
