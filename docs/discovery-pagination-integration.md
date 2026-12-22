# Host discovery paging

## Public profile ownership review (2026-11-24)

Batch 133 extends the existing active-Host aggregation shared by Discovery and
Connections. Every public profile must have exactly one matching BSON/canonical
string owner record, including profiles outside the requested approval/filter
state. An approved record alongside a Draft alias is therefore withheld as well
as two approved aliases. Malformed or unsupported owner representations are
withheld under the existing canonical identity contract. No record is merged,
normalized, deleted or silently chosen.

The ownership check precedes candidate limits and filter aggregation. An
ambiguous Host is unavailable through exact detail (404); other eligible Hosts
remain visible in lists and metadata. Paged discovery retains the cursor over
considered presence IDs. Connections retains its record cursor even when a page
contains only withheld profiles, so the existing mobile continuation can reach
later valid records. No UI, navigation, haptics or public response shape changes.

The server joins at most two projected profile identifiers per considered Host
using the existing full visible unique `userId_1` profile index and simple
collation. Both Discovery and Connections production startup check this index,
including when catalog reads are disabled. Existing catalog eligibility-index
checks remain. Startup performs no DDL or data repair. Provision/verify existing
required indexes before compatible API rollout; do not enable readers on an
unreviewed legacy inventory. The prior rate/concurrency budgets, cancellation and
database deadlines remain.

The original reproduction fails sixteen ambiguous-profile cases and passes two
single-owner controls. The corrected focused run passes 246 cases /five suites;
the broader run passes 630 cases /fourteen suites, adding forty and retaining
590 previous selected cases. Mobile Discovery/Recents/window tests pass 128 cases
/eleven files. The ownership query plan examines 103 documents and 155 index
keys for 51 ambiguous Hosts plus one valid Host, with zero collection scans.
This is bounded fixture evidence, not production capacity acceptance.

Scoped engineering review is complete for the approved integration. Actual
Redis, native/provider, workload/capacity, alerts, controlled legacy/index/catalog/
writer rollout and release acceptance remain open. No production data or live
provider operation was used. See
[batch 133 evidence](evidence/dev-qa/readiness-batch133-2026-11-24.md).

Updated 2026-11-21, batches 37–41. M13 remains in progress; this is an engineering
checkpoint, not release acceptance.

## Confirmed problem

Home downloaded at most 50 approved profiles before checking Redis presence,
then applied language/rank/rating/new-Host/category controls locally. An available
or matching Host outside that prefix could be missed. The existing array API
remains compatible; mobile Home now uses the paged API.

## API and mobile behavior

`GET /discovery/hosts/page` requires an authenticated Caller and returns
`{ hosts, nextCursor }` with private/no-store headers. Parameters:

- `after`: optional lowercase 24-character Host account ID, exclusive.
- `limit`: integer 1–50, default 50; bounds considered presence candidates.
- Existing `language`, `intent`, `onlineOnly`, `minRating` and literal `search`.
- `hostLevel`: STARTER, ACTIVE, PRO, EXPERT or ELITE.
- `newHostsOnly`: true/false; new means zero rated calls, matching the current UI.

Each request selects a bounded presence-index page, then checks profile approval,
an existing ACTIVE/HOST account, both block directions, supported languages,
filters and current presence. Only ONLINE/BUSY records enter this API. A rating
threshold requires a rated call; combining new-only and top-rated correctly
returns no matching Host. Prices, avatar-only behavior, approved voice media and
the existing candidate score calculation remain authoritative on the server.
Ranking is within each bounded page, not a global recommendation snapshot.

A page can contain no matching Hosts and still have a continuation. Its cursor
tracks considered account IDs, not just returned cards. It must not be treated
as a complete empty result. Presence changes/new IDs before an existing cursor
are picked up on refresh or a new traversal; pages are not a frozen snapshot.

Mobile sends existing applied controls to the API. It waits for persisted
preferences, uses account/filter-specific query keys and cancellation, appends
and deduplicates pages, and does not refetch wallet/profile/taxonomy for each
subsequent page. An empty filtered prefix continues with existing loading
components. Scrolling fetches more; later-page/refresh failures retain loaded
cards with existing retry components. List-triggered paging does not cancel an
already running fetch. Initial failures keep the existing full-screen error.
Navigation, card styling, design tokens and haptics are unchanged.

The filter editor count remains a count over loaded cards, not an exhaustive
database total. Filter/category changes reuse an account-scoped Home context;
explicit refresh reloads it with Host pages. Exact outgoing call preparation
fetches the selected Host and fresh wallet rather than searching a default page.
The legacy `GET /discovery/hosts` keeps its array shape and
bounded profile-first selection for compatibility; new clients must use `/page`
for complete traversal. Detail/filter endpoints retain their shapes. No Admin
screen or financial policy changed in this checkpoint.

## Presence index and rollout

Two Redis sorted sets share the existing database:

- `presence:discoverable`: account IDs, score zero, for stable ID paging.
- `presence:discoverable:expiry`: account IDs scored by expiry in server milliseconds.

Existing presence Lua operations update both indexes with the authoritative key.
ONLINE and BUSY enter; OFFLINE and DELETING leave. Session ownership and manual
OFFLINE checks remain before call release/admission writes. Heartbeats renew
existing values and repair membership; they never recreate expired presence.
Manual ONLINE cannot extend a BUSY reservation. Key types are checked before
presence writes. Server time controls expiry; effects replication is enabled
where supported for older Redis versions.

Each read repairs/removes at most 100 expired members and reads at most
`limit + 1` lexicographic entries. Final presence is reread authoritatively.
Redis failure is a retryable API failure, including a failure between index lookup
and final presence read; it is not fabricated empty availability.

All replicas must use indexed writers before relying on complete membership.
Existing live Hosts populate the index on heartbeat or their next presence
transition. Do not backfill presence from profile approval, or clear call
ownership/presence to warm the index. No production data, Redis keys, index
provisioning or migration was accessed here.

The backend uses a single Redis client/database. These scripts touch multiple
keys and do not claim Redis Cluster compatibility. Verify the approved service's
Lua/ACL capabilities before rollout. Expiry cleanup capacity, stale-member
backlog, selective-filter traversal, client cache growth and Redis throughput
need measurement and follow-up; a bounded request is not a capacity claim.
Batch 39 adds scheduled cleanup independent of browsing, backlog/stall signals,
and inactive mobile cache retention. See the
[maintenance and retention notes](discovery-index-maintenance.md) for bounds,
shared coordination, recovery limits and rollout requirements.

Redis documents equal-score lexicographic ranges in its
[command reference](https://redis.io/docs/latest/commands/ZRANGEBYLEX/) and status
reply conversion/effects replication in its
[Lua reference](https://redis.io/docs/latest/develop/programmability/lua-api/).

## Verification and remaining M13 work

See [batch 37 evidence](evidence/dev-qa/readiness-batch37-2026-11-21.md) for exact
commands, failures, rework and results. MongoDB is an owned loopback replica set;
presence/identity boundaries in Mongo/API tests use explicit doubles. Real Redis
acceptance remains deferred by the user. Native/list journeys were not run.

Batch 38 adds bounded Connections pages, candidate-bound safety reads and shared
Home context; see [Connections integration](connections-integration.md) and
[batch 38 evidence](evidence/dev-qa/readiness-batch38-2026-11-21.md).
Batch 39 closes the missing scheduled expiry cleanup and adds bounded inactive
filter/preflight retention; see [evidence](evidence/dev-qa/readiness-batch39-2026-11-21.md).
Batch 40 removes full block-list downloads from legacy discovery and taxonomy;
see the block-join section below and [evidence](evidence/dev-qa/readiness-batch40-2026-11-21.md).
Remaining M13 work at that checkpoint was saved Connections UI placement/integration, exhaustive
taxonomy bounds, active-list and workload capacity, shared Redis
recovery/cancellation, and real Redis/device acceptance. No module is marked
release ready.

## Legacy discovery and taxonomy block joins

`GET /discovery/hosts` and `GET /discovery/filters` no longer download the Caller's
entire block list into Node.js or embed it in an expanding `$nin` query. After
approval and ACTIVE/HOST account checks, MongoDB joins each considered Host to
blocks in both directions. Each lookup returns at most one projected identifier.
Filtering runs before the legacy 50-result limit, so a blocked prefix does not
hide an otherwise eligible later Host. Filters still describe all eligible
approved active accounts, including offline Hosts, with the existing response
shape and language normalization. No finite invented taxonomy replaces DB data.

The shared Safety service builds these stages using the actual block collection.
Peer matching includes BSON ObjectIds, canonical strings and the original stored
profile owner, including uppercase historical strings. A matching malformed
array block conservatively excludes that Host; it cannot grant access or prevent
unrelated valid Hosts from appearing. Temporary lookup fields are removed before
serialization. Database failures remain errors, not empty or unblocked success.

Paged discovery and Connections retain their existing bounded candidate safety
reads. That internal read now requires an explicit validated window of at most
50 peers; omitting it fails before any database read. There is no remaining
production caller of an unrestricted block-list read through this helper.

The existing full visible `{ blockerId: 1, blockedUserId: 1 }` index is required
for the observed pair-lookups, alongside account/profile indexes. Verify index
provisioning and approved query plans before rollout; this change performs no
production DDL and does not add an index or migration. Runtime code does not
silently create or repair production indexes. Reverting these stages alone
would remove safety filtering; rollback must restore the previous complete
reader implementation, never deploy an unfiltered intermediate version.

Owned MongoDB evidence compares the previous 1,502-row block download against
two indexed joins per actual legacy/filters query, each examining one matching
document and performing zero block collection scans on the same fixture.
Regression cases cover both directions, mixed legacy storage, malformed arrays,
uppercase profile owners, a 61-Host blocked prefix, and safe API failure.
This is query-plan/case evidence, not a latency or million-user capacity claim.

The taxonomy aggregation still scans eligible profiles and accumulates all
distinct topics. This batch removes the separate full block download; it does
not bound taxonomy cardinality, total profile traversal or the old endpoint's
candidate search. Exhaustive category paging and a compatible catalog/write
rollout remain required. Simply truncating options would violate current UI
semantics and is not used as a substitute.

Batch 41 adds the [catalog foundation](discovery-filter-catalog.md): bounded
candidate writes before Host publication, a disabled-by-default resumable
backfill, rollout/recovery guidance and Unicode-compatible topic boundaries.
The catalog foundation originally left the exhaustive reader connected pending
the metadata API/mobile integration. Catalog candidates must not be exposed
without current eligibility checks. See
[batch 41 evidence](evidence/dev-qa/readiness-batch41-2026-11-21.md).

Batch 42 connects `GET /discovery/filters/page` and account-scoped mobile metadata
paging. Catalog mode validates at most 50 dictionary candidates against current
approval/account/block eligibility per request, advances through empty pages,
and preserves normalized legacy labels. The separate backend read flag defaults
off, returning the existing real DB aggregation in explicit compatibility mode.
The category strip retains its chip styles and haptics while using native list
virtualization and existing loading/retry components. See the
[catalog API and rollout contract](discovery-filter-catalog.md) and
[batch 42 evidence](evidence/dev-qa/readiness-batch42-2026-11-21.md).
Demand pacing, active-list bounds, safe candidate retention, capacity and prior
Redis/native/release gates remain; this does not mark M13 ready.

Batch 43 resolves the saved Connections placement with the approved section
inside Caller Recents, using existing cards and the real page/removal APIs.
Paging, account isolation, uncertain removal recovery and feedback/block cache
refresh are connected; no new navigation screen or Admin workflow was added.
See [Connections integration](connections-integration.md) and
[batch 43 evidence](evidence/dev-qa/readiness-batch43-2026-11-21.md).
Taxonomy pacing, active-list bounds, safe retention, rollout/capacity and prior
Redis/native/provider gates remain. No module is marked release ready.

Batch 44 adds one-second paced automatic continuation for empty Host and
empty/duplicate metadata prefixes. Pending timers cancel on cursor, filter,
account or eligibility changes. Unfocused screens and background/offline apps
do not start new automatic requests; resuming waits a fresh interval. Explicit
scroll/retry remains available, and an in-flight owned read may still finish.
The Filters editor does not auto-traverse empty Host pages to compute its count.

Initial offline queries now show the existing Offline/retry state instead of
loading forever. Later paused reads retain loaded Host/wallet data. Offline does
not clear the account. Existing category loading controls cover paced waits;
navigation, visual styles and haptics remain. See
[batch 44 evidence](evidence/dev-qa/readiness-batch44-2026-11-21.md).
Remaining engineering is bounded active browsing windows, safe catalog retention,
shared budgets/selective-prefix capacity and approved rollout/recovery acceptance.

## Batch 47: bounded active Host windows

`GET /discovery/hosts/page` now accepts exclusive `before` for the nearest earlier
Host IDs, alongside the existing ascending `after` traversal. The response adds
`previousCursor`; both directions present candidates in ascending ID range order
before the existing per-page ranking. Combining cursors or malformed IDs returns
400 before presence/database work. The Redis reader validates strict direction,
canonical IDs and bounded replies; invalid or unavailable index reads fail 503.
Current approval, account, block, language and call-admission rules remain.

The mobile reuses the shared account-scoped window: at most five spans of 50
mapped Hosts, or 250 cards per compatible active query. Adjacent sparse/empty
ranges compact while retaining their outer cursors and empty-edge direction.
An empty later range therefore advances even if prior cards keep the native list
height unchanged. Reverse traversal progresses through empty earlier ranges too.
Existing buttons expose earlier ranges and retry; an empty earliest range with
later results offers an explicit forward action rather than an endless spinner.
The existing StyleSheet, navigation, cards, filter flow and haptics are preserved.

First-page refresh/focus/reconnect/invalidation retain the old window on failure
and replace it atomically after success. Filter identity is part of the revision,
so a prior reverse traversal cannot steer a different filter's continuation.
Paced continuation keeps a one-second wait across harmless callback rerenders.
At most four inactive filter groups are retained; exact group matching avoids
partially matching the empty filter against every cached variant. Active and
other-account data are not removed by that pruning.

Deploy the compatible backend before the mobile. Old responses without reverse
cursors retain forward-compatible unbounded traversal; a bounded continuation
that loses reverse support fails and keeps its loaded data. Refresh may safely
downgrade. The window is a live ID range, not a frozen presence snapshot or a
global ranking. The 250-card bound is per active query, not a total byte budget.
Concurrent eligibility changes are rechecked at reads and call preflight.

The reverse Redis command and acceptance boundary are recorded in
[maintenance notes](discovery-index-maintenance.md). No new index, schema,
dependency, production data or environment flag was changed. Safe catalog
retention/growth, shared budgets, selective-prefix capacity, approved rollout and
real Redis/native/provider acceptance remain M13 gates. See
[batch 47 evidence](evidence/dev-qa/readiness-batch47-2026-11-22.md).

## Batch 50: shared admission and busy-state recovery

Discovery and Connections list reads now reserve shared Caller/fleet budgets
before database work. Bounded pages, exact call targets and exhaustive compatible
reads use independent classes. Metadata captures its catalog mode once and is
charged once. Budget exhaustion returns private 429/retry guidance; unavailable
admission returns private 503 and never falls back to unprotected reads. The
mobile retains loaded cards and its session without automatically retrying these
busy responses. Screens, cards and navigation are unchanged.

See the [limits and operational runbook](discovery-request-budgets.md) for exact
configuration, fixed-window semantics, failure behavior and acceptance gates.
Owned-Mongo HTTP coverage also follows a retired metadata cursor into its next
ordered range. Real Redis execution, selective-prefix/workload capacity, approved
catalog/API rollout, alert routing and native/provider acceptance remain open.

## Batch 51: projected profile reads and driver deadlines

Discovery now retrieves only the Host fields used by public cards and exact
targets, excluding payout data, DOB, location, referral and unrelated fields at
the database boundary. Caller matching retrieves only intents/languages as a
lean result, with server and driver operation deadlines of five seconds. Missing
preferences retain the established matching defaults; malformed stored arrays
return an explicit 503 before Host matching. Server validation, blocks, account
eligibility, presence, ranking and response fields remain.

Host list/target and legacy metadata aggregations also use the five-second driver
deadline alongside the server deadline. This is per MongoDB operation, not a
whole HTTP deadline: Mongoose buffering, multiple sequential operations and
Redis work remain separate. No global connection configuration was changed.

On the same synthetic 50-Host/five-payout-method fixture, projected list results
are 14,956 BSON bytes versus 136,956 without the final projection. The exact
target is 314 versus 2,754 bytes. These are database-to-API document sizes, not
wire-protocol totals, HTTP payload improvements, disk-I/O or throughput claims.
See [batch 51 evidence](evidence/dev-qa/readiness-batch51-2026-11-22.md). Production
query cost/concurrency, capacity, compatible rollout and external acceptance
gates remain open. No mobile/Admin layout, dependency, index or schema changed.

Batch 52 separately adds the two named compound Host indexes in the
[catalog runbook](discovery-filter-catalog.md#batch-52-selective-eligibility-indexes).
They cover selective approval/option/owner reads and require approved provisioning
before catalog-enabled production startup. The leading branch uses a named hint
to remain unambiguous beside differently collated same-key indexes. Missing or
incompatible definitions fail startup; missing read-time hints fail 503 without
fallback. UI, cursors, ranking and output contracts are unchanged. The source
plans improve on the measured draft/unrelated-profile fixture; joined work and
production workload/rollout acceptance remain open.

Batch 53 adds shared fleet/per-Caller concurrent-read leases and a 20-second
cancellable work deadline through the existing budget service. Every protected
Discovery route supplies one immutable identity/context through Caller, safety,
Host, metadata and presence reads. Deadline checks stop subsequent queries and
reject late results; MongoDB signals and presence cancellation stop waiting for
in-flight work. Busy/unavailable admission keeps the existing private retry
contract, loaded-card behavior, screens and navigation. See the
[lease and recovery runbook](discovery-request-budgets.md#batch-53-shared-concurrent-reads-and-cancellation).
Real Redis execution, physical cancellation/failure timing, broader workload
capacity, approved rollout and native/provider acceptance remain open.
