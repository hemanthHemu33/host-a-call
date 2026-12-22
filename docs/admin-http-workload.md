# Authenticated Admin HTTP workload checks

The mixed workload checks the existing dashboard, Host application queue and
safety queue through their real Nest controllers, DTO validation, JWT strategy,
persisted account/session checks and MongoDB reads. It complements the
[dashboard query-plan suite](admin-metrics-workload.md), which calls the service
directly and explains its queries. No production implementation or UI changes
are required by this test addition.

The suite is
`backend/samvad-api/src/modules/admin/admin-http-workload.integration.spec.ts`.
It uses the existing Jest, Nest testing, Supertest and Mongoose packages.

## Scope and assertions

Each profile starts an owned loopback MongoDB replica and a single Nest HTTP
instance. Actual Operations and Finance records, persisted sessions and signed
test JWTs authorize the requests. A persisted Caller session is the forbidden-role
control. No authentication guard is replaced. The suite verifies:

- Missing authentication returns 401; the Caller receives 403 on all three routes.
- Both financial and operations Admins can read the existing endpoints.
- Invalid queue limits/cursors return 400 through the existing validation pipe.
- Responses retain `no-store`, correct metric totals and bounded queue pages.
- Measured responses omit credential fields and the fixture's Admin session IDs.
- Concurrent requests at 1, 8 and 32 readers return database results, with exact
  metric totals, application statuses/names and safety report statuses.
- Every observed `find`/`aggregate` during measured traffic has the existing
  five-second `maxTimeMS`. Query counts may vary with in-flight metrics sharing.
- Before/after SHA-256 fingerprints of all nine collections, including session
  records, remain identical. Canonical extended JSON preserves BSON type details;
  cursors close in `finally`.

Each cohort contains two users, one Host profile, one application, one payment,
one call and one safety report. One extra Caller control gives `7 * rows + 1`
read-model documents; five Admin/session metadata records are counted separately.
One quarter of Hosts/applications are approved, half the payments are captured
at ₹20, half the calls ended with two voice minutes and one video minute, and all
reports are open. Report descriptions contain 512 characters. These are synthetic
read models, not complete registration, ledger, payment, media or review journeys.

The KYC fixture has no attached media. An attempted storage-signing call fails the
test and increments the reported counter. Other unused integrations have no
implemented adapter in the test. Redis, push, payment, payout and storage provider
capacity are outside this profile; no normal backend `.env` is read.

## Running the profiles

Use the approved pinned tools from the repository root. The existing runner
creates disposable database URLs and stops only its owned MongoDB process.
Data/log directories remain. Package installation is unnecessary.

```powershell
$httpNode = Join-Path $PWD '.tmp-test-services/node-runtime/node-v24.19.0-win-x64/node.exe'
$httpMongo = Join-Path $PWD '.tmp-test-services/mongodb-8.0.38/mongodb-win32-x86_64-windows-8.0.38/bin/mongod.exe'
$httpPreviousRows = [Environment]::GetEnvironmentVariable('ADMIN_HTTP_WORKLOAD_ROWS', 'Process')
$httpPreviousRequests = [Environment]::GetEnvironmentVariable('ADMIN_HTTP_WORKLOAD_REQUESTS', 'Process')
try {
    $env:ADMIN_HTTP_WORKLOAD_ROWS = '2000'
    $env:ADMIN_HTTP_WORKLOAD_REQUESTS = '120'
    & $httpNode scripts/qa/run-mongo-integration.mjs $httpMongo --runTestsByPath src/modules/admin/admin-http-workload.integration.spec.ts
    if ($LASTEXITCODE -ne 0) { throw 'The default HTTP workload failed.' }

    $env:ADMIN_HTTP_WORKLOAD_ROWS = '20000'
    $env:ADMIN_HTTP_WORKLOAD_REQUESTS = '300'
    & $httpNode scripts/qa/run-mongo-integration.mjs $httpMongo --runTestsByPath src/modules/admin/admin-http-workload.integration.spec.ts
    if ($LASTEXITCODE -ne 0) { throw 'The larger HTTP workload failed.' }
} finally {
    if ($null -eq $httpPreviousRows) {
        Remove-Item Env:ADMIN_HTTP_WORKLOAD_ROWS -ErrorAction SilentlyContinue
    } else {
        $env:ADMIN_HTTP_WORKLOAD_ROWS = $httpPreviousRows
    }
    if ($null -eq $httpPreviousRequests) {
        Remove-Item Env:ADMIN_HTTP_WORKLOAD_REQUESTS -ErrorAction SilentlyContinue
    } else {
        $env:ADMIN_HTTP_WORKLOAD_REQUESTS = $httpPreviousRequests
    }
}
```

Rows default to 2,000 and must be multiples of 100 from 2,000 to 250,000. Requests
default to 120 per concurrency level and must be multiples of three from 30 to
3,000. Invalid configuration fails before fixture writes. The suite has eighteen
always-running configuration/deadline/percentile cases and four opt-in database
cases. Without an owned database URL, those four cases are explicitly skipped.

Each HTTP request has a 15-second response/deadline limit. A monotonic five-minute
budget stops admission for each measured concurrency case; the first failure also
stops new work. Already-started workers drain before teardown. Ten-minute Jest
case/setup deadlines allow fixture creation and fingerprint work outside the
measured interval. The production five-second database statement limit is unchanged.

## Measurement and interpretation

`ADMIN_HTTP_WORKLOAD` summaries contain safe counts, runtime versions, elapsed
time, requests/second, database reads and nearest-rank p50/p95/p99 by endpoint.
No documents, access tokens, session IDs or customer identities are logged.
Every profile divides requests equally across the three routes and alternates
the two Admin identities. Sixteen functional control requests are separate from
the measured mixed traffic.

The client, server and local database share the developer machine. There is one
Nest instance and a twenty-connection MongoDB pool. Fixture insertion,
fingerprints and functional controls are outside timed intervals; the dataset is
warm. Timings include client/harness scheduling, assertions and event-loop costs.
They are single observations, not a performance improvement claim, production
SLO, sustained traffic result or capacity forecast for millions of users.

Batch 187 records the final profiles and exact commands in
[its evidence report](evidence/dev-qa/readiness-batch187-2026-11-26.md). Repeat
representative route mixes, distributions, media signing, background workers,
authentication churn and sustained fault/recovery scenarios on approved hosting
hardware before defining a capacity target. Fleet budgets, Redis, external
providers, hosting alerts, index/writer rollout and product release acceptance
remain separate gates. No deployment or production index change is authorized.
