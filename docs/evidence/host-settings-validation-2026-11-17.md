# Host Settings validation — 17 November 2026

## Automated checks

| Check                                               | Result | Evidence                                                                |
| --------------------------------------------------- | ------ | ----------------------------------------------------------------------- |
| Backend `npm test -- --runInBand --silent`          | Passed | Final run: 43 suites passed, 5 skipped; 398 tests passed, 67 skipped.   |
| Backend focused deletion, referrals, admin tests    | Passed | 3 suites, 23 tests. The subsequent admin cleanup test passed: 14 tests. |
| Backend `npm run build`                             | Passed | Nest build exit code 0 after the final backend edits.                   |
| Mobile `pnpm --filter @connecto/mobile test`        | Passed | 75 files, 303 tests.                                                    |
| Mobile `pnpm --filter @connecto/mobile typecheck`   | Passed | TypeScript exit code 0.                                                 |
| Mobile `pnpm --filter @connecto/mobile lint`        | Passed | ESLint exit code 0 after correcting test harness lint issues.           |
| Admin `npm run build` and `npm test -- --runInBand` | Passed | Production Vite build exit code 0; 10 tests passed.                     |
| Root and backend `git diff --check`                 | Passed | Exit code 0; Git reported only LF/CRLF conversion warnings.             |

The destructive screen test verifies the live amount appears in the confirmation before the deletion API is called. It also verifies that an in-progress payout prevents the deletion action. Backend tests cover forfeiture, session revocation, active call and payout blocks, stale amount, Caller denial, and the Redis presence reservation.

## Connected device status

The Android emulator `emulator-5554` was still on sign-in at the last inspection. The app's current backend on port 4000 returned HTTP 404 for `GET /api/v1/auth/host/account/deletion`, indicating the running server has not loaded this checkout's new route. A separate updated local backend on port 4001 returned HTTP 401 for the same unauthenticated request, confirming the route and guard are present. Both health endpoints returned HTTP 200. The separate test server was stopped after inspection; the existing port 4000 process was left untouched.

The signed-in Host Settings, support submission and admin resolution, blocked deletion, final deletion, media cleanup, and post-deletion session rejection journeys are **not yet device-verified**. Use a disposable Host with no real payout or order after the user signs in and restarts the port 4000 backend from the latest build. Account deletion is irreversible and requires a final explicit approval against the exact disposable account and forfeiture amount before executing it.

Approved Terms, Privacy Policy, Community Guidelines, and retention/forfeiture wording are a separate release requirement still pending product/legal approval.
