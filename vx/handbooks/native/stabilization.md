# Vezham Native v0.9.5 stabilization

**v0.9.5 functional review complete.** The goal was to register another product without editing the engine, host source or shared build workflows. The [Exact 3 default](./exact/migration.md), Reminders registration and the [private controls in Todos and Notes](./controls.md) now have local and lab evidence. The shared control changes remain local. The [v1.0 release checks](./rollout.md#10-release-and-roll-back-the-first-cohort) remain open.

## Architecture decisions

- Product teams own `apps/<product>`, `apps/<product>-native`, their release channel and the private `@vx/<product>` rules in `packages/vx/products/<product>`. Keep client logic in TypeScript. Use Rust for the engine and measured bottlenecks.
- Web uses React, `@vezham/react` and local CSS. Keep `@vezham/react-v3` and `@vezham/styles-v3` as the current HeroUI v3 aliases until the OSS forks are ready. Use Exact web for separate Contract checks. Windows and Linux use the PWA first. Record product-specific exceptions with an owner and acceptance test.
- Native apps use Contract with the pinned Exact 3 adapter. Use UIKit for iPhone, iPad and Duo, AppKit for Mac and SwiftUI for specialized integrations. Let system controls provide platform materials, including Liquid Glass. Start Android with stock Exact and targeted Kotlin modules. Compare a Compose form and searchable list on matching builds before any renderer change. Require accessibility, input, performance and upgrade evidence.
- Keep `@vx/*` private and `@vezham/*` for published libraries. Extract shared runtime, testing, auth, permissions, API, storage, sync, telemetry and design tokens incrementally. Keep domain decisions in the product. The platform team owns compatibility, generators, host, shared controls and build services.
- Keep Exact 2 frozen behind explicit rollback commands. Preserve old databases and archives. Retain the last compatible Exact 3 app, API, schema and renderer together. Prefer upstream improvements and a small tested adapter over a permanent fork.

## Two-day functional review

The review prioritized functional checks. Data integrity, expiry, replay, accessibility checks in the suites and build verification were required. Keep performance tuning, larger-scale profiling and renderer comparisons in a separate pass.

| When  | Work in parallel                                                                                                                                                    | Exit check                                                                                                                                                  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Day 1 | Register products, verify CLI migration, run React and Exact web, check the shared Mac host and start one build per mobile platform.                                | Generated project runs with shared rules. Registry rejects invalid identities. Both simulator workflows use the same reviewed commit.                       |
| Day 2 | Verify the signed development restore clients locally, test the Go reference with synthetic identities and run the verified mobile kits on the mini as they arrive. | Evidence identifies the products, target, engine and build. No edit crosses an account or workspace. Record every missing platform or failed recovery step. |
| Last  | Verify the private component catalog in two independent consumers after the functional review.                                                                      | Keep publication separate from internal acceptance.                                                                                                         |

Run `pnpm nx run native-go:doctor` from the repo root with the linked Vx Native CLI and pinned checkout. It checks the local CLI version and generator availability, product manifests, protocol, host identifier, native readers, GitHub workflow permissions, action pins and the Xcode Cloud engine pin. It prints only allowlisted build and project fields. It does not attest to the installed CLI source, sign an app or contact a tenant. Follow it with `pnpm nx run native-go:inventory` and `pnpm nx run native-go:test-host`. Use `pnpm nx run native-go:test-paired-generator` for an actual generated project on this Mac.

### Engine update ownership

The platform team owns [the runtime pins](../../tools/native/exact3-runtime.mjs). Keep the portable verifier independent of Node packages so the mini can check a kit without installing workspace dependencies. Change the engine, workflow checkouts, portable verifiers, Xcode Cloud script and native readers together. Compare the same registered sources and rollback data before promoting the change.

| Upstream integration                                       | Local adapter                                         | Required check                                               | Remove when upstream provides                                              |
| ---------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Mac control server, session view and selection             | `overlay.mjs`, `Preview.swift` and `vx-preview.rs`    | `native-go:test-mac` and `reminders-native:test-live-mac`    | Authenticated in-process project replacement with state isolation          |
| Apple app, applier, Ibex carrier and prebuilt app metadata | `ios-overlay.mjs`, `IosPreview.swift` and `vx-ios.rs` | `native-go:test-exact3-ios` and three simulator profiles     | Verified simulator switching with matching site data and deployment target |
| Android activity, delivery and Ibex startup                | `android-overlay.mjs` and `VxPreview.kt`              | `native-go:test-exact3-android` and emulator shutdown report | Equivalent emulator-only admission and lifecycle control                   |

## Order of work

1. **Registry and Vx Native CLI.** Make one validated product definition drive discovery, Nx dependencies, allowed preview modes, application IDs and builds. Reject duplicate IDs and unsupported capabilities. Use distinct test and stable IDs under `app.vezham.*`. Start with the existing `@vx-cli/native:app` and `:register`. Verify a clean paired generation, repeat registration and collision handling. Standardize checks, add upgrade and environment diagnostics and pin the CLI for team use. Add screen, component, module, feature and typed service generators when the corresponding APIs stabilize.
2. **Runtime and Native Go.** Centralize the engine revision and protocol. Document the upstream file, owner, check and removal condition for each overlay. Compare candidate upgrades on the reference apps before changing defaults. Exercise 50 registrations, arbitrary compatible selection, larger payload limits, real Contract and shared TS edits, switching, rejected requests and reconnection. Preserve project isolation. Never load customer credentials into the shared preview host. Capabilities requiring new native code, real networking or persistent private stores use separate builds.
3. **Identity and data.** Use typed Go OpenAPI clients, system browser login, platform credential storage and server authorization on every request. Exercise editor, reader, nonmember, scope downgrade, expiry, revocation, sign-out, account and organization changes, entitlements and audit records. Key stored data and queued edits by product, environment, subject and workspace. Stop old workers before switching. Test lost acknowledgements, conflicting edits and interrupted migrations. Require transactional upgrades and rollback with one delivery of every retained operation. Benchmark indexed queries, incremental writes, pagination and bounded caches before replacing whole snapshots.
4. **CI and diagnostics.** Run affected product tests and shared-host smoke tests. Rotate the wider matrix and compare independent release candidates. Scope CI writes and package credentials to the steps that need them. Pin reviewed actions. Retain symbol maps, crash and performance evidence, redacted diagnostics, feature rollback switches and a compatibility report per release. Include toolchain versions, app IDs, grants, owner, build digest, API version and restore build. Preserve private reports outside Git.
5. **Verification before UI work.** Exercise React and Exact web separately and verify AppKit locally. On `vezham-lab-mini` via Rex use a matching verified kit for iPhone 17 Pro, iPad, dedicated Duo and Android. Use the [Apple](./exact/native-go-ios.md) and [Android](./exact/native-go-android.md) procedures. Respect shared lab capacity and existing sessions. Record compiler checks, simulation, real tenant access, signing and hardware separately. Repeat affected checks after the final UI task.
6. **Initial native design system.** [The private catalog](./controls.md) covers actions, inputs, selection, dates, search, navigation, lists, tables, confirmation, feedback, layout, account and offline states. Todos and Notes use the shared package. Retain the two consumer suites when changing a control. Keep publication of `@vezham/native` subject to a separate API review.

## Verification and budget

Use GitHub Actions for Linux, Go, web and Android, and Xcode Cloud for Apple comparisons. Reserve the mini for simulation. The [two-product comparison](./exact/mac-release.md#compare-mac-and-ios-together-on-apple-silicon) took 59m 39s of combined action time. At that rate 25 pairs would approach the included 25 monthly compute hours. Check actual team usage before scheduling. Keep distribution artifacts private.

The following performance targets apply to later qualification on representative hardware. Record cold and warm runs separately. Automation round trips and emulator samples are diagnostics.

| Measure                                      | Candidate budget                    |
| -------------------------------------------- | ----------------------------------- |
| Warm launch to usable UI                     | Under 1 s                           |
| Cold launch                                  | Under 2.5 s                         |
| Local edit to presentation                   | Under 100 ms                        |
| Compatible preview refresh                   | Under 2 s                           |
| Compatible project switch                    | Under 3 s                           |
| Replay of 100 queued operations              | Under 5 s on the controlled network |
| List workload                                | 10,000 records                      |
| Lost edits or duplicate committed operations | Zero                                |

## Following milestones

The [v0.9.8 CRM pilot](./crm.md) tests the shared controls with contacts, companies, search, filtering, sorting, 10,000 records, desktop tables, mobile lists, adaptive detail views, multiple workspaces, roles, attachments, activity history and offline conflict recovery. The [dedicated CRM interaction checks](./crm.md#crm-interaction-checks) passed on iPhone, iPad, Duo and Android with synthetic data, including both conflict choices and the four Duo hinge stops. Keep product-specific test drivers in the app and changes to shared lab tooling reusable. Keep product behavior out of the shared host and CI. Qualify deep links, file sharing and localization first. Add push, background sync, camera, scanning, biometrics, widgets and charts only for products that need them.

**v1.0** requires a real non-production sign-in and API rehearsal, release signing and distribution, symbolicated diagnostics, accessibility and performance approval, an SDK upgrade rehearsal and verified restore. The [direct iOS route](./connected-todos.md#inspect-an-already-signed-app) still needs packaging qualification. Start with three products and expand in groups of five to ten after each owner approves the results. Keep physical beta feedback separate from internal simulator evidence.

## Evidence

The [Exact 3 migration](./exact/migration.md#verified-migration-on-30-december-2026) is the baseline. Its two-product mobile runs do not cover the new registered project.

### Functional review on 30 December 2026

The local frontend checks include changes through `bc53ae1a`. The separate Vx Native CLI checkout includes local commits `fc1ebf2` and `c547e03`. Only [the simulator host change](https://github.com/vezham-labs/vx-fe-exact/commit/7efd64edce4cd5445def2ebadb90ca2dd3c7529b) was published for this review. It uses Exact `c4ad19469dad4a860ec2389223e894a86c683187` and preview protocol 3.

| Check                      | Local result                                                                                                                                                                                                                                            | Coverage boundary                                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registry and Vx Native CLI | 15 CLI tests, 86 host tests, seven launcher tests and the environment check passed. Generated paired projects ran in Chromium and AppKit. The generator repaired missing Nx relationships on repeat registration.                                       | The 50-product catalog is a test fixture. The three reference products have real manifests.                                                                                |
| Web and macOS              | All 56 React browser cases passed across Todos and Notes. Todos, Notes and Reminders passed Exact web and Mac targets. The live Mac preview exercised Contract and TypeScript edits and switched between all three projects.                            | React and Exact web run independently. Native Go uses disposable data.                                                                                                     |
| Identity and recovery      | 25 Go tests, 33 migration and recovery tests, six API contract tests and the TypeScript integration checks passed. The signed-in Todos tests ran on web and Mac. Notes restored the earlier SQLite format and preserved the source.                     | Test identities and the local Go service only. React and Go cover read access. Native editing requires editor access.                                                      |
| Offline authorization      | A lost acknowledgement followed by a reader downgrade blocked replay. Restoring access under the original account and workspace resumed the queue with one server change. Expiry, revocation, account switches and stale responses were also exercised. | These checks do not qualify a real identity provider, production entitlement service or audit trail.                                                                       |
| Mobile source and pairing  | The [registered preflight](./exact/native-go.md#verify-another-project-on-mobile) passed for Reminders. Android checked seven packets. Swift accepted 14 and refused 119. The original two-product checks and 14 protocol cases passed.                 | Both bridges refused an untrusted client, a wrong receipt, missing observation data, oversized input and a wrong route in a local test. No UI verdict comes from loopback. |
| Workflow checks            | 197 release cases passed. Local QA changes passed actionlint and the host tests. [GitHub QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52735981069) passed for the published commit.                                                      | The narrower QA permissions and pinned actions remain local. Nested references in the upstream deployer still track a branch.                                              |

### Simulator builds and observations

The two GitHub Actions jobs used attempt 1 of the same simulator revision. Both downloaded ZIPs matched the artifact digests. The [paired kit check](./exact/native-go.md#verify-another-project-on-mobile) passed with the receipt hashes from the two workflow logs.

| Target               | Build                                                                                            | Independently checked on the developer Mac                                                                                                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| iPhone, iPad and Duo | [iOS Simulator 52736022185](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52736022185) | Matched both archive trees, executable and XCTest plugin hashes. Verified the simulator signature, arm64 simulator platform for both binaries, bundle ID, iOS 17 minimum and observer tests for Reminders and another registered product. |
| Android              | [Emulator 52736029201](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52736029201)      | Matched the APK digest, checked the ZIP contents and confirmed both native libraries target arm64.                                                                                                                                        |

### Live preview on the lab mini

On 30 December 2026 we used Rex to transfer the two kits to `vezham-lab-mini` and verified the archive and both build receipts there. Each target used the same three-project sequence with `VX_LAB_REGISTERED=reminders`. We used fresh Apple simulators and reserved one target at a time.

| Target                | Runtime  | Result     | Private report SHA-256                                             |
| --------------------- | -------- | ---------- | ------------------------------------------------------------------ |
| iPhone 17 Pro         | iOS 26.3 | Passed 8/8 | `5d24a9ce6e7eeed1cca253f1511abbd5471eb5536b566b2ea909c560c054225b` |
| iPad Pro 11-inch (M5) | iOS 26.3 | Passed 8/8 | `c0774dd57c23d53ca5a3297d86e66cd48eccb08730b37e3357c9467a2573194c` |
| iPhone Duo            | iOS 27.3 | Passed 8/8 | `93696579d4c5bb0f1155dcf2c0d9dacc3c5e93ab55ceb13e42f2696de18fd512` |
| Android Medium Phone  | API 36   | Passed 8/8 | `f3f7f0f73d1e79484729f880fbb2bbb1a0fcd91138a1c5357629bad86aef081d` |

The test opens empty Notes and adds `Desk` in Todos. A live Contract edit changes the heading to `Review tasks`. A shared TypeScript edit changes the new task to `Team Desk`. After adding `Note One` in Notes, the test reopens empty Todos, checks `Reminders` and `0 left`, then returns to empty Notes. Each successful run keeps one process and session across seven updates and rejects eight invalid requests, including replay. On Apple platforms, XCTest also confirms the original task survives a request with the wrong key and the eight invalid requests.

The Apple workers and developer Nx targets exited successfully. The mini confirmed all three shutdowns. XCTest observed app windows of 402 × 874 points on iPhone, 834 × 1210 on iPad and 381 × 678 on Duo. The first Duo run covered one window size. See the [subsequent fold test](#fold-and-reconnect-results) for hinge measurements and the layout finding. The mini retained the build receipt and all 27 XCTest result bundles privately. `xcresulttool` independently confirmed nine passes per target, including the extra preservation test, with zero failures or skips.

The first Android attempt stopped after four missing accessibility reads during text entry. It produced no pass report. A fresh read-only `Medium_Phone_API_36.1` instance completed the entire sequence with the same APK and test scripts. Both workers exited successfully. The final Android report contains `shutdown: true` after the emulator exited and its serial disappeared from ADB. The cause of the initial missing tree remains unconfirmed.

**Live preview passed on all four targets.** The 32 observations cover Todos, Notes and the registered Reminders project. The three temporary Apple simulators were removed after shutdown. The original simulators remained in place. Keep the JSON reports and receipts outside Git. This check covers authenticated lab pairing and preview switching. QR onboarding, standalone persistence and physical devices have separate checks.

### Fold and reconnect results

On 30 December 2026, the mini ran the original Native Go binaries from `7efd64ed` with the [fold and reconnect checks](./exact/native-go.md#fold-and-reconnect-checks) from `7f84813d`. Each target recorded eight UI observations, seven distinct updates and one retry of observation 2 in a single process and session. The lab bridge dropped the reply after compiling generation 3. The client reauthenticated, recovered the same response and displayed `Team Desk` before switching through Notes, Todos, Reminders and Notes.

| Target                         | Decoded generation 3 | Private report SHA-256                                             |
| ------------------------------ | -------------------- | ------------------------------------------------------------------ |
| iPhone Duo on iOS 27.3         | 48,506 bytes         | `8676be4cc6384b30d6d8ce765b09428440704f6ea0ac9a8b92448a4a15e8e870` |
| Android Medium Phone on API 36 | 46,455 bytes         | `eb4fb465513fc1b32dd641c4c9b969f7ad85a41bf2d3633e7de8c00dfb748d3b` |

Both workers exited successfully. The mini confirmed the Duo shutdown, and the Android report recorded `shutdown: true` after the read-only emulator disappeared from ADB.

**Duo state continuity passed.** The measured hinge sequence was 0° → 130° → 180° → 0°. At each stop XCTest found `Desk` and `1 item left` in the app window. The original process stayed active. All 13 XCTest bundles passed independent inspection with zero skips, including four preservation checks.

**Full-width Duo layout passed on the private Xcode 27.3 build.** The [measurements and report digests](./exact/native-go-ios.md#duo-full-width-result-on-30-december-2026) cover the same four stops on the mini. The window expanded from 466 × 678 to 951 × 669 points at both open angles and returned to 466 × 678. Exact filled the UIKit safe width of 382 → 867 → 867 → 382 points. The task and count survived each transition.

Use the Xcode 27 build for adaptive layout acceptance. The earlier hosted SDK 26.5 binary reported 381 × 678 → 222 × 125 → 222 × 125 → 381 × 678 on the same runtime. Its continuity pass still stands. The [standalone app results](./exact/mobile-lab.md#apple-simulator-preflight) cover separate binaries.

The unchanged limit is 49,152 decoded bytes. In local compiler tests, a 1,060-entry variant generated 52,398 bytes on iOS and 50,347 bytes on Android. The packet builder rejected both before delivery. The live test covers a lost reply within a running session. It excludes relaunch, prolonged outages and performance qualification.

### Initial design system review on 31 December 2026

The [private control library and catalog](./controls.md) were committed locally in `d9ecb684`, `820f749c` and `f18da010`. This review covers the two pilot apps and the existing simulator hosts. The apps still own their reducers, storage, sign-in, routing and text. The Exact 2 rollback export is unchanged.

| Local check    | Result                                                                                                                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared catalog | 17 components. Three scenarios each on four engines, three Chromium scenarios and two AppKit probes passed.                                                                                                                                                                                 |
| Accessibility  | Keyboard order, focus return, accessible names, selection, date entry, live count, 320 px Arabic layout, 24 px root text, reduced motion and five foreground pairs in both appearances passed. Automated axe scans found no violations in light, dark, compact RTL and confirmation states. |
| React          | 28 browser cases per product passed. The production React packages and local CSS did not change.                                                                                                                                                                                            |
| Exact 3 apps   | Todos, connected Todos and Notes passed web and macOS, including rename, account isolation, SQLite rollback, replay and note recovery.                                                                                                                                                      |
| Shared host    | 95 host tests and the single-window Mac preview passed. The release suite passed 198 cases. Both standalone mobile sources passed strict iOS and Android checks and their Contract scenarios.                                                                                               |

On `vezham-lab-mini` each run observed the initial Notes view and seven updates in one process. It added a task, changed the heading through Contract, changed the result through TypeScript, created a note, reopened fresh Todos, selected Reminders and returned to fresh Notes. Each run verified the refusal cases and recovered the deliberately dropped reply on the first retry.

| Target                | Host                              | Observed                                                 | Largest decoded packet |
| --------------------- | --------------------------------- | -------------------------------------------------------- | ---------------------- |
| iPhone 17 Pro         | iOS 26.3, GitHub 52736022185      | 9 passing XCTest results                                 | 48,990 bytes           |
| iPad Pro 11-inch (M5) | iOS 26.3, GitHub 52736022185      | 9 passing XCTest results                                 | 48,990 bytes           |
| iPhone Duo            | iOS 27.3, private Xcode 27.3 host | 13 passing XCTest results, including four fold positions | 48,990 bytes           |
| Android               | API 36.1, GitHub 52736029201      | Accessibility tree, seven updates and shutdown verified  | 46,827 bytes           |

Duo kept Desk through 0°, 130°, 180° and 0°. The window measured 466 × 678 → 951 × 669 → 951 × 669 → 466 × 678 points. With an 84-point right inset, Exact reported 382 → 867 → 867 → 382 points of usable width. The width check compares UIKit with the active display, accounts for safe areas and checks the Exact viewport. The synthetic stress fixture uses shorter labels to retain the final lookup across all 950 entries within the unchanged 49,152-byte limit. The catalog name fix preserved all 15 mobile artifacts compared for Todos, Notes and the stress case.

The lab mini retains the 31 passing XCTest result bundles and four Duo display captures under `~/Library/Application Support/Vezham-Native-Controls-f18da010-XCTest`. The three temporary Apple simulators and the pairing material were removed. The Android worker closed its read-only emulator.

The [host build records](#simulator-builds-and-observations) identify the installed simulator kits. The current source arrived over the paired link. Keep the local reports private and compare their SHA-256 digests before reuse.

| Report         | SHA-256                                                            |
| -------------- | ------------------------------------------------------------------ |
| `iphone.json`  | `1daaa8b586501725f8ced714a6565e8eed65cdbd6bd27a990e00ade4c9a5c2cc` |
| `ipad.json`    | `3f9a73e9bf3e8f0086e26d1ef4489baefd050953dd1a3a6953e33e79575631ad` |
| `duo.json`     | `670cc40a0db83370851e9c55dbb969f1f1229d794f1739f67e37ef0eb845f6cd` |
| `android.json` | `94cbe5e3f4b4bf243fdd67af76bb575f03a9553b001d9074eeda9a0dbd01aba4` |

VoiceOver and TalkBack listening tests, physical device coverage, the OS upgrade comparison, a real tenant, release distribution and performance qualification remain separate release checks.
