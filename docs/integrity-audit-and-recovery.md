# Historical identity audit and safety-ban recovery

This M17 workflow detects unsafe historical ownership and recovers proven old
safety bans. It preserves the existing mobile/Admin design, billing rates and
closed-account forfeiture. It does not merge identities, delete records or alter
completed financial history. Engineering implementation is not production
acceptance; see the readiness tracker and batch 59 evidence.

## Read-only local audit

Build the Nest backend using its existing npm command, then run
`npm --prefix backend/samvad-api run audit:integrity` from the repository root.
Inject `INTEGRITY_AUDIT_MONGODB_URI` through the local process environment. The
CLI does not load `.env`, start Nest, call a provider or use the normal backend
database configuration. It requires an explicit loopback MongoDB URI with a
dedicated test database name and exactly one `directConnection=true` URI option,
using the shared disposable-service guard. For example, an owned local replica
may use `mongodb://127.0.0.1:27017/connecto_test_snapshot?replicaSet=rs0&directConnection=true`.
Missing, disabled, malformed or duplicate direct-connection settings are refused
before connecting or creating report artifacts. A loopback seed alone does not
constrain replica discovery. The owned test runner and database CI already supply
the required option; manually injected local test URIs must also include it.
Remote and implicit targets are rejected. Do not copy production data or
credentials into a local snapshot without separate authorization.

Optional `--max-findings <1..1000000>` bounds exported rows; the default is
10,000. Pass npm arguments after `--`. There is no apply, fix, target-directory
or destructive mode. Output stays within the ignored workspace directory
`.tmp-test-services/integrity-audits/run-*`.

The audit checks logical BSON/string ownership, noncanonical hexadecimal case,
malformed/array references, missing owners, wrong roles and selected uniqueness
invariants across 24 collections: mobile/Admin accounts, Caller/Host profiles,
Host applications, wallets, closures, sessions, financial journals, payments,
payouts, video consent, Connections, calls, ratings, safety reports, blocks,
support tickets, notifications and Admin audit records. It also flags restricted
active-call participants, duplicate active participants, shared/mismatched RTC
rooms, missing active media provenance and resolved BAN reports without a
removal outbox. This is an ownership/restriction audit, not a complete financial
reconciliation, schema validator or audit of every product field.

Existing deleted owners remain valid owners of historical records. Directional
relationships remain directional. Normal historical sessions and terminal calls
do not violate active-call uniqueness. String IDs are normalized only inside
read expressions; no stored value is rewritten. Malformed values become safe
issue codes, not exported raw content. Reports contain opaque IDs, counts,
bounded first/last record samples and reason codes; they omit phone numbers,
tokens, profile text, report descriptions and monetary balances. Treat opaque
identifiers and artifacts as restricted operational data.

Native aggregate cursors stream batches of 100 with awaited file writes; groups
retain counts/min/max IDs rather than unbounded arrays. Each aggregate has a
30-second database deadline and can spill aggregation working data to MongoDB's
temporary disk. The CLI uses a two-connection pool and bounded driver timeouts.
This offline scan can still be expensive. Run on an approved, quiescent,
disposable snapshot with adequate capacity; no large-workload or production
query-plan acceptance is implied. Active-call recovery previews also have a
five-second query deadline and require the existing state/end-request index.

`manifest.json` reports `consistency: OBSERVATIONAL`: separate queries are not a
point-in-time snapshot. A changing database may change between checks. A clean
run is not a release certificate. Require an immutable/quiescent snapshot for
operator conclusions and retain the source revision with the artifacts.

| Exit | Meaning                                                           | Findings file                                        |
| ---- | ----------------------------------------------------------------- | ---------------------------------------------------- |
| 0    | All configured checks completed; no observed findings             | `findings.ndjson`                                    |
| 2    | All configured checks completed; findings require review          | `findings.ndjson`                                    |
| 3    | Output limit, query failure or output failure; scan incomplete    | `findings.partial.ndjson`                            |
| 1    | Configuration, startup, artifact finalization or shutdown failure | Inspect safe error/manifest; never assume completion |

The initial manifest says IN_PROGRESS; final manifest replacement is atomic.
An interrupted process can leave IN_PROGRESS and partial output. Reaching the
row limit is conservatively INCOMPLETE even if that happened to be the last row.
Never treat a missing check, failed query or partial report as healthy.

For legacy bans, `banEvidence.verified` means exactly one structurally verified,
matching saved BAN audit exists and the target is currently a banned mobile
account. It does **not** authorize a write or prove the current call can be
settled. The authenticated API below rechecks the report, current account,
ownership and billing timeline transactionally.

## Optional Admin session physical-type audit

After building the backend, add `--admin-sessions` to the existing local audit:

```sh
npm --prefix backend/samvad-api run audit:integrity -- --admin-sessions
```

The same explicit disposable loopback URI, direct connection, private report
directory and read-only restrictions apply. This flag can be combined with
`--notifications`, `--media`, `--referrals` and `--max-findings`. Existing default
checks and scope labels remain unchanged when it is absent. Enabled manifests
append `_AND_ADMIN_SESSIONS` to the existing scope.

`adminSessions:metadata` emits `ADMIN_SESSION` findings for stored session ID,
owner and expiry fields whose physical types are not string, BSON ObjectId and
date respectively. Arrays, missing/null fields and wrong scalar types are
reported as `INVALID_SESSION_FIELD_TYPE`. Only opaque record IDs and field/reason
codes are exported; session IDs, tokens, owners and dates are not copied into
these findings. A malformed owner can also produce the existing ownership finding;
finding counts are not counts of unique affected accounts.

The check observes physical types only. It does not classify normally expired
sessions as corrupt, validate every field/string, restore access, revoke staff,
repair records or change authentication. The existing runtime still enforces its
claims, expiry, ownership and role rules. See
[Admin session integrity](admin-session-integrity.md).

The existing 100-record cursor batches, 30-second database deadline, bounded
output and simple collation apply. This is an offline observational scan, not a
new index, live fleet monitor or capacity guarantee. Missing the opted-in check
in an otherwise complete compiled-engine response forces an incomplete/partial
report. Existing exit codes apply: 0 for complete/no findings, 2 for complete
findings, and 3 for incomplete work. Neither a capped scan nor an omitted check
can certify the new scope. No production snapshot or repair was performed here.

Batch 183 verifies real MongoDB, the compiled command and actual report files.
See [batch 183 evidence](evidence/dev-qa/readiness-batch183-2026-11-25.md).

## Optional notification dispatch metadata audit

After building the backend, use
`npm --prefix backend/samvad-api run audit:integrity -- --notifications` against
the same explicitly configured disposable loopback snapshot. The flag can be
combined with `--media`, `--referrals` and `--max-findings`; it never enables
repair or a provider call. Default audit scope and the shared 35-entry collection
registry remain unchanged so existing resumable media bindings keep working.

The flag adds two completed-check names: `notifications:dispatch-metadata` and
`notificationCampaigns:dispatch-metadata`. Findings have `kind: NOTIFICATION`, an
opaque ObjectId reference (or null for an invalid primary identity), and fixed
field/reason codes. Stored message contents, tokens, invalid field values and
private primary identifiers are not exported.

The new scans explicitly use simple collation, so a case-insensitive collection
cannot make a different dispatch state or checkpoint version appear supported.

The audit observes:

- Invalid record IDs and unknown or array dispatch states.
- Retry counters that the worker cannot safely increment. Missing legacy counters
  remain valid; explicit null, strings, arrays, negative/fractional/non-finite or
  unsafe numeric values require review.
- Required schedule/lease dates and nonempty scalar lease owners. Pending notices
  retain their legitimate missing/null retry-date behavior; future dates and
  active leases are valid metadata.
- Notice expiry and optional push-deadline shapes. Proven elapsed deadlines
  exclude active-dispatch checks; malformed dates do not prove expiry. Terminal
  states do not need active retry/lease metadata.
- Saved receipt arrays that active notification delivery cannot safely use.
  This shares the delivery worker's exact raw-data predicate: a missing legacy
  field is accepted, as are empty arrays, canonical lowercase SHA-256 entries and
  existing duplicate entries. Explicit null, scalar values, nested arrays and
  invalid entries produce `INVALID_DELIVERY_RECEIPTS` for
  `pushDeliveredTokenHashes`. Terminal and proven expired work is excluded from
  this observation. No hash value is exported, normalized, replaced or cleared.
- Campaign checkpoint versions, cursor shape and audience-cutoff dates. An absent
  version is accepted only for a pristine scheduled checkpoint. A dispatching
  checkpoint requires the supported version; future audience cutoffs require
  review. Draft, awaiting-approval, completed and cancelled campaigns do not need
  active dispatch metadata.

Reason codes are `INVALID_RECORD_ID`, `INVALID_DISPATCH_STATE`,
`INVALID_RETRY_COUNTER`, `INVALID_DISPATCH_DATE`, `INVALID_LEASE_OWNER`,
`UNPROVEN_CAMPAIGN_CHECKPOINT`, `INVALID_CAMPAIGN_CURSOR` and
`INVALID_AUDIENCE_CUTOFF` and `INVALID_DELIVERY_RECEIPTS`. They describe observations, not permission to reset a
counter, transfer ownership, change a checkpoint or send a message again.

This reuses the existing streaming aggregate loop: batches of 100, a thirty-second
database deadline per query, awaited output and the global finding limit. An
output limit or failure remains INCOMPLETE with a partial findings file. Complete
runs with findings exit 2; incomplete scans exit 3. Manifests append
`_AND_NOTIFICATIONS` to their existing scope, preserving all prior scope labels
when the flag is absent.

A complete engine result must list both enabled metadata checks. If an older
compiled engine omits either one, the CLI retains partial output and exits 3;
rebuild before rerunning. A missing check cannot become a clean audit.

These are offline scans, not extra minute-by-minute health probes. Use an approved
quiescent disposable snapshot and retain its source revision. The scan is
observational, is not resumable, can be expensive and does not validate every
product field, prove delivery or certify production capacity. The existing
six-condition recovery health API and its client/UI remain unchanged. See
[batch 170 evidence](evidence/dev-qa/readiness-batch170-2026-11-25.md).

## Resumable media-only observations

For a media snapshot beyond the existing `--media` command's in-memory bounds,
build the backend and run `node backend/samvad-api/scripts/audit-media.cjs` with
the pinned Node runtime and the same explicit disposable local snapshot variable.
`--max-records <1..100000>` bounds work in one invocation (default 10000), and
`--resume job-<saved-uuid>` continues the saved job. There is no apply mode and no
arbitrary target-directory input. The existing full integrity CLI retains its
scan and output behavior, with the shared direct-connection requirement above.
The media-only command forces a direct loopback connection and rejects conflicting
URI options before connecting or creating a checkpoint.

The disk-backed reference index preserves cross-segment duplicate/link checks;
record and final-reference phases both retain committed progress. Product data,
indexes and storage providers are not written. Local SQLite facts/findings/cursors
are private operational artifacts. Reports are observational, cannot prove bucket
coverage and never authorize deletion or historical repair. Target/collection-UUID
binding is not detection of in-place snapshot writes. Require the same approved,
quiescent snapshot throughout a job.

The [storage runbook](storage-media-reliability.md#resumable-media-database-inventory)
documents persistence, retry, filesystem/privacy boundaries, partial versus total
reports, deadlines and exit codes. Verification and unresolved gates are recorded
in [batch 108 evidence](evidence/dev-qa/readiness-batch108-2026-11-23.md).

## Guarded historical recovery API

All routes are relative to the canonical `/api/v1` base, require an authenticated
Admin of any existing Admin role, and send private/no-store headers. No new
mobile route or Admin UI control is introduced.

- `GET /admin/moderation-reports/:id/media-removal/recovery` returns `reportId`,
  `recoverable`, nullable `reason`, `banAuditId`, `restrictedAt` and
  `activeCallCount`. It is read-only; a successful preview does not reserve work.
- `POST /admin/moderation-reports/:id/media-removal/recover` accepts only
  `{ "expectedBanAuditId": "<saved ObjectId>", "confirm": true }`. Clients cannot
  supply a target, timestamp, amount or alternate decision. A successful 201
  returns `reportId`, `mediaRemovalStatus: PENDING` and `callSettlementPending`.
- Existing media-removal status and retry routes remain unchanged. Once recovery
  is queued, inspect status; use its eligible audited retry workflow rather than
  repeating legacy recovery. A repeated/concurrent legacy recovery returns 409.

The proof must be a RESOLVED/BAN report with no removal request/status and exactly
one saved REPORT_BAN/SafetyReport audit for that report. Report/audit primary IDs,
Admin identity, matching target and timestamps must be valid; audit time cannot
precede report creation or lie in the future. BSON/string/case-compatible audit
references are recognized without guessing. Current target must still be a
BANNED Caller or Host; ACTIVE, DELETED, missing or Admin targets are refused.
Malformed/missing path IDs return 400/404; unsafe evidence returns a nonrecoverable
preview and 409 on mutation. Unexpected database failures remain failures.

The transaction rechecks proof and expected audit identity, rotates the banned
account's sign-in anchor, fences its version, requests settlement of its proven
unsettled call, initializes the entire RTC-removal outbox and writes a
REPORT_LEGACY_RECOVERY audit. Failure rolls back all of these changes. Transaction
conflicts are retried through the existing bounded helper. No provider request
occurs inside this transaction and no duplicate decision notification is sent.

Per the approved business rule, the saved BAN audit time is the billing cutoff
for an unsettled call. Earlier saved ending, funding or reconnect boundaries
retain their existing settlement semantics. Reconnect waiting remains unbilled.
Only one unambiguously scalar-owned unsettled call with valid Caller/Host roles
is accepted. Malformed active ownership anywhere in the active scan, uppercase
participant storage or duplicate logical active calls requires review. The
query does not silently ignore a record that might contain the target.

Billing validation reuses the current charge calculation. Valid grace and
uninterrupted voice retain existing behavior. If the first video segment started
after the cutoff, with no accumulated video/pause totals, the pending billing
state can safely be restored to voice. No video after that cutoff is charged.
Accumulated video or pause totals can be used only when the entire saved
snapshot predates the cutoff. Later aggregate totals cannot reconstruct the
earlier timeline and return BILLING_TIMELINE_UNPROVEN. Invalid reconnect clocks,
missing paid clocks and contradictory connection data are also refused. This
does not invent historical events or issue compensating financial adjustments.

Only active/unsettled records enter the ENDING workflow. Existing settlement
performs the actual debit/Host credit once using its journals and idempotency;
completed call financial fields and journals are untouched. PENDING means durable
queued work, not completed settlement or confirmed removal. The existing RTC
worker still verifies exact saved room/project identity, scopes, receipts,
leases and retry limits. A proven ban does not manufacture missing RTC evidence.

## Compatibility and operator work

Deploy compatible API/worker code together. The shared initializer explicitly
sets every outbox field even for reports created before those schema defaults.
The worker accepts null/missing scheduler dates on existing PENDING jobs, so old
jobs can be claimed without a blanket backfill. It retains lease fencing and
receipt rules. No persisted report is automatically converted into a ban or
silently recovered by the audit.

AuditLog declares nonunique `moderation_ban_audit_lookup` on
`{ resource: 1, action: 1, resourceId: 1, _id: 1 }` with English strength-2
collation for bounded case-compatible evidence lookup. Provision/verify it through
the controlled index rollout; production was not accessed and no production
index was created here. The existing call-state, owner/expiry and report-work
indexes and backend-only Agora REST configuration remain necessary.

Review each finding against original evidence. Ambiguous audits, malformed or
duplicate identity data, missing RTC provenance and unprovable financial
timelines need a separately reviewed forward-repair procedure; no automatic
merge, balance overwrite, receipt-less release or deletion endpoint exists.
Recovery refuses these states rather than guessing, so affected historical calls
can remain unsettled/removal-unconfirmed until operator resolution. Keep them
visible as open work; do not declare M17 complete.

## Verification

`npm --prefix backend/samvad-api run test:integrity-cli` runs dependency-free Node
contract tests and is included in root `test:backend`. Jest covers real isolated
MongoDB ownership detection, HTTP role/validation/transaction behavior, competing
recovery and actual delayed financial settlement. Provider/signaling boundaries
are doubles; no live service is contacted.

After building the backend, the existing owned-Mongo runner also supports:

```powershell
node scripts/qa/run-mongo-integration.mjs <approved-local-mongod.exe> --integrity-audit
```

This exclusive mode executes the compiled CLI against a fresh owned replica-set
database. It cannot combine with browser, Redis or Jest arguments. Tests check
read-only collection behavior, genuine logical duplicates, unchanged funds,
partial-output status and refusal of implicit/remote targets. It never uses the
project `.env`. Actual commands, results and remaining limits are recorded in
[batch 59 evidence](evidence/dev-qa/readiness-batch59-2026-11-22.md).
