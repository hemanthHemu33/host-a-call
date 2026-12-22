# Caller referral decisions, recovery and invitations

Development contract, 2026-12-05. No live configuration, data migration, invitation delivery or production operation was performed.

## Decisions

The existing `POST /admin/referrals/:id/resolve` accepts `APPROVE`, `REJECT` and `RECOVER`, a beneficiary, current case/reward revisions, a UUID request key and a 10–500 character reason. Existing persisted Admin/session authorization remains authoritative. `RECOVER` additionally requires `reversalConfirmed: true`. The existing exception details display the available actions using the current theme. A failed response locks the original intent for safe retry.

- Rejecting an unpaid reward makes it permanently `HELD` with `ADMIN_REJECTED`, an audit reference and rejection time. The worker cannot automatically approve or expire it. Its budget reservation remains. Rejecting both rewards retains the referral's slot under the existing limit.
- A paid reward can be recovered only after an open recovery review, fresh qualification evidence and an Admin's explicit confirmation of reversed activity. Program pause does not prevent resolving an existing review.
- Recovery removes only the proven unused promotional credit belonging to that reward. It records an immutable `PROMO_RECOVERY` receipt, including zero recovery, and links it to the original credit. Exact replay cannot recover a subsequent grant.
- Spent or unproven credit remains visible for Admin review. Cash, cash debt, pending cash restoration and Host earnings are unaffected. Original paid receipts and cumulative program accounting remain intact.

## Promotional attribution

The wallet stores bounded, validated remaining grant lots, updated within the existing transaction boundary. New promotional credits append a lot; promotional call charges consume lots in credit order. The sum must equal the promotional wallet balance. Account closure clears the lots with the balance.

Old balances without lot evidence remain a separate `legacy-unattributed` lot. They are never attributed to a later reward. An old reward without proof receives `LEGACY_UNPROVEN` recovery attribution and requires review rather than an automatic deduction. There is no speculative backfill of production balances.

Caller wallet responses include the recovery amount and review amount without exposing internal metadata. The mobile transaction page uses the existing layout to show the promotional deduction and remaining review amount.

## Invitation configuration

Caller processing/sharing requires all of the following:

1. `REFERRAL_CALLER_ENABLED=true`.
2. A valid approved `REFERRAL_INVITATION_ORIGIN`: a canonical HTTPS public domain origin with no credentials, non-default port, path, query or fragment. Local/reserved internal hosts and IP literals are refused.
3. The approved Caller campaign definition in the existing `REFERRAL_PILOT_DRAFTS_JSON` configuration, with explicit approved dates, the saved current activation, eligible budget and the current policy version. Its existing Admin lifecycle remains in use.
4. The existing mobile `EXPO_PUBLIC_CONNECTO_DEEP_LINK_HOST` configured for the same approved domain, with the web landing route and platform association files provisioned in the approved environment.

No domain or dates have been fabricated. Missing configuration keeps the program unavailable. Host pilot referrals remain disabled.

The public no-store `GET /referrals/invites/:code` uses bounded indexed queries, verifies an active Caller owner and returns no inviter identity. Its Redis-backed per-IP limit is 20 checks per minute and fails closed if rate-limit storage is unavailable. Maintenance and the remote referral flag also apply. A resolved link routes through the existing mobile referral capture/onboarding flow. The signup code screen checks the public Caller invitation before showing pending qualification; invalid/disabled codes and lookup outages cannot become successful validation. A prefilled code remains editable and clearing it permits signup without a referral.

The mobile copy/share actions re-read the current owned offer, validate the matching code/link/message and recheck feature availability before using the existing native clipboard/share controls. They do not automatically send invitations. A shared link does not reserve funds or guarantee a reward; registration and qualifying activity retain the authoritative accounting checks.

## Verification

See `docs/evidence/dev-qa/development-2026-12-05-progress.md` and the `development-2026-12-05-m20-*`, `wallet-mongo-final` and combined regression logs. Owned disposable database tests cover concurrency, replay, rollback, ownership, reserved budget, retained referral counts, legacy credit and spent-credit review. Browser component checks use synthetic loopback responses separately from the database/HTTP tests.

Production index provisioning, approved campaign/domain values, associated-domain installation and real device/provider acceptance remain release tasks.
