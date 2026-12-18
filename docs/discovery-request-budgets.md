<!-- cspell:words PTTL ZSET ZCARD ZRANGE ZREMRANGEBYSCORE ZADD PEXPIRE ZREM inflight -->

# Discovery and Connections request budgets

Batch 50 adds shared admission before Discovery database work and Connections
list reads. It preserves the existing Caller screens, cards and call flow.
Authentication and Caller role checks still run first. The limiter is not a
substitute for ownership, eligibility, block checks or authoritative call admission.
Batch 53 adds shared concurrent-read leases and a cancellable read-work deadline
as described below. The rate counters and read leases are separate controls.

## Classes and defaults

Every accepted read reserves one Caller minute counter, one fleet minute counter
and one fleet second counter atomically in Redis. Discovery and Connections share
each class across API instances. The classes have separate counters, so browsing
does not consume the exact-target allowance used for call preparation.

| Class           | Reads                                                                                             | Caller/minute | Fleet/minute | Fleet/second |
| --------------- | ------------------------------------------------------------------------------------------------- | ------------: | -----------: | -----------: |
| `pages`         | `/discovery/hosts/page`, `/connections/page`, catalog-backed `/discovery/filters/page`            |           240 |        6,000 |          200 |
| `target`        | `/discovery/hosts/:hostId`                                                                        |            60 |        6,000 |          200 |
| `compatibility` | `/discovery/hosts`, `/discovery/filters`, `/connections`, legacy-backed `/discovery/filters/page` |             6 |           60 |            5 |

The exact configuration keys are:

```text
DISCOVERY_PAGES_PER_CALLER_PER_MINUTE=240
DISCOVERY_PAGES_PER_MINUTE=6000
DISCOVERY_PAGES_PER_SECOND=200
DISCOVERY_TARGET_PER_CALLER_PER_MINUTE=60
DISCOVERY_TARGET_PER_MINUTE=6000
DISCOVERY_TARGET_PER_SECOND=200
DISCOVERY_COMPATIBILITY_PER_CALLER_PER_MINUTE=6
DISCOVERY_COMPATIBILITY_PER_MINUTE=60
DISCOVERY_COMPATIBILITY_PER_SECOND=5
```

Values must be integers from 1 through 100,000. Invalid values fail service
construction; every API replica must use the same values. No actual environment
file or deployed limit was changed. These are conservative defaults, not accepted
production capacity or a promise of service to a particular number of users.
Compatibility reads retain exhaustive aggregations. Use the independently gated
catalog rollout to move metadata traffic into bounded page reads before scaling;
raising the compatibility limit does not make its queries bounded.

## Reservation and failure behavior

The Lua reservation validates all three counters before any mutation. A rejection
does not create a Caller counter or charge another allowance. Each accepted
counter has a finite expiry: 60 seconds for minute counters and one second for
the fleet second counter. Its window starts with its first accepted request and
is not extended by further reads. This is a fixed-window rate limit, not a smooth
rate, a concurrency limit, or a database execution deadline. Aggregate admission
is the sum of the independently configured classes.

Keys use `discovery:{read-budget-v1}:<class>:` with a SHA-256 hash of the canonical
Caller ID for Caller counters. No raw account IDs, cursors, search text or labels
are written into these keys. The common hash tag permits the three-key Lua
reservation; it does not establish Redis Cluster support for the rest of the app.
Redis permissions must allow the existing connection plus `EVAL`, `GET`, `PTTL`,
`INCR` and `PEXPIRE` on this namespace. Keys must not be evicted under load:
eviction can erase an allowance and permit extra admission. Select memory and
an eviction policy alongside the other existing Redis workloads in the sandbox.

An exhausted allowance returns 429 with `DISCOVERY_RATE_LIMITED`. Redis
unavailability, a wrong-type/malformed/non-expiring counter, invalid Lua output,
or a reservation exceeding three seconds returns 503 with
`DISCOVERY_BUDGET_UNAVAILABLE`. No permissive in-memory or database fallback runs.
Both responses use `Cache-Control: private, no-store, max-age=0`, a `Retry-After`
header, and a body with `statusCode`, `code`, `message` and `retryAfterSeconds`.
The maximum returned wait is 60 seconds; unavailable admission advises three.
Private Redis failures are not included in the response.

An underlying Redis command cannot be cancelled by the request deadline. A late
success may consume an allowance, but cannot resume the protected database read.
Denied or timed-out requests have no financial side effect. Feedback, removal,
video preferences and call/billing mutations do not use these read allowances.

The mobile treats these two errors as explicit retry states without an automatic
retry loop. It keeps already loaded cards, wallet context and the signed-in
session. Existing retry controls remain; no countdown, new screen or visual
layout was added. A manual retry can receive another 429 until capacity returns.

## Rollout and recovery gates

1. Verify the new namespace permissions and actual Redis configuration in the
   approved sandbox. Do not reset a shared counter to recover capacity.
2. Run the opt-in Redis suite with a guarded, dedicated loopback test database.
   Accept concurrent reservations across two instances, rejection without partial
   charge, expiry, malformed/permanent/wrong-type state, and unavailable Redis.
3. Establish query cost, tail latency, memory, eviction behavior and second/minute
   burst limits at representative selective-prefix traffic. Include compatibility
   clients and concurrent page/target reads. This change does not cap concurrent
   database work or prove million-user capacity.
4. Use compatible API instances and common configuration before mobile rollout.
   Old mobile versions may still retry generic 503 responses; the shared backend
   budget remains authoritative. Mixed API versions lacking admission cannot
   enforce a fleet-wide limit.
5. Confirm cards survive busy/offline reads, recovery works and exact call targets
   remain independently usable on real devices. Connect endpoint status/rate,
   latency and Redis health/eviction signals to operational alerting.

For malformed stored state, leave it for investigation or natural expiry rather
than silently repairing it. A non-expiring corrupt counter needs an approved,
scoped operational repair. Rolling back this implementation removes its new
admission protection; it does not require deleting keys or changing schema.

The real Redis suite is written but remains deferred by the user's instruction.
HTTP tests inject the admission boundary; mobile tests inject API failures. They
prove error contracts and client behavior, not execution of the Lua script.
See [batch 50 evidence](evidence/dev-qa/readiness-batch50-2026-11-22.md).

Batch 51 separately narrows Discovery profile projections and adds five-second
MongoDB driver deadlines to the affected Discovery/Connections reads. These
operation deadlines do not change reservation rules, make the fixed-window
limiter a concurrency limit, or bound the complete HTTP journey. Mongoose
buffering, sequential safety/Redis work and production workload acceptance remain
separate concerns. See [batch 51 evidence](evidence/dev-qa/readiness-batch51-2026-11-22.md).

## Batch 53: shared concurrent reads and cancellation

All seven Discovery/Connections read routes reserve a class slot after their
existing rate reservation and before protected work. A single atomic Redis script
enforces fleet and canonical Caller limits together. Classes remain independent,
so browsing cannot consume the exact-target capacity used for call preparation.

| Class           | Fleet concurrent reads | Concurrent reads per Caller |
| --------------- | ---------------------: | --------------------------: |
| `pages`         |                     64 |                           4 |
| `target`        |                     16 |                           2 |
| `compatibility` |                      4 |                           1 |

The additional backend settings are:

```text
DISCOVERY_PAGES_MAX_CONCURRENT_READS=64
DISCOVERY_PAGES_MAX_CONCURRENT_READS_PER_CALLER=4
DISCOVERY_TARGET_MAX_CONCURRENT_READS=16
DISCOVERY_TARGET_MAX_CONCURRENT_READS_PER_CALLER=2
DISCOVERY_COMPATIBILITY_MAX_CONCURRENT_READS=4
DISCOVERY_COMPATIBILITY_MAX_CONCURRENT_READS_PER_CALLER=1
```

Each value must be an integer from 1 through 1,000. Invalid settings fail service
construction. Both limits apply; a lower fleet limit can bind before its Caller
limit. All replicas must use the same approved settings and compatible admission
implementation. Defaults are conservative starting values, not accepted production
capacity. No actual environment file or deployed setting was changed.

Slots use `discovery:{read-budget-v1}:<class>:inflight`. Each sorted-set member is
`<SHA256 of lowercase Caller ID>:<random UUID>`, with its expiry scored using Redis
server time. No raw Caller ID, cursor, search text or label is stored. Members and
their nonce are private implementation state and are never returned or logged.
An owner cannot release another member. Updating the key's expiry for a new
reservation does not renew existing member scores.

Each lease lasts 60 seconds. The bounded script validates type, expiry, ownership
format and scores before mutation, inspects at most 1,000 members, prunes valid
expired leases, then checks both limits. Full capacity returns the existing
private 429 with one-second retry guidance and starts no protected read. Corrupt,
non-expiring or unavailable storage, malformed replies or a reservation taking
over three seconds returns `DISCOVERY_BUDGET_UNAVAILABLE`/503. There is no local
fallback or unbounded waiting queue. The earlier rate reservation is not refunded
when slot admission or later work fails.

`DiscoveryRequestBudget.run` supplies an internal read context. Its 20-second
work deadline uses a monotonic clock, checked before/after asynchronous stages and
again before publishing a result. It also raises an abort signal for in-flight
MongoDB/presence waits. A delayed timer or late callback cannot turn expired work
into success. MongoDB keeps its existing five-second operation/server deadlines;
the signal also reaches Caller, safety, Host, metadata, Connections and consent
queries. `exists()` options are set on its returned query, matching this Mongoose
version. Internal direct Connections reads retain their existing optional-context
interface; its HTTP controllers always supply the protected context.

Presence reads stop waiting on cancellation, retain their existing behavior for
callers without a signal, and never replace a cancelled read with invented offline
data. An already dispatched Redis command cannot be cancelled; it may finish
late, but its cancelled continuation cannot resume subsequent database work.

The handler's slot is released only after its work promise settles, including
failure. A response deadline can expire before an uncooperative promise settles;
its slot remains reserved until settlement or lease expiry. Worker loss or an
uncertain/late admission can therefore leave capacity reserved for at most the
lease lifetime. Cleanup has a three-second bound, preserves completed data or the
original work error, and avoids enqueueing cleanup on a disconnected client.
Failed cleanup leaves expiry recovery in place and logs only
`DISCOVERY_SLOT_RELEASE_FAILED` plus class, at most once per minute per service
instance. Do not clear the shared key to recover capacity.

This is a read-work deadline, not a whole HTTP timeout: authentication, rate/slot
admission and cleanup are separate phases. Driver cancellation is best effort;
leased application admission is not an absolute count of physical database
threads during process pauses, clock/failover events or Redis eviction/reset.
Server deadlines remain important. Unrelated reads, financial/call mutations,
background workers and other modules are outside these slots.

Before enabling a compatible rollout, verify Redis permissions for `EVAL`, `TIME`,
`TYPE`, `PTTL`, `ZCARD`, `ZRANGE`, `ZREMRANGEBYSCORE`, `ZADD`, `PEXPIRE`, `ZREM` and
`DEL` on this namespace, in addition to the rate-counter commands above. Accept
memory/eviction policy, server-clock behavior, replica loss/recovery, mixed-version
deployment and representative workload latency before choosing final limits.
Old API replicas without this control bypass its shared cap; deployment must
complete on every replica before claiming fleet protection. Rollback removes the
new protection and needs no key deletion or MongoDB DDL.

Eleven new real-Redis lease cases are written but deferred under the user's
instruction, alongside the previous 32 deferred cases. Unit timing/ownership and
real HTTP/MongoDB cancellation-option tests use explicit Redis doubles; they do
not execute Lua or prove cross-instance capacity. See
[batch 53 evidence](evidence/dev-qa/readiness-batch53-2026-11-22.md).
