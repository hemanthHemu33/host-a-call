# Read-only legacy Referrals inventory

Status: M20 tooling delivered in readiness batch 76, 2026-11-22. The user chose
to inventory existing promises before deciding their treatment. This tool prepares
database observations for that review; it does not establish externally promised
terms, approve migration, enable rewards or certify financial reconciliation.

Caller planning budget remains ₹250, with a cap of 100 rewarded referrals per
referrer. Hold a reward that would take its beneficiary above ₹250 cumulative
referral rewards within the campaign across versions. That new reward/review
engine is still pending. Host referrals remain disabled by the user's explicit
₹100-budget decision. Legacy pairing, commissions, welcome credit, closure rules
and all existing screens remain unchanged.

## Approved input and command

Use only an approved disposable local snapshot. The CLI does not load the normal
backend `.env`, start Nest providers, create models/indexes or repair data. It
requires explicit `INTEGRITY_AUDIT_MONGODB_URI` environment configuration; never
paste credentials into chat or command arguments. Its existing guard permits
only loopback `mongodb:` with an underscore-delimited `test` database token and
the supported `replicaSet`/`directConnection` query options. A test name alone is
not approval to use production data. This batch did not access a real snapshot
or restore/export any remote database.

Use pinned Node 24.19.0 and the backend's npm boundary. From the repository root,
with that runtime on the terminal PATH and the approved snapshot URI provisioned:

```powershell
npm --prefix backend/samvad-api run build
npm --prefix backend/samvad-api run audit:integrity -- --referrals --max-findings 10000
```

`--referrals` opts into legacy referral checks and facts in addition to the full
existing integrity audit; it does not skip other integrity gates. Both flag
orders work. `--max-findings` remains an integer from 1 through 1,000,000, default
10,000. Repeated/unknown flags, write flags and URI arguments are rejected. No
dependency or package script was added. A prior build is required because the
existing command deliberately uses compiled backend code.

## Output and interpretation

The existing writer creates a fresh ignored workspace directory under
`.tmp-test-services/integrity-audits/run-*`. It prints only safe status/count/path
metadata. Do not publish reports containing real snapshot identifiers without
the required approval. The manifest adds `scope` (`INTEGRITY` or
`INTEGRITY_AND_LEGACY_REFERRALS`). A completed referral pass also adds
`legacyReferrals` with:

| Field                                                        | Meaning and limits                                                                                                                                                                                   |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profileRows.CALLER` / `.HOST`                               | Current profile rows, absent/null attributions, scalar-ID attribution rows and invalid-pointer rows. These are row counts, not unique people or eligible promises.                                   |
| `hostCodeRows`                                               | Current Host code rows, canonical-format rows, invalid rows and conflicting normalized-code groups. Raw codes are never output.                                                                      |
| `ledgerRows.REFERRAL_COMMISSION` / `.ACTIVATION_BONUS`       | Candidate row counts, structurally valid/invalid counts and observed gross/settled/pending paise from structurally valid rows. Unknown/malformed markers are reported separately.                    |
| `ledgerRows.identityConflictGroups`                          | Duplicate transaction-ID and idempotency-key groups among referral candidates. They require review; row totals are not silently deduplicated.                                                        |
| `allHostWalletRows`                                          | All current Host wallet rows, structurally valid/invalid counts and observed settled/pending/lifetime/withdrawn/reserved components. These include all earning sources, not a referral-only balance. |
| `externalPromisesReviewed` / `financialReconciliationProven` | Always false. Database inventory alone proves neither.                                                                                                                                               |

Paise totals are exact decimal strings calculated with BigInt; consumers must not
coerce large totals into JavaScript numbers. Zero with zero observed rows means
an empty observed collection, not proof of zero historical or contractual
liability. Unknown/malformed rows are counted and excluded from structural
subtotals, not coerced to zero or repaired. Duplicate identities remain explicit
findings; a subtotal containing duplicate rows is not an entitlement.

Referral candidate detection includes recognized types, reference markers and
idempotency prefixes, including noncanonical case and arrays. Structural checks
validate native owner/record IDs, positive safe paise, settlement state/times,
transaction UUIDs and the existing commission/activation reference shapes. They
do not prove the corresponding call, historical tier, payment provenance or
wallet credit. Host wallet math reuses `assertHostWalletChange` with zero change,
including its safe-total/lifetime invariant. This executes no update.

The findings stream adds opt-in `REFERRAL` findings and referral relationship
checks: missing/wrong-role/self references, missing or ambiguous referrer Host
profiles, invalid/conflicting codes, malformed ledger/wallet rows and duplicate
ledger IDs. Findings retain only safe record IDs, fixed issue codes and bounded
duplicate samples; no phone/name/bank/token/raw-code or raw invalid-value dumps.
The existing full audit still reports logical profile/wallet owner duplicates.

## Completion and failure semantics

- Exit 0: all selected queries/output completed with no observed findings.
  It is not pilot approval or a release/financial-health certificate.
- Exit 2: all selected queries completed and findings require review.
- Exit 3: output cap, query/cursor failure or output failure left an incomplete
  report. `findings.partial.ndjson` remains partial. An unfinished referral phase
  has no `legacyReferrals` object; never substitute zeros for missing facts.
- Exit 1: configuration/build/connection/output setup or shutdown failure. Raw
  exceptions, URI credentials and provider details are not printed.

Reads are observational across multiple queries, not a single transactional
snapshot. Run against a stable approved copy for review. Cursors stream in batches
of 100 and are closed on completion/failure; grouping may spill server-side, and
each query has a 30-second server execution limit. The output limit is a findings
bound, not a scanned-row or whole-run deadline. Network/pool/filesystem wait and
large-snapshot workload capacity remain unverified.

Referrer-profile lookups use BSON/string candidate keys with the existing
`campaign_profile_owner_compat` (`userId:1`, `en` strength 2) index. This collation
applies only to the separate profile lookup; role/self-reference checks retain
their existing semantics. The local execution-plan regression proves index use
on the fixture, not fleet performance. Restore approved compatible indexes with
the snapshot; the tool never creates them and may time out without suitable
indexes. No production index operation was performed.

## Review before any migration

Review both the complete integrity findings and these row facts. Reconcile
logical owners, old codes, Host-to-Caller/Host-to-Host records, commission and
activation ledger identities, current wallet components, historical calls and
restrictions/approval evidence. Current profile fields are not immutable history;
deletion, missing rows or changed approval/tier cannot establish original terms.
Compare with externally promised terms and old client copy before choosing legacy
treatment. Preserve issued transactions. Do not automatically rewrite codes,
deduplicate, backfill promises, change eligibility, stop commissions or release
rewards from this report. Any later data/index operation needs its own approval.

See the [Referrals plan](referrals-integration-plan.md) and
[batch 76 evidence](evidence/dev-qa/readiness-batch76-2026-11-22.md).
