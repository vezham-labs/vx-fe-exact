# Exact 3 migration

## Default on 30 December 2026

[Daily development](./defaults.md) uses the pinned Exact 3 compiler. The
four reference projects, Vx Native CLI and editor tasks use this path.

## Verified migration on 30 December 2026

[Frontend revision `fef921c6`](https://github.com/vezham-labs/vx-fe-exact/commit/fef921c6ffe6c4b08701ed3f7a9c48003238539d) passed
[GitHub QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52717351318). The linked local CLI at
`696a090` passed 14 tests. All 197 release tests and 56 local browser tests passed.
The launcher checks cover Todos, Notes, Reminders, Native Go and the
documented Nx commands. Both shared control tests exercised Notes. On Mac, the Reminders test changed the
Contract, changed shared TypeScript, switched to Todos and Notes and
returned to a fresh preview in the same process. All eight iOS and
Android compiler and host checks passed across the four projects.
These results cover source and runtime checks. See the [lab results](./mobile-lab.md)
for installed simulator and emulator checks on earlier builds.

Xcode Cloud build 6 ran the same revision on two independent
Apple silicon actions. The [Android run](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52717390209)
used two independent GitHub workers. Both providers built Todos and Notes.
The local verifiers compared both samples per product and platform. All six
source inventories matched the local staging output. The cloud results
apply to the comparison revision. A release candidate needs its own verification.

| Platform | Product | Matching report digest                                             |
| -------- | ------- | ------------------------------------------------------------------ |
| macOS    | Todos   | `ea287b05d960f0023c5ffcb27934b0354f81649ba1991fc807d345766e947c54` |
| macOS    | Notes   | `e102098f8b416fbd9103083afd38eeaca6a58d67f55b9b5229bd7cbea81b1c93` |
| iOS      | Todos   | `14a47311868f20bdab28252ca9b6acc1d3d6c8f12aa9ee24b15c968b5e5c2068` |
| iOS      | Notes   | `a5ca3478682c919324a477de50de0f7d937af558cdf77cd69da390a9f258690b` |
| Android  | Todos   | `aa6e6042994621c3a5081b60f5d2b653b0c354cde1df121e7cc3523aaa62515b` |
| Android  | Notes   | `e528bf33ee43a24898917607b0fba2757f322b8649df4f45052691aa95902d39` |

See [Apple verification](./mac-release.md#compare-mac-and-ios-together-on-apple-silicon)
and [Android verification](./android-compare.md). The checks cover
unsigned builds. Keep actual sign-in, production API access, signing,
distribution and physical-device qualification separate.

## Check the iOS controls locally

Use the [local pilot setup](#run-the-local-pilot), including the pinned
Exact checkout, Node 24 and Xcode with the iOS Simulator SDK. From the
frontend root run the following checks. They do not require a simulator
runtime, provisioning profile, API server or test device.

```sh
pnpm nx run todos-native:check-exact3-ios --skipNxCache
pnpm nx run notes-native:check-exact3-ios --skipNxCache
```

The [runner](../../../tools/native/exact3-mobile.mjs) stages each app in
a new temporary directory for iPhone and iPad with iOS 17 as the minimum.
It reuses the Mac Swift source under `apple/`, excludes browser providers
and removes its own copy on exit. The checks cover three separate things.

1. `exact check ios --strict` checks Contract and TypeScript for this target.
   Any finding or unresolved hole fails the run.
2. `exact module inspect ios` checks the app ID, default provider, operation
   list and absence of extra grants against the same
   [catalog](../../../tools/native-kit/exact3-payload.mjs) as the Mac bundle.
   Swift's parser checks syntax against the simulator target.
3. `exact test controls.test.contract --target ios` runs the app's Contract
   with fixture replies. The runner checks the case names, platform, input,
   checkpoint and failures. These cases check events and layout state.
   The web and Mac tests exercise real stores separately.

Both targets passed locally at `b4b17a2`. Todos exposed seven operations
and Notes exposed two. The 56 release-tooling tests passed, including checks
that reject mismatched providers and missing test activity.

## Check the Apple storage providers

Run this test before requesting simulator builds when a module declaration,
Swift provider or shared sync rule changes. Use Apple silicon, the
[pinned checkout and tools](#run-the-local-pilot), the iOS Simulator SDK
and the [loopback Go binary](./connected-todos.md#reproduce-locally).
Export `TODO_API_BIN` as an absolute path. The target uses cached Cargo
dependencies offline. It removes its build directory and test stores on exit.

```sh
pnpm nx run @vx:test:exact3-apple-providers --skipNxCache
```

| Stage                                                                  | What a pass establishes                                                                                                                                                                                          |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Generate](../../../tools/native/host-tests/bindings.rs)               | The pinned Exact schema compiler and Apple adapter generator read the staged module declarations. Their operation names match the [pilot catalog](../../../tools/native-kit/exact3-payload.mjs).                 |
| [Link for Simulator](../../../tools/native/host-tests/swift-build.mjs) | Swift 6 links each provider with its generated calls and the Exact runtime modules. The Mach-O files target arm64 iOS Simulator with a minimum of iOS 17.0.                                                      |
| [Run on macOS](../../../tools/native/host-tests/ProviderTest.swift)    | The staged TypeScript calls the same Swift code through a local process. Each new session starts a fresh process. The test checks SQLite and the disposable Go fixture through the generated operation adapters. |

The [recovery scenarios](../../../tools/native/host-tests/exercise.mjs) also run
against [Kotlin on the JVM](./android-providers.md#run-the-checks).
The harness uses pipes in place of the app's call transport. The Apple
generator covers these two storage modules only. Recheck the adapter
and its imports when changing the Exact pin.

For account work, run the separate
[Apple sign-in check](../connected-todos.md#check-the-standalone-apple-sign-in-adapter)
against the newer Go binary. It uses the same generated Swift calls,
checks token revocation during sync and keeps the normal lab flow intact.
Use the [workspace screen check](../connected-todos.md#exercise-the-apple-workspace-screen)
to exercise the foreground sign-in button through the real AppKit call
transport. Both tests substitute a local browser callback and an isolated
credential store. Follow the [Apple credential checks](../connected-todos.md#verify-apple-credential-storage)
to distinguish linkage, simulated failures and provisioned access.
The [standalone database checks](../connected-todos.md#verify-standalone-apple-databases)
use a temporary Application Support directory. Run them after changing
the schema, workspace keys, app identifier or host configuration.

**Test each packaged app.** The link check stops at the provider
libraries. Use the [standalone pilot workflow](./mobile-lab.md) on GitHub Actions
before exercising SQLite, sync and recovery in the simulator lab. Supply
the Todos test database inside the app container and run the disposable
Go fixture on the simulator Mac. A loopback address points to that Mac.
The [Android providers](./android-providers.md) now pass the local
compiler, Contract and JVM checks. Verify the packaged Kotlin bindings
and SQLite library in the emulator separately.

## Run the local pilot

The [Todos port](../../../../apps/todos-native/exact3/app.contract) uses
`app.vezham.todos.exact3`. It has its own launchers and build output.
Preview and build commands now use `exact3/`. Distribution is a separate step. The production React app keeps
its own UI and CSS.

Use a separate, clean checkout of [Exact 3 at the audited revision](https://github.com/expo/exact/commit/55ff8f57f04f6047f1d2c2ddbf90c2621808eca9).
Start at the frontend root. The following checkout commands are for a
machine without an `exact3` sibling. If that folder already holds the v1.0 engine, keep it intact and use a separate destination such as `../exact3-upgrade` for the clone, checkout and `EXACT3` below. Verify the pin with `native-go:check-upgrade` before building.

```sh
git clone --no-checkout --filter=blob:none https://github.com/expo/exact.git ../exact3
git -C ../exact3 switch --detach 55ff8f57f04f6047f1d2c2ddbf90c2621808eca9
```

Use Node 24 and the workspace pnpm for Nx. Use Rust 1.100.1, Bun 1.4.5
and Xcode for the pinned host. Use the Git revision for compatibility
checks. The CLI at this revision reports an internal version of `0.1.0`.
Follow the checkout's
[TypeScript tool setup](https://github.com/expo/exact/blob/55ff8f57f04f6047f1d2c2ddbf90c2621808eca9/docs/site/pages/start.md#typescript-tools)
for esbuild 0.28.2 and the native TypeScript 7.0.2 checker. The runner
also accepts `EXACT_TS_TOOLS_DIR` pointing to a directory with
`bin/esbuild` and `lib/tsc` and its standard library files.

```sh
export EXACT3="$(cd ../exact3 && pwd -P)"
export CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
export RUSTUP_TOOLCHAIN=1.100.1
export CARGO_BUILD_JOBS=3 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
(
  cd "$EXACT3" &&
  bun install --frozen-lockfile --ignore-scripts &&
  cargo fetch --locked --target aarch64-apple-darwin &&
  cargo build --locked --config 'profile.dev.package."*".opt-level=0' \
    -p exact-cli --bin exact -p exact-js-ts-build --bin exact-ts-build
)
# Development settings for a small Apple silicon Mac.
export CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16
export CARGO_PROFILE_RELEASE_OPT_LEVEL=0 CARGO_PROFILE_RELEASE_DEBUG=0
pnpm nx run todos-native:check-native
pnpm nx run todos-native:test-exact3-web
pnpm nx run todos-native:test-exact3-mac
```

Run the exports in a shell dedicated to this pilot. The development Mac
host compiles Rust in the release profile with Cargo offline. Fetch the
locked dependencies first, including the platform packages outside the CLI
dependency graph. These settings reduce compiler work. Use separate builds
for performance, signing and distribution checks.

Review the [Todos capabilities](../../../../apps/todos-native/vezham.json) and [Notes capabilities](../../../../apps/notes-native/vezham.json) before testing. The preview host keeps production adapters disabled. For historical SQLite data, use a disposable copy and the [Todos converter](./connected-todos.md) or the [Notes recovery procedure](./notes.md). Verify pending writes and blocked edits after import. Run the separate protocol 3 checks for [Mac](./native-go.md), [iOS](./native-go-ios.md) and [Android](./native-go-android.md).

The [runner](../../../../apps/todos-native/exact3/run.mjs) checks the
source revision and stages a fresh copy of the shared reducer from
`packages/vx/products/todos/src/index.ts` for each host under
`apps/todos-native/target/exact3`. Edit the original package to change
the rules. Contract holds the current session snapshot. The named
functions take that snapshot as input and return the next one, so they
do not depend on shared JavaScript module state.

Each test target checks the host, runs the [Contract cases](../../../../apps/todos-native/exact3/app.test.contract)
in the engine and exercises a real host. The runner checks the case names,
input activity, engine requests and findings. An exit code alone can mask
a refused session. Look under `apps/todos-native/target/exact3/web` or
`apps/todos-native/target/exact3/macos` for the JSON reports. The
[Mac probe](../../../../apps/todos-native/exact3/probe-mac.mjs) verifies
the bundle ID and local signature, runs the executable with separate
settings, and saves JSON reports and screenshots under `probes-*`.

Use the original React checks separately. Keep browser runs sequential
on a small Mac. Choose a free preview port.

```sh
pnpm nx run-many -p @vx/todos,todos -t test,typecheck --parallel=1 --skipNxCache
CI=true PRE_PORT=18763 NODE_ENV=production V_IS_DEBUG=false \
  pnpm nx run todos-e2e:e2e --excludeTaskDependencies --skipNxCache --retries=0
```

## Local verification on 28 December 2026

Use this port as the reference for the in-memory list. The React product
continues to use its own layout. On the Exact hosts, the rename field
replaces the composer while editing. The Mac File menu includes New Todo
with ⌘N. A mixed list uses two panes from 620 points when accessibility
text size is off. Narrow layouts keep both groups in one scrolling pane.

| Check                   | Observed result                                                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Compatibility scan      | All six views were eligible for the syntax rewrite. No existing source was rewritten.                                                                              |
| React and shared logic  | 35 shared tests and two React tests passed. Both type checks passed. Playwright passed 21 of 21 with retries disabled after the input began waiting for hydration. |
| Exact 3 web             | The host check, engine and Chrome passed. Both scenarios exercised the [shared rules](../../../../packages/vx/products/todos/src/index.ts).                        |
| Exact 3 macOS           | The host check and engine passed. The local development app passed signature verification and all five AppKit scripts with no missed steps.                        |
| Existing native tooling | 32 tests passed.                                                                                                                                                   |

The two Contract scenarios contain 40 assertions in total. They cover
blank and trimmed input, add and submit, completion and reopening, edit
focus, save and cancel, deletion, stable IDs, counts and empty states.
The second scenario resizes the view twice during a rename and saves the
edited title. The packaged app checks include wide and compact views at
900 × 700 and 390 × 640 points. The shortcut probe confirms that ⌘N focuses
the composer. The desktop runs used test data and isolated settings.

The [connected rehearsal](./connected-todos.md) covers local upgrade and
rollback with queued edits, including disposable signed-in sessions on
web and macOS. See the [installed pilot results](./mobile-lab.md#standalone-app-results-on-28-december-2026)
for simulator coverage. The [Android lab observations](./native-go-android.md#lab-observations-on-29-december-2026)
cover the Exact 3 Native Go emulator host. The
[Apple simulator reader](./native-go-ios.md#live-preview-results-on-29-december-2026)
also passed the fixed six-update sequence for both pilots on iPhone, iPad and Duo.
Production identity integration, general mobile project pairing, distribution
and a release rollback still need verification on Exact 3.
