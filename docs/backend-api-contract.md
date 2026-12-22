# Samvad backend API contract

## Safety media-removal recovery (2026-11-22)

The existing ban-resolution response adds `mediaRemovalStatus: "PENDING"`.
This records a durable outbox, not completed media removal; the existing
`callSettlementPending` still refers only to financial settlement.

- Admin-only `GET /admin/moderation-reports/:id/media-removal` returns
  `reportId, status, requestedAt, completedAt, confirmedCount, needsReviewCount,
lastErrorCode, retryAllowed`. Status is `NOT_REQUESTED`, `PENDING`,
  `CONFIRMED` or `NEEDS_REVIEW`. It excludes channels, project identifiers,
  provider receipts, leases and account/payment data.
- Admin-only `POST /admin/moderation-reports/:id/media-removal/retry` has no
  client-selected target/cutoff. It returns `{ reportId, status: "PENDING" }`
  only for a resolved BAN with completed review work. The original cutoff stays;
  an authenticated audit and requeue commit together. Competing retries produce
  one success and one 409. Every Admin role remains authorized.
- Both endpoints send private/no-store headers. Malformed IDs return 400,
  missing reports 404, non-Admin roles 403 and ineligible retries 409.
  Historical bans with no outbox remain explicit `NOT_REQUESTED` work.
- Existing mobile call response fields and UI are unchanged. New grants record
  bounded expiry/project internally; unsafe historical rooms with no matching
  project return a restart-call error instead of guessed credentials.

See [safety implementation and rollout](safety-moderation-integration.md#durable-media-removal-2026-11-22).

Status: current as of 2026-11-21. The authoritative route declarations, DTOs,
guards, and response shapes are in
[`backend/samvad-api/src`](../backend/samvad-api/src); a running instance
publishes the generated Swagger UI at `/api/docs`.

All routes below use the default base URL `/api/v1`. Protected routes require a
Bearer access token. Role-restricted routes are marked in the final column.

## Backend integrity follow-ups (2026-11-20)

No public route, response schema, UI flow, financial threshold or permission policy changed in this follow-up. Standalone wallet debit replay now uses the existing transactional ownership/reference/type checks instead of returning an unchecked ledger row from a global key lookup. Matching retries remain read-only; lock release still occurs on success/failure. Existing call settlement already supplies its own Mongo transaction.

Stored individual notification campaigns with missing/null recipient IDs now fail before an audience query instead of generating a random ObjectId and appearing completed without delivery. They remain in the existing bounded dispatch retry/backoff workflow; an administrator can cancel and recreate an invalid stored campaign. This is not a new delivery or provider integration.

The unused legacy KYC provider classes/interfaces were removed after verifying no imports or Nest registrations. The live DigiLocker service and explicitly guarded development simulator are unchanged. Host Profile and wallet-ledger timestamps now have compile-time declarations for existing Mongoose timestamps; no database field/index/data migration is introduced.

## Bonus campaign administration

All three routes require the current ADMIN identity; every existing admin staff role retains access. Successful responses use `Cache-Control: private, no-store, max-age=0`.

| Method | Path                          | Contract                                                                                        |
| ------ | ----------------------------- | ----------------------------------------------------------------------------------------------- |
| `GET`  | `/admin/bonus-campaigns/page` | `{items, nextCursor}`; `limit=1..50`, default 50; optional 24-hex `before`                      |
| `GET`  | `/admin/bonus-campaigns`      | Compatibility array containing the latest 50 campaigns; use the page route for complete history |
| `POST` | `/admin/bonus-campaigns`      | Validated campaign rules with optional UUID `requestKey`; returns the confirmed public campaign |

Pages use descending `_id` keysets, selected public fields and a five-second database bound. Invalid/unknown query fields are rejected. Public fields are `campaignId`, `name`, `type`, `bonusPercent`, `startTime`, `endTime`, `activeDaysOfWeek`, `startHourUtc`, `endHourUtc` and `isActive`. Internal IDs, creator identity and request keys are excluded.

Creation trims the required name (maximum 120 characters), accepts `NIGHT|PEAK|FESTIVAL`, and requires a percentage from 0.01 to 100 with at most two decimal places. Absolute timestamps must be valid ISO calendar dates with an explicit timezone; the end must follow the start. Supplied weekdays must be 1–7 distinct integers in 0–6. Daily UTC hours must be supplied together, each an integer in 0–23. Null schedule values are rejected. Omitted schedule fields retain the existing all-weekdays, 22:00–06:00 defaults.

A retryable Mongo transaction commits the UUID campaign and matching creation audit together. A supplied request key is scoped to the authenticated administrator by a unique partial index. Identical normalized rules replay the same campaign; changed rules with the same key return 409. Older clients may omit the key, but do not receive replay protection. The console reuses a key for retries of the unchanged, currently mounted form. A reload, account change or new form starts a separate intent; review the stored list before starting a new request after an uncertain result.

Deploy/provision the additive `bonus_admin_request` index before relying on concurrent replay protection. No production index or data migration has been run. This administration contract does **not** resolve the existing settlement/dashboard defect that ignores campaign weekdays/daily hours, or define overlap, billing-time or overnight weekday policy. See [bonus campaign integration](bonus-campaign-integration.md).

## Caller payment recovery

Owned order/history/creation-intent reads and original-request reconciliation are integrated with the existing wallet/result UI. Refund states are explicit and do not imply wallet credit. The webhook accepts signed capture and refund events. Financial Admin recovery is separately restricted, audited and bounded; no amount/recipient/refund-key overrides are accepted. See the complete [M09 API table, financial invariants and rollout gates](m09-payments-operations.md).

## Host financial administration

These endpoints extend the existing admin Payout review screen; Caller Wallet & Ledger remains separate. Every request requires the current authenticated ADMIN identity. All staff roles retain their existing access. Successful responses use `Cache-Control: private, no-store, max-age=0`.

| Method | Path                                                          | Contract                                                                                                                                            |
| ------ | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/admin/host-finance/:hostId`                                 | Stored profile status and earnings-wallet balances; missing wallet is `null`, unknown Host is 404                                                   |
| `GET`  | `/admin/host-finance/:hostId/ledger`                          | `{hostId, items, nextCursor}`; `kind=ALL\|EARNINGS\|WITHDRAWALS`, `limit=1..50` (default 50), optional 24-hex `cursor`                              |
| `GET`  | `/admin/host-finance/:hostId/withdrawals`                     | `{hostId, items, nextCursor}`; `status=ALL` or a `PayoutStatus`, same limit/cursor rules                                                            |
| `POST` | `/admin/host-finance/:hostId/withdrawals/:payoutId/reconcile` | Audited provider GET plus existing authoritative accounting; returns withdrawal result and explicit `receiptFound`; never creates a provider payout |

Host IDs must be 24 hexadecimal characters. Withdrawal IDs allow 1–80 ASCII letters, digits, underscores or hyphens. Unknown fields and invalid filters/cursors are rejected. Read pages use descending `_id` keysets, selected fields and five-second query bounds. Financial values are integer paise, including signed ledger amounts.

Summary: `{hostId, profileStatus: string|null, wallet: {availablePaise, pendingPaise, reservedPaise, withdrawnPaise, lifetimePaise}|null}`. Duplicate logical wallets return 409; invalid/noninteger/negative stored balances return 503. An absent profile is not fabricated when historical financial records still exist.

Ledger items: `{id, type, amountPaise, referenceType, referenceId, status: PENDING|SETTLED, occurredAt: ISO|null, settlesAt: ISO|null}`. Withdrawals includes debit and reversal entries; Earnings includes only the configured income types. Withdrawal items: `{id, amountPaise, status, methodType: BANK|UPI, providerPayoutId: string|null, dispatchAttempts, requestedAt: ISO|null, processedAt: ISO|null}`. Blank legacy provider IDs normalize to `null`. Lists omit bank/UPI details, provider fund-account IDs and idempotency/request keys.

Reconciliation first binds the withdrawal to the requested Host. A Mongo transaction commits the thirty-second check claim and `PAYOUT_RECONCILIATION_REQUESTED` audit before any provider access. Unknown ownership returns 404, a recent/concurrent check returns 429, receipt mismatch returns 409 and unavailable provider status returns 503. An audit write failure prevents the provider call. No receipt returns the current stored status with `receiptFound: false`, preserving reserved funds. A matching receipt uses the existing payout/accounting transition, including a late completed-to-reversed payout. Automatic discovery of every missed reversal callback and explicit resolution of an old receipt-less reservation remain separate work.

## Admin payout-method legacy recovery

`GET /admin/payout-verifications/review` includes a `canRetire` boolean for each eligible review row. Existing fields/Host-based cursors remain. Submitted pending methods with unknown start times now appear; ordinary unsubmitted pending methods remain excluded. Unknown/malformed/epoch/future timestamps are returned as `startedAt: null`. The bank fingerprint never appears in the response.

`POST /admin/payout-verifications/:hostId/:methodId/resolve` retains ADMIN access for every staff role and accepts exactly one action:

- `{validationId, reason}`: attach matching authoritative provider evidence.
- `{reset: true, confirmedNoProviderValidation: true, reason}`: reset only a known, at-least-one-hour-old uncertain attempt with no saved/located accepted validation.
- `{retire: true, confirmedRetirement: true, reason}`: disable an in-progress legacy method with incomplete fund/start/fingerprint metadata into `VERIFICATION_FAILED`. This does not verify a destination or perform a provider request.

`reason` is trimmed server-side and must contain 10–500 characters. Incompatible choices, missing confirmation, short/blank reasons and invalid DTO fields return 400. Healthy recoverable, fresh unsubmitted and terminal methods cannot be retired; stale compare-and-set writes return 409. The attempted-review audit precedes action execution. Retirement then atomically commits the method state with a `PAYOUT_METHOD_RETIRED` archive of its provider references. An archive failure rolls back retirement. Existing payout reservations and submitted withdrawal destinations are unaffected. The Host must correct/re-add the method using the existing flow and explicitly request normal verification.

## Public and authentication

| Method         | Path                                                                             | Access        |
| -------------- | -------------------------------------------------------------------------------- | ------------- |
| `GET`          | `/health`, `/ready`                                                              | Public        |
| `POST`         | `/auth/otp/send`, `/auth/otp/verify`, `/auth/refresh-token`, `/auth/admin/login` | Public        |
| `POST`         | `/auth/register/caller`, `/auth/register/host`, `/auth/logout`                   | Authenticated |
| `GET`, `PATCH` | `/auth/me`                                                                       | Authenticated |
| `GET`, `POST`  | `/auth/caller/account/deletion`                                                  | Caller only   |

## Caller and host operations

| Area                                 | Routes                                                                                                                                                                                                                                                                                       | Access                                                                                      |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Discovery                            | `GET /discovery/filters`, `GET /discovery/filters/page`, `GET /discovery/hosts`, `GET /discovery/hosts/page`, `GET /discovery/hosts/:hostId`                                                                                                                                                 | Caller only; private/no-store                                                               |
| Calls                                | `GET /calls/history`, `GET /calls/history/:sessionId`, `POST /calls/initiate`, `POST /calls/:sessionId/{accept,rtc-token,reject,grace/start,end}`, `GET /calls/:sessionId`                                                                                                                   | History list/detail: caller or host, scoped to the participant; other routes: authenticated |
| Call media                           | `POST /calls/:sessionId/video/{request,respond}`, `GET /calls/:sessionId/media-state`, `POST /calls/:sessionId/{media-connection,video/to-voice}`                                                                                                                                            | Authenticated                                                                               |
| Host onboarding, dashboard, and rank | `POST /hosts/application/{submit,id-document}`, `POST /hosts/voice-intro`, `POST /hosts/presence`, `GET /hosts/dashboard`, `GET /hosts/leaderboard`, `GET /hosts/rank`, `GET /hosts/rank-events/:eventId`                                                                                    | Host                                                                                        |
| Host earnings and payouts            | `GET /hosts/earnings`, `GET /hosts/earnings/activity?limit=20&kind=ALL&cursor=...`, `GET /hosts/withdrawals?limit=20&cursor=...`, `POST /hosts/withdrawals`, `POST /hosts/profile/payout-methods/:id/{verify,refresh-verification}`, `POST /hosts/profile/upi/{verify,refresh-verification}` | Host, scoped to bearer identity                                                             |
| Payout review                        | `GET /admin/payouts/review`, `POST /admin/payouts/:id/retry`, `GET /admin/payout-verifications/review`, `POST /admin/payout-verifications/:hostId/:methodId/resolve`                                                                                                                         | Admin; review actions audited                                                               |
| Host Profile                         | `GET /hosts/profile/options`, `POST /hosts/profile/avatar`                                                                                                                                                                                                                                   | Host; avatar edit requires approved profile                                                 |
| Wallet                               | `GET /wallet`, `GET /wallet/transactions`                                                                                                                                                                                                                                                    | Caller                                                                                      |
| Payments                             | `POST /payments/{create-order,verify}`, `POST /payments/webhook`                                                                                                                                                                                                                             | Caller for first two; webhook is provider-facing                                            |
| Safety                               | `GET /safety/{blocks,reports}`, `GET /safety/blocks/page`, `GET /safety/blocks/:userId/status`, `POST /safety/{blocks,reports}`, `DELETE /safety/blocks/:userId`                                                                                                                             | Caller or Host; account-owned                                                               |
| Support                              | `GET /support/tickets`, `GET /support/tickets/:id`, `POST /support/tickets`                                                                                                                                                                                                                  | Caller / Host                                                                               |
| Connections                          | `GET /connections`, `GET /connections/page`, `GET /connections/feedback/:sessionId`, `POST /connections/{feedback,video-preference}`, `DELETE /connections/:hostId`                                                                                                                          | Authenticated; feedback/list/unlink are Caller-owned                                        |
| Referrals                            | `GET /referrals/stats`                                                                                                                                                                                                                                                                       | Authenticated                                                                               |
| Storage                              | `POST /storage/presigned-upload-url`                                                                                                                                                                                                                                                         | Authenticated                                                                               |
| DigiLocker                           | `POST /verification/digilocker/{initiate,callback,simulate}`, `GET /verification/digilocker/{callback,status}`                                                                                                                                                                               | Host; `simulate` is disabled in production                                                  |

Post-call feedback accepts one 1–5 star rating per connected, completed, caller-owned session. Optional tags use the eight values in `PostCallFeedbackDto`, without duplicates; the optional comment is limited to 500 characters. Identical retries return the saved response; changed retries return 409. The saved response includes tags and comment, and both feedback endpoints disable caching. See [post-call feedback integration](post-call-feedback-integration.md) for the rating refresh and release checks.

Caller registration grants one idempotent ₹15 promotional credit, which covers
three minutes at the current ₹5/minute voice rate. A phone associated with a
previously closed Caller account does not receive this first-time credit again.

Caller Settings uses `GET /auth/caller/account/deletion` to show cash and promotional balances and active/unsettled call blockers. `POST` requires `confirmationVersion: caller-deletion-v1` and the exact displayed `expectedCashPaise` and `expectedPromotionalPaise`. It closes the account immediately without admin review, forfeits both balances without a refund, and revokes sessions. An in-progress checkout does not block deletion; a later provider-confirmed capture is recorded as `CAPTURED_FORFEITED` and never credits the closed wallet. See [Caller Settings and account management](caller-settings-account-management.md).

Both registration routes require `ageConfirmed: true` and `dateOfBirthIso` in
`YYYY-MM-DD` form. The server rejects invalid dates and anyone younger than 18
on the registration date. An optional Host referral code is resolved and
attributed at registration for either account type; an unknown code is rejected.
Repeating registration for the same authenticated account returns its existing
profile without granting the caller welcome credit again. `GET
/hosts/application/status` includes `submittedAt` for restoring a submitted
Host application after sign-in on a new device. Older applications may have
`submittedAt: null`; the mobile app uses `updatedAt` for their approval route.

The Host dashboard returns the authenticated Host's profile, Redis presence,
India-day earnings, and lifetime earnings. The leaderboard returns up to five
approved Hosts with positive lifetime earnings plus `currentHost`: the signed-in
Host's ranked entry even when outside the top five, or `null` before their
first earning. `GET /hosts/earnings` returns settled, pending, week-to-date,
and lifetime amounts in paise. `GET /hosts/withdrawals` returns a bounded page
of the Host's own withdrawal history and a nullable `nextCursor`, without bank
details. Withdrawal submission accepts `amountPaise` from ₹500 through
₹10,000, a verified saved `methodId`, and a UUID `requestKey`. Repeating the
same request key with the same amount and method returns the original payout;
changing either returns 409. `GET /hosts/earnings` reports withdrawal readiness
and the current minimum and maximum. See [Host payout integration](host-payout-integration.md).

`GET /hosts/earnings/activity` returns only the signed-in Host's ledger entries,
newest first, with `items` and a nullable `nextCursor`. `limit` is 1–50 (default
20); `cursor` is a MongoDB ObjectId; `kind` is `ALL`, `EARNINGS` (positive
credits), or `WITHDRAWALS` (completed withdrawal debits). Each item contains
the transaction ID, type, signed paise amount, pending/settled status, creation
time, and a settlement time only while pending. The response excludes provider,
bank, UPI, idempotency, and peer identifiers. Pending payout requests remain
in the separate withdrawal history until completed.

Admin safety investigation uses `POST /admin/moderation-reports/:id/review`.
An OPEN report becomes INVESTIGATING with the authenticated Admin ID and start
time, plus a transactional audit. Same-Admin retries return the original result;
another assignee or a resolved report returns 409. Every Admin role can still
resolve OPEN/INVESTIGATING reports through the existing resolve endpoint.
The report list includes nullable investigation attribution and keeps its
bounded cursor contract. Ban resolution atomically invalidates the sign-in
anchor and requests owned active calls to end at a saved cutoff, alongside the
existing status, audit and notification. Its additive `callSettlementPending`
field reports deferred settlement, not a completed charge. Deleted accounts are
not changed into BANNED. Provider-side RTC token revocation is separate pending
engineering. See [safety integration](safety-moderation-integration.md).

Host level changes caused by paid call settlement,
caller feedback, the 90-day rating expiry job, or saved-metrics reconciliation save an owned event and an
in-app Platform notification in the same MongoDB transaction. The event records
the old/new level, cause, and qualification snapshot. `GET /hosts/rank-events/:eventId`
returns that saved snapshot only to its Host (404 otherwise) with no-store caching.
Push delivery follows the Host's Platform updates preference; the in-app record
is created regardless. Reconciliation uses the `METRICS_RECONCILIATION` cause,
including legacy missing/null expiry markers. Rank/dashboard repairs reload the
owned approved profile in a retryable database-only transaction; the level,
event and notification commit together. Repeated or concurrent reads do not
create duplicate transitions. Ordinary reads of an already-correct level do not
write. Ensure all supported mobile versions accept the new cause before enabling
these repairs on the API; use an approved compatible minimum-version rollout or
defer the writers. Publishing a client alone does not upgrade installed clients;
older strict response parsers cannot render the new cause.

Host Profile reads `GET /auth/me` with a Host token. Its public fields include
name, bio, avatar URL, languages, categories, approval status, level, joined
date, rating, and the backend voice/video rates. `PATCH /auth/me` accepts
`displayName`, `hostBio` (up to 500 characters), `hostLanguages` (1–10 supported
values), and `hostCategories` (1–8 topics, each up to 80 characters) for an
approved Host. Saved edits appear in discovery immediately. Caller-only fields
cannot be written to a Host, and Host fields cannot be written to a Caller.
The avatar endpoint accepts an authenticated JPEG/PNG multipart `avatar` up to
2 MB, stores it under that Host's object prefix, and replaces the profile URL.
The language options endpoint returns the backend's supported language list.
Payment order DTOs accept whole INR amounts from ₹20 to ₹10,000. Payment verify
requires the Razorpay order ID, payment ID, and 64-character hexadecimal
signature; wallet credit occurs only after provider capture checks.

Caller Recents uses `GET /calls/history?limit=20&before=<cursor>` with a
caller access token. The response is `{ items, nextCursor }`; `nextCursor` is
`null` at the end. Each terminal call includes `sessionId`, host ID and display
name, state, timestamps, voice/video seconds, charge in paise, and refund status.
`GET /calls/history/:sessionId` returns the same safe fields for a caller-owned
terminal call and returns 404 for a missing or other caller's call. The mobile
app never reads the raw active-session endpoint for Recents.

Host Recent and Host Calls use the same history routes with a host access token.
The server scopes records to that host and returns the caller display name,
terminal state, durations, and `amountKind: HOST_EARNINGS` with the host's
earnings in paise. Host detail does not expose the caller's charge, phone
number, or media credentials. Both history responses use private no-store
cache headers. A missing, active, or other host's call returns 404. The host
can report a caller from an owned call detail through the existing safety
report API; the reported user ID comes from the owned history response.

## Administration and realtime

`/admin/*` requires an authenticated Admin account. It exposes metrics, host
application review and identity-document access, call review, bonus campaigns,
ledger entries, cursor-paginated moderation and support queues, moderation-report resolution, and support-ticket closure. Consult Swagger for the exact
request and response schemas.

Admin Call Sessions uses `GET /admin/calls/page?limit=50&before=<cursor>`
with a page size of 1–100.
The bounded response is `{ items, nextCursor }` in newest insertion order;
`nextCursor` is `null` after the last page. Each row contains participant IDs,
call state and durations, caller charge and host earnings in INR, and call timestamps.
RTC credentials and signaling data are excluded. The previous `GET /admin/calls`
array response remains available for existing clients and is limited to 100 rows.

Safety and support are detailed in [safety, moderation, and call support](safety-moderation-integration.md).
`GET /support/tickets/faqs` returns role-specific help for authenticated Caller and Host accounts.

Notification inbox, detail and read responses now include the canonical string
`recipientId`. All mobile routes derive the owner from the authenticated Caller
or Host, not from a request body. Pages remain descending insertion-ID cursors
with a maximum of 30 items. List/detail/count/read/read-all exclude expired records
and refuse unproven scalar recipient/expiry metadata before TTL cleanup. Device
registration and preference writes also prove the current account session and
commit through a User-fenced database-only transaction; a known installation
fingerprint must match. Workers verify the active account, newest owned session,
current registration and live delivery lease before starting a push. Deploy this
additive owner response before mobile clients that require it. Details, limits,
at-least-once delivery and remaining campaign gates are in
[notification integration](notifications-integration.md).

Campaign routes and approval permissions retain their existing contract. Group
approval compares canonical scalar creator/approver identities, rejects self
approval across legacy BSON/hexadecimal case formats, and requires a pristine
pending group without an existing approver. The transition and audit are atomic.
Group dispatch proves distinct valid identities again and fences each recipient
transaction against a changed approval pair. Unsupported metadata holds for
review; individual-account campaigns keep their single-publisher workflow. Detail
statistics and new campaign audit references use the canonical campaign ID even
when route text uses uppercase hex. No response shape or screen changed. Dispatch
now proves the current active recipient, unambiguous scalar-owned profile,
normalized saved languages and explicit offer consent transactionally with the
quota and notification. Ambiguous profile/quota/retained receipt state pauses
dispatch through existing bounded backoff instead of reporting a completed page.
Offer retries wait through 21:00–08:00 India quiet hours without using a retry
attempt, and sender expiry is bounded by the next quiet period. Separate bounded
delivery reservations now enforce daily/weekly distinct-offer admission across
delayed records; uncertain provider outcomes retain their slot. No new public
field or endpoint is introduced. The backend-only canonical UTC
`NOTIFICATION_OFFER_DELIVERY_POLICY_STARTED_AT` and existing unique simple quota
owner index are production startup gates. A partial cutover week waits until the
first fully controlled India week. The two reviewed
`campaign_profile_owner_compat` profile indexes remain required. Campaign progress
now commits the ordered `scanCursor` with each recipient's notice/quota, preserving
processed prefixes after notification expiry. The nullable additive
`checkpointVersion` marker identifies `recipient-v1`; unproven legacy active or
future/malformed protocol state requires review. Single-account recovery also
uses the exclusive cursor. Existing Admin responses tolerate the additive marker;
no endpoint or screen was added. Worker runs now reject local overlap, admit up
to five 40-record delivery waves or five campaign pages within a soft 20-second
admission window, and cap immediate workflows at eight per instance. Indexed
oldest-due delivery probes and database-clock `lastDispatchAt` campaign rotation
preserve original schedules and cross-process ownership fences. The additive
campaign field is tolerated by existing Admin clients. Three named work indexes
must be provisioned before production startup. Safe structured worker observations
are available for the selected hosting-platform logs; actual alert rules are not
configured. Batch 67 adds shared database-clock provider admission and throttle
cooldowns; batch 68 selects urgent call/safety work separately while retaining
normal queue slots. Six additional priority/health indexes require reviewed
provisioning. Operational recovery, capacity and external acceptance remain open.
Saved push requests now carry the earliest saved notice, optional push and offer
quiet-window expiry through existing OAuth/budget checks and provider TTL/APNs
metadata. Incoming-call/offer sound remains explicit; ordinary push sound behavior
is preserved. This internal sender change adds no public field or screen.
Queue selection/claiming and notification recovery conditions now share scalar
notice/optional-push deadline checks, excluding elapsed or unproven lifetimes
before selection slots/attempts and recovery samples. Retained inbox data and
campaign conditions/codes remain unchanged; expiry is not a synthetic receipt.
See integration batches 64–71 for exact bounds, indexes, observation semantics
and controlled cutover/rollback requirements.

`GET /admin/notification-campaigns/recovery/health` is an authenticated, private/
no-store Operations/Super Admin read. It returns canonical `checkedAtIso`,
`overdueAfterSeconds: 120` and at most six unique-code `issues`, each containing
`code`, `resource: NOTIFICATION|CAMPAIGN` and a canonical opaque `recordId`.
Conditions cover overdue dated/legacy pending work, overdue sending/campaign
leases, failed pushes and campaigns held after five dispatch failures. Six
bounded hinted point probes exclude legitimate future holds and expired notices;
failure/unproven identity returns generic 503. The Admin client validates and
cancels reads and refuses stale-session results. No screen or mutation was added.
Minute-scheduled observations omit identifiers/content from logs. This is
diagnostic sampling, not queue totals, an exhaustive legacy audit or authorization
to replay a push. Exact codes, predicates, index keys and alert semantics are in
[notification integration](notifications-integration.md).

`GET /admin/support-tickets` accepts `status=open|closed|all`, `limit` (1–50), and a `before` cursor. New Caller or Host ticket requests are limited to ten distinct requests per hour and return 429 at the limit; identical idempotent retries remain readable. New requests fence the current active account/session inside a database-only transaction. Closing an open ticket stores the resolution, audit and active requester's durable role-specific notification atomically; push delivery is separate. Historical scalar BSON/string ownership is supported; array ownership never authorizes access. Invalid Admin queue owners are represented as null/UNKNOWN and cannot be closed automatically. Required indexes, compatibility rollout, bounds and acceptance are detailed in [Caller/Host support](support-integration.md). Host Settings and deletion remain documented in [Host Settings and account management](host-settings-account-management.md).

Socket.IO connects to the `/signaling` namespace with the access token in
`auth.token` or an `Authorization: Bearer` header. A valid session receives
`signaling_ready`; invalid or expired credentials receive
`signaling_auth_required` before disconnect. The gateway currently supports
presence heartbeats and call signalling events defined in
`backend/samvad-api/src/modules/calls/calls.gateway.ts`.

The shared relay requires a ready publisher and acknowledged subscription before
`signaling_ready`. A temporary relay failure emits `signaling_unavailable` and
disconnects the local socket; this is separate from `signaling_auth_required`.
Existing call events retain their participant-specific payloads and rooms.
Clients must recover authoritative call state after reconnect or missed hints.
`GET /ready` returns 503 unless MongoDB and signaling are ready, preserving the
existing database field and adding `signaling: CONNECTED|DISCONNECTED`.
`GET /health` remains liveness. See [the relay runbook](live-voice-calling.md#shared-signaling-and-recovery--readiness-batch-54)
for environment/channel isolation, permissions and rollout constraints.

## Client-integration rule

All `/calls` endpoints require Caller or Host roles, with existing narrower
initiate/answer rules unchanged. Admin call operations use `/admin/calls`.
Video upgrades are request-bound. `POST /calls/:sessionId/video/request` returns
a pending `videoRequestId` UUID. `POST /calls/:sessionId/video/respond` requires
both the Boolean `accept` and that exact UUID; only the Host may accept, and
either participant may decline/cancel the matching request. Media state returns
the ID only while pending. A stale reply cannot change a newer request. This
requires a compatible backend/mobile rollout after old pending requests drain;
ordinary voice restoration tolerates an absent ID. See
[video consent and lifecycle](live-video-calling.md#request-bound-consent-and-camera-lifecycle--readiness-batch-55).

Do not reuse the old root `/v1` client or endpoint names. For example, Samvad
starts calls with `POST /api/v1/calls/initiate`, not
`POST /v1/calls/intents`. Map each frontend use case to the Samvad controller
and its Swagger DTO before implementation.

See [API source of truth](./api-source-of-truth.md) for ownership and the
retirement policy.

## Production readiness: onboarding media and admin identity

- `GET /admin/host-applications/page`: ADMIN only, `private, no-store`. Returns `{ items, nextCursor }`. `limit` is 1–50 (default 50), `before` is an insertion ObjectId cursor, `status` is a supported Host application status, and `verification` is `ALL`, `DIGILOCKER`, `MANUAL`, or `STANDARD`. The default status scope retains the existing pending queue. Filtering occurs across the database before paging. The existing array endpoint remains available but is capped at 50 records.
- Application rows include only review display fields and short-lived voice URLs. Raw identity object keys, deletion schedules, provider metadata and bank secrets are excluded. An expired identity document is unavailable; a signing failure returns `voiceIntroUnavailable` rather than a stale private URL. Identity document access remains a separate audited request. Review accepts both legacy string and BSON profile owners. Concurrent review conflicts return 409; application, profile, audit and notification writes remain transactional.
- `GET /admin/metrics`: ADMIN only, `private, no-store`. Uses bounded database aggregations and counts instead of loading every payment/call into API memory. Preserves the existing captured-payment and completed-call definitions. Empty data produces zero; read failures produce 503. The console rejects incomplete or malformed totals instead of displaying invented zero values. All-time aggregation load and reporting rollups remain a separate capacity gate.

- `POST /auth/admin/login`: creates an expiring, server-revocable Admin session and `ADMIN_LOGIN` audit in the same MongoDB transaction before returning a bearer token. JWTs include a `sid`; previously issued sessionless Admin tokens require a fresh login. A replica set is required for these writes.
- Admin sign-in is guarded before credential lookup: ten attempts per normalized email and sixty per peer IP in fifteen minutes, counted atomically in Redis across API instances. Responses return 429 with `Retry-After` at the limit. Redis unavailability, invalid counter results or an enforcement timeout return 503 rather than bypass the guard. Keys hash the email and address; no raw credentials are stored. Forwarded IP headers are not trusted by default; deployment must configure and validate trusted ingress separately. The existing sign-in form displays the API error without a layout change.
- `GET /auth/admin/me`: authenticated ADMIN only; returns `{ id, email, name, role }` from the active account validated by the JWT strategy. Responses are `private, no-store`. Mobile accounts receive 403. Clients preserve their session on connectivity failures and reauthenticate after invalid sessions.
- `POST /auth/admin/logout`: authenticated ADMIN only; atomically revokes the owned session and writes `ADMIN_LOGOUT`. The shared `POST /auth/logout` applies the same Admin behavior. A server or connectivity failure is not confirmed logout: the admin client keeps the session and offers retry through the existing error banner. A stale response cannot clear a newer login.
- Protected HTTP requests validate subject, session ID and supported role claims, then load the current active account and owned, unexpired server session. Admin permissions come from the current Admin record. A mobile User record cannot supply Admin authority. Mobile session reads, refresh, logout, closure cleanup and notification-session checks accept both historical string owners and BSON ObjectId owners; new Admin session owners use a native ObjectId schema. No historical database rewrite is performed.
- Mobile profile, registration, device and account-deletion routes reject Admin principals. `POST /auth/refresh-token` validates the signed subject/session/role shape, requires an active Caller/Host and atomically replaces the stored refresh hash; a replay cannot renew the same session again. The existing shared logout route supports each actor's own session type.
- Authenticated own-profile and onboarding-restoration reads explicitly include saved DOB, which remains excluded by default from ordinary profile queries. Both supported owner-ID representations can restore and edit the profile. Registration bounds match the existing profile contract: names 60 characters, languages 10, Caller intents 10, Host topics 8, topics 80 characters, city 100, bio 500 and referral codes 64. Invalid or object-shaped fields are rejected before persistence; the established screens and valid request flow are retained.
- Feedback and connections match both stored account-ID representations for owned calls, ratings and host profiles. New feedback and connection owners are canonical BSON IDs; rating aggregation includes historical string IDs. Duplicate feedback is idempotent and a foreign caller cannot access the receipt. The disposable MongoDB tests exercise both representations, rating expiry and rank-change notification persistence.
- `POST /storage/presigned-upload-url`: HOST only. Body `{ prefix: 'voice-intro', contentType: 'audio/mp4', byteLength: 12345 }` requires the actual recording byte length, an integer from 1 through 10,485,760. The URL signs Content-Length and Content-Type for the client's later PUT and retains its existing 900-second expiry. The returned `publicUrl` identifies an account-owned draft upload, not a final profile recording. Both mobile clients supply the measured local size; coordinate API/mobile rollout because requests without the size now receive 400.
- `POST /hosts/voice-intro`: verifies the caller owns the draft URL, checks stored MP4 audio size/container/duration, then returns the final server-owned `voiceIntroUrl`. Clients must retain that returned URL rather than the presign response's draft URL. Limit: 10 MB, 10�30 seconds with a small AAC-padding tolerance. Applications under review, approved accounts, and closed accounts cannot replace onboarding audio through this endpoint.
- `POST /hosts/application/submit`: requires that Host's finalized recording and privately stored identity document with consent. Document linkage, submission and DigiLocker persistence use MongoDB transactions; a replica set is required. A concurrent state change causes a conflict instead of overwriting review or closure.
- DigiLocker live callbacks consume a shared, account-bound, expiring Redis OAuth state exactly once. Provider failures do not create a verified identity. Live status requires recorded live provenance; historical records without it require explicit review. Development simulations are recorded as `SANDBOX`.

Existing mobile screens and the established onboarding flow remain unchanged. Existing pre-hardening voice uploads must be recorded/uploaded again before a new submission; they are not silently treated as owned, validated recordings. Configure object-storage lifecycle for abandoned drafts and validate real recorder/provider compatibility in the acceptance environment before release.

Draft signing, voice finalization and private identity-document uploads also use
shared Host/fleet admission before expensive work. KYC admission precedes multipart
buffering; file size remains 10 MiB with one file, one consent field and two parts.
Over-limit requests return 429 and unavailable/corrupted/uncertain admission returns
503, with a public message, `retryAfterSeconds`, `Retry-After`, private no-store and
connection closure. Failed or invalid admitted attempts retain their rate charge;
concurrency permits are released after the handler actually settles. Existing
workflow validation and success bodies remain. See
[storage reliability](storage-media-reliability.md) for settings and acceptance
limits; Redis/provider/device verification remains a release gate.

## M10 financial accounting (release acceptance in progress)

`GET /api/v1/admin/payments/financial-events?cursor=…&scope=pending` is an authenticated,
private/no-store, 25-row descending cursor page for current Super Admin, Finance,
Operations and Fraud/Risk users. Rows expose normalized refund/dispute references,
integer INR amounts, provider state/deadline, receipt-free payment linkage and
`REVIEW_PENDING`/`APPLIED` accounting status. `scope=all` retains checked history.
Projection status, current provider deduction/check time, review error and
server-derived current Caller are separate from original snapshots. Caller, Host,
Support and Moderator access is denied. This GET does not mutate balances.

The existing signed `/payments/webhook` records external refunds and dispute
events durably, deduplicates provider event IDs and rejects identity conflicts.
Known M09 refund receipts retain their existing processing. Remaining approved
M10 accounting and workflow contracts are documented in
[M10 refunds and disputes](m10-refunds-disputes.md).

M10 provides owned Caller refund requests, financial Admin proposals/rejection,
independent approval and bounded pending/all-history reads. **Two distinct current
Finance/Super Admins** are required for every voluntary refund. Requests/proposals
do not reserve money. Approval checks the original provider capture/refunds,
revalidates transactional eligibility and commits full cash compensation plus a
durable original-key refund obligation, audit and notification. Provider completion
is separate. Existing Caller transaction and Admin ledger controls are connected.
See the linked document for exact endpoints, leases, cooldowns and fences.
Wallet accounting primitives, debt-first captured recharges, capacity-safe pending
restoration, authoritative debt admission and existing Caller/Admin accounting
display are implemented. `GET /wallet` adds `debtBalancePaise` and
`pendingCashRestorationPaise`; `totalUsablePaise` excludes pending cash and is zero
while debt remains. Order/verification responses expose the original capture's
`debtRepaidPaise`/`walletCreditedPaise` split. The immutable full recharge and
separate repayment ledger are retained. Owned transaction metadata includes only
whitelisted safe numeric accounting fields. New transaction types are
`PAYMENT_REVERSAL`, `CASH_RESTORATION`, `CASH_RESTORATION_RELEASE` and
`DEBT_REPAYMENT`; compatible clients are required before their production rollout.

Caller deletion state now includes debt and pending restoration. An optional
`expectedPendingCashRestorationPaise` (legacy default zero) binds forfeiture to the
reviewed amount; a changed value conflicts. Debt remains due after deletion.
Same-phone registration now carries remaining debt through a private canonical
financial identity and atomic `DEBT_TRANSFER_IN`/`DEBT_TRANSFER_OUT` ledger entries.
Original closure snapshots stay unchanged; welcome credit is not repeated.
Deletion text explains carry-forward. Wallet/history loading, checkout creation,
capture, call admission and deletion ensure the server-owned identity. Incomplete
onboarding cannot create new checkout orders or start calls. Already-captured
legacy payments still settle. Retained fingerprint keys and reviewed financial
identity indexes are production startup requirements; see the M10 document.
Authoritative external refund/dispute projection is connected with persisted
claims, current capture/resource validation, per-payment revision fences, atomic
cash/debt deltas and durable bounded recovery. External refund shortfalls become
debt. A deleted original Caller's win cancels remaining debt up to the reduction
and forfeits surplus restoration even after same-phone registration. A forfeiture
reserve prevents double collection after later loss. Promo/Host earnings and
late-capture forfeiture remain unchanged.

`POST /api/v1/admin/payments/financial-events/:eventId/reconcile` accepts only an
empty body, uses current financial-reader authorization, audit, original event
binding and a 30-second cooldown, and returns `CHECKED`, `REVIEW`, `PENDING` or
`BUSY` with error/check time. It issues no refund or dispute accept/contest action.
All unsubmitted refunds honor financial review holds and resume only with their
original obligation after verified clearance. Current Admin components expose
this check, retained history and wallet integrity/debt inspection.
A request/proposal or queued obligation is
not evidence that money reached the bank.

## M12 payout recovery hardening

Completed Host payouts now have a persisted daily backup receipt check, separate
from open payout recovery. Verified missed reversals pass the original-debit
integrity check and reuse atomic restoration/closed-Host forfeiture. A missing
receipt does not release funds. Late bank references can fill an empty UTR without
repeating money or notifications. Existing Host/Admin response shapes and UI flow
are unchanged; claim/schedule/error fields remain internal.

Payout callbacks still require the exact raw-body HMAC and now share strict INR,
paise/resource/reference validation with provider reads. Supported event/status
pairs must agree; unrelated/downtime events are not parsed as financial receipts.
RazorpayX reads/writes share a database-clock quota, redirect rejection, deadline
and one-megabyte response bound. Known pre-HTTP rejection releases only unsent
validation/dispatch allowance; network uncertainty preserves original attempts.
See [Host payout integration](host-payout-integration.md) for configuration,
indexes, recovery limits and unresolved release gates. No new public money
override or automatic receipt-less reservation release is exposed.

### M12 stored-wallet integrity and retry eligibility

Host balance/money/closure operations reject duplicate BSON/string ownership
(409), malformed owners (409), and corrupt/missing/unsafe stored counters or
financial totals (503). No successful zero balance is invented. The shared check
also protects actual call-income/referrer credits, matured settlement and payout
status accounting inside the existing transaction; other participant charges and
journals roll back on failure. Normal ownership/role gates remain unchanged.

`GET /admin/payouts/review` adds boolean `canRetry` per row, using the existing
server retry window and absence of a provider payout ID. Admin accepts older
responses without the field but treats them as ineligible. The mutation still
rechecks the authoritative window and identity; the field grants no financial
permission. Old receipt-less withdrawals remain reserved until a matching
provider receipt is verified, including after an empty exact-reference search.
No release/override/replacement endpoint is added. Existing mobile responses,
visual design and closed-account forfeiture remain unchanged. See
[batch 32 evidence](evidence/dev-qa/readiness-batch32-2026-11-21.md).

### M12 receipt ownership and completed-recovery review

Receipt application rejects duplicate provider receipt ownership and malformed
raw stored withdrawal identities with 409, before committing any wallet/journal
change. A partial unique provider ID index supplies concurrency enforcement;
index readiness is a production startup gate, not a runtime index migration.
Existing webhook HMAC/resource ownership, exact paise/fund/reference checks,
terminal idempotency and closed-account forfeiture remain authoritative.

Original reversal journal evidence is read without ORM conversion. Its raw
owner, key, amount, type, reference and literal settled boolean must match.
Confirmed unchanged completed receipts clear review errors transactionally,
including through the existing manual provider check, without repeating funds.
Startup requires declared payout/wallet/earning-journal indexes; no financial
index is created automatically in production.

`GET /admin/payouts/review` now returns the union of under-review payouts and
completed payouts with a recorded failed/missing backup receipt check. Each row
adds nullable `recoveryError` (`RECEIPT_NOT_FOUND` or `PROVIDER_CHECK_FAILED`),
`lastCheckedAt` and `nextCheckAt` (canonical ISO or null). Admin accepts older
responses without these fields. Completed rows always have `canRetry: false`.
The existing role gate, fifty-row keyset pages and cursor direction are unchanged;
reads project only review fields and have a five-second database limit. The
existing Host finance inspection/reconciliation endpoints handle follow-up. No
new financial override, payout POST or mobile API shape was added. Exact checks
and limitations are in [batch 33 evidence](evidence/dev-qa/readiness-batch33-2026-11-21.md).

### M12 recovery health

`GET /admin/host-finance/recovery/health` is an Admin-only private/no-store read.
It returns `checkedAtIso`, `overdueAfterSeconds: 900` and up to eight unique-reason
issues with `code`, Mongo `recordId`, nullable `hostId` and nullable `payoutId`.
No monetary/provider action is performed. Failed probes return safe 503, never
a fabricated empty healthy result. Caller/Host/unsigned access is denied.

The fixed reason list covers overdue dispatch, open-check age/missing checks,
completed-check age/missing schedules, eligible settlement and submitted bank/UPI
verification. The existing Admin table/inspector consumes cancelable bounded
reads and keeps withdrawal records available if monitoring is unavailable.
See the [monitoring contract/runbook](host-payout-recovery-monitoring.md) for
exact predicates, indexes, events, routing requirements and acceptance limits.

## M12 validation history recovery

Host bank/UPI verification and refresh endpoints retain their existing status
contracts. Uncertain validation history processes one provider page per check
and stores internal, attempt-bound progress. Partial searches leave the current
pending/validating status in place. Public payout-method responses exclude
checkpoints; no mobile or Admin route/screen change is required.

The existing Admin verification resolve/reset endpoint returns 409 while a search
is incomplete, with a retry/progress message. It preserves the method and does
not resubmit a paid validation. Existing age, explicit confirmation, receipt
identity and authorization gates remain. Fields/indexes/rollout are documented
in [validation recovery](host-payout-validation-recovery.md).

## Owned Connections pages and unlink (2026-11-21)

Caller-only `GET /connections/page` returns `{ items, nextCursor }`; integer
`limit` is 1–50, default 20, and optional `before` is an exclusive ObjectId cursor.
Ordering is saved-row insertion ID descending. Candidate filtering can leave an
empty page with continuation. `GET /connections` retains its array shape with a
50-row consideration cap. Both endpoints send private/no-store headers.

`DELETE /connections/:hostId` removes all owned scalar BSON/string pair variants
and preferences in one transaction. Array ownership cannot authorize unlink;
foreign pairs remain. Feedback, call history and earnings remain unchanged.
Exact Host details now fail explicitly when authoritative presence cannot be read.
See [Connections integration](connections-integration.md) for fields, index rollout,
Home cache behavior, exact call preparation and remaining UI/acceptance work.

## Paged available Host discovery (2026-11-21)

Caller-only `GET /discovery/hosts/page` returns `{ hosts, nextCursor }` with
private/no-store headers. `after` is an exclusive lowercase 24-character account
ID; `limit` is 1–50, default 50. Existing discovery filters plus `hostLevel` and
`newHostsOnly=true|false` apply to bounded presence candidates. A filtered empty
page can still have a continuation. The client must keep paging rather than
interpret that as a complete empty result. Presence failure returns an API error.

Existing `/discovery/hosts` retains its bounded legacy array contract. Detail,
filter, financial and Admin contracts are unchanged. See the
[discovery paging notes](discovery-pagination-integration.md) for consistency,
rollout and remaining M13 work.

## Admin reviewed-KYC expiry recovery

- `GET /admin/host-applications/:id/kyc-retention/recovery`: authenticated ADMIN,
  private/no-store. Returns `applicationId`, `eligible`, nullable `reason`,
  `reviewAuditId`, `documentFingerprint`, `reviewedAt`, proposed `deleteAt` and
  `currentDeleteAt`. Eligible responses contain a document-bound review and a
  proposed deadline exactly 30 days later. Blocked responses contain no repair
  authority; an already-present valid deadline is shown in `currentDeleteAt`.
- `POST /admin/host-applications/:id/kyc-retention/recover`: the same Admin boundary
  and cache policy. Body: `expectedReviewAuditId` (Mongo ID),
  `expectedDocumentFingerprint` (64 lowercase hex characters), `confirm: true`,
  and `reason` (trimmed, 1–500 UTF-16 code units). Returns `applicationId`,
  `status: REPAIRED`, the matched `reviewAuditId`/`documentFingerprint`, and
  committed `deleteAt`. There is no automatic write retry in the Admin client.
  An identical confirmed operation can replay its durable receipt.
- Malformed input is 400; missing applications are 404; unsupported/unproven,
  stale or conflicting state is 409. Database or unknown-commit failures are 503
  with a safe unconfirmed message, never invented success. Caller/Host identities
  cannot access either route. The normal review API response remains unchanged.
- Review receipts now bind the owned immutable key fingerprint and exact
  consent/submission/review dates. Legacy logs without that binding remain held.
  The endpoints never return raw object keys, identity data or signed URLs and
  never perform provider I/O in their transaction. A restored deadline already
  in the past can enable the existing cleanup worker. Actual historical repair
  requires separate operational approval.

See [storage recovery operations](storage-media-reliability.md#verified-reviewed-kyc-expiry-recovery)
for proof, index, acknowledgement, rollback and rollout requirements.

## Verified historical safety-ban recovery (2026-11-22)

Admin-only, private/no-store `GET /admin/moderation-reports/:id/media-removal/recovery`
returns a safe recovery preview: `reportId`, `recoverable`, nullable `reason`,
`banAuditId`, `restrictedAt` and `activeCallCount`. It does not mutate anything.
`POST /admin/moderation-reports/:id/media-removal/recover` accepts only
`{ expectedBanAuditId, confirm: true }`. The server rechecks unique saved BAN
evidence, current banned mobile identity and unsettled call ownership/timeline.
Clients cannot supply cutoffs or targets. Invalid/missing IDs yield 400/404;
unsafe, changed or already queued work yields 409. Current Admin roles retain
their existing approved authority; mobile identities are denied.

The atomic write revokes the banned account's session anchor, saves proven
unsettled call intent at the audit timestamp, initializes the RTC outbox and
adds REPORT_LEGACY_RECOVERY audit evidence. A 201 response contains `reportId`,
`mediaRemovalStatus: PENDING` and `callSettlementPending`. It does not claim
completed settlement or provider removal. Earlier ending/funding/reconnect
boundaries, existing rates, completed financial history and forfeiture stay
unchanged. Unprovable historical aggregate usage requires review. Existing
status/retry routes remain the follow-up workflow.

See the [full audit/recovery contract](integrity-audit-and-recovery.md), including
the read-only local audit's separate `banEvidence.verified` field, which is not
write authorization. There is no UI change, automatic bulk recovery, production
audit, data rewrite or identity-merge operation in this implementation.

## Call/safety recovery health (2026-11-22)

Admin-only `GET /admin/call-recovery/health` returns private/no-store
`{ checkedAtIso, overdueAfterSeconds: 120, issues }`. At most eight unique fixed
reason samples include `code`, `resource: CALL|SAFETY_REPORT`, a lowercase Mongo
`recordId`, and a validated UUID `sessionId` or null. The read covers overdue or
invalid-clock settlement/terminal delivery, overdue or unproven media removal,
explicit media review and unqueued historical bans. It is not a complete queue,
count or global readiness result. Any probe failure returns a safe 503.

`GET /admin/moderation-reports/:id/media-removal` adds nullable `queuedAt` for the
actual recovery queue time. Existing `requestedAt` stays the restriction/billing
cutoff. New bans, verified legacy recovery and eligible audited manual retry
record actual queue time transactionally. Provider progress does not reset it.
No client supplies these dates; no balances or moderation decisions change.

The Admin client validates this bounded contract through the existing
authenticated, cancelable, no-store, deadline/session-fenced read helper. There
is no screen change. Exact predicates, indexes, scheduled events and remaining
external alert/rollout acceptance are in the [monitoring runbook](safety-recovery-monitoring.md).

## Legacy Host referral statistics

`GET /api/v1/referrals/stats` is Host-only, private/no-store and accepts optional
scalar hexadecimal `cursor`. It keeps legacy qualification/tier/commission totals,
returns at most 30 `referralList` entries with canonical `id` and adds nullable
`nextCursor`. Totals remain global for the owned account. Native scalar ownership,
duplicate-invitee and safe integer-paise checks refuse unproven data with generic
503 rather than false totals. Missing profile is 404; unsupported query is 400.

`shareUrl`/`whatsappShareUrl` are null without an approved backend-only
`REFERRAL_PUBLIC_ORIGIN`; configured values must be HTTPS origins without
credentials/path/query/fragment. Clients must handle nullable links and paging.
Two named compatibility indexes and existing owner-index metadata are production
startup gates. This read does not enable or credit the new pilot. Exact indexes,
compatibility, remaining accounting/Admin/mobile work and rollout are in
[Referrals integration](referrals-integration-plan.md).

## Internal settled-call funding record

New wallet call-debit metadata saves `debitFundingVersion: cash-promo-v1`,
`cashDebitedPaise` and `promotionalDebitedPaise` alongside requested amount and
shortfall. The server owns these fields and preserves promotional-first spending.
New settlements atomically store nullable `CallSession.callerFunding` containing
`version`, both amounts and `cashFundedSeconds`. Seconds are the floor of billed
seconds times cash debited divided by the calculated price, using exact integer
arithmetic. Shortfall and promotional credit never become cash-funded seconds.

Retries require owned scalar identity/reference/type and matching requested amount
when saved. Marked receipts also require consistent funding/shortfall, a supported
version and completed status. Invalid evidence holds settlement. Unmarked legacy
receipts retain unknown funding; already-ended historical calls are unchanged.
Zero-charge new settlements have proven zero funding. The record is internal: no
route, public mobile payload or UI changes, historical rewrite or pilot reward
activation is included. Full eligibility, payment/reversal provenance, campaigns,
attribution and reward processing remain separate work. See the
[Referrals plan](referrals-integration-plan.md) and
[batch 73 evidence](evidence/dev-qa/readiness-batch73-2026-11-22.md).

## Legacy referral handling during registration

The existing `POST /auth/register/caller` and `POST /auth/register/host` request and
response shapes are unchanged. Optional legacy Host codes are trimmed/uppercased
and resolved inside profile creation. New attribution requires a scalar,
unambiguous APPROVED Host profile and an ACTIVE HOST account. Missing/ineligible/
self referrals return the same generic 400; malformed/ambiguous ownership or
database availability returns a safe 503 without private account details.

Existing-profile retries preserve saved attribution. Transactional account/profile
version fences recheck concurrent restrictions/approval changes without changing
referrer edit timestamps. Failure rolls registration, welcome credit and fences
back together. Concurrent Host registration returns the first committed profile,
application and wallet. The ₹15 welcome rule and legacy role pairing remain.

Generated Host codes retain the existing format and use Node's uniform crypto
generator. An explicit code-unique collision retries the whole transaction up to
five candidates; exhaustion is a generic 503. Unrelated duplicates do not use this
retry path. Existing codes are preserved. Production startup checks the existing
`referralCode_1` unique/simple index and reviewed `campaign_profile_owner_compat`
index; no index/data rollout was performed. This does not activate the pilot or
replace its planned campaign/registry/attribution/reward contracts. See the
[Referrals plan](referrals-integration-plan.md) and
[batch 74 evidence](evidence/dev-qa/readiness-batch74-2026-11-22.md).

## Disabled referral campaign foundation

Caller code issuance is also implemented separately; see the protected route at
the end of this document. Campaign activation, attribution and rewards remain off.

Batch 75 adds these private Admin routes under `/api/v1`. All existing Admin roles
can read or pause; JWT/session and role guards apply. Responses use
`Cache-Control: private, no-store, max-age=0`. No mobile screen or registration
payload changed.

| Route                                                   | Current behavior                                                                  |
| ------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `GET /admin/referral-campaigns?cursor=...`              | At most 30 campaign roots with their latest immutable terms.                      |
| `GET /admin/referral-campaigns/:id/versions?cursor=...` | At most 30 immutable snapshots owned by that campaign.                            |
| `POST /admin/referral-campaigns/:id/pause`              | Pause one draft with transactional current Admin/session validation and an audit. |

Lists return `{items, nextCursor}` in descending BSON insertion-ID order. Cursor
is optional scalar hexadecimal Mongo ID; unsupported query fields and arrays
return 400. There is no configurable page size. With the current unique track
constraint, healthy campaign roots number at most two; version history can grow
and uses its own compound page index.

Campaign fields: `id`, `track`, `latestVersion`, `definition`, `definitionHash`,
`budgetCapPaise`, `reservedLiabilityPaise`, `paidLiabilityPaise`,
`remainingBudgetPaise`, `status`, `revision`, `createdAt`, nullable `pausedAt`,
`pausedBy`, `reason`, `pauseRevision`, and literal false `activationEnabled` and
`accountingAvailable`. Amounts are non-negative safe integer paise; remaining
equals cap minus reserved and paid. These are disabled foundation counters, not
reconciled reward-accounting results. Status is only DRAFT or PAUSED.

Each immutable history row has `id`, `campaignId`, `definition`, `definitionHash`
and `createdAt`. Definition contains the fixed approved `referral-pilot-v1` INR
terms, track/role pairing, version, reward amounts, qualification thresholds,
earning clock/window, total budget, per-referrer cap and UTC start/end timestamps.
The latest definition's budget equals the shared root cap. Old snapshots remain
unchanged when a later version is provisioned. See the
[Referrals plan](referrals-integration-plan.md) for exact terms.

Pause accepts only `{expectedRevision, requestKey, reason}`. Revision is an
integer from zero through `Number.MAX_SAFE_INTEGER - 1`; key is a UUID (normalized
to lowercase); reason is trimmed and 10–500 Unicode characters. Success is 201
with `{campaign, replayed}`. The first pause increments revision and records
`pauseRevision`; an exact actor/key/payload retry returns `replayed: true` without
another audit. It returns the current still-paused root, even if newer immutable
terms increased its revision since the original pause. A different actor, changed
payload, already-paused competing request or stale revision returns 409.

Missing/invalid authentication returns 401, non-Admin or revoked/stale mutation
authority 403, invalid input 400, unknown campaign 404, and unproven stored terms,
unsafe counters or database failures a generic 503. Pause revalidates and fences
the current Admin account and owned unexpired session inside the same transaction
as the state and audit. Audit failure rolls back all mutation. Responses omit
private replay hashes/keys. No browser amount assertion, wallet credit or external
provider request occurs.

Explicit backend `REFERRAL_PILOT_DRAFTS_JSON` configuration can provision disabled
drafts and contiguous immutable versions. There is no public validation/invitation,
activation/resume, interactive editor, reward, summary or review-queue API in this
foundation. Configuration removal never deletes/unpauses state. New versions
share the root's pause and liabilities and cannot reduce the cap below committed
liability. Production requires three reviewed indexes before startup; no runtime
production index creation is attempted. See the
[configuration and rollout guide](referrals-campaign-configuration.md) and
[batch 75 evidence](evidence/dev-qa/readiness-batch75-2026-11-22.md).

## Caller referral code identity

`POST /api/v1/referrals/me/code` requires a current signed-in Caller, completed
Caller profile, empty JSON body `{}` and no query parameters. It returns 201 with
`{code, role: 'CALLER', programAvailable: false, sharingAvailable: false, shareUrl: null}`.
The code is stored in `referral_codes` and follows `SAMVAD-C-` plus eight uppercase
base-36 characters. Native owner checks, unique indexes and bounded transactional
conflict retries make requests idempotent. The current/newest session is rechecked
inside the transaction and account/profile/session fences prevent stale writes.
Responses are private/no-store/max-age=0. No client owner/code/amount assertion is
accepted, and no private registry metadata is returned.

Invalid input is 400, missing/expired/superseded authentication 401, wrong role or
unavailable Caller eligibility 403, and storage/integrity/collision exhaustion a
generic 503. New Caller registration creates this identity atomically with its
existing profile/welcome/session work; retries preserve saved attribution/code.
Existing response shapes and legacy Host-code validation/commissions remain.
There is no public sharing, code validation, pilot attribution or reward issuer
in this route. Production startup requires the three additive code/legacy indexes
and existing ownership/session gates described in the
[Caller code guide](referrals-caller-codes.md). No production rollout was run.
