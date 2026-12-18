# Notifications module validation — 17 November 2026

## Completed checks

| Check                                                           | Result                                                                                                                                                                                                                                                |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend `npm run build`                                         | Passed                                                                                                                                                                                                                                                |
| Backend `npm test -- --runInBand`                               | Passed: 41 suites, 374 tests; 5 suites and 67 tests skipped by the repository configuration                                                                                                                                                           |
| Backend focused notification tests after the final audit change | Passed: 3 suites, 12 tests                                                                                                                                                                                                                            |
| Mobile `pnpm --filter @connecto/mobile typecheck`               | Passed                                                                                                                                                                                                                                                |
| Mobile `pnpm --filter @connecto/mobile lint`                    | Passed                                                                                                                                                                                                                                                |
| Mobile `pnpm --filter @connecto/mobile test`                    | Passed: 72 files, 287 tests                                                                                                                                                                                                                           |
| Admin `npm run build`                                           | Passed                                                                                                                                                                                                                                                |
| Admin `npm test`                                                | Passed: 10 tests                                                                                                                                                                                                                                      |
| Android `app:assembleDebug` with x86_64                         | Passed: `BUILD SUCCESSFUL`, 721 tasks; see `notifications-android-build.log`                                                                                                                                                                          |
| Android emulator install and launch                             | APK installed; Metro bundle completed; app reached the sign-in screen after the approved local sandbox API started. See `notifications-android-launch.png`. No `ReactNativeJS:E` or `AndroidRuntime:E` entries were observed during the launch check. |
| Local backend health                                            | `GET /api/v1/health` returned 200 and `UP`                                                                                                                                                                                                            |
| Unauthenticated API boundaries                                  | `GET /api/v1/notifications` and `GET /api/v1/admin/notification-campaigns` each returned 401                                                                                                                                                          |
| Root, backend, and admin `git diff --check`                     | Passed                                                                                                                                                                                                                                                |

## Not yet verified live

- Authenticated Caller/Host inbox, push registration and account switching on disposable sandbox accounts.
- Admin single-recipient and group campaigns with two distinct Super Admin approvals, scheduled delivery, and actual FCM receipt/tap across devices.
- Live event producers and offer quota transaction behavior against the disposable MongoDB replica set.
- iOS/APNs: no `GoogleService-Info.plist` or iOS device was available in this checkout.
- High-volume delivery and campaign load behavior.

The app initially showed a startup fetch error while port 4000 was closed; retrying after the sandbox backend started reached sign-in. The first native build attempts exposed a stale Android autolinking path and an outdated Firebase BoM override; both were corrected before the successful build.
