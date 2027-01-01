# Native Go on Exact 3 iOS Simulator

Use this internal check for live Todos and Notes changes on the shared lab mini.
The developer Mac compiles the previews. Use an existing verified host
and XCTest observer. New Apple kits require a dedicated Xcode Cloud workflow
under the [build provider policy](../stable.md#build-providers).
The mini runs the existing simulator runtimes with Node 24
and Xcode. It needs no Rust toolchain, dependency install or device signing key.

## Xcode Cloud upgrade kit

For new [Native Go kits](../upgrades.md), use the manual **Vezham Native Go unsigned upgrade** workflow in ConnectedTodos. Select `timeline` and replace the previous build’s `VX_REVIEWED_COMMIT` with the full reviewed SHA before starting. Set `VX_XCODE_NATIVE_GO=1`. Both the pre-build script and the worker check the branch, revision and build mode. Leave recovery and device archive flags unset. Select Xcode 27 and the two macOS build actions. Use the same commit as the Android emulator job.

1. Check the revision and both action results in Xcode. Each action runs the clean unsigned Todos check before any simulator overlay. The first builds the Mac preview host and checks reuse for Notes. The second produces the arm64 simulator host and observer.
2. For each action, match `NativeGo.zip` against both `VX_GO_EXPORT` in the pre-build log and `VX_GO_OUTPUT` in the post-build log. Check the scheme, commit and Apple build UUID. Keep the first action’s `mac.json` separate.
3. Use the second action’s `Native Go simulator receipt` log value as `VX_IOS_RECEIPT_SHA256`. Extract only `build.json`, `simulator.zip` and `observer.zip` into the private `ios/` kit directory. Verify [both kits together](./native-go.md#verify-another-project-on-mobile) before installing.
4. On the mini set `VX_XCODE_BUILD_ID` to Apple’s build UUID and `VX_REVIEWED_COMMIT` to the reviewed Git SHA. Unset `VX_PRIVATE_IOS_COMMIT` and `VX_PRIVATE_IOS_INPUT`. Use the same reviewed runner files as the developer Mac. Follow the transfer list below and the dedicated simulator procedure. Keep each test report separate.

## Verify a kit

Steps 2 and 3 describe the origin of earlier GitHub kits. For a retained kit,
check its existing receipt and skip dispatch. The combined Apple comparison
does not package this host.

1. On the developer Mac, use the [pinned tools](./migration.md) and run
   `pnpm nx run native-go:test-exact3-ios --skipNxCache`. Check all four source
   variants, the Todos toggle Contract and the Swift reader. The Swift test
   accepts 12 preview payloads and refuses 102 incompatible requests by default.
   For a [registered product](./native-go.md#verify-another-project-on-mobile)
   it also checks the selected project, for 14 accepted and 119 refused.
2. Dispatch [the simulator workflow](../../../../.github/workflows/exact3-native-go-ios.yml)
   from a reviewed `timeline` commit. Supply its full SHA as `commit`.
   If the default runner cannot be assigned, wait for the job to finish.
   Choose at most one fallback. Set `use_macos_26` for the macOS 26 Apple
   silicon pool or `use_intel` to request cross-compilation on Intel.
   The latter changes the compiler host and its tools. The app and observer
   must still pass the arm64 iOS Simulator checks. Never use a device build
   or an Intel simulator binary on the mini.
3. Match the branch, workflow, SHA, run and attempt. Check the archive digest
   against GitHub. Match the SHA-256 of `build.json` against the
   `Native Go simulator receipt` entry in the job log. Use that value on both
   Macs as `VX_IOS_RECEIPT_SHA256`. Keep only `build.json`, `simulator.zip` and
   `observer.zip` together in a private kit directory.
4. On the mini, use the reviewed repository or transfer the following files
   preserving their relative paths over the authenticated [lab link](./native-go.md#verify-another-project-on-mobile).
   Keep keys, reports and kit files outside the repository.

```text
apps-internals/native-go/tools/exact3/ios-mini.mjs
vx/tools/native-kit/testing/ios-probe.mjs
vx/tools/native-kit/testing/ios-artifact.mjs
vx/tools/native-kit/testing/android-probe.mjs
apps-internals/native-go/tools/exact3/mobile-recovery.mjs
vx/tools/native-kit/testing/jobs.mjs
apps-internals/native-go/tools/lab/link.mjs
vx/tools/native-kit/exact3-payload.mjs
```

For a fold run, include the Duo module, license and Objective-C driver from the next section in this transfer. Check that both files are readable before booting a simulator.

## Optional Duo fold check

For the [fold and reconnect checks](./native-go.md#fold-and-reconnect-checks), include `vx/tools/native-kit/testing/duo/duo.mjs` in the private transfer. Beside it in the temporary workspace place [the simulator hinge driver](../../../tools/native-kit/testing/duo/hinge_helper.m) as `hinge_helper.m`. Verify SHA-256 `7c060666e0d8436bc9497a491113f346c24d30deed75f2b9614bda81bf99a5ec`. The mini compiles the driver with Xcode for this simulator only. For the hosted path, keep both original binaries. Use the separate private procedure below when the build needs a newer SDK.

Set `VX_LAB_FAMILY=duo` and `VX_LAB_FOLDS=1` on both Macs. Use a dedicated simulator. For the registered product sequence, expect 13 passing XCTest results with four extra preservation checks. Only enable the driver on Duo. For the Xcode Cloud 27.3 kit, set `VX_LAB_FULL_WIDTH=1` on the developer Mac. Keep the four PNGs and compare their digests to `rows[1].folds` in the report. The [upgrade record](../upgrades.md#live-previews-on-the-lab-mac) lists the measured widths.

## Private Xcode 27 comparison on the mini

Use this procedure for a Duo comparison when the hosted kit was built with an older SDK. The [private builder](../../../../apps-internals/native-go/tools/exact3/ios-private.mjs) uses the same simulator host and XCTest build steps. Its receipt has `provider: private-mini`, Xcode build number, SDK, commit and input digest. It cannot stand in for GitHub evidence. The developer Mac runs the live preview bridge.

1. Reserve the Apple silicon mini while idle. Check disk and memory pressure, Node 24, Xcode 27, the iOS 27.3 runtime and an idle dedicated Duo. On the mini create an empty owner-only directory with `umask 077` and `export LAB=$(mktemp -d /private/tmp/vezham27.XXXXXXXX)`. Keep credentials and reports out of the source export.
2. From the developer checkout run the [source exporter](../../../../vx/tools/native/private-native-go-ios.sh) below. It uses committed files from HEAD including the simulator driver and MIT license. Read the printed commit ID and SHA-256 values independently on the developer Mac.

```sh
out="$(mktemp -d)/transfer"
bash vx/tools/native/private-native-go-ios.sh export "$out"
echo "$out"
```

3. Transfer the three files privately to `$LAB`. Match both printed digests before running the script. Set `VX_PRIVATE_IOS_COMMIT` and `VX_PRIVATE_IOS_INPUT` on the mini to the printed Git revision and the digest of `frontend.tar`. The script uses temporary Rust, Cargo, Bun and Exact directories inside the lab folder. It requires no global installs, Apple account or device signing identity.

```sh
cd "$LAB"
bash private-native-go-ios.sh build
```

4. Verify the printed `Native Go simulator receipt` against `shasum -a 256 exact3-kit/build.json`. Set `VX_IOS_RECEIPT_SHA256` on both Macs. Use the pinned certificates, address and port below. Set `VX_LAB_FAMILY=duo`, `VX_LAB_REGISTERED=reminders` and `VX_LAB_FOLDS=1` on both Macs. On the developer Mac set `VX_LAB_FULL_WIDTH=1`, `VX_LAB_STRESS=1` and a new private `VX_IOS_REPORT` path. Start the existing Nx bridge. On the mini select the dedicated `EXACT_SIM` and run the private worker.

```sh
VX_KIT_DIR="$LAB/exact3-kit" node frontend/apps-internals/native-go/tools/exact3/ios-mini.mjs
```

5. Check the [four hinge measurements and live updates](./native-go.md#fold-and-reconnect-checks), actual composer insets, unchanged process and final shutdown. Retain the private build receipt, test report and XCTest results. Remove only the workspace and temporary simulator created for this run after verifying the copies. Clear the private and optional test variables before using a hosted kit.

### Duo full-width result on 30 December 2026

**Passed on the private Xcode 27.3 kit.** On `vezham-lab-mini` the app and observer were built from `5b9b6e05` with Xcode `27C47`, the iOS 27.3 Simulator SDK and Exact `c4ad19469dad4a860ec2389223e894a86c683187`. The retry used the two runner files from `e0884af9` with those same binaries. The measurements below are in points. Each row comes from the Todos preview in Native Go.

| Hinge           | XCTest window | UIKit safe width | Exact viewport | Input and Add span | Capture      |
| --------------- | ------------- | ---------------- | -------------- | ------------------ | ------------ |
| 0° closed       | 466 × 678     | 382              | 382            | 342                | `pose-0.png` |
| 130°            | 951 × 669     | 867              | 867            | 827                | `pose-1.png` |
| 180°            | 951 × 669     | 867              | 867            | 827                | `pose-2.png` |
| 0° closed again | 466 × 678     | 382              | 382            | 342                | `pose-3.png` |

UIKit reserved 0 points on the left and 84 on the right at all four stops. Exact matched both safe edges. XCTest measured 20 and 104 points from the window edges to the input and Add button, leaving the 20 points of padding authored in Contract on each side. Keep the system insets dynamic. Do not hardcode an 84-point adjustment in the product.

The first cold launch exceeded 45 seconds. The worker now allows up to 120 seconds for launch. A subsequent screenshot attempt stopped because Xcode exposed two displays. For this runtime the worker selects the outer display (`1`) or inner display (`3`) from the actual window size and checks each PNG's pixel dimensions at 3× scale. For a different runtime, measure the displays before changing these expectations. Check the four PNG hashes against `rows[1].folds[].capture` and the viewport and padding against `geometry` and `composer`. The app records geometry only during the opted-in simulator test.

Visual review confirmed that the header, task, count, Add and Delete controls stayed visible above the keyboard. The keyboard split at 130° and returned to a continuous layout at 180°. XCTest found `Desk` and `1 item left` at each measured angle. All 13 result bundles passed with zero skips. Both workers exited successfully. One Native Go process handled eight observations and seven distinct preview updates. One retry recovered the 48,506-byte TypeScript update after the bridge intentionally dropped its reply. The dedicated simulator shut down. Keep the following evidence outside Git.

| Private file                                     | SHA-256                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------ |
| `build.json` (saved as `ios-private-build.json`) | `bb97079f4bbced1ebdf0a3fb0cf1888a59324f8b99b89d0ee4bdc62f513b33d8` |
| `duo-full-width.json`                            | `87768b9cfe0d6a7255e0b91252ca012811340ffab11b542f06bc2222105fa2ac` |

The older [SDK 26.5 kit](../stabilization.md#fold-and-reconnect-results) still demonstrates continuity only. Use the Xcode 27 kit for Duo layout checks. These results cover the four measured stops on the iOS 27.3 simulator. Hardware, other orientations and other product screens need separate checks.

## Run each target separately

| VX_LAB_FAMILY | Dedicated simulator   | Runtime  |
| ------------- | --------------------- | -------- |
| iphone        | iPhone 17 Pro         | iOS 26.3 |
| ipad          | iPad Pro 11-inch (M5) | iOS 26.3 |
| duo           | Vezham Native Go Duo  | iOS 27.3 |

Wait for other lab sessions to finish. On both Macs set `VX_LAB_FAMILY`,
`VX_LAB_ADDRESS` to the developer Mac's private certificate address and
`VX_LAB_PORT` to a free port. Each Mac uses a separate `VX_LAB_TLS` directory
with its own `local.crt`, owner-only `local.key` and the other Mac's pinned
`peer.crt`. Exchange only public certificates through a trusted channel.

On the developer Mac set `VX_IOS_REPORT` to a fresh private file path per run.
Start the bridge first. It closes after one sequence or 20 minutes.

```sh
pnpm nx run native-go:verify-exact3-ios --skipNxCache --output-style=stream
```

On the mini, select the matching idle simulator from
`xcrun simctl list devices available`. Set `EXACT_SIM` to its identifier and
`VX_KIT_DIR` to the verified kit directory. Run from the transferred workspace root.

```sh
node apps-internals/native-go/tools/exact3/ios-mini.mjs
```

The worker checks capacity, both archives, the installed executable and the
observer. A different existing build stops the test. Preserve it for review.
The worker shuts down only the simulator it booted.

## Accept a run

For the [registered project test](./native-go.md#verify-another-project-on-mobile), set the project on both Macs before starting the bridge and require eight observations. For the default test require seven. Both require successful exits on both Macs, a shutdown confirmation and all observations on one process and executable. Verify the initial empty Notes,
a task added in Todos, the Contract heading change, the shared TypeScript
change, note creation and fresh Todos and Notes sessions on return. XCTest
must also see the original task after a wrong key and eight invalid requests.
Retain the private report and the XCTest result bundles with the build identity.

This pilot uses a simulator-only launch key and a fixed update sequence. It
does not test QR pairing, physical devices, signing for distribution or the
[standalone storage flows](./mobile-lab.md). Fold transitions require the optional Duo check.

## Runner availability on 29 December 2026

GitHub cancelled the first four requests before assigning a runner.
The [first Xcode 27 request](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52374452925),
[macOS 26 fallback](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52377529872),
[third attempt](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52380314167)
and [fourth attempt](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52388183433)
each had zero build steps.

The [Intel fallback](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52391456532)
at `4d95c076` reached the app check. Xcode built the arm64 observer.
Exact stamped the resident template's default iOS 16.0 minimum into the
app, so the packaging check rejected it before upload. This run produced
no installable kit.

## Validate the resident app minimum

The [simulator overlay](../../../../apps-internals/native-go/tools/exact3/ios-overlay.mjs)
asks Exact to resolve the staged manifest's deployment target before
rendering the plist and signing the app. Apply this only for session
`vx-go` and bundle ID `app.vezham.native.go.exact3`. Leave Exact's shared
template and the original checkout unchanged. The package must still declare
iOS 17.0 and both iPhone and iPad support. Reject a mismatched, unsigned
or non-simulator package. A source check cannot replace the three live runs.

## Keep source locations with the live plan

At `74d5fcdd` the [Apple silicon request](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52405830571)
ended before assignment. The [Intel cross-build](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52408282755)
passed the iOS 17 simulator, architecture and signature checks.
All [nine QA jobs](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52405828584) passed.
The iPhone 17 Pro displayed Notes, then refused the first switch to Todos.
Exact reported a plan digest mismatch. The resident host had loaded the
bundled Notes source locations for the incoming Todos plan. Keep this
kit as diagnostic evidence only.

The [iOS compiler adapter](../../../../apps-internals/native-go/tools/exact3/ios-sites.mjs)
reads the pinned compiler's `--map` output and checks the plan and each
source digest. It sends the XST v1 node entries with public Contract names
and UTF-8 byte ranges. The full compiler map stays on the developer Mac.
The pilot covers node locations for flat Contract files. Inspector write,
selection and component call locations are outside this adapter's scope.

The iOS simulator reader authenticates the full message, then verifies
the table checksum and its link to the plan before mounting. Exact
validates the table as it opens the session. A failed mount restores
the previous plan, bytecode and table together. A normal launch still
reads `hello.sites` from the bundle. The simulator requires a kit and
bridge that both support the new field. The Android packet stays unchanged.

## Live preview results on 29 December 2026

The [Intel cross-build](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52420593479) at `3cb34ce2`, attempt 1, produced one
arm64 simulator kit for all three lab targets. [Hosted QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52420591979)
passed all nine jobs. Before the build, 73 host tests passed locally.
The Swift reader accepted six compiled payloads and rejected 96 invalid
ones. The Notes node entries matched all 56 node entries produced by
Exact in the earlier kit.

Run the targets separately. The following reports cover the same app,
observer and build receipt. Dimensions describe the observed app window.

| Simulator             | Runtime | Points     | Private report SHA-256                                             |
| --------------------- | ------- | ---------- | ------------------------------------------------------------------ |
| iPhone 17 Pro         | 26.3    | 402 × 874  | `9000b3338751cfb73e9562e542c2603e13af40bb65e7849db9601af3e3fea7ed` |
| iPad Pro 11-inch (M5) | 26.3    | 834 × 1210 | `e1604ab5fd8b17c4450c833b928695fc3d56f04b69bfeb6763dfde5390d7dd4c` |
| iPhone Duo            | 27.3    | 381 × 678  | `80bffd7880db3ea523f4c7bcdb35a02a53a7ff3f33e8704eb801a8c768b75f65` |

Each run started in empty Notes. It added `Desk` to Todos and preserved
the task after a wrong key and eight invalid packets. The next two
updates changed the heading to `Review tasks` and the saved title to
`Team Desk`. The observer then created `Note One`. Both returning
previews were empty. All six updates per target used one process,
session and executable. Both ends confirmed success and the lab
shut down each simulator it started.

The first iPad attempt hit the 120-second XCTest command timeout in
`testAddNote` after a long wait for app idle. It produced no pass report.
Two full reruns with the same timeout and kit passed. Both observed
the same labels, dimensions and rejected requests in separate sessions.
The repeat report has SHA-256
`d2efb2212933738670e54617248176d4595d2615305a9a01f9a93d04b0fc8967`.
The cause of the initial delay remains open. That Duo run covered switching at one window size. See the [later hinge measurements](../stabilization.md#fold-and-reconnect-results).
See [standalone recovery](./mobile-lab.md#hosted-recovery-totals)
for the separate fold checks.

| Verified input  | SHA-256                                                            |
| --------------- | ------------------------------------------------------------------ |
| GitHub artifact | `f5c7a70188f584017a20a7c22cd3797a073d69770d548d98027c22a5572c5565` |
| Build receipt   | `414f65b396a2c672cbd82d7138bfb3723ee37a899a80f73344c0ea8f8fae55d6` |
| App executable  | `c3b07c1792ec91388a10b3d57f63541372213e4fbb3180b859eeda6259aeae7d` |
| XCTest plug-in  | `591e5ea847ede422b8dd18a59adff963e7f3116d49a5ad8a066f249c57d1cf71` |
