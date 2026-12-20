# Vezham Native pilot compatibility

**Internal development only, reviewed 20 December 2026.** This is the set
of inputs used or configured for the pilot. Release approval is still open.
A shared package version does not establish compatibility with a different
Exact revision, host binary or preview protocol.

## Runtime and build inputs

| Component               | Pilot input                                                  | Compatibility check                                                                                                                                                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vezham Native Go        | `app.vezham.native.go`, preview protocol 2                   | Match the installed kit to the build report. The [Apple worker](../../../apps-internals/native-go/tools/worker.mjs) checks the bundle, target, Exact revision and compatibility ID format. The [Android lab](../../../apps-internals/native-go/tools/lab/android.mjs) checks the APK digest and installed bytes. |
| Native SDK and renderer | Exact `539a36b928b688ac3ec1ad776ac3521ba900d3c0`             | All three launchers and Native Go pin this revision. No independent SDK version range has been qualified. Create a new host and rerun the full matrix before widening it.                                                                                                                                        |
| Apple                   | Contract with UIKit on iPhone, iPad and Duo, AppKit on Mac   | The product manifests specify iOS 17.0 and macOS 14.0 minimums. [Central Apple builds](../../../.github/workflows/native-go.yml) select Xcode 27.1. Test each OS separately.                                                                                                                                     |
| Android                 | Stock Exact renderer, arm64                                  | The product manifests specify Android 12. [The Android build](../../../vx/tools/native/prepare-android.sh) uses JDK 21, Android platform 37.2, Build Tools 37.0.0 and NDK 27.1.12297006. Jetpack Compose remains an evaluation target.                                                                           |
| Contract controls       | Private `@vx/native` 27.0.0                                  | [The controls](../../../packages/vx/native/index.contract) are staged by the worker. Test both the disposable preview and each standalone client.                                                                                                                                                                |
| Web                     | `@vx/react` and `@vezham/react` 27.0.0                       | The installed `@vezham/react-v3` and `@vezham/styles-v3` aliases use HeroUI 3.2.7. The Pro alias resolves to `@heroui-pro/react` 1.0.0-beta.11. Compare the built web payloads after changes.                                                                                                                    |
| Vx Native CLI           | Local `vx-fe-cli` revision `a883d74`, package version 27.1.0 | Use the [paired generator](./notes.md#start-the-next-product) from that checkout. The package version alone does not identify this unpublished implementation.                                                                                                                                                   |
| Build tools             | Node 24, pnpm 12.14.0, Bun 1.4.2, Rust 1.100.1               | Node 24.20.0 was used for the local web comparison. Read Rust from the pinned Exact checkout. Use the frozen lockfile and approved package install scripts.                                                                                                                                                      |

Minimum OS values are configuration. The linked lab reports below identify
the actual devices, runtimes and commits tested.

## Product checks and recovery

| Product   | Identity and storage                                                                                                         | Latest evidence for this check                                                                                                                                                                           | Restore target                                                                                                                                                                                                                        |
| --------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native Go | `app.vezham.native.go`. Use disposable projects without tenant credentials.                                                  | Host `2704eac` on macOS ran Todos, Inventory and Todos in one process. The packaged driver passed 96 steps and 44 assertions.                                                                            | Keep the previous verified kit, digest and matching worker together. Release fallback still needs qualification.                                                                                                                      |
| Todos     | `app.vezham.todos` uses in-memory data. `app.vezham.todos.lab` adds SQLite and access to the loopback service.               | [Connected build](./connected-mobile.md#verification-on-17-december-2026) `03869c3` passed on iPhone, iPad, Duo and Android. Web `ffe6dc8` upgraded IndexedDB to v2.                                     | [Web restore to `edfbce6`](./connected-todos.md#rehearse-a-web-rollback) passed on IndexedDB v2. [macOS data module restore](./connected-todos.md#rehearse-sqlite-recovery-on-macos) passed on SQLite v1. Mobile rollback is pending. |
| Reminders | `app.vezham.reminders` uses a disposable preview. `app.vezham.reminders.lab` adds SQLite and access to the loopback service. | [Connected build](./connected-mobile.md#verification-on-17-december-2026) `03869c3` passed on all four lab targets.                                                                                      | No release fallback verified. Keep the connected test kit separate from standalone builds.                                                                                                                                            |
| Notes     | `app.vezham.notes`. Web uses IndexedDB, standalone native uses SQLite and Native Go uses a session-only adapter.             | [Web and macOS checks](./notes.md#verification-on-19-december-2026) passed. [List and editor measurements](./notes.md#measure-the-web-client) cover Chromium. The four native mobile checks are pending. | No release fallback verified. Test recovery of local notes across a storage upgrade before rollout.                                                                                                                                   |

## Before admitting a product

The platform team maintains the host and toolchain. Each product still needs
a named release owner and approval for its restore build. Record those names
with the app IDs, grants, exact revision, build run and attempt, artifact digest,
server API version, device results and approved performance budgets.

Use the [lab workflow](./internal-preview.md#daily-previews-on-vezham-lab-mini)
for shared previews. Use dedicated builds for persistence, network access or
new native capabilities. During rollback, preserve local data and replay any
unsent operation with its original ID. Stop if either the database or the
current API rejects the previous client. Keep promotion paused until the
[release checks](./rollout.md#10-release-and-roll-back-the-first-cohort) pass.
