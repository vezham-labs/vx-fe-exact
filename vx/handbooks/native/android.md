# Stock Android verification

The first build target is Todos with Exact's stock Android reader. Compile on
a worker. The Apple developer Mac needs no Android SDK, Gradle or emulator.

## Central worker

After publishing the reviewed revision, run `pnpm nx run todos-native:build-android-ci`.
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

The workflow and hardware checks are pending. A successful APK build alone
does not prove rendering, input or switching behavior.

## Trusted switching fixture

Use `pnpm nx run native-go:build-android-ci` for the separate
`app.vezham.native.go` development APK. Use a fresh artifact folder and the
matching summary digest, then run `pnpm nx run native-go:test-android`.
To open that build on the same selected device, run `pnpm nx run native-go:android`.

The [stock adapter](../../../apps-internals/native-go/tools/stock.mjs) gives
the two existing single-screen Contracts one outer selector. It stages their
screen bodies and TypeScript modules in a temporary project. Changing the
selection creates fresh data for both examples. The adapter assumes the
current single home route and rejects a different screen structure.
A single app runtime holds both trusted examples. Never supply credentials
or third-party code. A product requiring account or storage isolation needs
a dedicated build until Android session isolation is verified.

`pnpm nx run native-go:test-stock-mac` compiles the same Contract and modules
for the Mac host, uses a temporary signed copy of Native Go, and runs 27 steps
with 13 assertions. This proves the switching behavior on macOS. Android
rendering, touch, keyboard and lifecycle behavior need a real Android run.
