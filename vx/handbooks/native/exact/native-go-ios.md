# Native Go on Exact 3 iOS Simulator

Use this internal check for live Todos and Notes changes on the shared lab mini.
The developer Mac compiles the previews. GitHub Actions builds the simulator host
and its XCTest observer. The mini runs the existing simulator runtimes with Node 24
and Xcode. It needs no Rust toolchain, dependency install or device signing key.

## Verify a kit

1. On the developer Mac, use the [pinned tools](./migration.md) and run
   `pnpm nx run native-go:test-exact3-ios --skipNxCache`. Check all four source
   variants, the Todos toggle Contract and the Swift reader. The Swift test
   accepts six real preview payloads and refuses 72 incompatible requests.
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
   preserving their relative paths over the authenticated [lab link](../live-simulators.md).
   Keep keys, reports and kit files outside the repository.

```text
apps-internals/native-go/tools/exact3/ios-mini.mjs
apps-internals/native-go/tools/exact3/ios-probe.mjs
apps-internals/native-go/tools/exact3/ios-artifact.mjs
apps-internals/native-go/tools/exact3/android-probe.mjs
apps-internals/native-go/tools/lab/jobs.mjs
apps-internals/native-go/tools/lab/link.mjs
vx/tools/release/exact3-payload.mjs
```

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

Require successful exits on both Macs, a shutdown confirmation and seven
observations on one process and executable. Verify the initial empty Notes,
a task added in Todos, the Contract heading change, the shared TypeScript
change, note creation and fresh Todos and Notes sessions on return. XCTest
must also see the original task after a wrong key and eight invalid requests.
Retain the private report and the XCTest result bundles with the build identity.

This pilot uses a simulator-only launch key and a fixed update sequence. It
does not test QR pairing, physical devices, signing for distribution, the
[standalone storage flows](./mobile-lab.md) or fold transitions.

## Runner availability on 29 December 2026

GitHub cancelled four requests before assigning a runner.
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
