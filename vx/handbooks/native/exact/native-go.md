# Native Go on Exact 3 for macOS

On an Apple silicon Mac, Native Go opens Todos, Notes and trusted offline
[projects registered through Vx Native CLI](./generator.md#preview-a-generated-product-on-the-mac).
Run the registration from the frontend root and restart the host to pick up changes.
The [Android emulator](./native-go-android.md) and [iOS Simulator](./native-go-ios.md)
checks use separate Exact 3 hosts and an authenticated lab link.
Use protocol 3 kits only.
The standalone [mobile results](./mobile-lab.md) cover different binaries.

## Run a preview

Use the pinned Exact 3 checkout, Rust toolchain, Xcode and TypeScript tools from the
[Mac setup](./migration.md). Run these commands from the workspace root.

```sh
pnpm nx run native-go:test-mac --skipNxCache
pnpm nx run native-go:dev --output-style=stream
VX_NATIVE_PROJECT=notes pnpm nx run native-go:dev --output-style=stream
```

The first build stages a private archive under `apps-internals/native-go/target/exact3-mac`.
It builds the upstream development template with text editor support and a local control
extension. Cargo uses the existing offline dependencies. Keep the cache between runs.
The default cache key includes the upstream revision, the Swift extension and the builder.
A new native capability needs a reviewed host change and a fresh template.

Edit the active project's `apps/<product>-native/exact3/app.contract` or
`packages/vx/products/<product>/src/index.ts`. The watcher reloads the preview when its
source changes. Every successful reload starts a fresh session. Use disposable data.
In an interactive Mac terminal, type a name from the launcher's list and
press Return to switch projects. Type `retry` to rebuild after a failure.
Use `quit` to close the window,
remove the session directory and return success to Nx. Ctrl+C interrupts the task
and closes the app, but Nx can exit before temporary files are removed.
For runs without a terminal, choose the initial project with `VX_NATIVE_PROJECT`.

For a registered project, the watcher reads the app's Contract and TypeScript
files. It follows the matching private product package when the app imports
its rules. The process accepts only the initial project list. New simulator hosts can also open one explicitly selected registered project
during [the shared lab test](#verify-another-project-on-mobile).

The [source adapter](../../../../apps-internals/native-go/tools/exact3/source.mjs)
stages the offline Todos Contract and TypeScript provider. For Notes it keeps the
shared reducer, UI and Mac formatting, and carries the notebook in Contract state.
The preview has no SQLite module, account, network grant or access to the standalone
apps' data. Use [connected Todos](./connected-todos.md) and [standalone Notes](./notes.md)
for migration, persistence, offline and sync checks.

## Verify another project on mobile

The [30 December 2026 results](../stabilization.md#live-preview-on-the-lab-mini) cover all eight observations for Todos, Notes and Reminders on iPhone, iPad, Duo and Android. They include the Android retry and each private report digest.

Use a kit built from the [registration change](https://github.com/vezham-labs/vx-fe-exact/commit/7efd64edce4cd5445def2ebadb90ca2dd3c7529b) or a compatible later commit. Use the same reviewed lab scripts on both Macs. Follow the [iOS instructions](./native-go-ios.md) or [Android instructions](./native-go-android.md) for certificates, verified receipts, command and simulator selection.

For the [CRM pilot](../crm.md), use `export VX_LAB_REGISTERED=crm VX_LAB_TITLE="Vezham CRM"` on both Macs. The generic observer verifies the heading during the registered update. Use the [CRM interaction procedure](../crm.md#repeat-the-interaction-checks) for contact actions, both conflict choices, viewer isolation and the Duo fold sequence. It uses a separate session with precompiled previews. Keep the live recovery check and the product Contract tests in the suite.

For Reminders, set `export VX_LAB_REGISTERED=reminders` on **both** Macs. For another registered offline product, set its registry key and `VX_LAB_TITLE` to its first visible heading on both Macs. The operator chooses the key at launch. The developer Mac revalidates the manifest and stages only the product sources. Each session has a fixed list. The lab client cannot request an arbitrary project or directory.

On the developer Mac, check the selected sources before reserving a simulator.

```sh
VX_LAB_REGISTERED=reminders pnpm nx run-many -p native-go -t test-exact3-ios test-exact3-android --parallel=2 --skipNxCache
```

Both checks compile the five source variants and pass all seven updates through authenticated loopback pairing. Android checks the plan and bytecode sizes, providers and capabilities. The Swift decoder accepts 14 payloads and rejects 119 invalid ones. These checks do not boot a simulator or verify UI.

For a cross-platform lab run, keep the extracted `ios/` and `android/` kits in one private directory. Verify the [Apple export and output](./native-go-ios.md#xcode-cloud-upgrade-kit) and the Android artifact digest first. For Xcode Cloud supply `VX_XCODE_BUILD_ID` from Apple and unset any private-mini variables. Set `VX_LAB_KITS` to the absolute directory, `VX_LAB_COMMIT` to the full reviewed commit and `VX_IOS_RECEIPT_SHA256` and `VX_ANDROID_RECEIPT_SHA256` to the independent receipt digests printed by the respective build jobs. Use the workflow logs as the source of both expected digests.

```sh
pnpm nx run native-go:check-lab-kits
```

This uncached check verifies each archive or APK against its receipt and requires a common reviewed revision. It pairs an Apple build UUID with an Android run ID or checks two distinct GitHub run IDs for historical kits. It prints the build identities. The mini still checks the installed app and produces the UI evidence.

The standard sequence exercises live Contract and shared TypeScript edits in Todos. The extended sequence inserts the registered project at generation 6, immediately after returning to empty Todos. For Reminders require both `Reminders` and `0 left`. For another project require its expected heading. Generation 7 must return to empty Notes. A pass requires all eight observations in one process and session, both commands exiting successfully and confirmed shutdown. It demonstrates switching. Use product-specific tests for editing, persistence and account flows.

Unset both variables to run the original seven-observation test. An older host cannot prove registration. Use a separate idle simulator when its installed app differs from the kit. Keep the old installation intact.

## Fold and reconnect checks

Follow the registered project procedure above. Run the same pinned kits with matching lab scripts on both Macs. Reserve an idle Duo first, then use the read-only Android emulator. Before starting the existing commands, choose the additional checks.

| Setting                       | Developer Mac | Lab mini    |
| ----------------------------- | ------------- | ----------- |
| `VX_LAB_REGISTERED=reminders` | Both runs     | Both runs   |
| `VX_LAB_STRESS=1`             | Both runs     | Leave unset |
| `VX_LAB_FOLDS=1`              | Duo only      | Duo only    |

For Duo, follow the [simulator driver instructions](./native-go-ios.md#optional-duo-fold-check). The standard fold check covers continuity. For full-width acceptance, use the [Xcode Cloud upgrade kit](./native-go-ios.md#xcode-cloud-upgrade-kit) with the 27.3 SDK and add `VX_LAB_FULL_WIDTH=1` on the developer Mac. The mini checks the measured window and safe edges independently. The [private Xcode 27 procedure](./native-go-ios.md#private-xcode-27-comparison-on-the-mini) describes the earlier SDK comparison. Preserve all four captures with their report. Unset `VX_LAB_FOLDS` and `VX_LAB_FULL_WIDTH` when leaving Duo. Keep `VX_XCODE_BUILD_ID` and `VX_REVIEWED_COMMIT` for the same Apple kit. Clear them and any private build overrides (`VX_PRIVATE_IOS_COMMIT` and `VX_PRIVATE_IOS_INPUT`) before changing providers. Use fresh report paths, then unset the optional variables to resume normal testing.

- After adding `Desk`, the Duo test drives 0°, 130°, 180° and 0°. Check the actual hinge angle again after each XCTest observation, the task and count, the original process and the final window dimensions. Review the measured window sizes separately for adaptive layout.
- The developer Mac compiles a temporary 950-entry lookup plus a final `Team Desk` result in the shared TypeScript reducer. Generation 3 must use the last entry and carry 46,080–49,152 decoded bytes. Both platform readers keep their existing limits. Product files stay unchanged.
- The developer Mac drops the compiled reply for observation 2 before sending its headers. The mini may retry that identical observation up to three times after a transient transport error. Each request authenticates again. The bridge keeps only the latest reply in memory and sends it again without advancing. The worker never retries UI actions, refused responses or the final shutdown report.
- Require seven distinct accepted updates, `reconnect.observation` equal to 2, `reconnect.generation` equal to 3, a positive retry count and the expected `packetBytes[2]`. Confirm `Team Desk` and the following project switches. Require the four `rows[1].folds` observations for Duo and `shutdown: true` for Android.

This tests a lost response in one running lab session. A restart of either process requires a fresh run. See the [measured results](../stabilization.md#fold-and-reconnect-results).

## What the test verifies

The worker and the Mac adapter pair on loopback after compilation. The adapter checks
the response and places the selected plan, source locations and Ibex bytecode beside the private Unix
control socket. Native Go checks the file, digest, project, protocol, engine and sequence.
The Mac extension verifies the `app.sites` checksum and matches its plan digest against the decoded plan. It installs the table on the new view and prepares that view before retiring the previous session. Test missing, damaged and cross-plan tables with `native-go:test-mac`.

The [test](../../../../apps-internals/native-go/tools/exact3/verify.mjs) edits only
staged source copies. It checks the original Todos list, a changed Contract heading,
a changed shared TypeScript reducer, Notes create, trash and restore, then returns to
fresh Todos and Notes sessions. It checks the window identity, process ID, executable
digest and template record. Refused input must leave the previous task usable.

This local pairing path does not test a remote worker, QR scanning or a mobile reader.
Keep the existing simulator targets separate until each platform can reject incompatible
previews and switch projects in one process. Signed distribution and customer rollout
remain outside this pilot.

## Check the iPhone and iPad preview sources

Run the following command on the developer Mac with the same pinned Exact 3
checkout and TypeScript tools. It needs no running simulator or signing key.

```sh
pnpm nx run native-go:test-exact3-ios --skipNxCache
```

The iOS and Android checks use identical Todos and Notes source files with
separate host manifests. Exact checks the iOS 17 phone and tablet configuration
in strict mode. Each of the four previews produces a Contract plan and TypeScript
bytecode. A heading change updates the plan and its matching
[iOS node locations](./native-go-ios.md#keep-source-locations-with-the-live-plan)
while keeping bytecode stable. A shared reducer edit changes the bytecode
while preserving the plan and node locations.

UIKit presents the task toggle as a 44-point button with a label and pressed
state. The [Contract test](../../../../apps/todos-native/exact3/controls.test.contract)
uses fixed replies to verify completion, reopening, remaining counts and the
edit and save locks. Android, web and macOS keep their checkbox.

This target checks source compatibility, the Contract engine and the Swift
reader with 12 compiled payloads and 102 invalid requests. The
[iPhone, iPad and Duo runs](./native-go-ios.md#live-preview-results-on-29-december-2026)
each passed six live updates at `3cb34ce2`. The first iPad attempt timed out. Standalone results cover separate
binaries. Keep mobile distribution on hold.

## Registered projects on 29 December 2026

At `c68fc013`, [the generated project check](./generator.md#verify-the-registration)
opened Check Ins and rejected an unregistered name without losing the
current count. A heading edit changed only the Contract plan. A shared
TypeScript edit changed only the bytecode. Pressing Add one then raised
the count from zero to seven. Calendar, Todos, Notes and a fresh Check Ins
session followed. All six updates kept one process, window and executable.

Two runs of each suite used the same template. Exact signs the development
bundle after staging the initial project. The runs starting with Check Ins
matched each other's executable hash. Both Todos launches matched each
other and had a different hash from Check Ins.

The built-in suite passed six updates, rejected seven requests and kept the
previous task visible after a compilation error. The local report is in
`dist/release/c68fc0135ea96ea1fb580e968be2e46a43075e36/registered-mac.json`.
These checks used disposable data and the local Mac host.

## Mac verification on 28 December 2026

At `1cd49552` the Nx verification passed with task caching disabled on Apple silicon. The optimized
run and a second warm run used the same template and executable hashes. Each run
kept one process and one window through six replacements. Both rejected seven
incompatible or replayed requests and kept the previous task visible after a
Contract compilation error. The interactive launcher also switched Notes → Todos
→ Notes and exited cleanly.

After the terminal fix, the Nx development target accepted typed project names,
retried the active project and exited successfully on `quit`. A final regression
run took 17.5 seconds and reused the same executable and template through all six
updates. Preparing the three edits took 2.03, 2.03 and 1.99 seconds.

| Preparation step                     | Initial compiler | Optimized warm run |
| ------------------------------------ | ---------------: | -----------------: |
| Open Todos using the cached template |          98.08 s |             6.67 s |
| Change the Contract heading          |          75.45 s |             2.70 s |
| Change the shared TypeScript reducer |          68.26 s |             2.07 s |
| Prepare Notes                        |          75.66 s |             2.00 s |

These are individual local measurements of compilation and packaging. They exclude
time for the watcher, transfer and rendering. The full warm Nx test took 17.6 seconds
and the preview process peaked at about 101 MiB. The compiler change required a
one-time 78-second native rebuild on an existing Rust cache. A clean setup also
builds Rust dependencies. Allow several gigabytes for the private checkout and cache.

The builder uses the pinned Rust binaries directly so Exact can validate the cached
template. It enables optimization for the existing checksum dependencies and keeps
the archive, signature and payload checks. To use a different private cache, set
`VX_NATIVE_GO_CACHE` to an empty directory owned by your account with mode `0700`.
Choose a new directory when the pinned revision or host extensions change.
