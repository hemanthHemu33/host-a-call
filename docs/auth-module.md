# Authentication module

The configured mobile route root is `apps/mobile/src/app`; its index renders
`features/auth/AuthScreens`' bootstrap. Authentication uses the native Firebase
Phone Auth SDK for SMS delivery and OTP confirmation, then the Samvad API for
identity exchange and business state. `src/samvad-app` is a preserved alternate
route tree, not the configured entrypoint. This document describes verified code
paths as of 2026-11-20 and labels implementation gaps separately.

## Sign-in sequence

1. The app validates and normalizes a 10-digit Indian phone number.
2. The connected adapter calls `POST /auth/otp/send` before asking Firebase to
   send. A Redis guard atomically reserves at most four sends per normalized
   phone number in 15 minutes, with a 30-second cooldown. That is the initial
   request and three resends. Separate IP quotas also apply. The receipt includes
   the actual remaining resend allowance. The provider itself returns metadata;
   Firebase still owns SMS delivery.
3. Firebase sends and confirms the SMS OTP in the native app.
4. The app sends the Firebase ID token, installation fingerprint and any
   already-authorized native push token to
   `POST /auth/otp/verify`.
5. The API verifies the Firebase token and phone-number binding, checks account
   state, creates or updates the user, creates a device-aware server session,
   and returns rotating access and refresh tokens.
6. New users enter their date of birth in the established onboarding profile
   flow. Client validation rejects under-18 dates; the API validates age again
   before registration and stores DOB in the role profile. Pending Host
   application restoration uses backend state rather than a completed local draft.

## Session and device lifecycle

- Access tokens are short lived. A 401 triggers one refresh-token rotation and
  one retry. Refresh-token replay fails because only a SHA-256 hash of the latest
  token is stored per session.
- `POST /auth/logout` revokes current mobile authorization and records the billing
  cutoff for an affected active call. Existing ENDING recovery settles it without
  charging for recovery delay. Admin logout stays independent.
- `POST /auth/device` and `POST /auth/device-token` synchronize the current
  authenticated device/context. Notification installations also have their own
  module endpoints.
- `GET /auth/sessions`, `DELETE /auth/sessions/:sessionId` and
  `POST /auth/logout-all` are now registered for Caller/Host only. New sign-in
  replaces prior mobile sessions; JWT and refresh check the current anchor.
  Registration reissues the same session and retains its absolute expiry. The
  active mobile Settings screen/clients and global invalid-session handling still
  need integration. `DELETE /auth/device-token` is still not registered; do not
  assume older helpers prove that operation exists.
- Startup restoration validates the backend session. Connectivity/server errors
  use the existing retry state and retain credentials; invalid or unavailable
  identities require sign-in. Shared refresh and session-version guards prevent
  stale requests from replacing or clearing a newer login.
- Native Firebase challenges use a generation guard: older SMS, confirmation and
  token responses cannot replace a newer challenge or restore one after clear.
  A successfully confirmed Firebase identity remains retryable if only the
  backend exchange fails. Active login/OTP attempts abort on navigation blur or
  unmount; cancellation is checked between preflight, native SMS/confirmation,
  device lookup, identity exchange, restoration and persistence. An older
  preflight cannot start SMS after a newer request. Cancellation cannot recall
  an SMS or roll back a server operation that already completed.

## OTP admission and failure behavior

Send and identity-exchange admission use separate atomic Redis operations.
Identity exchange allows ten attempts per phone in 15 minutes. IP defaults are
300 send requests and 600 exchanges per 15 minutes; configure
`OTP_SEND_MAX_PER_IP` and `OTP_VERIFY_MAX_PER_IP` as decimal integers from 1 to
10,000. These aggregate defaults require deployment-specific capacity review.
All attempts count toward IP admission, including rejected phone cooldowns.
Cooldown rejections do not consume another phone send allowance.

The API uses SHA-256-derived phone/IP key components with expiring counters;
these are pseudonymous identifiers, not anonymous data. Redis failure, invalid
counter state or a three-second command deadline fails closed with safe HTTP 503.
HTTP 429 includes bounded `retryAfterSeconds` and `Retry-After`; admission
responses are not cacheable. The mobile app validates send receipts, applies a
15-second HTTP deadline, and uses the existing buttons/countdown/error copy for
429 and 503. It does not automatically retry SMS or identity exchange.

`HTTP_TRUSTED_PROXY_CIDRS` is empty/disabled by default. Only configure exact
trusted ingress IPs/CIDRs; arbitrary forwarded headers are ignored without that
configuration. Wildcards, boolean/hop-count forms and all-address CIDRs fail
startup validation. Configure the real ingress before using an IP quota behind
a proxy. These API controls do not govern direct Firebase SDK traffic: Firebase
project SMS limits and native app-verification controls still require acceptance.
The six real-Redis concurrency/expiry regressions are present but remain untested
while Redis acceptance is deferred.

The existing bootstrap is now the sole startup snapshot-restoration path; the
root layout no longer independently hydrates unverified local credentials.
Navigation and the account store publish the same verified snapshot after
persistence. Protected cold starts use the existing bootstrap route; allowed
static destinations survive session validation and sign-in, and public referral
ingress remains available. The existing manifest-path representation still needs
follow-up for concrete dynamic deep-link parameters in M07; these unit tests do
not certify a native notification/referral launch.

Snapshot saves and clears are serialized. A cancelled native write removes its
own value before a newer queued snapshot can write. Token cleanup uses the owning
session version and cannot clear a newer login. Offline restoration still retains
credentials for retry. Native secure-storage failures and already-completed
server sign-ins require operational handling; local cancellation is not a server
session revocation mechanism. Phone proof replay protection, newest-device
controls and terminal session invalidation are now implemented. The full device
workflow and acceptance gates remain in the
[device-session plan](device-session-management.md).

## Account state and deletion

The backend checks current account status, session ownership and role before
protected operations. The mobile router uses the existing account-status and
retry screens. Do not assume a future session-management
endpoint or a particular error metadata field exists merely because an older
client helper describes it; current controller/service behavior is authoritative.

The active self-service contracts are `GET`/`POST /auth/caller/account/deletion`
and `GET`/`POST /auth/host/account/deletion`. They use versioned confirmation and
expected balance values, recheck eligibility and perform closure atomically. No
admin approval or grace period is part of these active workflows.

Caller closure forfeits remaining cash and promotional credit after the displayed
confirmation; active/unsettled calls block closure. Existing unfinished checkout
does not block it: valid late captures are reconciled under the approved
forfeiture rule. Host closure forfeits remaining available/pending earnings and
waits for active/unsettled calls and in-progress payouts. Closure revokes sessions,
removes personal/public profile fields and preserves the financial records needed
for accounting. Do not describe the former `DELETE /auth/me` helper as a working
refund, delayed-deletion or settlement API; that route is not registered here.

## Deployment controls

`GET /auth/app-config` currently returns static defaults: maintenance disabled,
minimum version `0.1.0`, update not required and an empty URL. The active bootstrap
uses the existing runtime update flag and platform-specific runtime URLs; it does
not fetch this endpoint. The alternate route tree contains a config request, but
that does not integrate the configured app. Versioned platform policy storage,
admin controls, platform/version validation and active-bootstrap integration
remain M07 work. Do not count the existing maintenance/update screens as proof
of an enforced server policy.

Deployment variables and safe placeholders are documented in
[`backend/samvad-api/README.md`](../backend/samvad-api/README.md).
This checkout does not contain a backend `.env.example`.

## Intentionally outside this module

- Firebase project credentials and native configuration files are not committed.
- Legal-document version acceptance belongs to the later legal/onboarding
  screens and is not part of authentication.
