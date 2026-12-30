# Vezham Native Go v0.1 for the internal team

**Exact 2 archive** The following instructions describe the earlier SDK and
the matching lab kits. For current projects, start with [Exact 3](./exact/defaults.md).
On the current branch use the `exact2-` target prefix for archived commands
on the four reference projects. Generated legacy projects retain their older targets.

Open a trusted project's Contract and TypeScript in a shared development client.
The local worker watches edits. GitHub Actions builds the mobile clients. The
simulator Mac runs one preview at a time. This workflow needs no hosted account
or physical device.

For a new app, [connect Vx Native CLI and generate a product](#create-a-native-product).

## Daily previews on vezham-lab-mini

Use one developer Mac and one mobile target at a time. Your checkout runs
the worker. Rex controls the mini. View and interact with the simulator on
the mini's display or through authorized screen sharing. For a new developer
or a client upgrade, [prepare the lab](#prepare-the-simulator-mac) first.

### 1. Connect the two Macs

Use the repository root on your Mac and a Rex terminal on `vezham-lab-mini`.
In **both terminals**, replace the address with your **developer Mac's**
private IPv4 address reachable from the mini. Keep both terminals open.

```sh
export VX_LAB_ADDRESS='<developer Mac private IPv4>'
export VX_LAB_PORT=48781
export VX_LAB_KITS="$HOME/.config/vezham/simulator-kits.json"
```

[Establish trust through Rex](./live-simulators.md#establish-trust-through-rex)
in these shells. Each side needs its own `VX_LAB_TLS`. Reuse the pair for
this session. Renew it after a handoff, an address change or one day.

**In Rex**, check that no simulator is booted and no `emulator-` device is
listed. For a shared lab, see the optional procedure below.

```sh
xcrun simctl list devices booted
adb devices
```

Once idle, start standby in Rex and leave it running across previews.

```sh
cd ~/VezhamSim
caffeinate -i node go-live/standby.mjs
```

#### Working alongside another Apple simulator

The default runner expects an idle mini. When the other simulator belongs
to a different session and the target is free, use this opt-in command
in the Rex shell instead of the default standby command.

```sh
VX_LAB_SHARED=1 caffeinate -i node go-live/standby.mjs
```

The shared runner accepts one booted Apple simulator alongside one pinned
Nx job. It rejects a busy target, a second emulator, a simulator changing
state or an unavailable memory reading. When another Apple simulator is
active, it requires at least 30% free memory as reported by
`memory_pressure -Q`. This is a conservative lab setting for the 8 GB mini.
The runner boots a specific device and only shuts it down after its own
boot command succeeds. Never shut down another session to start a preview.
Wait for the lease to clear between jobs.

Check process capacity as well as memory. On 24 December the mini could
boot an iPhone alongside a Duo but could no longer launch the cleanup
command. The runner now checks the smaller of the system and per-user
process allowances before boot. It counts real user IDs and uses the lower
of the shell and kernel user limits. Allow 320 host process slots for
Apple simulators and 32 for the Android emulator. These are conservative
settings for this lab. Free memory alone cannot predict either limit.

If the runner reports low capacity, wait for other jobs to finish. Use
`ulimit -u`, `ps -U "$USER" -o pid= | wc -l` and `xcrun simctl list devices booted`
in the mini's Rex session to check availability. Keep other operators'
sessions open. Confirm that a previous target shut down and its report
was saved before starting another check.

### 2. Choose a project and target

**On your Mac**, check which projects expose `preview`. The list also
includes web projects. Look for a registered `<product>-native` project
with `iphone`, `ipad` and `android` in `targets.preview.configurations`.

```sh
unset VX_LAB_VERIFY VX_LAB_DROP_REPLY
pnpm nx show projects --with-target preview
pnpm nx show project todos-native --json
```

Use `pnpm nx run <product>-native:preview:<target>`. Run **one** command
at a time, replacing `todos-native` with your registered project.
The preview target starts its own worker and pairs automatically. Skip the
separate `dev` and `native-go:exact2-lab` commands.

| Target                | Command                                           |
| --------------------- | ------------------------------------------------- |
| iPhone 17 Pro         | `pnpm nx run todos-native:exact2-preview:iphone`  |
| iPad Pro 11-inch (M5) | `pnpm nx run todos-native:exact2-preview:ipad`    |
| Android Medium Phone  | `pnpm nx run todos-native:exact2-preview:android` |

For the built-in Inventory example, use `pnpm nx run native-go:exact2-preview:ipad`
or substitute another mobile target. Omitting the configuration selects
[local macOS](#start-on-macos). If your app is missing, [register it](#register-another-product).

### 3. Edit, verify and switch

For Todos on iPhone, expect `Launching iphone todos dev` in Rex,
`iphone paired` and `iphone accepted revision 1` in Nx, then `Connected. todos`
in Rex. No QR scan or code entry is needed.

- Save `apps/todos-native/app.contract` to change the view. A compatible edit
  keeps the current tasks.
- Save `apps/todos-native/app.ts` or the shared `@vx/todos` entry at
  `packages/vx/products/todos/src/index.ts` to change logic. State may reset.
- Watch for the next accepted revision and check the change on the mini.
  Use [developer controls](#use-the-controls) to reload or pause updates.

Press **Control-C in Nx** and wait for `Closed iphone` (or the corresponding
target) in Rex before starting another app or platform. Start a fresh preview
after about 55 minutes. At handoff, stop standby with **Control-C in Rex**.

| Symptom                             | Action                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------ |
| Nx waits for the mini               | Check standby, the private route to the developer Mac, port and certificate pair.                |
| Run or digest mismatch              | Compare both kit files with the verified installation. Restore the matching kit before retrying. |
| Compilation fails                   | Read the Nx error, fix the source and save. Restart the target if the first snapshot failed.     |
| Preview closes or pairing times out | Check both terminals and confirm the lab is idle before launching a fresh target.                |

## Start on macOS

Run these commands at the workspace root with the pinned Exact checkout, Bun
1.4.2, Node 24, pnpm and Xcode. Build once and repeat the build after host or
SDK changes. No simulator runtime is required for this path.

```sh
pnpm nx run native-go:exact2-build-mac
pnpm nx run todos-native:exact2-preview:macos
```

The preview target starts its own worker, verifies the signed client and passes
a single-use invitation over a private pipe. Wait for `Live todos 1`. Change
`apps/todos-native/app.contract` or `packages/vx/products/todos/src/index.ts`.
A compatible Contract update preserves the current data. Changes to logic can
reset it. Fix compile errors in the editor and save to recover.

Close the window or press Control-C in the Nx terminal to stop. Run
`pnpm nx run native-go:exact2-preview:macos` for Inventory. Run
`pnpm nx run native-go:exact2-mac` for Home without a live worker. The separate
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

## Create a native product

Use `@vx-cli/native:app` from the root of `vx-fe-exact`. Keep the CLI and
consumer on compatible revisions. The generator delegates to the pinned
`exact new`, the installed React CLI version resolver and this workspace's
[Native Go catalog](../../../apps-internals/native-go/tools/catalog.mjs).

### Connect the unpublished CLI

Install the pinned dependencies in both checkouts. Use Node 24, pnpm,
Bun 1.4.2 and the Exact checkout pinned by Native Go. The generator looks
for `EXACT`, the host's `.exact/checkout` or a sibling `../exact`, in order.
Set `EXACT` to an absolute path when the SDK lives elsewhere.

For a sibling `../vx-fe-cli`, run `pnpm nx run native-go:link-cli`.
Otherwise supply the path to the CLI repository on the first run.

```sh
VX_NATIVE_CLI=/absolute/path/to/vx-fe-cli pnpm nx run native-go:link-cli
pnpm nx list @vx-cli/native
```

The link lives under `node_modules/@vx-cli/native`. The target refuses to
replace a different installation. Repeat the link step if an install removes
it. No machine-specific CLI path belongs in the workspace lockfile. Existing
registered apps use the checked-in preview tools independently of this link.

### Generate and preview

```sh
pnpm nx g @vx-cli/native:app field-notes --no-exact3 --dry-run --no-interactive
pnpm nx g @vx-cli/native:app field-notes --no-exact3 --no-interactive
pnpm nx run field-notes-native:check-native
pnpm nx run field-notes-native:preview:macos
```

Build the [macOS client](#start-on-macos) once before the first preview.
The starter shows a counter. Add one twice and check that it reaches two.
Review the new files, TypeScript references and pnpm workspace lockfile
before committing. The product’s own Mac targets are `build-mac`, `mac`
and `test-mac`. A preview reuses the Native Go binary.

| Output                             | Purpose                                                                              |
| ---------------------------------- | ------------------------------------------------------------------------------------ |
| `apps/field-notes-native`          | Exact launcher, app manifest, Contract view, smoke test and session-local TypeScript |
| `packages/vx/products/field-notes` | Private `@vx/field-notes` rules with a pure increment function                       |
| `field-notes-native:preview`       | Uncached Nx target with `macos`, `iphone`, `ipad` and `android` configurations       |
| `field-notes-native:dev`           | Separate worker for manual invitations                                               |

The app ID defaults to `app.vezham.field-notes`. Use `--bundlePrefix` for a
different namespace. The suffix `-native` is applied once. The same
[category](../application-categories.md#category-order-and-purpose) and
`--directory` options as the Apple generator work here. For example,
`--category=internal --directory=ops/mobile` puts the client under
`apps-internals/ops/mobile/field-notes-native`. The product key must be
unique across the workspace.

If a private `@vx/field-notes` package already exists at the expected path,
the generator maps its entry point and preserves its files. The counter
then uses local logic until you import the product’s actual exports.
Use `@vx-cli/react:app` separately for the web client.

For mobile, follow [daily previews](#daily-previews-on-vezham-lab-mini)
and run one target at a time with the mini connected.

```sh
pnpm nx run field-notes-native:preview:iphone
pnpm nx run field-notes-native:preview:ipad
pnpm nx run field-notes-native:preview:android
```

Creation registers a preview. Enrolling a standalone app for distribution
and setting up capabilities are separate steps. Mobile binaries stay on
GitHub Actions.

## Register another product

Start with an existing private Nx project named `crm-native` under
`apps/crm-native`. Match the Exact revision in Todos. Include `app.json`,
`tsconfig.json`, `exact.mjs`, `app.contract` and `app.ts`.

```sh
pnpm nx g @vx-cli/native:register crm --no-exact3 --dry-run --no-interactive
pnpm nx g @vx-cli/native:register crm --no-exact3 --no-interactive
git diff -- apps/crm-native/package.json
pnpm nx show project crm-native --json
```

For a grouped app, supply its original `--category` and `--directory`.
Re-running `:app` refuses an existing app. Re-running `:register` with the
same settings makes no changes. The workspace also supports
`VX_NATIVE_PRODUCT=crm pnpm nx run native-go:exact2-register` without the CLI link.
For that command set `VX_NATIVE_CATEGORY` and `VX_NATIVE_DIRECTORY` for a
nonstandard location.

Registration adds the `native-go:preview` tag and the `dev` and `preview`
targets. It refuses conflicting commands. Commit the reviewed manifest.
With standby running, try `pnpm nx run crm-native:preview:iphone`.
Compatible projects reuse the existing Native Go binary.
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

The lab maintainer prepares the runners and verified kits once per client
revision. Developers need Node 24, pnpm, Bun 1.4.2 and the pinned Exact
checkout at `apps-internals/native-go/.exact/checkout` or an absolute
`EXACT` path. Check the [cached compiler and mini prerequisites](./live-simulators.md#before-a-session).
The mini needs Node 24, Xcode, `adb` and `emulator` on its Rex path.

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
   `~/VezhamSim/<run>` and use `Medium_Phone_API_36.1`. Start with an idle lab.
3. [Copy the matching runner files](./live-simulators.md#install-the-lab-runner)
   to the mini. Keep older test runners separate.
4. On **each Mac**, save the same reviewed pins in
   `~/.config/vezham/simulator-kits.json` outside the checkout. The following
   values apply only to the [verified v0.1 builds](./live-simulators.md#native-go-v01-verification).
   For upgrades, verify the new artifacts first, then update both files with
   the run ID as a string and the installed Apple executable or Android APK
   SHA-256. Archive checksums cover a different file.

```json
{
  "iphone": {
    "run": "49374985877",
    "digest": "dcb09780b73a65c3ff4a9e10539af0b399cdadc5209870ac8f43f327f11b0b4b"
  },
  "ipad": {
    "run": "49374985877",
    "digest": "dcb09780b73a65c3ff4a9e10539af0b399cdadc5209870ac8f43f327f11b0b4b"
  },
  "android": {
    "run": "49371831262",
    "digest": "f6e38eb9cfbb57728d6cc6e3e13fbcdb1677c3ead0430cccbfe42aeb15b27590"
  }
}
```

Return to [daily previews](#daily-previews-on-vezham-lab-mini) to connect.

## Optional Duo preview

The default acceptance run uses iPhone, iPad and Android. Duo is opt-in.
Use an Apple silicon simulator Mac with iOS 27.3. A single-user runner
selects a device named `iPhone Duo` by default. On the shared mini use
the dedicated simulator below. Verify the simulator kit and install it on the
dedicated simulator. Add an explicit `duo` entry with the verified run and
installed executable digest to both kit files. The same Apple artifact can
serve all three Apple targets after checking each installation.

#### Dedicated Duo on a shared mini

In Rex, use `xcrun simctl list devices available` to locate
`Vezham Native Go Duo`. If it already exists, reuse its identifier.
Only create it once on a new simulator Mac.

```sh
xcrun simctl create 'Vezham Native Go Duo' com.apple.CoreSimulator.SimDeviceType.iPhone-Duo com.apple.CoreSimulator.SimRuntime.iOS-27-3
```

Set the identifier locally in the mini's shell before starting standby.
Install the reviewed simulator app on this device and return it to
Shutdown before the first preview. Confirm the app digest matches the
`duo` entry. A failed first boot needs a clean boot check before testing.

```sh
export VX_LAB_DUO_UDID='<identifier for Vezham Native Go Duo>'
export VX_LAB_SHARED=1
```

The runner checks the identifier, device name, model and runtime. It
rejects a missing or stale pin in shared mode and leaves the default
Duo alone. Keep the identifier off the network and out of the repository.
The [shared memory and lease checks](#working-alongside-another-apple-simulator)
still apply.

#### Run the fold test

For the automated editor check, copy `duo.mjs` from the lab tools and
`scripts/duo/hinge_helper.m` from the pinned Exact checkout into the mini's
runner directory. Retain the license in that source. Verify its SHA-256
against the constant in `duo.mjs`. The lab compiles the temporary simulator
driver with Xcode and gives it an ad hoc signature. The app binary still
comes from GitHub Actions. Keep this helper out of every app bundle.

With standby running in Rex, choose one command at a time on the developer Mac.

```sh
pnpm nx run todos-native:exact2-preview:duo
VX_LAB_VERIFY=1 pnpm nx run todos-native:exact2-preview:duo
VX_GENERATOR_LAB=duo pnpm nx run native-go:exact2-test-generator --skip-nx-cache
```

The first command is interactive. The second checks an unsaved title and
the Save action through Closed → Partially Open → Open → Closed. It
compares the observed scene, active display, angle, posture, viewport
segments and layout against the expected transition, then saves the edit.
The last command checks the generated Field Notes counter independently.
`VX_GENERATOR_LAB=all` continues to use the three standard families.

## Verify a generated app in the lab

After [linking the CLI](#connect-the-unpublished-cli), update the
[mini's runner files](./live-simulators.md#install-the-lab-runner) and
[start standby](#daily-previews-on-vezham-lab-mini). Use the same paired
developer shell to run the following from the repository root.

```sh
VX_GENERATOR_LAB=all pnpm nx run native-go:exact2-test-generator --skip-nx-cache --output-style=stream
```

With no variable, the check stays on the developer Mac. Set
`VX_GENERATOR_LAB` to `iphone`, `ipad` or `android` to select a single
mobile check. The `all` option reuses one generated workspace and runs
each mobile target in that order. Keep standby running across the jobs.

The check generates a nested Field Notes counter in a temporary workspace.
It runs the registered Nx preview targets and changes only disposable
copies of the inputs. Two taps must reach 2. A Contract edit must show
`Edited 2` without losing the count. A shared TypeScript edit must make
one tap add seven. Restoring the original files must restore the original
behavior and both source hashes.

The final local check edits the generated Contract and shared TypeScript
in the disposable project. A second `@vx-cli/native:app` must refuse to
overwrite that project. Running `@vx-cli/native:register` again must preserve
the view, adapter, product rules, app ID and both package manifests
byte for byte. This check passed on 16 December 2026.

Check the `field-notes-*.json` reports under `apps-internals/native-go/dist/lab`.
Compare each with its corresponding `checked.json` on the mini. Confirm
the family, kit run, installed digest, job ID, four revisions and shutdown.
Keep the mobile evidence separate from the macOS launch and loopback tests.

## Repeat the Todos acceptance check

For the iPad text-size check, set `VX_LAB_TEXT_SIZE=1` on the mini before
starting standby. While editing a task the probe selects accessibility
large, confirms the stacked layout and checks the draft. It restores the
previous simulator setting and verifies the original layout before saving.
Use a dedicated simulator. If the Mac loses power during the run, check
`xcrun simctl ui "$UDID" content_size` before reusing that simulator.

With standby running, use verification mode on the developer Mac.
Repeat for `ipad` and `android` in order, waiting for shutdown between runs.

```sh
VX_LAB_VERIFY=1 pnpm nx run todos-native:exact2-preview:iphone
```

The worker edits a disposable copy of the Contract and shared rules and checks
restoration. Compare the developer report in `apps-internals/native-go/dist/lab`
with `~/VezhamSim/live-<family>-*/checked.json` on the mini. Confirm the run,
installed digest, four revisions and shutdown. See the [recovery check](./live-simulators.md#repeat-the-android-recovery-check)
for the dropped-reply case.

## Verification scope

| Local Nx target under `native-go`    | What it checks                                                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `test-generator`                     | Linked CLI, dry run, nested product, registration, fresh type check and live Mac launch in a temporary workspace |
| `test-host` and `test-cli`           | Catalog discovery, pairing, session boundaries, credentials and concurrent CLI workers                           |
| `test-mac` and `test-live`           | Bundled Mac switching suite for that binary, live edits, resizing, recovery and reconnection                     |
| `test-shell` and `test-registration` | Full-window preview, Home, Recents, developer controls and a third unbundled project on the same binary          |
| `test-stock-mac`                     | Android example Contract on macOS, 47 steps and 19 assertions                                                    |
| `test-launchers` and `test-link`     | Mobile Nx configurations, job validation and authenticated transfers on loopback                                 |

The [v0.1 simulator results](./live-simulators.md#native-go-v01-verification)
cover full-window previews, automatic pairing and live updates on all three
mobile targets. Each product still needs its own smoke test.
