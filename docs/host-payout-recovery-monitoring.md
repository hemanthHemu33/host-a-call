# Host payout recovery monitoring

Implemented in batch 34, 2026-11-21. This is an operations observer: it reads
stored work and emits diagnostic signals. It never sends a payout, performs a
paid verification, settles earnings, releases a reservation or changes eligibility.
The established mobile flow and closed-account forfeiture remain unchanged.

## Endpoint and interpretation

`GET /api/v1/admin/host-finance/recovery/health` requires the existing Admin JWT
and role guard. Caller/Host identities receive 403; unauthenticated requests
receive 401. Responses are private/no-store. A database/index/read failure returns
503 with a safe unavailable message, never a fabricated empty result.

The response contains `checkedAtIso`, `overdueAfterSeconds: 900`, and up to eight
issues. Each issue has a fixed `code`, Mongo `recordId`, nullable `hostId` and
nullable `payoutId`. One representative is returned per reason, not a total count
or an exhaustive backlog. No bank, UPI, phone, provider body, balance or credential
data is returned. Legacy scalar string Host IDs are normalized; an unusable owner
is reported as unknown while the overdue record remains visible.

| Code                          | Stored evidence                                                                                                      |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `DISPATCH_OVERDUE`            | Requested withdrawal created at least fifteen minutes ago                                                            |
| `OPEN_CHECK_OVERDUE`          | Processing/under-review withdrawal last checked at least fifteen minutes ago                                         |
| `OPEN_CHECK_MISSING`          | Processing/under-review withdrawal with no last check, created at least fifteen minutes ago                          |
| `COMPLETED_CHECK_OVERDUE`     | Completed receipt backup check scheduled at least fifteen minutes ago                                                |
| `COMPLETED_CHECK_UNSCHEDULED` | Completed withdrawal without a scheduled backup check; reported immediately as missing metadata                      |
| `SETTLEMENT_OVERDUE`          | Positive, eligible income journal still unsettled fifteen minutes after its eligibility time                         |
| `BANK_CHECK_OVERDUE`          | Approved Host's in-progress bank validation has submission/provider evidence and a stale check/start/submission time |
| `UPI_CHECK_OVERDUE`           | Equivalent UPI validation evidence and stale time                                                                    |

Verification checks prefer the last check, then a known start, then submission
when earlier timestamps are absent. Status, age and submission evidence must
belong to the same bank method. Fresh and unsubmitted methods are excluded.
Malformed/unknown historical chronology is not converted into invented dates;
the existing method-review/data-reconciliation workflow still handles it.

An intentionally reserved old withdrawal with a recent provider check is not
marked overdue just because the original request is old. A missing matching
receipt still authorizes no release or replacement payment. When work is paused
intentionally, acknowledge the operations condition; do not bypass accounting.
An empty issue list says only that these overdue-work predicates found nothing
at the recorded check time. It does not certify wallet integrity, provider
availability, processing capacity or overall product readiness.

## Admin behavior

The existing payout-review page loads this status with the shared cursor resource
and refreshes it with its existing Refresh control. The displayed check time makes
the observation's age explicit; the page is not a continuously updated console.
Its existing table, navigation and Host finance inspector remain. Monetary issues
can open the inspector; verification issues link to the existing method-review
section. All follow-up financial/provider actions retain their original guards.

Initial loading is explicit. A failed monitoring read hides the previous clear
message, displays unavailable, and leaves withdrawal records accessible. Refresh
can recover. Reads are cancelable/no-store, use the existing fifteen-second client
deadline, reject malformed/oversized/duplicate-reason payloads, and cannot publish
success into another Admin session. There is no new mobile screen or dependency.

## Storage and execution bounds

The scheduled observer runs every five minutes with local overlap protection.
It performs ten parallel native projected reads, each selecting at most one row
with a five-second Mongo execution limit. Bank age cases are separate reads so
the array index bounds remain usable; their results form one bank issue.
Counts and whole-ledger scans are not used.

Four additive index definitions are declared alongside the existing schemas:

- Payout: `status,createdAt,_id`.
- Payout: `status,lastReconciledAt,createdAt,_id`.
- Host profile: `status,payoutMethods.status,payoutMethods.verificationCheckedAt,payoutMethods.verificationStartedAt,payoutMethods.verificationSubmittedAt`.
- Host profile: equivalent scalar UPI status/check/start/submission fields.

Existing open/completed receipt and income-settlement indexes are reused. The
observer explicitly selects its indexes; production startup checks complete,
visible, non-sparse/non-partial/non-unique monitoring indexes. Reviewed financial
index readiness remains enforced separately. Production never provisions them
automatically. Review/provision compatible indexes before enabling the build;
no production index or data operation was performed here. Extra indexes add
storage/write cost and still require production-like capacity acceptance.

## Alert event contract and routing handoff

Each scheduled observation emits one of these events through the existing logger:

| Event                                 | Level | Meaning                                                                 |
| ------------------------------------- | ----- | ----------------------------------------------------------------------- |
| `PAYOUT_RECOVERY_CHECKED`             | Info  | Observation completed with no overdue issue; also serves as a heartbeat |
| `PAYOUT_RECOVERY_STALLED`             | Warn  | Observation completed with diagnostic issue codes/record IDs            |
| `PAYOUT_RECOVERY_MONITOR_UNAVAILABLE` | Error | Observation could not complete; do not assume the queues are clear      |

Checked/stalled JSON includes the recorded time, threshold and bounded issues.
No raw driver error, provider body, name, phone, bank details or credential is
logged. Internal Host/withdrawal identifiers require access-controlled log
storage and retention. Monitor
failures are contained and cannot crash a money worker or manufacture success.
Different API/worker replicas may emit the same shared-queue observation.

Configure the approved deployment log/monitoring platform to:

1. Route stalled events to payout operations, grouped by reason and record ID.
2. Route unavailable events as monitoring failures, independently of an empty
   backlog. Acknowledge intentional maintenance without changing financial state.
3. Alert if neither checked nor stalled observations arrive for fifteen minutes;
   also retain independent API/process availability monitoring. A stopped process
   cannot execute its own observer.
4. Resolve a reason only when it is absent from a later completed observation.
   An example record changing is not proof that the previous record recovered;
   verify that specific record through the existing inspector. Verify the full
   affected queue before declaring the whole backlog resolved.
5. Deduplicate across replicas and validate delivery, ownership, escalation and
   clock synchronization in the approved environment.

These are concrete routing requirements, not a claim of external delivery.
No alerting platform/destination, credential or escalation recipient has been
provisioned, and no email/Slack/webhook message was sent. Actual routing and
missing-heartbeat delivery need the approved operations platform and acceptance.

## Verification and remaining work

Owned-Mongo HTTP tests verify role/cache gates, exact age boundaries, stopped
work, deliberate holds, bank-method isolation, database failures, structured
events, index readiness and unchanged records across payout/profile/journal/wallet
collections. Actual probe plans are checked against 1,500 fresh records in each
queue. This bounds that fixture; it is not a million-user or merchant-capacity
benchmark. Local Admin browser evidence covers overdue, clear, unavailable and
retry states using an isolated synthetic API, not the live provider.

See [batch 34 evidence](evidence/dev-qa/readiness-batch34-2026-11-21.md).
Queue fairness, capacity, reviewed data/index rollout, external alert delivery,
real provider/native/Redis acceptance and product release gates remain open.

## Capacity deferrals and timestamp interpretation

Batch 35 reserves separate HTTP capacity for submissions, open/completed payout
reads and bank/UPI reads within the shared total. See the current
[payout integration notes](host-payout-integration.md) for limits and rollout.
Pre-HTTP quota/storage denial does not refresh the last-check timestamp or clear
a completed recovery warning. The workers restore the previous check age under
their existing claim/snapshot predicate, preserving a concurrent result. An
overdue signal can therefore persist while work is waiting for capacity.
If storage also prevents restoration, the failure remains an error; inspect and
retry after storage recovers. A check timestamp alone is not proof of a successful
provider response.

Increasing the total cap requires approved merchant-capacity evidence; clearing
an alert does not create capacity or justify releasing a reservation. Category
isolation does not guarantee fair record traversal or completion of a large
paginated validation search. Those remain engineering/acceptance gates.

Batch 36 implements durable traversal and resumable searches; see the
[validation recovery runbook](host-payout-validation-recovery.md). Capacity and
provider visibility/delivery acceptance remain separate gates. Normal full
candidate pages now log informational continuation; fresh/unsubmitted candidates
are not mislabeled as overdue eligible work.
