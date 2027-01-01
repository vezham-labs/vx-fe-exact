# Native Go on the Exact 3 Android Emulator

This internal check connects the developer Mac to one disposable arm64 Android
emulator on the shared lab mini. The developer Mac compiles the Contract and
TypeScript changes. GitHub Actions builds the APK. The mini needs the Android
SDK tools, the existing API 36 AVD and Node 24. It needs no project dependencies
or Rust toolchain.

The test uses `app.vezham.native.go.exact3` with the pinned Exact revision
`55ff8f57f04f6047f1d2c2ddbf90c2621808eca9`. The older Native Go app,
the standalone clients and the Apple simulator builds have independent IDs
and verification results.

## TypeScript preview startup

The development build keeps the dynamic plan reader for changing projects. For a TypeScript-only APK the Kotlin host skips installation of compiled app libraries. The [Android overlay](../../../../apps-internals/native-go/tools/exact3/android-overlay.mjs) gives the Rust loader the same rule in the temporary SDK copy. With different rules, the loader waits for a library and the initial Notes query stays pending. The heading can appear while New note remains disabled.

After an engine update, check the actual count and the ability to create and save a note. A rendered heading or a valid APK alone is insufficient. Keep the source transform strict so a changed upstream selector fails the check. Standalone builds use their own unmodified builder.

## Prepare a verified kit

1. From the workspace, run `pnpm nx run native-go:test-exact3-android --skipNxCache`.
   This checks the four source variants and applies the overlay in a temporary
   copy of the upstream Android sources. It leaves the checkout unchanged.
   With a [registered product](./native-go.md#verify-another-project-on-mobile),
   require seven loopback packets and the expected product key in the output.
2. Dispatch [the Android workflow](../../../../.github/workflows/exact3-native-go.yml)
   manually at the reviewed `upgrade/exact3-2027-01` SHA during this review.
   Use the full commit as the `commit` input. Require the same SHA as the Apple kit.
   The hosted runner applies the overlay only to its disposable checkout and uses
   Exact’s development engine. It verifies the APK signature, platform, minimum
   SDK, launch assets and manifest before uploading the kit for three days.
3. Match the workflow, branch, commit, run and attempt. Verify the artifact
   digest against GitHub and the SHA-256 of `build.json` against the job log.
   Keep exactly `native-go.apk` and `build.json` together. Set
   `VX_ANDROID_RECEIPT_SHA256` on both Macs from the verified job output.
4. On the mini, use the reviewed workspace or transfer the seven files below
   preserving their relative paths. Keep the kit, reports and TLS keys outside
   the repository. Exchange only public certificates over the trusted Rex session.

```text
apps-internals/native-go/tools/exact3/android-mini.mjs
apps-internals/native-go/tools/exact3/android-observe.mjs
vx/tools/native-kit/testing/android-probe.mjs
apps-internals/native-go/tools/exact3/mobile-recovery.mjs
vx/tools/native-kit/testing/jobs.mjs
apps-internals/native-go/tools/lab/link.mjs
vx/tools/native-kit/android-accessibility.mjs
```

## Run the check

See [fold and reconnect checks](./native-go.md#fold-and-reconnect-checks) to include a large preview and a dropped response.

Set `VX_LAB_ADDRESS` to the private address on the developer certificate and
`VX_LAB_PORT` to the same free port on both machines. Each Mac uses its own
`VX_LAB_TLS` directory with `local.crt`, an owner-only `local.key` and the
other Mac’s pinned `peer.crt`. Follow the [lab setup](./native-go.md#verify-another-project-on-mobile).

On the developer Mac, set `VX_ANDROID_REPORT` to a new private file path.
The bridge requires mutual TLS and closes after one successful sequence or
a 20-minute timeout. Start the developer process first.

```sh
pnpm nx run native-go:verify-exact3-android --skipNxCache --output-style=stream
```

On the mini, set `VX_KIT_DIR` to the verified kit directory. The runner checks
memory, process capacity and simulator activity. Wait for any other sessions
to finish. The read-only `Medium_Phone_API_36.1` instance uses port 5584 with
snapshots disabled. An existing installation stops the test before installation.

```sh
export PATH="$HOME/Library/Android/sdk/emulator:$HOME/Library/Android/sdk/platform-tools:$PATH"
node apps-internals/native-go/tools/exact3/android-mini.mjs
```

## What counts as a pass

For the [registered project test](./native-go.md#verify-another-project-on-mobile), set the project on both Macs before starting the bridge. The emulator observer binds the approved names once, during initial startup. Require the registered project at generation 6 and fresh Notes at generation 7. The following table describes the default run.

The developer process compiles the next change only after checking the previous
observation. The local worker pairs on loopback. A separate mutual TLS link
carries the fixed test sequence to the mini. The mini verifies the installed APK
and foreground activity, then uses the emulator shell to deliver bounded public
fixtures through the activity diagnostics hook. Shell arguments can appear in
diagnostics. Keep private source, customer data and credentials out of this path.

| Generation | Required Android evidence                                                                          |
| ---------- | -------------------------------------------------------------------------------------------------- |
| 0          | Empty Notes library                                                                                |
| 1          | Empty Todos, then one task named Desk. Eight incompatible or replayed requests leave Desk visible. |
| 2          | The Contract heading changes to Review tasks. Adding Desk still stores Desk.                       |
| 3          | The shared TypeScript reducer changes the saved title to Team Desk.                                |
| 4          | Empty Notes, then one saved note named Note One                                                    |
| 5          | The original Todos view reopens with zero tasks                                                    |
| 6          | Notes reopens with zero notes                                                                      |

Require one process and session, matching payload digests, accessibility
observations after every change, successful exit on both Macs and shutdown
of the disposable emulator. Each accepted update recreates the Android activity.
Editing state resets. The test covers neither a general project watcher nor
QR pairing, account access, SQLite persistence, physical devices or distribution.
Keep the [standalone app checks](./mobile-lab.md) separate.

### Confirm shutdown from the developer Mac

Use matching runner files on both Macs. The APK stays unchanged. The mini
keeps the last observation until the emulator process exits and the exact
serial disappears from `adb devices`. A serial marked offline still counts
as present. The developer Mac accepts `shutdown: true` only with the final
observation and writes it into `VX_ANDROID_REPORT`. A failed shutdown
leaves the run incomplete. Inspect the dedicated instance on the mini if
the report is missing. Leave other sessions running.

The older reports below predate this field. They used a separate confirmation
from the mini. Their six updates alone cannot establish shutdown.

## Lab observations on 29 December 2026

[GitHub Actions run 52366647910](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52366647910)
built the emulator APK at `99d6cd99`, attempt 1. The separate
[QA run](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52367798070)
passed at `9201f682` after an iOS test helper was corrected. The six lab files
on the mini matched the checked-in runner at `b8c09331`.

The Android API 36 emulator reported the seven observations in the table
above. The same process received six updates without reinstalling the APK.
A separate local compilation produced matching hashes for every payload.
All eight refusals preserved the task. Returning to each project started a new
empty session. The developer Nx task completed in 3 minutes 26 seconds,
including time waiting for the mini. This is a functional result. It does
not measure user input latency.

| Verified item              | SHA-256                                                            |
| -------------------------- | ------------------------------------------------------------------ |
| GitHub artifact            | `0754bea36e54b4ba5c2190fcbfd6230c400872ba64d291f4efa715dcc93265f1` |
| Build receipt              | `702592b853f60da80150434083f5e22a29bb0010b749862c8e0c9d96cc8c0e6d` |
| Installed APK              | `fa8af8e6c760565be82ca68287f8b15b9c1f6f7aec0a2b96d70576eaa222f13f` |
| Private observation report | `2cc9319085088724f39971dfab0942f2997aec5bb3d7d54c02665e4a83522c89` |

The local Mac verification also passed six replacements in one AppKit host,
seven refusals and an invalid Contract compilation. The repository passed 64
host tests and 132 release tests locally. Later [Apple simulator runs](./native-go-ios.md#live-preview-results-on-29-december-2026)
passed on a separate kit at `3cb34ce2`. Keep distribution and the cohort rollout
on hold.

## Shared pairing regression on 29 December 2026

After the iOS target joined the pairing service at `e20ad926`, one Android
attempt stopped when UI Automator returned no app nodes after a field tap.
It produced no pass report. The observer at `f25e6705` checks ownership,
foreground and PID before every capture and again after finding app nodes.
It permits at most four reads when the tree is missing. Input actions and
preview requests run once. A failed command or changed foreground stops the test.

On the same GitHub-built APK, a fresh session passed all six changes in one
process. The initial screen and six subsequent observations matched the first
run's labels and counts. Each run recorded 11 screen digests and eight refusals.
The worker confirmed emulator shutdown. The repeat report has SHA-256
`49e11a0fd8065967ce31671c81e75130385f37049050d5b156959dd00c184c08`.

The Mac rerun reused the same AppKit executable and template and passed
six changes, seven refusals and an invalid Contract compilation. All 71
local host tests passed. [Hosted QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52377528313)
passed on `e20ad926` before the observer change.
