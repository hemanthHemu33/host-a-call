# Call and safety recovery monitoring

This M17/M21 checkpoint observes durable call settlement, terminal signaling and
safety media-removal work. It does not change call billing, account restrictions,
provider retries, balances, refunds or the established mobile/Admin design.
Production acceptance still requires the index/version rollout, external alert
routing, workload checks and real provider/Redis/native journeys.

## Protected status API

`GET /api/v1/admin/call-recovery/health` requires an existing authenticated Admin
session of any approved Admin role. Caller, Host and unsigned requests are
denied. Responses use `Cache-Control: private, no-store, max-age=0`.

```json
{
  "checkedAtIso": "2026-11-22T00:00:00.000Z",
  "overdueAfterSeconds": 120,
  "issues": [
    {
      "code": "ENDING_OVERDUE",
      "resource": "CALL",
      "recordId": "690000000000000000000001",
      "sessionId": "2ce85052-7d61-45a7-a6b0-a2b3592f72a1"
    }
  ]
}
```

The two-minute age boundary is inclusive and uses the backend clock. Recovery
workers continue their existing schedules and retry rules; this threshold does
not delay them or claim an accepted incident-response SLA. `checkedAtIso` is the
scan start time. Separate native queries are observational, not a transactional
snapshot. Each fixed reason returns at most one sample, for at most eight issues.
Samples are not totals, a complete queue or a promise that every field is valid.
An empty list means only that these eight probes observed no matching work.

Only safe opaque IDs, validated UUID call-session IDs and fixed codes/resources
are returned. Missing/malformed session IDs become null. Unsafe primary IDs make
monitoring fail instead of exposing their raw value. Owner IDs, public names,
phone numbers, descriptions, room credentials, provider receipts, balances and
financial history are not projected or exported. Treat these operational IDs as
restricted data even though the response omits profile content.

| Code                           | Resource      | Predicate and meaning                                                                                      |
| ------------------------------ | ------------- | ---------------------------------------------------------------------------------------------------------- |
| ENDING_OVERDUE                 | CALL          | ENDING with a scalar date cutoff at least 120 seconds old                                                  |
| ENDING_CLOCK_INVALID           | CALL          | ENDING with a missing, null, array or other non-date cutoff                                                |
| TERMINAL_EFFECTS_OVERDUE       | CALL          | Pending terminal delivery with a scalar endedAt at least 120 seconds old                                   |
| TERMINAL_EFFECTS_CLOCK_INVALID | CALL          | Pending delivery has a nonterminal state, invalid endedAt or invalid next-attempt date                     |
| RTC_REMOVAL_OVERDUE            | SAFETY_REPORT | Resolved BAN removal is still PENDING at least 120 seconds after its queue time                            |
| RTC_REMOVAL_UNPROVEN           | SAFETY_REPORT | PENDING work has unproven queue/cutoff dates, wrong decision metadata or unsupported scheduler clock types |
| RTC_REMOVAL_NEEDS_REVIEW       | SAFETY_REPORT | The existing worker explicitly requires operator review                                                    |
| LEGACY_BAN_UNQUEUED            | SAFETY_REPORT | Resolved BAN has null/missing removal status and restriction timestamp                                     |

Arrays are not treated as scalar dates. Legacy null/missing RTC scheduler dates
remain supported by the worker and do not themselves trigger UNPROVEN. A missing
queue timestamp does trigger UNPROVEN: the monitor cannot invent an age. Multiple
reasons may point to one record. Review/unproven/legacy reasons are reported
immediately; they do not wait for the two-minute age threshold.

Terminal delivery age comes from endedAt, not its epoch scheduling default or
moving lease/retry time. Media-removal age comes from rtcRemovalQueuedAt, not the
historical BAN cutoff. This prevents freshly ended calls and newly queued old
bans from appearing overdue immediately, and prevents recent retries from hiding
an old terminal-delivery backlog.

## Queue provenance and compatibility

SafetyReport adds nullable `rtcRemovalQueuedAt`. Normal BAN creation and guarded
historical recovery write it using their actual server queue time; the existing
manual review retry starts a fresh queue age and retains the original verified
restriction timestamp. Both writes remain inside their existing audited
transactions. Provider attempts, progress and worker lease changes do not reset
queue age. `GET /admin/moderation-reports/:id/media-removal` adds nullable
`queuedAt`; `requestedAt` remains the saved restriction/billing cutoff. Older
clients can ignore the additive field.

Historical pending records without queue provenance remain claimable by the
existing worker. They are not automatically backfilled with a guessed timestamp.
If they finish, their pending-provenance alert disappears. If they need review,
the approved eligible retry records a new actual queue time. Missing/ambiguous
BAN evidence, unsafe ownership and unprovable billing still use the guarded
[historical audit/recovery workflow](integrity-audit-and-recovery.md); monitoring
does not authorize a repair or merge identities.

The typed Admin client reuses existing authenticated, cancelable, no-store reads,
the shared 15-second request deadline and account-session fencing. It rejects
unknown codes, invalid identifiers/resources/dates, duplicate reasons and oversized
responses; failures remain failures. No screen or navigation entry is added.
The separate decision about displaying media status/retry in the existing Safety
table remains pending.

## Execution and indexes

Eight independent native findOne probes use minimal projection, limit one,
explicit binary collation, index hints and a five-second database execution limit.
Simultaneous Admin/scheduler requests in one process share their in-flight scan.
Every probe settles before that shared scan is released, including after an early
failure, so retries cannot stack scans while old probes are still outstanding.
Completed results and failures are not cached as future health responses.
Any failed probe yields a safe 503; there is no successful empty fallback.

Required indexes must be visible and complete, use binary collation and be neither unique nor sparse:

- CallSession `{ state: 1, endRequestedAt: 1 }` (existing).
- CallSession `{ terminalEffectsPending: 1, endedAt: 1, _id: 1 }`, named
  `call_terminal_recovery_age`.
- SafetyReport `{ rtcRemovalStatus: 1, rtcRemovalQueuedAt: 1, _id: 1 }`, named
  `rtc_removal_age`.
- SafetyReport `{ status: 1, actionTaken: 1, rtcRemovalStatus: 1,
rtcRemovalRequestedAt: 1, _id: 1 }`, named `legacy_ban_recovery`.

The last three declarations are additive. Production startup verifies the exact
key order and rejects missing, hidden, sparse, unique, partial or incompatible collation
substitutes. It never creates/changes an index. Provision reviewed indexes before
deploying compatible API/worker code. Only isolated test collection indexes were
created during development; no production index operation occurred.

These indexes exclude unrelated historical calls/reports from normal probes.
Invalid-metadata probes can still inspect the selected pending-work prefix; their
five-second deadline is a bound, not proof of capacity at arbitrary backlog size.
Real-workload explain/latency and deployment acceptance remain required. Database
network/pool delays are separate from server execution time. Operator polling
should be no more frequent than once a minute; the existing authenticated client
deadline and deployment timeouts remain relevant.

## Scheduled events and external alerts

API and worker processes register the monitor through CallsModule. It runs every
minute, with local scheduler overlap suppressed and shared in-flight reads. Log
events use the existing Nest logger and contain only the safe response fields:

- `CALL_RECOVERY_CHECKED`: all probes completed with no matching issue.
- `CALL_RECOVERY_STALLED`: all probes completed and found one or more issues.
- `CALL_RECOVERY_MONITOR_UNAVAILABLE`: a probe/read failed; no healthy result is
  fabricated and no provider/database error payload is logged.

Configure the approved log/alert platform to extract the JSON event from the Nest
log message. Route STALLED and UNAVAILABLE to the operational owner, deduplicated
by environment/service/reason. Keep record/session IDs in restricted log context,
not high-cardinality metric labels. CHECKED and STALLED both count as completed
monitor heartbeats. Alert when neither arrives for three minutes for an expected
active service group; UNAVAILABLE must not satisfy that successful-heartbeat rule.
Use deployment/collector service-instance metadata to distinguish API and worker
instances. Verify collection/redaction, delivery, acknowledgement and recovery
clearance with synthetic staging incidents before release.

The user selected **hosting-platform log alerts** on 2026-11-22. No concrete
hosting service or provisioned collector rules were found in the reviewed
deployment files; the older Docker ADR is not evidence of an actual deployed
platform. No external destination, credentials, collector rule or notification
message was created in this checkout. Platform-specific configuration and delivery
acceptance remain pending. Structured events and this rule/runbook contract do not
prove notifications are actually delivered. API backlog status is also separate from infrastructure
readiness and real provider availability; an empty database cannot prove Agora or
Redis is operational.

## Operator response

For ENDING issues, inspect the owned call and original cutoff; restore the
dependency/data needed by existing settlement recovery. Do not replace a saved
cutoff with the current time or modify completed ledger entries. For terminal
delivery issues, inspect signaling relay/Redis and the saved terminal state;
recovery must release only the call's existing presence reservation.

For media removal, read the Admin-safe per-report status and distinguish queue
time from the historical cutoff. Check provider configuration, exact room/project
proof, lease/backoff and review reason through the existing recovery workflow.
Use only eligible audited retry after review. Missing provider evidence never
becomes a fabricated confirmation. For legacy bans, run the approved read-only
snapshot audit and preview before an explicitly confirmed recovery. For monitoring
503/UNAVAILABLE, investigate database/index/network access and the failed health
check; never clear an incident by treating the failure as an empty queue.

These read-only controls cannot ban a user, send a provider request, settle a call,
change balances, release reservations or override a review. The real dependency,
safe data correction or existing guarded operation must resolve the underlying
incident. See [batch 60 evidence](evidence/dev-qa/readiness-batch60-2026-11-22.md)
for actual tests, failures, revisions and unverified items.
