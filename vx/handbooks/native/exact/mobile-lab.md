# Standalone Exact 3 simulator builds

The [manual workflow](../../../../.github/workflows/exact3-mobile-lab.yml)
built the historical Apple simulator kits. Use GitHub for Android and follow
the [build provider policy](../stable.md#build-providers) for new Apple kits. Keep production data,
access tokens, test profiles and database files out of build inputs.

## Local checks on 28 December 2026

The workflow first reached `timeline` at `50372792`. The [connected Todos recovery results](./connected-todos.md#check-task-controls-across-hosts)
cover web and AppKit. They do not qualify mobile storage or networking.

| Check         | Result                                                                                                                                                                                         |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared inputs | Compared the current Todos web and Mac sources to the tested builds. All eight inputs matched on each host. All 21 SQLite tests passed again.                                                  |
| iOS           | Strict checks, Swift parsing, module inspection and Contract cases passed for both apps. The compiler selected an arm64 simulator and a local Xcode link for each.                             |
| Android       | Strict checks, module inspection and Contract cases passed for both apps. The build planner reported a missing local Android SDK. The packaging check rejected both blocked plans.             |
| Packaging     | The two staged copies matched for every app and platform. Both ZIP fixtures accepted the pinned ARM64 SQLite library and rejected a one-byte change. These fixtures contain no app executable. |
| Tools         | The Kotlin 2.2.21 launcher ran on the local JDK 17. The initial release suite passed 64 tests. See the later packaged results below.                                                           |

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
These provider checks ran separately from the installed apps below.

## Standalone app results on 28 December 2026

### Apple simulator preflight

After GitHub cancelled jobs waiting for an Apple runner, a private build
at `8950b033` used the pinned Exact checkout and the iOS 27.2 SDK.
The lab verified the two signatures and file contents, launched the apps
on dedicated simulators and drove their controls with XCTest. Each
checkpoint opened a new process with a closed SQLite copy.

| Simulator             | Runtime     | Todos             | Notes             |
| --------------------- | ----------- | ----------------- | ----------------- |
| iPhone 17 Pro         | iOS 26.3    | 6 launches passed | 5 launches passed |
| iPad Pro 11-inch (M5) | iPadOS 26.3 | 6 launches passed | 5 launches passed |
| iPhone Duo            | iOS 27.3    | 6 launches passed | 5 launches passed |

Todos used the Go fixture at `436aef2` with local test identities.
A queued North edit survived a lost acknowledgement, rollback and upgrade.
Bob saw the accepted change in North. Alice's South draft stayed separate.
Two submissions of the same operation produced one receipt and cursor 1.
Notes opened, edited, moved a note to Trash, restored it to revision 5
and refused a future schema without changing its bytes.

Two additional Duo runs kept each app in its original process through
0°, 130°, 180° and back to 0°. Content width changed from 466 to 951
points and back. Notes switched to a split view and returned to the
compact editor. Todos kept a single pane. The drafts and enabled actions
survived all four positions.

Simulator normalized private archive modes from 0700 and 0600 to 0755
and 0644. The private check accounted for that change and compared every
file. The hosted workflow at `c656e4ae` sets the build mask before
packaging and requires the installed fingerprint to match exactly.
Keep the 33 recovery launches and two fold runs separate from Actions
evidence, Native Go and hardware results.

### GitHub iOS Simulator kits

The [Notes build](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52317854284)
at `c656e4ae` passed archive, receipt and signature verification.
The installed fingerprint on each simulator matched the signed bundle.
All five Notes checkpoints passed on iPhone 17 Pro (26.3), iPad Pro
11-inch (M5, 26.3) and Duo (27.3). Each restored notebook reached
revision 5. All three future-schema copies remained byte-identical.
A separate Duo run retained the same unsaved draft and enabled Save
through 0°, 130°, 180° and back to 0° in one process. It switched
from compact to split at 951 points and back at 466 points.

| Notes simulator | First launch | Four subsequent launches |
| --------------- | -----------: | -----------------------: |
| iPhone 17 Pro   |       551 ms |               363–421 ms |
| iPad Pro        |       564 ms |               365–412 ms |
| Duo             |     7,955 ms |             981–2,832 ms |

Each number measures process start to the first display-link target
after the first commit. The UI check can observe a later frame. Treat
the slow first Duo launch separately from the [42 controlled startup
launches](./measure-ios-start.md). These samples do not measure first
input or hardware latency.

The [Todos build](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52320920419)
at `ef1d3153` passed the same package and installed fingerprint checks.
All six recovery launches passed on each of the three simulators.
Each run used a migrated SQLite copy. The offline edit survived the
lost response and rollback. Two attempts with the same operation ID
left one receipt and cursor 1 in the Go fixture. The other workspace
stayed isolated. Reopening confirmed the replayed state.

A separate Duo run kept its draft and enabled action in one process
at 0°, 130°, 180° and back to 0°. Todos kept one pane while its width
changed from 466 to 951 points and back. The first display-link
measurements use the same method as Notes.

| Todos simulator | First launch | Five subsequent launches |
| --------------- | -----------: | -----------------------: |
| iPhone 17 Pro   |       498 ms |               332–390 ms |
| iPad Pro        |       491 ms |               318–367 ms |
| Duo             |     2,704 ms |             972–1,513 ms |

### Android package checks

The [Todos](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52313669433)
and [Notes](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52313675816)
jobs at `fab491f8` produced verified arm64 apps and test-only companions.
Both pairs passed signer, package and target checks. The first Android 16
emulator runs exposed two issues that the JVM checks missed.

- ADB preserved the HTTP Host on port 48786. Forwarding to a random
  host port returned 403. The helper at `33b1bf65` uses the same port
  on both ends for Android and refuses a second listener.
- SQLite rejected the system app-directory alias. The provider at
  `ef1d3153` [resolves the app root](./android-providers.md#storage-and-session-boundaries).
  The regression suite exercises an aliased root, a redirected directory
  and a linked database. Both Android Contract checks and the shared
  provider suite passed after the change.

### Android emulator recovery after both fixes

The corrected [Notes](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52320417991)
and [Todos](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52322258542)
packages at `ef1d3153` ran on the dedicated Android 16 emulator
(API 36, arm64). The lab checked the archive, receipt, app and companion
signatures, and the packaged SQLite driver before exercising the UI.
Each checkpoint used a fresh process and a closed database copy.

- Notes passed five launches. Opening, editing, moving to Trash and
  restoring reached revision 5. Refusing a newer schema left the bytes
  unchanged.
- Todos passed six launches. A queued edit survived an unacknowledged
  write. A second member and another workspace saw their own state.
  Replaying the edit and reopening the app left one receipt and cursor 1
  for two attempts against the loopback Go fixture.

Use the linked builds when reviewing the evidence. A second successful
build for the same revision has its own receipt and disposable signing key.

A separate [Android startup check](./measure-android-start.md) ran 12
cold launches against these same kits. Exclude those launches from the
recovery totals.

### Hosted recovery totals

| Target                             | Todos | Notes | Additional checks          |
| ---------------------------------- | ----: | ----: | -------------------------- |
| iPhone 17 Pro, iOS 26.3            |     6 |     5 | Installed bundle matched   |
| iPad Pro 11-inch (M5), iPadOS 26.3 |     6 |     5 | Installed bundle matched   |
| iPhone Duo, iOS 27.3               |     6 |     5 | Two separate fold runs     |
| Android 16, API 36                 |     6 |     5 | Verified app and companion |
| Total recovery launches            |    24 |    20 | Fold runs excluded         |

The [Nx report check](#check-returned-lab-reports) passed for all four
hosted kits. These totals exclude the private Apple preflight. Each app
used test data. Native Go, production login, physical devices and
minimum supported OS versions need separate evidence.

## Start a hosted run

The mini verified the private Go companion and the separate lab tools
over mutual TLS. The staged iOS inputs matched the expected counts of
seven for Todos and eight for Notes. This only checks preparation.
For Android, `e026213f` adds a second HTTPS route for Maven Central
artifacts. Each download must pass the original SHA-256 pin. The Kotlin
2.2.21 compiler matched byte for byte across both sources in local tests.

Keep `use_macos_26` off for Xcode 27 SDK testing. Turn it on for
an Apple compatibility build when the primary queue is busy. This only
changes the current run. Use the current SDK build for Duo fold coverage.

1. Review the published `timeline` commit and the Exact 3 pin
   `c4ad19469dad4a860ec2389223e894a86c683187`. Select **Build an Exact 3 simulator pilot**
   in Actions, select `timeline` and enter its full commit ID.
2. Select `todos` and `ios` first. Repeat for `android`, then for
   `notes` on each platform. Each job stages fresh app sources and compares
   the files against the checked inputs. No backend checkout is required.
3. Inspect the [package checks](../../../tools/native-kit/exact3-lab.mjs).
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

On `vezham-lab-mini` use Node 24 and a [reviewed copy of the verifier](../../../tools/native-kit/exact3-kit.mjs)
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

### Check returned lab reports

Use the same three kit variables and keep the trusted lab's JSON exports
outside the artifact folder. Run once per app and platform. Choose the
receipt from the job that produced the installed app, even if another
job built the same commit.

```sh
export VX_LAB_REPORTS="/absolute/path/to/private-reports"
pnpm nx run @vx:verify-exact3-mobile
```

For Todos, supply `android-todos.json` for the emulator or
`iphone-todos.json`, `ipad-todos.json`, `duo-todos.json` and
`fold-todos.json` together for Apple. Replace `todos` with `notes`
for Notes. The [report checker](../../../tools/release/exact3-mobile-evidence.mjs)
rechecks the package, then checks the lab's model, ordered launches,
storage outcomes and Duo positions for this pilot matrix. It expects
18 Todos and 15 Notes recovery launches on Apple, one fold run each,
and six Todos and five Notes launches on Android.

The checker compares reports supplied by the trusted lab. Keep the
original closure checks, signature verification and authenticated
transfer in the test procedure. Matching JSON cannot establish who
ran the test or whether a physical device works.

## Transfer closed SQLite files on Android

Use a fresh, disposable, read-only instance of `Medium_Phone_API_36.1`.
Confirm that neither the pilot nor its `.fixture` package is installed.
Select that emulator's serial in `VX_ANDROID_SERIAL` and keep the three
verified kit variables above. Set a new owner ID per pilot and keep it
for the session. Use synthetic lab data only.

```sh
export VX_FIXTURE_RUN="$(node -p 'require("node:crypto").randomBytes(16).toString("hex")')"
adb -s "$VX_ANDROID_SERIAL" install "$VX_KIT_DIR/emulator.apk"
adb -s "$VX_ANDROID_SERIAL" install -t "$VX_KIT_DIR/fixture.apk"
client=vx/tools/native/android-fixture/transfer.mjs
node "$client" seed "$input"
```

The second APK is a test-only instrumentation package signed with the
same disposable key. It works with the non-debuggable pilot. The
[transfer client](../../../tools/native/android-fixture/transfer.mjs)
checks both installed APKs against the verified receipt. Stop the pilot
before each transfer. Use `node "$client" capture "$output"` for a new
export path. To replace this session's database, use
`node "$client" seed "$next_input" "$output"` with the last closed export.
The fixture rejects another owner, unexpected current contents, open
journals and oversized copies. Preserve failures for inspection. Never
install the fixture on a physical device or include it in a release.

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
Use the [matching access file format](../connected-todos.md#local-ticket-expiry).
On 29 December 2026 the extracted companion with Go revision `20838e7`
served the selected workspace, denied the other workspace with 403
and rejected a revoked ticket with 401 before and after a fresh login.
This was a loopback check on the developer Mac. The previous simulator
reports remain tied to their original service and kit.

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
# Choose one command for the current target.
node "$scripts/mobile-session.mjs"             # iOS Simulator
# For Android, run node "$scripts/mobile-session.mjs" --android instead.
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
  `noBackupFilesDir/todos.sqlite`. Use the [transfer client](#transfer-closed-sqlite-files-on-android)
  for the seed, exports and restore. Start the helper with `--android` and
  confirm it printed port `48786`. ADB preserves the HTTP Host header.
  Forwarding to a random port causes the broker to reject sign-in.
  If the port is busy, leave the other session alone and retry later.
  Run `adb -s "$serial" reverse --no-rebind tcp:48786 tcp:48786`.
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

## Rehearse Notes with closed SQLite copies

Use a disposable installation and a fresh notebook per launch. The
[Notes helper](../../../../apps/notes-native/exact3/mobile-session.mjs)
runs by itself under Node 24 on the lab Mac. It uses local test data
and needs no Go service, account or network. Compare its SHA-256 with
the reviewed revision before running a transferred copy.

```sh
shasum -a 256 apps/notes-native/exact3/mobile-session.mjs
node apps/notes-native/exact3/mobile-session.mjs
```

Keep the helper running. Each prompt supplies a checkpoint name, the
`source` and `output` paths, a random title and the replacement body.
Copy the source into the dedicated app's private storage before launch.
Keep the originals in the exchange directory intact.

- On iOS Simulator, choose a new absolute file path inside the app's data
  container. Set `SIMCTL_CHILD_VX_NOTES_DATABASE` to that path for each
  `xcrun simctl launch` on the selected simulator.
- On Android, use the test installation's `noBackupFilesDir/notes.sqlite`.
  After each export, preserve the previous working file separately before
  placing the next source. Stop if the installation or file belongs to
  another session.

| Checkpoint | What to observe in the app                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `opened`   | Open the Travel note with the supplied title and body `Original`. Exit without saving. The notebook must still use schema 0.        |
| `edited`   | Save the body `Saved offline` once. The first write upgrades the notebook to schema 1 and revision 2.                               |
| `trashed`  | The helper pins a copy with a legacy two-column update. Find it under Pinned, verify the body and move it to Trash.                 |
| `restored` | Restore the note from Trash. Verify that Pinned still shows the title and offline body.                                             |
| `refused`  | Open the supplied schema 2 copy. Check for the storage or version warning and absence of the note. Its bytes must remain identical. |

After **each** action, stop the app and confirm that the process exited.
Check the source on the simulator or emulator for `-journal`, `-wal`
and `-shm` files. If any remain, obtain a closed standalone database.
Never discard those files to make the check pass. Copy the result to
the specified new `output` path and type only the checkpoint name in
the helper terminal. Wait for the next prompt.

Success prints `notes-sqlite-copies-only`, revision 5 and eight SHA-256
digests. The helper verifies schema, contents and earlier files, including
the future database. It cannot establish which app ran or what appeared
on screen. Record launches and UI observations separately. A mismatch or
early EOF ends the check without a pass. Keep the private directory for
inspection and use a new run for any retry.

### Verify the installed Notes app on iOS Simulator

Use the reviewed checkout that matches the build. On the mini, Node 24
can run the [session](../../../../apps/notes-native/exact3/mobile-session-ios.mjs)
directly with the files in that checkout. No package install is needed.
Set the three variables from [Verify the download](#verify-the-download).
Check the available devices, assign the dedicated simulator UDID to
`EXACT_SIM` and boot just that device. Use `iphone` for iPhone 17 Pro,
`ipad` for iPad Pro 11-inch M5 or `duo` for the dedicated foldable.
Inspect the installed apps first. Preserve any installation that belongs
to another session. Install the verified simulator app only on the
dedicated target and leave the app closed.

```sh
export VX_LAB_FAMILY=iphone
export EXACT_SIM
export VX_NOTES_IOS_REPORT="$(mktemp -d)/notes-ios.json"
node apps/notes-native/exact3/mobile-session-ios.mjs
```

In a configured Nx workspace, the equivalent target is
`pnpm nx run notes-native:test-exact3-lab-ios --skipNxCache`.
The runner checks the staged source hashes and compares the installed
app's files with the fingerprint recorded by the builder. It starts
five fresh processes with isolated SQLite copies. On the three edit
prompts, save the specified body once, move the pinned note to Trash,
then restore it from Trash. Wait for each prompt before interacting.

A passing report ties the observed initial labels, launches and closed
SQLite copies to the selected device and build. Save a separate record
of visual layout, accessibility and Duo folding. The display-link
measurement alone cannot establish the time a user waits to edit.

### Repeat the Notes checks on macOS

Use the [verified development app](./notes.md#reproduce-the-checks).
The following target reuses that app. It runs five fresh AppKit processes
and checks rendered text and actions as well as each SQLite export.

```sh
export VX_NOTES_LAB_APP="$PWD/apps/notes-native/target/exact3/macos/.exact/build/macos/VezhamNotes.app"
pnpm nx run notes-native:test-exact3-lab-mac --skipNxCache
pnpm nx run @vx:test:release --skipNxCache
```

The [Swift](./migration.md#check-the-apple-storage-providers) and
[Kotlin](./android-providers.md#run-the-checks) provider targets exercise
the same handoff through staged TypeScript. Their database checks cover
the storage code separately from mobile rendering and the packaged apps.

On 28 December 2026 the development app passed 30 AppKit steps across
five launches with the `1ec4c738` test. The saved note kept its offline
body and pin across Trash and restore. The newer database matched
the input byte for byte. All 89 release-tooling tests passed.
The Kotlin provider completed the same five checkpoints on the JVM.

At `b2af5cf2` the Apple provider target passed on a separate run after
earlier disk interruptions. Both `TodoStore` and `Notebook` linked for
arm64 iOS Simulator with an iOS 17.0 deployment target. On macOS the
generated Swift calls completed all five Notes handoffs. The same run
verified Todos rollback, lost acknowledgements, owner-only replay,
workspace isolation and revocation against the local Go fixture.
This run used temporary build storage and started with 1,126 MiB free.
The lowest observed value was 840 MiB. These measurements describe the
provider check alone. The [optimized Mac app](./mac-release.md#current-notes-header-and-both-optimized-mac-replays)
subsequently passed recovery. Record mobile UI results separately.

## Repeat the lab checks

Use the [dedicated lab targets](./native-go.md#verify-another-project-on-mobile). Check iPhone 17 Pro,
iPad and Duo before the Android emulator. A simulator bundle runs only
in Simulator. The Android kit targets arm64 and API 31 or later. A new
job generates a new Android debug key. Preserve an existing installation
if its key differs and choose a separate disposable emulator.

For Todos, put the test database in the app's data container on iOS and
set `VX_TODO_DATABASE` and `VX_TODO_PORT` for that process. On Android,
follow the [emulator port instructions](./android-providers.md#repeat-the-emulator-checks).
Verify cold launch, an offline edit through restart, account and workspace
isolation, a dropped acknowledgement, replay exactly once and a closed-store
rollback. Preserve the original database. For Notes, verify the
[five closed exports](#rehearse-notes-with-closed-sqlite-copies) and
[storage and recovery cases](./notes.md) with separate copies.

Record the build digest, run, attempt, model, OS, assertions and recovery
result per target. Keep this evidence separate from Native Go live
preview, hardware tests and release approval.
