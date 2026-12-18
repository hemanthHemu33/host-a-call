# Discovery expiry maintenance and cache retention

<!-- cspell:words zrangebylex zrevrangebylex -->

Updated 2026-11-22, batch 47; backend maintenance foundation from batch 39.
M13 remains in progress.

## Backend maintenance

Discovery reads already retire up to 100 expired index entries per request.
That alone leaves stale membership behind when nobody browses. The existing
Discovery module now registers a scheduled maintenance provider using the
application's existing Nest scheduler and Redis service. No dependency or API
response shape changes.

Every second, the provider attempts one atomic Redis script. A shared
`presence:discoverable:sweep-window` key admits at most one scheduled sweep per
1,000-millisecond window across application replicas. Each admitted sweep
examines at most 100 due expiry entries. Other replicas skip that window. This
limits scheduled cleanup; request-triggered cleanup remains additional work.

For each candidate, the script rereads its authoritative presence value and
remaining TTL. It repairs live ONLINE/BUSY membership and expiry, or removes
expired/non-discoverable index membership. It never deletes or recreates a
presence key, changes call ownership, or assumes a Host is online from MongoDB.
The ordinary heartbeat/admission/release scripts retain their existing index
helper; only reads and cleanup include the expiry loop.

Index/window key types are checked. A window key without expiry fails for
operator review rather than silently disabling coordination. Malformed metrics
and Redis failures become safe service errors. The maintenance provider catches
them and logs a constant event without the error body or account identifiers.

## Signals and recovery

Admitted sweeps return processed count, due backlog, oldest due age in
milliseconds, and current index members. These are not exposed as public API
fields. The provider emits:

- `DISCOVERY_EXPIRY_BACKLOG` when the oldest due entry exceeds five minutes.
- `DISCOVERY_EXPIRY_CLEANUP_FAILED` when a sweep fails.
- `DISCOVERY_EXPIRY_CLEANUP_STALLED` when a local command remains pending for at
  least five seconds; subsequent ticks do not enqueue another command.
- `DISCOVERY_EXPIRY_CLEANUP_RECOVERED` once an admitted healthy sweep follows a
  warning. A skipped replica window does not imply recovery.

Warnings share a local one-minute throttle. Structured logs contain only events
and numeric counts/ages. They are operational signals, not connected external
alerts or a capacity benchmark. Operators must measure expiry arrival rate,
backlog age, Redis latency and recovery under the approved workload before
rollout. A stalled shared command remains guarded until it settles; cancellation
and reconnection behavior still require deferred real-Redis recovery acceptance.
Do not clear authoritative presence or BUSY ownership to repair an index.

## Mobile retention

The existing account/filter-specific discovery query uses a 60-second inactive
garbage-collection interval. When its active filter or loaded data changes, it
keeps the four most recently loaded inactive, idle filter queries for that
account. It excludes shared Home context, active queries, running requests and
other accounts. Evicted filters reload through the existing loading states.
This is not an access-recency cache or a hard cap while requests are running.

Exact selected-Host call preparation uses zero inactive retention for its
Host/wallet preflight. Active lists retain their pages for backscroll; bounding
an arbitrarily long active traversal needs further UX/workload engineering.
Screens, styling, navigation, account isolation and financial rules stay intact.

## Rollout and verification limits

The existing standalone Redis database and compatible indexed writers are
required. Multi-key Lua/ACL/version compatibility and simultaneous replicas need
real service acceptance; Redis Cluster compatibility is not claimed. No keys,
DDL or production data were touched here. Reverting this scheduled provider
leaves existing request-triggered cleanup and indexed writers in place; it does
not require deleting shared index or presence keys.

New unit/component cases cover metrics validation, unavailable Redis, warning
throttling/recovery, non-overlap/stalls, inactive filter retention and preflight
eviction. Two real-Redis cases are written for competing clients, ownership
preservation and a 105-entry backlog drained in bounded windows. They remain
skipped under the user's Redis deferral, not counted as execution evidence.
Use only a dedicated disposable loopback nonzero Redis database for those cases;
never share it with an application or unrelated test run.

See [batch 39 evidence](evidence/dev-qa/readiness-batch39-2026-11-21.md).
Batch 40 removes full block-list downloads from legacy discovery/taxonomy; see
[discovery notes](discovery-pagination-integration.md).
Batch 43 integrates the approved saved Connections section within Caller Recents.
Batch 44 paces automatic discovery/metadata continuation and gates it on focused
screens, foreground/connectivity and the current account. Native query managers
initialize focus from the current AppState before waiting for the first event.
The initial offline screen uses existing error/retry components; paused later
reads retain loaded cards/wallet. See
[batch 44 evidence](evidence/dev-qa/readiness-batch44-2026-11-21.md).

Active-list limits, catalog retention/growth, shared request budgets/capacity,
Redis/native acceptance and product release gates remain open. Per-pipeline
client pacing is not a global quota or memory bound. This checkpoint does not
mark the module production ready.

## Batch 47: reverse Host ranges and mobile retention

The existing equal-score lexicographic presence index also supports an exclusive
reverse bound through `ZREVRANGEBYLEX key (before - LIMIT 0 limit+1`. The reader
reverses the selected nearest-earlier candidates into ascending presentation
order and returns both range cursors. Forward `ZRANGEBYLEX` behavior remains.
See the [official Redis command contract](https://redis.io/docs/latest/commands/zrevrangebylex/).
This adds a command to the existing Lua path: verify its permission in the
approved Redis ACL/version deployment before rollout. It does not introduce a
new key, change index scores, alter presence ownership or claim Cluster support.

Unit tests check the Lua invocation and reject malformed, repeated, out-of-bound
or incorrectly ordered replies. A dedicated real Redis test is written for
forward/reverse traversal and membership removal, but remains skipped under the
user's Redis acceptance deferral. The MongoDB/HTTP acceptance uses an explicit
presence double and does not prove real Lua execution. No Redis service was
started or accessed in this batch.

Compatible mobile Host windows retain at most five spans/250 mapped cards;
sparse ranges compact with outer cursors intact. Existing one-second pacing
continues empty edges in the selected direction. Inactive filter pruning matches
exact filter groups. Earlier/newer access and source refresh preserve the existing
design and loaded data on failure. Older backends retain unbounded compatible
reads until upgraded. These are per-list engineering bounds, not global quotas,
byte budgets or production throughput evidence. Safe catalog retention, shared
budgets/capacity, native scrolling/haptics and prior rollout gates remain open.
See [batch 47 evidence](evidence/dev-qa/readiness-batch47-2026-11-22.md).
