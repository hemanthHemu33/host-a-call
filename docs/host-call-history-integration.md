# Host call history and details

Detail freshness: batch 145 refreshes stale Caller/Host call details when
navigation focus returns, using the same shared helper as Host rank/leaderboard.
The helper checks current cached age/invalidation rather than waiting for a
frozen hidden screen to render. Fresh data follows the existing client policy
and pending requests are joined. Disabled contexts do not force requests. Layout,
labels, route, detail identity and financial semantics remain unchanged. The
complete mobile suite passes 1,249 cases. See
[batch 145 evidence](evidence/dev-qa/readiness-batch145-2026-11-25.md).

Read reliability: batch 144 adds a fifteen-second deadline to shared mobile GET
transport, including response-body reads. Cancellation and timeout abort the
transport signal and settle the client promise even if a transport double ignores
abort. Cleanup removes timers/listeners; late results cannot replace the failed
request. This is a per-HTTP-read limit, not a total authentication/refresh deadline.
The existing error/retry UI and mutation timing remain. All 1,237 mobile cases
pass. See [batch 144 evidence](evidence/dev-qa/readiness-batch144-2026-11-25.md).

Latest review: batch 143 verifies Caller/Host detail identity, role isolation and
request cancellation. Valid legacy call IDs of one through 100 characters remain
supported; invalid routes make no detail request, and successful replies must
match the requested call. Client query caches clear on an account or role change.
Host rank/event views use Host-scoped keys, and the leaderboard retains its shared
dashboard cache. The existing visual design and navigation remain.

The complete mobile suite passes **1,219 cases /120 files** and selected backend
checks pass **359 cases /eight suites**, including 142 real MongoDB transaction
cases. These are automated checks, not current native-device acceptance. See
[batch 143 evidence](evidence/dev-qa/readiness-batch143-2026-11-25.md).

Status: implemented in the local source tree. No deployment or two-device acceptance test has been performed.

## User flow

The host Recent tab and Host Calls route render the same API-backed history.
They use the authenticated host session, show terminal calls only, and load
additional pages with the server cursor. Pull to refresh and focus refresh
pick up new settled calls. With the compatible backend, mobile retains at most
five pages of 20 calls. Scrolling loads older ranges; the existing button design
provides access to newer ranges after eviction. Refresh reads the newest page
and replaces the cached window only after success. A failure preserves every
loaded row. Returning after a long scroll does not replay every previously viewed
page. The query key includes the signed-in session, and inactive history
entries expire after one minute. Empty, loading, retry, and pagination-error states
do not add sample callers or invent earnings. Tapping a call opens its detail.
If a refresh fails, saved rows remain visible with a retry message; a failed
first request and a failed later page have separate retry states.

The detail shows the caller's public display name, call outcome, date, voice
and video duration, and the amount booked as **call earnings**. It does not
claim that earnings are available for withdrawal; payout status belongs in
the separate Earnings module. A caller refund is shown as a recorded fact
without inferring the payout result. “Report caller” opens the existing safety
report form. The form obtains the caller ID from the host-owned call detail,
not from navigation parameters, and returns to that detail after submission.
The server verifies both call participation and the reported peer before
accepting a report.
The report draft names the reported peer explicitly and migrates older saved
caller drafts without changing their retry key. Draft writes are serialized;
comment edits are briefly debounced, and submission flushes the latest text
before calling the API. A local draft-storage failure is shown to the user
but does not prevent a safety report from reaching the server. A successful
server response remains a success even if local draft cleanup fails.

## API contract

All routes are relative to `/api/v1` and require the host's bearer token.

- `GET /calls/history?limit=20&before=<cursor>` returns `{ items, nextCursor, previousCursor }`.
  The limit is capped at 50. Items are scoped to the authenticated host and
  include only terminal calls. `amountKind` is `HOST_EARNINGS` and
  `amountPaise` is the host earning for that call.
  Use `after=<cursor>` for the nearest newer range. Both directions return rows
  in descending ID order; combining cursors returns 400. Each cursor is exclusive.
- `GET /calls/history/:sessionId` returns the same host-safe fields for an
  owned terminal call. An active, missing, or unowned call returns 404.
- `POST /safety/reports` accepts a host's report of a caller who participated
  in the given session. The existing idempotency key and draft retry behavior
  apply. Technical issues still belong to support, whose ticket workflow is
  currently caller-facing and is not offered in this host form.

History list and detail reject malformed scalar ownership rather than accepting
an account inside a stored owner array. A corrupt list row returns 503; an invalid
or unowned detail returns 404. Peer lookup supports BSON and legacy string IDs,
including mixed-case peer references, and response peer IDs are canonicalized.
History list and detail use private no-store cache headers. The app validates
the `HOST_EARNINGS` response shape before display and never shows a caller
charge or a hard-coded account ID on the integrated screens.
The server uses a host-ID plus descending-ID index for cursor pages and never
loads the host's full history for one request. The mobile list is virtualized.
This supports bounded per-request work for large histories; capacity at
millions of users still needs measured load and database sizing before launch.

## Current verification and earlier device record

The current shared-window, cursor, ownership, privacy and refresh checks are
recorded in [batch 46 evidence](evidence/dev-qa/readiness-batch46-2026-11-22.md).
Older responses without reverse cursors keep compatible unbounded retention; a
mixed continuation losing reverse support fails without evicting loaded rows.
Native scroll anchoring and two-device/provider acceptance remain pending.

The following paragraph records an earlier development checkpoint, not current
native acceptance for the latest source:

Mobile typecheck, lint, and the complete Vitest suite passed. The focused
backend call-service and safety-report Jest suites passed. A Pixel 9 Android
debug build assembled, installed, bundled, and opened to the sign-in screen;
Android logcat reported no JavaScript or fatal runtime errors during that
startup check. The signed-in host journey was not exercised in this emulator
session because no local backend or test credentials were running. The
startup screenshot is in `docs/evidence/host-call-history-app-startup.png`.

## Local acceptance sequence

Use disposable caller and host accounts, a local MongoDB replica set, and two
emulators with mock mode disabled. No production credentials or data are needed.

1. Complete a call, let settlement finish, and open the host Recent tab.
   Confirm the caller, outcome, duration, and host earning match the server
   session. Open the same record through Host Calls and its detail.
2. Place enough calls to cross a page boundary. Scroll, refresh, leave and
   return, and verify no duplicates or lost records. Confirm empty state on a
   new host account and retry behavior with the local API temporarily stopped.
3. Open a direct detail link for another host's session and an active session;
   confirm 404 and no private fields. Compare the caller's charge and host's
   earning: each account must see only its own amount.
4. From host detail, report the caller, confirm one report in the admin safety
   queue, repeat after a simulated timeout, and confirm the same report ID.
   Confirm the host returns to the same detail.
5. Capture sanitized API responses and emulator screens for the list, detail,
   empty/error states, and report path. Recheck after app restart and account
   switch to ensure one host does not see another host's cached history.

This device and database acceptance remains a release gate; focused automated
tests and a successful build do not demonstrate the two-device journey.
