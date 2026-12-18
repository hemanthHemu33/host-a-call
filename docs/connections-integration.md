# Caller saved Connections

Batch 133 completes the scoped public-profile ownership review. Saved cards use
the same indexed, bounded ownership check as Home and exact Host detail. A
duplicate BSON/string profile is withheld even when its alias is Draft; valid
Hosts remain visible. Existing empty-page continuation and insertion cursors are
unchanged. Feedback, removal, private video preferences, call history, prices and
the Recents UI remain. See
[public profile ownership](discovery-pagination-integration.md#public-profile-ownership-review-2026-11-24)
and [batch 133 evidence](evidence/dev-qa/readiness-batch133-2026-11-24.md).
Production startup also checks the existing unique profile owner index. Native,
real Redis/provider, capacity, alerts and controlled rollout remain acceptance
gates; local regression success is not release certification.

Updated 2026-11-22, batch 46. M13 engineering checkpoint; release and native acceptance
remain separate gates.

## Existing business behavior

A Caller choosing `Talk again: YES` on an owned completed call creates/updates
the saved Caller/Host pair inside the feedback transaction. MAYBE/NO do not create
a new saved pair. The stored counters and `lastCallAt` reflect that existing
YES-feedback workflow; they are not a newly defined all-call lifetime metric.
Feedback replay, rating/level updates and financial rules are unchanged.

The approved placement is a **Connections section within Caller Recents**, using
the existing cards, buttons, typography and navigation. It is now integrated with
the backend page/removal APIs. No separate screen, tab or menu was added.

## Caller Recents integration

One native virtualized list contains saved Connections, their load/retry controls,
and the existing call-history cards. Each section loads independently: an API
failure in one retains the other. Connections request 20 considered rows at a
time. Load more is an explicit user action, including after an empty filtered
page; an empty page with a cursor is never presented as the complete empty state.
Loaded Hosts are deduplicated, retaining the newest saved row when historical
duplicates are encountered. This presentation does not rewrite or merge DB rows.

Cards show DB names/languages, fetched presence, the server voice rate and the
last saved-call timestamp. Stored counters are not relabeled as lifetime metrics.
Unsupported-language rows are omitted without inventing replacement Hosts.
Offline/busy/unavailable Hosts remain visible with calling disabled. Presence is
an observation at fetch time, refreshed by pull or returning to the screen; it is
not a live presence subscription.

Voice call opens the existing exact-Host outgoing route. That route fetches fresh
Host availability and wallet data before server admission. No Host rank, rate,
wallet credit or video consent is inferred from navigation parameters. Private
video preferences are not exposed as a new consent control; per-call request and
accept behavior stays unchanged.

Removal requires the native confirmation dialog. It invokes the existing owned
transactional DELETE with no automatic mutation retries. Success or uncertainty
triggers an authoritative read. An uncertain response retains an honest error
and offers refresh, rather than replaying the write or fabricating completion.
A dialog or mutation intent from a previous sign-in cannot act on the current
account. The dialog explains that history remains and private video preferences
for the saved pair are removed. No financial/call-history records are deleted.

Connections and Recents history/detail queries use account-session keys. The
shared token/session guard rejects late old-account HTTP results. Query signals,
no-store headers, bounded response schemas and direction-checked continuation
cursors are enforced. Feedback success and block/unblock changes invalidate the
Connections cache; removal refreshes its owned list. Pull refresh and returning
to Recents refresh both sections. Existing haptic behavior is reused without a
second automatic button haptic on the new manually signaled actions.

No new backend API, schema, migration, dependency or Admin workflow is required
for this UI placement. The existing backend still owns authorization, filtering,
unlink transactions, call admission and billing. Deployment must include the
previously implemented `/connections/page` contract and its reviewed index.

## Read contract

- `GET /connections/page`: authenticated Caller; `{ items, nextCursor, previousCursor }`.
- `limit`: integer 1–50, default 20. `before` loads older rows and `after` loads
  the nearest newer rows. Both are exclusive Mongo ObjectIds; combining them is 400.
- Sorted by connection `_id` descending: most recently created saved rows first.
  Updating a call counter does not move a row across the paging boundary.
- Fields retain the existing card contract: Host ID/name/avatar/languages/rating,
  presence, stored counters/last-call time, private consent flags and server rates.
- `GET /connections` retains its array shape with at most 50 considered rows.
  Use `/page` for traversal beyond that bound. Both endpoints use private/no-store.

Each request reads at most `limit + 1` owned rows with the reviewed page index and
a five-second database execution bound. Lookahead determines continuation. Row
ownership must be a scalar BSON/string identity; array/malformed owners are never
published. Host IDs are canonicalized before lookup. Only the considered page's
peers are checked for blocks; only eligible approved ACTIVE/HOST profiles and
their private consent records/presence are loaded. Both block directions remain
private. Historical profile photos still resolve to approved avatars.

Filtering may leave an empty page with a continuation. Consumers must continue
using that cursor rather than declare the complete list empty. Missing/offline
presence is distinct from a Redis read failure; the latter is an API error.
No success-shaped mock cards or fabricated counters are returned.

## Owned unlink

`DELETE /connections/:hostId` still removes the Caller-owned logical pair and its
private video preferences in one Mongo transaction. All supported native/string
variants are removed together. Scalar type predicates prevent an array merely
containing the Caller ID from being treated as owned. Other Caller/Host pairs
remain untouched. A failure deleting preferences rolls back connection deletion.
Feedback/history records and Host earnings are not deleted or rewritten.

## Index and data rollout

The schema declares `{ callerId: 1, _id: -1 }`. Page reads explicitly select it;
production startup requires the full, visible, non-sparse, non-partial, non-unique
index. The application does not repair production DDL. Provision the reviewed
index before deploying compatible readers. Existing pair-uniqueness indexes
remain necessary on Connections, consent and blocks.

Candidate block reads use at most 50 peer IDs and cap returned rows at eight
storage variants per pair plus lookahead. Invalid identity/ambiguous safety
metadata fails closed for review. Batch 40 removes unrestricted block reads from
legacy discovery/taxonomy using indexed server-side joins. Candidate reads now
require a validated peer window; see [discovery notes](discovery-pagination-integration.md).

Review legacy logical duplicates and metadata before release. The page contract
does not invent a merge of conflicting historical counters/preferences. Unlink
can remove an owned pair's supported variants; it does not authorize a bulk data
rewrite. No production DDL/data cleanup or real account operation ran here.

## Home context and exact call targets

Home wallet/preferences context and separate metadata queries use account-scoped
keys under the existing Home invalidation prefix. Filter/category changes and
later pages reuse that data. Pull refresh reloads context, metadata and Host pages. Account
switching never publishes the previous Caller's context; a context failure is
shown even while a Host page remains pending. Existing error/loading components
and visual design remain.

Outgoing call preparation now reads the exact selected Host through
`GET /discovery/hosts/:hostId` plus a fresh wallet. It no longer searches the
default first discovery page, so selections from later/filtered pages remain
callable. Preparation checks response identity and supported language, waits
for fresh data, and withholds cached preflight data on fetch/error. Detail
presence reads fail explicitly on Redis errors. Existing server call admission
and billing remain authoritative. No calling screen/layout or haptics changed.

## Evidence and remaining work

See [batch 43 evidence](evidence/dev-qa/readiness-batch43-2026-11-21.md) for the mobile
integration, current checks and limitations, and
[batch 38 evidence](evidence/dev-qa/readiness-batch38-2026-11-21.md) for backend
foundation commands and actual results. Tests use owned loopback MongoDB and explicit
presence/media/provider doubles. Real Redis and native/device acceptance remain
deferred. Batch 39 adds scheduled expiry cleanup and inactive filter/preflight
cache retention; see [maintenance notes](discovery-index-maintenance.md).
UI placement is resolved and integrated. Active-list/workload capacity, taxonomy
pacing/retention/rollout, Redis recovery and native/provider acceptance remain.
Batch 46 bounds Connections and Caller/Host history to five active pages of 20
records each when the backend supplies reverse cursors. Existing list/button
components expose newer ranges after eviction; older ranges remain accessible.
An empty filtered Connections range retains both cursors and does not falsely
claim there are no saved connections. No call/financial state is cleared.

The shared account-scoped window uses a separate first-page source for refresh,
focus, reconnect and invalidation. It retains loaded pages on failure and replaces
them only after a successful first read. Pending first-page reads block stale
continuations, and old-account actions/results cannot populate another session.
Source refresh errors take retry precedence over older paging errors.
Older responses without `previousCursor` retain forward-compatible unbounded
paging; losing reverse support mid-window fails without pruning loaded data.
Deploy the compatible backend before the matching mobile rollout.

See [batch 46 evidence](evidence/dev-qa/readiness-batch46-2026-11-22.md) for current
checks. The general record bound is per active window, not a byte budget or
production throughput claim. Host discovery retention, safe catalog retention,
shared budgets, capacity, rollout and Redis/native/provider gates remain open.
M13 is not marked release ready.

Batch 50 shares Connections read admission with Discovery: `/connections/page`
uses the bounded-page class, while `/connections` uses the conservative
compatibility class. Caller authorization runs first and denied reads do not
reach the aggregation. Feedback, removal and video-preference writes remain
outside these read allowances. Existing cards and retry controls retain loaded
data on busy responses. See [request budgets](discovery-request-budgets.md) and
[batch 50 evidence](evidence/dev-qa/readiness-batch50-2026-11-22.md). Real Redis,
capacity and native acceptance are still required.

Batch 51 adds a five-second MongoDB driver operation deadline to the owned page,
Host-card and consent reads alongside their existing server deadlines. Paging,
ownership, blocked/closed-account exclusion, consent and output projections are
unchanged. This does not impose a five-second whole-request deadline or alter
Mongoose buffering, shared safety reads or Redis behavior. See
[batch 51 evidence](evidence/dev-qa/readiness-batch51-2026-11-22.md).

Batch 53 makes both Caller list controllers reserve fleet/per-Caller concurrent
capacity before the service read. The protected context propagates through owned
page, safety, Host-card, presence and consent reads, with cancellation and checks
between stages. It rejects expired results while retaining slots until handler
settlement or lease expiry. Feedback, removal, video preferences, UI and existing
ownership/cursor contracts remain. Busy responses use the existing private
429/503 retry handling. See [read leases](discovery-request-budgets.md#batch-53-shared-concurrent-reads-and-cancellation)
and [batch 53 evidence](evidence/dev-qa/readiness-batch53-2026-11-22.md). Redis and
native/provider/workload acceptance remain unverified.
