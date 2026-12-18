# Caller and Host notifications

## Explicit failed-push recovery (2026-12-05)

Operations and Super Admins can inspect failed records from existing campaign details and acknowledge possible duplicate delivery before retrying an eligible record. The authenticated endpoints are `GET /admin/notification-campaigns/:id/recovery?cursor=...` (20 records per page) and `POST /admin/notification-campaigns/:id/notifications/:notificationId/retry`. Confirmation contains only `expectedAttempts`, `acknowledgeDuplicateDelivery: true`, and a 1–500 character reason. It does not accept new recipients, message content, dates or delivery limits.

The persisted Admin/session, original campaign approval, message/recipient binding, active recipient, consent, receipt shape, expiry and failed state are rechecked. Admission and `NOTIFICATION_PUSH_RETRY` audit are atomic. Repeating the exact confirmation returns its saved receipt; a different confirmation for that same attempt is rejected. The worker retains delivery receipts and the cumulative attempt count, so an exhausted automatic retry sequence is not restarted. An explicit confirmation authorizes another attempt; provider throttling, offer quotas, quiet hours, current session/device/consent and original expiry still apply. Campaign approval is also rechecked before sending a manually recovered push. Delivery can still be duplicated after an uncertain provider outcome; the acknowledgement does not promise exactly-once delivery.

Provision the additive `notification_campaign_retry` index on `NotificationRecord` with keys `{ campaignId: 1, pushStatus: 1, _id: -1 }` and simple collation before production startup. Its schema declaration is implemented and disposable database tests create it locally; production provisioning has not been performed. No existing indexes or notification records are removed. `pushRetryAuditId` is nullable for legacy records; malformed markers remain held before worker claim.

Local development evidence is recorded in [the active goal evidence](evidence/dev-qa/development-2026-12-05-progress.md). Browser acceptance and the wider development goal remain open.

## Receipt review inventory (2026-11-25, batch 173)

The opt-in integrity audit now reports invalid delivery receipts on active,
unexpired notification work. It imports the existing worker predicate from the
shared notification policy module, preserving the exact delivery expression and
all worker behavior. Missing legacy fields, empty arrays, valid earlier receipt
hashes and duplicates remain supported; malformed values stay untouched.

The finding contains only `pushDeliveredTokenHashes` and
`INVALID_DELIVERY_RECEIPTS` with the existing opaque record reference. It does not
include the stored value. Default audit scope, campaign observations, terminal or
proven expired work, the collection registry and repair/resend restrictions stay
unchanged. See the [audit runbook](integrity-audit-and-recovery.md) and
[batch 173 evidence](evidence/dev-qa/readiness-batch173-2026-11-25.md) for checks
and remaining whole-product gates. No Admin/mobile UI or policy decision changes.

## Saved delivery receipts and incoming-call logging (2026-11-25, batch 172)

The worker validates the stored receipt shape in MongoDB before immediate or
scheduled claim. It accepts a missing legacy field or an array of canonical
lowercase SHA-256 strings, including empty arrays and existing duplicates. It
does not rely on Mongoose casting to establish the stored shape. Malformed
records, including null, remain unchanged for review; appending an accepted
receipt to a null field would otherwise fail after the provider send.

The owned lease proof also requires the same receipt snapshot before reservation,
final sending and result/hold writes. A concurrent valid or invalid receipt change
cannot be overwritten or authorize delivery from an older snapshot. No receipt
repair, resend policy or exactly-once delivery guarantee is added. Ordinary
accepted-device suppression, receipts for earlier devices, legacy missing fields
and duplicate receipts preserve their established behavior.

The incoming-call service emits `CALL_NOTIFICATION_QUEUE_UNAVAILABLE` or
`CALL_NOTIFICATION_DISPATCH_UNAVAILABLE` when its notification boundary fails.
These warnings contain neither raw errors nor call/account/provider identifiers.
Queue failure still permits ringing and WebSocket delivery; immediate push remains
asynchronous with the existing scheduled fallback. Other call logging is outside
this change and is not certified by these checks.

The wider local regression passes 857 cases in twelve suites: 41 new real-Mongo
receipt cases, six new failure-privacy cases and all 810 retained cases. The indexed
queue control delivers healthy work after 500 malformed rows without claiming or
rewriting those rows. This is a bounded local probe, not fleet-capacity evidence.
See [batch 172 evidence](evidence/dev-qa/readiness-batch172-2026-11-25.md).

## Delivery ownership and device rechecks (2026-11-25, batch 171)

Result writes and offer reservations now prove scalar state/owner/date metadata,
the same observed lease date and attempt count, and a valid positive claimed
counter. The final safe claimed value remains supported. Array-valued metadata
cannot match a scalar lease condition or poison a decrement. Unsupported changed
evidence stays untouched for review instead of being overwritten by an older
snapshot. No data repair or new operator action is introduced.

Before sending, the worker rechecks the live scalar notice/push deadlines and
lease, together with the claim proof. Offer reservation uses that same proof
inside its existing transaction before saving a quota slot. Device rechecks
require scalar account/session/token-hash fields and absent/null revocation.
An invalid-token result can revoke only the selected unchanged active device;
it cannot change an array-valued owner or replace an earlier revocation time.

Seven result/hold writes and one device revocation write now use five-second
database execution limits and simple collation. The ringing-call lookup also has
a five-second limit. Final record/device rechecks use simple collation, so a
case-insensitive collection cannot accept a differently cased owner or state.
These are database execution limits, not an overall request/pool/network SLA.

Existing provider payloads, retry/backoff/classification, attempt refunds, offer
consent/quiet hours/caps and session replacement behavior remain. A late provider
acknowledgement can still be recorded under an otherwise unchanged owned lease;
this checkpoint does not invent a new acknowledgement, resend or expiry policy.
It cannot prove exactly-once device delivery.

The related local regression passes 647 cases across eleven suites. An additional
point-plan check forwards the observed Mongoose filter through the native driver
after a type-only adapter correction; each record/device predicate examines one
document and one key through `_id_`, with 500 unrelated rows in each collection.
This is local equivalent-read plan evidence, not a write latency or fleet-capacity
claim. Existing UI, APIs, schemas/indexes, finance rules and dependencies remain.
See [batch 171 evidence](evidence/dev-qa/readiness-batch171-2026-11-25.md).

## Reviewing held dispatch metadata (2026-11-25, batch 170)

The six-condition recovery monitor intentionally observes defined workflow
conditions. It is not an exhaustive malformed-data inventory. Use the existing
read-only integrity CLI with `--notifications` on an approved disposable local
snapshot to review notification/campaign retry counters, clocks, leases and
checkpoints that need investigation. No scan is added to the minute monitor.

The optional scan uses the exact worker counter predicate, safe scalar/date
checks and fixed field/reason codes. It preserves valid legacy counters/dates,
pristine scheduled checkpoints, future holds and terminal-state behavior. It
does not export message content or invalid values, repair data, reset retries,
acknowledge receipt or resend a notification. Existing finding limits, partial
reports and query deadlines apply.

Simple collation prevents differently cased states/versions from appearing
supported on a case-insensitive collection. The CLI also requires both enabled
check names before accepting COMPLETE; a stale engine that omits either keeps
partial output and exits 3.

The shared collection registry remains unchanged, preserving saved media audit
bindings. The new campaign alias is specific to the opted-in audit. Existing UI,
API contracts, health codes, delivery/approval/preference/financial rules,
dependencies and lockfiles remain. See the
[audit runbook](integrity-audit-and-recovery.md#optional-notification-dispatch-metadata-audit)
and [batch 170 evidence](evidence/dev-qa/readiness-batch170-2026-11-25.md).

## Campaign retry ownership and metadata (2026-11-25, batch 169)

Campaign work can be claimed only when `dispatchFailures` is missing or is a
nonnegative safe integer below the maximum safe value. Explicit null, arrays,
strings, fractions, negative values and non-finite or unsafe numbers remain
untouched for investigation. A missing legacy counter still starts at zero;
the worker does not repair contradictory stored metadata automatically. Push
attempts use the same expression as before through a shared policy helper.

Every campaign checkpoint, quiet-hours hold and failure update requires a live
scalar lease owned by the current worker and the same counter observed at claim.
An expired worker cannot increment failures, postpone recovery or replace a new
owner's state. The existing cursor and approval checks remain on recipient writes
and completion. Catch-path and early quiet-hours writes now have the same
five-second database limit as checkpoint writes. Retry timing, offer consent,
quiet hours, quotas and independent group approval are unchanged.

Page failures emit the fixed `NOTIFICATION_CAMPAIGN_PAGE_FAILED` event rather
than interpolating an exception message that may contain private database or
provider input. Existing structured dispatch summaries remain available.

Eligibility guards stay inside each indexed claim branch. A local fixture with
500 invalid counters and one eligible campaign verifies useful work proceeds
without changing the invalid rows. Its actual MongoDB plan examines 500 documents
and 501 keys after processing that eligible campaign, versus 1,000 documents and
501 keys with a shared outer guard. The same index, fixture and assertions are
used; no collection scan or wider threshold is accepted. This measures local
query work, not hosted throughput or a bound on an arbitrary corrupt backlog.

Forty new database cases cover metadata, expired/replaced owners, rollback,
recovery, quiet hours, privacy and the query plan. Full-suite results, exact
reproductions and remaining acceptance gates are recorded in
[batch 169 evidence](evidence/dev-qa/readiness-batch169-2026-11-25.md).
No mobile/Admin screen, API contract, financial rule, schema/index or dependency
change is introduced by this checkpoint. Operator recovery decisions and actual
provider/native/Redis, workload, alerting and compatible rollout checks remain.

## Provider acknowledgements, OAuth and response bodies (2026-11-25, batch 168)

A successful HTTP status alone no longer records FCM acceptance. The sender
consumes bounded JSON and requires a scalar message name in the documented
`projects/<project>/messages/<id>` format. A configured textual project must
match; numeric project aliases retain Google's supported canonical-name behavior.
This validates an acknowledgement, not device display or exactly-once delivery.
See the [Message resource](https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages)
and [send endpoint](https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages/send).

OAuth responses must contain a scalar bearer token, a supported token type and a
positive safe integer lifetime. The token supports the documented 2,048-byte
Google access-token limit; cached lifetime is conservatively capped at one hour
and keeps the existing sixty-second refresh margin. Missing/malformed metadata
does not manufacture a usable token or lifetime. Unproven responses never enter
the cache, and failed single-flight work can recover. An FCM 401 clears only the
same rejected cached token; a late old response cannot erase newer credentials.
The failed message retains its existing terminal classification and is not
automatically resent. See [Google service-account OAuth](https://developers.google.com/identity/protocols/oauth2/service-account)
and [token sizes](https://developers.google.com/identity/protocols/oauth2#size).

A device is revoked only for a consistent HTTP 404 / body 404 / `NOT_FOUND`
response with typed FCM `UNREGISTERED` evidence and no contradictory FCM detail.
Malformed or foreign error metadata does not revoke a device. See
[FCM error semantics](https://firebase.google.com/docs/cloud-messaging/error-codes).
Other existing HTTP failure and retry classifications remain.

Both Google requests reject redirects and use the existing fifteen-second request
signal. The shared JSON reader retains its one-million-byte limit and default
rejection of non-success statuses for other providers. FCM explicitly reads error
JSON under that same limit before separately checking its status/evidence.
Readers release on success, error and cancellation; unproven OAuth body contents
are not echoed in exceptions and FCM logs remain generic.

Local verification passes 765 cases across fourteen suites, including existing
notification/call and Razorpay/RazorpayX/Agora reader consumers. Four added native
loopback HTTP cases prove redirect rejection, approximately fifteen-second
stalled-body cancellation and listener cleanup. Two real-Mongo worker-to-sender
cases preserve an unacknowledged record, its saved retry deadline and active
device, then recover to one stored accepted-token receipt. These are controlled
local provider responses; no real Google push or provisioned credentials are used.
The new network-deadline cases have their own twenty-second test ceilings to
exercise the unchanged fifteen-second product signal; no existing timeout is
increased.

No mobile/Admin UI, public API, schema/index, preference/approval/financial rule,
dependency or lockfile changes. Legacy HTTP fixtures now contain the documented
OAuth/message/error response fields, with every original assertion retained.
Worker/recovery review, pending operator decisions, actual FCM/APNs/native,
deferred Redis, capacity, alerts and compatible rollout remain. See
[batch 168 evidence](evidence/dev-qa/readiness-batch168-2026-11-25.md). No release
readiness is inferred from this local checkpoint.

## Delivery admission and retry evidence (2026-11-25, batch 167)

Immediate delivery now respects the stored retry deadline, including retries
after provider failure or session replacement. Only a scalar due date or a
legitimate missing/null legacy retry date is eligible. The same existing scalar
notification/push expiry proof used by scheduled delivery applies before its
atomic claim. Source key, pending status and supported category must also be
scalar. A malformed or future record is left unchanged; hydration cannot silently
normalize that evidence into permission to send.

Both paths require an incrementable retry counter before `$inc`: a nonnegative
integer below the largest safe integer, or a missing legacy counter. Explicit
null, text, arrays, negative/fractional values, unsafe values, NaN and infinity
remain held. The numeric truncation expression runs only in the numeric branch.
Scheduled candidate reads and their conditional batch claim use the same proof,
so a counter changed after selection cannot poison valid work in that claim.
Existing overdue monitoring still observes due pending records; this change does
not invent metadata repair, resend approval or an Admin recovery action.

The existing unique source-key lookup, work indexes, six bounded probes, urgent
lane allocation, 40-record waves, retry delays, five-attempt failure handling,
120-second leases and provider admission controls remain. No schema/index,
public API, mobile/Admin screen, preference, campaign approval, quiet-hour,
financial or account policy changes. Legacy missing counters start at one under
the existing increment; malformed counters are never rewritten automatically.

Regression coverage includes immediate bypasses, both workers' invalid counters,
provider failure through scheduled recovery, replacement-session timing, a
selection/claim race and an indexed 500-invalid-record prefix followed by valid
work. These use actual disposable MongoDB persistence and a controlled push
sender, not real FCM/APNs delivery. See
[batch 167 evidence](evidence/dev-qa/readiness-batch167-2026-11-25.md) for actual
commands, failures, results and remaining gates. Coordinate compatible worker
rollout; old workers retain the admission gaps. No deployment or historical
repair is performed by this checkout.

## Campaign claim clock proof (2026-11-25)

Batch 156 adds scalar BSON date proof directly to the two atomic worker claim
branches. A scheduled campaign must have one due `scheduledAt` date. A dispatching
campaign must have one expired `leaseUntil` date before takeover. Array membership
in a date comparison does not establish either condition. Missing/null/string/
number/array clocks remain untouched; no automatic normalization or repair occurs.
The existing scalar status guard, indexed claim, sorting, five-page admission
limit, twenty-second shared budget and sixty-second ownership lease remain.

Four starting-source cases reproduced an invalid array schedule or lease creating
one notification. The fix passes all 322 notification cases across six suites,
including 265 real MongoDB cases, all 306 previous cases and sixteen new cases.
The new coverage includes overlapping workers, exact raw-record preservation,
unchanged audit/quotas, valid past dates and future-date exclusion. Full types,
scoped lint and the backend build pass. Existing indexed backlog/lease takeover/
checkpoint/consent/offer tests remain, without weaker limits or dropped indexes.

Only the claim query and integration coverage change. UI, APIs, independent
approval, preference rules and financial behavior remain. Invalid historical
clocks need approved review; this guard does not invent an operator repair or
resend policy. Browser/native/provider/Redis/workload/hosting-alert/compatible
rollout acceptance and global failures remain. See
[batch 156 evidence](evidence/dev-qa/readiness-batch156-2026-11-25.md).

## Campaign reads, preview and statistics (2026-11-25)

Batch 155 bounds each history/detail/preview database operation with five-second
`maxTimeMS`. History uses the existing ID index and retains thirty items plus the
exclusive next cursor. These are server execution bounds per operation, not a
whole-request deadline or measured production latency guarantee.

Detail uses one aggregation on the existing `campaignId_1_pushStatus_1` index
instead of four count queries. Only a scalar matching campaign ID owns a record;
only the exact scalar sent/failed/suppressed status contributes to that counter.
An owned record with malformed status still contributes to created. A successful
empty aggregation returns zeros; a lookup/statistics failure remains an error.
These counters describe retained notification records under the existing expiry
policy, not durable device delivery receipts. No historical repair is performed.

Preview rejects unsupported or ambiguous stored audience/category and an unproven
individual target. Proven scalar BSON IDs and either hexadecimal case remain
compatible. Eligible individual accounts must have a scalar Caller/Host role and
active status. Caller group counts require scalar active Caller state; Host counts
require scalar approved profile state. Group counts preserve their upper-estimate
definition; dispatch still applies its own eligibility, preferences and policy.

Production startup checks the already declared, visible, complete statistics
index with its exact key and simple collation. An approved rollout must verify
that index before startup. No schema definition, migration, remote index or
production operation changed. See the current MongoDB section in
[query-plan documentation](backend-query-plans-and-constraints.md).

All six backend suites pass 306 cases: 249 use real disposable MongoDB, 57 are
unit cases, and all 276 previous cases remain. Full types, scoped lint and the
backend build pass. The local plan fixture examined 31 history records and only
the three matching statistics records among 1,003. Mobile/Admin source and all
screen designs remain unchanged; their tests/builds were not repeated here.
Batch 154's 343 Admin cases remain historical evidence. Worker/recovery review,
operator decisions and external/global gates remain. See
[batch 155 evidence](evidence/dev-qa/readiness-batch155-2026-11-25.md).

## Campaign screen request and edit lifecycle (2026-11-25)

Batch 154 gives each open/save/action one owned AbortController. Unmount and Admin
identity/role cleanup abort the work; stale callbacks and completions cannot start
refreshes or publish into a replacement scope. Detail and preview share cancellation;
failure aborts the sibling request. Busy state belongs to the current Admin/role.
The existing duplicate-action guard remains, with no automatic write retry.

Confirmed create/update/action responses become the selected campaign before the
history/detail refresh. Failed refresh retains that acknowledgement and shows its
failure through the existing banner. A confirmed create cannot remain an unconfirmed
create form. Edits made while saving remain in the editor; the next save updates
the confirmed draft. Submit requires saving or cancelling open edits first. The
independent-approval button compares identities without case differences, matching
the existing backend rule. No layout, label, style, route or new control changes.

History and detail refresh start independently after a write. This removes their
sequential dependency; it is not a measured fleet latency or capacity guarantee.
Seventeen actual-component handler cases join the existing suite: all 343 Admin
cases pass, along with full types, scoped lint and the strict build. Controlled
hooks/API/queue tests complement real SSR checks; browser/React scheduling and
live delivery remain separate acceptance. Related Knip SSR integration now passes
all thirteen cases; root Knip still has the same 45 findings. Continue backend/read
and recovery review and the existing external/operator decision gates. See
[batch 154 evidence](evidence/dev-qa/readiness-batch154-2026-11-25.md).

## Campaign action acknowledgements (2026-11-25)

Batch 153 checks runtime campaign data instead of trusting TypeScript return types.
Create/update confirm a draft whose saved content matches the normalized request,
including audience, target, translations, destination, schedule and time zone.
Submit confirms the individual/group resulting state and absent approver; approval
confirms a scheduled group with a distinct valid creator/approver pair. Cancel
confirms the requested campaign is cancelled. Reads and acknowledgements reject
wrong IDs, malformed states/dates/identities, oversized messages/destinations and
invalid/duplicate translations. Invalid local record IDs never reach transport.

`GET /admin/notification-campaigns/:id/preview` adds `campaignId`, the canonical
saved campaign ID. Its Admin consumer binds that identity and validates the
estimated count, opt-out flag, bounded message/translation and schedule fields.
This is additive for older clients. An approved rollout must put the new backend
response before the strict Admin client; an older response fails explicitly.
No rollout, data repair or fallback preview is performed here.

All seven campaign record operations accept optional cancellation and use the
existing 15-second, no-store request options, including writes. Shared Admin
transport checks cancellation before/after fetch and after success/error body
reads. Existing token replacement and unauthorized handling remain. No automatic
write retry is introduced: a timeout or unconfirmed response does not prove the
server did not commit. Refresh the existing campaign before manually trying again.

The complete Admin suite passes 326 cases, forty new; six backend notification
suites pass 276, including 219 real MongoDB cases and one new preview contract
case. Full types, scoped lint, Admin/backend builds and formatting/spelling pass.
No screen source changes. Continue operator request/edit/refresh lifecycle and
remaining backend/read recovery review. Existing recovery policy/UI decisions,
external acceptance and global gates remain open. See
[batch 153 evidence](evidence/dev-qa/readiness-batch153-2026-11-25.md).

## Campaign lifecycle validation (2026-11-25)

Batch 152 requires scalar string status before editing, submitting or cancelling
an existing campaign. Submission separately proves the stored audience is exactly
USER, CALLERS or HOSTS before choosing its individual/group approval path. Native
array membership, missing audience and unsupported scalar audiences do not prove
a valid draft. These cases return the existing conflict response without campaign,
audit or notification mutation. There is no automatic historical repair.

Valid draft editing and all four cancellable scalar states retain their existing
workflow. The transaction, audit, creator/approver rules, checkpoint/lease/cursor,
schedule, audience selection, offer policy and worker admission code remain.
Public APIs and screen designs are unchanged. Corrupt campaign disposition still
requires approved review; this guard does not silently normalize stored metadata.

All six notification suites pass 275 cases, including 218 real MongoDB cases,
with all 261 prior cases retained and fourteen added. Full types, scoped lint,
backend build, formatting and spelling pass. Continue Admin campaign write-response
validation, request timing and operator lifecycle review; the existing client
still trusts write acknowledgements. Operator recovery policy/UI decisions and
live/provider/Redis/capacity/controlled rollout acceptance remain open. See
[batch 152 evidence](evidence/dev-qa/readiness-batch152-2026-11-25.md).

## Business behavior

- Caller and Host each have an authenticated notification inbox, unread count, read/read-all actions, and push category preferences. In-app records remain available when system push permission is denied or the provider is unavailable.
- Transactional records are created for captured wallet recharges, completed calls, Host application decisions, Host rank changes, resolved safety reports, closed support tickets, and terminal Host withdrawal states. Each uses a stable source key so an API retry does not create a second alert. A Host rank change always appears in-app; push follows the Host's Platform updates preference.
- Admin Operations and Super Admin accounts can draft a platform update or offer for one active account, active Callers, or approved Hosts. Group sends require approval by a different Super Admin. A single-account send does not need a second approval. Draft, submission, approval, and cancellation are audited.
- Admin can schedule an absolute send time and provide optional message versions for the account's preferred languages. The base message is the fallback. Offers require opt-in, pause between 21:00 and 08:00 Asia/Kolkata, and have an approved cap of one per India calendar day and three per India calendar week. Separate transactional queue and delivery reservations enforce those limits across delayed offers. The batch 64 section describes conservative retries and required worker cutover proof.
- Group dispatch scans a fixed audience cutoff in pages of up to 100 and commits recipients in ascending ID order. Each recipient's cursor advance shares its notification/quota transaction. The push worker claims up to 200 records at a time with owner leases and processes them in groups of 40. Admin results count retained notification records and their push statuses. Cancellation stops later recipient commits; already queued notices remain eligible for delivery.

## Persistence and ownership

`NotificationRecord` stores an account-scoped alert and read/push state. `NotificationPreference` stores push choices; offers default off. `NotificationDevice` binds a Firebase token to the active account session and installation ID. A revoked or expired session is excluded from delivery. `NotificationCampaign` stores the admin draft, schedule, approvals, cursor, and dispatch state. `NotificationOfferQuota` enforces offer limits. Records expire after 180 days, or 30 days for offers; quota records expire after 14 days. The inbox is paginated by descending MongoDB ID. All mobile read and update endpoints derive the recipient from the JWT and never accept an arbitrary recipient ID.

FCM push contains a generic preview and the notification ID. The app retrieves the account-owned record before opening its approved destination. This avoids exposing a prior account's message if a device changes accounts while a push is in flight. Android and iOS handle Firebase notification taps after cold start or from the background; foreground Firebase messages refresh the inbox and show a generic local alert when permission allows it. Returning to the app refreshes the device registration after a system permission change. FCM delivery is at least once: a provider acknowledgement followed by a lost database acknowledgement can still create a duplicate device alert. In-app records remain idempotent.

## API and screen map

| Surface                        | Endpoints or behavior                                                                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Caller and Host inbox          | `GET /api/v1/notifications`, `GET /api/v1/notifications/unread-count`, `GET /api/v1/notifications/:id`, `POST /api/v1/notifications/:id/read`, `POST /api/v1/notifications/read-all` |
| Push settings and installation | `GET/PATCH /api/v1/notifications/preferences`, `POST/DELETE /api/v1/notifications/devices`                                                                                           |
| Admin campaign console         | `GET/POST /api/v1/admin/notification-campaigns`, `GET/PATCH /:id`, `GET /:id/preview`, `POST /:id/submit`, `POST /:id/approve`, `POST /:id/cancel`                                   |
| Mobile screens                 | Existing Caller notification layout connected to the API; Host inbox and preferences added under Host Settings. A push tap resolves the record after authentication.                 |

## Admin read reliability (2026-11-20)

The existing campaign screen now uses account-scoped component lifetime and guarded cursor reads. Refresh cancels and supersedes an older page; duplicate next-page requests are suppressed, repeated cursors fail visibly, duplicate rows are merged by campaign ID and a failed later page retains loaded campaigns. Reads use no-store, cancellation and a 15-second deadline. Successful private GET responses are rejected if the admin token changed while the response/body was arriving. Sign-out retains its existing newer-login protection.

Campaign list/detail payloads are validated before rendering. Nullable target and schedule fields match the backend schema; unknown statuses, malformed dates/counts/translations and pages above the server's 30-record limit fail rather than producing empty success states. Actions prevent overlapping submits/opens, and switching admin identity resets the screen. Existing audience, approval, layout and navigation decisions are preserved. The sidebar's existing controls support Enter and Space without a layout change.

Admin regression and build results, including the incomplete browser confirmation/notification journey, are recorded in `docs/evidence/dev-qa/readiness-batch7-2026-11-20.md`. The scripted UI fixture does not prove real campaign dispatch, provider delivery or backend authorization.

## Inbox and current-device hardening (2026-11-22)

Batch 62 is an M19 engineering checkpoint, not full module/release acceptance.
It preserves the existing screens, navigation, campaign permissions, generic
push previews and one-newest-device account policy.

Inbox pages, details, unread counts and read/read-all writes now explicitly
require a scalar string recipient and a future scalar Date expiry. TTL cleanup
is asynchronous and no longer acts as authorization. Expired, missing or
malformed expiry metadata cannot expose a retained record. Native array-valued
owners do not authorize apparent members. Reads retain insertion-ID keyset
pagination, a maximum of 30 records, public-field projection and five-second
MongoDB execution limits. Internal source keys, leases and tokens are not returned.

The public notification payload adds `recipientId`. The mobile client checks
that owner, requested ID, field bounds, dates, page size/order, exclusive cursor
and continuation before accepting a response. It rejects stale account responses,
unconfirmed read/preferences/device results and negative/unsafe counts instead
of inventing success. Preference and bulk-read mutations retain the account that
started the action; an old screen cannot apply them to a newly signed-in account.
Device registration still works during authentication/onboarding restoration
without requiring the screen store to be initialized first. The shared token
lifecycle fences those transport operations.

Registration and preference writes now prove the active mobile account and
current owned, unexpired session inside a retryable database-only transaction.
A User version write serializes them with account logout/replacement/closure.
Session ownership accepts existing BSON/canonical-string representations, with
scalar proof excluding arrays. A missing legacy account anchor selects only the
newest unexpired session. A saved installation fingerprint must match the
registering installation; records are not rebound from an arbitrary installation.
The existing token-based reinstall recovery rechecks the account/session in a
fresh transaction after a duplicate-key abort. No provider call occurs in a
replayable transaction.

The worker proves active recipient status/role and the newest owned session,
then selects at most two candidate registrations to detect ambiguity. Only one
unambiguous current-device registration is eligible; malformed token/hash or
installation proof fails closed under the existing bounded retry policy.
Preferences must contain real booleans; offers are never opted in by a truthy
array. Missing legitimate preference fields retain approved defaults.

Immediately before contacting the sender it rechecks the current recipient,
session, device binding and live owned delivery lease/expiry. Session replacement
or token rotation queues another attempt; a ban suppresses delivery. A lost lease
cannot trigger a fresh send or overwrite another worker's state. A provider
invalid-token result only revokes the original account/session binding, preserving
a device rebound to another account during the external request. Incoming-call
eligibility also proves scalar Host ownership. Candidate/claim/claimed reads
remain bounded to 200 records, with five-second Mongo execution limits; the
existing groups of 40 remain.

These checks are point-in-time proofs. Firebase/provider delivery is still at
least once: a send already in flight can complete after logout/rebinding or lease
expiry. Generic previews and authenticated record retrieval remain necessary;
no exactly-once or device-delivery guarantee is claimed. Execution deadlines do
not bound pool/network waits or establish fleet capacity.

Deploy compatible backend responses before clients requiring `recipientId`.
Existing clients tolerate the additive field. All worker instances must adopt
current-device gating together; old workers still use the prior session policy.
The existing User/session/notification indexes and replica-set transaction
topology remain required. No schema/index migration, historical repair, package
install, production access or deployment ran in this checkpoint. Ambiguous legacy
device/consent data requires reviewed recovery rather than automatic deletion.

Actual regression results and limitations are in
[batch 62 evidence](evidence/dev-qa/readiness-batch62-2026-11-22.md). Local fixtures
use real MongoDB and notification services/controllers, a controlled identity
guard and a controlled sender. They do not prove Firebase/APNs/native delivery.

Batch 63 advances the campaign eligibility and quiet-hour work below. The other
M19 engineering and native/provider acceptance gates remain open.

## Campaign proof and offer quiet hours (2026-11-22, batch 63)

Campaign dispatch now rechecks each selected account inside a retryable,
database-only transaction. A User version write fences account changes; the
current owned campaign lease is required. Host-group eligibility uses exactly
one scalar-owned approved profile. Historical BSON, upper-case and mixed-case
string owners use the existing normalization rules; array owners never qualify.
More than one matching profile holds the page for review rather than selecting
one representation. Saved languages are normalized to supported names; the first
matching translation wins and the base message remains the fallback. Single
active-account sends retain the approved rule without group Host approval.

The selected profile and explicit boolean offer consent are fenced in the same
transaction. Selection-time opt-in cannot authorize a newly opted-out account.
Quota reservation and notification insertion commit together. Malformed quota
dates/counts and conflicting existing notification ownership require review;
duplicate-key failures no longer silently advance the page. Successful prefixes
can retry against retained source keys without claiming a second quota slot.
Internal proof writes preserve public account/profile/preference update times.

Offers recheck quiet hours inside dispatch and before the actual sender call.
Overnight records remain pending until 08:00 India time without consuming a
delivery retry attempt. The sender receives an expiry no later than the next
21:00 India boundary, using its existing last expiry check and provider TTL.
If provider preparation crosses that boundary without attempting a send, the
record waits for the next morning. Transactional/platform alerts retain their
existing timing. These are point-in-time checks: an external request already in
flight cannot be recalled and delivery remains at least once.

Two additive, full, visible, non-unique profile indexes are required: on each
CallerProfile and HostProfile collection, `{userId: 1}` named
`campaign_profile_owner_compat`, with collation `{locale: 'en', strength: 2}`.
Provision them through the reviewed release process before production startup;
the service verifies their actual metadata and hints them with a five-second
execution limit and at most two matching rows. Keep existing binary unique
owner indexes. No production index, historical merge or data rewrite ran here.
Move compatible writers/workers together; rolling back code leaves these
additive indexes in place but reintroduces the old eligibility/timing defects.

The local regression fixture covers real MongoDB transactions, quota rollback,
concurrent campaigns, weekly reset, malformed state, saved languages, the
Operations-to-independent-Super-Admin approval journey, and Caller-owned inbox
retrieval. Authentication establishment and the external push sender are
controlled test boundaries. Exact outcomes, failures and commands are in
[batch 63 evidence](evidence/dev-qa/readiness-batch63-2026-11-22.md).

Batch 64 below closes the delivery-admission cap gap identified here. M19 remains
in progress:

- Batch 65 below stores durable ordered-prefix progress independently of
  notification TTL. Unproven legacy active campaigns require review.
- Complete approval/dispatch recovery review, worker admission/fairness, backlog
  query plans, workload capacity and safe operational recovery for ambiguous
  legacy records or failed transactional notices.
- Verify controlled index/writer/worker rollout, real FCM/APNs, native permissions,
  account switching and cold-start routing. Remaining browser/native/two-device
  checks and Redis acceptance stay skipped/deferred as instructed.
- M21 uses the approved hosting-platform log-alert direction; actual platform
  collection/rules and missing-heartbeat/delivery acceptance are unprovisioned.

## Offer delivery limits and worker cutover (2026-11-22, batch 64)

Delivery now reserves capacity for one distinct offer per India calendar day and
three distinct offers per India calendar week, independently of the queue-time
quota. Deferred records from different queue days/weeks cannot all start pushes
on the same day. The existing `NotificationOfferQuota` document adds nullable
`pushWeekKey` and `pushReservations`, an array of at most three notification IDs
and their latest reserved India day. Queue counters remain separate. Both queue
and delivery writes keep the existing 14-day quota retention beyond the current
week; no new collection or index is introduced in this batch.

A retry of the same offer can use its existing weekly reservation. A retry on a
later day needs that day's capacity too. Another offer cannot use a reserved day,
and a fourth distinct offer waits until next Monday at 08:00. Day-only holds wait
until the next day at 08:00. Holds refund the worker claim's attempt increment;
actual provider failures retain the existing bounded attempt policy. In-app
records remain available while push waits or fails.

Reservations are conservative: keep a slot after a provider exception, uncertain
acknowledgement, preparation crossing quiet hours, or lease loss after commit.
That can reduce the number of alerts actually received; it prevents another offer
from consuming capacity that may already have been used. At-least-once provider
delivery still allows a duplicate alert for the same offer. These caps govern
distinct-offer sender admission, not the unobservable time an operating system
eventually displays a message.

The reservation uses the existing retryable DB-only transaction helper and User
write fence. It rechecks account/role/current session, live owned scalar notice,
unexpired lease and explicit boolean consent, then updates bounded quota state.
Malformed/future/overlapping reservation metadata and expired or unproven quota
expiry require review rather than reset. Persistence failure rolls back before
contacting the provider. Lease ownership/expiry is rechecked after reservation;
public account timestamps are preserved. The existing sender quiet-hour expiry
remains in force. No provider call occurs in a transaction.

Required backend-only runtime setting:

`NOTIFICATION_OFFER_DELIVERY_POLICY_STARTED_AT` must be a real, canonical UTC
timestamp in `YYYY-MM-DDTHH:mm:ss.sssZ` format, no later than current time. This
records the reviewed cutover after all old senders have stopped. Production
startup rejects a missing/invalid/future timestamp or an absent/non-unique/
partial/sparse/hidden/non-simple `userId_1` quota index. In development, an
unconfigured offer cannot bypass the reservation; it follows bounded retry/failure
while transactional categories retain their existing behaviour. Supply the
setting through backend configuration, never the mobile or Admin projects.

Historical records lack a trustworthy actual send day. Therefore an upgrade in
the middle of an India week holds offers until 08:00 on the next Monday, the first
week fully controlled by the new workers. Do not backdate this setting or copy a
synthetic test timestamp to bypass the hold. Preserve it across ordinary restarts.

Controlled release procedure, not executed here:

1. Review the existing unique quota/TTL indexes and the prior batch's additive
   profile indexes. Ensure the replica-set transaction topology is available.
2. Stop every older API/worker process capable of sending notifications. Record
   the genuine cutover timestamp only after old senders are stopped, then start
   the compatible processes with that same timestamp. Do not run an older sender
   alongside the new policy or reintroduce it after the recorded cutover.
3. Verify production startup checks, the first controlled-week hold, both roles'
   consent/holds and native/provider delivery using approved sandbox accounts.
4. Retain reservation fields on rollback. Older code ignores them and can violate
   the cap, so a rollback requires suspending offer sending. A later upgrade after
   running older senders must record a new genuine cutover and wait for a fully
   controlled week again. Do not erase reservations or reset counts manually.

Exact local regression outcomes and limitations are in
[batch 64 evidence](evidence/dev-qa/readiness-batch64-2026-11-22.md). Batch 65 below
adds durable campaign progress beyond notification TTL. Further approval/dispatch
recovery, worker admission/fairness/backlog plans/capacity and operational recovery
remain work. Controlled configuration/index/worker rollout and real native,
FCM/APNs/Redis acceptance remain separate gates.

## Durable campaign progress (2026-11-22, batch 65)

The existing `NotificationCampaign.scanCursor` records an ordered processed
prefix. Advancing it commits atomically with each recipient's notice, offer quota
and eligibility proof. Sequential processing prevents a later recipient from
moving the cursor past an earlier failure. A failed transaction rolls back its
cursor and writes; a committed prefix stays processed after its notices expire.
A single cursor stores constant-size progress without per-recipient receipts,
additional collections or indexes.

The campaign update compares the current owned live lease, expected previous
cursor and checkpoint version inside the transaction. It serializes with
cancellation and lease takeover. Cancellation that commits first prevents later
recipient commits; previously committed notices remain queued. Legitimate skips,
including opt-out or an exhausted offer allowance, also commit the visited prefix.
Later consent changes do not revive an old processed send. Single-account dispatch
uses the same exclusive cursor, including recovery after notification insertion
succeeds but completion acknowledgement fails.

Pages remain bounded to 100 candidates. Admission yields between recipients after
a 20-second page window or within five seconds of lease expiry, preserving the
cursor for the next page. Existing transaction/database execution deadlines remain.
These do not establish pool/network wait limits, fleet throughput or fairness.

The additive nullable `checkpointVersion` stores `recipient-v1`. New drafts and
pristine legacy draft/approval transitions establish this protocol. A legacy
scheduled campaign with no prior cutoff/cursor/version can adopt it before first
dispatch. An already active legacy campaign without this proof holds under
existing bounded backoff for review. Malformed or future versions/cursors/cutoffs
cannot authorize dispatch; future protocols are not downgraded automatically.
Worker claims read raw metadata without Mongoose hydration coercing arrays.
Admin campaign responses can include the additive marker; existing Admin
validators tolerate extra fields. Screens, navigation, endpoints, category
preferences and approval permissions are unchanged. Admin result counts continue
to describe retained notices rather than lifetime audience totals.

Before rollout, stop every older page-level dispatcher in API/worker processes.
Retain cursor/version metadata. Do not run or roll back to an older dispatcher
alongside active `recipient-v1` campaigns: older workers can leave an unrecorded
partial prefix. A campaign handled by older workers after cutover requires reviewed
evidence before recovery. Never stamp a legacy active campaign as trusted or
rewind its cursor to bypass review. Existing Admin Cancel remains available; a
newly created campaign is a separate approved send intent. No production migration,
historical cursor repair or version rollout ran here.

Local evidence covers prefix expiry, single-recipient completion failure,
rollback, skipped opt-out, cancellation/lease races, 120-recipient multi-page
traversal, admission yields, retained notice adoption and legacy/future protocol
refusal. See [batch 65 evidence](evidence/dev-qa/readiness-batch65-2026-11-22.md).
Further worker admission/cron overlap/fairness, backlog query plans, workload
capacity, operational recovery/visibility and native/provider/Redis acceptance
remain work.

## Bounded worker admission and campaign fairness (2026-11-22, batch 66)

Both ten-second schedules skip an overlapping invocation on the same service
instance, including direct method calls. Guards release after failures. Each
invocation admits another wave/page only while its monotonic elapsed time is
under 20 seconds; this is an admission window, not a hard cancellation deadline
for already admitted database or provider work.

Delivery selects and leases at most 40 records per wave, waits for that wave,
then considers another, up to five waves/200 selected records per invocation.
Later work keeps its attempts and remains unclaimed while earlier sends wait.
Three independently bounded, hinted reads consider legacy null/missing retry
dates, dated pending work and expired sending leases. Each reads at most 40
candidates with a five-second database execution limit. The merged oldest-due
set is capped at 40; conditional owned leases still arbitrate between processes.
New notices store a dated initial retry time. Existing legacy null dates remain
eligible, without rewriting historical records. All settled read/send outcomes
are inspected; expired notices and existing consent/session/offer gates remain.

Immediate delivery admits at most eight workflows per instance. Excess work
returns before claiming or consuming an attempt and remains available to the
scheduled worker. The normal singleton therefore admits at most 40 scheduled
plus eight immediate workflows at once. These are local workflow bounds, not a
shared fleet/provider quota, a priority lane, or a throughput guarantee. Existing
incoming-call expiry still applies; a delayed call notice may expire rather than
send. Batch 67 below adds shared provider admission; representative capacity/fault
testing, urgent queue selection and operational recovery remain engineering work.

Campaign dispatch still admits at most five pages, with the existing bounded
recipient transaction/page admission. Claims atomically set nullable
`lastDispatchAt` using MongoDB `$$NOW`, then select by oldest dispatch time,
original `scheduledAt` and ID. Previously untouched due campaigns get a turn
before an older large campaign takes another page; original schedules, cursor
proof, approvals and quiet-hour/backoff times are preserved. A process-local
overlap guard complements the existing cross-process lease and cursor fencing.
Admin responses may include `lastDispatchAt`; existing clients tolerate it.

Provision these additive full, visible, non-unique, simple-collation indexes before
starting production processes; startup checks reject missing or incompatible
metadata. No production index operation was performed:

| Collection/model     | Named index                  | Ordered keys                                                     |
| -------------------- | ---------------------------- | ---------------------------------------------------------------- |
| NotificationRecord   | `notification_pending_work`  | `pushStatus:1, pushNextAttemptAt:1, _id:1`                       |
| NotificationRecord   | `notification_lease_work`    | `pushStatus:1, pushLeaseUntil:1, _id:1`                          |
| NotificationCampaign | `notification_campaign_work` | `status:1, lastDispatchAt:1, scheduledAt:1, _id:1, leaseUntil:1` |

Keep existing indexes and batch 64/65 cutover/cursor requirements. No backfill,
new collection, environment flag, permission, screen or endpoint was added.
An older worker does not enforce these admission bounds; coordinated compatible
API/worker rollout remains required. Do not downgrade to old dispatchers while
new-protocol campaigns are active.

Safe structured observations use `NOTIFICATION_DELIVERY_CHECKED` or
`NOTIFICATION_DELIVERY_UNAVAILABLE` with `selectedRecords`, `processedRecords`
and `rejectedRecords`; campaign observations use `NOTIFICATION_DISPATCH_CHECKED`
or `NOTIFICATION_DISPATCH_UNAVAILABLE` with `selectedPages` and `blockedPages`.
Each includes `checkedAtIso` and monotonic `durationMs`. A handled campaign page
failure logs a warning with a nonzero blocked count. These count workflow
attempts, not provider delivery acknowledgements, and omit recipient, token,
session and message content. A checked heartbeat alone does not prove a drained
queue or successful push. Hosting-platform log alerts are approved, but actual
rules, backlog/failed-work health probes, missing-heartbeat detection and alert
delivery acceptance remain unprovisioned. No external alert was created.

Local before/after regressions and real indexed query-plan assertions are in
[batch 66 evidence](evidence/dev-qa/readiness-batch66-2026-11-22.md). The synthetic
backlog does not certify a production fleet or native FCM/APNs delivery.

## Shared FCM admission and retry handling (2026-11-22, batch 67)

`PushProviderBudget` uses the existing native MongoDB request-budget pattern and
limit parser. Every FCM message request claims capacity after OAuth preparation
and immediately before HTTP. All compatible API/worker instances sharing the
same database and Firebase project use one constant-size `push_provider_budget`
record, keyed by a SHA-256 project identifier. The unique built-in `_id` index is
the ownership boundary; no additional custom index is added. Claims and cooldown
writes require majority acknowledgement, with a one-second server execution and
write-concern wait bound. These do not bound pool/server-selection/network waits.
The normal per-instance workflow limits from batch 66 remain.

Backend-only `FCM_REQUESTS_PER_MINUTE` defaults to 600 and
`FCM_REQUESTS_PER_SECOND` to 20. Values must be safe integers from 2–100,000, with
the second limit no greater than the minute limit. These conservative application
limits are not the Firebase project's actual quota. Database time defines fixed
second/minute windows. Normal traffic may use each limit minus 20% rounded up;
urgent call/safety traffic can use remaining total capacity, including that
reservation. At defaults, normal ceilings are 480/minute and 16/second. Denials
do not consume counters. This reserves provider capacity, not database queue
priority or guaranteed incoming-call delivery under sustained backlog.

The first claim fixes the stored limits for the project. A differently configured
worker holds without resetting committed counters. Malformed, incomplete,
non-integer or future state also holds for review, including after a window ends.
Storage/majority uncertainty fails closed before HTTP; a possibly committed slot
is not refunded. Stop all senders before any reviewed policy adjustment and
preserve current-window usage and active cooldowns. Do not delete/reset the
record to bypass a limit. No production state change or policy adjustment ran.

Unsent capacity holds return a retry date; the durable notification returns to
pending, releases its owned lease and refunds only that unsent claim's retry
increment. Already attempted HTTP requests consume an attempt. Partial success
keeps accepted-token receipts; deferred tokens do not count as completed tokens.
Expired work is checked before OAuth and again after admission, with existing
offer quiet-window deferral preserved. A reserved slot remains conservatively
spent if work expires after admission or acknowledgement is lost.

FCM 429/503 responses preserve a valid seconds or HTTP-date `Retry-After`, with a
minimum/default 60-second hold. A shared `$max` cooldown cannot be shortened by
another response. If cooldown persistence fails, the current notice still keeps
its retry date and emits `PUSH_PROVIDER_COOLDOWN_UNAVAILABLE`; cross-process
propagation cannot be claimed for that failed write. Storage or incompatible
budget proof emits `PUSH_PROVIDER_BUDGET_UNAVAILABLE`. Neither event contains
project credentials, recipients, device/session tokens or message content.

Transient failures keep bounded exponential backoff with sub-second jitter and
the existing five-attempt ceiling. Non-retryable FCM 400/401/403/404 failures mark
the notice failed rather than repeatedly send an invalid/configuration request.
An explicit `UNREGISTERED` response still revokes only that current device token;
project/configuration failures do not revoke it. Transport error text is not
copied into logs. These decisions follow Firebase's
[retry guidance](https://firebase.google.com/docs/cloud-messaging/scale-fcm) and
[error contract](https://firebase.google.com/docs/cloud-messaging/error-codes).
Failed-work visibility and reviewed recovery remain separate engineering work.

Rollout requires all senders for a project to share the same budget database,
limits and compatible code. Stop older unbudgeted senders first; preserve the
new collection, cooldown and prior offer/cursor metadata on rollback. Suspending
dispatch is required before reintroducing older code. Provision collection/write
permissions and verify the approved project quota before deployment; no actual
configuration, database privilege or environment was changed here. Senders in
another database or outside this application do not participate in this budget.
Fixed windows and a shared hot row require representative load/failover validation
before raising limits; no millions-of-users capacity claim is made.

See [batch 67 evidence](evidence/dev-qa/readiness-batch67-2026-11-22.md). Screens,
navigation, public endpoints, approvals, account/financial policy, explicit offer
consent, quiet hours and daily/weekly offer reservations are unchanged. No package
was installed. Real FCM/APNs, Redis/native, operational recovery/monitoring,
external alert rules and controlled rollout remain open.

## Urgent queue lanes and recovery health (2026-11-22, batch 68)

Scheduled delivery now reads two category lanes: call/safety and the remaining
known notification categories. Each lane has legacy-null, dated pending and
expired-lease probes. Six parallel hinted reads consider at most 40 rows each
(240 projected candidates); only 40 owned records are claimed per wave. The first
allocation reserves 32 urgent and eight normal slots; unused slots are filled
from available work. Each lane retains oldest-due/ID ordering. This prevents an
older normal backlog hiding an urgent notice and gives normal work selection
opportunities during an urgent backlog. It is selection priority, not a push
arrival guarantee or a guarantee of normal provider admission under urgent load.
The five-wave/soft 20-second invocation window, eight immediate workflows and
shared provider budget/cooldowns from batches 66/67 remain.

Category proofs require a known scalar value with simple collation; arrays cannot
claim either lane. Unsupported legacy metadata requires reviewed repair, not
automatic relabelling. Native/device expiry, current recipient/session, approval,
offer consent/quiet windows and daily/weekly reservations remain authoritative
before any provider call. No per-record priority field or backfill was added.

`GET /api/v1/admin/notification-campaigns/recovery/health` is a private/no-store
read for Operations/Super Admin, using the existing notification viewer check.
Other Admin roles, Callers, Hosts and unauthenticated requests are refused. The
typed Admin client forwards cancellation, rejects malformed/oversized/duplicate
issues and rejects results crossing an Admin session change. Existing screens
and controls are unchanged; this batch does not add a health panel or retry button.

The response is `{ checkedAtIso, overdueAfterSeconds: 120, issues }`. Each issue
has a code, `resource: NOTIFICATION|CAMPAIGN` and one canonical opaque record ID.
There are at most six unique-code samples, not queue totals or lifetime counts:

| Code                     | Condition                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| `PENDING_DATED_OVERDUE`  | Unexpired pending notice with a scalar retry date at least two minutes overdue                          |
| `PENDING_LEGACY_OVERDUE` | Unexpired pending notice with missing/null retry date and scalar creation time at least two minutes old |
| `LEASE_OVERDUE`          | Unexpired sending notice with a scalar lease at least two minutes expired                               |
| `PUSH_FAILED`            | Any unexpired notice whose scalar state is failed                                                       |
| `CAMPAIGN_LEASE_OVERDUE` | Dispatching campaign whose scalar lease is at least two minutes expired                                 |
| `CAMPAIGN_RETRY_HELD`    | Dispatching campaign with at least five numeric dispatch failures                                       |

Six native projected point probes use named hints, simple collation and five-second
database execution limits. Concurrent local reads share only the current in-flight
promise; success/failure is not cached for the next request. A probe failure or
unproven sample identity returns generic 503, never a fabricated healthy response.
Valid future holds, active leases, recent work and expired notices are excluded.
Array clocks/state do not prove these conditions. This observes defined workflow
conditions, not all malformed historical data, an atomic financial snapshot or a
complete metadata audit. Legacy review and safe operator recovery remain required.

The monitor runs every minute without overlapping its scheduled check. It emits
`NOTIFICATION_RECOVERY_CHECKED`, `NOTIFICATION_RECOVERY_STALLED` or
`NOTIFICATION_RECOVERY_MONITOR_UNAVAILABLE`. Structured checked/stalled logs contain
check time, the age boundary and issue codes/resources; they omit record/account/
session/device IDs and message content. Only the guarded API includes sample IDs.
Monitoring never retries, acknowledges, cancels or changes a record.

Provision these six additive full, visible, non-unique, simple-collation indexes
before compatible API/worker startup; startup checks reject missing/incompatible
metadata. Keep prior rollout/cursor/offer/budget requirements. No live provisioning,
backfill, cleanup, permission/configuration or deployment operation ran:

| Model                | Name                                 | Ordered keys                                                         |
| -------------------- | ------------------------------------ | -------------------------------------------------------------------- |
| NotificationRecord   | `notification_pending_priority_work` | `pushStatus:1, category:1, pushNextAttemptAt:1, _id:1`               |
| NotificationRecord   | `notification_lease_priority_work`   | `pushStatus:1, category:1, pushLeaseUntil:1, _id:1`                  |
| NotificationRecord   | `notification_pending_health`        | `pushStatus:1, pushNextAttemptAt:1, createdAt:1, expiresAt:1, _id:1` |
| NotificationRecord   | `notification_lease_health`          | `pushStatus:1, pushLeaseUntil:1, expiresAt:1, _id:1`                 |
| NotificationRecord   | `notification_failed_health`         | `pushStatus:1, expiresAt:1, _id:1`                                   |
| NotificationCampaign | `notification_campaign_health`       | `status:1, dispatchFailures:1, leaseUntil:1, _id:1`                  |

Hosting-platform log alerts are the selected destination. Proposed rule semantics:
route stalled/unavailable to the operational owner, group incidents by environment,
service and issue code, and count both checked and stalled events as successful
monitor heartbeats. A missing-heartbeat rule should detect no completed observation
for three minutes; an unavailable event must not count as a successful read.
Treat the sample as diagnostic evidence and use the guarded API for identifiers;
never send a notification again merely because monitoring reports a failure.
These are runbook requirements, not provisioned rules or alert-delivery evidence.

See [batch 68 evidence](evidence/dev-qa/readiness-batch68-2026-11-22.md). Representative
workload/fault capacity, reviewed operator recovery/acknowledgement, further
campaign approval/recovery review, real provider/native/Redis acceptance and
controlled index/configuration/version rollout remain gates. Fixed fixtures and
query plans do not certify a fleet serving millions of users. TTL lag or unusual
legacy distributions can increase index work; execution limits are not pool or
network deadlines. No screen, public mobile endpoint, dependency or financial
rule changed.

## Campaign approval identity safeguards (batch 69)

Group approval proves a scalar pending state, a scalar CALLERS/HOSTS audience,
an absent/null approver and a valid scalar creator identity. The existing shared
identity normalizer treats BSON ObjectIds and hexadecimal strings of either case
as the same account. A Super Admin cannot approve their own campaign through a
legacy ID representation. Contradictory arrays, missing/invalid creators and an
already populated approver do not authorize approval. The pristine checkpoint
checks remain. The transition and its canonical-ID audit commit together.

Before group dispatch, both stored creator and approver must be valid scalar
identities for different accounts. Each recipient's transactional cursor advance
also proves that the same normalized pair is still stored; a changed pair stops
the claimed page before another notice is created. An unproven initial pair uses
the existing failure/backoff path. It is never repaired or approved automatically.
Individual-account campaigns retain their existing single-publisher workflow.
Valid legacy scalar creator formats remain usable with a different Super Admin.

Campaign detail statistics and new campaign audit entries use the canonical
campaign ID, including when a route receives uppercase hexadecimal text. This
prevents false zero statistics and inconsistent new audit references. Historical
audit entries are not rewritten. Routes, response shapes, screens, permissions,
offer limits and financial rules are unchanged; no new index or dependency is
required. New approval predicates remain bounded by the campaign's `_id`.

For rollout, inspect held legacy campaigns through approved operational review;
never fabricate an approver or rewind a recipient cursor. Stop incompatible old
dispatchers before resuming work under the existing controlled rollout. Rolling
back to a sender without these safeguards can restore the approval gap. No actual
deployment, historical repair or data migration was performed.

See [batch 69 evidence](evidence/dev-qa/readiness-batch69-2026-11-22.md). Operator
recovery acknowledgement/resend policy and any added Admin controls still await
the requested business/UI decisions. Hosting-platform log alerts remain the
selected destination; actual rules and delivery have not been provisioned.

## Saved notification expiry at provider admission (batch 70)

Every saved notification now passes a provider deadline: the earliest of its
saved `expiresAt`, optional `pushExpiresAt`, and, for offers only, the reserved
India quiet-window boundary. Ordinary payment, call-summary, safety, referral,
support and platform pushes therefore retain their saved lifetime during OAuth
preparation, provider admission and transport. Incoming calls cannot outlive a
shorter saved notice. Existing offer and ringing limits remain authoritative.

The sender already checks expiry before/after OAuth and after budget admission,
and emits Android TTL/APNs expiration metadata. No new per-recipient database
read, retry loop or index is added. A zero-attempt expiry result follows the
existing suppression path; it does not create a successful delivery receipt.
The existing typed internal message now requests default iOS sound explicitly
only for incoming calls and offers, preserving prior sound behavior while ordinary
pushes gain an expiry. This is not a public API field or a new mobile preference.

Actual MongoDB worker-to-sender tests cross both OAuth and capacity-preparation
deadlines using controlled HTTP. No FCM request starts after expiry in these
fixtures, and no receipt is recorded. Payload checks cover TTL/APNs expiry, ordinary
sound omission and the existing incoming-call sound/channel. Provider/OS delivery
and already displayed notifications remain outside these local checks; expiry
metadata is not a recall mechanism or an exactly-once guarantee.

See [batch 70 evidence](evidence/dev-qa/readiness-batch70-2026-11-22.md). No screen,
route, permission, financial rule, schema, index, dependency or actual environment
changed. Compatible API/worker rollout remains required; old senders retain the
ordinary-notification expiry gap. No historical repair or deployment ran.

## Expiry-aware delivery selection and recovery observations (batch 71)

Worker selection and recovery sampling now share `unexpiredNotificationPush`.
A push requires a scalar future saved notice expiry and either no optional push
deadline (missing/null) or a scalar future push deadline. Equality with the check
time is expired. Arrays, date strings and other unsupported shapes never prove a
live deadline. This supplements existing scalar state/category/due-clock checks.

All six urgent/normal selection probes apply that rule before their 40-record
limit. Expired prefixes no longer consume the invocation's delivery slots or
attempts ahead of live work. The lease update repeats the lifetime check with a
fresh timestamp after reads, closing the selection-to-claim expiry race. Existing
sender expiry checks remain after claim and during provider preparation.

The four notification recovery conditions use the same rule. An elapsed optional
push deadline no longer produces pending/lease/failed alerts while its in-app
notice is still retained. Future push deadlines and missing/null legacy deadlines
remain supported. Campaign conditions, API codes/shape and Admin permissions are
unchanged. This is still defined-condition sampling, not a malformed-data audit.

Expiry exclusion does not rewrite, delete, mark sent or repair retained records.
Their inbox lifetime and original TTL cleanup remain. A record can retain its
internal pending/sending state after its push expires; that state alone must not
authorize delivery/retry or an operational recovery alert. Per-state retained
campaign counts are not rewritten into synthetic suppression receipts. Unsupported
historical deadlines require approved review, never an automatic extension.

Existing hints, five-second database execution limits, local overlap prevention,
five-wave admission window, queue lane shares and due-date ordering remain. No
index, field, dependency or background cleanup job is added. The 5,000-expired-push
fixture reaches live work in one invocation; real query plans retain the existing
40-result/five-second bounds. Its expiry filtering can still examine the expired
prefix: fixture bounds are at most 5,001 documents and fewer than 5,020 keys per
probe, not constant-cost scanning. Original future-backlog and healthy-monitor
plan assertions remain unchanged. Representative density/TTL-lag, fault/failover
and fleet capacity validation remain release gates; no million-user capacity
claim follows from this local fixture.

See [batch 71 evidence](evidence/dev-qa/readiness-batch71-2026-11-22.md). There is no
screen, navigation, public endpoint, financial/approval/offer policy or actual
environment change. Coordinate compatible worker/monitor rollout; old versions
retain the expiry-prefix/alert behavior. No production repair or deployment ran.

## Campaign admission deadlines

Batch 100 carries the invocation's existing 20-second monotonic admission budget
into each campaign page and checks it before each recipient transaction. A large
page no longer starts later recipients after that shared budget expires, including
when the wall clock moves backwards. Existing cursor transactions, lease-owner
checks, lease expiry margin, five-page cap and next-cycle recovery remain.
An in-flight database operation or final checkpoint can extend the cycle; this is
a cooperative admission budget, not a hard 20-second response-time guarantee.

Delivery and campaign workers obtain monotonic time through a protected method
that delegates to the real performance clock by default. Integration fixtures
override only application time. They no longer replace global performance time,
which the installed MongoDB driver also uses for its timeout calculations.
Fairness and overlap tests use controlled application time; exact assertions and
existing test timeouts remain. The fixture creates real sessions from its owned,
connected MongoDB client so virtual calendar jumps do not trigger Mongoose's
heartbeat-staleness buffering. Real database transactions remain; production
connection checks are unchanged. A new real-Mongo regression proves that an expired
shared budget stops within a page and that the next cycle resumes without losing
or duplicating recipients.

See [batch 100 evidence](evidence/dev-qa/readiness-batch100-2026-11-23.md).
No notification UI, public contract, audience/approval/offer policy, field, index,
dependency or deployed environment changes in this repair.

## Runtime configuration

The backend push sender needs `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` from the approved Firebase project in the backend secret store. No Firebase service-account key belongs in the mobile or admin project. The mobile native build needs its Firebase platform config files and `@react-native-firebase/messaging@27.1.0`; Android creates its account-updates channel before requesting an FCM token. The installed React Native Firebase app package supplies the Firebase Android BoM version for Gradle. On Windows, run `pnpm --filter @connecto/mobile run prepare:android-paths` before an Android build so the native Firebase modules use short local paths. iOS additionally needs the approved APNs and Firebase iOS configuration and a physical-device validation run.

## Acceptance checks

Use disposable Caller, approved Host, Operations Admin, and two distinct Super Admin accounts in the approved sandbox. Check account switching and logout with one device, push denial with in-app delivery, all event producers, paging and read state, language fallback, offer opt-in and caps around India midnight/Monday, scheduled send and cancellation, unauthorized admin actions, transient FCM retry and invalid token revocation. Use no production accounts, payments, or orders. Local automated checks cover the API contract, ownership, admin role boundaries, worker retry decisions, screen routing, and existing mobile/admin/backend regressions; live FCM, APNs, and multi-device behavior require native devices and configured sandbox services.
