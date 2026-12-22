# Admin dashboard query-plan and workload checks

The dashboard reads captured-payment totals, ended-call durations, active Caller
accounts, approved Hosts, under-review applications and open/investigating safety
reports. Its six queries share one in-flight read per service instance. Results
are not cached. Numeric/status source validation and the five-second query budget
remain part of the measured production code.

`backend/samvad-api/src/modules/admin/admin-metrics-plans.integration.spec.ts`
exercises that actual service against disposable MongoDB with the declared schema
indexes. It captures the real aggregate pipelines/options and explains those
pipelines with `executionStats`. It supplies no fabricated query results. Unused
external-service dependencies are test boundaries; no provider is contacted.

The separate [authenticated HTTP workload](admin-http-workload.md) verifies real
JWT/role checks and mixed dashboard, KYC queue and safety queue reads at bounded
concurrency. Query-plan evidence and authenticated HTTP evidence cover different
boundaries; neither alone establishes deployed fleet capacity.

## Scenarios and assertions

The suite seeds six isolated read-model collections in bounded batches. Records
include 504 characters of synthetic padding; they are not complete financial
ledger, registration, call-media or notification workflows.

- Sparse: 1% of each collection matches. Existing indexes must avoid collection
  scans; documents/keys examined remain close to the matched population.
- Dense: 90% matches. Correct totals and at most one collection pass are required;
  the test does not force a covered plan or reject a legitimate dense scan.
- Repaired arrays: each collection receives an indexed array status/role value.
  The service must reject it without rewriting the record. Explicit fixture repair
  restores successful fresh reads; the final plans include retained multikey
  index metadata.
- Configuration: default/boundary sizes and invalid sizes are checked before
  fixture writes. Default is 2,000 rows per collection; explicit sizes must be
  multiples of 100 from 2,000 through 250,000.

Every observation checks twenty overlapping requests, one six-query read, exact
expected totals and the unchanged query deadlines. Six separate explain queries
follow the service read and are identified separately. Safe summaries emit
`ADMIN_METRICS_PLAN` with scenario, volume, elapsed time, examined documents/keys,
winning stages/indexes and runtime versions. Document values, identities and
credentials are not logged.

## Run on the approved local test services

From the repository root, use the approved pinned Node 24.19.0 and local MongoDB
binary. These examples use this checkout's isolated tool paths. See the
[test architecture](test-suite-architecture.md) for environment ownership.
The runner starts a fresh loopback replica set, injects disposable database URLs,
then stops only its owned process. It does not read the normal backend `.env`.

```powershell
$metricsNode = Join-Path $PWD '.tmp-test-services/node-runtime/node-v24.19.0-win-x64/node.exe'
$metricsMongo = Join-Path $PWD '.tmp-test-services/mongodb-8.0.38/mongodb-win32-x86_64-windows-8.0.38/bin/mongod.exe'
$metricsPreviousRows = [Environment]::GetEnvironmentVariable('ADMIN_METRICS_PLAN_ROWS', 'Process')
try {
    $env:ADMIN_METRICS_PLAN_ROWS = '2000'
    & $metricsNode scripts/qa/run-mongo-integration.mjs $metricsMongo --runInBand --runTestsByPath src/modules/admin/admin-reads.integration.spec.ts src/modules/admin/admin-metrics-plans.integration.spec.ts
    if ($LASTEXITCODE -ne 0) { throw 'Admin metrics checks failed.' }

    $env:ADMIN_METRICS_PLAN_ROWS = '50000'
    & $metricsNode scripts/qa/run-mongo-integration.mjs $metricsMongo --runInBand --runTestsByPath src/modules/admin/admin-metrics-plans.integration.spec.ts
    if ($LASTEXITCODE -ne 0) { throw 'The 300,000-document workload failed.' }

    $env:ADMIN_METRICS_PLAN_ROWS = '250000'
    & $metricsNode scripts/qa/run-mongo-integration.mjs $metricsMongo --runInBand --runTestsByPath src/modules/admin/admin-metrics-plans.integration.spec.ts
    if ($LASTEXITCODE -ne 0) { throw 'The 1,500,000-document workload failed.' }
} finally {
    if ($null -eq $metricsPreviousRows) {
        Remove-Item Env:ADMIN_METRICS_PLAN_ROWS -ErrorAction SilentlyContinue
    } else {
        $env:ADMIN_METRICS_PLAN_ROWS = $metricsPreviousRows
    }
}
```

The larger profiles run separately so another project test/build does not compete
with the measured service read. Their fixture sizes count documents across six
collections, not registered users or simultaneous HTTP requests. The ordinary
suite retains the small default size. No test deadline replaces the production
query budget; larger test deadlines cover fixture insertion and explain work.

## Interpret evidence and rollout

Measured timings are single local observations after fixture writes. They are
not cold-storage measurements, percentile latency guarantees, production traffic,
cross-instance budgets or million-user application acceptance. Padding is
synthetic/compressible and has no real customer financial history or active
background workers. Repeat on approved representative hosting hardware/data
distributions before accepting workload limits.

Current schema indexes already support these queries; do not add an index or
rollup solely because the counters use aggregation. A covering plan on scalar
data can become a fetching plan after indexed arrays have existed. Preserve
source-type validation and verify that behavior during any future optimization.

Production index provisioning/verification, operational alerts, full API load,
failure recovery and compatible rollout remain separate release gates. This
suite creates indexes only in its owned disposable database. It does not create,
hide, drop or rebuild production indexes, or authorize a deployment.
