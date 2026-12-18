# Live voice calling integration

## Payout integrity and private call responses (2026-11-24)

Batch 136 completes the scoped M14 credential/profile engineering review.
Payout lookup accepts actual configured rules and preserves the Starter fallback.
Legacy commission recipients and qualifying profiles require unambiguous ownership
inside settlement. Ambiguity holds all financial writes for repair; retry retains
the first ENDING cutoff and pays once. Existing payout and commission terms remain.
The qualification query uses existing indexes, two-ID ownership lookups and a
five-second server limit. Its local plan examines one source/ownership document
with 1,000 unrelated profiles; this is not a workload-capacity certificate.

Active, media-state, receipt, session, acceptance and token-renewal responses now
explicitly return `private, no-store, max-age=0`. Their routes, roles, response
bodies and the mobile UI remain. The final selected backend command passes
951 cases /26 suites and mobile call tests pass 118 cases /17 files. Types,
scoped lint and Nest build pass. Required real Redis/native/provider, capacity,
alerts, controlled rollout and global release gates remain open. M14 is
acceptance pending; M15 video review is next. See
[batch 136 evidence](evidence/dev-qa/readiness-batch136-2026-11-24.md).

## Host profile integrity during acceptance and settlement (2026-11-24)

Batch 135 extends the existing bounded ownership checks to call acceptance,
missed-call recovery and charged settlement. Acceptance requires one approved
profile with the same ID before/after RTC preparation and inside its snapshot/
majority transaction. An exact scalar-owner reset also increments the profile
version, including when the old missed count is zero. A concurrent approval
change forces a retry before credentials are published.

Missed recovery increments only the verified profile. Charged settlement holds
ambiguous profile records rather than choosing tier, metrics or referral data
arbitrarily. Repair and retry count/pay once; the original ENDING billing cutoff
remains durable. Unfunded endings retain zero-value debit audits and need no
payout profile. Existing rates, snapshots, financial rules and UI remain.

The final selected command passes 931 cases /26 suites, retaining the previous
919 and adding twelve real database lifecycle cases. Types, scoped lint and Nest
build pass. M14 remains in progress; actual Redis/native/provider, capacity,
alerts, controlled rollout and full release gates remain. See
[batch 135 evidence](evidence/dev-qa/readiness-batch135-2026-11-24.md).

## Call admission ownership, payout snapshot and constraints (2026-11-24)

Batch 134 replaces ambiguous single-profile selection during new-call admission
with the existing bounded ownership reader. Preflight, the admission transaction
and the post-presence check require one approved canonical BSON/string profile
and the same profile identifier. A conflicting alias or replacement cannot be
silently selected. A failure after presence reservation uses the existing FAILED
compensation and terminal effects; it sends no incoming invitation or charge.

Inside the snapshot/majority transaction, current Caller/Host session fences,
exact scalar-owned profile version fencing, wallet identity/funding checks and
call creation commit together. The stored base payout percentage uses the Host
level read inside that transaction. A concurrent promotion or demotion forces a
retry rather than storing a stale percentage. Caller rates, existing call
snapshots and settlement arithmetic remain unchanged. Provider operations,
presence, timers and notifications stay outside retried database work.

Production startup and admission validate the existing named unique active-Host
and active-Caller call indexes, including exact keys, active-state predicates,
visibility and simple collation. Production requests perform no index creation
or repair. Provision the reviewed existing constraints before API/worker startup;
missing/incompatible metadata fails startup/admission. A failed check can be
retried after controlled restoration. Local non-production index setup retains
its existing behavior. No schema, DTO, endpoint or UI change is introduced.

The final selected backend command passes 919 cases /26 suites, preserving 869
prior cases and adding fifty. The mobile call suite passes 118 cases /17 files.
Real disposable database tests cover rank-change write conflicts, wallet failure
rollback, profile alias/replacement races, post-reservation compensation and
index loss/exact restoration. Types, scoped lint and Nest build pass. All
acceptance, recovery, billing and token methods outside admission remain unchanged.

M14 remains in progress for the remaining acceptance/recovery/profile-integrity
review and live Redis/native/provider, workload, alerts and controlled rollout
acceptance. Local tests do not prove live audio or production capacity. See
[batch 134 evidence](evidence/dev-qa/readiness-batch134-2026-11-24.md).

## Durable media credential grants (2026-11-22)

New calls use the full UUID in their channel name and persist the actual Agora
project. Acceptance records a conservative one-hour access expiry in the same
transaction as CONNECTING. Recovery and renewal share one guarded token path:
re-read ownership, reconcile connection/grace/funding deadlines after generation,
fence both ACTIVE participant accounts, and persist a monotonic expiry in a
retryable database-only transaction before returning the token. A concurrent ban,
hangup, participant/channel/project change or failed write withholds credentials.
This metadata update does not debit a wallet or change call rates.

`AGORA_CHANNEL_EXPIRATION_SECONDS` accepts only integers 1–3,600, default 3,600,
including numeric environment strings. Startup and the token adapter enforce the
same bound. Signed RTC webhooks accept both old 16-hex and new 32-hex rooms.
Unbound or wrong-project historical rooms cannot receive new credentials; drain
old calls and their tokens before the compatible fleet rollout rather than
inventing project provenance. Existing screens and response fields remain.

Safety bans queue provider removal separately from billing settlement. See
[safety moderation](safety-moderation-integration.md#durable-media-removal-2026-11-22)
for ownership, leases, receipt recovery, backend REST credentials and rollout
requirements. The remaining browser checks were explicitly skipped; real Agora,
Redis, two-device, workload and historical-data acceptance are still open.

## Scope and ownership

The caller starts a voice call from an API-backed Discovery host. The host sets availability on the API-backed dashboard and receives the incoming call through authenticated Socket.IO signaling. Both participants join the private Agora channel with short-lived, server-issued RTC tokens. MongoDB owns call state, wallet funding, billing, settlement, and receipts; Redis owns host presence and carries ephemeral signaling hints between instances. The mobile client never calculates a charge or writes wallet balances.

The mobile routes are `/(host)/dashboard`, `/call/outgoing`, `/call/incoming`, `/call/voice`, and `/call/summary`. They use the existing layout, controls, haptics, Discovery data, authentication refresh, and query providers. The integrated routes do not use demo call records or simulated media.

The video upgrade within the live call is described in [live-video-calling.md](live-video-calling.md).

## API and signaling contract

| Action                       | Endpoint or event                                                  | Caller | Host                     |
| ---------------------------- | ------------------------------------------------------------------ | ------ | ------------------------ |
| Set availability             | `POST /api/v1/hosts/presence`                                      | —      | Yes, approved hosts only |
| Read dashboard               | `GET /api/v1/hosts/dashboard`                                      | —      | Yes                      |
| Recover active call          | `GET /api/v1/calls/active`                                         | Yes    | Yes                      |
| Start ringing                | `POST /api/v1/calls/initiate` with `{ "hostId": "..." }`           | Yes    | —                        |
| Receive ringing              | `incoming_call` on `/signaling`                                    | —      | Yes                      |
| Accept or reject             | `POST /api/v1/calls/:sessionId/accept` or `/reject`                | —      | Yes                      |
| Obtain/renew RTC token       | Active-call response and `POST /api/v1/calls/:sessionId/rtc-token` | Yes    | Yes                      |
| Start grace after peer joins | `POST /api/v1/calls/:sessionId/grace/start`                        | Yes    | Yes                      |
| Check media and funding      | `GET /api/v1/calls/:sessionId/media-state`                         | Yes    | Yes                      |
| Report reconnect             | `POST /api/v1/calls/:sessionId/media-connection`                   | Yes    | Yes                      |
| Hang up                      | `POST /api/v1/calls/:sessionId/end`                                | Yes    | Yes                      |
| Read settled receipt         | `GET /api/v1/calls/:sessionId/receipt`                             | Yes    | Yes                      |

The backend authorizes each call action against the authenticated participant and restricts initiation to callers and accept/reject to hosts. The active-call endpoint withholds RTC credentials while ringing. The receipt endpoint only returns a terminal call to its participants. The mobile client validates API payloads before using them and rechecks call state after a lost initiation or acceptance response.

The backend allows 30 seconds to answer, 30 seconds to establish media after acceptance, a 10-second free connected grace period, and a 15-second reconnect window. Voice is billed at ₹5 per minute in integer paise by the backend. The existing ₹15 new-caller promotional wallet credit can cover three billed voice minutes. A call still requires enough usable balance for the first minute.

## Local verification

1. Use a local or staging MongoDB replica set and Redis, configured for the local backend. Use a matching Agora test project and Firebase test configuration. Set an Agora RTC channel-event webhook for 107/108 and inject its signing secret as `AGORA_RTC_WEBHOOK_SECRET` into the sandbox backend. Do not point these checks at production credentials or data.
2. Start the backend with `npm run build` and `npm run start:local` from `backend/samvad-api`; verify `GET http://localhost:4000/api/v1/health` succeeds.
3. Start two Android emulators or devices. Build the development client with `pnpm --filter @connecto/mobile dev:android` from the repository root. On Windows, `prepare:android-paths` shortens native-module paths before Gradle; Agora's short path is inside `apps/mobile/.native`.
4. Sign in to one approved host account and one caller account. Set the host online. Confirm Discovery shows the real host as online and the caller has at least ₹5 usable balance.
5. Start a call. Confirm foreground ringing and a background/terminated-app push on the Host, tap the push, answer, grant microphone access on both devices, and speak in both directions. Check mute, speaker, hangup, receipt, wallet change, and Recents. Confirm billing starts only after both signed Agora joins and pauses on a signed leave.
6. Repeat with host decline, ringing timeout, microphone denial, network interruption/reconnect, token renewal, caller hangup, host hangup, low balance, and app restart during an active call. Compare the receipt and wallet ledger with the backend call session.

## Release gates still requiring live validation

- Complete and record the two-account, two-device test above against approved nonproduction data. Unit tests and a native build do not prove audio quality, microphone routing, or billing on devices.
- Verify FCM/APNs alert delivery, sound, notification permission behavior, expired-call taps, and Host account switching on both platforms. The new expiring push path is implemented but has not been proven on devices.
- Enable the Agora RTC webhook and signing secret in the approved sandbox and verify event ordering, callback delay, disconnect pauses, and exact ledger totals. Production startup requires the signing secret; nonproduction without it still uses legacy client reports.
- Run release builds and device tests on both Android and iOS, including network loss, audio focus, Bluetooth and wired headsets, permission recovery, and long-running token renewal.

## Verification recorded on 2026-11-12

- Backend `npm run build` passed. Calls service tests passed (116 tests), as did the signaling gateway tests (7 tests).
- Mobile voice API and Agora media contract tests passed (7 tests), and focused ESLint passed. The repo-wide mobile typecheck had typed-route errors at this point; a later navigation fix on 2026-11-12 made `pnpm typecheck` pass.
- Android x86_64 `:app:assembleDebug` passed with `react-native-agora@4.6.4`. The APK installed on two emulators. Metro bundled the current app, and the caller's API-backed [Home screen](evidence/live-voice-caller-home-emulator-5556.png) and [outgoing empty state](evidence/live-voice-outgoing-empty-emulator-5556.png) rendered.
- The local API health endpoint returned HTTP 200. At the time of capture the caller had a ₹15 wallet balance and Discovery showed no available hosts. The other emulator was signed out, so the full caller-to-host media, settlement, and receipt path was not yet verified.
- A later isolated Metro instance on port 8082 logged `EMFILE` while another development server was also running. Recheck bundling with one Metro instance before the two-device run; this did not affect the completed native build or captured caller screens.

## Shared signaling and recovery — readiness batch 54

`CallSignalingRelay` now carries the existing six call events and presence changes
between API instances. A gateway emits only to its local authenticated user room;
the origin ignores its own Redis echo. Application-context workers publish call
transitions without requiring a Socket.IO server. Existing event names and payloads,
RTC credential ownership, call state, billing, consent and UI routes remain.

Each API owns a dedicated publisher and subscriber using the installed ioredis
dependency. Workers own only a publisher. Connections inherit the configured
Redis endpoint, credentials, TLS and reconnect policy, disable the offline command
queue, and set three-second connection/command deadlines with one request retry.
At most 32 publications can be outstanding per relay; excess hints are dropped
with a bounded generic warning. Shutdown disconnects only these owned connections
and suppresses queued publications and late subscription acknowledgements.

The backend-only `CALL_SIGNALING_CHANNEL` defaults to
`connecto:<NODE_ENV-or-development>:signaling:v1`. Overrides accept 1–128 ASCII
letters, numbers, colons, underscores or hyphens. Every API and worker in the
same environment must use the same channel. Different environments must have
different channels or dedicated Redis servers: **Redis logical database numbers
do not isolate Pub/Sub**. No actual environment configuration was changed.
Authorize only trusted API/worker identities to publish/subscribe to this channel.
Messages can contain the existing participant-specific RTC payloads; use the
approved private/TLS Redis configuration and never log or export message bodies.

Envelopes validate version, UUID origin, account target, existing event name,
object/session shape and a 32 KiB serialized ceiling. Receiver clocks accept at
most 30 seconds of age and five seconds of future skew. Invalid, oversized,
wrong-channel, self-origin or stale messages cannot select arbitrary socket events
or rooms. These checks complement trusted publisher/channel access; they are not
cryptographic authentication of a compromised Redis service. Warnings expose only
`CALL_SIGNALING_UNAVAILABLE`, once per minute per relay instance.

`signaling_ready` requires both the publisher connection and a confirmed current
subscription. Loss of either disconnects local sockets with
`signaling_unavailable`, distinct from rejected authentication. Reconnection
requires a fresh subscription acknowledgement; a stale acknowledgement cannot
restore readiness. `GET /api/v1/ready` now returns 503 unless both MongoDB and
the API relay are ready, and adds a generic `signaling` status. Liveness remains
`GET /api/v1/health`. Do not use liveness as a signaling readiness check.

Pub/Sub delivery is **best effort and has no replay**. It is never the financial
or call-state authority, and publish failure after a durable transition does not
undo that transition. Mobile recovers the authenticated active call every five
seconds while signaling is unavailable and every fifteen seconds when ready.
Transport connection alone no longer suppresses recovery. Event/poll reads are
coalesced, queued navigation intent is retained, and a call transition routes once
after successful navigation. Transient routing failure remains retryable. A
successful read clears only the corresponding restoration error, preserving
microphone/other errors. Account disposal and terminal-event revisions continue
to suppress stale responses. Existing bounded authentication retry handles server
disconnects and transport unavailability without inventing a rejected session.

Before deployment, provision the approved channel permissions and roll out
compatible API **and worker** versions. Old API instances only emit locally;
a mixed rollout cannot guarantee cross-instance hints. Validate recovery under
Redis reconnect/permission failure, clock skew, overloaded publication, worker
shutdown and packet loss. Representative connected-user polling/call-event load
and mobile background/battery behavior require capacity and device acceptance.
The written real-Redis relay cases remain deferred with the user's prior Redis
instruction; command-double results are not distributed delivery evidence.
Two-device Agora, push, native audio and settlement acceptance remain required.
