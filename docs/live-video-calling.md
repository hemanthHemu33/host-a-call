# Live video and voice-to-video integration

## Current M15 reconnect ordering review — batch 141

Native loss and recovery reports now run in order on the existing engine. A loss
during a pending confirmation is retained, immediately stops unsafe peer/camera
state and produces one follow-up report after that confirmation settles. A newer
reconnect proof waits for the prior request; old-engine replies cannot affect a
replacement call/account. Failed confirmation does not create a retry loop.

The complete mobile suite passes **1,172 cases /120 files**, including **274 call
cases /19 files**, retaining all 266 earlier call cases and adding eight. Mobile
types, scoped lint and final web export pass. Three initial failing cases, an
interrupted rapid-cycle run and one later readiness failure remain captured;
all have corrected complete-run evidence. No screen, JSX, style, API, backend,
financial/consent rule or dependency changes occur in this batch.

The approved voice-first source/transition review is recorded. M15 remains open
for the direct-video entry-point decision, compatible rollout and actual
native/provider/Redis/capacity/global acceptance. Independent engineering work
advances to M16 while those gates wait. See
[batch 141 evidence and requirements review](evidence/dev-qa/readiness-batch141-2026-11-24.md).

## Previous M15 retry and native controls review — batch 140

Returning to voice now accepts an already completed transition for a current
participant, including simultaneous Caller/Host actions. Ownership and funding
are checked again after a lost atomic update. Video duration is not added twice;
ordinary funding refreshes can still advance the revision. Mobile recovery makes
one confirmation read after an ambiguous mutation and accepts only voice or a
terminal state, without replaying the mutation.

Camera off stops publishing, preview and local capture. Its call-owned pause
preference survives audio rebuild and token refresh, and explicit Camera on
checks current consent and a successful native join. Parallel joins share their
original result, cancellation rejects, and reconnect stops capture before its
HTTP report finishes. Existing layout, styles, labels and voice-first flow are
preserved; only the Switch camera disabled guard changes while the camera is off.
Normal Camera off keeps the existing video-mode billing rule.

The final mobile suite passes **1,164 tests /120 files**, including **266 call
cases /19 files** (240 retained, 26 added). Selected backend tests pass **508
cases /four suites** (501 retained, seven added) with disposable MongoDB. Types,
final scoped lint, backend build and final web export pass. Eleven negative
reproductions and intermediate corrections remain captured. The remaining M15
audit, direct-video decision, native/provider acceptance and global gates remain;
the latest whole-backend gate is still failed. See
[batch 140 evidence](evidence/dev-qa/readiness-batch140-2026-11-24.md).

## Previous M15 camera and signaling review — batch 139

Camera publication now requires the current focused screen owner. Blur/unmount,
background and leaving video stop capture; suspension survives remount and
requires a fresh explicit video action. Older same-call screens cannot release
their replacement's camera. Batched blur/refocus aborts old reads and restarts
polls. Preview readiness derives from current ownership/media/suspension.

Screen lifecycle and signaling recovery share a per-generation network operation.
It uses the returned request proof for decline and settles late video acceptance
back to voice while the screen is hidden. Media events coalesce; stale reads and
active lookups cannot replace a newer participant/generation. The existing UI,
voice-first flow, API/financial/consent rules and 24-hour retention remain.

The complete configured mobile suite passes **1,138 tests /120 files**, including
**240 call cases /19 files** (198 retained, forty-two new). Final mobile types,
scoped lint and web export pass. Full types passed before the final mobile-only
readiness correction. Backend video transition/reconnect and remaining native
control review, direct-video scope and actual device/provider acceptance remain.
See [batch 139 evidence](evidence/dev-qa/readiness-batch139-2026-11-24.md).

## Previous M15 lifecycle review — batch 138

Hang-up, audio retry and startup restoration now reject stale replies after
call/participant changes, restoration or unmount. Retry reads abort on cleanup;
rapid hang-up/retry taps coalesce before render. The current call's microphone
and speaker selections now live in its existing in-memory store. They survive
token refresh, screen remount and native rebuild, and reset for a new generation.
Native join/video options preserve mute; default audio routing runs before join
and current-channel routing after join. Failed controls do not change the last
confirmed selection, and failed post-join setup releases the engine.

The complete configured mobile suite passes **1,096 cases /118 files**, including
**198 call cases /17 files**, retaining all 148 earlier call cases and adding fifty.
Full types, final scoped lint and web export pass. Existing rendered JSX/styles,
screen flow, API/financial/consent rules and 24-hour retention remain unchanged.
M15 remains in progress for camera/background/route-disposal, failed-downgrade,
signaling/backend transition/reconnect review and native/provider acceptance.
See [batch 138 evidence](evidence/dev-qa/readiness-batch138-2026-11-24.md).

## Previous M15 lifecycle review — batch 137

Video permission, request/reply, camera activation, background suspension and
media polls now check both call identity and the current participant/generation.
Leaving the originating screen or resetting/restoring the same call invalidates
its pending work. A participant change clears private media/controls; refreshing
the same participant's RTC token preserves them. Late work cannot overwrite
current errors, publish state, clear another operation's busy state or emit its
haptics. Rapid taps and overlapping media polls are coalesced; read cleanup aborts
the pending request. Already-submitted server mutations remain server-owned.

The native adapter rejects stale permission/join work, joins a replacement call
under its own identity and releases the previous engine when its store generation
is invalidated. Old token-renewal errors are ignored. An internal session wrapper
is keyed by generation, resetting local controls for restored/replacement calls
while retaining selections during token refresh. The rendered template/styles, API
contracts, per-call consent and rates remain unchanged. The generic permissive
proof defaults are on the older route/adapter path, not this live API path.

The final mobile call suite passes 148 tests /17 files and the selected backend
run passes 501 tests /four suites with disposable MongoDB. Types, scoped lint and
web export pass. M15 remains in progress for camera/route-disposal, failed-downgrade
and backend transition/reconnect review, the direct-video scope decision and
native/provider/device acceptance. See
[batch 137 evidence](evidence/dev-qa/readiness-batch137-2026-11-24.md).

The API-backed `/call/voice` session now offers a Caller video request, Host acceptance or decline, Caller cancellation, and a return to voice for either participant. The request and acceptance provide consent for this call; no persistent private video preference is required. A request expires after 30 seconds. The existing separate private preference endpoint remains available for Connections, but it does not gate this call flow.
The call media-state response no longer reads or returns those private preference flags on every poll.

The mobile app uses the same authenticated call session, Socket.IO media-state events, and Agora engine/channel as live voice. Camera access is requested before a Caller requests or a Host accepts video. The camera is published only after the backend reports `ACTIVE_VIDEO`; failed camera start triggers a server downgrade request. Backgrounding stops camera publishing and requests a downgrade. The app does not silently resume video after backgrounding. Both participants can mute their microphone, toggle their camera, switch camera, change speaker route, hang up, and review the API receipt. In live mode, the earlier `/call/video` route redirects to the integrated `/call/voice` path; it does not create a direct-video invitation.

| Action                    | API                                                                                                            | Owner                   |
| ------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Request video             | `POST /api/v1/calls/:sessionId/video/request`                                                                  | Caller                  |
| Accept or decline         | `POST /api/v1/calls/:sessionId/video/respond` with `{ "accept": boolean, "videoRequestId": "<pending UUID>" }` | Host; Caller may cancel |
| Return to voice           | `POST /api/v1/calls/:sessionId/video/to-voice`                                                                 | Either participant      |
| Restore and observe state | `GET /api/v1/calls/:sessionId/media-state`; `call_media_state`                                                 | Either participant      |

MongoDB owns consent state, expiration, funding, rate changes, and the receipt. Voice remains ₹5/min; video is ₹10/min, supplied by the API before acceptance. Client clocks and media controls never calculate a charge. Media responses include the call revision so a late poll cannot replace a newer accept or downgrade state. The mobile API schema requires `videoRatePerMinInr` and `revision`, so deploy the backend version before shipping the mobile version.

## Acceptance run

Use only an approved sandbox with a disposable Caller, approved Host, two devices, test Agora credentials, MongoDB replica set, and Redis. Connect voice, request video, inspect the Host rate and timer, accept, confirm bidirectional video and audio, toggle both cameras, switch cameras, mute, downgrade from each side, re-request, decline, cancel, let a request expire, background during video, simulate a camera denial, network loss, low balance, and hang up. Compare call state, voice/video duration, receipt, and wallet ledger to the database. Repeat Android and iOS release builds. Do not use real orders or production data.

Until that run is recorded, device media quality, background behavior on both platforms, and exact billing remain unverified. The live voice release gates in `live-voice-calling.md` still apply, including sandbox validation of the signed Agora webhook and closed-app incoming-call push.

## Request-bound consent and camera lifecycle — readiness batch 55

Every new pending upgrade has a server-generated UUID in `videoRequestId`.
All mobile call endpoints require a Caller or Host principal. Method-specific
Caller-only initiation and Host-only answer rules remain; Admin uses the separate
Admin APIs and cannot enter media endpoints through a coincident account ID.
Media state exposes it only while that request is pending. Accept, decline and
cancel must send the displayed ID; the Host action captures it before asking for
camera permission. The backend checks ownership, role, expiry and matching proof,
then includes that proof in the atomic transition predicate. Replacing a request
invalidates previous replies even when both expirations have the same timestamp.
Accept/cancel/downgrade, timeout and reconnect cleanup clear the stored proof.
There is no change to billing rates, private preference rules or ledger ownership.

`CallSession.videoRequestId` is nullable and has no index. No historical data rewrite
or index operation is needed. Legacy pending requests without an ID cannot be
accepted by the new contract; they expire through the existing 30-second path.
The client tolerates an absent ID on ordinary media reads so voice restoration
remains readable, but it never submits an upgrade reply without a valid UUID or
uses an ID-less request response as valid consent.

This is a coordinated API/mobile contract change. Deploy compatible versions
together after draining pending requests; mixed versions can reject upgrades.
Do not weaken proof validation to restore a legacy client. No live rollout,
actual environment change or migration was performed in this checkout.

The shared native adapter now checks current session, signed-in participant,
server `ACTIVE_VIDEO` state and active application state before publishing,
resuming or switching camera. A stale response after call/account reset cannot
replace current media state. Denied camera permission that cannot be requested
again does not trigger another permission prompt. A new accepted video activation
resets the SDK camera-mute state to match the existing UI.

Camera shutdown attempts publication stop, preview stop and local capture stop
independently; failure of one cannot skip the remaining steps. If local capture
cannot stop, the adapter leaves/releases the engine. Disconnect cleanup still
attempts release when another native operation throws. Failed video activation
retains its original error after cleanup. The screen can restore current-call
audio after a forced engine release; it never reconnects a different call.

Return to voice stops local camera first, keeps video suspended if the API fails,
and uses the existing error/retry controls. Stopping capture does **not** declare a
successful server downgrade or change billing: the backend remains authoritative.
Request/accept checks application activity after the permission dialog as well as
after the HTTP operation. An app mounted while inactive starts with video
suspended; returning to the foreground reconciles it rather than silently
publishing camera.

Current screens, JSX layout, styling, haptics, voice-first flow and production
data sources are retained. Direct-video invitation scope remains a pending
product question; this batch does not introduce a new call entry or bypass the
approved Caller-request/Host-accept consent. Native camera/audio behavior and
hardware capability still require the approved two-device acceptance run.
