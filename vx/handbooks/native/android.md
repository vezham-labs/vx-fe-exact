# Stock Android verification

**Exact 2 reference.** For Exact 3, use the [Android lab instructions](./exact/native-go-android.md).

The [Native Go fixture](#trusted-switching-fixture) passed on the stock
Android emulator. Use it for the launch checks after the two Apple simulators.
Standalone Todos and Notes each have a separate APK and test suite.
Keep the Android SDK, Gradle and emulator off the developer Mac.

For the separate [Exact 3 storage and sync checks](./exact/android-providers.md),
run the Android compiler, Contract and JVM targets in that guide. The central
worker commands below still select the pinned Exact 2 baseline.

## Central worker

After publishing the reviewed revision, run `pnpm nx run todos-native:exact2-build-android-ci`
or `pnpm nx run notes-native:exact2-build-android-ci`. The Notes worker links the local
`@vx/native` Contract library. Run `pnpm nx run notes-native:test-android-tools`
to check the verifier locally without an SDK.
The [workflow](../../../.github/workflows/native-android.yml) checks the Exact pin
and uses a Linux worker, JDK 21, Android SDK 37.2, build tools 37.0.0 and NDK
27.1.12297006. It requests an ARM64 development APK without installing it and
checks its signature, package ID and ABI. It has no production signing keys.
Keep preview artifacts free of credentials and customer data.

## Run standalone apps on the mini

Use this path for **standalone** Todos and Notes. The workflow includes
the compiled `suite.json`, application APK, build manifest and a
[portable runner](../../tools/native/portable-android.mjs). The mini needs
Node 24, its existing Android tools and Xcode for lab capacity checks.
It can run the suite without a project checkout, Bun, Gradle or a compiler.

Choose the successful `Exact 2 rollback · Native Android` run for the reviewed `timeline`
commit. Confirm the project and attempt. Keep the ZIP intact when
transferring it to the mini. Before running any code from the archive,
compare its SHA-256 with the artifact digest from GitHub. Take the separate
**build.json** digest from that run’s summary. The runner checks it before
starting the emulator. The manifest binds the APK, compiled suite, app
identity, Exact revision, source commit and workflow attempt.

In Rex, wait for the lab to be idle and end any live preview standby
session. Confirm that `Medium_Phone_API_36.1` is available and
`~/VezhamSim` exists. Set `ZIP` to the absolute path of the unmodified
artifact and `ZIP_SHA` to its 64 hex digits without the `sha256:` prefix.

```sh
(
  set -eu
  test "$(shasum -a 256 "${ZIP:?Set the downloaded ZIP path}" | cut -d' ' -f1)" = "${ZIP_SHA:?Set the GitHub artifact digest}"
  VX_ANDROID_KIT="$(mktemp -d "$HOME/VezhamSim/standalone.XXXXXXXX")"
  export VX_ANDROID_KIT
  ditto -x -k "$ZIP" "$VX_ANDROID_KIT"
  export VX_ANDROID_BUILD_SHA256='<build.json SHA-256 from the workflow summary>'
  cd "$VX_ANDROID_KIT"
  node vx/tools/native/portable-android.mjs notes-native
)
```

For Todos, use its own archive and digests and pass `todos-native`.
On a provisioned lab Mac with a trusted workspace at the tested revision,
set `VX_ANDROID_KIT` and `VX_ANDROID_BUILD_SHA256` in that shell and use
`pnpm nx run notes-native:exact2-test-android-lab` or
`pnpm nx run todos-native:exact2-test-android-lab` instead.

The runner reserves the lab, starts a read-only emulator and verifies the
installed APK around the test. It uses no connection to a Go service.
The Notes reload must open the same isolated store with a different
process ID. Confirm two saved notes, the edited body and one pinned note.
The runner saves `android-passed-*.json` in the kit after successful emulator
shutdown. Keep that file and its printed digest with the original build
and artifact digests. A missing report or any failed check leaves the
target unverified.

| Standalone app | Steps | Assertions | Processes |
| -------------- | ----: | ---------: | --------: |
| Todos          |    68 |         30 |         1 |
| Notes          |    66 |         23 |         2 |

On 26 December 2026 the packaged runner replayed both real suites on the
existing **macOS** development hosts with disposable data. The Android
installation and transport still require an Actions APK and emulator run.
The earlier Native Go kit only covers session previews.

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
pnpm nx run todos-native:exact2-test-android
pnpm nx run todos-native:exact2-android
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

For an additional Exact CLI check of Notes, select the dedicated ARM64 emulator. Set the same three variables
to its serial and the Notes artifact directory and digest, then run
`pnpm nx run notes-native:exact2-test-android`. This can replace `app.vezham.notes`.
The verifier requires an emulator and the suite name from
[the product Contract](../../../apps/notes-native/app.test.contract).
Save the new `apps/notes-native/dist/android/passed-*.json` with the
artifact details. Use the [portable lab run](#run-standalone-apps-on-the-mini) to record
both process IDs for SQLite recovery.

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

Use `pnpm nx run native-go:exact2-build-android-ci` for the separate
`app.vezham.native.go` development APK. Use a fresh artifact folder and the
matching summary digest, then run `pnpm nx run native-go:exact2-test-android`.
To open that build on the same selected device, run `pnpm nx run native-go:exact2-android`.

The [stock adapter](../../../apps-internals/native-go/tools/stock.mjs) gives
the two examples a Home screen, a recent project and a developer menu.
It stages the screen bodies and TypeScript modules in a temporary project.
Switching or reloading creates fresh data. The adapter requires the current
single home route. See [internal preview controls](./internal-preview.md#use-the-controls)
for the live reader.

A single app runtime holds both trusted examples. Never supply credentials
or third-party code. A product requiring account or storage isolation needs
a dedicated build until Android session isolation is verified.

`pnpm nx run native-go:exact2-test-stock-mac` compiles the same Contract and modules
for the Mac host, uses a temporary signed copy of Native Go, and runs 47 steps
with 19 assertions. Set `VX_LAB_BAKER` to the [cached tool](./notes.md#rehearse-notes-recovery)
from the pinned checkout to reuse it. On 23 December 2026 the Mac switching,
controls and Reminders suites passed with that tool. The [v0.1 emulator run](./live-simulators.md#native-go-v01-verification)
passed all 47 steps and 19 assertions on Android 16, followed by four live
Todos revisions. Use the [daily Nx workflow](./internal-preview.md#daily-previews-on-vezham-lab-mini)
for automatic pairing through the mini.
