# Media storage reliability

<!-- cspell:ignore voiceuploads hostapplications -->

The NestJS `StorageService` supplies the existing avatar, Host voice-introduction
and private identity-document workflows. Mobile and Admin screens, navigation,
account ownership checks and response shapes remain unchanged.

## Deadlines and bounded reads

Every storage operation that performs network I/O has a 15-second application
deadline. The SDK receives the same abort signal as the application deadline.
The application also stops waiting if a transport fails to honour cancellation.
Timers are released when an operation succeeds or fails.

| Operation                      | Deadline scope                                                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog avatar                 | Request headers and complete streamed body, including SDK retries.                                                                                            |
| Voice finalization             | One shared deadline for metadata, conditional download, streamed body, validation and snapshot publication. Stages do not receive separate 15-second budgets. |
| Voice verification             | Metadata lookup.                                                                                                                                              |
| KYC upload and verification    | Each upload or metadata operation.                                                                                                                            |
| Admin KYC download URL         | Metadata lookup; subsequent signing uses configured credentials locally.                                                                                      |
| Existing KYC and voice cleanup | Each delete request.                                                                                                                                          |

A deadline returns HTTP 503 with a safe retry message. Unknown catalog provider
errors also return a safe 503; catalog 404 responses remain 404. Other storage
operations retain their existing error handling. This is a
storage-operation budget, not a promise that an entire onboarding request,
database transaction or series of cleanup operations finishes within 15 seconds.
Presigned upload/download expiry remains 900 seconds and is distinct from an
operation deadline.

Storage bodies use the Node readable stream supplied by the installed S3 SDK.
The service checks chunks before retaining them, closes failed/stalled streams
and rejects empty or non-binary content. Limits apply to actual collected bytes,
not only the provider's declared content length:

- Catalog avatars: at most 2 MiB each. The repository's 20 approved PNGs fit this
  boundary; the largest is 309,179 bytes at the batch 98 checkpoint.
- Voice introductions: the existing 10 MiB limit, audio-only MP4 validation,
  measured 10–30-second duration and claimed-duration comparison remain.

Concurrent reads of one catalog key share its pending request. Completed valid
buffers remain cached; failure or timeout evicts the pending entry so a fresh
request can retry. The fixed catalog permits only its existing 20 gender/ID keys.
This bounds retained payload per cache entry; it is not a measured fleet-memory
or concurrent-load guarantee.

Batch 118 additionally verifies each catalog body against the SHA-256 digest of
its exact existing approved PNG before resolving/caching it. The twenty immutable
v1 digests are compiled into the backend; runtime delivery does not read local
files. All twenty backend seed images match their mobile counterparts byte for
byte, totalling 5,501,331 bytes. No images were changed. HTML, truncated images,
another approved image under the wrong key, modified bytes and appended bytes are
rejected with 503 and evicted. A corrected provider object can then be read.
Initial private no-store headers cover errors; the existing public image-cache
policy is applied only after successful verification. Canonical ID validation
already worked and remains unchanged. New HTTP tests include the actual global
privacy filter, API prefix and installed S3 transport against owned loopback
storage. See [batch 118 evidence](evidence/dev-qa/readiness-batch118-2026-11-24.md).
Real bucket provisioning/verification, native acceptance, compatible catalog
rollout and capacity checks remain separate gates. Existing deployed/client
caches were not touched.

## Ownership and publication

The Host JWT still determines the upload account. Draft upload keys remain under
that account's `voice-intro/.../uploads/` prefix. Finalization requires the existing
owned issued-key format, obtains metadata and downloads with `If-Match` against
that metadata's ETag. A server-written snapshot prevents reuse of the client's
draft PUT URL to change reviewed audio. An expired operation cannot start another
stage when a late metadata response arrives.

Private KYC documents retain consent, file-signature/size checks and private-bucket
storage. Owned verification and the existing Admin-authorized document lookup
remain. Account roles, application status checks, audit decisions, avatar-only
profiles and financial rules do not change.

## Unknown outcomes and remaining lifecycle work

A timed-out PUT or DELETE can have reached storage before its acknowledgement was
lost. A timeout is not proof that the object was never written or was deleted.
The service returns failure rather than inventing completion. A deadline failure
alone does not authorize immediate deletion; the durable lifecycle below enforces
the approved retention policy.

Presigned URL expiry does not delete a previously uploaded draft. Batch 101 adds
durable inventory and recovery for newly issued voice drafts and snapshots as
described below. Batch 103 adds private KYC issuance inventory, also described
below. Historical untracked objects still need work. Existing application KYC
linkage, replacement retirement and cleanup remain; this does not finish the
broader M04 lifecycle.

On 2026-11-23, the user approved 24-hour retention for unsubmitted voice uploads
and unused finalized voice snapshots. Batch 101 implements this rule using server
issuance/creation evidence, primary reference checks and transactional publication
fencing. Referenced recordings remain available through the existing workflow.
Objects without trustworthy ownership/age evidence require review rather than an
invented expiry. No deployed cleanup or bucket policy was activated here.

## Voice upload inventory and 24-hour cleanup

Batch 180 reconfirms the approved 24-hour rule against the current checkout.
The regression expectations use a literal 86,400,000 milliseconds, independently
of the production constant, for issuance and the one-millisecond-before/exact
expiry boundaries. All 173 selected storage, voice, submission and closed-account
cleanup tests pass on isolated local infrastructure. This verifies eligibility
and protection locally; the minute scheduler and retries can delay actual
deletion beyond eligibility. See
[batch 180 evidence](evidence/dev-qa/readiness-batch180-2026-11-25.md).
No production lifecycle implementation, UI or deployed storage policy changes.

The existing Host-only upload endpoint, MP4 recording screens and API response
shapes are unchanged. Before returning a 15-minute draft PUT URL, the server
majority-persists a `VoiceUpload` record containing its owned immutable object key,
kind, issuance time and eligibility time exactly 24 hours later. A draft must have
that record, be available and be younger than 24 hours before finalization starts.
An expired or pre-cutover untracked draft must be uploaded again through the
existing flow. Finalization records the new snapshot before its server PUT; a
failed or unknown PUT outcome therefore retains a recoverable key. A failed
inventory write does not return a URL or start the snapshot PUT.

Saving or submitting a voice introduction marks the snapshot `linked` in the same
database transaction as the profile reference. Cleanup claims `available` records
by changing that same row to `deleting` with majority acknowledgement. These
competing writes serialize publication and cleanup: either the profile link wins
and is excluded from the due queue, or publication fails and its transaction rolls
back. No storage request belongs inside a retryable database transaction.

A replacement retires the previous tracked snapshot in that transaction. Its due
time is the later of its original 24-hour eligibility and retirement time; linked
recordings are never deleted merely for being old. Account closure also retires
its profile reference in the closure transaction. The existing immediate closure
deletion workflow and forfeiture rules remain; the general worker respects the
application's pending deletion reference until that workflow clears it.
The closure worker now verifies that this exact URL belongs to the closed Host
and its scalar deletion intent, and checks for any other profile or application
reference before deletion. It retains the intent on failure and logs a safe event
instead of raw storage errors. It does not treat an arbitrary URL in a deleted
application as sufficient deletion authority.

Immediately before deleting, the worker checks both Host profile voice URLs and
application pending-deletion URLs on primary, with indexed equality queries.
Existing malformed array references also hold deletion. Missing reference evidence
or a failed query preserves bytes. Invalid ownership, key kind or issuance/expiry
proof moves the record to `review` without a provider request. Legacy untracked
snapshots remain usable through existing verification; publication does not invent
an issuance date or enroll them in age-based cleanup. Deleted records remain as
tombstones so a stale client cannot republish a retired tracked snapshot.

The minute scheduler coalesces overlapping local invocations. Each cycle admits
at most 100 attempts within a cooperative 30-second budget, leaving 20 seconds for
an admitted operation. Database statements and majority acknowledgements have
two-second budgets; storage still has its 15-second application deadline. A
60-second lease, fenced completion receipt and one-minute to one-hour backoff
recover process interruption, provider failures and lost acknowledgements. This
is at-least-once deletion: an unknown DELETE outcome is retried, never reported as
a confirmed receipt. Counters and safe retry/review events omit keys, identities
and provider contents. This is bounded work, not measured fleet capacity.

Production startup read-verifies these exact reviewed indexes and does not create
them. The new `VoiceUpload` schema has `autoCreate: false`:

Key order, unique/partial properties and simple collation must match. Hidden,
sparse and TTL variants do not satisfy the startup check.

| Collection                        | Index                              | Definition                                                                             |
| --------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------- |
| Voice uploads (`voiceuploads`)    | `voice_upload_object_v1`           | Unique ascending `objectKey`.                                                          |
| Voice uploads                     | `voice_upload_due_v1`              | Ascending `nextAttemptAt`, `_id`; partial filter for states `available` or `deleting`. |
| Host profiles (`hostprofiles`)    | `host_voice_reference_v1`          | Ascending `voiceIntroUrl`; partial filter requires the field to exist.                 |
| Applications (`hostapplications`) | `host_deletion_voice_reference_v1` | Ascending `deletionVoiceIntroUrl`; partial filter requires the field to exist.         |

Provision the reviewed collection/indexes in a separately approved rollout, retire
old API writers that cannot fence publication, then start the new lifecycle owner.
Use a coordinated rollout or maintenance window; mixed old/new publication is not
safe. A rollback must stop cleanup before returning to writers without the fence,
preserve inventory/tombstones and avoid reactivating deletion against unfenced
writers. Do not configure blanket bucket deletion after 24 hours: that would also
delete linked recordings. No index, bucket lifecycle or deployment was changed here.

Historical inventory/repair, review disposition, completed
metadata retention, upload abuse limits, hosted alerts, representative capacity
and live R2/native acceptance remain separate work. In particular, a provider PUT
that outlives cancellation or an already-expired signed request needs live provider
acceptance; local tests do not prove the absence of every possible late write.
See [batch 101 evidence](evidence/dev-qa/readiness-batch101-2026-11-23.md).
Private KYC issuance is now implemented in the following KYC inventory section;
historical untracked KYC still requires separate inventory and repair.

## Closed-account voice cleanup

Batch 102 replaces the legacy first-100 scan with a durable retry schedule on the
existing Host application. Closure initializes the cleanup fields in its existing
transaction. The approved immediate account closure, earnings forfeiture and
in-flight payout rules remain. This worker does not apply the separate 24-hour
unused-upload rule to recordings retired by account closure.

An atomic primary claim records a random 60-second lease and increments attempts,
with majority acknowledgement before any storage call. The worker verifies the
returned lease token. The existing owned closed-account intent and reference
checks still authorize deletion. Completion clears the URL only when application,
status, original URL and lease token still match; a late worker cannot overwrite
a newer worker's result. Failed provider or receipt operations retry after one
minute, increasing to at most one hour. Unknown acknowledgements preserve durable
state and never become invented completion. Counters advance only for acknowledged
matching writes. Duplicate provider deletion remains possible after interruption;
this is at-least-once recovery.

Local overlapping invocations share the active promise; a separate safe minute
scheduler reports failures without private source errors. Each cycle admits at
most 100 attempts within a cooperative 30-second budget, allowing 25 seconds for
the existing reference queries, storage deadline and receipt. Database execution
and majority acknowledgement each use two-second budgets. These are bounded
operations and admission limits, not a measured fleet-capacity guarantee.

Held references and transient failures move to a future due time instead of
blocking the same prefix indefinitely. Noncanonical recording requests and
malformed owner/URL evidence are held for review without deleting bytes. Malformed
queue metadata is excluded from unsafe arithmetic/claims and remains audit work.
Missing/null legacy operational metadata is initialized when claimed; no recording
age, closure date, financial value or ownership is invented. Cleanup fields are
excluded from normal application reads; the worker explicitly selects its inputs.

Production startup read-verifies the additional index
`host_closed_voice_cleanup_due_v1` on applications: ascending `status`,
`deletionVoiceCleanupAt`, `_id`; partial filter
`{ deletionVoiceIntroUrl: { $type: 'string' }, deletionVoiceCleanupState: { $in: [null, 'pending'] } }`.
It requires simple collation, the exact key/partial definition and no
unique/hidden/sparse/TTL variation. Existing indexes remain intact. Provision the
reviewed index before production startup and retire old scanners before activating
the new owner. Rollback must stop cleanup before reintroducing an unfenced scanner;
preserve pending intents, leases, retry and receipt evidence. No deployed index,
historical repair or worker activation was performed here.

Safe events expose cycle counts, retries, review and lost leases through
`CLOSED_HOST_VOICE_CLEANUP_CHECKED`, `CLOSED_HOST_VOICE_CLEANUP_RETRY`,
`CLOSED_HOST_VOICE_CLEANUP_REVIEW_REQUIRED`,
`CLOSED_HOST_VOICE_CLEANUP_LEASE_LOST` and
`CLOSED_HOST_VOICE_CLEANUP_UNAVAILABLE`. External log alerts, representative
capacity/failover, live storage compatibility, review disposition and completed
metadata retention remain release work. See
[batch 102 evidence](evidence/dev-qa/readiness-batch102-2026-11-23.md).

## Durable KYC cleanup

Batch 99 replaces the old daily cleanup writer. Real MongoDB regressions reproduced
missing `Mixed` field removals, stale submission/replacement deletion, competing
workers and missing persisted review expiry. The new owner is
`KycDocumentCleanupService`, registered in `AdminModule`, scheduled every minute.
The upload-draft 24-hour and reviewed-document 30-day rules remain. Under-review
applications are excluded. Approval/rejection now assigns the complete updated
`kycData` value inside the existing review/audit transaction, so the 30-day date
persists rather than changing only an in-memory object.

Each scan selects at most 100 oldest eligible applications. It validates scalar
status, date, immutable managed key and matching account ownership before the page
limit. A database-only transaction conditionally removes just the selected key and
expiry and records a durable deletion intent. A stale candidate cannot remove a
replacement or a document submitted for review; failure to persist the intent rolls
back the unlink. Existing verification metadata remains.

Batch 100 also records replaced-document retirement inside the Host upload
transaction. The existing editable-application checks remain: an approved or
under-review application cannot replace its document. Saving the replacement and
its old-key deletion intent either both commit or both roll back. The request no
longer performs a best-effort delete of the old document; the existing queue owns
that deletion. This preserves immediate eligibility for removal of a replaced
draft while making provider failures and process interruption recoverable.

Both producers use the same database-only intent writer, requiring an active
transaction, a managed key belonging to the Host and valid eligibility dates.
The immutable `reason` is `expired`, `replaced` or `unsubmitted`; an absent reason remains valid
for legacy expiry intents, so no reason backfill is required. An unknown reason
holds the job for review without storage I/O. Conflicting durable proof aborts the
producer transaction rather than overwriting its evidence. The `expiredAt` field
stores the original expiry, replacement retirement timestamp, or confirmed failed
publication timestamp for an `unsubmitted` intent.

Rollback compensation checks primary linkage with a two-second execution budget.
For a confirmed unlinked upload it now fences the private issuance record and
writes an `unsubmitted` deletion intent in a transaction, rather than deleting
storage inside the request. The existing worker performs the bounded deletion.
Known unknown-commit labels and unavailable linkage evidence preserve the upload;
its issuance record remains available for later recovery. Cleanup logs omit keys
and raw provider errors. Historical uploads from before issuance inventory still
need an authorized inventory; their age is not inferred.

Workers claim intents with a 60-second lease and majority acknowledgement before
storage I/O. A primary, indexed reference check prevents deletion while any
application still names that key, including malformed array references. Failed or
uncertain lease acknowledgements do not start a provider request. Failed provider
calls or completion receipts retry the same immutable key with backoff from one
minute to one hour. Lease-fenced receipts prevent an old worker from overwriting a
new worker's result. Invalid durable ownership proofs require review and never
delete bytes. Concurrent local calls share their active observation; the next
completed cycle can run again.

This is at-least-once cleanup: an object can already be gone when a lost receipt
causes another request. The provider adapter uses the existing S3 DeleteObject
operation; [R2 lists support for that operation](https://developers.cloudflare.com/r2/api/s3/api/).
Live R2 behavior remains an acceptance gate. An unknown provider outcome is never
reported as a completed database receipt.

Database statements use a two-second server execution budget; lease/receipt writes
also bound majority acknowledgement to two seconds. The existing retryable
transaction helper has a ten-second total budget. Scans have a cooperative
30-second work budget, an eight-second enqueue phase and at most 100 total provider
attempts per cycle. An already-started bounded transaction or storage request may
extend the cycle; this is not a hard wall-clock or fleet-capacity guarantee. The
15-second storage deadline still applies per delete. Safe structured events expose
cycle counts, retry categories, required review and failures without document keys,
account IDs or provider errors. Hosting-platform alerts must be configured and
accepted separately.

### Index and rollout requirements

Production startup verifies the four exact index definitions on primary metadata
without creating collections or indexes. The exact compiled collection names are
recorded in [the model metadata](evidence/dev-qa/m04-2026-11-23-batch99-regression-scope.json);
the new deletion schema has `autoCreate: false`.

| Collection       | Index                                                  | Definition                                                                            |
| ---------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Applications     | kycData.documentDeleteAt_1_kycData.documentObjectKey_1 | Existing ascending expiry/key compound index; same name and key order.                |
| Applications     | host_kyc_reference_v1                                  | Ascending document key; partial filter requires `kycData.documentObjectKey` to exist. |
| Deletion intents | kyc_cleanup_object_v1                                  | Unique ascending `objectKey`.                                                         |
| Deletion intents | kyc_cleanup_due_v1                                     | Ascending `nextAttemptAt`, then `_id`; partial filter is `state: 'pending'`.          |

Provision the reviewed collection and indexes in an approved rollout before
starting the new production owner. Unique, partial, collation, hidden, sparse and
TTL properties are checked as appropriate; a missing or incompatible prerequisite
fails startup. Retire the old unsafe daily cleanup process and coordinate old
writers before activating the replacement. A rollback must stop the new cleanup
owner and retain its durable intents; it must not restart the old destructive
writer or erase evidence. None of this provisioning or activation was performed
against a deployed environment here.

Historical reviewed applications with missing/null expiry dates need a separately
authorized inventory and repair based on verified review evidence. This worker
does not invent historical dates or delete unclassified records. Historical KYC
uploads without linkage, historical untracked voice objects, disposition of held
jobs and retention of completed intent metadata remain broader M04 lifecycle work.
The KYC queue covers expired and replaced identity documents; the new voice
inventory and cleanup described above cover newly issued voice objects. New
private KYC issuance is covered by the following inventory.

### Private KYC issuance and publication fence

<!-- cspell:ignore kycuploads -->

Before a private document PUT, `StorageService` persists the exact owner, unique
object key, configured private bucket, issuance time and existing 24-hour draft
retention boundary. The write requires a majority acknowledgement with two-second
database/acknowledgement budgets. Failure or an uncertain acknowledgement prevents
PUT. Unknown PUT outcomes and process interruption leave a durable recovery record.
The public upload response remains `{ uploaded: true }`; no screen or flow changes.

`KycUpload` has `autoCreate: false`. Its internal states are `available`, `linked`,
`queued` and `review`. Publication changes `available` to `linked` in the same
transaction that writes the application reference. Expired unused issuance can
change `available` to `queued` only in a transaction that creates the existing KYC
deletion intent. These writers contend on the same record. Replacement and
application expiry retire tracked links inside their existing unlink transaction.
Pre-inventory documents retain their existing reference/retirement protections;
no fake historical issuance proof is created.

Unused issuance uses indexed atomic selection with at most 100 transaction attempts,
within the existing cleanup cycle and its cooperative elapsed budget. Queueing
uses the existing ten-second transaction helper, with two-second statement
budgets and twelve seconds of remaining admission margin. Failed queue commits
preserve issuance and delay the next attempt by one minute so later work can
progress. Independent workers select the next currently due record instead of
repeating a shared first-page snapshot. Malformed proof, a mismatched private bucket, or an unexpected legacy
reference changes an available record to `review` without storage I/O. Review
events are emitted only after transaction acknowledgement. Inventory queue counts
use `KYC_UPLOAD_INVENTORY_CHECKED` (`attempted`, `queued`, `failed`); existing application cleanup counts keep their
meaning. `KYC_UPLOAD_REVIEW_REQUIRED` contains a safe reason, never object keys,
account identities or raw database/provider errors.

Before storage deletion, tracked issuance must be `queued` and match its original
private bucket and immutable proof. A bucket change fails closed. Existing
primary-reference checks and majority leases/receipts on the deletion queue remain
mandatory. Provider admission now leaves 25 seconds in the cooperative 30-second
cycle for the additional inventory lookup and existing bounded work. Linked
Under Review documents are not aged by the unused-upload worker; the established
application expiry and reviewed-document rules still own their retention.

Production startup also verifies these exact inventory prerequisites without DDL:

| Collection   | Index                  | Definition                                                                                                                                  |
| ------------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `kycuploads` | `kyc_upload_object_v1` | Unique ascending `objectKey`; no partial filter, TTL, sparse, hidden or non-simple collation.                                               |
| `kycuploads` | `kyc_upload_due_v1`    | Ascending `nextAttemptAt`, then `_id`; partial filter exactly `state: 'available'`; no unique, TTL, sparse, hidden or non-simple collation. |

Provision the collection and reviewed indexes through an approved rollout before
starting the new owner. Drain old upload/publication writers and old cleanup
owners before enabling this lifecycle. Mixed old writers do not participate in
the new transaction fence. Rollback must stop cleanup and retain inventory and
queue evidence; restarting an older destructive worker is unsafe. No deployed
provisioning, historical repair or destructive cleanup was performed here.
Completed inventory/intent metadata is retained pending the broader metadata
disposition policy; no automatic TTL removes recovery evidence.

[Batch 103 evidence](evidence/dev-qa/readiness-batch103-2026-11-23.md) records the
issuance-before-PUT reproduction, regression results and remaining acceptance.
The full owned-Mongo rerun passes 3,937 cases /134 suites; 45 Redis cases remain
deferred. A separate synthetic probe confirmed that the default HTTP exception
logger could receive raw private error details. Batch 104 addresses that shared
HTTP boundary as described below; its checks do not establish privacy for every
other logger in the product.

## HTTP error privacy and cleanup acknowledgement

Batch 104 registers one `APP_FILTER` through `HttpErrorPrivacyModule`, imported by
the existing application module. Unexpected exceptions become a safe structured
`HTTP_UNEXPECTED_ERROR` event with only `errorStatusCode`. The filter does not log
the cause, stack, object key, account, OAuth state, callback URL, request, body or
headers. Ordinary unexpected failures return the existing generic HTTP 500 body.
Intentional Nest `HttpException` bodies, statuses and error codes remain intact.
Valid third-party HTTP errors preserve their status and exposed 4xx explanation;
hidden explanations and unexpected 5xx use the standard public status message.
Malformed error shapes fall back to generic 500. This intentionally prevents an
unexpected provider error marked exposed from disclosing private server details.

The filter delegates response writing to the installed Nest base filter using a
sanitized exception, preserving headers-sent handling. A partial HTTP 200 response
is ended rather than rewritten; the event classifies its error as 500, not its
already-sent wire status. Route-specific discovery filters retain precedence and
their existing cache and retry headers. The HTTP adapter is resolved at catch
time, allowing the same module to initialize in the existing worker context.
The installed Nest WebSocket exception context does not inherit HTTP global
filters; this change does not replace signaling exception handling.

DigiLocker logs now emit categorized initialization, session, provider-failure,
rejection and verification events. They do not interpolate host identity,
transaction IDs, OAuth state, redirect configuration, gender values or ages.
Existing ownership, eligibility, user-visible validation and verification flow
remain unchanged.

The existing voice and KYC deletion workers increment retry/review counts and
emit their corresponding events only after the lease-fenced update modifies one
record. A stale worker that loses its lease emits the existing lease-lost event
without claiming a saved retry or review. Majority writes, backoff, reference
checks, provider calls, completion receipts and retention rules remain intact.
Regression tests exercise late success, late provider failure and a stale review
write after a peer completes the same job, using isolated real MongoDB records.

[Batch 104 evidence](evidence/dev-qa/readiness-batch104-2026-11-23.md) records the
reproductions, focused checks, broader verification and outstanding release gates.

Live R2 compatibility and cancellation, approved catalog provisioning, actual
Android/iOS recording/upload/playback and representative concurrency/failure
acceptance remain release gates. No production bucket or historical object was
read, modified or deleted for this work.

## Upload admission and signed sizes

Batch 105 applies one shared admission module to the existing Host-only draft
signing, voice finalization and KYC upload endpoints. JWT and role guards run
first. KYC admission wraps the existing multipart interceptor so denied requests
never wait for an entire file to buffer. Multipart limits are one 10 MiB file,
one consent field, two parts, eight bytes per field, 32 bytes per field name and
20 header pairs per part. The existing document signature and ownership checks
remain authoritative.

Each accepted attempt atomically reserves five Redis counters and one owned
concurrency lease. Counters cover Host requests per minute/day and fleet requests
per minute/second/day. A rejected reservation does not increment counters. Once
admitted, invalid or failed work still consumes its request budget; otherwise
malformed uploads could bypass the resource limit. Fixed windows start with their
first accepted request rather than at a calendar boundary. Limits are independent
for `ISSUE`, `VOICE` and `KYC`; they count attempts, not money or rewards.

| Kind    | Host/minute | Host/day | Fleet/minute | Fleet/second | Fleet/day | Concurrent fleet | Concurrent per Host |
| ------- | ----------- | -------- | ------------ | ------------ | --------- | ---------------- | ------------------- |
| `ISSUE` | 6           | 30       | 600          | 30           | 5,000     | 32               | 2                   |
| `VOICE` | 6           | 30       | 600          | 30           | 5,000     | 8                | 1                   |
| `KYC`   | 3           | 10       | 120          | 10           | 1,000     | 8                | 1                   |

These are configurable protective defaults, not measured capacity or a guarantee
for a particular user count. Server settings follow `MEDIA_<KIND>_<SUFFIX>` with
suffixes `PER_HOST_PER_MINUTE`, `PER_HOST_PER_DAY`, `PER_MINUTE`, `PER_SECOND`,
`PER_DAY`, `MAX_CONCURRENT` and `MAX_CONCURRENT_PER_HOST`. Rate values must be
positive safe integers no greater than 100,000; concurrency values must not exceed
1,000. `MEDIA_MAX_LOCAL_WORK` defaults to 64 (maximum 1,000), including pending
admission and active handlers. The same value separately caps outstanding Redis
command promises, including commands whose caller has already timed out. Their
capacity is released only when the actual promise settles; a stalled ready
connection cannot create an unbounded command backlog through repeated requests.
`MEDIA_WORK_TIMEOUT_MS` defaults to 60,000 and must
be a positive integer no greater than 60,000. Invalid settings fail construction.
No new dependency or secret is required.

All keys share the Redis cluster hash tag `{admission-v1}`. Host keys use a
canonical SHA-256 digest, and each lease has a unique request token. State types,
counter values/TTLs, bounded slot cardinality, member format and expiry scores
are checked before admission. Redis server time owns the 120-second lease score;
expired permits can be recovered, while a late release removes only its own token.
Unknown acknowledgement or a three-second Redis timeout fails closed before
storage work. A lost reservation may retain capacity until its lease expires.

The work budget uses monotonic elapsed checks as well as its timer so delayed
timer delivery cannot authorize later snapshot/publication work. Disconnect or
deadline aborts the shared storage signal; unfinished multipart bodies are closed.
The response may finish before an uncooperative operation, but its local and
distributed permits remain held until the handler actually settles, subject to
lease expiry. Release failure does not falsify a committed success: a throttled
`MEDIA_ADMISSION_RELEASE_FAILED` event records only the work kind, and the lease
can expire. These logical controls do not establish physical provider/failover
capacity; Redis and transport acceptance remain required.

Signing now requires the exact recording byte length from 1 through 10 MiB and
signs both Content-Length and Content-Type. Missing, string, fractional, zero or
oversized sizes fail before inventory/signing. Automatic optional empty-body
checksums are disabled for deferred client PUTs; ordinary data validation remains.
Both mobile API clients send the measured size, retaining the existing target
response, recording UI, upload/finalize sequence and final public-URL handling.
Existing 900-second signed expiry and 24-hour unused voice retention remain.
The signed URL remains reusable until expiry: size binding and daily issuance
limits do not prove provider-side replay/bandwidth controls. Actual R2 signature,
header, CORS and recorder compatibility must be accepted before rollout.

API/mobile rollout must be coordinated because requests without a byte length receive 400. There is no default unbounded signing fallback. Rollback of admission must
be coordinated; do not run mixed versions with different budget namespaces or
restore unbounded signing to hide client incompatibility. No deployment or bucket
policy was changed here.

KYC and voice publication check cancellation at their transaction boundaries.
KYC now uses the existing ten-second database-only retryable transaction helper;
initial queries and query statements have two-second database budgets. Ownership,
current application status, publication/retirement fences and unknown-commit
compensation remain. Tests preserve the old lost-acknowledgement assertions and
move their fault injection to the correct helper.

[Batch 105 evidence](evidence/dev-qa/readiness-batch105-2026-11-23.md) records the
checks and exact remaining gates. Redis acceptance includes 12 new cases in
addition to the previously deferred 45 cases; none were enabled for this work.

## Historical database inventory

Batch 106 extends the existing read-only integrity CLI with `--media`. Build the
backend first, then run `npm --prefix backend/samvad-api run audit:integrity -- --media`
with an explicitly injected `INTEGRITY_AUDIT_MONGODB_URI` for a disposable loopback
snapshot. The existing target guard rejects implicit and remote targets. The
command does not load an environment file, access a bucket, create indexes or
collections, change references, invent retention dates, enqueue deletion, or
authorize repairs. `--referrals` and the existing finding limit remain composable.

The additional ownership checks cover voice issuance, private KYC issuance and KYC
deletion records. The media scan projects only the fields needed from Host profiles,
applications and these three inventory collections. It reports malformed or
cross-account references, historical references without inventory, missing KYC
expiry dates, invalid issuance/expiry evidence, reference/state conflicts, duplicate
keys, held records, invalid completion receipts and queued private uploads without
deletion intents. Under-review documents and pending closed-account voice references
remain protected. The existing 24-hour unused-upload and 30-day reviewed-document
rules are unchanged. Completed receipts are counted and retained; this command
does not select a new metadata-retention policy.

The private report contains record IDs, issue codes, counts and diagnostic scan
checkpoints; it omits account IDs, object keys, URLs, names and identity payloads
from the new media findings. It uses primary reads, simple collation, cursor batches
of 100, two-second server execution budgets and a cooperative 60-second media-work
budget. Reference/key maps are bounded by a maximum of 100,000 scanned records.
Reaching a record/work/output bound or failing a query leaves an explicit incomplete
report, with partial counts and completed checks. Checkpoints describe observed
progress; they are not a resumable or transactionally consistent repair proof.
Large snapshots that exceed these bounds should use the separate resumable media
command below; raising limits or repeatedly accepting partial scans does not complete it.

Exit codes retain the existing CLI contract: 0 for a completed database observation
with no findings, 2 for completed observations with findings, 3 for incomplete work,
and 1 for setup/target failures. `COMPLETE` describes the bounded database scan,
not storage lifecycle readiness. Every media summary explicitly leaves bucket
inventory, origin/bucket verification and deletion/repair authorization false.
Malformed reference arrays are reported for review, not flattened into fabricated
ownership proof. A key's timestamp alone does not enroll a historical object in
cleanup. The scan is observational: concurrent changes require a fresh snapshot
and transactional revalidation before any separately approved repair.

Actual bucket-object inventory and provenance, verified historical review anchors
and guarded expiry repair, held-record disposition, metadata retention and rollout
acceptance remain open. The tool supplies evidence for those steps; it does not
claim that historical orphan objects have been discovered or removed.

## Resumable media database inventory

Batch 108 adds `backend/samvad-api/scripts/audit-media.cjs` for larger approved,
quiescent, disposable local snapshots. Use the pinned Node runtime and build the
backend first. Inject the explicit `INTEGRITY_AUDIT_MONGODB_URI` into the process;
the command does not load `.env` or use normal application database configuration.
The existing disposable-service guard rejects remote and implicit targets.
This command also forces a direct connection to the approved loopback seed.
Conflicting or duplicate `directConnection` options are rejected before connection
or checkpoint creation, preventing automatic replica-member discovery.

```text
node backend/samvad-api/scripts/audit-media.cjs --max-records 10000
node backend/samvad-api/scripts/audit-media.cjs --resume job-<saved-uuid> --max-records 10000
```

This is a separate media observation command. The existing integrity command with
`--media` keeps its small-snapshot contract and remains necessary for the
broader identity checks. Neither command inventories buckets or authorizes repair
or deletion. Existing screens, upload lifetimes and cleanup decisions are unchanged.

The new command keeps its reference/key index, findings and checkpoint in a local
SQLite artifact using the pinned Node standard library. No dependency installation
or product-database writes are involved. The original shared media validation rules
serve both the existing memory index and this disk index. There is no global map
or record cap in the new mode; each invocation processes at most 10,000 work units
by default, configurable from 1 to 100,000. Units include scanned rows and final
untracked-reference/deletion checks, so the final phase also resumes in bounded work.
The global record count can exceed the current invocation's work limit.

The 60-second work budget is cooperative. Database statements retain two-second
server execution budgets, and the CLI uses two connections, five-second selection
and fifteen-second socket timeouts. These do not impose one hard wall-clock deadline
on connection establishment, SQLite/disk operations or final artifact export.
Cursor batches and finding iteration remain bounded; output writes are awaited.

Each invocation holds one local SQLite writer transaction. Reference facts,
findings and progress commit together with WAL and full synchronous persistence.
Failure rolls back that invocation; an interrupted worker resumes from the last
committed invocation. A competing writer fails rather than overwriting progress.
An uncertain commit never returns an invented success: the same job can inspect
its durable revision on retry. A real cursor-close/query/output failure takes
precedence over a normal record/work-budget stop and prevents checkpoint commit.

Resume uses the `_id` index's inclusive lower bound and excludes the saved literal
ID. It does not use a type-bracketed `_id > last` filter that could omit other BSON
ID types. Invalid record identities remain findings; raw BSON cursor values are
kept only in the private checkpoint. The job binds the local database target,
collection names and existing collection UUIDs. A different target or dropped,
recreated or newly appearing collection is refused. In-place document changes
cannot be detected by that binding: use the same approved quiescent snapshot.
Every report remains `OBSERVATIONAL`, not point-in-time proof or repair authority.

Artifacts live under `.tmp-test-services/media-inventories/job-*/`. The SQLite file
contains object keys and raw cursor identities and must stay restricted operational
data. The command requests private directory/file modes, checks workspace ownership
and refuses linked checkpoint files/sidecars. Windows ACLs and deployed filesystem
permissions require operational verification; POSIX mode requests are not an ACL
certificate. Do not publish these files or delete/edit an active checkpoint.

Each invocation writes a separate report directory. Incomplete reports label their
findings `SEGMENT` and distinguish exported rows from the global finding count. A
completed job streams all saved findings as `TOTAL`; a retry re-exports the same
revision without reapplying scan work. Output contains opaque record IDs and issue
codes, not owner IDs, keys, URLs or identity payloads. An export failure leaves an
unfinished manifest; the committed database observation can be exported again.

Exit 0 means completed observations with no findings, 2 completed observations
with findings, 3 committed bounded work with more observation pending, and 1 a
configuration/query/checkpoint/export/shutdown failure. A missing/corrupt checkpoint
or unfinished manifest never proves completion. This command does not replace the
full integrity audit, bucket provenance or required release acceptance.

## Resumable read-only bucket observations

Batch 112 adds `backend/samvad-api/scripts/audit-media-bucket.cjs`. It lists current
objects in one explicitly configured R2 bucket, compares their exact keys with a
completed private database inventory, and writes observations into that job's
local SQLite artifact. It does not write to product collections, fetch object
contents, change storage objects, enroll historical uploads in cleanup or grant
deletion authority. Existing 24-hour unused-voice retention and linked-recording
protection stay in the existing lifecycle owner.

Build the backend with the pinned runtime first. Complete the database inventory
above against an approved disposable loopback snapshot. Through the approved
secret store, inject only the dedicated audit inputs:

- `MEDIA_BUCKET_AUDIT_R2_ACCOUNT_ID`
- `MEDIA_BUCKET_AUDIT_BUCKET_NAME`
- `MEDIA_BUCKET_AUDIT_ACCESS_KEY_ID`
- `MEDIA_BUCKET_AUDIT_SECRET_ACCESS_KEY`

Use credentials restricted to listing the approved bucket. Do not put them in
mobile configuration, arguments, source or chat. The command loads no `.env`,
does not fall back to application/AWS credentials and constructs only the HTTPS
R2 authority from a validated account ID. There is no arbitrary endpoint argument.
No live bucket operation was executed during development.

```text
node backend/samvad-api/scripts/audit-media-bucket.cjs --job job-<completed-database-job-uuid> --max-records 10000
```

Repeat the same command/job to resume committed work. An incomplete database job,
changed source revision, changed account/bucket binding, malformed checkpoint or
linked checkpoint file is refused. `DiskMediaInventory.open` reuses the existing
database artifact's binding and validation without contacting MongoDB. There is
one bucket scan per database job; start a new database inventory job for a fresh
observation rather than rewriting a completed checkpoint. A completed bucket scan
re-exports its saved findings without listing again.

The installed SDK sends `ListObjectsV2` with no prefix/delimiter, URL encoding and
at most 1,000 keys per page. Bucket name, page counts, scope, encoding, object
metadata, byte ordering and advancing continuations are checked. Token history
lives in the private disk index rather than an unbounded memory set. Raw response
bytes are capped at 8 MiB before XML deserialization; each request has a 15-second
deadline, with two SDK attempts inside that deadline. Invocation work is bounded
by 1–100,000 units and a cooperative 60-second budget. An object/reference costs
one unit; an empty listing page also costs a unit. SQLite I/O and shutdown are not
a hard wall-clock latency guarantee. A failure retains the previous committed
page; a retry starts from that checkpoint.

Network reads occur outside write transactions. Each page/reference batch commits
with an immediate local transaction and rechecks the source and bucket revision.
Overlapping work on one owner is refused; a different worker's stale response
cannot overwrite committed progress. Exact matching uses the existing compound
kind/key indexes, object-key uniqueness and indexed reference cursors. A local
file-backed fixture traverses 100,001 objects in eleven segments, with at most
1,000 objects in a page, and streams all 100,001 findings. This is bounded local
volume evidence, not production capacity certification.

Counts distinguish referenced objects, tracked-only objects, the twenty known
avatar catalogue keys, untracked managed-media keys and unclassified objects.
Tracked-only includes keys known to upload/deletion tracking; it does not assert
that a tracked object is still live. A referenced key not observed in the listing
is reported for review. Current-object listing does not inventory removed versions,
delete markers or unfinished multipart uploads.

Manifests include the declared source-binding SHA-256 fingerprint and database
observation time. The fingerprint binds configuration, database identity, progress
and revision; it is not an object-content hash, bucket-generation receipt or proof
of historical origin. `COMPLETE` means continuation exhaustion plus cached-reference
traversal. It remains an observational comparison of different sources, not an
atomic snapshot or proof of current live references. Reports always keep
`storageOriginAndBucketVerified` and `deletionOrRepairAuthorized` false, including
after a successful listing. A source URL's public origin and historical ownership
need separate proof before any separately approved repair or deletion.

Provider page semantics follow the [S3 listing contract](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html)
and [R2 compatibility documentation](https://developers.cloudflare.com/r2/api/s3/api/).
R2 does not support the S3 expected-bucket-owner header; the tool does not pretend
that it verifies an independent account identity.

Raw keys, continuation tokens, ETags and provider dates stay in the private SQLite
artifact. Exported findings contain local object ordinals, opaque reference IDs,
counts and fixed reason codes. Protect that artifact and its sidecars with reviewed
filesystem permissions; requested POSIX modes do not certify Windows ACLs. An export
failure leaves durable observations available for re-export. Reports include the
configured record/work budgets and a bounded-pause reason; complete results have
a null stop reason. Partial reports label
segment findings separately from global counts; only a complete export includes
all saved findings. Exit codes are 0 for complete/clean, 2 complete/with findings,
3 bounded/incomplete and 1 setup/provider/checkpoint/export failure. Provider
failures are not converted into a successful empty listing.

There is no product migration, production index or scheduled worker to activate.
Rollback stops the operator command and preserves its artifacts; the existing
runtime retention owners remain unchanged. Actual approved R2 acceptance, bucket
provenance, legacy-attestation policy, held-record/metadata disposition, deployment
and operational acceptance remain open. See
[batch 112 evidence](evidence/dev-qa/readiness-batch112-2026-11-24.md).

## Verified reviewed-KYC expiry recovery

Batch 107 adds Admin-only preview and confirmed recovery of a missing or null KYC
expiry. It does not add screens, change application decisions or replace existing
retention periods. A new review receipt binds a SHA-256 fingerprint of the owned
immutable object key, consent/submission dates and one review timestamp. That same
timestamp is the audit creation time and the source of the established 30-day
expiry, all within the existing review/audit transaction. No raw key is added to
the review receipt. A fingerprint binds the reference; it is not a hash of document
contents or proof of a provider's historical bytes.

Both consent and application creation must precede submission. Consent may
precede application creation when the first document upload creates a missing
application; recovery does not impose the opposite ordering. Valid current-cycle
reviews require an exact decision, application/owner/reviewer identity and matching
document/consent/submission binding. Earlier proven review cycles do not block the
current cycle. Competing, malformed, future or contradictory anchors stay held.
Old reviews without a document binding are not silently promoted into this proof.
The policy for a separate manual legacy-document attestation is awaiting a user
decision; the implemented path continues to hold such records.

`GET /admin/host-applications/:id/kyc-retention/recovery` previews eligibility and
safe reason codes without writes. A matching
`POST /admin/host-applications/:id/kyc-retention/recover` requires the selected
review ID, document fingerprint, explicit confirmation and a trimmed reason of
1–500 UTF-16 code units. The existing Admin role boundary applies. Requests do not
receive keys, identity payloads or signed URLs. Both paths use private/no-store
responses. The typed Admin client validates identities, eligibility, the 30-day
date relation and write receipts, preserves cancellation/session-switch protection,
and never retries a write automatically. Its methods add no UI controls.

The repair transaction re-reads proof and conditionally sets only a missing/null
expiry on the same application, owner, status, reviewer, key, consent and submission.
It appends a `HOST_KYC_RETENTION_REPAIRED` receipt atomically. Snapshot reads and
majority writes use the existing ten-second retryable-transaction ceiling; the
shared helper's existing defaults remain unchanged for other callers. Database
statements use two-second server execution budgets, primary reads and at most two
candidate audit records. These are not a promise about a whole HTTP request's
wall-clock duration during connection selection or transport failure.

An existing valid expiry is not overwritten. Identical confirmations from the
same Admin and with the same reason replay their committed receipt without another
write, even if normal cleanup has since removed the document reference. That
response confirms the original recorded operation, not a new repair of a replacement.
Different confirmations, malformed receipts and stale uncommitted candidates fail
closed. An unknown commit outcome returns an unconfirmed response; retrying the
same confirmation can recover its durable receipt.

The request never performs storage I/O. A repaired expiry already in the past can
make the existing cleanup worker eligible immediately. Its transaction, inventory,
reference/lease guards and provider-receipt handling remain authoritative. Applying
a repair to actual historical data therefore requires explicit operational approval;
no such application or real provider deletion was performed during development.

Production startup read-verifies the existing `moderation_ban_audit_lookup` index:
ascending `resource`, `action`, `resourceId`, `_id`, non-unique/non-sparse/non-hidden,
without TTL or partial filtering, with English strength-2 collation and no separate
case-level/numeric ordering. Recovery queries use its named hint and collation.
No index or collection is created by this owner. Provision/verify that prerequisite
through the approved rollout and retain all receipts on rollback. Old writers may
continue producing unbound reviews; those remain held and are not inferred safe.

## Verification

[Batch 98 evidence](evidence/dev-qa/readiness-batch98-2026-11-23.md) records the
original failures, final commands, results and source/checkout scope. Tests include
deterministic deadline/stream regressions and loopback HTTP journeys using the
actual installed S3 SDK. The loopback server is a protocol fixture, not live R2
acceptance. Existing UI and provider-device acceptance are separate checks.

[Batch 99 evidence](evidence/dev-qa/readiness-batch99-2026-11-23.md) records the
database cleanup regressions, recovery tests, index query plans and rollout limits.
Its storage boundary is synthetic; database transactions and queries use an owned
loopback MongoDB replica set. No retention repair or deletion touched historical
user data, and no mobile/Admin visual design or public API contract changed.
