# Versioned platform controls

Status, 2026-12-05: backend admission and mobile enforcement are implemented with focused local checks. Combined browser/native acceptance remains a separate gate; this does not certify a release.

The live mobile root now consumes `/api/v1/auth/app-config` at startup, on foreground and incoming links, on route changes and at 30-second foreground intervals. It keeps a validated policy only in memory, expires it within 60 seconds from request start, refuses revision rollback, aborts superseded work and shows a controlled retry screen on failure. Session restoration and the mounted call route are preserved. Required updates use validated official store links; authenticated security/recovery and already accepted call controls remain available. Known mandatory updates also block sign-in. Mock-only preview behavior remains separate.

Native version/build come from `expo-application` (`~57.0.2`, matched to installed Expo 57's bundled native-module list), never an over-the-air config fallback. Missing native identity fails closed. Web uses its bundled app version and does not invent a native build. See the [Expo Application reference](https://docs.expo.dev/versions/latest/sdk/application/). New native binaries must include the dependency; no Android/iOS build or store publication was performed here.

A global backend interceptor runs after route authentication/authorization, before admission-marked handlers and uploads. Each admission reads the latest committed validated policy with the existing bounded indexed lookup; no client flag or policy cache authorizes work. Missing/invalid/unavailable policy returns 503. Maintenance blocks new/accepted calls, video requests/acceptances, recharge orders, withdrawals, onboarding/profile submissions and their new uploads/verification requests. Remote flags also gate video upgrades and new referral code/attribution admission. Strict video declines, existing media/reconnect/end/settlement, provider callbacks, payment/payout recovery, account security, safety/support and Admin operations remain available. An operation admitted before publication can finish; publication does not roll back an already admitted operation.

Mobile flags are intersected with installed capabilities. Disabled video requests/acceptances are unavailable while current voice/video calls can finish; permission completion rechecks the flag. Referral deep links/routes are blocked when the feature is unavailable. Analytics remains subject to the local and remote switch; this does not introduce a new analytics provider.

The existing versioned publication/history/restoration and 15-second, no-store, validated bootstrap API contracts remain in place. No initial policy, store listing or environment-specific minimum was fabricated.

## Implementation scope

- Persist immutable policy revisions with minimum app versions, platform build
  thresholds/blocked builds, official store links, maintenance state and the
  existing named feature flags. Keep public decisions separate from staff/audit
  metadata. Return a controlled error when no policy has been published; no fake
  live policy or remote data is created by this task.
- Preserve `/auth/app-config` and its existing maintenance/update shape while
  adding revision, server time and feature data. Validate platform, stable app
  version and optional native build. The browser preview does not use native store
  update rules. Native build identity comes from the installed application.
- Give Admins read access and Super Admins publication/restoration controls. Require
  an expected current revision, a reason and an idempotency key. Publication and
  audit share one Mongo transaction. Lost responses replay the same publication;
  stale edits conflict rather than overwrite newer policy. Restore publishes a new
  revision instead of deleting or rewriting history.
- Connect startup and retry/update screens using existing components and styling.
  Handle configuration outage, cancellation and stale responses explicitly.
  Remote flags cannot enable a feature absent/disabled in the installed app.
- Preserve session restoration, private account isolation, financial recovery and
  call settlement. The approved behavior lets existing calls finish while refusing new admission.
- Add API/DB authorization, concurrency, rollback and response-loss tests, mobile
  API/startup/navigation tests, Admin client/rendered/browser coverage, and exact
  check/evidence records. Redis/provider/native acceptance stays a separate gate.

## Validation and rollout

Stable app versions use three bounded numeric components. Android build codes are
positive integers capped at 2,100,000,000. iOS builds support one to three numeric
components, comparing omitted components as zero. Sources:
[Android versioning](https://developer.android.com/studio/publish/versioning),
[Apple build version](https://developer.apple.com/documentation/BundleResources/Information-Property-List/CFBundleVersion).

Enforced native updates require an official Google Play or Apple App Store listing
URL. Redirects, credentials, fragments and other domains are rejected. These checks
do not prove that a listing exists; store publication remains an external gate.

Before rolling out the connected client, a Super Admin must explicitly publish
the initial policy for that environment. Local tests publish only synthetic data
to owned loopback collections. This task does not provision production records,
deploy, change pricing/forfeiture, or invent legal/support content. Legal links and
approved legal versioning remain M06 work; referral business accounting remains
M20 work. Both stay in scope for final product completion.

## API and database contract

- `GET /api/v1/auth/app-config?platform=android|ios|web&version=0.1.0&build=1`
  is public, validates input and returns no-store data. `build` is optional;
  when enforcement includes native build restrictions, omitting it requires an
  update. The response contains `revision`, `serverTimeIso`, `maintenance`,
  `featureFlags` and `update`. Store destinations are validated for their platform.
  Missing or invalid stored configuration returns 503 instead of invented values.
- `GET /api/v1/admin/platform-policy` returns `{current: null}` before the first
  publication, otherwise the revision, validity, data and staff publication
  metadata. Invalid stored policy data remains visible as `valid: false` and
  `data: null` so a Super Admin can publish a valid replacement.
- `GET /api/v1/admin/platform-policy/history?before=21` returns at most 20
  descending revisions and a decimal-string `nextCursor`. It uses the unique
  revision index and bounded query time; it does not scan a user collection.
- `POST /api/v1/admin/platform-policy` requires `expectedRevision`, UUID v4
  `requestKey`, a nonblank reason of 3–500 characters and complete policy data.
  All three feature booleans and both release configurations are explicit.
- `POST /api/v1/admin/platform-policy/:revision/restore` requires the same write
  controls except data. It copies validated historical data into a new revision.
  Only currently active Super Admins can publish/restore. Other current Admin
  roles can read. Mobile identities and revoked staff sessions cannot access it.
- Each immutable `PlatformPolicyRevision` stores the canonical data, author,
  publication time, reason, optional restoration source and a hidden request
  digest. Unique revision/request-key indexes prevent concurrent duplicate
  publications. `AuditLog` writes share the Mongo transaction. Concurrent stale
  edits return 409; unchanged retries return the original publication plus the
  actual current revision. No history is overwritten or deleted.

No runtime environment secret is added. Feature names match existing runtime
flags; the live mobile boundary now applies them. Analytics collection
and referral financial accounting are separate modules, not implemented by these
booleans. Valid store URL syntax does not confirm store availability.

## Transactional publisher session authority

Batch 185 connects publication and restoration to the existing Admin authority
fence. The server-derived principal must include its persisted session ID;
clients do not send an additional field. The transaction requires a currently
active scalar Super Admin role and one owned scalar unexpired Admin session.
Both records are conditionally written before reading a publication receipt or
creating a revision, using the same unchanged helper as financial operations.
This serializes concurrent revocation with the mutation. If revocation wins,
the transaction retries or refuses the mutation without a policy/audit write.
Signing out does not undo an already committed publication.

Authority writes, the revision and its audit share the existing transaction.
An audit failure rolls back both authority versions as well as publication.
The helper retains five-second database execution budgets and the existing
transaction runner retains its ten-second retry budget. These are execution
budgets, not an end-to-end request deadline or representative capacity result.
The existing global database module already registers the Admin session model;
no collection, index, package, public DTO or permission is added.

Revoked/expired/foreign sessions, malformed authority after JWT authentication,
revoked receipt replay and a revocation after the transaction snapshot begins
are verified with actual owned MongoDB and HTTP/JWT. A valid replacement session
for the same Admin may replay its existing publication intent; session IDs do
not change receipt ownership or request hashing. The original policy error
response, immutable history, idempotency and restoration rules remain. Existing
financial helper code, mobile/Admin UI and maintenance/feature behavior remain
unchanged. See [batch 185 evidence](evidence/dev-qa/readiness-batch185-2026-11-26.md).

## Saved publication integrity and production indexes

Current, history, public bootstrap, restoration and publication validate saved
publication metadata. The publisher must be a scalar BSON ObjectId; the reason
must satisfy the existing 3–500 character rule; a non-null restoration source
must be a positive safe revision strictly older than the resulting revision.
Missing optional restoration metadata still means null. Invalid metadata returns
a controlled 503 instead of success or an unchecked serialization error. Source
records are not repaired or silently skipped.

Lost-response replay requires one exact scalar request key, the existing actor
and request hash checks, and a saved revision, reason, restoration source and
canonical policy body matching the request. An altered receipt fails without a
new revision, audit or committed administrator-version update. Restoration also
checks historical metadata even when the current policy is valid.

Invalid policy content with valid metadata remains visible to Admin as
`valid: false` and `data: null`; staff can still publish a valid replacement.
This correction does not invent a repair for missing authorship or change any
maintenance, version, feature, financial or account rule.

In production, requests verify the existing unique indexes instead of creating
them. The metadata read is bounded to five seconds and shared by overlapping
requests in one service instance. Successful verification is retained for that
instance; failed verification can retry after approved provisioning. Current,
history, bootstrap, publication and restoration fail safely if the required
indexes are missing or incompatible. Development/test publication retains the
existing index-creation behavior.

Before enabling production policy traffic, separately review and provision full
visible unique indexes on `{revision: 1}` and `{requestKey: 1}`. They must use
simple binary collation, cover the entire collection, and have no sparse,
partial or expiry behavior. The schema's canonical names are
`platform_policy_revision_unique` and `platform_policy_request_unique`;
equivalent complete indexes can have different names. Production already
disables Mongoose automatic index creation. The request path never substitutes
for deployment/index administration.

Inventory existing definitions, duplicates and malformed metadata before an
approved rollout. Do not delete history or invent publisher/reason evidence to
make validation or an index build pass. Keep required indexes while writers run;
rollback must preserve policy and audit records. No production index or record
is created, migrated or repaired by this implementation work.

## Remaining integration and acceptance

Batch 186 repairs the standalone compiled Admin fixture's missing session-model
constructor argument after batch 185. The new portable-runner mode
`--admin-browser-smoke` performs real bcrypt login and persisted JWT/HTTP policy
publication, committed-response loss/replay, restoration, bootstrap and logout
checks, then closes its owned servers and Mongo process. A default root QA test
checks required constructor arguments across this JavaScript/TypeScript boundary.
The existing financial smoke checks remain. This is connected API/fixture
acceptance, not a rendered browser or native-device journey. See
[batch 186 evidence](evidence/dev-qa/readiness-batch186-2026-11-26.md).

1. Resolve the pending decision about maintenance during an already active call.
   Keep settlement, provider callbacks, session revocation and recovery available;
   do not introduce interruption or admission semantics without that answer.
2. Obtain approval for the SDK-compatible `expo-application` dependency. It is not
   currently declared by mobile. Read installed native version/build identity
   rather than trusting an OTA manifest for native update admission.
3. Connect the active mobile Bootstrap, maintenance and update screens, foreground
   refresh, route/deep-link guards and local-capability-aware feature availability.
   Preserve existing components/design, cancellation and account restoration.
4. Connect authoritative backend admission for the agreed maintenance scope and
   remote feature switches; hiding a mobile button is insufficient enforcement.
5. Complete Admin browser publication, lost-response retry, stale edits,
   restoration and read-only role acceptance. This run reached the empty form but
   browser confirmation control timed out; zero fixture policies were published.
   The API/transaction and Admin client tests are distinct passing evidence.
6. Publish a deliberate environment policy before releasing the connected mobile
   client; verify actual official store links and native behavior. Do not create
   production policy through a test fixture or silently auto-seed it.

See [batch 164 evidence](evidence/dev-qa/readiness-batch164-2026-11-25.md) for the
current backend foundation checks and exact limits. The earlier
[batch 22 evidence](evidence/dev-qa/readiness-batch22-2026-11-21.md) records initial
Admin publication/browser observations; it does not prove the pending mobile or
production acceptance work.
