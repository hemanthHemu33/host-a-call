# Payment recovery monitoring

Implemented M21 reliability work in readiness batch 94, 2026-11-23. This observer
reads saved payment, creation and financial recovery state. It does not contact
Razorpay, create or recover an order, issue a refund, change debt, settle money,
release a hold or change account-closure forfeiture. Mobile/Admin screens and
the six existing response flags remain unchanged.

## Private status API

GET /api/v1/admin/payments/health keeps current saved Admin/JWT session checks.
SUPER_ADMIN, FINANCE, OPERATIONS and FRAUD_RISK can read it. Other Admin roles,
Caller/Host accounts, unsigned and revoked sessions cannot. Responses retain
Cache-Control: private, no-store, max-age=0. All filters are server-owned.

The response keeps checkedAtIso and these six boolean observations:

| Flag                     | Existing saved-state predicate                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| stalledCaptureRecovery   | CREATED payment with reconcileFailureSince at least fifteen minutes old.                                  |
| overdueRefund            | REFUND disposition, QUEUED/SUBMITTED refund and refundQueuedAt at least fifteen minutes old.              |
| refundReviewRequired     | REFUND disposition with REVIEW status.                                                                    |
| stalledCreation          | NEW/UNCERTAIN creation intent with createdAt at least fifteen minutes old.                                |
| stalledFinancialRecovery | Non-null financial resource nextCheckAt at least fifteen minutes old.                                     |
| financialReviewRequired  | REVIEW financial resource, or REVIEW_PENDING legacy event with no resourceKey and a saved recovery error. |

The inclusive fifteen-minute threshold and seven probe predicates are preserved.
checkedAtIso now records scan start, matching the cutoff's clock. Separate reads
are observational, not an atomic global snapshot. False flags mean only that
these predicates found nothing; they do not certify money, provider health,
complete historical metadata or product readiness. Integrity/review workflows
remain necessary for malformed or unsupported financial history.

A query failure returns a safe 503 unavailable response, never a clean empty
result. Driver/provider detail is not returned. A later request retries normally.

## Execution and existing indexes

Concurrent Admin and scheduler reads on one monitor instance share one in-flight
seven-probe scan. Completed results and errors are not cached. All probes settle,
including after an early rejection, before that shared scan is released. A retry
cannot stack another scan while old probes are still outstanding. This is local
coalescing, not a fleet-wide rate limit or a capacity guarantee.

Each probe uses exists with an explicit existing index hint, simple collation,
an id-only result and a five-second Mongo execution limit. There is no full
ledger count, financial write or provider request. Network/pool waits are separate
from server execution time. Operator polling and fleet capacity still need
deployment limits and representative workload acceptance.

Production startup verifies these existing index keys and rejects hidden, unique,
sparse, partial, wrong-order or incompatible-collation substitutes:

| Collection/model         | Ordered keys                                                  |
| ------------------------ | ------------------------------------------------------------- |
| Payment                  | status: 1, reconcileFailureSince: 1                           |
| Payment                  | creditDisposition: 1, refundStatus: 1, refundQueuedAt: 1      |
| Payment                  | creditDisposition: 1, refundStatus: 1, _id: -1                |
| PaymentOrderIntent       | status: 1, createdAt: 1                                       |
| PaymentFinancialResource | nextCheckAt: 1, _id: 1, leaseUntil: 1                         |
| PaymentFinancialResource | status: 1, _id: 1                                             |
| PaymentFinancialEvent    | accountingStatus: 1, resourceKey: 1, recoveryError: 1, _id: 1 |

No new schema index is declared. Key hints accept a compatible reviewed name;
the monitor does not build, drop, synchronize or initialize indexes. Provision
and inspect metadata before deployment. Existing stricter financial identity and
uniqueness checks remain separate. Development keeps the normal model lifecycle;
a missing physical hint still produces an honest failed observation.

## Scheduled events and hosting-platform handoff

The observer now follows the repository's five-minute Cron convention with local
waitForCompletion overlap protection. The actual scheduled job is covered by a
regression that fires while a database probe is held, then verifies resumed work.

| Event                                | Level | Meaning                                                                     |
| ------------------------------------ | ----- | --------------------------------------------------------------------------- |
| PAYMENT_RECOVERY_CHECKED             | Info  | All probes completed with no matching issue; successful monitor heartbeat.  |
| PAYMENT_RECOVERY_STALLED             | Warn  | All probes completed and at least one existing observation flag is true.    |
| PAYMENT_RECOVERY_MONITOR_UNAVAILABLE | Error | Observation failed; no successful heartbeat or empty state is manufactured. |

CHECKED/STALLED messages are JSON with event, checkedAtIso and the six flags.
UNAVAILABLE retains its existing fixed string. There are no payment/account IDs,
amounts, provider bodies, phone numbers, tokens or driver errors in these events.
The monitor is registered in API and worker processes through PaymentsModule;
multiple replicas may observe the same shared data.

The approved destination is hosting-platform log alerts. Configure the actual
platform to extract the event from Nest messages, route STALLED and UNAVAILABLE
independently, and group by environment/service/reason. Both completed events
count as successful monitor heartbeats; UNAVAILABLE does not. Alert when neither
completed event arrives for fifteen minutes for an expected active service group.
Use trusted deployment metadata to distinguish API/worker instances and deduplicate
replicas. A stopped process cannot report its own missing heartbeat.

No hosting platform, collector rule, credential, recipient or external message is
configured here. Verify collection, redaction, delivery, acknowledgement, recovery
and clock behavior using synthetic approved staging incidents before release.

## Verification and remaining gates

The two pre-fix regressions observed no healthy event and 140 probe queries for
20 simultaneous status requests. The corrected implementation executes one
seven-probe cohort for those concurrent requests. That is query-count evidence,
not a latency or million-user throughput claim.

Owned MongoDB, real saved sessions/JWT/HTTP and the installed scheduler cover
healthy/stalled/unavailable events, coalescing, failure drain/retry, scan-start
time, inclusive thresholds, every Admin role, revoked/mobile/unsigned denial,
safe failures, required index metadata and unchanged financial records. Actual
plans for all seven probes exclude 1,500 terminal records per collection without
a collection scan, within the asserted document/key bounds. This fixture is not
a production-capacity benchmark.

Exact results, initial fixture/lint failures and source preservation are in
[batch 94 evidence](evidence/dev-qa/readiness-batch94-2026-11-23.md). External alert
configuration/delivery, reviewed deployment/index metadata, representative fleet
load/fault acceptance and broader Redis/provider/native/release gates remain.
M21 and the complete product are not release ready. See the existing
[payment operations](m09-payments-operations.md),
[payout monitoring](host-payout-recovery-monitoring.md) and
[call/safety monitoring](safety-recovery-monitoring.md) runbooks.
