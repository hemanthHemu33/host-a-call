# Caller and Host support integration

Updated: 2026-11-25. M18 engineering checkpoint; release acceptance remains open.
Batch 151 routes all four live support operations through the existing account,
role and session-version request guard with a 15-second deadline and support-specific
timeout copy. Submission, reads and token-refresh waits share that bound. Parent
cancellation settles even if transport ignores abort, timers/listeners are cleaned,
and late completions are discarded. Timeout does not prove that a write failed on
the server: the UI retains its draft and stable request key for explicit retry.
No automatic submission retry is added. Other profile requests retain their
existing timeout message and behavior.

Admin closure now requires a scalar open state. It reads the requester's stored
role/status without applying a model default, so an absent status cannot create
an ACTIVE notification. A verified mobile requester can still have the ticket
closed and audited without delivery when status is missing, malformed or explicitly
inactive. Ambiguous ticket ownership/role still conflicts and rolls back. Scalar
BSON and legacy string owners remain supported. Authority, one-request/resolution
workflow, transaction/audit/notification identity and existing screens remain.

Final checks pass 1,273 mobile cases /122 files and 188 selected backend cases /six
suites, including 155 actual MongoDB cases. Full types, scoped lint, backend build
and mobile web export pass. Six starting-code failures are reproduced and fixed;
other new matrix cases confirm already-correct boundaries. M18 native, push-provider,
Redis, workload and compatible rollout acceptance remains open. Independent work
advances to M19. See
[batch 151 evidence](evidence/dev-qa/readiness-batch151-2026-11-25.md).

Batch 150 binds draft ownership/cache/storage completion to the verified session
version and passes submission cancellation through the live adapter. The existing
session/focus mutation scope prevents duplicate taps, old-account form reuse and
stale navigation/haptics. Confirmed tickets retain their normal detail navigation
when local draft cleanup fails. Existing screen layouts, controls, editing-disabled
rules and API/business contracts remain; explicit development mock logic remains.

Final checks pass the complete mobile suite: 1,267 cases /122 files, eighteen new,
with all 1,249 prior cases retained. Full types, scoped lint and web export pass.
The native/provider journey is not claimed. Continue support POST deadline and
authoritative backend closure data validation. See
[batch 150 evidence](evidence/dev-qa/readiness-batch150-2026-11-25.md).

Batch 149 connects Admin support to the existing cursor controller with an
Admin/filter owner, cancellation, coalesced paging, retained failed pages and
non-overlapping polling. Stopped-filter refresh callbacks cannot publish into a
new view. Closure tracks each ticket, ignores duplicate clicks, preserves other
pending indicators and aborts/ignores work after cleanup. Account switches remount
the existing Support view. Table layout, labels, styles and workflow remain.

Final checks pass 286 Admin cases, 174 selected backend cases (141 actual MongoDB)
and 32 focused mobile cases, plus full types, scoped lint and the strict Admin
build. Controlled callback probes verify the old races and final handler/effect
behaviour; they do not replace browser or device acceptance. Backend/mobile source,
API clients and the shared controller are unchanged. Continue closure data handling
and mobile post-submit lifecycle review. See
[batch 149 evidence](evidence/dev-qa/readiness-batch149-2026-11-25.md).

See [batch 61 evidence](evidence/dev-qa/readiness-batch61-2026-11-22.md).

## Approved workflow and existing screens

Caller and Host use their existing Support centre and ticket-detail screens.
Account help and call quality/technical complaints create support tickets. A
linked call can be attached from the existing Recents/report/feedback routes.
Safety moderation remains a separate workflow. There is one request followed by
one Admin resolution; reply threads and uploaded attachments are outside the
approved scope. No layout, style, screen or navigation entry changed in batch 61.

Live mode reads saved database tickets through authenticated APIs. It never
substitutes seeded tickets, a successful empty list, or a locally fabricated
resolution after an API failure. Existing explicitly selected mock development
mode remains separate. Help answers are server-owned static business guidance;
they are not invented ticket records.

Drafts stay in the existing per-account secure storage with a stable request key.
Submission binds that draft to the expected account after the asynchronous draft
identity check. Account changes before submission refuse the operation. Changes
during requests are fenced by the shared token/session lifecycle and response
owner checks. Ticket queries use account-specific cache keys, cancellation and
the existing refresh behaviour. These changes preserve the established flow.

## Mobile API contract

All routes require a current active Caller or Host session. Admin principals
cannot use mobile support routes. JWT validation establishes the current account,
role and newest session; request bodies cannot assert the requester identity.

| Route                                       | Behaviour                                                       |
| ------------------------------------------- | --------------------------------------------------------------- |
| `GET /support/tickets/faqs`                 | Role-specific help; private cache up to 300 seconds.            |
| `GET /support/tickets?limit=20&before=<id>` | Owned descending insertion-ID pages, limit 1–50, default 20.    |
| `GET /support/tickets/:id`                  | Owned ticket only; unavailable/foreign tickets return 404.      |
| `POST /support/tickets`                     | Validated request with a stable case-sensitive idempotency key. |

Ticket pages and details, including POST responses, are private/no-store. Public
ticket fields are `id`, canonical `requesterId`, `ticketReference`, `category`,
`subject`, `body`, nullable `linkedCallId`/`resolution`, `status`, `source`, empty
`attachments`, and creation/update ISO timestamps. References use
`SUP-<last eight ID characters in uppercase>`. Internal request keys and database
version fields are excluded. `source` is `account`; statuses are `open`/`closed`.
`nextCursor` is the final returned ID only when another page exists, otherwise
null. It is an exclusive insertion cursor, not a timestamp or offset.

Submission bounds:

- Categories: `account`, `notifications`, `payments`, `safety`, `technical`.
- Trimmed subject: 3–120 characters; details: 8–4,000 characters.
- Optional linked call ID: at most 100 characters. The actor must own the correct
  Caller/Host participant field on that saved call.
- Request key: 1–128 ASCII letters, digits, colon, underscore or hyphen. Keys are
  opaque and case-sensitive; a case change is a different request.
- Unknown body fields and attachment payloads are rejected by the API.

An exact saved retry returns the original ticket without depending on the
new-ticket limiter. Changed details under the same key return 409. Ambiguous
historical duplicate ownership also returns 409 for explicit recovery; it never
chooses or merges a row automatically. A new request uses the existing Redis
limit of ten distinct keys per account per hour. A failed limiter remains
unavailable; it cannot produce a ticket or success response. Its real Redis
acceptance remains deferred by the user.

The mobile client validates owner, resource ID, bounds, dates, reference, status,
empty attachments, response correspondence and page order before publication. It
rejects duplicate/nonexclusive pages and cursor loops. API and transport failures
remain visible errors. Cancellation reaches both token refresh and HTTP reads.

## Persistence, concurrency and Admin resolution

Historical logical owner fields can contain BSON ObjectIds or ASCII hex strings,
including different case. Support reads now combine indexed candidate selection
with scalar ownership proof. Arrays containing an ID, object-shaped IDs and
non-hex lookalikes cannot authorize access. New requester IDs are canonical BSON
ObjectIds; existing data is not rewritten.

New ticket creation runs in a retryable database-only transaction. It writes the
current User version under the active role/session predicate, rechecks an exact
retry, rechecks linked-call ownership and saves the ticket together. This
serializes compatible concurrent requests and conflicts with account closure,
ban and newest-device changes. Legacy missing/null account anchors remain
compatible with the existing JWT session check; an array-valued anchor never
matches. Redis and provider calls are outside replayable transaction callbacks.

Every existing Admin role retains support authority:

- `GET /admin/support-tickets?status=open|closed|all&limit=50&before=<id>` returns
  bounded descending database pages. The API default limit is 20; the Admin
  client requests 50. Requester roles are resolved in a bounded batch.
- Malformed historical requester identities remain visible as null/`UNKNOWN`
  without crashing the entire queue or exposing them through mobile ownership.
- `POST /admin/support-tickets/:id/close` accepts a trimmed resolution of
  10–2,000 characters. Only an open ticket may transition to closed. Concurrent
  resolutions commit once; a repeat returns 409, not an invented success.
- Closure, its audit and a durable role-correct support notification commit
  atomically. Failed audit/notification persistence rolls everything back.
  Missing/non-mobile requester accounts require review. Inactive mobile accounts
  may have their historical request resolved/audited without a new delivery.

Notifications use the existing `support-ticket` destination and ticket ID. Push
dispatch follows the existing notification worker/preferences; saved notification
evidence is not device-delivery evidence. The resolution body stays on the
protected ticket, rather than being copied into a push preview.

Admin clients validate bounded pages and matching resolution confirmations, use
the existing no-store/authentication/cancellation/deadline/session controls, and
never automatically retry an uncertain closure. The existing table refreshes
after both success and failure so a lost response can be reconciled from saved
state. Its appearance and controls remain unchanged.

## Index rollout and recovery

Two additive, visible, full indexes on SupportTicket, neither unique nor sparse, are
required with English collation strength 2 and default collation flags:

| Name                           | Ordered key                              |
| ------------------------------ | ---------------------------------------- |
| `support_request_owner_compat` | `{ requesterId: 1, clientRequestId: 1 }` |
| `support_page_owner_compat`    | `{ requesterId: 1, _id: -1 }`            |

Production startup validates these exact names/keys/options and refuses missing
or incompatible indexes. It does not create indexes. Existing binary unique
owner/request, binary owner/page and status/page indexes remain. Provision the
reviewed additive indexes before deployment; MongoDB transactions require the
existing replica-set topology. Only owned local fixture indexes were created.

Coordinate all ticket writers before enabling the canonical-owner guarantee.
Old code writing string owners can bypass logical uniqueness against a new BSON
writer; do not claim a mixed old/new writer fleet is safe. Preserve the additive
indexes during a code rollback. Do not run an automatic identity rewrite, merge,
delete or unique-index replacement. Historical ambiguous requests need reviewed
operator repair, including preserving request/resolution/audit records. No such
repair or production index operation was performed here.

Reads use explicit projection, bounded limits and five-second Mongo execution
deadlines. These do not bound pool/network wait or prove arbitrary capacity. The
owned query-plan test uses 1,000 unrelated and 60 owned records and verifies an
indexed 20-row page; production backlog/latency acceptance is still required.

## Remaining acceptance

Automated local evidence covers real MongoDB HTTP request-to-resolution journeys,
concurrency, authorization, rollback, startup indexes and query plans, plus mobile
and Admin contracts and Admin server rendering. JWT identity establishment and
Redis/provider boundaries are controlled in those tests; the real role guard,
ticket/account/audit/notification persistence and notification reader execute.

Before release, complete approved index/version rollout, real Redis limiting,
Caller/Host native account switching and draft recovery, connected Admin closure,
FCM/APNs deep-link delivery/preferences and workload acceptance. Remaining browser
and native/two-device checks stay skipped/deferred as instructed. Screenshots and
live device/provider success are not claimed. The full 22-module product remains
in progress.
