# Approved operating decisions implementation

The user approved the recommended R1-R4, P1-P4 and C1-C16 answers on
2026-12-05 and requested implementation. This is additional scope following the
completed development goal. Existing financial behavior, UI styles, legal-content
deferral and release approval boundaries remain in force.

## Plan and acceptance

1. Retention: implement versioned periods, administrative holds with 30-day
   reviews, bounded eligibility checks and encrypted archive support. Preserve
   recovery/idempotency anchors. Consent/publication disposal remains disabled
   pending validation of the provisional schedule. No live data deletion.
2. Reporting: add role-restricted money, calls, referrals and safety/support
   reports with IST date ranges, explicit metric definitions, bounded queries,
   five-minute freshness, audited CSV and a 09:00 IST previous-day summary.
   Preserve the existing 60-second dashboard and live money operations.
3. Configuration: prepare isolated staging/production configuration, launch
   flags, AWS/MongoDB/Redis/logging/backup templates and a local readiness check.
   Unknown domains, identities, provider readiness and budgets stay explicit.
4. Verify new behavior using synthetic tests, isolated MongoDB where available,
   package type checks/builds, scoped lint and diff review. Report external
   acceptance separately.

## Status

Local development is implemented and verified. Infrastructure is prepared for
review; live configuration, provisioning and release acceptance remain pending.
No production access, secret handling, external messages, Git publication or
historical deletion was performed. Legal/policy copy remains deferred.

| Approved decisions | Delivered behavior                                                                                                                                                                                                                                 | Activation or acceptance remaining                                                                                                                                                                                                                                 |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1                 | Completed voice/KYC cleanup eligibility after 90 days, verified minimal encrypted archive receipt, one-year receipt date, bounded retryable scanning                                                                                               | Enable the Indian archive only after its bucket/key/permissions and delivery are accepted. Original recovery identity anchors remain in MongoDB.                                                                                                                   |
| R2                 | Versioned provisional consent retention; consent and referenced publications protected from automatic disposal                                                                                                                                     | Validate applicable legal schedule and dependencies. No consent/publication purge is enabled.                                                                                                                                                                      |
| R3                 | Audited holds, active named owner, 30-day review date, overdue visibility, revision conflicts, Super Admin release                                                                                                                                 | Populate real investigations and owners; no old data was classified automatically. Holds in this panel protect metadata evidence; existing raw-media cleanup deadlines are unchanged.                                                                              |
| R4                 | Thirty-day searchable logs plus encrypted one-year log archive template; 35-day backup configuration; temporary-export target recorded                                                                                                             | Accept log delivery and actual backup schedules/copies. CSV content is returned directly and is not stored on the API server; downloaded/operator-created files need owner-controlled disposal. Financial/audit evidence is not given a blanket deletion deadline. |
| P1-P4              | Four role-restricted aggregate reports, IST periods up to 90 days, validated monetary evidence, payment-to-ledger differences, explicit definitions, audited formula-safe CSV, five-minute freshness and previous-day summaries starting 09:00 IST | Provision reviewed indexes and exercise hosted data volumes. Existing 60-second dashboard and live financial operations are preserved. Bank/provider settlement reconciliation is not certified by the local ledger comparison.                                    |
| C1-C5              | Isolated environment baseline; AWS Mumbai API/worker, private Redis and static Admin templates; Doppler mirror references; no secrets in files                                                                                                     | Approved accounts/VPC/subnets/task security group, DNS/TLS, Atlas, versions, budget, keys and runtime injection.                                                                                                                                                   |
| C6-C9              | Existing integrations preserved, SendGrid global choice recorded, separate staging native identity/scheme/Firebase files, release-readiness validation                                                                                             | Actual provider acceptance, verified sender, company app-store accounts, supported versions/builds and listing URLs.                                                                                                                                               |
| C10-C13            | Explicit staging/prelaunch flags, Host referrals off, gated 30-day Caller campaign, quota and historical-data review gates                                                                                                                         | Publish actual environment policy through existing audited controls, approve campaign dates/version, verify limits and inventory. No live switches were changed.                                                                                                   |
| C14-C16            | Recovery-monitor alerts, log-delivery alerts, named owner/backup fields, workload and restore targets in readiness checks                                                                                                                          | Connect verified alert recipients, acknowledge critical incidents within 15 minutes, cost the deployment, demonstrate twice-peak capacity and recovery, schedule monthly restores/quarterly exercises under the operational owner.                                 |

Verification commands and results are in
[the operating-decisions evidence](evidence/dev-qa/operating-decisions-2026-12-05.md).

## Configuration handoff

The non-secret source is `config/operations/launch-baseline.json`. Unknown facts
remain `null` and acceptance flags remain false. Run
`pnpm qa:operating-readiness -- production --template` to check internal consistency
and `pnpm qa:operating-readiness -- production` for release readiness. The latter
currently exits 2 with 48 specific missing inputs/checks. It prints field paths,
not credentials. These are configuration/acceptance items, not 48 code defects.

Build the backend and run `npm --prefix backend/samvad-api run ops:index-plan` to
print the 16 proposed indexes. The command never connects to MongoDB. Production
does not automatically create these indexes; authorized deployment must review
existing indexes/duplicates and provision them before enabling writes/reports.

Cloud templates are review-only:

- `config/operations/aws-runtime.cloudformation.json`: private API/worker tasks,
  HTTPS load balancer, encrypted evidence/log buckets, log subscriptions and alerts.
- `config/operations/aws-redis.cloudformation.json`: TLS/authentication, encryption,
  replication/failover and no-eviction queue storage.
- `config/operations/aws-admin.cloudformation.json`: private static origin,
  signed CDN access, HTTPS and security headers using the approved API host.

Create the approved VPC/task security group first, then Atlas/Redis and secret
references, then the runtime. This avoids a runtime/Redis creation dependency
cycle. The Admin certificate is a CloudFront certificate in us-east-1; its static
origin remains in Mumbai. CloudFormation change-set validation, actual DNS,
IAM/key policies, network access, backups and cost alerts need deployment review.
No template is proof that these external resources exist.

For staging native builds, set `CONNECTO_NATIVE_VARIANT=staging`,
`EXPO_PUBLIC_CONNECTO_ENV=preview`, the real staging API URL, disabled mocks, and
`EXPO_PUBLIC_CONNECTO_PROVIDER=production` (the existing real API adapter name).
Set `EXPO_PUBLIC_CONNECTO_DEEP_LINK_HOST` to the owned staging invitation domain.
Provide `google-services.staging.json` and `GoogleService-Info.staging.plist` from
the isolated staging Firebase project through the approved configuration channel.
Production retains `com.connecto.mobile`; staging uses `com.connecto.mobile.staging`.
No native project was regenerated or signed in this change.

## External acceptance inputs

Owned domains, DNS and operational owners, provider accounts and verified sender,
store listings and approved builds, legal retention applicability, infrastructure
budget and real workload/restore results must be supplied or verified before
release. Capacity (10,000 accounts, 1,000 daily active users, 100 concurrent calls
including 25 video calls) and recovery (five-minute data-loss / one-hour recovery)
are acceptance targets, not measured capability.
