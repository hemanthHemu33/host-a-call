# Referrals integration plan

<!-- cspell:words Samvad chargeback signups -->

Status: Product direction agreed on 2026-11-17. M20 implementation began on
2026-11-22 with legacy Host statistics safeguards (readiness batch 72). Batch 75
adds disabled campaign records, immutable versions and Admin list/history/pause
APIs with a typed client. Batch 76 adds read-only legacy inventory tooling;
batch 77 connects stored Caller codes to registration and a protected API/mobile
client. Batch 78 connects the Admin campaign list, history and pause page, with
actual client/JWT/HTTP/MongoDB acceptance. Batch 79 adds explicit policy v2 with
immutable cumulative review terms and compatible Admin rendering. Batch 80 adds
the internal proven Caller ACTIVE lifecycle and pause compatibility. Batch 81
connects gated Caller attribution/reservation; batch 82 records private capture
mode/time provenance. Batches 83–88 add gated qualification, reward/expiry/source
accounting and read-only reconciliation tooling. Batch 89 connects owner-only
Caller overview/history/detail and the existing mobile screens. Batch 90 adds
bounded Admin exception queue/detail reads and a connected investigation panel.
Batch 91 adds gated, audited approval for one held Caller beneficiary with fresh
eligibility checks and a connected Admin client. Batch 92 adds transactional
Caller summary counters, bounded work-age observations, the Admin summary panel
and an explicit resumable initializer for legacy summary metadata. Batch 93
extends the existing read-only inventory to compare these counters and per-case
projections with source records and report drift without repair. The application
readiness gate stays closed. The new pilot remains disabled; Admin exception
actions, approved recovery and historical reconciliation, and rollout/acceptance
remain incomplete. Planned pilot
routes/rewards must not be confused with the implemented foundation below.

## Purpose and boundaries

The pilot has two independent tracks: Caller invites Caller and Host invites Host. Rewards follow verified activity rather than signup alone. Preserve the established mobile screen layouts and navigation; update their data, amounts, labels, states, and actions to match the real policy. Production and staging referral screens must not show mock records or locally invented codes.

Samvad in [backend/samvad-api](../backend/samvad-api) is the authoritative API and MongoDB datastore. Use its default /api/v1 prefix and existing JWT, wallet, earnings, payment, call, and admin boundaries. The root [API source-of-truth guide](api-source-of-truth.md) marks the old /v1 client contract as historical. The PostgreSQL outbox ADR is not evidence that a MongoDB outbox exists here; neither legacy design is an implementation dependency for this plan.

This is a development specification. Do not use production data, issue real payments, change a deployed campaign, or infer launch approval from this document.

## Agreed pilot business rules

| Track            | Invited account                                                                                                                                                                                      | Referrer                                                                                                                                | Deadline                                                                                                           |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Caller to Caller | The existing ₹15 welcome credit remains. Grant an additional ₹10 non-withdrawable call credit after one captured recharge of at least ₹20 and one completed call with a positive cash-balance debit. | Grant ₹20 non-withdrawable call credit after the invited Caller accumulates ₹100 of cash-balance debits from completed, eligible calls. | Both milestones must occur within 30 days of the invited Caller's registration.                                    |
| Host to Host     | Grant ₹100 to the invited Host's earnings wallet.                                                                                                                                                    | Grant ₹100 to the referring Host's earnings wallet.                                                                                     | The invited Host must be approved and accumulate 200 cash-funded, settled call minutes within 60 days of approval. |

An eligible referrer is an active Caller for the Caller track or an approved, active Host for the Host track. The invited account must be new, adult, eligible for its selected role, and in good standing. One invitee can have one immutable attribution, bound during registration. Do not apply a code retroactively or change it after registration. A link open, code copy, or signup alone does not earn a reward.

For the pilot, new cross-role codes are ineligible for a reward. Existing Host-to-Caller attributions must be inventoried and treated as legacy records before changing registration validation. Preserve any already-issued ledger transactions and review any externally promised terms; do not silently convert legacy records into the new offer.

The 30-day Caller window starts at registration. The 60-day Host window starts at approval so administrative review time does not consume the Host's earning period. Store exact UTC timestamps and the campaign version on each attribution.

Only captured, non-reversed recharges and completed, settled, non-refunded calls count. Promotional balance, the ₹15 welcome credit, referral credits, shortfalls, and test transactions do not count as cash-funded activity. A cash-funded Host second is the call's billed seconds multiplied by its cash-debited share of the calculated charge, rounded down; this deterministic proportional rule also covers mixed voice/video calls and partial balances. Keep seconds as the internal unit and display minutes as progress.

Caller referral credits use the promotional wallet and cannot be withdrawn or transferred. Host rewards enter the existing Host earnings ledger and follow its settlement and withdrawal controls. The earning deadline is separate from credit expiration. This pilot does not promise per-credit expiration because the current CallerWallet has one aggregate promotional expiry field, not per-grant expiry.

Clean qualifications release automatically. Suspicious or inconsistent cases enter a referral review queue. The admin console must not become a mandatory approval step for every referral.

Approved review rule (2026-11-22): before crediting, hold a reward that would take
that beneficiary account's cumulative referral rewards above ₹250 within its
campaign, across all versions. This applies to both invited and referring
beneficiaries. ₹250 itself does not trigger this threshold; welcome credit and
non-referral earnings do not count. This is a review threshold, not permission to
exceed the campaign budget or an automatic forfeiture. Store the rule with the
attribution's approved terms and serialize concurrent reward decisions for each
beneficiary. Batch 79 persists this risk rule in explicit `referral-pilot-v2`
definitions and shows it in the existing Admin terms view. Legacy v1
definitions/hashes remain unchanged and do not claim to contain the rule. New
versions cannot downgrade from v2 to v1. Attribution and the reward/review engine
must still snapshot, enforce and test it before activation; storing terms alone
does not hold rewards.

## Historical inventory and confirmed gaps (2026-11-17)

- The [backend referral controller](../backend/samvad-api/src/modules/referrals/referrals.controller.ts) exposes only authenticated Host GET /referrals/stats. It has no Caller overview, history, detail, code validation, invite resolution, or referral admin routes.
- Registration in [auth.service.ts](../backend/samvad-api/src/modules/auth/auth.service.ts) accepts a Host code for Caller or Host accounts and stores referredByUserId. It does not enforce the pilot's same-role eligibility, campaign version, budget, or immutable referral record. Host codes are generated from a short Math.random value.
- The existing [referral service](../backend/samvad-api/src/modules/referrals/referrals.service.ts) computes Host stats by loading every referred Host and commission transaction. Its ₹200 activation bonus method has no production caller. [Call settlement](../backend/samvad-api/src/modules/calls/calls.service.ts) can award recurring commission on a referred Host's call without first checking that Host's qualification. These legacy rules require reconciliation before switching to the fixed Host pilot.
- [Wallet debit](../backend/samvad-api/src/modules/wallet/wallet.service.ts) consumes promotional balance first but persists only the combined debit. The cash/promo split required by both pilot milestones is absent. [Payment processing](../backend/samvad-api/src/modules/payments/payments.service.ts) handles captured payments; a connected refund or chargeback path was not found in this review.
- The [Caller referral contract](../apps/mobile/src/services/referrals/referral-contract.ts) contains mock ₹100 rewards and retired /v1 paths. Its generic HTTP client does not attach the Samvad access token. The [Caller screens](../apps/mobile/src/features/referrals/ReferralScreens.tsx) derive a code from profile data and show a fixed mock timeline.
- The [Host Referrals screen](../apps/mobile/src/features/data/MobileDataScreens.tsx) displays a fixed code, counts, and earnings; its Copy action only sets a local banner. The [admin sidebar](../apps/admin/samvad-admin/src/components/Sidebar.tsx) has no Referrals area. Existing Bonus Campaigns are call payout campaigns, not referral campaigns.

These are historical planning observations. Later readiness batches supersede
parts: refund/dispute recovery now exists in M09/M10, and legacy statistics are
corrected below. Remaining pilot work still requires current-source verification.
This inventory is not runtime acceptance evidence.

## Current M20 checkpoint (2026-11-23, batches 72–83)

Batch 83 connects the gated internal Caller qualification evaluator and private
as-of snapshots. It reuses the original attribution/campaign proof and verifies
owned recharge receipts, Live capture/window provenance, financial locks/events,
chronological cash credits and settled non-refunded call funding. A reverse scan
detects chargeable calls without receipts. Unknown/test/inconsistent evidence
remains under review with nullable progress. Independent beneficiary flags retain
earned milestones at expiry. Fences, snapshot revision and persistence share one
retryable transaction. This step does not issue rewards, release reservations,
add a worker or change screens. See
[qualification guide](referrals-campaign-configuration.md#caller-qualification-snapshots-batch-83)
and [batch 83 evidence](evidence/dev-qa/readiness-batch83-2026-11-23.md).

Batch 82 fixes the confirmed missing payment source facts discovered while tracing
qualification. All existing capture writers now persist private, bound Test/Live/
unknown mode and conservative capture-window evidence. Authenticated later reads
can enrich a signed-webhook observation without moving its first confirmation
forward or crediting again. Missing historical timestamps remain unknown; payment
creation is not invented capture time. Existing payment/forfeiture and UI behavior
stay intact. This is source provenance, not a completed qualification/reward
processor. The application readiness gate remains closed. See
[capture provenance guide](referrals-campaign-configuration.md#private-payment-capture-provenance-batch-82)
and [batch 82 evidence](evidence/dev-qa/readiness-batch82-2026-11-22.md).

Batch 81 connects prospective Caller-to-Caller attribution and atomic full-pair
budget/referrer-slot reservation to the existing onboarding transaction, behind
the always-closed readiness gate. A server-owned first-registration proof prevents
retroactive attribution and replay; previous financial closures remain ineligible.
Exact immutable v2 terms and the original 30-day clock are saved without issuing
referral rewards. Normal welcome credit, session refresh and all new referral
records commit together. Legacy Host attribution/commissions and UI remain intact.
The registration API/database journey is tested with disposable synthetic identities;
it does not establish mobile/device/provider acceptance or enable the pilot.
See [registration and reservation guide](referrals-campaign-configuration.md#caller-registration-and-full-pair-reservation-batch-81)
and [batch 81 evidence](evidence/dev-qa/readiness-batch81-2026-11-22.md).

`GET /api/v1/referrals/stats` remains Host-only legacy statistics. Bounded native
reads and shared ID normalization support BSON/lowercase/uppercase owners and
refuse ambiguous ownership/invitees or unproven data with generic 503. Real-Mongo
baseline tests disproved a casting assumption: the original model-backed read
missed a native BSON fixture in this runtime. Native reads avoid that dependency.

Database aggregates replace unbounded Host/transaction arrays. Legacy qualification
thresholds, commission tiers and commission-only earnings remain; each list row
now requires APPROVED consistently with its qualified total. Arrays, duplicate
logical invitees, invalid status/minutes and unsafe commission paise do not produce
trusted totals. Reads never authorize or issue a reward or change a ledger/wallet.

Optional scalar hexadecimal `cursor` returns at most 30 `referralList` rows with
canonical `id`, plus nullable `nextCursor`. Pages descend by insertion ID; totals
are global for the owner. Invalid/unsupported query fields are refused. Responses
are private/no-store. Clients must page instead of assuming an unbounded list.

The backend-only optional `REFERRAL_PUBLIC_ORIGIN` must be an HTTPS origin without
credentials, path, query or fragment. Without it, `shareUrl` and
`whatsappShareUrl` are null; the unapproved samvad.app fallback is removed. A
configured link uses the saved code at `/join/host?ref=...`. Domain approval,
public link resolution and native association remain gates. Nullable links and
bounded pages require compatible clients before rollout. No in-checkout connected
consumer uses this route. Connected mobile Referrals remain unavailable; screens
are unchanged.

Provision these additive full, visible, non-unique indexes using the existing
`CAMPAIGN_PROFILE_COLLATION` (en, strength 2, exact existing compatibility options)
before production startup. The service checks metadata and also reuses
`campaign_profile_owner_compat` (`userId:1`). No live index operation ran.

| Model                  | New index                            | Ordered keys                 |
| ---------------------- | ------------------------------------ | ---------------------------- |
| HostProfile            | `referral_profile_owner_page_compat` | `referredByUserId:1, _id:-1` |
| HostEarningTransaction | `referral_earning_owner_type_compat` | `hostId:1, type:1`           |

Own-profile reads return at most two projected candidates, pages at most 31 and
each aggregate one summary. Named hints and five-second server execution limits
apply. Reads are informational observations, not a transactional financial balance
or reward-eligibility snapshot. Per-owner aggregation still scans matching history;
fixture plans do not certify fleet capacity or bound network/pool wait. Historical
data is not rewritten/deduplicated; anomalies require approved review.

Legacy pairing, recurring commissions and the uncalled activation bonus retain
existing rules until legacy treatment is agreed. Batch 74 hardens registration
and code generation as described below. This does not enable the new pilot or
retroactively qualify/credit anyone. Batch 73 adds the cash/promo
funding record described below. This records actual spending, not full referral
eligibility. Batch 75 adds the campaign foundation below; batch 81 adds the gated
Caller attribution/reservation path. Captured-payment/reversal/test eligibility,
durable milestones/rewards, Admin exceptions, mobile and controlled legacy
migration remain. Caller budget is ₹250 and the per-referrer cap is 100 for each
track. The stated Host budget is ₹100, below one ₹200 pair, and the user explicitly
chose to keep Host referrals disabled. The ₹250 cumulative-reward review rule is approved;
public sharing is not ready and legacy promises must be inventoried. See
[batch 72 evidence](evidence/dev-qa/readiness-batch72-2026-11-22.md)
and [batch 73 evidence](evidence/dev-qa/readiness-batch73-2026-11-22.md).

### Legacy registration safeguards (batch 74)

The existing Caller/Host registration routes resolve an optional legacy Host code
inside the profile-creation transaction. Trim/uppercase normalization and the
existing Host-to-Caller/Host-to-Host pairing remain. A code must belong to exactly
one scalar, unambiguous approved Host profile and an active scalar HOST account.
Missing, banned, suspended, deleted, wrong-role or self-referrers cannot create a
new attribution. Malformed or ambiguous records require integrity review rather
than guessed ownership. Native projected reads accept BSON/string/case owner IDs
without Mongoose casting assumptions; each candidate read returns at most two rows.

Transactional version fences on the referrer's User and Host profile serialize
acceptance against restrictions and approval changes. They do not change public
edit timestamps or reward balances. Transient database conflicts remain available
to the existing bounded transaction retry. Session failure rolls the profile,
attribution, welcome credit and fences back together. Existing-profile retries
retain their original attribution and ignore replacement codes. Concurrent Host
creation restores the first committed profile instead of creating another
application or wallet. The existing ₹15 first-Caller welcome rule is preserved.

New Host codes keep `SAMVAD-` plus six uppercase base-36 characters. Node's uniform
cryptographic random generator replaces `Math.random`; the existing unique code
index remains authoritative. Only an explicit referral-code duplicate retries the
entire transaction, at most five candidates. Exhaustion returns a retryable generic
503, and unrelated unique failures are not retried as code collisions. No existing
code is regenerated or migrated, and public codes are not authentication secrets.

Production Auth startup verifies the full visible unique/simple `referralCode_1`
index and the existing reviewed nonunique `campaign_profile_owner_compat` index
with its exact compatibility collation. No new index is introduced or provisioned.
Queries use named hints and five-second execution ceilings; pool/network waits and
overall capacity are separate gates. Per-referrer write contention needs workload
acceptance. Rollback preserves data but restores the former registration gaps.

This is existing-attribution integrity, not the new registry, campaign snapshots,
budget reservation, immutable pilot attribution or reward processor. No mobile or
Admin UI/contract change or pilot activation is included. See
[batch 74 evidence](evidence/dev-qa/readiness-batch74-2026-11-22.md).

No production repair, configuration, index or deployment operation ran. Preserve
history and old/new indexes during rollback; an incompatible old API restores the
original read/link gaps.

## Lifecycle and state ownership

1. The signed-in referrer receives one server-owned, role-scoped code and share link. Code validation and link resolution reveal only the public offer and permitted display information. They are rate-limited and never promise that a subsequent registration will succeed.
2. Registration resolves the code again inside the account transaction. It verifies role pairing, referrer eligibility, self-referral, campaign time and budget, and prior attribution. It saves the immutable attribution and a snapshot of the campaign terms. Registration without a code continues the established flow.
3. A captured recharge records the invited Caller's recharge milestone. Settled call records contribute cash debits and cash-funded seconds. An approved Host application starts the Host clock.
4. A durable, retryable processor recomputes eligibility from committed source records. It does not trust client claims, share-sheet results, or a one-shot in-memory event. A reconciliation scan repairs missed work.
5. A clean, eligible reward is credited exactly once with a stable key derived from attribution ID, beneficiary, and milestone. The referral state and ledger reference commit together. A flagged case becomes under review without a credit.
6. An admin sees the evidence and approves or rejects with a reason. On approval, the server rechecks eligibility, reversal state, budget, and any existing credit before issuing the same idempotent reward. The decision is audited and appears on mobile.
7. Expired, rejected, reversed, and rewarded records remain readable. A late reversal after payout requires an auditable compensating/recovery policy; do not create a hidden negative balance.

Suggested outward states are attributed, progressing, under review, qualified, rewarded, rejected, and expired. Keep each beneficiary's reward state separately because the invited Caller can earn ₹10 before the referrer earns ₹20. “Qualified” is not “credited”; show Rewarded only after the corresponding ledger transaction exists.

## MongoDB and accounting work

### Referral code registry

Add a normalized, globally unique code with owner user ID, owner role, active state, creation time, and eligible track. Preserve existing Host codes during migration and generate stable Caller codes. Use collision-safe generation with a unique index and retry. The registry is the source of truth; profile code fields may remain as compatibility projections during migration.

Batch 77 implements Caller identity: cryptographic `SAMVAD-C-XXXXXXXX` codes in
`referral_codes`, atomic new-Caller onboarding persistence, stable retries and
protected `POST /referrals/me/code` for existing accounts. Native owner/profile
checks and transactional account/session fences prevent transfer or stale-device
allocation. Existing Host codes remain reserved; legacy pairing and commissions
are unchanged. The mobile client strictly validates the disabled response and has
no mock/generated fallback. No screen changes or reward activation occurs.

This is code issuance only. The new codes are not yet accepted by a connected
pilot attribution/validation flow, and sharing remains unavailable. The existing
registration response shape is preserved. Required additive indexes and rollout
are documented in the [Caller code guide](referrals-caller-codes.md). The read-only
audit includes the registry and masks code conflicts. See
[batch 77 evidence](evidence/dev-qa/readiness-batch77-2026-11-22.md).

### Versioned campaign

Implemented foundation (batch 75): one campaign root for each track owns the
shared budget cap, reserved/paid liability counters, latest version, revision and
pause state. Separate immutable version records contain the approved pilot
terms, explicit budget/cap/dates and a canonical SHA-256 definition hash. A new
version preserves the campaign's liabilities and pause; it cannot reduce the
budget below reserved plus paid liability or overwrite older terms.

Only explicit backend `REFERRAL_PILOT_DRAFTS_JSON` configuration provisions DRAFT
records. Versions begin at one and must be contiguous. Replaying identical terms
is harmless; removing configuration does not delete or unpause a saved campaign.
The whole configured batch commits atomically. No budgets, caps or dates default
to an invented business value. Current policy amounts and qualification rules
come from the agreed table, rather than browser input.

Authenticated Admins can list campaigns, page immutable history and pause a
campaign with a reason and expected revision. Pause rechecks and fences the
current Admin account/session in the same transaction as the campaign and audit.
Owned exact retries acknowledge the original pause even after newer terms are
provisioned; stale or conflicting actions return 409. The typed Admin client uses
the existing session, cancellation, no-store transport and strict response checks.
Batch 78 connects these controls to a dedicated Admin Referrals tab, reusing the
existing table/form design, authenticated client and bounded cursor controller.
Campaigns load only when opened. Saved terms/history, honest unavailable states
and reason/revision-bound pause retries are connected. Activation/editing and
reward decisions remain unavailable. Mobile screens are unchanged. See the
[Admin campaign guide](referrals-admin-campaigns.md) and
[batch 78 evidence](evidence/dev-qa/readiness-batch78-2026-11-22.md).

Both `activationEnabled` and `accountingAvailable` are false. Counters are
foundation state, not evidence of a connected reward ledger or real reservations.
There is no activation, resume, interactive editor or arbitrary-credit API.
Server configuration has immutable version/hash/time provenance; it does not
pretend to have an authenticated Admin actor. Its rollout requires approved
configuration change control. Pause itself has an Admin audit record.

The three named indexes and coordinated rollout are described in the
[campaign configuration guide](referrals-campaign-configuration.md). Production
startup checks their exact metadata without creating them. No production index,
data or configuration operation ran. See
[batch 75 evidence](evidence/dev-qa/readiness-batch75-2026-11-22.md).

Batch 79 adds opt-in policy v2 with the approved per-beneficiary ₹250 threshold,
campaign-wide cross-version scope and strict greater-than comparison. Old
configuration replays/definitions/hashes remain compatible; a later v1 downgrade
is refused after v2. Admin validates both versions and labels absent legacy
review terms honestly. This is terms storage, not reward enforcement. See the
[configuration guide](referrals-campaign-configuration.md) and
[batch 79 evidence](evidence/dev-qa/readiness-batch79-2026-11-22.md).

Still required: save the version and reward amounts on immutable attribution;
reserve the full possible pair liability atomically when accepting attribution;
release unused reservation on expiry/rejection; and move reservation to paid only
with an idempotent ledger credit. Pause must stop new attribution while honoring
existing obligations. Activation, worker reconciliation and these financial
transitions must be implemented and tested together before enabling the pilot.

Batch 80 supplies the lifecycle prerequisite for that future admission path:
Caller-only v2 activation provenance, revision/hash/window/headroom checks and
safe pause/replay across newer terms. The internal transition is blocked by
`ReferralPilotReadiness` in the application. There is no activation endpoint,
configuration toggle or UI action; test harnesses substitute that prerequisite
only in disposable fixtures. ACTIVE metadata must match its historical child
version and is preserved on pause. Legacy responses stay compatible. No accepted
Caller attribution, reservation or reward is created by this step. See the
[lifecycle guide](referrals-campaign-configuration.md#caller-lifecycle-prerequisite)
and [batch 80 evidence](evidence/dev-qa/readiness-batch80-2026-11-22.md).

### Attribution and reward state

Add an attribution document with code ID, inviter/invitee IDs and roles, campaign/version snapshot, registeredAt, approvedAt if applicable, expiresAt, milestone timestamps and totals, review reason/status, each beneficiary's reward status, ledger transaction IDs, and a concurrency version. Use a unique index on invitee ID and indexes for inviter plus date, review status plus date, and expiry/reconciliation scans. Do not duplicate raw phone, bank, or payment details in this collection.

Reuse immutable Caller wallet and Host earnings transactions for actual rewards. Use a unique idempotency key for each beneficiary/milestone and reference the attribution ID. Add explicit transaction types or structured reference metadata so admin and mobile ledger views can distinguish referral rewards from welcome credits and call earnings.

### Cash-funded call evidence

Implemented funding foundation (batch 73): new `CALL_DEBIT` metadata includes
`debitFundingVersion: cash-promo-v1`, `cashDebitedPaise` and
`promotionalDebitedPaise`. Server-calculated values override supplied metadata.
Their sum equals actual collection; requested amount and shortfall remain separate.
Promotional credit is still deducted first. Pending cash restoration released
after the debit does not change that debit's split.

New settlements store nullable `CallSession.callerFunding` with `version`, the two
debit amounts and integer `cashFundedSeconds`. Calculate seconds as
`floor(billedSeconds * cashDebitedPaise / calculatedChargePaise)` using exact
integer arithmetic, including mixed voice/video and partial balances. A new
unbilled/zero-price call has proven zero funding. Persist the snapshot in the same
transaction as the debit, Host earnings and call settlement; retries reuse the
immutable receipt. A marked receipt must match the saved request, collected amount,
shortfall and completed status. Unsupported versions or inconsistent evidence hold
settlement rather than fabricate a split. Receipt ownership must be scalar and
match the account/call/reference/type.

Unmarked legacy receipts remain compatible but their split is unknown/null.
Already-ended historical calls are not rewritten. Missing evidence must never be
treated as cash-only, proven zero or referral qualification. There is no automatic
historical backfill. Internal fields are not added to public mobile responses.

Still required: determine complete eligibility before summing funding records.
The Caller ₹100 threshold sums eligible `cashDebitedPaise`, not recharges or total
call prices. The Host 200-minute threshold sums eligible cash-funded seconds after
approval and within its window. Validate campaign/attribution, captured and
non-reversed payment provenance, refund/test status and deduplicate by call before
awarding. No funding snapshot by itself authorizes a reward.

Roll out compatible wallet and settlement writers together before starting any
eligible collection window. An older writer can still create unmarked receipts;
rollback preserves history but resumes unknown evidence. No new funding index,
backfill, production operation or reward activation is included in batch 73.

Define and implement the reversal path for refunded calls and reversed/charged-back payments before releasing rewards based on them. Review the existing withdrawal and promotional-wallet behavior for adjustments after a late reversal. A hold period reduces exposure but is not proof that a payment cannot later reverse.

### Legacy and migration

Dry-run an inventory of existing Host codes, Host-to-Caller attributions, Host commissions, and any activation bonuses in a disposable environment before migration. Backfill code records without changing active codes, and mark existing attributions with a legacy campaign marker. Reconcile issued transactions before disabling the old commission/bonus path. Use additive schema/index rollout first, then backend writes, then mobile/admin reads, then activate the pilot. Do not run a destructive data migration as part of documenting this plan.

User decision on 2026-11-22: inventory existing promises before deciding their
treatment. The current source inventory confirms:

- CallerProfile and HostProfile keep legacy `referredByUserId`; HostProfile also
  keeps the saved code and nullable `referralQualifiedAt`. These fields alone do
  not store the original offer, acceptance date or versioned promise.
- Call settlement pays recurring Host-to-Host commission at 1–6% of Host call
  earnings. Tier counts use approved referred Hosts with at least 100 lifetime
  qualifying minutes. The individual earning Host is not first required to reach
  that threshold. This behavior is preserved pending the legacy decision.
- The ₹200 activation-bonus method targets the newly qualified invited Host at
  100 minutes. Source search found no production caller of that method. An
  existing unit-test log is not evidence of a payment or connected activation.
- Caller registration can store a legacy Host referrer. No reward issuer consuming
  that Caller attribution was found in the current backend source search.

This is a source inventory, not a real-account or contractual inventory. Before a
migration decision, reconcile canonical unique owners, Host-to-Caller and
Host-to-Host counts, restriction/approval states, qualification timestamps,
commission/activation ledger records and wallet totals from an approved snapshot.
Report ambiguous IDs and missing evidence separately; do not rewrite history or
infer zero obligations from missing rows. Compare with externally promised terms,
including old release copy. No remote or production database was accessed for
this inventory and no actual account counts are asserted.

Batch 76 adds opt-in `--referrals` to the existing read-only integrity CLI. It
retains all previous checks and adds legacy relationship/code checks plus exact
ledger/wallet row observations, duplicate identities and explicit unproven-data
findings. Wallet math reuses the existing validator; profile lookup uses the
reviewed ownership index. Safe reports distinguish complete observations,
findings and incomplete scans, never claiming contractual or financial proof.
Tests use real disposable loopback MongoDB and compiled command acceptance.
No actual legacy snapshot or external promises were reviewed. See the
[inventory guide](referrals-legacy-inventory.md) and
[batch 76 evidence](evidence/dev-qa/readiness-batch76-2026-11-22.md).

## Proposed Samvad API contract

Paths are relative to /api/v1. Public resolution and Host pilot owner routes
below remain **planned**. Caller owner reads, Admin exception investigation,
gated single-beneficiary approval and the operational summary are implemented
in batches 89–92. Internal Caller registration,
reservation, qualification, reward and source processing now exist behind the
closed readiness prerequisite; they do not enable enrollment. Batch 75 added the private Admin foundation:
`GET /admin/referral-campaigns`, `GET /admin/referral-campaigns/:id/versions` and
`POST /admin/referral-campaigns/:id/pause`. Batch 77 also implements protected
`POST /referrals/me/code` for stable Caller identity with disabled offer/sharing
flags. See the [Caller code guide](referrals-caller-codes.md). Existing registration and legacy
statistics remain as described above. The summary route returns saved budget and
materialized Caller counts, with explicit unavailable states for absent, partial
or corrupt metadata. It does not certify financial reconciliation. See the
[summary and initialization guide](referrals-admin-summary.md).

| Method and path                                                                | Access                                   | Response or action                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST /referrals/validate                                                       | Public or pre-registration, rate-limited | Accept normalized code and intended invitee role. Return valid, invalid, expired, wrong-role, or unavailable; public campaign terms; no private account details. Final registration revalidates.                                                  |
| GET /referrals/invitations/resolve?code=...                                    | Public, rate-limited                     | Return safe deep-link destination, track, active offer, and normalized code. Do not reveal private inviter details.                                                                                                                               |
| Existing POST /auth/register/caller and /auth/register/host                    | Authenticated                            | Accept the optional code as today, but resolve the registry/campaign and persist one immutable attribution in the same transaction as profile creation. Duplicate registration returns the existing profile and does not reserve or credit again. |
| GET /referrals/me/overview                                                     | Signed-in Caller or Host                 | Return own code, share link/message, current offer, applied code, own reward progress, summary counts, and server-authored rule text.                                                                                                             |
| GET /referrals/me/history?cursor=...&limit=...                                 | Signed-in owner                          | Return a bounded page of masked referral records, stable sort, and nullable nextCursor.                                                                                                                                                           |
| GET /referrals/me/history/:id                                                  | Signed-in owner                          | Return the case timeline, both reward states as applicable, review notice, and real wallet/earnings transaction IDs. Never expose another user's record.                                                                                          |
| Existing GET /referrals/stats                                                  | Host, compatibility                      | Keep the route while deriving accurate bounded/aggregated Host figures from the new records. Do not use “invites sent” for a count of signups.                                                                                                    |
| GET /admin/referrals/summary and /admin/referral-campaigns                     | ADMIN                                    | Return track metrics, current version, reserved/paid/remaining budget, and pause state.                                                                                                                                                           |
| GET /admin/referrals/review?status=...&cursor=... and GET /admin/referrals/:id | ADMIN                                    | Paginated exception queue and evidence-backed detail with masked user data. Disable shared caching.                                                                                                                                               |
| POST /admin/referrals/:id/resolve                                              | ADMIN                                    | Accept approve/reject, required reason, and expected version. Return conflict for stale/already-resolved cases. Revalidate and credit on approval; never accept an arbitrary amount from the browser.                                             |
| POST /admin/referral-campaigns/:id/pause                                       | ADMIN                                    | Require reason and audit actor; block new attribution but continue previously promised obligations and reconciliation.                                                                                                                            |

Use existing error conventions for invalid codes, ownership, conflicts, rate limits, and service failures. Keep public resolution separate from protected history endpoints so adding a public route does not weaken JWT guards. Reuse Samvad token refresh on mobile and cancel stale requests after account switching.

## Mobile changes, keeping the existing design

- **Onboarding referral entry:** Validate role-specific codes, retain the draft across OTP/restart, handle offline and unavailable validation honestly, and rely on registration for final attribution. No retroactive application.
- **Shared link and cold start:** Use the backend-provided HTTPS/app link, resolve it before routing, preserve the code until signup completes, and show retry/invalid/expired states. Verify Android and iOS link association before sharing a public URL.
- **Caller overview and detail:** Replace generated codes, mock history, mock ₹100 cards, and mock-service copy. Show the ₹15 welcome credit separately from the referral offer. Render server milestones for the invited Caller's ₹10 and referrer's ₹20, paginated history, review notices, and only real transaction links. Replace the fixed five-step contract where the approved ₹100 milestone does not fit.
- **Host Referrals:** Bind real code, link, attributed signups, qualified referrals, pending/rewarded amounts, and bounded progress history. Make Copy actually copy; reuse the current haptics and components. Change “Invites sent” to “Joined through your code” because the app cannot verify external delivery.
- **Shared behavior:** Keep layout, theme, and navigation; show loading, empty, offline, retry, expired, and paused-offer states. Scope cache and locally stored celebration state by account. No production mock fallback.

## Admin changes and operational workflow

Implemented campaign controls in batch 78: the dedicated Referrals sidebar/tab
reads saved campaigns and version pages and pauses with a required reason and
expected revision. Requests are authenticated, cancellable, bounded and scoped
to the mounted Admin view. No global dashboard referral fetch or mock fallback
was added. Existing table/form/refresh styles are reused. Batches 90–92 connect
the exception queue/detail, gated approval and operational summary using those
same styles. Rejection and paid-recovery actions remain pending their policy
answers; initialization is an operator task, never an Admin page GET side effect.

The page needs a summary of attributed, progressing, qualified, held, rewarded, rejected, and expired cases; reserved and paid liability; and remaining budget. The queue displays only flagged exceptions by default. Detail includes track and campaign version, masked account IDs, registration/approval times, captured recharge evidence, cash-funded spend/minutes, deadline, hold reason, and ledger references. An admin approves or rejects with a required reason and confirmation. Concurrent decisions must not produce two credits.

Reuse the existing ADMIN guard and AuditLog for actor, action, reason, referral ID, campaign version, time, and resulting ledger ID. The current backend exposes one ADMIN role rather than a finer referral-finance permission; add a narrower permission before launch if operations requires separation of duties. Never place raw payment credentials or private identity evidence in the referral table or audit details.

Keep Host KYC approval, Safety Moderation, Support, Bonus Campaigns, and Payout Review as separate workflows. Host approval feeds referral eligibility; safety decisions can flag an account; Host rewards use the existing earnings/withdrawal flow. The current Bonus Campaigns page controls call payout bonuses and must not silently become the referral campaign editor.

For the pilot, admins can read versioned terms and pause new attributions. An editor to create future versions, change amounts, or increase budget is deferred. Any later editor must create a new version and audit the change rather than mutate terms already promised.

## Reliability, scale, and monitoring

- Use MongoDB transactions and unique indexes for attribution, budget reservation, and ledger credit. A queue job may run more than once; stable idempotency keys and state rechecks make the result exactly once at the ledger boundary.
- A queue publish after commit can be lost. Use a durable work marker/outbox in MongoDB or a bounded reconciliation scan so committed payment/call events are eventually processed without relying on a fire-and-forget callback. The historical PostgreSQL ADR is not proof that a MongoDB outbox exists here.
- Replace unbounded Host referral and transaction reads with indexed counts/aggregates and cursor pages. Keep admin queues and mobile history bounded.
- Record aggregate counts and age of unprocessed milestones, held reviews, reward failures, budget reservations, and reconciliation mismatches. Alert on backlog or duplicate-credit attempts without logging tokens, phone numbers, raw payment identifiers, or unnecessary personal data.
- Rollback means pause new attributions and new campaign versions while retaining audit, history, promised rewards, and reconciliation. Do not delete records or silently revoke a promised reward.

## Test and acceptance plan for later implementation

| Layer                    | Required cases                                                                                                                                                                                                                                                                                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Business-rule unit tests | Same-role eligibility, immutable attribution, deadlines, captured recharge, cash-only spend, mixed promo/cash calls, proportional paid seconds, campaign version, cap, expiry, and each beneficiary's independent reward state.                                                                                                                       |
| Backend integration      | MongoDB transaction rollback, unique indexes, concurrent registration/qualification/admin decisions, duplicate payment/call events, lost-response retries, idempotent ledger credits, budget reservation/release, reversals, and reconciliation. Use isolated disposable MongoDB/Redis.                                                               |
| API/security             | JWT and ADMIN guards, owner-only history/detail, public endpoint rate limits, input validation, masked data, cursor bounds, 409 stale decisions, and no arbitrary admin credit amount.                                                                                                                                                                |
| Mobile/admin             | Code validation and cold-start link, both reward timelines, account switching, offline/retry/empty states, clipboard/share behavior, real transaction navigation, review queue and confirmation, and preserved visual layout.                                                                                                                         |
| End to end               | Two disposable Caller accounts and two disposable Host accounts, using multiple emulators and an approved sandbox: sign up through links, recharge via sandbox, complete paid calls, approve Host application, reach milestones, inspect ledger and admin queue, restart/switch accounts, and capture screenshots. No production data or real orders. |

The implementation is complete only when the agreed reward states match the actual database and ledger, the Host and Caller screens contain no mock referral data in connected mode, admin exceptions can be resolved once with audit, and all relevant checks and the sandbox journey pass. Source tests and builds alone do not establish this end-to-end result.

## Inputs to fix before enabling the pilot

The product direction and reward amounts are agreed. The clarified operating
values are a ₹250 total Caller campaign budget and a maximum of 100 rewarded
referrals per referrer for each track. Full-pair reservation costs ₹30 per Caller
referral, so this budget supports eight complete pairs with ₹10 left; the global
budget still overrides the larger per-referrer cap. These are approved planning
values, not a configured or activated campaign. Effective dates remain unset.

The Host total budget is ₹100. It cannot fund the unchanged ₹100 + ₹100 pair;
configuration correctly rejects a Host campaign below ₹200. The user explicitly
chose to keep Host referrals disabled with that budget. Do not provision a Host
pilot, halve its rewards or spend beyond budget. Any future Host enablement needs
a new approved budget and complete accounting/acceptance. The cumulative ₹250
review rule above is confirmed and enforced by the gated Caller reward engine.
Legacy treatment waits for the approved inventory. The public HTTPS domain is
explicitly not ready; keep sharing unavailable. Store approved values as versioned
campaign configuration; never silently default to unlimited spend. Connect and
verify refund/chargeback provenance before exposing the offer.

Before implementing reservation expiry, resolve the maximum wait for Host
approval: the approved 60-day earning clock starts at approval, but a never-approved
application would otherwise reserve liability indefinitely. Do not invent an
application-expiry rule or consume the Host's approved earning window early.

Continue backend accounting and data integrity, then Admin and mobile integration,
with the acceptance plan above. Keep the pilot disabled while its rules,
accounting and required acceptance remain incomplete.

## Implementation checkpoint — 2026-11-23, batch 84

Caller reward accounting now exists behind the closed readiness prerequisite.
The issuer uses current owned payment/call/financial evidence in the same
transaction as promotional wallet credit, immutable role receipts, paid/reserved
liability and referrer/cumulative counters. Milestone timestamps use proven
committed receipt times; they do not claim an exact provider capture timestamp.
The invitee milestone is the later qualifying recharge or first cash-call
receipt, and the referrer milestone is the receipt crossing ₹100 cash spend.
Processing after the earning deadline preserves already-earned milestones.

The ₹250 beneficiary review threshold is implemented across both roles and all
campaign versions, including an exact-equality boundary and retained reservation
when the next reward would exceed the limit. Missing or inconsistent receipts or
counters do not become a guessed lower total. Duplicate/concurrent delivery cannot
grant twice. Pausing preserves existing promised obligations. Capacity and source
review keep a pending promise reserved. Later financial review can invalidate
qualification without automatically clawing back a paid reward or creating debt.

Next engineering: durable scheduling, source refresh outside transactions,
expiry/release, reversal/recovery policy and reconciliation, auditable Admin
exception decisions and mobile reward state. No enrollment activation, legacy
promise migration, public sharing or UI change occurred. The Host ₹100 campaign
stays disabled and its ₹100 plus ₹100 offer stays intact. See
[configuration](referrals-campaign-configuration.md) and
[evidence](evidence/dev-qa/readiness-batch84-2026-11-23.md).

## Processing and earning-window completion — batch 85

The existing scheduler now contains a gated Caller processor with database
leases, stable due ordering, bounded cycles, persisted retries and safe heartbeat
logs. Original registration creates its work metadata transactionally. Capture
refresh uses the existing authenticated payment adapter outside wallet
transactions and preserves the original private confirmation bound. The issuer
checks the lease at both ends of its current-evidence transaction.

Per-beneficiary expiry records release only a proven unearned obligation after
the original deadline. Paid, reserved and released amounts conserve the saved
pair total. Earned or uncertain promises retain the proper payable/review state;
capacity does not become forfeiture. Unsettled calls block automatic release,
while completed non-billable attempts do not. Release rollback/replay and stale
owner/post-commit retry cases are covered with disposable database data.

The prerequisite remains closed. Event wakeups/reversal invalidation, recovery
policy and reconciliation, Admin exception actions and mobile histories remain
engineering work. Inventory any foundation work metadata and legacy promises,
apply reviewed indexes, and verify backlog/provider/native behavior before
activation. No new UI, public endpoint, budget, Host reward amount or closure
policy was introduced. See [batch 85 evidence](evidence/dev-qa/readiness-batch85-2026-11-23.md).

## Source-driven processing and paid invalidation — batch 86

Actual capture/proof changes, call completion, signed financial intake and
financial projection now write a durable source outbox. Transactional sources
save it with their existing database work; non-billable terminal completion uses
its existing durable retry marker. Failed delivery cannot become an acknowledged
but lost wakeup. Immutable event keys bind source version and original owner,
and the bounded consumer advances private attribution wake revisions atomically.
Lease ownership stays intact; a wake arriving after reward commit but before
worker completion schedules current evidence again instead of losing the hint.

Current evidence that no longer supports a paid reward opens a retained recovery
review over verified paid receipts. Unpaid sibling promises remain reserved and
held; paid history, promotional balances and gross totals remain unchanged.
Evidence becoming clear does not silently approve or close a review. Existing
M10 cash/debt projection remains separate from an unapproved referral clawback.
No automatic consumed-promo recovery, debt or Host clawback was added.

The connected fixture exercises real registration HTTP/JWT, payment verification,
call billing, source delivery, reward credit and signed dispute/projection against
disposable MongoDB. Provider/media/Redis/outbound-delivery boundaries are controlled;
this is not a physical call, native checkout or external provider acceptance run.

Remaining engineering includes account/safety invalidation for either party,
historical reconciliation, reviewed recovery decisions,
Admin exception detail/actions and owner-only mobile histories. Apply reviewed
indexes and inventory job metadata and legacy promises before any initialization
or activation. Effective dates/public domain and representative workload,
supported-client, Redis and provider/native acceptance remain open. Host referrals
remain disabled at ₹100; existing UI, promises and closure forfeiture stay intact.
See [batch 86 evidence](evidence/dev-qa/readiness-batch86-2026-11-23.md).

The source audit found no current production call-refund writer. Historical
isRefunded flags and any future approved refund workflow still require coverage;
this does not authorize inventing a call-refund business policy. Account-event
fanout must use bounded indexed traversal, including referrer-side promises.

## Account and safety invalidation — batch 87

Current Caller closure, safety-ban and verified legacy-ban recovery transactions
now save account source events. They wake both the invited promise and promises
owned by that referrer, using a compatibility index, 25-row pages and a durable
native cursor. Checkpoint and work wakeups commit together; restart, duplicate
delivery and page failure do not repeat earlier wake revisions or steal a lease.
The original deletion/forfeiture, debt, safety authority and call-settlement rules
remain. New event failure rolls the source change back; disabled readiness does
no referral lookup or write. No public route, UI or navigation was added.

The regression first reproduced a successful paid-referrer deletion leaving its
promise unscheduled. Connected tests now cover both parties, all seven Admin
roles, source rollback, verified legacy recovery, page failure/restart/concurrency,
preserved leases, unsafe index/progress metadata and old ordinary-event replay.
The module-graph check also resolves real Admin/Auth/Calls dependencies. Its
root configuration mirrors AppModule's global configuration with synthetic
values; environment files are not read. Provider/Redis/native delivery remains a
controlled test boundary, not external acceptance.

Existing paid review stays open and uncertain unpaid promises remain reserved;
closing or banning an account does not silently choose a referral recovery,
expiry or debt policy. Historical reconciliation/legacy promises, approved
operator decisions and Admin/mobile reward screens remain engineering work.
Apply reviewed indexes and work/event metadata rollout, establish dates/domain
and finish representative workload/alert/Redis/provider/native acceptance before
activation. The Host ₹100 track stays disabled with its promised pair unchanged.
See [batch 87 evidence](evidence/dev-qa/readiness-batch87-2026-11-23.md).

## Historical Caller inventory — batch 88

The approved read-only integrity CLI now inventories saved Caller pilot promises,
work/source metadata, immutable registration/terms evidence, paired promotional
receipts, gross beneficiary totals and reserved/rewarded referrer slots. It
reports missing or conflicting evidence without creating absent collections,
backfilling work, resetting counters or changing balances. Root drift/unsafe
evidence prevents a successful liability comparison; every result still declares
financial reconciliation and operator review unproven. The existing legacy
inventory remains part of the same opt-in command. See the
[Caller runbook](referrals-caller-reconciliation.md).

Source retry/wake boundary defects are corrected. Malformed retries retain review
metadata and no longer prevent healthy later events from running. Failure writes
are fenced against the observed version and counter so they cannot overwrite a
more recent page. Counter limits do not authorize a reset or financial repair.

This supplies tooling, not an actual historical inventory review or recovery
decision. The hard readiness gate stays closed, Host referrals stay disabled at
₹100 with their promised pair unchanged, and UI/navigation remains. Finish
approved snapshot/promise review, consumed-credit/operator decisions, Admin
exception actions and owner-only mobile reward history, dates/domain, controlled
index/work rollout and workload/alert/Redis/provider/native acceptance before
activation. See [batch 88 evidence](evidence/dev-qa/readiness-batch88-2026-11-23.md).

## Owner-only Caller history — batch 89

Added authenticated /referrals/me overview/history/detail reads over saved Caller
pilot promises. They reuse owner indexes and batch reward/ledger/wallet proof
lookups, returning at most 20 records with stable pagination. Missing/foreign
records share a 404 response. No counterpart identity, private source reason or
financial total is exposed, and only the current beneficiary's verified wallet
receipt is linked. Reads do not mutate financial/work state or call providers.

The existing Caller screens now use these real contracts and Samvad session
refresh/cancellation instead of prototype customer paths and invented codes.
Saved offer amounts/rules, joining progress, review notices, history and own
receipt navigation keep the existing styles/layout. A later-page error retains
loaded rows. Sharing remains disabled in the screen and connected actions.
Celebration state is scoped to each account. No pilot activation, legacy promise
conversion, money repair or policy decision occurs. See the
[Caller history runbook](referrals-caller-history.md) and
[batch 89 evidence](evidence/dev-qa/readiness-batch89-2026-11-23.md).

## Admin exception investigation — batch 90

The existing Referrals tab now includes paged held, paid recovery and processing
exception observations, masked accounts and saved case evidence. All seven Admin
roles can investigate through current saved accounts/sessions. The authenticated
GET /admin/referrals/review and /admin/referrals/:id contracts reject identity or
financial assertions and use no-store responses. The queue returns at most 20
cases with explicit orphan/unproven warnings; counts describe loaded pages only.
Detail reuses Caller receipt/attribution/wallet-owner proof without exposing other
identities or private reason text. Corrupt evidence stays unproven; database
failures fail the request. No GET changes source/work state, reservations or money.

Three reviewed ordinary simple-collation indexes support bounded queue lanes.
Production startup checks exact metadata without creating them. Rollout requires
separate reviewed index provisioning; no production migration was run. Existing
Admin table/card/button styles and campaign controls remain. Tests cover actual
JWT/HTTP/MongoDB, owner compatibility, strict client/store/rendering behavior and
connected Admin acceptance. See [the investigation guide](referrals-admin-exceptions.md)
and [batch 90 evidence](evidence/dev-qa/readiness-batch90-2026-11-23.md).

Decision controls remain unavailable. Unpaid rejection/reservation semantics and
consumed-credit recovery policy need answers before dependent writes; fresh
eligibility/budget/session checks, audited idempotent decisions, historical
promise review/reconciliation and rollout/acceptance remain. The application
gate stays hard closed and Host referrals stay disabled at ₹100, preserving the
promised ₹100 plus ₹100 pair. Investigation consistency is not reward approval.

## Audited Caller reward approval — batch 91

The protected resolve contract now accepts APPROVE for one explicitly selected
held beneficiary, with a required reason, expected case/reward revisions and a
stable request key. The current saved Admin/session is fenced inside the same
transaction as fresh source qualification, campaign/budget/counter checks,
promotional receipt and audit. It reuses the automatic reward engine. A threshold
review can be approved, but unknown eligibility, retained paid recovery, stale
state, full wallets or unsafe accounting cannot be overridden. Only the selected
reward is processed; original amounts, Host earnings and closure rules remain.

Identical retries prove their saved audit and ledger before acknowledging the
same grant. Canonical intent hashing ignores JSON property ordering and binds a
key across cases; different or corrupt decisions fail. Concurrent decisions
cannot repeat the grant, and an audit failure rolls accounting and source refresh
back. The existing AuditLog primary key provides retry identity without a new
collection or index. The Admin form reuses existing design and fixes its reason/
key after an attempt, cancels stopped views and refreshes after confirmation.

The new availability flag requires a consistent held case and safe revisions;
old responses remain readable with actions disabled. Normal readiness remains
hard false, so this implementation does not expose an enabled pilot. Rejection
and paid recovery remain unavailable pending their policy answers. Historical
review/reconciliation, global summaries, dates/domain and controlled rollout/
acceptance remain. See [the approval guide](referrals-admin-approval.md) and
[batch 91 evidence](evidence/dev-qa/readiness-batch91-2026-11-23.md).

## Transactional Caller summaries — batch 92

GET /admin/referrals/summary now reads saved budgets and versioned Caller
operational counts without counting every attribution on each refresh. The
registration, qualification and reward transactions maintain a per-case
projection and campaign aggregate atomically. Retries and repeated snapshots
do not count a case twice. Source/credit updates roll back if an initialized
counter cannot be maintained. Counts span versions within the campaign and
distinguish saved qualification, financial case and beneficiary reward states.
Rejected remains unavailable, and financial reconciliation remains unverified.

The existing Admin page renders the summary, bounded due/failure observations,
loading/error/stale data and explicit unavailable states. A confirmed approval
refreshes the summary. It does not expose account identities or private reasons.
Mobile screens, navigation, reward amounts and account-closure rules remain.

Old campaigns with no summary do not become zero cards. A read-only-by-default
operator can explicitly initialize missing metadata in ten-case transactions
with atomic epoch/cursor checkpoints and safe resume. It verifies saved evidence
and required indexes, performs no DDL, and does not reset an existing summary,
repair money or activate an offer. Two reviewed ordinary indexes and compatible
writers must be provisioned before controlled rollout. The actual command is
tested only against disposable loopback MongoDB.

See the [summary runbook](referrals-admin-summary.md) and
[batch 92 evidence](evidence/dev-qa/readiness-batch92-2026-11-23.md). Unpaid rejection,
paid recovery, actual historical promise review and financial reconciliation,
effective dates/public domain, reviewed rollout and workload/alert/Redis/provider/
browser/device acceptance remain. Caller readiness stays hard false; Host
referrals stay disabled at the approved ₹100 budget with their promised pair
unchanged. M20 and the whole product are not release ready.
