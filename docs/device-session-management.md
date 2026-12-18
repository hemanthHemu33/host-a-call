# Caller and Host device sessions

Status: backend policy, Caller/Host controls, proof replay protection and global
sign-out handling are integrated. The module is **not release ready** until its
native/provider, Redis, security and capacity acceptance gates are verified.

## Approved behavior

The user approved these decisions on 2026-11-20:

- Add “Devices and sessions” for Caller and Host using the existing Settings
  menu/list design. Preserve other screens, styling and navigation behavior.
- Only the newest successful mobile sign-in remains authorized. A new device
  replaces the prior sign-in; this is not a multi-device account policy.
- Signing out ends an affected active call and settles usage through the recorded
  sign-out cutoff. It does not delete the account or forfeit its balance.
- Admin authentication remains independent; mobile logout-all cannot revoke
  Admin sessions. Existing account closure/forfeiture rules are unchanged.

With this policy the active session list contains at most one record. The UI must
explain this rather than invent other devices. Device labels/platform are
informational client metadata, not proof of trust, location or device ownership.
Show “Unknown device” when no label was recorded. Show last **recorded** activity,
not an assertion that every API request updates it.

## Backend implementation

`MobileSessionsService` owns replacement, registration credential reissue,
metadata sync, listing and revocation. Replacement uses the existing bounded
retryable MongoDB transaction. It touches the User row to serialize competing
sign-ins, sets its current session anchor, deletes prior mobile sessions, inserts
the new hashed-refresh session and marks affected calls ENDING atomically.
Only a successful transaction changes the authorized sign-in.

JWT authentication and refresh both resolve the current unexpired session. For
pre-policy users without an anchor, the newest unexpired database record is the
only accepted legacy session. A logout stores a revoked anchor that matches no session, so
an older row cannot become authorized merely because a newer row disappeared.
Profile registration reissues credentials on the already authenticated session;
it retains device metadata and the original absolute expiry and does not create
another sign-in or terminate its own call. Refresh-token replay protection stays.

Session metadata adds a bounded device label, platform, SHA-256 installation hash
and last recorded activity time. Raw fingerprints and refresh hashes are never
part of the list response. The installation hash is pseudonymous, not anonymous.
The existing expiry TTL remains; a `{ userId: 1, _id: -1 }` index without uniqueness supports
the bounded legacy-current lookup. No production migration or data cleanup ran.

### Stored mobile authority integrity

Batch 188 verifies raw stored authority before restoring or renewing a session.
JWT and refresh account reads select only `_id`, `role`, `status`, `phoneNumber`
and `mobileSessionId`, read primary with five-second execution budgets and use
lean results. A missing status cannot become `ACTIVE` through a schema default;
stored arrays, objects or numbers cannot become valid identity/session values
through hydration casts. Access and refresh require the existing active mobile
role and a nonempty scalar phone string. Read failures propagate as failures;
they are not converted into an invented invalid-session result.

The verified phone exchange also reads the existing account without hydration.
Its stored phone must equal the provider-verified input, with active status and
a supported mobile role, before replacing sessions or ending calls. A genuinely
new account still uses normal validated schema creation inside the transaction.
The existing short-lived proof placeholder may precede a rejected exchange;
failed authority does not issue credentials or commit User/session/call changes.
Consent and token callbacks use the account fields they actually consume, without
requiring document methods or changing consent contents.

The shared current-session lookup treats only missing/null anchors as legacy.
An explicit anchor must be a nonblank scalar string of at most 128 characters.
Malformed anchors cannot reactivate an older session. Device/account operations
and Host call admission preserve raw account values before that check. Existing
current-session ownership/expiry validation, newest-device policy, transactional
revocation and call cutoffs remain. Valid Caller-to-Host onboarding sessions use
the current stored role even while their existing signed claims still say Caller.

The focused owned-Mongo/real-HTTP suite verifies both Caller and Host access and
refresh denial, unchanged malformed records/session hashes, valid missing/null
legacy anchors, onboarding role transitions, verified-phone refusal, session
listing and Host call admission. See
[batch 188 evidence](evidence/dev-qa/readiness-batch188-2026-11-26.md) for exact
results and rework. No UI, route, schema, index or financial policy changes occur.
Malformed historical records require authorized review; this fix neither
backfills authority nor repairs data automatically.

| API under `/api/v1`                | Contract                                                                                                    |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `GET /auth/sessions`               | Own current session only: ID, current flag, label, platform, created/last-recorded times; no-store          |
| `DELETE /auth/sessions/:sessionId` | Owned UUID v4; foreign IDs return 404; current access revoked atomically                                    |
| `POST /auth/logout-all`            | Revokes the current account's mobile authorization; Admin role denied                                       |
| `POST /auth/logout`                | Uses the same mobile revocation/call-cutoff path; existing Admin logout path remains                        |
| `POST /auth/device`                | Validates optional label/platform and synchronizes metadata for the current session                         |
| `POST /auth/otp/verify`            | Accepts label/platform, installation fingerprint and optional integer `exchangeAttempt` (1–1000, default 1) |

Revocation responses include `callSettlementPending`; success means authorization
was revoked, not that a delayed financial recovery has already finished. The
existing five-second ENDING recovery owns settlement and terminal effects, with
its normal retry behavior. Calls retain their unique participant reservations
until settled, preventing another call from spending the same funds. The shared
`callEndRequest` helper preserves any earlier funding/reconnect cutoff. Settlement
does not charge for recovery delay. Provider media disconnection and live timing
still require native acceptance; database revocation is not an instantaneous
provider-side media ban.

## Verification so far

Owned-Mongo tests cover concurrent replacement, safe projection,
legacy lookup, role/ownership/UUID checks, JWT and refresh rejection, transaction
rollback, stale device updates, onboarding reissue, and exact-once Caller/Host
settlement after five minutes of simulated recovery delay. Redis guards and
external Firebase/media delivery are explicit test boundaries, not provider
acceptance. See [batch 21 evidence](evidence/dev-qa/readiness-batch21-2026-11-20.md)
for the current commands, results and limitations; batch 20 is historical.

## Phone proof and exchange recovery

The provider checks Google verification, project/issuer, phone provider, subject
and phone binding, expiry, issuance time and original authentication time. A
refreshed token cannot substitute a recent `iat` for an old `auth_time`; see the
[Firebase token reference](https://firebase.google.com/docs/reference/admin/node/firebase-admin.auth.decodedidtoken).
Phone proof must be no older than 900 seconds and cannot be future dated.

`PhoneAuthProof` is a short-lived MongoDB record keyed by a SHA-256 digest of the
verified E.164 phone identity. It is pseudonymous and can be enumerated; it is not
an authentication secret or anonymization. Only the Google-verified phone may
select that key. This key also lets sign-out and both account-closure transactions
record a barrier for legacy sessions without provider metadata. The barrier
survives account anonymization/recreation and expires after the entire permitted
proof window. No raw Firebase token or new secret is stored.

Consuming proof, creating a provisional User, replacing the session and ending
affected calls share one retryable transaction. A failed write does not consume
proof or leave an orphan User. An expiring unconsumed placeholder serializes
first-time concurrent exchanges; it grants no authorization.

Retrying the same proof requires the still-current session and matching recorded
installation digest. A greater `exchangeAttempt` rotates credentials on that same
session without extending expiry or ending its call again. A delayed/lower attempt
returns 409 `OTP_EXCHANGE_REPLAY` and changes no credentials. The client increments
attempts before asynchronous work, rejects older responses and resets the counter
only after a new OTP send succeeds. Network failures are not retried silently.

Old, revoked, differently installed or superseded proof returns 401
`OTP_PROOF_EXPIRED`. The existing OTP screen tells the user to request a new code;
there is no automatic SMS or alternate flow. Firebase times have second precision:
another installation cannot use an indistinguishable same-second authentication
to take over. Server clocks must be synchronized.

## Mobile controls and invalidation

Both Settings menus open a role-owned route using the existing layout, cards,
buttons, dialogs and haptics. One server-recorded current device is shown. API
payloads and UUID targets are validated; reads use no-store, cancellation and a
15-second deadline. Sign-out requires confirmation and is protected against
duplicate submission and a confirmation from an older local session version.
Failures offer an explicit server refresh; they do not fabricate device rows or
claim an uncertain network response completed sign-out.

Terminal refresh rejection or a rejected refreshed access token invalidates only
its owning local credential version. The root clears the account snapshot and
returns to existing sign-in; existing account-query isolation and signaling cleanup
clear cached private data, disconnect media and reset call state. Offline, timeout
and server failures retain retryable credentials. A stale response cannot clear a
new login. Installation ID creation is shared across concurrent calls and can retry
after storage failure.

## Call admission ordering

Creating a call locks the current Caller and an active Host session through User
writes in the same transaction as the ringing record. Acceptance checks and locks
the current Host sign-in in its transaction. A request authenticated before
revocation cannot create/accept a call after its sign-in is revoked. A call
committed first is visible to revocation and staged for settlement. A signed-out
Host cannot receive a new call merely because cached presence still says ONLINE.
Redis presence and native media remain independent boundaries requiring acceptance.

## Remaining gates

- Run the signed-in two-device journey with real sandbox Firebase and Agora,
  including app background/termination, media termination, reconnect, lost response
  and account switching. Capture device evidence. Automated UI tests and a web
  export do not establish this acceptance.
- Run deferred real-Redis admission/signaling tests; do not count skipped cases as passes.
- Complete cross-instance presence, security/dependency, capacity and release gates
  tracked in the 22-module plan. No release or production migration was performed.

No Admin UI or financial-policy change was introduced for these self-service controls.
