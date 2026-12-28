# Standalone Exact 3 simulator builds

The [manual workflow](../../../../.github/workflows/exact3-mobile-lab.yml)
builds one disposable pilot per run. Keep the existing Exact 2 workflows,
Native Go kits and product installations on hold. Keep production data,
access tokens, test profiles and database files out of build inputs.

## Local checks on 28 December 2026

The workflow at `f18bd9b` is local. No run has produced a simulator
package. The [connected Todos recovery results](./connected-todos.md#check-task-controls-across-hosts)
cover web and AppKit. They do not qualify mobile storage or networking.

| Check         | Result                                                                                                                                                                                         |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared inputs | Compared the current Todos web and Mac sources to the tested builds. All eight inputs matched on each host. All 21 SQLite tests passed again.                                                  |
| iOS           | Strict checks, Swift parsing, module inspection and Contract cases passed for both apps. The compiler selected an arm64 simulator and a local Xcode link for each.                             |
| Android       | Strict checks, module inspection and Contract cases passed for both apps. The build planner reported a missing local Android SDK. The packaging check rejected both blocked plans.             |
| Packaging     | The two staged copies matched for every app and platform. Both ZIP fixtures accepted the pinned ARM64 SQLite library and rejected a one-byte change. These fixtures contain no app executable. |
| Tools         | The Kotlin 2.2.21 launcher ran on the local JDK 17. The hosted JDK 21 and SDK setup still need a run. All 64 Nx release tests passed.                                                          |

Use the [iOS setup](./migration.md#check-the-ios-controls-locally) and
[Android dependency setup](./android-providers.md) to repeat the checks.

```sh
pnpm nx run @vx:test:release --skipNxCache
pnpm nx run-many -p todos-native notes-native -t check-exact3-ios check-exact3-android --parallel=1 --skipNxCache
```

## After publication is approved

1. Review the published `timeline` commit and the Exact 3 pin
   `c4ad19469dad4a860ec2389223e894a86c683187`. Select **Build an Exact 3 simulator pilot**
   in Actions, select `timeline` and enter its full commit ID.
2. Select `todos` and `ios` first. Repeat for `android`, then for
   `notes` on each platform. Each job stages fresh app sources and compares
   the files against the checked inputs. No backend checkout is required.
3. Inspect the [package checks](../../../tools/release/exact3-lab.mjs).
   The iOS job links the Swift modules from source for iPhone and iPad and
   checks the simulator signature. The Android job uses a disposable debug
   key and checks the APK signature, API level, CPU architecture and SQLite
   bytes. Both check the packaged Exact module receipt and application ID.
4. Download the artifact for the chosen run **and attempt** to the lab Mac
   within three days. Match `build.json` to the Actions run, commit, product,
   platform and Exact pin. Compare its `sha256` to `shasum -a 256 simulator.zip`
   or `shasum -a 256 emulator.apk` after extracting the outer artifact.
   Stop on any mismatch. The receipt identifies a build and says nothing
   about a successful launch.

| Pilot | Bundle or package ID                | Lab storage and transport                                                                                |
| ----- | ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Todos | `app.vezham.todos.exact3.connected` | Use a migrated schema-2 copy and a disposable loopback Go fixture. Only this APK permits cleartext HTTP. |
| Notes | `app.vezham.notes.exact3`           | Use a separate scratch store. Keep cleartext disabled.                                                   |

## Lab acceptance still required

Use the [dedicated lab targets](../live-simulators.md). Check iPhone 17 Pro,
iPad and Duo before the Android emulator. A simulator bundle runs only
in Simulator. The Android kit targets arm64 and API 31 or later. A new
job generates a new Android debug key. Preserve an existing installation
if its key differs and choose a separate disposable emulator.

For Todos, put the test database in the app's data container on iOS and
set `VX_TODO_DATABASE` and `VX_TODO_PORT` for that process. On Android,
follow the [emulator port instructions](./android-providers.md#still-required-on-the-lab).
Verify cold launch, an offline edit through restart, account and workspace
isolation, a dropped acknowledgement, replay exactly once and a closed-store
rollback. Preserve the original database. For Notes, verify the
[storage and recovery cases](./notes.md) with a separate copy.

Record the build digest, run, attempt, model, OS, assertions and recovery
result per target. Keep this evidence separate from Native Go live
preview, hardware tests and release approval.
