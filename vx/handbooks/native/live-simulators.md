# Live Todos previews on the simulator Mac

Keep the mobile binaries on GitHub Actions. Run the preview worker in the
development checkout and the simulator runner in the existing Rex session on
the mini. The two Macs need a private network route to each other. Rex carries
commands and the public certificates. Preview payloads use a separate mutual
TLS connection on a temporary port. No service runs at login.

## Verified on 14 December 2026

The lab ran the simulators one at a time with the GitHub Actions binaries
from `8d08ed318d7b6c5d8a891d0f994e7e3010098245`. The developer Mac supplied
the live Contract and shared TypeScript changes over mutual TLS.

| Simulator                       | GitHub Actions build                                                               | Live revisions | Shutdown  |
| ------------------------------- | ---------------------------------------------------------------------------------- | -------------- | --------- |
| iPhone 17 Pro, iOS 26.3         | [49334883372](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49334883372) | 4/4            | Confirmed |
| iPad Pro 11-inch (M5), iOS 26.3 | [49334883372](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49334883372) | 4/4            | Confirmed |
| Medium Phone, Android 16 API 36 | [49334875819](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49334875819) | 4/4            | Confirmed |

All three showed `0 items left`, `0 items pending`, `7 items pending`
and `0 items left` in order. The checked task survived the Contract edit.
The restored source hashes matched the originals. Each installed binary
matched its offline verification report. The final Android run recorded a
successful launch in 4,375 ms. Keep the preview server responsive during
startup by awaiting adb asynchronously.

These checks cover the Todos preview and the Android development reader
adapter. Physical devices, TestFlight and an Android pairing screen remain
outside this verification.

## Before a session

Use Node 24 on both Macs and a trusted simulator Mac. The checkout needs the
pinned Exact SDK and its cached host preview compiler. When several cached
versions exist, point `VX_LAB_BAKER` to the matching build script in the SDK's
`target` directory. The mini needs Xcode, the existing Simulator runtimes,
Android platform tools and an ARM64 AVD. Start with every simulator shut down.

Run the offline GitHub artifact checks on the mini first. Keep the validated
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

## Establish trust through Rex

Copy `apple.mjs`, `android.mjs`, `identity.mjs`, `link.mjs`, `mini.mjs`,
`probe.mjs` and `reader.mjs` from the lab directory to
`~/VezhamSim/go-live/` on the mini. Use an authenticated transfer and compare
the file hashes. Confirm the Rex session belongs to the intended Mac.

On the development Mac, set `VX_LAB_ADDRESS` to its private IPv4 address
reachable from the mini. Create a temporary identity with that exact address.

```sh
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
NX_NO_CLOUD=true pnpm nx run native-go:lab --output-style=stream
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

## Interactive preview

Unset `VX_LAB_VERIFY` in both shells before starting a fresh worker and runner.
The worker now watches the working copy of `apps/todos-native/app.contract`,
`apps/todos-native/app.ts` and `packages/vx/products/todos/src/index.ts`.
Stop the runner with Control-C after it connects. If a connection fails,
stop the worker, check that the selected simulator shut down and restart
with a fresh port and invitation. After the last run delete only the
temporary TLS directories created for this session on their respective Macs.
