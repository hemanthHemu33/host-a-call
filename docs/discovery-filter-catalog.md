# Discovery filter catalog and paged metadata

Updated 2026-11-22, batch 49. M13 remains in progress. The paged Caller API and
mobile consumer are connected. Catalog reads remain disabled by default pending
approved rollout and capacity work; compatibility mode reads actual DB data.
Existing legacy response shapes, visual styles and navigation remain intact.

## Why a catalog is required

Hosts can publish free-form topics immediately. The existing filters endpoint
scans eligible profiles and groups every distinct topic into one response.
Replacing that response with a finite invented list or truncating it would hide
valid options. A DB-backed candidate dictionary provides indexed ordered keys
for the paged reader while preserving current eligibility rules.

## Persistence and write ordering

The catalog uses two private collections derived from the actual Host profile
collection name, so disposable fixtures remain isolated:

- `<host collection>_discovery_options`: string `_id` values prefixed with
  `TOPIC:` or `LANGUAGE:`, plus `kind`, exact stored `value` and an internal
  `publicationToken` write fence. It is not returned by the public API.
- `<host collection>_discovery_catalog`: the `filters-v1` checkpoint, cursor,
  captured upper bound, readiness, lease owner/deadline and safe error code. The
  separate `filters-retention-v1` document stores retirement progress in this same
  collection; it does not replace the backfill checkpoint.

The built-in `_id` index supplies dictionary uniqueness and checkpoint identity.
The initial dictionary introduced no profile index or dependency. Batch 52 adds
the named Host eligibility indexes described below; dictionary/checkpoint indexes
are unchanged. Deployment roles must allow the namespaces; approved backup and
retention procedures must include them.

New Host registration (including defaults), draft repair, application submission
and approved Host edits now persist candidates and profile changes in the same
MongoDB transaction. A failed profile/application/wallet/session operation rolls
back candidate additions too. Unchanged partial edits with no option changes
perform no catalog write. A shared publication helper uses the existing bounded
retryable transaction helper. Standalone backfill writes retain a five-second
driver deadline; publication inherits the transaction's ten-second total deadline
rather than setting an incompatible per-operation timeout. Transient MongoDB
labels reach the retrying driver; exhausted database errors return a generic
retryable 503 without private details.

The replayed callbacks contain database work only. Application submission reloads
its profile and application each attempt and preserves consent/state checks.
Registration writes the active account's role with a fresh conditional update on
every attempt, avoiding reuse of a document whose saved changes were cleared by
an earlier aborted attempt. It commits profile, application, wallet, role and
session reissue together. Each registration attempt also rechecks the absence of
a Caller profile inside the transaction, so a stale preflight cannot change an
already registered Caller into a Host. Existing draft attribution and public-edit policy stay
unchanged. No storage/provider request is placed inside a retrying callback.

Additive backfill and historical failed publications can still leave unused
candidates. Atomic publication prevents new failed writes from doing so; it does
not itself make pruning safe or remove historical rows. Candidates are not proof of
approval, account activity, current topic membership, consent or absence of a
block. The reader verifies all existing account/profile/block rules
before returning any option; no raw catalog browsing endpoint is exposed here.
No account identifiers, display names or financial records are copied into option
rows. Language source values remain exact so an indexed eligibility query can
match historical casing; presentation must use existing language normalization.
The reader checks exact stored values for eligibility, then normalizes labels
for presentation. Paged Host selection compares normalized languages and trimmed
topics only after choosing its bounded presence window. Historical topic and
language whitespace/casing therefore remains reachable across all pages. These
cases are covered by owned-Mongo tests. Historical data review remains required.

## Paged API and mobile contract

`GET /api/v1/discovery/filters/page?limit=50&after=<opaque cursor>` requires an
authenticated Caller and returns private/no-store `{ intents, languages,
nextCursor, previousCursor, mode }`. The optional limit is 1–50, default 50. Use
`before=<opaque cursor>` instead of `after` to read an earlier range; specifying
both returns 400. Both directions return ascending presentation order and check
the same current eligibility. Cursors encode exact
dictionary keys as canonical base64url; clients must not derive or interpret them.
Invalid limits/cursors return 400; other roles receive 403.

`DISCOVERY_CATALOG_READS_ENABLED` defaults to `false`. In this compatibility mode,
the first request returns the existing complete DB aggregation with `mode: legacy`
and both cursors null; it is not a bounded reader. A catalog continuation after
the flag is disabled returns retryable 503 and requires a full refresh. The old
`GET /discovery/filters` remains compatible. Deploy the new endpoint before the
matching mobile build; mobile does not silently substitute local data for 404.

When the read flag is `true`, the checkpoint must be valid and ready. Each request
reads at most `limit + 1` indexed dictionary rows and validates their keys, kinds
and values. At most `limit` candidates enter exact-value Host eligibility branches.
Each branch requires an approved profile, active Host account and no block in
either direction, and returns at most one matching identifier. Offline eligible
Hosts still contribute options, preserving the old metadata semantics. No raw
candidate alone is returned. Each new database operation has a five-second local
server/driver deadline. Unready/malformed state or persistence failure returns a
generic retryable 503; it never becomes fabricated empty success.

The cursor advances over considered raw keys even when all candidates are stale,
blocked or normalize to previously seen labels. A returned page is not exhaustive.
Public labels are normalized/deduplicated per page; mobile deduplicates across
pages. The response is not a frozen snapshot: concurrent inserts before a cursor
are picked up on refresh. Query-plan evidence covers dictionary bounds, not the
total Host work of selective eligibility branches or production throughput.

Mobile keeps metadata separate from wallet/profile and Host paging, uses
account-scoped keys and cancellation, and shares metadata across filter changes.
The category strip uses native list virtualization with the existing chip styles,
labels and haptics. Scrolling requests more; empty or duplicate-only pages continue
serially with a one-second delay per automatic continuation. A later metadata error keeps loaded cards/options with existing Retry
controls; initial/auth failures follow existing Home/session handling. Recent cursor
cycles fail instead of issuing repeated continuation requests. Refresh reloads
metadata, wallet/profile and Host pages together. Native layout and real haptic
acceptance have not been observed in this checkpoint.

Batch 44 shares a paced scheduler between metadata and empty Host prefixes. It
waits one second, cancels on cursor/query/account changes, and suspends while the
screen is unfocused or the app is backgrounded/offline. Resuming starts a fresh
delay. A last-moment account check prevents a stale timer from issuing a request.
Manual retries remain explicit demand. Metadata edge demand also uses this delay;
Host scroll behavior remains unchanged. Earlier choices remain reachable.
The existing category loading indicator remains visible during the paced wait.

This is per-client/pipeline pacing, not a global request budget, server-side quota
or workload acceptance. Batch 45 bounds metadata retention as described below;
Host/history/Connections active-list windows, candidate growth/retention and capacity remain
engineering gates before enabling catalog reads at scale. Initial offline data
uses the existing Offline/retry state rather than a permanent skeleton; loaded
cards and wallet remain while a later request is paused. Offline is not logout.

## Bounded mobile metadata window

The new server returns `previousCursor` for catalog pages. With that capability,
mobile retains at most five ranges, each containing at most 50 public topic labels.
Adjacent sparse, duplicate or empty ranges compact while preserving both cursor
boundaries, so compaction cannot hide earlier choices. Native strip edges load
either direction with the existing chip layout and loading/Retry components.
The selected topic remains pinned if outside the retained window. Observed DB
languages carry forward within the finite supported language enum.

The account-scoped first-page source owns refresh, reconnect and invalidation.
The window changes only after a successful validated first read; a failure retains
the loaded choices. Successful refresh starts at the beginning and resets strip
position. Compacted ranges are never replayed as if they were raw server pages.
Late cancelled reads cannot repopulate an old account, and queued edge demand is
bound to account plus refresh generation. A bounded five-cursor trail rejects
recent cycles in either direction; a direction change permits intentional revisits.
This is not a total traversal/request budget, nor detection of arbitrary long
corrupt-server cycles. Broader shared budgets remain pending.

Deploy the backend before the matching mobile build. An older catalog response
without `previousCursor` keeps forward-compatible unbounded retention; compatibility
mode also remains exhaustive and unbounded. A continuation losing reverse support
fails without pruning the current window; a full refresh can safely downgrade to
the legacy reader. No rollout flag or environment was enabled in this checkout.

Payment/wallet invalidation refreshes only Discovery wallet context and active
call preflight. It no longer replays loaded Host or metadata pages. Other domain
invalidation policies still refresh their existing data.

Native scroll anchoring, haptics and concurrent inserts require device acceptance;
the API is a live ordered range, not a frozen snapshot. The five-range limit does
not bound Host cards, Connections or Call History yet. Catalog rollout, retention,
global budgets, capacity, Redis and real provider/device gates remain open.

## Validation and bounded bootstrap

The existing Host limits are eight topics and ten languages. Application
submission now enforces the same limits and rejects non-string, blank, control
character and oversized topics. Optional Host registration fields reject null
instead of allowing it to erase list data. Topics are trimmed consistently with
profile editing. Native screens and their established flow are unchanged.

Topic length uses the installed validation library's character semantics,
including surrogate pairs and presentation sequences. An early UTF-16 bound
limits counting work. Discovery intent validation now accepts the same valid
Unicode boundary as profile DTOs rather than rejecting it by raw code-unit count.

The backfill is **disabled by default**. Only after every profile writer runs the
compatible implementation may operators inject
`DISCOVERY_CATALOG_BACKFILL_ENABLED=true` into approved backend/worker configuration.
Do not enable it during a rollout that still has old writers. No actual environment
or secret store was changed in this checkout.

Enable one approved background-worker replica initially and leave API replicas
disabled until capacity is measured. The existing scheduler attempts one batch
each second when enabled. The lease prevents overlap; it is not a global rate
quota across many fast replicas. MongoDB time
controls a 90-second exclusive lease. A process cannot overlap its own pending
batch, and an expired worker cannot overwrite a newer token's checkpoint.
Initialization captures the current largest profile `_id`; later publications
use the new writer, so the scan can finish without chasing a moving upper bound.

Each batch considers at most 100 profiles using `_id` ordering and a captured
ceiling. Projection
returns at most nine topic and eleven language elements, preserving an overflow
sentinel for validation. Non-string or oversized elements become invalid sentinels
inside MongoDB before they can produce a large Node.js response. Valid values are
returned whole, including Unicode presentation sequences; they are never silently
truncated into a different topic. At most 1,800 validated candidates enter a write.
Reads/checkpoints have five-second server and driver deadlines; writes have a
five-second driver deadline. These settings are local to the new catalog work;
shared money/call connection settings are unchanged. A completed process stops
polling the completed checkpoint.

Invalid historical metadata holds the cursor/readiness for review. A shared
MongoDB-time cooldown prevents replicas from rescanning a bad batch: five minutes
after a validation failure, 30 seconds after other claimed-batch errors. The
cursor remains unchanged. Repairing an
owned test record lets the same worker resume. Production repair requires the
repository's approved data procedure; the worker does not rewrite profiles or
discard bad options. Transient failure retains the cursor for retry. Failures
emit a throttled constant event/reason without raw labels, rows or database errors.
A readiness event follows successful completion. External alert routing remains
an operations integration gate.

## Rollout and remaining integration

1. Deploy compatible writers with backfill disabled on every replica; verify the
   additional namespace permissions and deadline behavior in the approved sandbox.
2. Enable backfill in the approved configuration, monitor readiness/error and
   batch progress, and resolve historical validation issues through authorized
   procedures. Worker replacement must resume the stored cursor.
3. Keep `DISCOVERY_CATALOG_READS_ENABLED=false` until backfill readiness, writer
   compatibility, query plans and the remaining engineering/capacity gates are
   accepted. Then enable the reader in approved sandbox configuration first.
   Readiness alone cannot authorize returning unverified catalog values.
4. Verify the matching mobile consumer with native category paging, filters,
   refresh, account switching and failure/recovery journeys. Preserve access to
   every valid option rather than treating a page as exhaustive.
5. Verify catalog growth and stale-candidate traversal, shared request budgets, active
   retention, workload/capacity, compatible rollback and release acceptance.

An additive dictionary retains historical candidates. Safe retirement/retention
must account for a writer that has inserted a candidate but has not yet committed
its profile; deleting a supposedly unused option in that interval can lose a
valid publication. No unsafe pruning or automatic destructive cleanup is added.
Batch 49 implements the publication/retirement fence, indexed reference checks
and resumable retirement described below. Capacity, shared budgets and approved
rollout remain gates. No cleanup, TTL, production index or data deletion was run
or enabled in batch 48, and retirement remains disabled by default in batch 49.

Rolling back a writer while keeping the dictionary authoritative can lose future
options. Disable backfill/new readers before a coordinated rollback, retain the
existing exhaustive reader, and require a reviewed rebuild before re-enabling
catalog reads. Never clear presence, financial records, profiles or shared data to
reset this catalog. Rebuilding/resetting a completed checkpoint is an approved
operator procedure and requires worker restart; it is not automatic repair.

See [batch 45 evidence](evidence/dev-qa/readiness-batch45-2026-11-22.md) for bounded
metadata retention and wallet refresh isolation,
[batch 44 evidence](evidence/dev-qa/readiness-batch44-2026-11-21.md) for pacing,
offline handling and current limits, and
[batch 42 evidence](evidence/dev-qa/readiness-batch42-2026-11-21.md) for API
tests, failures, corrections and remaining gates, and
[batch 41 evidence](evidence/dev-qa/readiness-batch41-2026-11-21.md) for the writer
foundation. Redis/device/provider acceptance, Connections native acceptance, active-list
capacity and other product release dependencies remain open. M13 is not complete.

Batch 48 verifies rollback of candidate additions with registration, draft repair,
approved edits and application submission using an owned loopback replica set.
Eight concurrent registrations sharing options complete without partial accounts.
Transient labels, missing sessions and generic exhausted-database errors have
focused unit coverage. See
[batch 48 evidence](evidence/dev-qa/readiness-batch48-2026-11-22.md).

## Bounded, fenced catalog retirement

`DiscoveryCatalogRetentionService` is registered in the existing Discovery
module. `DISCOVERY_CATALOG_RETENTION_ENABLED` defaults to `false`; no current
environment or rollout flag was changed. Even when enabled, it waits for valid
completed backfill state. It retires only derived dictionary options with no
reference in any stored Host profile. Draft, pending, approved and deleted
profiles retain their exact labels, so later review or state changes cannot lose
a valid option. It does not delete profiles, financial data or saved Connections.

Publication changes an internal random `publicationToken` even when the option
already exists. Retirement reads current stored references and deletes an unused
option in a MongoDB transaction. The option-row write connects the two
transactions: a publisher not visible to the retirement snapshot causes a write
conflict, bounded retry and a fresh read. A publisher following committed
retirement recreates the option in its profile transaction. Read-only snapshot
checks alone would not provide that guarantee. Stored references that are found
require no option-row write, reducing contention on popular retained labels.

The worker processes at most 25 candidates per claimed batch, reading 26 for
lookahead through the built-in `_id` index. It captures a ceiling and resumes
through exclusive raw-key cursors. New keys before the cursor or beyond the
ceiling are visited on the next pass. Cursor checks use UTF-8 binary order to
match MongoDB simple collation, including supplementary Unicode characters.

Each reference check uses one existing compound index with a single-result
limit: `{ categories: 1, rolling90DayRating: -1 }` or
`{ languages: 1, rolling90DayRating: -1 }`. Queries explicitly request simple
collation and the matching index. Missing indexes fail the batch without
deleting options or advancing progress; there is no collection-scan fallback.
Verify the actual index definitions/collation before enabling retirement.
No new schema index or automatic production DDL was added.

The `filters-retention-v1` document stores `cursor`, `ceiling`, `token`,
`leaseUntil`, `lastChecked`, `lastRemoved`, `lastCompletedAt` and a safe `error`.
Leases use MongoDB server time with a 90-second ownership window. A successful
batch shares a one-second cooldown across replicas; a completed pass waits one
minute. Removals and checkpoint advancement commit in the same existing
ten-second retryable transaction. Lost/expired ownership rolls back all removals.
`lastChecked`/`lastRemoved` describe the last successful batch, not failed attempts.

Malformed candidates/checkpoints require review rather than being silently
repaired. Claimed failures retain the previous cursor, release only their own
token and back off for 30 seconds, or five minutes for review-required data.
Unclaimed corrupt checkpoints remain untouched. Warning events are limited to
once per minute per worker and contain constant reason codes, never raw labels,
account identifiers or database errors. Successful batch events include only
counts and completion status. External alert routing remains an operations gate.

Before enabling retirement, deploy the fenced writers and atomic publication
implementation on every replica, finish/verify backfill, confirm index/collation
and namespace permissions in the approved sandbox, and accept workload/recovery
tests. The DB role needs delete permission on the derived options namespace and
write permission on the catalog checkpoint namespace. Readers still verify
current eligibility, so retirement does not authorize a raw dictionary endpoint.

Disable retirement and drain/stop its workers before rolling back any fenced
writer. Retain the dictionary and checkpoints; do not clear them to restart a
pass. Worker replacement resumes the committed range after lease expiry. Manual
repair/reset of corrupt state or production data requires the usual approval.
Test the reader with cursors whose underlying unused option has been removed;
cursors remain ordered range boundaries, not required row references.

Owned-Mongo evidence covers both publication/retirement orderings with observed
write-conflict retries, 60 removals over three bounded batches, preserved stored
references, competing workers, expired/stolen leases, corrupt state/options,
missing indexes, Unicode ranges and newly inserted keys. On a 301-profile
fixture the tested reference checks examine at most one document and one key.
These are fixture bounds, not production latency or million-user throughput
claims. See [batch 49 evidence](evidence/dev-qa/readiness-batch49-2026-11-22.md).
Shared request budgets, selective-prefix capacity, approved rollout, real Redis
recovery and native/provider acceptance remain open; M13 is not release ready.

Batch 50 adds [shared read admission](discovery-request-budgets.md). Catalog-backed
metadata pages use the bounded-page allowance; default/legacy aggregations use
the stricter compatibility allowance. One request captures its mode once and
reserves only once. A real-Mongo HTTP regression resumes after an option removed
by the retirement transaction and reaches the next eligible topic. Existing
publication/backfill/retirement flags remain disabled by default; this coverage
does not authorize rollout or replace real Redis and workload acceptance.

## Batch 52: selective eligibility indexes

Catalog eligibility now uses these additional **non-unique, full, visible, binary**
Host profile indexes. Each uses `{ collation: { locale: 'simple' } }`:

| Required name                       | Ordered key definition                    |
| ----------------------------------- | ----------------------------------------- |
| `discovery_topic_eligibility_v1`    | `{ status: 1, categories: 1, userId: 1 }` |
| `discovery_language_eligibility_v1` | `{ status: 1, languages: 1, userId: 1 }`  |

They combine approval and exact option selection, with the owner available from
the index for subsequent account/block joins. A separate index per array avoids
indexing topics and languages as parallel arrays. `status` and `userId` must be
scalars; review historical field shapes before an approved build. BSON ObjectId
and canonical string owners remain supported. A build failure requires scoped
data review, never automatic deletion or rewriting of historical profiles.

The leading eligibility branch uses its reviewed **index name**, with explicit
simple collation. Hinting only by key pattern failed in the owned MongoDB test
when a same-key, differently collated index also existed. Named hints keep the
binary reader working while those older indexes coexist. Union branches retain
the MongoDB planner; do not interpret the leading hint or source explain counts
as a bound on every branch or joined collection.

With catalog reads enabled in production, `DiscoveryService.onModuleInit` reads
index metadata under five-second server/driver deadlines and requires both exact
names/key orders. Missing, hidden, sparse, unique, partial or non-binary indexes
fail startup. Unavailable metadata fails startup too. The hook creates, modifies
and drops no indexes. Catalog-disabled startup keeps its existing behavior;
development uses its existing model index lifecycle. A missing hinted index at
read time returns the existing generic 503, without an exhaustive fallback.

Before enabling the compatible backend/catalog reader:

1. Obtain approval for the target database and index provisioning. Review scalar
   ownership/status data, current index definitions, disk and build/write capacity
   in the approved sandbox. No live provisioning was performed here.
2. Provision and verify both named definitions above. Production keeps automatic
   model index creation disabled. The application role needs `listIndexes` for
   readiness checks; it does not need index-creation privileges for this reader.
3. Deploy the compatible backend on every instance with common read/budget flags.
   Existing atomic writer/backfill readiness and retirement requirements still
   apply. Enabling reads without the named indexes deliberately fails startup.
4. Accept representative query/concurrency/recovery workloads before mobile or
   catalog rollout. Disabling reads preserves legacy compatibility behavior.
   Rollback does not require dropping the new indexes. Do not remove the older
   category/language rating indexes: retirement reference checks still use them
   across every approval state, and other readers may rely on them.

The real MongoDB fixture contains 1,000 matching draft profiles, 1,000 unrelated
approved profiles and one eligible Host. The old topic and language plans each
examined 1,001 source documents/keys. The new leading plans examine **zero Host
documents and one key**, returning the same eligible option. Canonical BSON and
historical string owners are tested separately. Existing full HTTP pagination,
approval/account-role/status, both block directions, orphan options and cursor
retirement checks remain.

These source-plan measurements do not bound work for many matching approved
profiles that fail account/block checks, total join cost, all union branches,
latency, burst concurrency, memory or million-user throughput. Those workloads,
external alerts, real Redis/native/provider acceptance and approved index/catalog
rollout remain gates. No actual environment or rollout flag was changed. See
[batch 52 evidence](evidence/dev-qa/readiness-batch52-2026-11-22.md).

Batch 53 also wraps catalog/legacy metadata reads in shared class and Caller
concurrency admission with a cancellable 20-second work deadline. The existing
mode is captured once; rate reservation and slot class agree. Cancellation reaches
checkpoint/dictionary/eligibility queries, and elapsed work cannot publish a late
success. Named indexes, cursor behavior, publication and retirement remain.
See [read leases](discovery-request-budgets.md#batch-53-shared-concurrent-reads-and-cancellation)
and [batch 53 evidence](evidence/dev-qa/readiness-batch53-2026-11-22.md). Real Redis,
physical failure/recovery timing and production workload/rollout gates remain.
