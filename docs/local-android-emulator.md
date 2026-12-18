# Run the backend and mobile app on an Android emulator (Windows)

This guide runs the Samvad API on the Windows host and the Expo development
client on an Android emulator. Android's special host address `10.0.2.2`
lets the emulator reach the API listening on the host's `localhost`.

## Prerequisites

- Node.js 22 and pnpm 11 (the versions declared in the root `package.json`)
- Android Studio / Android SDK, with `adb` and `emulator` on `PATH`
- An Android virtual device (AVD); this workspace currently has `Pixel_9`
- Backend credentials in `backend/samvad-api/.env`. The API validates its
  required MongoDB, Firebase, JWT, Agora, and R2 variables at startup.
- `apps/mobile/google-services.json` from the matching Firebase project when
  running the real phone-authentication flow.

Install dependencies once from the repository root:

```powershell
pnpm install
npm --prefix backend/samvad-api install
```

## 1. Configure the mobile client

Create `apps/mobile/.env` from `apps/mobile/.env.example` if it does not yet
exist. For a local Android emulator, use these values:

```env
EXPO_PUBLIC_CONNECTO_ENV=development
EXPO_PUBLIC_CONNECTO_MOCK_MODE=false
EXPO_PUBLIC_CONNECTO_PROVIDER=staging
EXPO_PUBLIC_CONNECTO_API_BASE_URL=http://10.0.2.2:4000/api/v1
```

Do not use `localhost` for `EXPO_PUBLIC_CONNECTO_API_BASE_URL`: from Android
that means the emulator itself, not the Windows machine.

## 2. Start the backend

Open a PowerShell window in the repository root and run:

```powershell
cd backend/samvad-api
npm run build
npm run start:local
```

`start:local` loads `backend/samvad-api/.env` and serves the API on port 4000.
Keep this terminal open. Verify it in a second PowerShell window:

```powershell
Invoke-WebRequest http://localhost:4000/api/v1/health
```

It should return HTTP `200`. For source watching instead of the compiled
startup command, use:

```powershell
node -r dotenv/config ./node_modules/@nestjs/cli/bin/nest.js start --watch
```

Run that command from `backend/samvad-api` too.

## 3. Start an emulator

List the installed virtual devices, then boot one:

```powershell
emulator -list-avds
emulator -avd Pixel_9
```

Wait until Android has finished booting. Confirm that `adb` can see it:

```powershell
adb devices -l
adb -s emulator-5554 shell getprop sys.boot_completed
```

The final command prints `1` when the emulator is ready. Substitute the
device ID shown by `adb devices` if it differs from `emulator-5554`.

## 4. Build/install the Android development client and start Metro

In another PowerShell window at the repository root, run:

```powershell
pnpm --filter @connecto/mobile dev:android
```

This prepares the Windows Expo module paths, builds/installs the native debug
client if necessary, starts Metro on port 8081, and opens the app on the
running emulator. The preparation step also creates short `C:\connecto-*`
junctions for long pnpm native-module paths, including Razorpay codegen. The
first native build can take several minutes.

If the debug client is already installed, the faster alternative is:

```powershell
pnpm dev:mobile
```

Then press `a` in the Metro terminal to open the app on the emulator. Metro
should report that it is listening on `http://localhost:8081`.

## Verify and stop

- API health: `http://localhost:4000/api/v1/health` returns `200`.
- Metro: open `http://localhost:8081` on the host; it returns `200`.
- The mobile app should open in the emulator and call
  `http://10.0.2.2:4000/api/v1`.

Use `Ctrl+C` in the backend and Metro terminals to stop them. To close the
emulator from another terminal, run:

```powershell
adb -s emulator-5554 emu kill
```

## Common issues

| Symptom                                                                 | Check                                                                                                                                                                             |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App cannot reach the API                                                | Ensure the backend is healthy on host port 4000 and the mobile URL uses `10.0.2.2`, not `localhost`.                                                                              |
| Android cannot connect over HTTP                                        | Rebuild the debug client after changing the API URL; `app.config.ts` adds Android cleartext support only for the emulator URL.                                                    |
| API stops during startup                                                | Read the missing-variable error and complete `backend/samvad-api/.env`; this backend intentionally fails fast.                                                                    |
| Firebase sign-in fails                                                  | Use `google-services.json` and Firebase credentials from the same Firebase project, with Phone Authentication enabled.                                                            |
| Ninja reports `Filename longer than 260 characters` for a native module | Run `pnpm --filter @connecto/mobile prepare:android-paths`, confirm the matching `C:\connecto-*` junction exists, then rerun `dev:android`. Razorpay uses `C:\connecto-razorpay`. |
| `adb` finds no device                                                   | Start the AVD in Android Studio or with `emulator -avd Pixel_9`, then run `adb devices` again.                                                                                    |
