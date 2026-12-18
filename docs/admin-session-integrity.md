# Admin session integrity

Admin JWTs identify a persisted, revocable `AdminAuthSession`. Each protected
request still reads the current active Admin and its current staff role; token
role claims do not override that record. The existing seven staff roles and
their permissions are unchanged.

## Stored Admin authority

Login and JWT restoration now reuse the existing `activeAdminAuthority` filter.
The stored active flag must be the scalar boolean `true`, and the stored role
must be one scalar value from the existing seven-role enum. MongoDB element
matching, Mongoose casting and schema defaults cannot supply missing authority.
New account creation retains its existing defaults; no stored record is changed
or repaired during authentication.

Both account lookups use primary reads, explicit projections, a five-second
database execution budget and lean results. Login selects the password hash for
the existing bcrypt comparison; JWT restoration does not select it. Password
comparison, token lifetime, session ownership/expiry, logout, role permissions and
transactional audit behavior remain unchanged. The saved-session checks below
still apply after the account passes its authority check.

Batch 184 reproduces eleven failures against the old implementation using only
owned synthetic records. The cases cover missing/null/string/array active flags
and missing/null/unknown/array roles at login and JWT/HTTP restoration. Valid-role
controls, evidence preservation and indexed account lookups among 1,001 Admins
are covered. This is a persisted-data integrity defect; it does not demonstrate
an unauthenticated route for changing Admin records. Malformed historical records
require separately authorized investigation rather than automatic activation or
role assignment. See [batch 184 evidence](evidence/dev-qa/readiness-batch184-2026-11-25.md).

## Stored session integrity

The JWT validator requires one scalar session ID, one BSON ObjectId owner and
one scalar future expiry date in the stored session. The lookup includes
expression type checks: ordinary MongoDB equality and range predicates alone
can match array elements. A malformed stored array must not authenticate merely
because it contains the requested value. This protects persisted-state integrity;
it is not evidence that a public API permits arbitrary session-record writes.

The Admin lookup selects only `_id`, active state, role, email and name. Password
hashes are not needed during JWT validation. The session lookup projects only
`_id`. Both read primary and set a five-second `maxTimeMS` execution budget.
That budget limits server-side database execution; it is not an end-to-end
network deadline or a capacity guarantee. Database errors remain failures, not
invented authentication or silent record repair.

Malformed session records return the existing unauthorized response and remain
unchanged for investigation. No records are migrated, deleted or repaired by
authentication. Existing scalar sessions retain their expiry, logout, concurrent
Admin session and current-role behavior. Mobile authentication and the established
mobile/Admin visual design are unchanged.

Operators can opt into the existing read-only local integrity audit with
`--admin-sessions` to identify malformed physical field types without exporting
session values or changing records. This is a separate snapshot investigation
tool; it does not activate a live scanner or repair. See
[the inventory contract](integrity-audit-and-recovery.md#optional-admin-session-physical-type-audit).

Batch 182 verifies the negative cases against an owned local MongoDB replica and
the real Nest JWT/HTTP boundary, and checks every existing staff role. An index
plan check uses the actual production lookup filter among 1,001 synthetic
sessions. These are bounded local checks; representative deployment workload,
Redis enforcement, staff-management workflow decisions and live acceptance remain
separate M05/product gates. See
[batch 182 evidence](evidence/dev-qa/readiness-batch182-2026-11-25.md).
