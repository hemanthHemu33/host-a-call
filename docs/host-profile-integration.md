# Host and Caller profile integration

Updated 24 November 2026. M08 remains in progress; local backend verification is
separate from mobile/native acceptance and release readiness.

## Current payout metadata ownership and account lifecycle

Batch 120 closes the confirmed remaining metadata ownership/session boundary.
The existing Host routes pass their verified JWT session ID to
`HostPayoutMethodsService` inside the existing Host module. Reads validate the
current account/session/role and its unique scalar-owned profile in one snapshot.
Writes fence the account, recheck approval and target that exact profile in a
snapshot/majority transaction. Responses use the in-transaction record; an
unrelated later profile lookup cannot change the response context.

The shared `OwnedProfileReader` preserves Auth's existing owner/index checks,
canonical ObjectId/string support, two-row bound, simple collation and cache/error
behavior. Auth retains its DOB projection and response mappers. The session owner
lookup now validates the returned ACTIVE status and Caller/Host role as well as
its query: MongoDB equality can match a malformed array-valued status.

The 119 bank retry, masked-storage, pending verification and client lifecycle
rules remain. Majority acknowledgement now belongs to transaction commit, with
the existing ten-second transaction deadline; operations request five-second
statement limits. The four update payloads/pipelines and public response mapper
are retained. No UI, URL, DTO, schema, monetary or forfeiture change is required.

Current relevant verification passes 673 cases across fifteen backend suites,
including 34 new real HTTP/JWT/Mongo cases and all 639 previous selected statuses.
Full types, scoped lint and Nest build pass. See
[batch 120 evidence](evidence/dev-qa/readiness-batch120-2026-11-24.md) for original
failures, rollback/index/closure coverage and exact limits. This is not a new
full-backend or native run. M08's known ownership/lifecycle engineering is
integrated; actual device/provider/capacity and controlled data/index/writer
rollout gates remain. No corrupt record is repaired automatically.

## Current Host payout actions and avatar responses

Batch 119 applies the existing avatar-only selection rule to dashboard,
leaderboard and the current Host outside the top five, without rewriting stored
profiles. Valid selections remain; legacy or unsupported values use the existing
catalog default. Both service/model database regressions and response unit tests
cover these paths.

Host Profile and Add Bank now bind reads, mutation tasks, draft state and delayed
confirmation callbacks to the fixed form owner/session generation. The existing
screens, visual text/properties, styling and navigation remain. Caller accounts
do not start Host payout reads. Cancellation, blur or account replacement prevents
stale requests/callbacks; an already committed server change is not rolled back.
The six remaining payout request helpers forward cancellation and no-store.

Bank save acknowledgement retains only the saved ID and draft version. A failed
primary-selection retry resumes that step, rather than submitting another bank.
If the acknowledged draft is edited, the existing error banner directs the Host
back to Profile. Bank-save responses require their existing UUID ID; loading or
failed account reads cannot be treated as an empty list. Raw bank inputs are
scrubbed from settled mutation variables and account-replaced forms.

Backend bank-create retries use the existing full account fingerprint and atomic
approved-owner/two-slot condition. An exact saved match returns its same ID;
different labels conflict, and ambiguous legacy matches require review. Healthy
verification/primary evidence is preserved. No raw number is persisted, no provider
is called by this save and no legacy row is silently merged or repaired. See
[the payout contract](host-payout-integration.md) for provider requirements.

Full mobile verification passes 991 cases /117 files. The backend result and
remaining boundaries are recorded in
[batch 119 evidence](evidence/dev-qa/readiness-batch119-2026-11-24.md). M08 remains
in progress: batch 120 addresses the metadata owner/session/index boundary, while
native/provider/capacity and controlled rollout/data acceptance remain separate
gates. Financial/forfeiture rules and approved
24-hour unlinked-voice retention are unchanged.

## Current avatar delivery integrity

Batch 118 validates a catalog response against the SHA-256 digest of its exact
approved PNG before the shared storage promise can resolve or be cached. The
twenty v1 digests match the existing backend seed files and mobile PNGs byte for
byte; none of those forty files changed. Runtime delivery reads R2 through the
existing SDK and needs no local image files. Verification runs on cold cache
reads, preserving the existing single-flight cache, 2 MiB limit and fifteen-second
storage deadline. Unapproved bytes cause a safe 503 and cache eviction, allowing
a corrected object to be retrieved on a later request.

The public route sets private no-store headers before work. Only a successful
verified response receives its existing public image-cache policy. Missing
objects/invalid IDs remain 404; unknown provider failures become a safe 503 rather
than an unexpected 500. Existing cancellation/deadline reasons remain intact.
The URI parser already rejected the tested invalid final separators and was not
changed. No screen, URI choice, API payload, avatar image or financial rule changed.

The final full backend run passes 4,444 cases across 152 suites, zero failures;
57 Redis cases remain deferred. The 35 new cases comprise 31 real HTTP/controller
and installed-S3-loopback cases plus four URI-validation cases. Tests verify every
approved image, successful cache reuse, invalid byte rejection, recovery, safe
provider failure, error cache policy and parameter rejection before storage I/O.
See [batch 118 evidence](evidence/dev-qa/readiness-batch118-2026-11-24.md).

The v1 catalog is immutable. Future image changes require a reviewed catalog
version/manifest/client/provisioning rollout; replacing a v1 object with other
bytes now fails explicitly. This checkout did not seed or overwrite any bucket,
change deployed instances or purge CDN/device caches. Actual R2/native/capacity
acceptance and controlled rollout remain. Batch 119 addresses dashboard/leaderboard avatar output
consistency and payout-action lifecycles as described above; batch 120 adds
metadata ownership/session enforcement. External and controlled rollout gates
still prevent M08 certification.

## Current mobile profile session lifecycle

Batch 117 fixes reproduced Caller name/avatar and primary-language draft reuse,
Host draft reuse after switching away and signing in again, and late save
callbacks that could navigate or invalidate a replacement account. The three
existing editors retain their elements, text, styling and navigation destinations.
An account/role-bound wrapper resets form state when identity changes. Its session
generation stays fixed through local typing and parent redraws, so an old form
cannot adopt newly stored credentials during a sign-in handoff.

Profile reads and the edited screens' profile, UPI and primary-bank writes use the
existing refresh mechanism with an explicit account/session binding, forwarded
abort signal and fifteen-second request deadline. The deadline settles the caller
even if a transport ignores abort. Blur/unmount cancels the active editor task;
duplicate taps cannot acquire a second task. Save callbacks recheck ownership
after awaited invalidation before navigation. Requests do not retry ordinary
failures automatically; the existing single unauthorized-token refresh remains.
The four write helpers request no-store data and accept optional abort signals
without changing endpoints or payloads.

Host public-profile and UPI saves remain two separate server operations. If the
profile commits and UPI fails, the existing partial-success message and draft
remain for explicit retry. Cancellation or account replacement suppresses stale
effects; it does not roll back an already committed server write. Primary-bank
selection uses the same editor task guard. Bank removal, verification and
withdrawal workflows are unchanged and remain governed by the payout module.

The Caller response parser now retains the actual optional/null server DOB and
maps it to the existing read-only date field. Invalid stored DOB or unsupported
stored languages cause a load error rather than silent data loss. A missing
primary language stays unselected until the Caller chooses an existing tile;
the application no longer invents English as a stored preference. The tile set,
ordering, preserved secondary languages and immutable DOB behavior remain.

The full mobile suite passes 966 cases across 117 files, with 38 new cases and
all 928 previous case statuses retained. Focused coverage includes actual rendered
editors, real query/parser/session helpers and synthetic transport boundaries;
it is not native/provider acceptance or a line-coverage measurement. See
[batch 117 evidence](evidence/dev-qa/readiness-batch117-2026-11-24.md) for commands,
reproductions, preservation checks and remaining gates. Backend/Admin source and
financial/forfeiture rules are unchanged in this batch. The current backend exists
in `backend/samvad-api`; its most recent complete runtime evidence remains batch
116, rather than a new backend test run here.

## Current profile integrity and lifecycle

The existing `GET /auth/me` and `PATCH /auth/me` contract, avatar selection,
screens and immediately published approved Host edits are retained. The PATCH
controller supplies the verified JWT session ID internally; no new mobile field
or endpoint is required. Both successful routes return private, no-store data.

Profile reads use a consistent transaction snapshot for the active account and
its profile. Each owner lookup uses the full `userId_1` index, simple collation,
a five-second statement limit and at most two records. A unique owned record may
use the supported BSON ObjectId or canonical hexadecimal-string representation.
Malformed owners, malformed primary IDs and ambiguous records return a controlled
503; they are not presented as an incomplete registration or repaired silently.

Caller and Host updates revalidate the current role/session and fence the User
inside a snapshot-read, majority-write transaction. The update targets the exact
owned profile ID and excludes array owners; Host approval is rechecked. Host
catalog options and public edits still commit together. The unchanged response
mapper reads the committed-in-transaction profile, and persistence/read failure
rolls the whole operation back. Overlapping closure, suspension, role change or
sign-out cannot commit a late profile edit. A coherent earlier read snapshot may
finish while closure commits; it does not combine an old account with scrubbed
profile fields. Existing forfeiture, payout and deletion workflows are unchanged.

For each Caller/Host profile collection, deployment must preserve the existing
visible, full, non-sparse, non-partial, unique `userId_1` index on `{ userId: 1 }`
with simple collation. Request code verifies metadata and uses that named index;
it never creates or repairs it. Metadata readiness is cached per model and reset
on query errors. Reviewed definition changes require a coordinated instance
restart; do not replace approved indexes underneath running instances. Loss of
the index fails closed, and an explicitly reviewed restoration allows recovery.
No deployed DDL or historical record repair was performed.

The current owned HTTP/JWT/Mongo suite adds 38 cases for healthy legacy IDs,
ownership corruption/ambiguity, lifecycle overlap, rollback, input rejection and
index loss/definitions/restoration. The final complete backend passes 4,409 cases
with zero failures; 57 Redis cases remain deferred. Full types, scoped lint and
the Nest build pass. See
[batch 116 evidence](evidence/dev-qa/readiness-batch116-2026-11-24.md) for commands,
failed reproductions, preservation checks and remaining gates. Indexed bounded
queries are not a production throughput or capacity certification.

Batch 116 did not change mobile/Admin source or rerun their tests. Batch 117 above
addresses the mobile draft/save-session findings. Native/avatar acceptance,
controlled index/data rollout and capacity validation remain open.
Payout verification/withdrawals are governed by the
[current payout integration](host-payout-integration.md); the following dated
integration snapshot is historical, rather than a current payout certification.

## Earlier integration snapshot — 13 November 2026

## Behavior

- The original Host Profile and Edit Profile layouts are active again. The existing Caller Profile and Edit Profile layouts remain in place. Both use signed-in account data in live mode.
- Hosts and Callers choose from the same 20 fixed avatars used in onboarding. The selected catalog URI is saved on the account profile. Custom profile photos and their upload endpoint are removed. Existing legacy photo URLs read back as the role's first catalog avatar.
- The avatar PNGs are stored in the configured R2 bucket under `avatars/v1/{female|male}/{01..10}.png`. `GET /api/v1/avatars/:gender/:id` serves these fixed files with cache headers. The app resolves catalog URIs through this API in live mode and uses bundled assets in mock mode.
- The restored Host editor saves name, avatar, languages, city, and UPI. It preserves additional stored languages, bio, and topics when saving. The backend can publish approved Host bio and topic edits immediately through its profile API. Callers can edit name, avatar, and primary language without losing other saved languages. The server derives account ownership and role from the JWT.
- Host Profile reads actual approval status, level, joined date, call rates, city, payout methods, and the Host's recent safety reports. Missing values are shown as missing, not filled with sample content.
- Hosts can save up to two bank methods and one UPI ID as **pending verification**. Bank methods retain only the last four digits and a keyed fingerprint of the full number; the full number is never returned or logged by these routes. Pending methods cannot receive withdrawals. The Host re-enters the full number for RazorpayX verification.

## API contract

| Route                                                    | Auth               | Purpose                                                                                                                           |
| -------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/avatars/:gender/:id`                        | Public             | Read one fixed avatar PNG. Unknown IDs return 404.                                                                                |
| `GET /api/v1/auth/me`                                    | Caller or Host JWT | Read the current account profile, including its catalog avatar.                                                                   |
| `PATCH /api/v1/auth/me`                                  | Caller or Host JWT | Update allowed profile fields. Host public edits require approved status. Cross-role and wrong-gender avatar fields are rejected. |
| `GET /api/v1/hosts/profile/payout-methods`               | Host JWT           | Read the current Host's masked pending methods. Private, no-store.                                                                |
| `POST /api/v1/hosts/profile/payout-methods`              | Approved Host JWT  | Save one pending bank method, capped at two with an atomic database condition. Returns `createdBankId`.                           |
| `PATCH /api/v1/hosts/profile/payout-methods/:id/primary` | Approved Host JWT  | Select one primary pending bank belonging to the current Host.                                                                    |
| `DELETE /api/v1/hosts/profile/payout-methods/:id`        | Approved Host JWT  | Remove an unverified bank method.                                                                                                 |
| `PATCH /api/v1/hosts/profile/upi`                        | Approved Host JWT  | Save or clear a pending UPI ID.                                                                                                   |
| `GET /api/v1/safety/reports`                             | Host JWT           | Paginated recent reports used on Host Profile.                                                                                    |

Verified saved methods are linked to the RazorpayX payout processor. See [Host payout integration](host-payout-integration.md) for verification and withdrawal requirements.

## Catalog provisioning

`backend/samvad-api/assets/avatars/` contains the 20 approved PNGs. From the backend directory, `npm run seed:avatars` seeds only missing keys. It requires `QA_AVATAR_SANDBOX_APPROVED=1` for the approved sandbox and refuses production without the additional explicit production confirmation flag. Production catalog provisioning and deployment remain separate approval steps.

## Verification on 13 November 2026

- Backend build and mobile TypeScript typecheck passed after the profile and payout changes.
- Approved sandbox R2 seed created 20 of 20 fixed avatars. HTTP GET returned 20 valid PNGs; an unknown ID returned 404.
- Authenticated sandbox smoke, using disposable Host and Caller accounts, passed 13 checks: account separation, both avatar edits and restoration, wrong-gender rejection, Host payout read and Caller denial, pending UPI, masked pending bank and single primary selection, report history, Caller discovery visibility, and retired photo route returning 404. The smoke left one pending test bank on the disposable Host because there is no delete endpoint.
- Backend Jest: 35 suites and 322 tests passed; 5 suites and 67 tests were skipped by their existing configuration. Mobile Vitest: 62 files and 249 tests passed. Backend build, mobile typecheck, and mobile lint passed.
- Android debug build succeeded. On a signed-in disposable Host, the restored Profile and Edit screens rendered, changing the avatar saved to the API and appeared on Profile, and saving returned to Profile. The stored pending bank and reports empty state rendered without sample values. Screenshots: [Profile after save](evidence/host-profile/host-profile-saved.png), [Edit profile](evidence/host-profile/host-profile-edit-current.png), [bank and reports](evidence/host-profile/host-profile-lower.png).
- Android `ReactNativeJS:E` logcat contained no errors during this journey. The Caller edit screen was covered by API tests and authenticated sandbox smoke, but was not visually exercised on this emulator run.

## Remaining operational dependency

RazorpayX account validation is unavailable in test mode. Production R2 catalog seeding and deployment have not been performed. Historic custom-photo objects may still exist in storage; the app and API no longer serve them as profile images, and any storage cleanup needs a separately approved data-retention action.
