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

### Provider results on 28 December 2026

At `c87090c2` the [Apple provider target](./migration.md#check-the-apple-storage-providers)
linked all seven Todos operations and both Notes operations for arm64
iOS Simulator with SDK 27.2. Two separate checks renamed `enter` and
`writeBook` in throwaway copies. Swift rejected both at the generated call.

On macOS and the JVM, the same TypeScript scenarios verified a lost
acknowledgement, rollback, one owner retry with the same operation ID,
workspace switching and rejection of three incompatible Todo stores.
Notes preserved the old schema after a failed upgrade and accepted a
legacy edit after a successful upgrade. Trash and restore also passed.
The four mobile compiler and Contract targets passed separately.
No app was installed. UIKit, Android rendering, application lifecycle
and the packaged network settings still require lab runs.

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
4. After a successful upload, download the artifact for the chosen run
   **and attempt** within three days. Extract the outer archive into an
   empty folder. [Verify the download](#verify-the-download) before
   unpacking the inner ZIP or installing the APK.

| Pilot | Bundle or package ID                | Lab storage and transport                                                                                |
| ----- | ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Todos | `app.vezham.todos.exact3.connected` | Use a migrated schema-2 copy and a disposable loopback Go fixture. Only this APK permits cleartext HTTP. |
| Notes | `app.vezham.notes.exact3`           | Use a separate scratch store. Keep cleartext disabled.                                                   |

## Verify the download

Use the **Exact 3 simulator package** summary from the successful
`vezham-labs/vx-fe-exact` job on `timeline`. Confirm the product,
target, run ID, attempt and full reviewed commit in `VX_KIT_NAME`.
Take `VX_KIT_RECEIPT_SHA256` from that same summary. Keep the summary
separate from the downloaded files. A checksum computed only from the
local receipt cannot detect replacement of both files.

On `vezham-lab-mini` use Node 24 and a [reviewed copy of the verifier](../../../tools/release/exact3-kit.mjs)
from the selected source revision. Transfer this one file separately
through Rex if the lab has no checkout. It requires no pnpm install,
SDK, simulator or network connection.

```sh
# Set VX_KIT_NAME and VX_KIT_RECEIPT_SHA256 from the reviewed job summary first.
export VX_KIT_DIR="/absolute/path/to/extracted-artifact"
node /path/to/reviewed/exact3-kit.mjs
```

In a prepared checkout, run `pnpm nx run @vx:verify-exact3-kit` with
those same three variables. The target always reads the actual files.
Expect `Verified package only` with the bundle ID, filename and package
SHA-256. The command checks the receipt digest, build identity, Exact
pin, platform provider and package bytes. It rejects extra entries and
symbolic links. Stop on failure and compare the run and attempt before
downloading a fresh copy. Keep the verified files unchanged through
installation.

At `8d330bdc` all 76 release tests passed. Local ZIP fixtures exercised
the real staged manifests for Todos (7 iOS inputs and 11 Android inputs)
and Notes (8 and 12). Both Android fixtures included the pinned arm64
SQLite library. The Nx command passed on the Todos Android fixture.
The standalone checks rejected a changed package even when its local
receipt was replaced. The fixtures contained no app executable.
A successful check establishes that the files match the reviewed job.
Record installation, launch and recovery separately.

## Rehearse Todos with a private Go service

Use one disposable database and one local session per run. Keep the
backend binary off the public build service. On the development Mac,
set `TODO_API_BIN` to the trusted Apple silicon
[Go fixture](./connected-todos.md#reproduce-locally) and run the
[packager](../../../../apps/todos-native/exact3/connected/package-lab.mjs).

```sh
pnpm nx run todos-native:package-exact3-lab --skipNxCache
```

The output gives the private ZIP path, ZIP SHA-256 and Go binary SHA-256.
The ZIP contains the executable and six source files. It excludes the
app, workspaces, session tickets and test databases. Transfer it privately.
Keep its digests with the test record. On the Apple silicon lab Mac, check
the ZIP against the sender's digest before extraction and the executable
against its digest before launch. Stop on a mismatch. Use Node 24.

```sh
shasum -a 256 "$zip"
lab=$(mktemp -d)
ditto -x -k "$zip" "$lab"
cd "$lab/todos-lab"
scripts=apps/todos-native/exact3/connected
shasum -a 256 "$scripts/todo-api"
node "$scripts/mobile-session.mjs"
```

The [session](../../../../apps/todos-native/exact3/connected/mobile-session.mjs)
prints a loopback `port`, an `exchange` directory and two unique titles,
`title` and `other`. Keep the terminal open. Use fresh copies of
`exchange/seed.sqlite` and later `exchange/restored.sqlite`. Each seed or
export must be a closed, standalone SQLite file. Stop the client before
copying. If a journal, WAL or shared memory file remains, stop and obtain
a clean closed copy. Preserve originals and never replace another
session's app or database.

- On iOS Simulator, copy the database to a fresh path inside the dedicated
  app's data container. Pass `SIMCTL_CHILD_VX_TODO_DATABASE` with the
  resolved path and `SIMCTL_CHILD_VX_TODO_PORT` with the printed port on
  each `xcrun simctl launch`. Switch to another fresh path for the restore.
- On the Android emulator, the disposable installation uses
  `noBackupFilesDir/todos.sqlite`. Use a separate clean test installation
  for the restore. Forward only the selected emulator's port with
  `adb -s "$serial" reverse --no-rebind tcp:48786 "tcp:$port"`.
  Remove only the mapping this run created when finished.

At each checkpoint, copy the closed working database into `exchange`
under the listed filename. Type the checkpoint name in the service
terminal and wait for the next prompt.

| Checkpoint | Client actions before export                                                                                                                                                                                  | Export          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `queued`   | Open the seed as Alice in North. Add `title` and sync. Expect one queued change and an unavailable service.                                                                                                   | `queued.sqlite` |
| `lost`     | Reopen as Alice in North and sync once. Go accepts the change and the service withholds its reply. The queue must still contain one change.                                                                   | `lost.sqlite`   |
| `peers`    | Use a fresh copy of `restored.sqlite`, generated by rolling the lost copy back to v1 and upgrading again. Sync as Bob in North and verify `title`. Reopen as Alice in South, add `other` and leave it queued. | `peers.sqlite`  |
| `synced`   | Reopen as Alice in North, sync once and restart. Expect one North task, revision 1, no pending North edits and no South task on screen.                                                                       | `synced.sqlite` |

A successful session prints `closed-copies-and-go` only after checking
the stopped Go database for one change, one task and one receipt across
two write attempts. It also checks that Bob's snapshot and the South
draft survived the retry. A mismatch, `quit` or EOF stops the service
without a pass. The exchange directory remains private for inspection.
Keep the device's UI checks and launch evidence separately.

### Test the private package on macOS

From a clean checkout, follow the [Mac archive setup](./mac-release.md#repeat-the-checks).
Use the same archive digest, paths, Go binary and restore client.
This target makes a new private ZIP, extracts it into an isolated directory
and drives a temporary copy of the archived app with the four checkpoints.

```sh
VX_MAC_ARCHIVE="$archive" \
VX_MAC_ARCHIVE_SHA256="$trusted_digest" \
pnpm nx run todos-native:test-exact3-lab-mac --skipNxCache
```

On 28 December 2026, `89ef4add` passed 46 AppKit steps over six
launches. The source app, seed, lost-reply copy and restored input
were unchanged. The `mac-lab-rehearsal` result covers the Mac app and
private service. Simulator acceptance still requires the checks below.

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
