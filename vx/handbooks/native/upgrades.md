# Exact 3 upgrade review

## v1.1 engine upgrade

The [v1.2 development lock](./playground.md#development-lock) retains this engine and host protocol. The results below describe the original upgrade.

The original review branch was [`upgrade/exact3-2027-01`](https://github.com/vezham-labs/vx-fe-exact/tree/upgrade/exact3-2027-01). Its [engine pin](https://github.com/expo/exact/commit/55ff8f57f04f6047f1d2c2ddbf90c2621808eca9) advances from `c4ad1946` to `55ff8f57`. Keep protocol 3, the registered application IDs and the existing Vx Native CLI. The engine SHA remains mandatory even when the protocol matches. Use the new pin on `timeline`. The [v1.0 acceptance](./qualification.md#internal-approval) still applies to the original clients and recovery kits.

### Merge review

Use one reviewed `timeline` commit for each new pair of Native Go kits. The public Android jobs require a manual dispatch and check the workflow identity and revision. The manual Xcode Cloud job checks the same revision on `timeline` and rejects mixed preview, recovery and device modes. Refresh the Apple workflow’s reviewed SHA for each new build. The [Nx launchers](./exact/defaults.md#mobile-builds) print the required Apple settings and leave a manual start pending. Only Android submits a GitHub build. QA exercises both routes. Historical receipts stay tied to the original build revision.

The merge review covers the SDK pin, registered apps, preview isolation, platform overlays, build inputs, Android permissions, Apple privacy declarations, web recovery and the two provider receipts. The final fixes change which CI jobs may run and require both previous clients in the CRM restore test. They leave the hosts, product sources, protocol and identifiers at the [tested build revision](https://github.com/vezham-labs/vx-fe-exact/commit/97ff1224108621d9c2352f396aab6e94382b6a36). Use the [live results](#live-previews-on-the-lab-mac) only for that build.

Before promotion, the local review passed 73 host tests and 225 release tests, all three web suites, the launcher checks and the SDK overlay check. The original kit receipts matched again. CRM retained a saved note and an unsent draft through both rollbacks. Supplying just the temporary client without the v1.0 SDK failed the recovery check as intended.

For a future engine update, make an isolated branch and check the new SDK before changing the main pin. Review any branch-specific provider access separately and remove temporary exceptions before merging. Keep the existing release available until replacement clients have passed their own installation, data recovery and acceptance checks.

## v1.0.1 compatibility checks

For the original comparison we started from [the approved v1.0 checkout](https://github.com/vezham-labs/vx-fe-exact/commit/15de1a104fc2e2b8d3c414e1759a065c4f4e93c7) and kept the [approval record](./v1.0-internal.json) and RC.6 lock unchanged. The first check covers the historical approval, its 24 distinct recovery digests and its framework lock. The second exercises the three Native Go source edits against an independent checkout. It reads committed files, applies the transforms in a disposable directory and never builds the candidate.

```sh
pnpm nx run native-go:test-host --skipNxCache
EXACT3="$candidate_checkout" VX_CANDIDATE="$reviewed_exact_sha" \
  pnpm nx run native-go:check-upgrade --skipNxCache
```

Use a full 40-character revision. Without `VX_CANDIDATE` the check requires the workspace pin. Run it before installing or building an SDK. A passing source check does not prove the host starts or retains work. Compare installed behavior and recovery under the new engine before approving a replacement. Performance tuning and distribution remain deferred.

## Host and packaging changes

- **Mac.** Bind each development source table to the decoded plan. Load locations from the active session. Refuse a corrupt table or a table from another Contract while preserving the current task.
- **iPhone and iPad.** The simulator overlay supplies the current preview's source table, plan and bytecode. The [Xcode Cloud procedure](./exact/native-go-ios.md#xcode-cloud-upgrade-kit) builds the host and XCTest observer without device distribution.
- **Android.** Update both plan readers and the shared app selection. The compiler must report zero direct application calls and zero module streams for an isolated preview.
- **Offline CRM.** Use Exact's [offline build](./exact/android-compare.md) for `app.vezham.crm`. Check the pinned builder and the final manifest independently. Reject network permissions. Keep the connected CRM lab outside this proof.

## Verification procedure

Use [the development checkout](./exact/migration.md#run-the-local-pilot) and the pins from this branch. Set up the [local Go fixture and Kotlin libraries](./exact/android-providers.md) before provider tests. Run on a clean revision.

```sh
pnpm nx run-many -p native-go -t doctor inventory test-host test-launchers check-upgrade --skipNxCache
pnpm nx run @vx:test:release --skipNxCache
pnpm nx run native-go:test-mac --skipNxCache
pnpm nx run-many -p todos-native notes-native crm-native -t test-web --skipNxCache
# Set CRM_RESTORE_EXACT3 to the approved v1.0 SDK before this check.
pnpm nx run crm-native:test-restore-web --skipNxCache
VX_LAB_REGISTERED=crm VX_LAB_TITLE="Vezham CRM" pnpm nx run-many -p native-go -t check-ios check-android --parallel=2 --skipNxCache
pnpm nx run @vx:test:exact3-apple-providers --skipNxCache
pnpm nx run @vx:test:exact3-providers --skipNxCache
VX_STABLE_COHORT=1 pnpm nx run @vx:check-exact3-ios-archive --skipNxCache
VX_STABLE_COHORT=1 pnpm nx run @vx:check-exact3-android-release --skipNxCache
```

Require [paired lab receipts](./exact/native-go.md#verify-another-project-on-mobile) from one revision. Check iPhone 17 Pro, iPad Pro, Duo with fold measurements and Android in distinct sessions. Record build results separately from live observations. The CRM preview checks registration and its heading. The standalone app owns persistent draft tests.

## Verification on 1 January 2027

[GitHub QA](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53133005004) passed on [`791733da`](https://github.com/vezham-labs/vx-fe-exact/commit/791733daecea1a93c8056886f51ebe0edadd4cb3). An earlier QA run identified a cycle between Native Go and the release tooling. Both now use the shared Xcode context reader. Local checks passed for all 72 host tests and 224 release tests. The registered CRM source checks passed seven Android loopback updates and 14 accepted and 119 rejected Swift payloads.

The [Android comparison](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53130778392) used an earlier branch revision `d657f601`. Two runners independently compiled each product with the release profile. The local verifier matched both archive digests, six individual report hashes and the three normalized build records against the job logs.

| Android app | Build record SHA-256                                               |
| ----------- | ------------------------------------------------------------------ |
| Todos       | `527ea0f2251cc0ba8ca2909a8ea86b90bd9bb4599c459bf941a3d93e43b884bb` |
| Notes       | `8b209e06808464ac6fa1d73a6c6f532e7ed7a5fc5cdc246edf3f6b98f071cf11` |
| Offline CRM | `0bec4c8762631fc398e53146bbb18558ce8054fa4c3086b7ef4d8281f6ffee57` |

Swift and Kotlin providers passed SQLite rollback, workspace isolation and revocation against the loopback Go service. All three products passed their local browser tests. The [CRM restore test](./crm.md#offline-drafts) caught a different historical site digest when compiled with the candidate. Rebuilding both earlier clients with the original v1.0 SDK reproduced the two [approved hashes](./v1.0-internal.json). The candidate site `969af93b7a43c83c6f841df100754ce3ce317de1e66b2ff8cb14026134939684` recovered both saved and unsent notes after visiting each earlier version.

## Verified v1.1 upgrade candidate

The [follow-up QA run](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53136124268) passed on `dda23aad`. The [final QA run](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53138701616) passed on [`97ff1224`](https://github.com/vezham-labs/vx-fe-exact/commit/97ff1224108621d9c2352f396aab6e94382b6a36). The final local run passed 73 host tests and 225 release tests. Todos, Notes, CRM and Reminders passed the four Nx checks for native, iOS, Android and web. Todos, Notes and offline CRM passed the Android release and iOS archive preflights. The iOS checks now compare the generated privacy declarations for each profile, including CRM's storage access.

Xcode Cloud build **20** passed both actions on `791733da`. Build 19 exposed a missing per-session source table on Mac. Build 20 verified the corrected Mac template and exported the arm64 simulator host and XCTest observer with Xcode 27.3 (`27C47`) and the 27.3 SDK. The local AppKit test applied six changes in one window, refused ten invalid requests and kept the previous preview after a deliberate compilation error.

The first [Android kit](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53133001783) passed packaging but failed at startup. Three accessibility reads showed New note disabled and the Notes count missing. The development runtime had queued the TypeScript call while waiting for a compiled library. The [preview fix](./exact/native-go-android.md#typescript-preview-startup) aligns the Rust and Kotlin build conditions. All four combinations of development mode and library presence were checked. Only the TypeScript-only development case changed.

Xcode Cloud build **21** and the [replacement Android kit](https://github.com/vezham-labs/vx-fe-exact/actions/runs/53138697568) used `97ff1224`. Both Apple actions passed. The Android host library changed, while the initial Notes plan and bytecode stayed identical. `native-go:check-lab-kits` matched both provider receipts to the new revision. The simulator app files matched build 20. The XCTest observer differed, so each Apple test ran again. The following results refer to build 21 and its matching Android kit.

### Live previews on the lab Mac

Each target opened Notes, loaded Todos, accepted a Contract edit and a shared TypeScript edit, switched to Notes and back to Todos, showed the registered CRM heading and returned to Notes. Each target stayed in one app process. Each rejected eight invalid updates including a replay. The bridge deliberately dropped the compiled TypeScript reply. Each target recovered its cached update in one retry. The Android runner confirmed that saving Note One changed the count to `1 note`.

| Target                | Runtime     | TypeScript update in bytes | Observation report SHA-256                                         |
| --------------------- | ----------- | -------------------------: | ------------------------------------------------------------------ |
| iPhone 17 Pro         | iOS 26.3    |                      48854 | `c4970f33b9f14f6eb5343bcad2f82cae9a85eb60750605c6e6e302cf76fd6f47` |
| iPad Pro 11-inch (M5) | iPadOS 26.3 |                      48854 | `6e31f0fa1986a3345e255880373ac983cb8807617ff5b3aa6a8342bf35182f3f` |
| iPhone Duo            | iOS 27.3    |                      48854 | `cac13a7ffcfa0466639b38d0954a224954e1c2078ab7c8e9b5b81aa62641c721` |
| Android Medium Phone  | API 36      |                      46699 | `7e26ec7e3a2cdefd5f12f8fd9142aeecda48a44e253995daa434e5f58a8e046d` |

All 31 XCTest results passed with zero skips. The private copies include nine results each for iPhone and iPad and 13 for Duo. All four saved PNGs matched their reported SHA-256 digests.

The Duo retained its task at 0°, 130°, 180° and back at 0°. Its measured window widths were 466, 951, 951 and 466 points. The content reached both safe edges. The four runs covered 32 observations and 28 live updates. All dedicated simulator and emulator sessions shut down after verification.

### Evidence and scope

The local `upgrade-verified.zip` archive includes the provider receipts, Android comparison records, local check summary and four final observation reports. The `initial/` folder preserves the earlier Apple reports and first pair of kit receipts. The lab Mac retains the XCTest bundles and fold captures separately. Keep the archive private. Verify its SHA-256 against `acd6552522896b98c13505def79d1da7d67090a57d72e34a098ab266e7c09cb3` and `paired.json` against `409ed36d44ca17ed0ce0d1a92a1a3f0062ce2492bd378e041672b446e5ccecd8` before relying on the reports.

The lab results cover the internal Native Go builds at `97ff1224`. The mobile CRM check covers its registered heading. Draft recovery ran in the browser. Standalone mobile installation and rollback, physical devices, distribution and performance remain outside this review. The [v1.0 decision](./qualification.md#internal-approval) and recovery artifacts remain in force.

## Recover v1.0

Use a separate worktree at the [approved frontend commit](https://github.com/vezham-labs/vx-fe-exact/commit/15de1a104fc2e2b8d3c414e1759a065c4f4e93c7). The development branch uses the newer engine. From a full frontend clone, choose an unused path for the worktree and point `v10_sdk` at the separate v1.0 Exact checkout.

```sh
git worktree add --detach ../vx-fe-exact-v1.0 15de1a104fc2e2b8d3c414e1759a065c4f4e93c7
cd ../vx-fe-exact-v1.0
export EXACT3="$(cd "${v10_sdk:?Set the v1.0 Exact checkout}" && pwd)"
test "$(git -C "$EXACT3" rev-parse HEAD)" = c4ad19469dad4a860ec2389223e894a86c683187 || exit 1
unset VX_NATIVE_GO_CACHE EXACT_TS_TOOLS_DIR
pnpm install --frozen-lockfile
pnpm nx run native-go:setup-cli
pnpm nx run native-go:doctor --skipNxCache
pnpm nx run native-go:inventory --skipNxCache
```

Use the original SDK’s tool directory and the [approved recovery kits](./qualification.md#internal-approval). Check their recorded digests before use. Save Notes before switching and pause CRM edits until the durable client is restored. Leave the v1.1 worktree, v1.0 approval and archived kits intact. Performance work remains deferred.
