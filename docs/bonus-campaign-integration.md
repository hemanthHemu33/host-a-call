# Host bonus campaign integration

Status: 2026-12-05. M11 administration and the approved settlement/mobile changes are implemented locally. Native/provider and release acceptance remain open. This document describes the existing checkout, not a production deployment.

## Delivered administration

The existing admin Bonus Campaigns form and card grid use authenticated database records. The page owns its requests instead of downloading campaigns during every console startup/refresh. It uses the existing cursor resource for cancellation, stale-result protection, retained rows on read failure and bounded 50-item pages. Existing styling, fields and navigation remain; Refresh campaigns/Load more controls use the existing button styles. No mobile screen or flow changed.

The backend validates names, percentages, calendar/timezone inputs, weekdays and paired daily hours. UUID campaign IDs replace clock-derived IDs that could collide. Campaign creation and its audit commit atomically in a retryable Mongo transaction. A UUID request key scoped to the current administrator protects identical retries, including concurrent requests and a lost success response. Conflicting rules with the same key return 409. Server responses omit request keys, creator identity and internal persistence fields.

The console guards duplicate submission, disables form edits while saving, cancels on unmount and rejects a response from an old session. It reuses the same key for an unchanged mounted form after failure. Intent is not persisted across reloads/new forms; check the refreshed list before submitting a new intent after an uncertain result. Existing clients may omit the optional key and retain the old non-idempotent behavior.

The additive partial unique index is `{createdByAdminId: 1, requestKey: 1}`, named `bonus_admin_request`. Both fields are hidden by default. New creator IDs are explicit BSON ObjectIds. Owned-Mongo tests initialized and exercised the index; production provisioning remains a release action. No existing campaign was modified or migrated. The compatibility list keeps its array shape but is capped at 50; the new page endpoint provides full history.

## Approved settlement and presentation

The [December 5 decisions](product-decisions-2026-12-05.md) supersede the earlier unanswered questions. Eligible bonuses stack, subject to the existing 60% effective Host payout cap. Only connected paid usage inside each campaign's absolute dates, UTC hours and starting weekday earns its bonus. Overnight windows continue into the following day. Windows include their start and exclude their end.

New calls record accepted video switches, returns to voice and reconnect pauses/resumes. Settlement divides the timeline at those events and campaign boundaries, weights connected usage by the existing voice/video rates, applies each segment's capped bonus, and prorates against the money actually collected. Integer arithmetic rounds once at final payout. Caller billing is unchanged. The total and bonus split commit with the wallet and existing single call earning ledger row in the same transaction. Retried settlements reuse the saved receipt.

The optional `bonusMediaEvents`, `hostBonusPaise` and ledger `bonusAmountPaise` fields are additive. Calls already in progress without timeline evidence retain their former settlement rule. Historical receipts are not recalculated or assigned an invented split; their full amount appears as earlier combined call earnings.

The Host dashboard already displays lifetime earnings and links to the existing Earnings page. Confirmed call bonuses are included in that same wallet total. The Earnings page now adds call, bonus and referral amounts in the existing Card/theme. Its authenticated `GET /hosts/earnings/breakdown` response is owner scoped and private/no-store. The call summary highlights a confirmed earned bonus within the displayed total, with a brief animation using existing colors and a static reduced-motion alternative. Completed receipts invalidate Host finance/dashboard queries. Failed reads show retry controls instead of fabricated balances.

The older backend dashboard `activeBonus` compatibility field is not a settlement input or the source of this mobile presentation. Mobile shows earned money, as requested. Capacity/index review, native visual acceptance and provider/two-device journeys remain open. Bounded campaign reads and financial validation fail closed for malformed/excessive evidence; operations must reconcile such records before settlement can finish.

## Verification and rollout

The owned-Mongo HTTP suite covers 34 campaign cases. The admin suite now has 57 passing cases. Chrome verified complete paging, lost-response retry, reload and account isolation with actual local JWT sessions and Mongo persistence. The final stored state had one new campaign and one creation audit despite two submissions. Provider counters were zero and financial data unchanged. Detailed commands/results and boundaries are in [batch 13 evidence](evidence/dev-qa/readiness-batch13-2026-11-20.md).

Provision the additive index and deploy the API before using the updated console/mobile clients. An old console can still create without a key but cannot browse beyond the compatibility cap; use the page-capable console for full history. Rollback must preserve saved campaign/audit/earning data and the index; do not delete data to revert a client. Production index/deployment, capacity tests, native/provider acceptance and broader quality gates remain open. Redis acceptance stays deferred at the user's request. Current local settlement/mobile verification is recorded in [December 5 evidence](evidence/dev-qa/readiness-2026-12-05-bonus.md).
