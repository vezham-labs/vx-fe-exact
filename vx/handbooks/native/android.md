# Stock Android verification

The [Native Go fixture](#trusted-switching-fixture) passed on the stock
Android emulator. Use it for the launch checks after the two Apple simulators.
Standalone Todos and Notes each have a separate APK and test suite.
Keep the Android SDK, Gradle and emulator off the developer Mac.

## Central worker

After publishing the reviewed revision, run `pnpm nx run todos-native:build-android-ci`
or `pnpm nx run notes-native:build-android-ci`. The Notes worker links the local
`@vx/native` Contract library. Run `pnpm nx run notes-native:test-android-tools`
to check the verifier locally without an SDK.
The [workflow](../../../.github/workflows/native-android.yml) checks the Exact pin
and uses a Linux worker, JDK 21, Android SDK 37.2, build tools 37.0.0 and NDK
27.1.12297006. It requests an ARM64 development APK without installing it and
checks its signature, package ID and ABI. It has no production signing keys.
Keep preview artifacts free of credentials and customer data.

## Verify one device at a time

Use a clean checkout of the worker revision, the pinned Exact checkout, Bun
1.4.2, Node 24 and adb. Download the matching artifact into a fresh directory.
Use the SHA-256 from the trusted workflow summary. Select one dedicated Android
12 or newer ARM64 emulator or phone with USB debugging enabled.

```sh
adb devices -l
export ANDROID_SERIAL='<selected serial>'
export VX_ANDROID_KIT='<absolute directory containing build.json and the APK>'
export VX_ANDROID_SHA256='<APK digest from the workflow summary>'
pnpm nx run todos-native:test-android
pnpm nx run todos-native:android
```

The test checks the artifact and passes `EXACT_ANDROID_BIN` to the pinned
Exact test runner. It can replace the test device's `app.vezham.todos`
installation. Stop on signing conflicts. Never remove an existing app to get
past a mismatch. A pass requires the expected test to run without skips or
cache hits and the installed base APK to match the reviewed checksum. The
report marks recognized emulators. An unconfirmed device requires independent
physical confirmation. The runner saves an ignored report in
`apps/todos-native/dist/android`. Use `pnpm nx run todos-native:test-android-tools`
to run the artifact checks without an SDK or a device.

For Notes select the dedicated ARM64 emulator. Set the same three variables
to its serial and the Notes artifact directory and digest, then run
`pnpm nx run notes-native:test-android`. This can replace `app.vezham.notes`.
The verifier requires an emulator and the suite name from
[the product Contract](../../../apps/notes-native/app.test.contract).
Save the new `apps/notes-native/dist/android/passed-*.json` with the
artifact details. Confirm the [SQLite relaunch](./notes.md#verify-standalone-mobile-storage)
before marking this target verified.

Standalone Todos and Notes APKs and physical Android devices remain unverified.
Record their results separately from the Native Go fixture.

## Trusted switching fixture

[GitHub Actions run 49334875819](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49334875819)
built the Native Go APK at `8d08ed3`. The mini ran the ARM64 Medium Phone
emulator on Android 16, API 36. All 27 steps and 13 assertions passed in one
process. The installed APK digest matched the artifact. The [live lab](./live-simulators.md)
also verified four Todos revisions and recovery after a dropped response.
The mini handles authentication for the development reader over an adb
reverse mapping. The Android app has no pairing screen.

Use `pnpm nx run native-go:build-android-ci` for the separate
`app.vezham.native.go` development APK. Use a fresh artifact folder and the
matching summary digest, then run `pnpm nx run native-go:test-android`.
To open that build on the same selected device, run `pnpm nx run native-go:android`.

The [stock adapter](../../../apps-internals/native-go/tools/stock.mjs) gives
the two examples a Home screen, a recent project and a developer menu.
It stages the screen bodies and TypeScript modules in a temporary project.
Switching or reloading creates fresh data. The adapter requires the current
single home route. See [internal preview controls](./internal-preview.md#use-the-controls)
for the live reader.

A single app runtime holds both trusted examples. Never supply credentials
or third-party code. A product requiring account or storage isolation needs
a dedicated build until Android session isolation is verified.

`pnpm nx run native-go:test-stock-mac` compiles the same Contract and modules
for the Mac host, uses a temporary signed copy of Native Go, and runs 47 steps
with 19 assertions. Set `VX_LAB_BAKER` to the [cached tool](./notes.md#rehearse-notes-recovery)
from the pinned checkout to reuse it. On 23 December 2026 the Mac switching,
controls and Reminders suites passed with that tool. The [v0.1 emulator run](./live-simulators.md#native-go-v01-verification)
passed all 47 steps and 19 assertions on Android 16, followed by four live
Todos revisions. Use the [daily Nx workflow](./internal-preview.md#daily-previews-on-vezham-lab-mini)
for automatic pairing through the mini.
