# Referral operational summary and initialization

Batch 92 adds GET /admin/referrals/summary and a summary section in the existing
Admin Referrals design. Mobile screens, routes and financial rules remain. Caller
readiness stays hard closed and Host referrals stay disabled at ₹100. The report
does not activate an offer, approve a reward or certify financial reconciliation.

## Stored measures and read cost

New Caller campaign records start with an empty, versioned callerSummary in their
new namespace. Registration, qualification and reward transactions update the
campaign's counters and each attribution's callerSummaryProjection together.
Counts cover all versions of the same campaign. A projection records the last
counted state so repeated processing, retries and source refreshes do not count
the same case twice. A failed counter/projection write rolls back the source or
reward transaction; no credit or reservation can commit with half an update.

Counts distinguish attributed, unassessed, progressing, qualified and review
snapshots; reserved, fully rewarded and partly/fully expired cases; pending,
held, paid and expired beneficiary rewards; each hold type; and retained paid
recovery cases. The case classifications and reward classifications are separate.
A qualified snapshot is not a fresh eligibility determination or a wallet credit.
The existing engine remains authoritative. Rejected is null, with an unavailable
label, until the approved rejection workflow exists. Welcome credit is excluded.

The main read fetches at most two saved campaign roots and their bounded immutable
version proofs. It reads the materialized counters and the existing saved budget,
reserved, paid and remaining values. It does not count/aggregate every attribution
or wallet on each Admin refresh. A page after confirmed approval reloads the
summary. Existing campaign controls and exception investigation remain separate.

Due work and known processing failures use indexed samples of at most 1,001 small
records. The response exposes a count up to 1,000, an explicit more flag, oldest
time and shape-verification flag. The UI shows a plus sign for a lower bound and
Unverified for malformed observations. It does not invent an exact backlog count
from a sample. Unknown historical work errors still require the integrity
inventory. Reads have execution/transaction limits; database failures fail the
request instead of returning successful zero counts.

The 1,005-record test reproduced a driver/server failure when a getMore command
carried an unsupported maxTimeMS. Work reads now request one bounded batch with
the existing execution timeout. Healthy projected fields fit that batch; malformed
large/date/array observations remain unverified. No broad cursor retry or timeout
relaxation hides the failure. Actual query plans and bounded command observations
are recorded in the evidence; they are not a million-user throughput benchmark.

## Authority and privacy

The API uses current saved JWT/Admin-session authentication and the existing ADMIN
guard. All seven current Admin roles can read it. Unknown query fields, account
assertions, track overrides and cursor/operator objects are rejected. Responses
are private/no-store and contain no user identity, phone, code, private reason,
provider identifier or individual wallet reference. The existing authenticated
client and cursor store discard cancelled/replaced-session responses and retain
clearly stale data after a failed refresh.

Counter shape, safe integers and conservation relationships are checked on both
sides. BigInt comparisons avoid unsafe arithmetic while validating totals. A
malformed summary becomes UNPROVEN with null counts; an absent summary is
NOT_INITIALIZED; a partial initializer is BUILDING with null counts. Host pilot
counts remain UNSUPPORTED. These states never become clean zero cards. The
financialReconciliationVerified flag is always false: valid materialized counts
and saved budget counters are not a full ledger/source audit. Out-of-band database
changes or orphaned historical records still require the existing read-only
integrity inventory and operator review.

Batch 93 extends that existing read-only inventory to compare all saved summary
counters and per-case projection epochs/states with observed source records.
Missing/building/corrupt metadata, projection drift, changed observations or
unsafe evidence remain findings with unavailable comparisons. Exact comparable
counts are decimal strings. This detects valid-shaped counter drift that a
summary GET cannot establish without traversing history. It does not certify
financial reconciliation or repair/reset a summary. See the
[Caller reconciliation guide](referrals-caller-reconciliation.md) and
[batch 93 evidence](evidence/dev-qa/readiness-batch93-2026-11-23.md).

## Legacy campaign initialization

Application startup never fills an old campaign with invented zero counts.
Existing valid summaries are retained across versions, pauses and restarts. A
separate guarded operator initializes only missing/null summary metadata. It
does not reset an existing valid summary or change offers, money or activation.

The initializer captures a native high-water id, processes at most ten cases per
transaction, batches saved attribution/reward/receipt/wallet-owner evidence proof,
and commits each projection, aggregate and cursor checkpoint atomically. New
registrations and changes during BUILDING participate in the same epoch; a later
scan of that case does not double-count it. Concurrent page runners retry from
the newer cursor. Unsupported historical identities, corrupt paid evidence,
unsafe counters or a failed projection leave initialization incomplete. Counts
remain unavailable until READY. It is initialization of derived observations,
not approval of historical promises or a financial repair.

Before using it on a live environment, obtain production-access/write approval,
review the existing historical promise/integrity inventory, take the approved
backup and provision the reviewed indexes. This task runs it only against owned
loopback MongoDB with disposable data. The agent does not read production
credentials or run this against an external database.

Build the backend with its existing npm build command, then invoke from the
repository root:

```text
node backend/samvad-api/scripts/initialize-referral-summary.cjs --campaign <campaign-id>
node backend/samvad-api/scripts/initialize-referral-summary.cjs --campaign <campaign-id> --apply --pages 1
```

Supply REFERRAL_SUMMARY_MONGODB_URI through the approved environment/secret store,
never a command argument or chat. The command loads no environment file. Its
default is read-only inspection. Apply must be explicit; pages is 1–100 and only
accepted with apply. Repeating the command resumes BUILDING or acknowledges READY
without resetting it. Exit 0 means successful inspection or complete apply; exit
2 means a successful bounded checkpoint that still needs resume; exit 1 means an
error. JSON checkpoint/result output has no URI or private account data.

Schema registration disables autoCreate/autoIndex. The operator verifies indexes
without creating them. Its collection override is restricted to NODE_ENV=test
and a disposable database for automated acceptance; it is not a production
configuration option. The operator performs no financial repair or activation.

## Required indexes and rollout

Two ordinary visible, nonunique, simple-collation indexes without partial filters
or sparse behavior are added to caller_referral_attributions:

- caller_summary_campaign_page: campaignId ascending, _id ascending;
- caller_summary_failure_age: processLastError ascending, processFailureSince
  ascending, _id ascending.

Existing due-work, reward identity, receipt and campaign indexes remain required.
Production startup verifies exact summary index metadata without initialization
or DDL. Review/provision them before deployment; no production DDL was executed.
Do not delete or rewrite historical promises to satisfy the guard.

Keep processing closed while deploying compatible writers and before inspecting
or initializing old campaigns. All writers must support the projection epoch
before enabling accounting. A rollback must keep the readiness gate closed;
older writers do not maintain these counters and cannot safely keep publishing
an initialized summary. Retain source, receipts and history, then review/rebuild
derived observations through an explicitly approved recovery path. The command
does not overwrite an existing valid epoch to conceal drift.

## Verification and open gates

Tests use real saved Admin sessions, JWT HTTP, registration, qualification,
reward/expiry/recovery transactions, concurrent processing and an owned MongoDB
replica set. They cover exact counters, rollback, non-writing reads, old/partial/
corrupt metadata, checkpoint failure/restart/concurrency, new cases during a build,
corrupt receipts, unsafe counters/identities, required indexes, 1,005-record work
samples and an indexed plan with 1,500 unrelated records. The actual Admin client
reads the summary after a real approval/replay; connected Admin rendering and
operator read-only/apply/resume acceptance are separate from unit tests.

Exact commands, failures and final checks are in
[batch 92 evidence](evidence/dev-qa/readiness-batch92-2026-11-23.md). Remaining gates
include actual historical promise/snapshot review, approved rejection and paid
recovery workflows, financial reconciliation, effective dates/public HTTPS domain,
controlled writer/index/work rollout and representative load, alerts, Redis,
provider, browser and device acceptance. No full-product release readiness is
claimed from these local checks.
