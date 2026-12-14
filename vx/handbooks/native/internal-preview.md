# Vezham Native Go v0.1 for the internal team

Open a trusted project's Contract and TypeScript in a shared development client.
The local worker watches edits. GitHub Actions builds the mobile clients. The
simulator Mac runs one preview at a time. This workflow needs no hosted account
or physical device.

## Start on macOS

Run these commands at the workspace root with the pinned Exact checkout, Bun
1.4.2, Node 24, pnpm and Xcode. Build once and repeat the build after host or
SDK changes. No simulator runtime is required for this path.

```sh
pnpm nx run native-go:build-mac
pnpm nx run todos-native:preview:macos
```

The preview target starts its own worker, verifies the signed client and passes
a single-use invitation over a private pipe. Wait for `Live todos 1`. Change
`apps/todos-native/app.contract` or `packages/vx/products/todos/src/index.ts`.
A compatible Contract update preserves the current data. Changes to logic can
reset it. Fix compile errors in the editor and save to recover.

Close the window or press Control-C in the Nx terminal to stop. Run
`pnpm nx run native-go:preview:macos` for Inventory. Run
`pnpm nx run native-go:mac` for Home without a live worker. The separate
`dev` target still supports [manual pairing](./native-go.md#private-preview-proof).

## Use the controls

| Host                     | Open controls                                            | Actions                                                                                                                                          |
| ------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| macOS                    | Developer menu or ⌘D                                     | ⌘R reloads, ⌘L opens the session log and ⌘0 returns Home. Toggle Live Refresh pauses or resumes updates.                                         |
| iPhone and iPad          | Tap with three fingers, shake or use ⌘D                  | Reload, pause or resume, view the log, disconnect or go Home.                                                                                    |
| Android offline examples | Choose ⋯ in the preview                                  | Reload or return Home. Home shows the last example opened in this session.                                                                       |
| Android live preview     | Type a letter and press Return in the mini's Rex console | `p` pauses or resumes, `r` restarts live, `h` opens offline Home, `l` shows events and `q` ends the job. Read compile errors in the Nx terminal. |

Apple previews fill the window. Reload starts fresh from the last accepted
version. Home closes the live session. Recent projects stores up to five IDs,
with no credentials or app state. Clear Recent Projects removes the list.
Automated checks and Apple agent sessions keep that history in memory. Start a
new Nx preview to reconnect a live project. Only Todos and Inventory ship
offline.

Use test data only. Apple switches destroy the previous Exact session. The
[Android examples](./android.md#trusted-switching-fixture) share a runtime
and reset their state when switching. Account and storage isolation on Android
remain unverified. The live Android reader uses the trusted mini for pairing
and developer controls.

## Register another product

Start with an existing private Nx project named `crm-native` under
`apps/crm-native`. Match the Exact revision in Todos. Include `app.json`,
`tsconfig.json`, `exact.mjs`, `app.contract` and `app.ts`.

```sh
VX_NATIVE_PRODUCT=crm pnpm nx run native-go:register
git diff -- apps/crm-native/package.json
pnpm nx run crm-native:preview:macos
```

Registration adds the `native-go:preview` tag and the `dev` and `preview`
targets. It refuses conflicting commands. Commit the reviewed manifest.
Existing compatible projects can run without a new Native Go binary.
The catalog reads opt-in manifests at startup, so restart the worker after
registering a project.

For shared rules, set `app.json` → `typescript.sources.core` to
`../../packages/vx/products/crm/src` and `tsconfig.json` →
`compilerOptions.paths` to `{"@vx/crm":["../../packages/vx/products/crm/src/index.ts"]}`.
Omit both mappings for a self-contained `app.ts`. Preview inputs are limited
to the Contract, the data module and that optional entry file. Use a dedicated
product build for additional native capabilities, permissions, assets or
backend access.

## Prepare the simulator Mac

1. Get fresh [Apple simulator](../../../.github/workflows/native-go.yml) and
   [Android](../../../.github/workflows/native-android.yml) artifacts built by
   GitHub Actions from the reviewed revision. Check the run, commit, archive
   hashes and embedded metadata. Repeat the [offline checks](./live-simulators.md#before-a-session)
   with the matching runners. The older `8d08ed3` lab script and its expected
   counts cover the previous binaries.
2. Keep `app.vezham.native.go` installed on the dedicated iPhone 17 Pro and iPad
   Pro 11-inch (M5) simulators on iOS 26.3. Automatic pairing requires
   `labTicket: 1` in the simulator's `PreviewClient.json`. For Android, keep the
   first-attempt `build.json` and `native-go.apk` together in
   `~/VezhamSim/<run>` and use `Medium_Phone_API_36.1`. Shut down all simulators
   and emulators before starting.
3. [Establish trust through Rex](./live-simulators.md#establish-trust-through-rex).
   Copy the current runner files as listed there. Keep each Mac's private key
   local. Renew the one-day certificates when they expire or the address changes.
4. On each Mac, create a private JSON file outside the checkout with the reviewed
   GitHub run IDs as strings and the verified lowercase SHA-256 digests. Use
   the Apple executable or Android APK digest. Replace the placeholders below
   and omit any platform without a verified build.

```json
{
  "iphone": {
    "run": "<Apple run ID>",
    "digest": "<NativeGo executable SHA-256>"
  },
  "ipad": {
    "run": "<Apple run ID>",
    "digest": "<NativeGo executable SHA-256>"
  },
  "android": { "run": "<Android run ID>", "digest": "<APK SHA-256>" }
}
```

In both shells, keep `VX_LAB_TLS` from the trust step and set the same reachable
developer Mac address and port. Point `VX_LAB_KITS` at the file on that Mac.

```sh
export VX_LAB_ADDRESS='<private IPv4 of development Mac>'
export VX_LAB_PORT=48781
export VX_LAB_KITS="$HOME/.config/vezham/simulator-kits.json"
```

Start this foreground process once in Rex on `vezham-lab-mini`.

```sh
cd ~/VezhamSim
caffeinate -i node go-live/standby.mjs
```

## Launch one simulator at a time

Run one command on the developer Mac. Stop it with Control-C and wait for
`Closed` in Rex before starting the next.

```sh
pnpm nx run todos-native:preview:iphone
pnpm nx run todos-native:preview:ipad
pnpm nx run todos-native:preview:android
```

The mini accepts a job only over mutual TLS and checks the run and binary
digest against its own file. Apple uses a single-use ticket in the simulator
app container. Android uses the local reader and an adb reverse mapping.
If startup fails, inspect both terminals, check the pin, certificates and
simulator state, then start a fresh target. Control-C in Rex stops standby.

For the four-revision Todos check, prefix each command with `VX_LAB_VERIFY=1`.
The worker edits a disposable copy of the Contract and shared rules and checks
restoration. Confirm both the developer report under
`apps-internals/native-go/dist/lab` and the mini's `checked.json`, including
the installed digest and shutdown. See the [recovery check](./live-simulators.md#repeat-the-android-recovery-check)
for the dropped-reply case.

## Verification scope

| Local Nx target under `native-go`    | What it checks                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `test-host` and `test-cli`           | Catalog discovery, pairing, session boundaries, credentials and concurrent CLI workers                  |
| `test-mac` and `test-live`           | Signed Mac client, 96 switching steps and 44 assertions, live edits, failure recovery and reconnection  |
| `test-shell` and `test-registration` | Full-window preview, Home, Recents, developer controls and a third unbundled project on the same binary |
| `test-stock-mac`                     | Android example Contract on macOS, 47 steps and 19 assertions                                           |
| `test-launchers` and `test-link`     | Mobile Nx configurations, job validation and authenticated transfers on loopback                        |

The v0.1 mobile binaries still need a centralized build and a fresh run on
each lab simulator. The [previous lab results](./live-simulators.md#verified-on-14-december-2026)
cover the earlier client. Local checks cannot establish mobile rendering,
gesture behavior, simulator startup or Android lifecycle behavior.
