# Versioned legal documents

M06 implementation, 2026-11-24. This provides document publication, reading and
account-bound Terms/Privacy sign-in receipts and Host Agreement acceptance tied to
application submission. It does not approve legal copy or complete the remaining
release gates.

## Behavior and boundaries

The three established mobile routes retain their existing header, back action,
document surface, version/date badges, paragraph styles and prepared state.
They read `terms`, `privacy` and `community-guidelines` from the API. No document
is seeded. An empty database returns an unpublished state. Explicit mock mode
makes no live request and also shows the prepared state; the obsolete mock policy
claims have been removed. Failures show an explicit retry and hide stale content.
Reads have a 15-second deadline, consume navigation cancellation, reject stale
responses and validate document identity and structure. React renders plain text.

Admin's existing Platform controls page includes a legal-document section using
the existing form/card/button styles. Every authenticated Admin can read it.
Only a current Super Admin can publish. The editor starts blank for an unpublished
document and requires an explicit approved-copy confirmation and publication
reason. Editing any content clears that confirmation. Publication is immediate;
the effective date must be today or earlier, interpreted as a UTC calendar date.
There is no scheduled-publication workflow. No real content was published during
implementation or verification.

An approval checkbox records the publishing Admin's attestation; it does not
replace the organization's legal review. Reading a document never records consent.
History previews show stored revisions and cannot overwrite them. A replacement
is a new publication, including when recovering invalid stored content.

## API contracts

All paths are relative to the configured API prefix. Responses use no-store cache
headers. General mobile document-reader caching is bounded to five minutes, with
30-second freshness. Host Agreement reads are account/session scoped, refreshed on
focus and removed from cache when unused.

| Method and path                                    | Access              | Result                                                           |
| -------------------------------------------------- | ------------------- | ---------------------------------------------------------------- |
| `GET /legal/documents/:key`                        | Public              | `{ document: snapshot \| null }`                                 |
| `GET /legal/documents/:key/revisions/:revision`    | Public              | Exact snapshot; 404 if absent                                    |
| `GET /admin/legal/documents/:key`                  | Current Admin       | `{ document, currentRevision, valid }`                           |
| `GET /admin/legal/documents/:key/history?before=N` | Current Admin       | Metadata-only page, at most 20 items, descending revision cursor |
| `POST /admin/legal/documents/:key`                 | Current Super Admin | `{ document, currentRevision, replayed }`                        |

Document keys are `terms`, `privacy`, `community-guidelines` and `host-agreement`.
The existing three Settings legal links remain. The fourth document is consumed
by the existing Host Agreement onboarding screen and the same Admin publisher.

A snapshot contains `key`, numeric `revision`, `contentHash`, `publishedAtIso` and
`content`. Content contains `title`, human-readable `version`, `effectiveDateIso`
and ordered `sections: [{ title, body: string[] }]`. Public snapshots omit Admin
identity, publication reason, request keys and request hashes. History includes
publication metadata and reason, with content fetched separately for a preview.

Publication requires `expectedRevision` (zero for the first publication), a UUIDv4
`requestKey`, a 10–500 character reason, `approvedCopyConfirmed: true`, and content.
The request hash binds the actor, document, prior revision, exact content and
reason. Retrying an unchanged request returns its original snapshot and the latest
revision, without a second publication or audit. A changed body/actor using that
key, or a stale baseline, returns 409. The Admin client retains its request key
after an unconfirmed write and does not automatically retry writes. It reloads
the latest document after a confirmed response; an old replay cannot replace it.

Bounds: 160 characters per title/heading, 80 for version, 20 sections, 12 paragraphs
per section, 4,000 characters per paragraph and 64,000 UTF-8 bytes for canonical
content. The server rejects extra content fields, invalid dates/control characters,
invalid UTF-16, empty content and excessive payloads. Exact paragraph wording,
whitespace and repeated headings/paragraphs remain intact. No HTML execution or
Markdown parser is introduced.

## Terms and Privacy sign-in acceptance

`GET /legal/sign-in` publicly returns a no-store, consistent snapshot of the
current `terms` and `privacy` reference pair: key, immutable numeric revision and
content hash. It returns `READY` with both references. Non-production development
with neither document published returns `UNPUBLISHED` with an empty array; no
acceptance is invented. A partial pair fails closed. Production with no published
pair also returns 503 and cannot issue a sign-in session.

The existing inline Terms/Privacy links preserve their styling and open those
exact revisions using the existing routes and `revision` query parameter. The
reader validates that parameter and the returned revision, including rejecting
arrays and malformed values; it never substitutes current content for a missing
historical revision. The logged-out route permission already existed. The links
return to the existing login route and preserve phone/referral drafts.

Only the existing Get OTP action creates a request key and captures
`{ accepted: true, requestKey, documents }` from the advertised pair. Fetching,
opening or scrolling a document does not create acceptance. The pending OTP
challenge retains the same references and request key through resends and retries.
Mock mode makes no live manifest request and creates no legal receipt.

The existing `POST /auth/otp/verify` accepts the nested `legalConsent` payload.
The server validates it, verifies Firebase identity, then joins consent capture to
the real account/session transaction. The verified database User supplies ownership;
the client cannot choose an account, session, action or acceptance timestamp.
Transactions use snapshot reads and majority writes. A stale pair, invalid proof,
failed receipt write or failed session commit cannot leave a consumed proof,
replacement session or call-end mutation committed independently of its receipt.
The existing expiring, unconsumed phone-proof placeholder may remain after a failed
transaction; it has no user/session/device binding and is not an authenticated
session or acceptance.

Current-version validation uses the sign-in transaction's consistent snapshot.
A version stale before that transaction begins is rejected with 409 and
`LEGAL_CONSENT_REQUIRED`. A publication overlapping the transaction can retain the
exact earlier versions the user agreed to; those immutable references remain in
the receipt. Sign-ins do not write shared legal-document rows or create a global
publication lock. Subsequent sign-ins see the newer publication and require its
references. A lost-response retry of an already committed sign-in keeps its
original receipt and timestamp, even after a later publication. Request keys are
canonical UUIDv4 values scoped to the verified account and session; changed retry
content or a reused key for a different sign-in is rejected.

For a stale pair, mobile clears only the obsolete challenge, retains phone and
referral drafts, explains the change in the existing message area and returns to
the existing login route. It does not automatically agree to new text or count the
event as an incorrect OTP. Other exchange failures retain the challenge and its
acceptance intent. The manifest uses the 15-second legal read deadline and
cancels on blur or unmount. Focus reloads the references. On failure, **Retry
loading policies** works with an empty phone field and fetches only the manifest.
After recovery, **Get OTP** requires a separate tap. The Terms and Privacy links
remain available with the keyboard open.

Existing sessions and calls are not invalidated by publishing legal text. The
existing sign-in action is the reacceptance point; an update does not introduce a
new screen or interrupt an active call. This is separate from the established
newest-device sign-in rule, which still applies when a real new sign-in commits.

`legal_consent_receipts` stores the verified account ID, private session ID and
request hash, canonical request key, `SIGN_IN_GET_OTP` action, the two document
references and server acceptance time. It has no cleanup/TTL policy enabled.
Required reviewed indexes are `legal_consent_request_unique` on
`{ userId: 1, requestKey: 1 }` (unique) and `legal_consent_owner_history` on
`{ userId: 1, _id: -1 }`. They must be visible, non-sparse, without partial filters,
with simple collation. Production verifies them without provisioning DDL.

`GET /admin/legal/consents?userId=...&before=...` requires a current Admin and returns
an account-bound, descending, 20-item cursor page. Private session IDs and hashes
and phone details are excluded. The existing Admin legal area has a read-only
account lookup, cancellation on replacement, explicit empty/error/loading states
and bounded continuation. Exact-revision previews must match the content hash in
the receipt. Admin cannot manufacture acceptance for another user. Stored request
evidence is checked before history delivery or replay.

Deploy this API and its reviewed collections/indexes with compatible mobile clients
and minimum-supported-build policy. Older clients without `legalConsent` cannot
complete production sign-in once this contract is deployed. No live environment
was changed here. The production release remains gated on approved actual copy,
compatible rollout and device/provider acceptance. Existing documents and receipts
must not be erased or overwritten as a rollback.

## Host Agreement acceptance and application enforcement

The existing Host Agreement card, heading style, commitment rows, checkbox and
Accept & Continue to KYC action remain. Live mode reads published database content
and renders its title/sections through those existing components. It supplies no
hardcoded legal-content fallback. Missing text has an honest prepared state;
loading/error/retry states use existing components. Explicit mock mode retains its
old development preview and never calls these live APIs. No actual agreement was
seeded or published during implementation.

| Method and path                                          | Access                            | Result                                                             |
| -------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------ |
| `GET /hosts/application/agreement`                       | Current Host                      | `{ userId, document: snapshot \| null, receipt: receipt \| null }` |
| `POST /hosts/application/agreement`                      | Current editable Host application | `{ userId, receipt, replayed }`                                    |
| `GET /admin/legal/host-agreements?userId=...&before=...` | Current Admin                     | Account-bound, descending page of at most 20 public receipts       |

Acceptance requires `accepted: true`, a UUIDv4 `requestKey`, numeric `revision`
and the exact `contentHash`. Ownership, session, action and time come from the
server. The intent is created only at the explicit continue action and retained
for retry. A checked state is bound to the displayed revision/hash and cannot
carry into newly fetched text. There are no automatic POST retries. Reads and
writes have a 15-second client deadline and cancel on blur/unmount; late responses
cannot persist progress or navigate another account.

The server verifies the real current Host account and session in the database,
including the pre-policy newest-session fallback. Writes fence concurrent account
closure, role change and session revocation. A new acceptance also fences editable
profile/application state. The receipt, server time and those writes commit as a
majority-write/snapshot-read transaction. Missing or stale text returns
`409 HOST_AGREEMENT_REQUIRED`; no timestamp or receipt is invented. A committed
lost-response retry keeps its exact evidence and original time after publication.
The same key cannot be reused for different content or a different session.

Shared mobile session selection also validates the selected record's scalar
owner, session ID and unexpired scalar date. Corrupt owner/expiry arrays fail
closed for JWT access, session controls and their other shared consumers. A
malformed selected legacy session cannot reactivate an older session. This is
verified with raw BSON fixtures and real HTTP/JWT requests against owned MongoDB.

Current-version checks use the transaction snapshot. Overlapping publication may
preserve the exact earlier version the Host actually accepted; subsequent actions
see the new revision. Sign-in and Host acceptance do not write shared document
rows or serialize all users behind a publication lock. This does not invalidate
active sessions/calls or retroactively suspend approved legacy Hosts.

`host_agreement_receipts` stores account ID, private session ID/request hash,
request key, document revision/hash and server time. Required visible, non-sparse,
non-partial indexes with simple collation are:

- Unique `host_agreement_request_unique`: `{ userId: 1, requestKey: 1 }`.
- `host_agreement_current_receipt`: `{ userId: 1, revision: 1, _id: -1 }`.
- `host_agreement_owner_history`: `{ userId: 1, _id: -1 }`.

Production verifies these prerequisites without creating them. There is no TTL or
automatic deletion policy for these receipts. Admin's existing account acceptance
lookup also displays Host Agreement history with cancellation, bounded pages and
hash-checked historical previews. Private session IDs/hashes and phone details
are excluded. Admin cannot accept on another account's behalf.

On startup, a DRAFT Host's saved agreement timestamp is restored only from current
server evidence, rather than trusted from local storage. A temporary API failure
preserves the session and uses the existing retry behavior. Before KYC upload,
mobile confirms the current receipt. Application submission independently checks
it before storage verification and again inside its final transaction, using the
current session and explicit snapshot reads/majority writes. Publication changes,
closure, revocation or failed persistence cannot commit an unverified binding.
The saved HostApplication binding is `receiptId`, `revision`, `contentHash` and
`acceptedAt`, supplied only by the server. The old guidelines boolean alone cannot
submit; it remains optional for compatibility and an explicit false is rejected.
The new mobile client sends no unconditional guidelines assertion.

If agreement text changes during KYC, the existing flow returns to Host Agreement
for explicit review, retaining the onboarding profile/language/voice draft.
Terms/Privacy consent and these Host commitments do not imply acceptance of an
unseen Community Guidelines document. Previously submitted/approved applications
are not backfilled with invented receipts. Future submissions need real evidence.

Deploy reviewed collections/indexes and compatible APIs before the new mobile and
Admin clients. Existing clients that only send a boolean cannot submit a new Host
application. Actual approved text must be published through the reviewed Admin
workflow before the live onboarding path can proceed. Do not erase historical
documents or receipts as rollback; use a reviewed new revision/forward repair.

## Persistence, authorization and rollout

`legal_document_revisions` stores immutable publication fields and the SHA-256 of
canonical validated content. Each document has its own increasing revision.
Publication and `LEGAL_DOCUMENT_PUBLISHED` audit creation share a majority-write,
snapshot-read, retryable database-only transaction. Audit details contain the
document key, revision, hash and approved-copy confirmation, not the document body.
Real writes fence current Admin role/active state and the unexpired Admin session
against concurrent changes/logout inside that transaction.

Required unique indexes, declared in the schema:

- `legal_document_revision_unique`: `{ key: 1, revision: 1 }`.
- `legal_document_request_unique`: `{ key: 1, requestKey: 1 }`.

Both must be non-sparse, without partial filters, with simple collation. Production
code only verifies indexes; it does not create or modify them. Reads/publication
fail closed when prerequisites are missing. Non-production initialization may
create this collection and its declared indexes. Verification uses an owned
disposable loopback replica set, never a configured application database.

Before a production rollout, provision/review the collection and these indexes
through the approved database change process, then deploy the API before clients.
No deployed DDL was run. Document reader APIs are additive; the sign-in consent
contract requires the coordinated compatible-client rollout described above.
Rolling clients back does not remove published revisions; retain them and their
audit evidence. Do not delete or rewrite
old revisions as a rollback. A reviewed replacement is a new revision.

The service checks stored metadata, content schema and content hash before public
delivery. Corrupt content returns 503; Admin can see its known numeric revision
and publish approved replacement content. Corrupt revision/identity metadata does
not fabricate a zero baseline and requires a separately reviewed repair.

## Remaining M06 release work

- Approved legal content, identity/contact information and approved retention and
  forfeiture wording remain deferred. This implementation supplies no substitute.
- Complete native/browser acceptance for the existing sign-in legal-link and
  receipt journeys. Automated component/HTTP/database tests do not certify devices.
- Verify Admin interaction and mobile native visual/device journeys, production
  ingress/rate-limit policy, query plans/workload, index rollout and operational
  ownership. Automated client/HTTP/database tests are separate evidence.
- Retention of publication/consent evidence needs an approved policy before any
  cleanup is enabled. The existing 24-hour unused voice policy remains unchanged;
  linked Host recordings remain protected.

M06 and the 22-module product plan remain in progress. No release certification,
production access, provider operation, install, commit, push, merge or deployment
is implied by this implementation.
