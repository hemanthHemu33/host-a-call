# Release instructions

Updated: 2026-11-25. These commands describe the current checkout, including its
uncommitted integrations. A successful local build is one release check. Consult
the [readiness tracker](production-readiness-tracker.md) for module status and
remaining acceptance gates before a release. No deployment is authorized here.

## Setup and configuration

Use Node 24.19.0 from `.node-version` and pnpm 11.7.0 from `packageManager`.
The backend and Admin are separate Git submodules with independent npm locks;
installing the root workspace does not install their dependencies. After any
required install approval, use the existing lockfiles:

```sh
pnpm install --frozen-lockfile
npm ci --prefix apps/admin/samvad-admin
npm ci --prefix backend/samvad-api
```

Keep provider credentials and database/storage credentials on the backend in the
approved secret store. Do not put them in mobile public environment variables or
commit them. The mobile `.env.example` and
[backend workspace guide](backend-workspace.md) describe configuration boundaries.

For a controlled production-mode web build, supply the approved public API URL,
set `EXPO_PUBLIC_CONNECTO_ENV=production` and
`EXPO_PUBLIC_CONNECTO_PROVIDER=production`, and disable
`EXPO_PUBLIC_CONNECTO_MOCK_MODE` and `EXPO_PUBLIC_CONNECTO_DUMMY_OTP_ENABLED`.
Use `EXPO_NO_DOTENV=1` when configuration is supplied explicitly by the build
environment. A synthetic example URL in verification evidence is not a deployable
endpoint. Authenticated production web acceptance remains a separate gate.

## Development

```sh
pnpm dev:backend
pnpm dev:admin
pnpm dev:mobile
```

Run each service in its own terminal with approved development/sandbox settings.
The Admin Vite server uses port 3000. Metro uses 8081; avoid a second Metro server
for the same app. Mobile development requires an installed native development
build. The existing Android/iOS run commands remain:

```sh
pnpm --filter @connecto/mobile dev:android
pnpm --filter @connecto/mobile dev:ios
```

Android builds require the local SDK and a device/emulator. Native iOS builds
require macOS or an approved hosted build environment. Windows web checks do not
verify iOS native behavior.

## Web builds and explicit native generation

`pnpm build`, `pnpm build:mobile` and mobile `build` export the mobile web app
without running Expo native prebuild. Native generation uses explicit commands:

```sh
pnpm native:prebuild:mobile
pnpm native:prebuild:mobile:android
pnpm native:prebuild:mobile:clean
```

Inspect and preserve intentional native edits before generation. The clean
variant removes generated native projects; do not run it as a routine build.
Expo prebuild may propose package installation, which needs the repository's
dependency approval when applicable. These commands are documented, not executed
by the web build.

Android native generation follows the explicit mock profile. Mock mode excludes
Firebase App, Auth and Messaging together; real API mode restores their native
autolinking. The config plugin recognizes its previous App/Auth-only output and
both LF and Windows CRLF line endings. Repeated generation is idempotent. An
unrecognized generated Firebase block stops generation for review rather than
silently leaving Firebase disabled. Unrelated settings remain intact.

The default remains real API mode, with existing production configuration guards
unchanged. After switching profiles, use the explicit native generation workflow
above after inspecting native edits. The plugin does not change an already
installed app. Installed Expo configuration checks are separate from an Android
APK build, iOS build, device authentication or push-delivery acceptance.

Real API configuration requires Firebase setup for at least one native platform:
`google-services.json` for Android or `GoogleService-Info.plist` for iOS. An
iOS-only configuration no longer requires the Android file. Native generation
still requires the matching file for the selected platform through the installed
Firebase plugins. A passing shared configuration check does not validate provider
project settings, signing, native compilation, phone authentication or push
delivery. Explicit development mock mode retains its existing separate behavior.

The local API network-policy plugin stays registered in every profile. Its HTTP
exception is enabled only for the existing non-production Android emulator API
selection. For other profiles it removes its own manifest reference and resets a
stale global cleartext flag to false. It preserves a different custom policy
reference and does not delete an unused XML resource. The app's native project
must be regenerated through the inspected workflow before this affects an APK.

Android uses the manifest reference to select a network-security XML. On Android
7.0 and later, an active XML policy takes precedence over the cleartext manifest
flag, so clearing the old reference is necessary as well as resetting the flag.
See [Android network-security configuration](https://developer.android.com/privacy-and-security/security-config)
and [the application cleartext attribute](https://developer.android.com/guide/topics/manifest/application-element#usesCleartextTraffic).

The renamed commands avoid pnpm's automatic before-build hooks:

| Former command                 | Current explicit command              |
| ------------------------------ | ------------------------------------- |
| `pnpm prebuild:mobile`         | `pnpm native:prebuild:mobile`         |
| `pnpm prebuild:mobile:android` | `pnpm native:prebuild:mobile:android` |
| `pnpm prebuild:mobile:clean`   | `pnpm native:prebuild:mobile:clean`   |
| Mobile `pnpm prebuild`         | Mobile `pnpm native:prebuild`         |
| Mobile `pnpm prebuild:android` | Mobile `pnpm native:prebuild:android` |
| Mobile `pnpm prebuild:clean`   | Mobile `pnpm native:prebuild:clean`   |

Do not restore the former `prebuild` or root `prebuild:mobile` aliases: pnpm also
runs them implicitly before `build` or `build:mobile`, respectively. Existing
screens, routes, development launch commands and native configuration are
unaffected by this command rename.

## Verification

The PowerShell quality entrypoint runs the declared component checks and fails
when a step fails:

```powershell
./scripts/ci.ps1
```

Individual commands remain available:

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm knip
pnpm spellcheck
pnpm build
npm --prefix apps/admin/samvad-admin run build
npm --prefix backend/samvad-api run build
pnpm --filter @connecto/mobile build
```

`pnpm typecheck:workspace` first runs mobile `types:routes`, using the installed
Expo CLI's [documented `customize tsconfig.json` command](https://docs.expo.dev/router/reference/typed-routes/)
to refresh `.expo/types/router.d.ts`.
This avoids a false green check on fresh checkouts without generated route types.
The navigation regression includes compile-time rejection of an unknown route
and a missing required dynamic parameter, alongside the runtime guard checks.

Generation runs offline in a separate analysis process without loading `.env`
files, starting Metro, generating native projects or building the app. Its
development/mock configuration only allows declaration generation without native
Firebase configuration files; it does not change the invoking shell or any build
profile. The command fails if Expo returns an error or leaves missing, empty or
unchanged declarations. Normal application and release builds still require their
approved Firebase configuration and production settings.

For a cache-only clean installation check in an isolated source checkout, use
`pnpm install --offline --frozen-lockfile --ignore-scripts` for the workspace and
`npm ci --offline --ignore-scripts --no-audit --no-fund` in each submodule. Missing
cached archives are an explicit failure; review any required download separately.
Lifecycle-disabled installation does not verify native builds or provider setup.

Metro's [cache version](https://metrobundler.dev/docs/configuration/#cacheversion)
includes the SDK version and a hash of sorted public environment values. This
keeps cached transforms separate when a build's API URL, mock flag or another
public setting changes. Unchanged profiles can reuse their cache; private process
configuration does not enter this additional hash. The cache-profile regression
tests cover changed URLs/flags, empty versus absent values, stable ordering,
private configuration and the SDK version.

Database/Redis tests require disposable services and explicit test configuration.
Without that configuration, their skipped cases are not acceptance. The owned
loopback MongoDB runner can execute all enabled database cases using an approved
local binary:

```sh
node scripts/qa/run-mongo-integration.mjs "<approved-local-mongod-path>" --runInBand
```

See the [test architecture](test-suite-architecture.md),
[metrics workload procedure](admin-metrics-workload.md) and
[security upgrade plan](production-readiness-security-upgrade-plan.md) for exact
boundaries and known remaining work. `pnpm doctor:expo` is an additional tooling
check; do not infer its result from a passing export.

## Release acceptance

The backend exists in `backend/samvad-api`; do not treat implemented API modules
as nonexistent because older mock-stage notes said so. Configured provider
sandboxes, native signing/builds, real device journeys, hosted index provisioning,
security remediation, monitoring/recovery, capacity and rollout still need their
recorded acceptance. Keep platform update URLs tied to actual release metadata.
Use only disposable accounts and sandbox payments during development acceptance.
No local functional test result alone authorizes deployment or certifies the
complete product as production ready.
