# Live Todos previews on the simulator Mac

**Exact 2 reference.** For Exact 3, use the [current simulator workflow](./exact/defaults.md#mobile-builds).

Start with [daily Nx previews](./internal-preview.md#daily-previews-on-vezham-lab-mini)
for any registered product. This page records lab results, establishes trust
between the Macs and describes the manual Todos checks.

Keep the mobile binaries on GitHub Actions. Run the preview worker in the
development checkout and the simulator runner in the existing Rex session on
the mini. The two Macs need a private network route to each other. Rex carries
commands and the public certificates. Preview payloads use a separate mutual
TLS connection on a temporary port. No service runs at login.

Use this sequence for the [Native Go launch checks](./rollout.md#native-go-launch-checks).
Collect physical device feedback from beta or public users after launch.
TestFlight remains deferred.

## Duo continuity for v0.4

On 16 December 2026 (IST), the dedicated iPhone Duo simulator on iOS
27.3 used Apple kit `49374985877` without a new mobile build. The
[opt-in test](./internal-preview.md#optional-duo-preview) kept a single
unsaved rename open throughout the sequence. Each reading came from the
app's ready scene. The driver requested 130° for the partially open pose.

| Display | Measured angle | Posture    | Segments | Width  | Layout  |
| ------- | -------------- | ---------- | -------- | ------ | ------- |
| Cover   | 0°             | Continuous | 1        | 382 pt | Stacked |
| Inner   | 133.79°        | Folded     | 2        | 867 pt | Split   |
| Inner   | 180°           | Continuous | 1        | 867 pt | Split   |
| Cover   | 0°             | Continuous | 1        | 382 pt | Stacked |

The title stayed intact and Save was enabled at every step. The final
native confirmation renamed the completed task. Cancel preserved a second
task. All four live revisions passed, the installed digest stayed pinned
and the simulator shut down. The mini's report SHA-256 was
`be19ab73849af2ea55fa35dd8c556c0bf877bea02941b210cc434946301fd558`.
This verifies the local editor. The connected workflow will also need to
check that one save produces exactly one change on the second client.

The separate Field Notes check generated a fresh nested app and verified
idempotent registration, all five Nx targets and live macOS launch. On
Duo it kept the value 2 across the Contract edit, counted by seven after
the TypeScript change and restored the original increment. All four
revisions passed. The mini's report SHA-256 was
`7b1e7ff68546cda0d1e998b25c5e71ccfa3f0c62b6313f7618b7c06b60cd0a60`.

## Adaptive Todos editor for v0.3

On 16 December 2026 (IST), each simulator accepted four live revisions
using the central v0.1 binaries. With one completed and one active task,
the runner checked blank title rejection, renamed the completed task,
cancelled another edit and removed the active task. Apple returned native
confirmation events. Android showed both inline actions within the viewport.

| Simulator                        | GitHub run  | Width in points and layout        | Mini report SHA-256                                                |
| -------------------------------- | ----------- | --------------------------------- | ------------------------------------------------------------------ |
| iPhone 17 Pro, iOS 26.3          | 49374985877 | 402 stacked                       | `30e01d9ccad964159840942d5837b208d946becfc24d2a8f71c001b68bdf4591` |
| iPad Pro 11-inch M5, iPadOS 26.3 | 49374985877 | 834 split, 834 stacked, 834 split | `02184a7185496171dab9c60817fd90fcfafd7c92cbc62fb36c9ffc30c5e9a732` |
| Android 16, API 36               | 49371831262 | 411.43 stacked                    | `fccc5073ef89e115c19cd9c20573ee7b3577dcdab4fab7244740eaaa6e5826aa` |

The iPad kept its draft through accessibility large and restoration of its
original text size. On macOS, Command-N focused the composer. Save stayed
on screen with the same unsaved title at widths 390, 619, 620, 880 and 390. Three consecutive runs of the Todos Contract suite each passed
68 steps and 30 assertions on a disposable macOS client. A separate
stock preview check passed 47 steps and 19 assertions. The first new task after a live Contract change kept the original
task and allocated a new ID. These are automated agent checks. Review
VoiceOver, TalkBack, pointer and toolbar placement separately.

## Generated product verification for v0.2

On 16 December 2026 (IST), the [generated app check](./internal-preview.md#verify-a-generated-app-in-the-lab)
created Field Notes in a temporary nested workspace with the local CLI at
`0389408`. The generated Nx target launched on macOS. The mini reused the
[v0.1 binaries](#native-go-v01-verification) without rebuilding them.

| Target                          | GitHub run  | Confirmed revisions | Mini report SHA-256                                                |
| ------------------------------- | ----------- | ------------------- | ------------------------------------------------------------------ |
| iPhone 17 Pro, iOS 26.3         | 49374985877 | 4/4                 | `2753a134549fad1e1b3875feca131d9b6889437487b5278bc2ca96ba7d31cfa2` |
| iPad Pro 11-inch (M5), iOS 26.3 | 49374985877 | 4/4                 | `f659a0bf5481430cadd4e2368c1d4e90780eab318ea5f4480ac31925c754425f` |
| Medium Phone, Android 16 API 36 | 49371831262 | 4/4                 | `03031a6167ddb496e1d75c3d386439302259c4d8e01a421d114e5608681507e7` |

Each mobile session retained the counter across a Contract change, applied
the new TypeScript increment, restored both original source hashes and shut
down. The table identifies the mini's original `checked.json` files. The
developer reports also include source hashes and the Exact revision.

On Xcode 27 the automated ticket flow can run with no simulator window.
Interactive previews fall back to Device Hub if Simulator.app is unavailable.

## Native Go v0.1 verification

On 15 December 2026 (IST), `vezham-lab-mini` ran the GitHub Actions builds
of `app.vezham.native.go` from [`ad6a031`](https://github.com/vezham-labs/vx-fe-exact/commit/ad6a031051dcc9b2f3451a62e4fe702a5b8c989f).
Both builds used attempt 1. The lab verified each installed binary against
its [kit digest](./internal-preview.md#prepare-the-simulator-mac).

| Target in run order             | GitHub Actions                                                                     | Switching steps | Assertions  | Live Todos revisions |
| ------------------------------- | ---------------------------------------------------------------------------------- | --------------- | ----------- | -------------------- |
| iPhone 17 Pro, iOS 26.3         | [49374985877](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49374985877) | 96/96           | 44/44       | 4/4                  |
| iPad Pro 11-inch (M5), iOS 26.3 | [49374985877](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49374985877) | 96/96           | 44/44       | 4/4                  |
| Medium Phone, Android 16 API 36 | [49371831262](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49371831262) | 47/47           | 19/19       | 4/4                  |
| **Total**                       |                                                                                    | **239/239**     | **107/107** | **12/12**            |

- **Switching** passed with the bundled Todos and Inventory examples. Each
  target then paired automatically for live Todos. Apple used a single-use
  simulator ticket. Android used the authenticated lab reader over `adb reverse`.
- **Full-window previews** filled the app window in the screenshots, with
  system UI and the small Android `Following` indicator still visible.
- **Live edits** showed `0 items left` → `0 items pending` → `7 items pending`
  → `0 items left` on each target. The completed task survived the Contract
  edit. The shared TypeScript edit added seven temporarily. Both source hashes
  returned to their original values and all three targets shut down.

The iPad worker rejected a request after saving the passing report. The mini
and worker agreed on all four revisions. Android system dialogs obscured the
first capture. A second run with the same APK confirmed the preview in the
foreground. The lab used a temporary runner for screenshots and to accommodate
unrelated QA simulators. The standard runner expects an idle mini. See [shared lab mode](./internal-preview.md#working-alongside-another-apple-simulator) for one additional Apple session.

These checks cover simulators and the trusted Android fixture. Physical
devices, TestFlight and Android account and storage isolation remain untested.
On the verification Mac, inspect `index.html` and `summary.json` in the local
report directory. To verify the saved files, run the following from the repo root.

```sh
cd apps-internals/native-go/dist/mini-reports/ad6a031
shasum -a 256 -c SHA256SUMS
```

## Verified on 14 December 2026

The lab ran the simulators one at a time with the GitHub Actions binaries
from `8d08ed318d7b6c5d8a891d0f994e7e3010098245`. The developer Mac supplied
the live Contract and shared TypeScript changes over mutual TLS.

| Simulator                       | GitHub Actions build                                                               | Switching steps | Assertions | Live revisions | Shutdown  |
| ------------------------------- | ---------------------------------------------------------------------------------- | --------------- | ---------- | -------------- | --------- |
| iPhone 17 Pro, iOS 26.3         | [49334883372](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49334883372) | 96/96           | 44/44      | 4/4            | Confirmed |
| iPad Pro 11-inch (M5), iOS 26.3 | [49334883372](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49334883372) | 96/96           | 44/44      | 4/4            | Confirmed |
| Medium Phone, Android 16 API 36 | [49334875819](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49334875819) | 27/27           | 13/13      | 4/4            | Confirmed |

All three showed `0 items left`, `0 items pending`, `7 items pending`
and `0 items left` in order. The checked task survived the Contract edit.
The restored source hashes matched the originals. Each installed binary
matched its offline verification report. The Apple suite switched
Todos → Inventory → Todos in one process. The [Android fixture](./android.md#trusted-switching-fixture)
also discarded an unfinished draft. It runs two trusted examples in a single
runtime. Android account isolation remains unverified. The mini handles
pairing because the Android reader has no pairing screen.

A separate Android run recovered from a lost reply for revision two and
confirmed all four revisions. The initial run launched in 4,375 ms and the
recovery run in 4,984 ms. These are individual observations.

The local reports are under `apps-internals/native-go/dist/`. Check
`mini-reports/8d08ed3/SHA256SUMS` for the three switching reports and
`lab/verified-2026-12-14/SHA256SUMS` for the four worker and mini pairs.
Run `shasum -a 256 -c SHA256SUMS` in each directory. Check the worker's
revision count, source hashes and the mini's installed digest and shutdown
flag. These reports are local artifacts.

### Developer Mac checks

The existing macOS binary from `ca6da79` passed all 96 steps and 44 assertions.
The live test recorded 15 events, including recovery from a compile error
and network loss, worker replacement and a project switch with a pending
request. The concurrent Nx test verified separate invitations and rotated
credentials for Todos and Inventory. The host suite passed 34 tests.

```sh
pnpm nx run native-go:test-host
pnpm nx run native-go:exact2-test-cli
pnpm nx run native-go:exact2-test-mac
pnpm nx run native-go:exact2-test-live
```

Keep the [earlier iPhone simulator results](./native-go.md#test-an-iphone-simulator-on-mac-2)
separate from the current lab build.

## Before a session

Use Node 24 on both Macs and a trusted simulator Mac. The checkout needs the
pinned Exact SDK and its cached host preview compiler. When several cached
versions exist, point `VX_LAB_BAKER` to the matching build script in the SDK's
`target` directory. The mini needs Xcode, the existing Simulator runtimes,
Android platform tools and an ARM64 AVD. Start with every simulator shut down.

On the prepared mini, run `cd ~/VezhamSim` and `bash verify-current.sh all`
in Rex to repeat the offline checks pinned to `8d08ed3`. Use `iphone`,
`ipad` or `android` instead of `all` to run just one. For a newer build,
verify the matching GitHub artifacts and update the pinned inputs first. Keep the validated
Native Go installations on the two Apple simulators. Keep the Android
`build.json` and `native-go.apk` in `~/VezhamSim/<run>`. Use the GitHub run
number and the verified executable or APK SHA-256 from the offline report.
The archive digest covers a different file.

On the development Mac, check the transport from the repository root.

```sh
export LAB=apps-internals/native-go/tools/lab
pnpm nx run native-go:test-host
node "$LAB/check-link.mjs"
```

The second check exercises the Apple relay and Android reader on loopback.
It deliberately sends a mismatched SDK revision and an early edit, then
checks four valid transfers and their hashes. It never produces a simulator
pass report.

## Install the lab runner

Copy `apple.mjs`, `android.mjs`, `identity.mjs`, `jobs.mjs`, `link.mjs`,
`mini.mjs`, `probe.mjs`, `reader.mjs`, `standby.mjs` and `ticket.mjs` from
`apps-internals/native-go/tools/lab/` at the reviewed kit revision to
`~/VezhamSim/go-live/` on the mini. Use an authenticated transfer and compare
the file hashes. Confirm the Rex session belongs to the intended Mac.

## Establish trust through Rex

On the development Mac, set `VX_LAB_ADDRESS` to its private IPv4 address
reachable from the mini. Create a temporary identity with that exact address.

```sh
export LAB=apps-internals/native-go/tools/lab
export VX_LAB_TLS="$(mktemp -d)/tls"
node "$LAB/identity.mjs" init "$VX_LAB_TLS" "$VX_LAB_ADDRESS"
```

In the Rex shell on the mini, create the client identity.

```sh
cd ~/VezhamSim
export LAB=go-live
export VX_LAB_TLS="$(mktemp -d)/tls"
node "$LAB/identity.mjs" init "$VX_LAB_TLS"
```

Each command prints one public certificate. On each Mac replace the placeholder
with the **other** Mac's printed certificate, using Rex to verify its origin.

```sh
node "$LAB/identity.mjs" trust "$VX_LAB_TLS" '<peer certificate>'
```

The one-day certificates are valid only for the lab session. Each private
`local.key` stays on the Mac that created it. Keep the TLS directories outside
the repository. Use fresh identities after expiry or an address change.

## Verify sequentially

For v0.1, use the [automatic Todos check](./internal-preview.md#repeat-the-todos-acceptance-check).
The following manual sequence is for the earlier lab setup.

Use the same three values in both shells for the selected target. Begin with
`iphone` for iPhone 17 Pro, then `ipad` for iPad Pro 11-inch (M5) on iOS 26.3.
Finish with `android` for the read-only Medium_Phone_API_36.1 emulator.

```sh
export VX_LAB_FAMILY=iphone VX_LAB_VERIFY=1
export VX_LAB_RUN='<GitHub run number>'
export VX_LAB_DIGEST='<verified binary SHA-256>'
```

On the development Mac, run the worker and note its port.

```sh
NX_NO_CLOUD=true pnpm nx run native-go:exact2-lab --output-style=stream
```

In Rex, set `VX_LAB_ADDRESS` to the development Mac's address and
`VX_LAB_PORT` to that worker's port. Launch only the selected simulator.

```sh
caffeinate -i node "$LAB/mini.mjs" "$VX_LAB_FAMILY" "$VX_LAB_RUN" \
  "$VX_LAB_DIGEST" "$VX_LAB_ADDRESS" "$VX_LAB_PORT"
```

On iPhone and iPad the runner places a single-use code on the simulator's
pasteboard and opens the pairing invitation. Choose **Open** if iOS asks. Long-press the secure field in the simulator,
choose **Paste**, then tap **Pair** within two minutes. Keep
the code out of chat and logs. The installed client checks each signed reply.
On Android the mini authenticates to the worker and serves the verified plan
and Hermes module through an emulator-only adb reverse mapping. The Android
APK uses Exact's development reader. It has no Vezham pairing screen.

Verification changes a disposable copy of Todos. Starting from zero items,
the runner adds and completes a task, changes the Contract suffix to
`pending` and checks the completed task survives. It removes the task, changes
the shared TypeScript count to seven and checks both the state and the
rendered text. Finally it restores the inputs and expects `0 items left`.
All four revisions must use the same agent connection and binary.

Wait for shutdown and a new report under
`apps-internals/native-go/dist/lab/` before selecting the next simulator.
The mini keeps its own `checked.json` in a fresh `~/VezhamSim/live-*`
directory. A connection check or a bundled test alone provides no evidence
of live UI updates.

## Repeat the Android recovery check

Start a fresh Android verification session. Only on the development Mac,
prefix the worker command with `VX_LAB_DROP_REPLY=1`. The worker accepts
this option only with `VX_LAB_VERIFY=1` and `VX_LAB_FAMILY=android`.
It discards the first authenticated reply for revision two. The reader
uses a fresh signed counter and the last applied revision to poll again.
Check for `recoveredRevision` equal to `2` and `confirmed` equal to `4`
in the worker report. The reader retries transient network failures at most
four times with delays of 250, 500, 1,000 and 2,000 ms. Authentication and
certificate failures stop the run.

## Interactive preview

Unset `VX_LAB_VERIFY` in both shells before starting a fresh worker and runner.
The worker now watches the working copy of `apps/todos-native/app.contract`,
`apps/todos-native/app.ts` and `packages/vx/products/todos/src/index.ts`.
Stop the runner with Control-C after it connects. If a connection fails,
stop the worker, check that the selected simulator shut down and restart
with a fresh port and invitation. After the last run delete only the
temporary TLS directories created for this session on their respective Macs.
