# Post-call feedback integration

## Current lifecycle and concurrency review — batch 142

The Caller card now binds drafts, reads and mutation effects to the current
account, credential version and call. It reuses the shared form-session guard
for synchronous submit coalescing, cancellation and stale callback suppression.
Refocusing reconciles saved feedback. Existing Caller templates/styles and the
support flow remain; Host and signed-out contexts do not request Caller feedback.

The client validates input and request/response identity, strips unsupported
runtime fields and forwards cancellation through HTTP and authentication refresh.
Existing API JSON shapes and server authorization remain unchanged.

Feedback persistence now uses the existing retryable transaction helper. Its
database-only callback is unchanged, with a ten-second deadline per transaction
attempt and the existing outer duplicate-result recovery retained. Concurrent
identical requests return one saved result to both; conflicting requests commit
one rating and reject the other. Connection/rank/notification effects commit once.

The complete mobile suite passes **1,194 cases /120 files**, including **28
feedback cases /two files**. Selected backend checks pass **54 cases /five
suites**, including twelve MongoDB integration cases. Final full types, scoped
lint, backend build and web export pass. Fifteen negative cases and intermediate
corrections remain captured. See
[batch 142 evidence](evidence/dev-qa/readiness-batch142-2026-11-25.md).

M16 remains in review for history/rank/leaderboard/event lifecycles and the
existing native/provider, rollout and capacity gates. The latest whole-backend
gate remains failed; selected passes do not certify release.

## Scope

Authenticated callers can rate a completed connected call once, answer three optional quality prompts, select feedback tags, write an optional comment, and choose whether they want to talk to the host again. The live call summary and caller Recents detail use MongoDB-backed feedback; they do not use the legacy mock post-call adapter. A host cannot submit or read caller feedback.

## Backend contract

- `GET /api/v1/connections/feedback/:sessionId` returns `{ eligible, feedback }` for the owner of that call. `feedback` is null until submission.
- `POST /api/v1/connections/feedback` accepts `sessionId`, integer `rating` from 1 through 5, `talkAgain` as `YES`, `MAYBE`, or `NO`, optional boolean `listenedWell`, `profileMatched`, and `feltComfortable`, up to eight unique tags from the existing mobile tag list, and an optional comment of at most 500 characters. The existing optional `hostId` is checked against the call; mobile does not send it. Tags and comment default to empty values for older clients. The comment is trimmed before storage.
- A successful first submission or identical retry returns `{ success: true, message, feedback }`. A different second submission returns HTTP 409. The unique `CallRating.sessionId` index prevents two ratings for one call.
- A rating requires an `ENDED` call with `connectedAt` set and the JWT caller must own the call. The service writes the rating, updates the host rating summary, and, for `talkAgain: YES`, updates the connection in one MongoDB transaction. Transient transaction errors are retried with bounded attempts.
- The displayed host rating is recalculated from ratings created in the last 90 days when new feedback arrives. The next expiry timestamp is stored on the host profile. A scheduled refresh runs every five minutes and reconciles up to 2,000 due or legacy profiles per run, clearing the average when no recent ratings remain. The count remains the host's lifetime rated-call count. The rating can lag expiry by up to one scheduler interval, plus any processing backlog.

## Rank event completeness and legacy recovery

The expiry job also repairs missing expiry markers, null markers with a saved
rating, and null markers with an elevated level. A healthy cleared
null-rating/STARTER profile is not selected repeatedly. Each profile is rechecked
inside its database transaction before updating its rating and level. A real
transition records its event and in-app Platform notification atomically;
unchanged levels create neither. Existing dated expiries keep the `RATING_EXPIRY`
cause; legacy repairs use `METRICS_RECONCILIATION`.

The sweep orders by profile ID and retains its cursor across scheduler ticks.
Failures advance the cursor too, so a failed prefix cannot starve later profiles.
At the end it wraps and retries failed rows on a later tick. The cursor is
process-local and restarts from the beginning after a process restart. Reads
return at most 100 candidates and have a five-second database execution bound;
each database-only transaction uses the existing ten-second retry deadline.
The 2,000-candidate limit is a work-count limit, not a demonstrated capacity SLA.
Index/query-plan, backlog/alert and multi-instance workload acceptance remain
release gates. Malformed rows are logged by profile ID and isolated, not silently
rewritten or deleted.

Dashboard/rank reads repair a mismatched saved level using a fresh owned approved
profile inside the same retryable transaction as the event and notification.
They defer to the scheduler when the 90-day rating cache is due. Correct levels
remain on the no-write path. No historical events are fabricated for transitions
that happened before this fix. Thresholds, lifetime counts, financial ledgers and
already-priced calls are unchanged.

Ensure all supported mobile versions accept `METRICS_RECONCILIATION` before
enabling compatible API repair writers; use an approved minimum-version rollout
or defer the new writers until the client population is compatible. The existing rank detail layout is unchanged;
it explains the saved-metrics check using the existing reason text. Older strict
mobile parsers reject this cause. No production repair, migration or deployment
was run. See the batch 56 evidence for regression results and limitations.

## Mobile behavior

The feedback card appears only for caller completed calls. It loads eligibility and any saved response from the API, validates the authenticated API response, disables duplicate taps while submitting, and rereads state after a failed submission so a successful request with a lost response can still appear as saved. The card reuses current controls, theme, and selection/success/error haptics. The saved view shows stars, answers, tags, and comment. It is available on the live summary and the caller's persisted call detail. A separate Support action opens a caller-owned ticket draft linked to the call; choosing a dropped-call or technical-issue tag suggests the subject. The caller reviews and submits the ticket explicitly.

## Verification and release gates

Focused backend unit tests cover validation, ownership, connected-call eligibility, the transaction path, duplicate retries, host-profile failure, and rating expiry. Mobile tests cover the API contract, malformed responses, submit behavior, and saved feedback after reopening. The opt-in `connections.feedback.integration.spec.ts` uses only randomly named collections in a local, disposable `feedback_test` MongoDB replica set. Set `FEEDBACK_TEST_MONGODB_URI` to its local URI and run `npm test -- --runInBand src/modules/connections/connections.feedback.integration.spec.ts` from `backend/samvad-api`. It verifies commit, retry idempotency, ownership, expiry, and transaction rollback. A real two-account device test remains deferred: complete a call, verify the receipt, submit feedback, restart the app, confirm it cannot be rated again, and compare the host rating and connection records with the nonproduction database.

Before release, run the isolated MongoDB test and the two-account device flow. After approval for a deployed environment change, create the `{ hostId: 1, createdAt: -1 }` rating index and `{ nextRatingExpiryAt: 1 }` host-profile index, inspect the index build and scheduler backlog, and verify a profile with an expired rating. Backend deployment must precede a mobile release that sends tags and comments. No production database or deployment action is part of local development.
