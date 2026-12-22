# Caller referral codes and onboarding persistence

Status: M20 identity step, readiness batch 77, 2026-11-22. Caller code issuance is
connected to backend registration and a protected API. The mobile API client is
ready, but the Referrals screens/reward pipeline are not connected. No existing
screen, design or navigation changed. Host referrals remain disabled by the
user's explicit ₹100-budget decision. No campaign configuration was activated.

## Stored identity and registration

`referral_codes` stores an immutable canonical lowercase string `ownerId`, role
`CALLER`, unique code and server `createdAt`. Codes use Node cryptographic
`randomInt(36 ** 8)` and the format `SAMVAD-C-XXXXXXXX`, with eight uppercase
base-36 characters. They contain no phone, profile name or locally derived ID.
Host-generated six-character codes keep their existing format and values.

New Caller registration creates its code in the same MongoDB transaction as
profile/welcome-credit persistence and backend-session reissue. Code conflicts
retry the complete transaction at most five times; they do not continue inside
an aborted transaction or repeat welcome credit. Role updates are replayable
database operations. Existing-profile retries keep their saved attribution/code
and issue no new welcome credit. Existing financial-identity preparation stays
in its established flow. Closed-account welcome/forfeiture rules remain.

Native ownership reads refuse ambiguous/unproven accounts, profiles and registry
records. Account/profile version fences serialize against restrictions and
ownership changes without changing public edit timestamps for code provisioning.
Opposite-role existence checks use the existing ownership index and native
BSON/string/case handling; a legacy string owner cannot bypass the one-role rule.

All legacy Host codes, including noncanonical case, remain reserved before a
Caller candidate can be claimed. A later conflict with an already-issued Caller
code requires data review; it cannot silently rotate or transfer that identity.
Unknown/invalid stored fields return a safe availability failure. No backfill,
code rewrite, legacy commission change or data repair ran.

## Protected API and mobile client

`POST /api/v1/referrals/me/code` accepts exactly an empty JSON object `{}` and no
query assertions. The owner comes from current Caller authentication. Host/Admin
access is forbidden. It idempotently allocates or returns that Caller's stored
code, allowing old accounts to provision without replaying onboarding.

Success is 201 with exactly these fields:

```json
{
  "code": "SAMVAD-C-XXXXXXXX",
  "role": "CALLER",
  "programAvailable": false,
  "sharingAvailable": false,
  "shareUrl": null
}
```

The format above illustrates the response, not a fixture/fallback used by the app.
The saved code is authoritative. Responses use private/no-store/max-age=0.
Code allocation alone creates no attribution, budget reservation, qualification
or reward. Current registration still accepts only its legacy Host-code contract;
new Caller codes must not be shared or advertised before the pilot paths exist.

The API rechecks the backend's current/newest device policy inside the transaction,
then fences the owned unexpired session and current account/profile. A device
superseded after the JWT guard cannot allocate a code even if its session row is
still present. Registration uses its established transactional session reissue
before commit. Exact owned retries return the same code; no browser owner, code,
budget or campaign selection is accepted.

Invalid body/query returns 400, missing/expired/superseded authentication 401,
wrong role/restricted account/incomplete onboarding 403, and unproven data,
storage failure or collision exhaustion a generic 503. No raw driver values,
private registry metadata or internal owner/session IDs enter successful output.

`ensureSamvadCallerReferralCode` uses the existing mobile authenticated request
transport with the supplied token, cancellation and no-store options. It strictly
validates the stored format and disabled flags, propagates errors, and provides
no generated/mock code or automatic write retry. It is a stateless low-level
client; future screen hooks must preserve existing account-scoped cache/session
guards. Supported clients must evolve together before flags or response fields
change. No existing screen is connected to this partial offer yet.

## Index rollout and compatibility

Before deploying this backend version, provision the following additive indexes
through approved rollout. They must be full, visible, non-sparse, non-partial and
use the existing compatibility collation (`en`, strength 2, standard compatibility
options). Production startup checks metadata and creates none of them.

| Collection       | New index                     | Ordered key      | Unique |
| ---------------- | ----------------------------- | ---------------- | ------ |
| `referral_codes` | `referral_code_owner_unique`  | `ownerId:1`      | Yes    |
| `referral_codes` | `referral_code_value_unique`  | `code:1`         | Yes    |
| `hostprofiles`   | `referral_legacy_code_compat` | `referralCode:1` | No     |

The original Host `referralCode_1` unique/simple index stays. The service also
requires the existing Caller/Host `campaign_profile_owner_compat` indexes and
full unique/simple AuthSession `sessionId_1`. Existing campaign/legacy gates still
apply. App startup refuses missing/unsafe metadata even while rewards are off.
AuthModule now imports the Referrals providers, so coordinate this rollout with
registration. No production index/configuration/data operation ran.

Reads use bounded projected candidates and reviewed hints, with five-second
server execution limits. Transactions use the existing ten-second driver budget
and at most five allocation attempts. These are component limits, not a whole
request/network/pool deadline or fleet-capacity certificate. Crypto collision
recovery and concurrent owner serialization are exercised locally; actual workload
acceptance remains.

Rollback retains codes and indexes; older backends can leave new accounts without
a code. The idempotent endpoint repairs absence after a compatible backend returns.
Do not delete/reassign identities, normalize legacy records or drop indexes as a
rollback step. Closed accounts keep their reserved identities; active-account
checks must also govern future invitation acceptance. Re-registration follows the
existing account/financial-identity rules and never transfers an old code.

## Audit and remaining work

The existing read-only integrity audit now checks registry owner/role/format/time
and masked normalized code conflicts. Its collection map includes `referral_codes`.
No raw code is printed in findings. Its observations are not financial or
historical-promise certification.

Still required: version the final approved reward/review rules with attribution;
implement code validation/resolution, immutable signup attribution, full-pair
budget reservation, payment/call/reversal provenance, idempotent rewards,
reconciliation and exception decisions; integrate the existing screens and finish
controlled rollout/runtime acceptance. Caller dates and public domain are unset.
The recovery rule for already-spent referral credit after reversal is awaiting
clarification. Keep the pilot disabled while those paths remain incomplete.

See [Referrals plan](referrals-integration-plan.md) and
[batch 77 evidence](evidence/dev-qa/readiness-batch77-2026-11-22.md).
