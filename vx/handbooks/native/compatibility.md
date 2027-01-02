# Vezham Native compatibility

**Internal stable, 1 January 2027.** The [v1.0 approval](./qualification.md#internal-approval) applies to Todos, Notes and offline CRM on the tested configurations. Distribution and physical-device coverage remain outside this approval. A shared package version does not establish compatibility with a different Exact revision, host binary or preview protocol.

The [v1.2 development lock](./playground.md#development-lock) uses the [v1.1 engine](./upgrades.md) at `55ff8f57f04f6047f1d2c2ddbf90c2621808eca9`. Each check applies only to its recorded revision. The matrix below records the v1.0 baseline.

The [v1.0 Exact 3 implementation](https://github.com/vezham-labs/vx-fe-exact/commit/15de1a104fc2e2b8d3c414e1759a065c4f4e93c7) uses a separate checkout
at `c4ad19469dad4a860ec2389223e894a86c683187` and separate app IDs.
The [Native Go Mac pilot](./exact/native-go.md) uses `app.vezham.native.go.exact3`
and preview protocol 3 over loopback. The [Android emulator check](./exact/native-go-android.md)
uses the same isolated ID and protocol 3 with the Android target. Its development APK
requires the pinned lab link for automated verification.
The [iOS simulator check](./exact/native-go-ios.md) uses the same ID with
target `aarch64-apple-ios-sim` and an isolated XCTest observer. Use [Xcode Cloud](./exact/native-go-ios.md#xcode-cloud-upgrade-kit) for the upgrade. The older GitHub and private Xcode builds below retain their original results. [Run 52420593479](./exact/native-go-ios.md#live-preview-results-on-29-december-2026)
passed six preview updates each on iPhone 17 Pro, iPad Pro and Duo with
`3cb34ce2`. Two iPad reruns passed after a timeout. Use the same revision for
the bridge and host because the new iOS packet includes node locations.
Keep installed protocol 2 kits separate.
The [connected client](./exact/connected-todos.md#signed-in-workspace-recovery)
uses `app.vezham.todos.exact3.connected` on Mac. Its disposable session
and restore checks cover [two offline queues across web and Mac](./exact/connected-todos.md#two-accounts-across-mac-and-web).
[Local performance checks](./exact/measure-todos.md)
also cover offline replay and a 1,000-task list on these two hosts.
At `106f0d33` the [Mac queue integrity suite](./exact/mac-release.md#todos-queue-integrity)
passed 166 steps in 30 launches. The [web checks](./exact/connected-todos.md#duplicate-operation-recovery-on-28-december-2026)
also covered the React database upgrade and the Exact 3 client.
Two [optimized Todos builds](./exact/mac-release.md#repeatable-todos-rollback)
at `5930ca1` matched across two local checkouts. Each temporary copy
passed 163 steps in 29 launches with disposable accounts. The
[React products](./rollout.md#paired-web-and-mac-verification) also
passed repeat builds and browser rollback. These checks used one Apple
silicon Mac with Xcode 27.2.
[Notes](./exact/notes.md) uses
`app.vezham.notes.exact3` on Mac and a disposable origin for browser
recovery. The [closed SQLite copy test](./exact/mobile-lab.md#repeat-the-notes-checks-on-macos)
passed five AppKit launches on the development client.
Its [two clean optimized builds](./exact/mac-release.md#two-clean-notes-builds)
matched locally and each passed 73 steps in 12 launches.
The [1,000-note measurements](./exact/measure-notes.md) at `0dc8543`
used that same Mac application payload and the Exact 3 web client.
The [first web visit](./exact/measure-web-start.md) at `d3696918` also
verified empty profiles across both React and Exact 3 clients.
The [two fresh React builds](./web-release.md#local-comparison-on-28-december-2026)
at `d5ae5114` matched the previously exercised assets after route time
normalization. At `50372792` the [independent web builds](./web-release.md#verified-hosted-comparison-on-28-december-2026)
matched across 50 Todos files and 46 Notes files. After the
[keyboard fixes](./web-release.md#keyboard-fixes-on-29-december-2026)
at `e236744b`, two independent builders matched again. The new digests
matched the local browser and rollback checks.

The [local rollback replay](./exact/mac-release.md#replay-a-local-rollback-without-compiling)
at `a04b7b5b` verified the current Todos inputs. It refused the older
Notes build after the Contract header changed. The [current Notes
development app](./exact/notes.md#current-header-check) at `9447766a`
passed 73 steps in 12 launches. The [optimized Notes build](./exact/mac-release.md#current-notes-header-and-both-optimized-mac-replays)
at `69a18011` passed the same suite after the header change. Replays
on `50372792` passed 239 rollback steps across 42 launches on one
Mac. A [fresh replay](./exact/mac-release.md#replay-after-the-notes-comparison-change)
at `ca0b72ae` reproduced those results. Keep [independent Mac comparisons](./exact/mac-release.md#hosted-samples-on-28-december-2026)
separate from local replays.

The [iOS checks](./exact/migration.md#check-the-ios-controls-locally)
passed locally at `b4b17a2` for both pilots. At `81f6a56` both pilots
passed strict iOS and Android checks. The [AndroidX SQLite providers](./exact/android-providers.md)
also passed the JVM recovery rehearsal.
The [standalone app results](./exact/mobile-lab.md#standalone-app-results-on-28-december-2026)
identify each build source and its tested OS versions. The [hosted kits](./exact/mobile-lab.md#hosted-recovery-totals)
used `c656e4ae` for Notes on iOS and `ef1d3153` for Todos on iOS
and both Android apps. All 44 recovery launches and both Duo fold
runs passed. Minimum OS verification remains open.
See the [Android release comparison](./exact/android-compare.md)
for the separate release-profile builds. Both pilots share the
[toolchain check](../../../vx/tools/native-kit/exact3.mjs).

The [fresh local Mac builds](./exact/mac-release.md#fresh-builds-and-archive-replays-on-29-december-2026)
at `cdaa956d` used Bun 1.4.5 and Xcode 27.2. Their archive replays matched
all 239 steps.

The [hosted comparisons at `918fe437`](./hosted-builds.md#workspace-access-revision)
matched the two React sites, both Android pilots and the unsigned
Connected Todos archive for iPhone and iPad. Earlier installed
simulator results still refer to the kit revisions above. GitHub did
not assign an Apple silicon Mac to the Mac comparisons.

For [Mac preview registration](./exact/generator.md#mac-registration-on-29-december-2026),
use local Vx Native CLI `8719d0b` with the runner verified at `c68fc013`.
The earlier [standalone generation check](./exact/generator.md#verification-on-29-december-2026)
used CLI `d33696c` (27.1.0) and frontend `af5076cc`.
The Check Ins sample uses `app.vezham.check-ins` on Apple and
`app.vezham.check_ins` on Android. It has no Native Go preview protocol.

See the [31 December pilot checks](./rollout.md#local-pilot-checks-on-31-december-2026)
for the newer web and Mac builds at `fbbe3428` with Go `bfcccf6`.
[Recovery with Go `04cbfb0`](./exact/mac-release.md#recovery-with-go-04cbfb0)
used the same two archives and the frontend harness at `2d87412b`.
Use the archive from `fbbe3428` with the original `bfcccf6` service
fingerprint when testing newer services. The `cdaa956d` inputs predate
the shared controls. Use the earlier entries above when checking hosted
artifacts and installed kits.

## Connected Todos account compatibility

These local results use the Go proof branch in `27-vx-be`. Upgrade the
service before the browser. Restore the browser before reverting Go.

| Client                            | Go revision | Verified scope                                                                                                                                                                                                                     |
| --------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React `9a4e5324`                  | `b7f656f`   | [Initial browser sign-in](./connected-todos.md#local-openid-connect-results-on-29-december-2026) with an isolated issuer. This client lacks a read-only view.                                                                      |
| React `9bb5b8d8`                  | `5c7cff5`   | [Reader access and rollback](./connected-todos.md#rehearse-a-go-and-browser-rollback). The browser requires the server's workspace role.                                                                                           |
| React `e5d8315a`                  | `f4cd990`   | [Signed provider logout](./connected-todos.md#verify-provider-logout) on one server with a synthetic issuer. Preserve the session recheck header and the private logout database.                                                  |
| Exact `c4ad1946` on web and macOS | `f4cd990`   | [Local ticket and recovery checks](./exact/connected-todos.md#go-service-compatibility-on-29-december-2026) with the development Mac app.                                                                                          |
| Apple probe `98d88c1a`            | `76808d1`   | [System sign-in adapter](./connected-todos.md#check-the-standalone-apple-sign-in-adapter) linked for both Apple targets. A macOS process exercised synthetic login, revocation, expiry and queued replay.                          |
| React `e5d8315a`                  | `76808d1`   | The existing [sign-in](./connected-todos.md#verify-the-go-sign-in-flow), [logout](./connected-todos.md#verify-provider-logout) and browser rollback suites passed with native routes disabled.                                     |
| Apple screen `bacf5124`           | `76808d1`   | [Contract workspace sign-in](./connected-todos.md#exercise-the-apple-workspace-screen) passed on AppKit with a synthetic callback. Both targets passed Contract checks.                                                            |
| Apple credentials `01c78e13`      | `76808d1`   | [Private Keychain adapter](./connected-todos.md#verify-apple-credential-storage) linked for macOS and iOS Simulator. AppKit and simulated storage failures passed at `832771e5`.                                                   |
| Apple stores `0cc33389`           | `76808d1`   | [Scoped databases](./connected-todos.md#verify-standalone-apple-databases) and AppKit replay passed with a test root. Recovery tests at `c35c69d3`.                                                                                |
| Android provider `064b1c4a`       | `11edaa0`   | [Standalone Android sign-in](./connected-todos.md#verify-standalone-android-sign-in) passed two Contract cases and JVM recovery at `3d452169` with a simulated browser and key.                                                    |
| Concurrent first login `3d452169` | `11edaa0`   | [Private account bindings](./connected-todos.md#concurrent-first-sign-in) passed the Apple and Android provider checks. Use storage with hard link support and preserve the original owner files.                                  |
| Three clients `554e5e0e`          | `1e56b85`   | [Shared workspace](./connected-todos.md#verify-one-workspace-across-web-apple-and-android) passed with Chromium, Swift on macOS and Kotlin on the JVM using two public client IDs.                                                 |
| Apple packaging `a5445a2f`        | Offline     | [System host](./connected-todos.md#prepare-a-standalone-apple-account-build) verified on one unsigned Mac build. iOS development plan passed. Direct iOS release is blocked.                                                       |
| iOS preflight `e2fa7a38`          | Offline     | [Archive inputs](./exact/ios-archive.md#local-checks-on-29-december-2026) passed. The account host uses test origins for unsigned build comparisons.                                                                               |
| iOS worker `6e3806cc`             | Offline     | [Two unsigned archives](./exact/ios-archive.md#matching-files-in-separate-runs-on-29-december-2026) matched across separate runs. These were diagnostic only.                                                                      |
| iOS worker `918fe437`             | Offline     | [Two builds in one attempt](./exact/ios-archive.md#verified-ios-comparison-on-30-december-2026) matched all ten files and the executable UUID on separate Intel Macs.                                                              |
| iOS pilots `d49f2264`             | Offline     | [Todos and Notes](./exact/ios-archive.md#verified-todos-and-notes-comparison-on-30-december-2026) matched across two Intel Macs. Both apps targeted arm64 iPhone and iPad.                                                         |
| Android preflight `e0572a4d`      | `1e56b85`   | [Standalone inputs](./exact/android-compare.md#local-checks-on-30-december-2026) matched twice for both products. Host recovery passed on the JVM. See the [later Android comparison](./qualification.md#build-and-access-checks). |

Real tenant delivery, provisioned Keychain access, Android Auth Tab,
system Keystore and the current mobile pairing remain open. Keep account credentials out of Native Go.

## Runtime and build inputs

| Component               | Pilot input                                                 | Compatibility check                                                                                                                                                                                                                          |
| ----------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vezham Native Go        | `app.vezham.native.go.exact3`, preview protocol 3           | Match the kit to the [runtime pins](../../tools/native-kit/exact3-runtime.mjs) and its build report. The earlier preview protocol 2 uses `app.vezham.native.go` and a different host.                                                        |
| Native SDK and renderer | Exact 3 `c4ad19469dad4a860ec2389223e894a86c683187`          | [Doctor](../../../apps-internals/native-go/tools/exact3/doctor.mjs) checks the local checkout, host constants, workflow pins, registered products and CLI. No wider SDK range is qualified.                                                  |
| Apple                   | UIKit on iPhone, iPad and Duo, AppKit on Mac                | The [mobile staging code](../../tools/native-kit/exact3-stage.mjs) targets iOS 17.0. The Mac preview requires macOS 14.0. Record the Xcode version, SDK and runtime separately for each test.                                                |
| Android                 | Stock Exact renderer, arm64, minimum SDK 31                 | The [Exact 3 lab builder](../../tools/native/prepare-exact3-lab.sh) uses JDK 21, Android platform 37.2, Build Tools 37.0.0 and NDK 27.1.12297006. Jetpack Compose remains an evaluation target.                                              |
| Contract controls       | Private `@vx/native` 27.0.0                                 | [Shared controls](./controls.md) serve Todos, Notes and CRM. Run `pnpm nx run @vx/native:test-catalog` and the AppKit catalog on a Mac.                                                                                                      |
| Web                     | `@vx/react` and `@vezham/react` 27.0.0                      | The installed `@vezham/react-v3` and `@vezham/styles-v3` aliases use HeroUI 3.2.7. The Pro alias resolves to `@heroui-pro/react` 1.0.0-beta.11. Compare the built web payloads after changes.                                                |
| Vx Native CLI           | RC.3 `vx-fe-cli` revision `ccb36da`, package version 27.2.0 | Install with `native-go:setup-cli` before using the [paired generator](./exact/generator.md#generate-a-pair). A package version alone cannot identify an unpublished change.                                                                 |
| Build tools             | Node 24, pnpm 12.14.0, Rust 1.100.1                         | Local checks used Node 24.20.0. The [iOS](../../../.github/workflows/exact3-native-go-ios.yml) and [Android](../../../.github/workflows/exact3-native-go.yml) Native Go jobs pin Bun 1.4.5 for engine dependencies. The workspace uses pnpm. |

Minimum OS values are configuration. The linked lab reports below identify
the actual devices, runtimes and commits tested.

## RC.6 review scope

The maintainer approved the internal review scope on 31 December 2026. Use Exact 3 with CLI 27.2.0, Chromium and macOS 27.2 checks, plus iOS and Android compiler and unsigned build checks. Keep earlier simulator results tied to the original revisions. Older OS coverage, manual screen reader testing, physical devices, production rollout and performance remain open. This scope approval does not promote a release.

[Compare the candidate](./rc6.md) using the pinned engine and CLI above. The local review covers Chromium 158, macOS 27.2 on Apple silicon and the iOS and Android Contract targets. A successful unsigned build verifies packaging and reproducibility for the named platform and revision. Simulator and physical-device acceptance need their own reports. No minimum OS claim follows from these checks.

## Product checks and recovery

The [recovery exercises](./qualification.md#recovery-on-1-january-2027) covered Chromium, macOS on Apple silicon, iPhone 17 Pro and iPad Pro M5 simulators on 26.3, Duo on 27.3 and the arm64 Android emulator on API 36. The [v1.0 record](./v1.0-internal.json) pins each client pair. The [Go rollback](./service-recovery.md) covers the two local service versions.

The registry contains four products. Only the three listed in the approval qualify for internal stable use. All four previews run in the Native Go host.

| Nx product         | Standalone application ID           | Shared logic and preview                 | Recovery evidence                                                                                                  |
| ------------------ | ----------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `todos-native`     | `app.vezham.todos.exact3.connected` | `@vx/todos` with a session adapter       | [SQLite handoff and queued edits](./exact/connected-todos.md)                                                      |
| `notes-native`     | `app.vezham.notes.exact3`           | `@vx/notes` with a session adapter       | [Notes storage and recovery](./exact/notes.md)                                                                     |
| `reminders-native` | `app.vezham.reminders.exact3`       | `@vx/reminders` with an isolated preview | [Preview checks](./stabilization.md). No paired React app or approved restore build.                               |
| `crm-native`       | `app.vezham.crm`                    | `@vx/crm` with an isolated directory     | [Offline drafts](./crm.md#offline-drafts) survive a round trip. Stop editing until the durable client is restored. |

Keep standalone permissions out of previews. Todos declares storage, network and identity. Notes declares storage. Registered CRM declares storage with `storage.persist` limited to two reviewed settings. Reminders declares no standalone capabilities. The [connected CRM lab](./connected-crm.md) uses `app.vezham.crm.exact3.lab` and separate permissions.

## Check the product inventory

Run the [inventory](../../../apps-internals/native-go/tools/exact3/inventory.mjs) from the workspace root. The QA workflow runs the same check before host tests. Run the doctor with the pinned Exact checkout and installed CLI.

```sh
pnpm nx run native-go:inventory --skipNxCache
pnpm nx run native-go:doctor --skipNxCache
```

The inventory reports the Exact revision, host ID, protocol and each registered product's relative path, standalone IDs, capabilities and preview mode. It checks the graph that Nx resolved for the command.

- Native Go must depend on every registered native project. A generated project can run its isolated checks before registration. Register it before admitting the workspace to QA. See the [product registry](./registry.md) for capability and release checks.
- Each registered project must use its own `@vx/<product>` package in `packages/vx/products/<product>`. If a matching web project exists, it must depend on that same package. A null web field identifies a native-only app.
- The `dev`, `dev-exact3-mac` and `preview` targets must launch Exact 3 without caching. The check covers the explicit Mac configuration on Todos and Notes and the package scripts on generated apps.

The [registration check](../../../vx/tools/native-kit/registry.mjs) protects both platforms' IDs, including Native Go, the built-in adapters, the separate CRM lab app and retained rollback apps. Run the [generator check](./exact/generator.md) before adding products. If the ID belongs to an installed app, choose a distinct identity and keep the Apple and Android manifests consistent. Never reuse an existing app ID for an unrelated pilot.

On 31 December 2026 the local inventory at `af25acc1` verified four registrations and three web pairs. The doctor checked ten workflows, seven with Exact checkouts. All 104 host tests passed, including a [60-product graph](../../../apps-internals/native-go/tools/exact3-inventory.test.mjs) with 30 web pairs. This test only exercises configuration. The linked CLI also rejected a generated app with the Notes ID and left all five registration inputs unchanged.

## Before admitting a product

The platform team maintains the host and toolchain. Each additional product needs
a named release owner and approval for its restore build. Record those names
with the app IDs, grants, exact revision, build run and attempt, artifact digest,
server API version and device results. Performance budgets remain deferred.

Use the [lab workflow](./exact/native-go.md#verify-another-project-on-mobile)
for shared previews. Use dedicated builds for persistence, network access or
new native capabilities. During rollback, preserve local data and replay any
unsent operation with its original ID. Stop if either the database or the
current API rejects the previous client. Keep promotion paused until the
[release checks](./rollout.md#10-release-and-roll-back-the-first-cohort) pass.
