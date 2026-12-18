# Caller safety, moderation, and call support

Latest review: batch 148 validates Admin review/resolve success, report/action
association and saved metadata, and forwards optional cancellation. App uses the
existing cursor controller to coalesce paging, retain rows on failure and discard
obsolete responses. The existing Load more handler also guards rapid clicks.
Table layout/copy/styles, navigation, Admin authority and backend workflows remain.
The status/retry UI choice is still pending; no new control is added.

Final checks pass 282 Admin cases (28 new), full types, scoped lint and the strict
Admin build. Backend/mobile source is unchanged; their tests are not rerun.
See [batch 148 evidence](evidence/dev-qa/readiness-batch148-2026-11-25.md).
Independent engineering moves to M18 support while M17's recorded acceptance,
historical evidence and UI decision remain open.

Previous review: batch 147 guards review/resolve against ambiguous stored report
state or ownership and ban against ambiguous target role/status. Raw reads keep
actual types visible; valid BSON and legacy hex references retain their stored
representation. Invalid records require data review with no side effects. A
same-Admin retry needs valid saved actor/time metadata; concurrent valid retries
return one assignment and produce one audit. Existing UI, Admin permissions,
restriction cutoff, settlement and RTC recovery workflows remain unchanged.

Final checks pass 332 selected backend cases, including 263 actual MongoDB cases,
full types, scoped lint and the backend build. Thirty-six cases are added and all
296 prior selected cases remain. Intermediate fixture/mock failures are recorded.
The Admin status/retry UI choice and live/global release acceptance remain open.
See [batch 147 evidence](evidence/dev-qa/readiness-batch147-2026-11-25.md).

Previous review: batch 146 connects the Admin client to existing removal status,
retry, historical preview and explicit recovery APIs. Data must match the report;
private requests, cancellation and Admin session replacement checks use shared
transport. The table is unchanged while its status/retry UI choice is pending.

The retry flag and write guard now require a resolved BAN, review state, scalar
supported cutoff that is not in the future and an expired scalar lease date. Array-valued
or unsupported BSON dates require review; the original cutoff, transaction/audit
flow and financial state remain. Final checks pass 254 Admin and 166 selected
backend cases, including 97 real MongoDB cases. See
[batch 146 evidence](evidence/dev-qa/readiness-batch146-2026-11-25.md).

Status: local integration, with investigation and durable ban cutoffs updated in
readiness batch 57 on 2026-11-22. Provider-enforced RTC removal and live acceptance
remain open; this module is not release ready. No deployment has been performed.

## Caller flow

- The active voice call, call summary, and caller Recents detail open `/call/report` with a server session ID. The report screen resolves the peer from `GET /calls/active` or the caller-owned `GET /calls/history/:sessionId`; route parameters never supply the reported user ID.
- On native devices the report form keeps a SecureStore draft for retry. Its safety categories map to `HARASSMENT`, `INAPPROPRIATE_BEHAVIOR`, `FRAUD_SCAM`, and `OTHER`. `POST /safety/reports` includes the session ID and a stable request key. A changed draft gets a new key. The report uses server call details and does not display a placeholder wallet balance. Technical or call quality issues go to the Support form, which creates a support ticket instead of a safety report.
- Recents detail blocks a host through `POST /safety/blocks` and checks that peer through `GET /safety/blocks/:userId/status`. Privacy & safety and Blocked hosts read cursor pages from `GET /safety/blocks/page`; Report history reads `GET /safety/reports`. Unblocking uses `DELETE /safety/blocks/:userId`. Blocking is account-wide and affects discovery and future calls in both directions. It does not end a call already in progress.
- The feedback card on a completed call offers an explicit Support action for a dropped call or technical issue. It opens a fresh ticket draft linked to that call, with the issue suggested as the subject. Feedback submission never creates a ticket automatically.
- The Support form stores its draft in SecureStore under the authenticated user ID. It creates tickets with `POST /support/tickets`, lists paginated tickets with `GET /support/tickets`, and opens a ticket with `GET /support/tickets/:id`. Linked calls are checked for caller ownership on the server. The form does not offer placeholder attachments. Ticket lists and details use account-scoped query keys; the detail refreshes on reopen and periodically while open.
- Caller logout calls the live Samvad logout endpoint, clears local Samvad and Firebase credentials, clears cached queries, and returns to the signed-out route. Changing the authenticated account also clears the query cache.

## Server and admin contract

All paths below are relative to `/api/v1`; caller routes require a Bearer token. The report and ticket lists return `{ items, nextCursor }` with a maximum page size of 50. `before` is a Mongo ObjectId cursor. Detail and list routes scope records to the authenticated caller. Report and ticket creation use a per-caller unique request key; an identical retry returns the saved record, while reusing the key for different details returns 409. Every safety report requires a call session containing the reporter and target. A linked support ticket is accepted only when its requester owns the caller side of that call.

### Block-list paging and ownership

- `GET /safety/blocks/page?limit=20&before=<block-id>` returns `{ items: [{ userId, displayName }], nextCursor }`. The default is 20; `limit` must be a decimal integer from 1 through 50. The cursor is the last consumed **block record ID**, not a peer account ID. Records are ordered by descending insertion ID, and the next page uses a strict lower bound. Invalid cursors, arrays, limits and unknown query fields return 400.
- `GET /safety/reports` retains its existing default of 50; the smaller block-list default does not change Report history.
- The server reads at most `limit + 1` block records and resolves names for that page only, with database time limits. The schema declares the `{ blockerId: 1, _id: -1 }` supporting index; existing deployments still need controlled index provisioning. The old `GET /safety/blocks` array contract remains available but is capped at 50 records; clients needing the full list must use pages.
- `GET /safety/blocks/:userId/status` returns `{ blocked: boolean }` for the authenticated account's own block of that peer. It does not reveal the peer's reverse block. Both directions still prevent discovery and new calls. BSON and historical string owners are supported, new records use canonical IDs, and Unblock removes only the current account's matching records.
- Safety routes allow authenticated Caller and Host principals. Admin moderation stays on `/admin/moderation-reports`. Lists and peer status send `Cache-Control: private, no-store, max-age=0`; no phone, credentials or private profile details are returned.
- Mobile uses account-scoped query keys and abort signals. The existing Blocked hosts cards and controls use a virtualized list, load pages on scroll, deduplicate historical peer representations, retain loaded rows when a later page fails and offer explicit retry. Privacy & safety shows a `+` when its loaded count is partial. Recents no longer downloads a complete block list to check one peer. Blocking and unblocking refresh the affected list, peer status and discovery queries.
- Regression evidence for the 2026-11-20 readiness update is recorded in `docs/evidence/dev-qa/readiness-batch6-2026-11-20.md`. Local HTTP tests use real disposable MongoDB plus synthetic authenticated principals; they do not prove native device, Redis or production-capacity acceptance.

Every authenticated `ADMIN` role can list `/admin/moderation-reports` and resolve an open report through `POST /admin/moderation-reports/:id/resolve` with `DISMISS` or `BAN`. Dismissal sets `DISMISSED`; ban sets `RESOLVED`. A resolution, optional user ban, and audit record share one MongoDB transaction. Repeated resolution returns 409. The earlier Warn control was removed because no notification delivery or acknowledgement exists. `GET /admin/support-tickets` accepts `status=open|closed|all` and a cursor; the admin console starts with open tickets, can switch status, refresh, and polls while the queue is visible. `POST /admin/support-tickets/:id/close` requires a 10–2000 character resolution, closes the ticket, and audits the action in one transaction. After commit, the server attempts a privacy-safe push with a ticket deep link. Push delivery is best effort; the caller can refresh or reopen the ticket detail to read the authoritative resolution. Both admin lists are cursor paginated.

### Investigation and account restriction

The approved **Start review** button uses the current Admin table's Actions
column and button styles. `POST /admin/moderation-reports/:id/review` claims an
OPEN report for the authenticated Admin, saves `INVESTIGATING`,
`investigatingAdminId` and `investigationStartedAt`, and writes
`REPORT_INVESTIGATION_STARTED` in one retryable database-only transaction.
Client-supplied reviewer fields cannot choose the assignee. The same Admin's
retry returns the original assignment/time with no second audit. Another Admin
cannot silently take over: it returns 409. Resolved reports also return 409;
missing reports return 404 and malformed IDs return 400.

Every Admin role may still resolve an OPEN or INVESTIGATING report, including a
report assigned to another Admin. Assignment is attribution, not a new permission
boundary. The original assignment is retained; resolution attribution is in the
existing audit record. Starting a review does not send a new push notification.
The reporter's existing history can refresh its authoritative status; resolution
still creates the safety notification. Legacy INVESTIGATING rows without reviewer
metadata remain resolvable; this change does not invent historical assignees.
The dashboard's existing open-work count includes OPEN and INVESTIGATING
reports. Assignment does not hide unresolved work; only resolution removes it
from that count.

Ban resolution now commits the BANNED mobile account, a revoked sign-in anchor,
owned active call ENDING request, report resolution, audit and reporter
notification together. The stable restriction cutoff is captured before
transaction retries. Existing admission/recipient user-version locks serialize
against the ban. Old sessions cannot authorize requests or renew credentials;
existing signaling authentication rechecks continue to apply. Bans cannot change
DELETED accounts or non-mobile roles into banned mobile accounts; those attempts
return 404 without changing the report, audit or account. Such historical reports
can still be dismissed.

`callSettlementPending` in the resolution response means an owned active call is
queued for the existing ENDING settlement worker, not that money is already
settled. Recovery runs every five seconds and retains the saved cutoff even if
processing is delayed. It preserves an earlier funding/reconnect/hangup cutoff.
Ringing and free grace calls remain free. Voice/video billing and Host
earnings use the unchanged rates and settlement implementation, with no new
forfeiture, refund or Host clawback. More than two owned active records fails the
transaction for data recovery rather than partially applying a ban; the existing
active-call constraints should prevent that state. Malformed array participant
IDs are not treated as scalar ownership and are not rewritten.

The Admin page admits one in-flight moderation action, disables its action
buttons while pending, and refreshes authoritative records after success or an
uncertain failure. It does not replay a write automatically. The existing error
banner remains visible after a failed action. Report page decoding validates
bounded rows, identities, dates, status and nullable legacy review metadata;
reads and writes reuse the existing request deadline/no-store helper. No mobile
screen, layout, navigation or block semantics changed.

Deploy the compatible API before the Admin version exposing Start review. The
two nullable attribution fields are additive, and no backfill or new index is
needed for this change. Existing report status/page and active-call indexes remain
required. No actual database migration, index provisioning or environment change
was run.

New ticket requests are limited to ten distinct request keys per caller per hour in Redis. Identical retries return the saved ticket; a changed payload with the same key returns 409. The limit returns 429, and an unavailable Redis limiter returns 503 rather than accepting unbounded new submissions.

Safety categories are for misconduct. Technical and call quality complaints create `technical` support tickets. Support tickets currently contain one caller description and a status. Replies and real media attachments are a separate support-conversation feature; no attachment metadata is presented as an uploaded file.

### Durable media removal (2026-11-22)

A new ban also commits a `PENDING` RTC-removal outbox on its SafetyReport. This is
separate from financial ENDING recovery: Agora downtime cannot undo the ban,
session revocation, saved billing cutoff or report resolution. The resolution
response adds `mediaRemovalStatus`; `PENDING` is not provider success.

The API/worker scheduler claims a two-minute MongoDB lease and processes at most
five room steps per invocation. It includes owned active calls and ended calls
whose recorded credentials were usable at the restriction cutoff. A call admitted
between the stable cutoff and the ban transaction is included. Ownership checks
accept scalar BSON/string IDs, exclude arrays, and require a canonical UUID-bound,
uniquely stored channel and the exact configured Agora project. Unsafe legacy
scope becomes review work; it never causes a guessed or project-wide ban.

Only the dedicated room is closed, using Agora's `join_channel` restriction with
no numeric UID or IP filter. Rules last 3,720 seconds, covering the maximum
one-hour issued-token lifetime plus a buffer. Native fetch uses a fixed HTTPS
endpoint, no redirects, a 25-second abort signal and bounded JSON. Customer-level
MongoDB budgets limit all workers to 60 management requests/minute and five/second.
These credentials belong only to the backend secret store:
`AGORA_CUSTOMER_ID` and `AGORA_CUSTOMER_SECRET`. Production startup requires both;
local absence leaves removal pending without sending HTTP or consuming attempts.

An uncertain send retains its exact call ID and attempt before contacting Agora.
Recovery looks up a matching whole-room, unexpired receipt before another POST.
A missing lookup is not proof that an earlier request failed; any repeated write
only closes the same immutable room. This is monotonic recovery, not provider
idempotency. Eight uncertain-send attempts per room lead to `NEEDS_REVIEW` after
bounded backoff, while later rooms continue. Confirmed rule IDs/expiry stay on
the call; cursor/counters and receipt persist together in a database-only
transaction. Expired worker leases remain recoverable.

Admin-only, private/no-store endpoints expose a small status summary and audited
retry: `GET /admin/moderation-reports/:id/media-removal` and
`POST /admin/moderation-reports/:id/media-removal/retry`. Every Admin role retains
the approved authority. Retry is limited to completed review work, preserves the
original cutoff and does not change balances, resolution or account status.
Historical bans without an outbox remain `NOT_REQUESTED`; they are not silently
declared complete or reconstructed from an invented ban time. The existing Admin
table remains unchanged pending the separate status/retry-cell decision.

Rollout requires compatible token writers across the whole API fleet, verified
existing token TTL and a drain of old unbound calls/credentials before enabling
this guarantee. Do not fill missing project identity by guessing the current
project. Historical bans and malformed identity data use the guarded audit/recovery
workflow below; ambiguous records still require reviewed operator repair.
Provision the declared call-owner/expiry and report-work
indexes through the controlled deployment process. No production migration,
backfill, credential provisioning or provider operation was executed here.

Provider contract: [create a rule](https://docs.agora.io/en/api-reference/api-ref/rtc/create-ban-rule)
and [recover its receipt](https://docs.agora.io/en/api-reference/api-ref/rtc/get-ban-rule-list).

### Verified historical ban recovery (2026-11-22)

A read-only loopback snapshot audit now detects unsafe logical ownership and
missing historical removal outboxes. Admin recovery preview/confirmation APIs
accept exactly one verified saved BAN audit, current BANNED mobile identity and
an unambiguous unsettled billing timeline. The approved audit timestamp becomes
the saved settlement cutoff; earlier boundaries and completed financial records
remain unchanged. The entire queue/session/call/audit write is transactional,
and the existing settlement and provider-removal workers perform follow-up.

Ambiguous audits, malformed/duplicate active ownership and unprovable historical
video/pause aggregates return explicit review requirements. The audit never
merges records, queues work or changes balances. Pre-default reports receive
complete queue initialization, and existing PENDING jobs with missing scheduler
dates are claimable. Details, exit codes, index rollout and limitations are in
[historical audit and recovery](integrity-audit-and-recovery.md).

### Recovery monitoring (2026-11-22)

Call settlement, terminal delivery and media-removal recovery now have a protected
bounded health read and safe scheduled events. Actual media queue time is separate
from the historical restriction cutoff, including eligible manual retry. The
monitor checks every minute, flags work pending at least two minutes, and reports
unproven metadata, explicit review and unqueued legacy bans immediately. It never
changes recovery decisions, money or provider state. Database failures remain
explicit unavailable responses/events.

The Admin client is connected without a screen change. External alert delivery,
missing-heartbeat rules, approved index/version rollout and workload acceptance
remain open; no alert was sent from this checkout. See the
[monitoring contract and operator runbook](safety-recovery-monitoring.md).

## Local acceptance sequence

Batch 61 separately hardens Caller/Host support ownership, idempotency,
account/session write fencing and transactional Admin resolution/notifications.
The existing screens are preserved. See the [support contract and rollout
runbook](support-integration.md) and [batch 61 evidence](evidence/dev-qa/readiness-batch61-2026-11-22.md).

Use disposable caller and host accounts, the local replica set, and two emulators. Do not use production accounts or credentials.

1. Start the local API, admin app, and two Android emulators. Sign in as caller and host; make the host available and place a real voice call.
2. During the call, open Report, cancel, return to the call, reopen, submit a safety report, and verify it appears in caller Report history and the admin Safety queue exactly once. Repeat submission after a simulated timeout with the same request key; verify the same report ID.
3. From Recents detail, block the host. Verify the host disappears from discovery and new calls are refused. Verify the blocked list on a second caller session, then unblock and verify discovery/call eligibility returns.
4. From the report form or the completed-call feedback card, open Support for a technical issue. Confirm the call link and suggested subject, then submit the ticket. Verify the reference and status on the caller ticket detail and in the admin open queue. Retry with the same request key and confirm one ticket. Close it as an admin with a resolution, switch the admin filter to closed, and refresh the caller detail to see `closed` and the resolution text. Verify the push deep link if a nonproduction FCM setup is available.
5. Attempt another caller's session ID for both routes, malformed categories and cursors, repeated admin resolution, and a banned account's next authenticated request. Confirm correct 4xx responses and no duplicate records. Capture emulator screens and sanitized request/response logs.

## Verification and open items

See [batch 60 evidence](evidence/dev-qa/readiness-batch60-2026-11-22.md) for actual
checks and their limits. A connected two-emulator call and real
Admin-to-participant workflow remain required before release. Newer compiler
results are recorded in the readiness tracker. Support replies and attachments
remain outside the approved one-request/one-resolution contract. Warning delivery
has no approved delivery workflow and is not exposed.

**Remaining engineering and acceptance:** provider removal, durable recovery and
Admin status/retry APIs are implemented. The existing table has no media-status
display yet, pending the separate UI decision. Historical logical-identity and
ban-data audit/guarded recovery tooling is implemented; actual approved snapshot
audits, ambiguous-data repair, workload, external alert delivery and controlled rollout remain
broader M17 work. Actual Agora REST credentials must be provisioned in the backend
secret store before production startup. Real provider/Redis/native acceptance
remains open. Browser fixture evidence is UI behavior only; isolated MongoDB
tests prove persistence and billing, with provider requests replaced at the
external boundary. Remaining browser checks are explicitly skipped by the user.
