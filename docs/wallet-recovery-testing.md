# Disposable wallet recovery checks

Use the runtime in `.node-version`, the root pinned pnpm version and the approved
local MongoDB binary. These checks create fresh test directories and loopback
replica members. They accept a binary path, not a database URL, and keep all test
data/logs for inspection. They do not load the normal backend environment or use
signed-in accounts, payment orders, providers or Redis.

Run from the repository root:

```sh
pnpm test:wallet:failover "<approved-local-mongod-binary>"
pnpm test:wallet:failover "<approved-local-mongod-binary>" --hard-stop
pnpm test:wallet:backup "<approved-local-mongod-binary>"
```

All three commands build the actual backend first. The default mode retains the four
existing step-down, uncertain acknowledgement, retry-budget and rollback cases.
The explicit `--hard-stop` mode runs four checks:

1. After transactional wallet/ledger writes, abruptly terminate the fixture's
   primary with SIGKILL before commit. Observe a different primary, prove the
   unfinished changes are absent, and let the unchanged transaction helper retry.
2. Refuse a crash request for a single-member fixture and prove it remains alive.
3. Refuse a crash request after fixture cancellation and prove all three members
   remain alive before their normal cleanup.
4. Refuse an already-cancelled command before registering wallet checks.

The first case also refuses further crash requests after losing a member and
after closing the fixture. The final test environment receives the existing OS
allowlist, test mode and its owned manifest; inherited service URLs and preload
configuration are excluded. The previous default child-process path is retained.
Command cancellation is forwarded to fixture startup and checked between test
phases. The startup-cancellation probe returns 130 and starts no wallet checks or
later fixtures. It injects a Node SIGTERM event; physical OS delivery is unverified.

The crash action accepts no PID or port. It uses the original spawned child
handle and rechecks live ownership, exact data directory, loopback binding,
replica name and full three-member list. It requires one primary, observes the
child exit and has a five-second termination bound. Normal cleanup processes all
owned members, including after failure; no test directory or user data is deleted.

The real compiled WalletService and TransactionHelper are exercised. For the
defined synthetic ₹200 credit, ₹100 repays existing debt and ₹100 becomes cash;
the existing ₹15 promotional balance remains. Only the two expected accounting
receipts exist. A subsequent exact caller retry preserves the full wallet and
receipt count. The seeded balance is majority acknowledged before injecting the
fault. The production transaction retry budget remains ten seconds.

The fixture uses a two-second election interval and a 0.25 GB WiredTiger cache
limit per member. These are test settings, not hosted-cluster recommendations.
Recorded recovery timing describes that local run only. This is one primary
crash before commit; it does not prove network partition handling, whole-runner
or host termination, post-commit packet loss, backup/restore, hosted capacity,
Redis/provider/native acceptance or complete product readiness.

See [batch 174 evidence](evidence/dev-qa/readiness-batch174-2026-11-25.md) for exact
commands, results and source/process proof. The previous whole CI and 5,805-pass
backend result are batch 173 evidence; they are not repeated or recounted as new
results by this fixture change.

## Cold file backup and restore

`test:wallet:backup` builds the backend and runs five explicit local checks. It
accepts only an approved binary path. It has no database URL, existing-data path,
backup path, arbitrary PID or restore-port input. The normal backend environment
is not loaded; the command retains only the existing OS environment allowlist and
test mode. No provider, Redis, account login or payment order is used.

The fixture's `coldBackup()` capability is available only for one live owned
member. It rechecks PID, exact data path, loopback binding, replica identity and
member list before closing that process. It requires a clean exit, then inventories
and copies every data-directory file into a new ignored backup directory. Regular
files, SHA-256, total bytes and relative paths are checked. Links/special files and
fixtures above 512 MiB or 10,000 files are refused. Requests are one-shot per
fixture; no existing destination file is overwritten.

The returned restore capability accepts no paths or ports. It verifies the saved
file inventory, reserves the original test port, copies into another fresh owned
directory and starts the same approved binary with the saved replica identity.
It does not reinitialize the restored replica. Startup ownership checks and normal
cleanup remain. An occupied port is left untouched. Changes in the running restored
database do not mutate the retained backup.

The actual compiled wallet/helper writes ₹200 against ₹100 debt and preserves
₹15 promotional credit. The drill verifies raw wallet/ledger documents and all
collection indexes before creating restored models. It checks exact replay,
new writes, and a second restore that excludes those later writes. A same-size
change to the backup's test log and a synthetic hard link are then deliberately
introduced; further restoration must be refused. That particular negative-test
backup is quarantined evidence, not a reusable recovery image. Source and restored
test directories remain for inspection; no data directory is deleted.

Other checks reject three-member backup, cancellation before shutdown,
cancellation before restored startup, and an already-cancelled suite. The
command-cancellation probes inject a Node SIGTERM event and verify exit 130 before
fixture/wallet work; they do not test physical OS signal delivery or host failure.

This is a stopped, local, unencrypted Community fixture. It is not a live volume
snapshot, point-in-time restore, offsite backup, sharded/hosted-cluster procedure,
encrypted-storage recovery or production RPO/RTO/capacity acceptance. MongoDB's
[file-copy backup guidance](https://www.mongodb.com/docs/manual/core/backups/)
requires writes to stop before copying and distinguishes hosted backup methods.
Its [snapshot guidance](https://www.mongodb.com/docs/manual/tutorial/backup-with-filesystem-snapshots/)
also covers site-failure precautions and encrypted-storage constraints. Actual
deployment recovery must follow its approved platform-specific procedure.

See [batch 179 evidence](evidence/dev-qa/readiness-batch179-2026-11-25.md) for the
declared command, rework, retained recovery checks, source/build hashes and cleanup
proof. UI, runtime financial logic and account policies remain unchanged.
