# Vezham Native v1.2

Two workstreams share the [v1.1 engine and host](./upgrades.md). Keep the [v1.0 acceptance record](./qualification.md) and its recovery kits available. Performance, production rollout, physical devices and the ExactBot experiment are outside this work.

## v1.1.1 standalone qualification

Use the published frontend [23dc41aa](https://github.com/vezham-labs/vx-fe-exact/commit/23dc41aa7572263f380db124cbb9640a8ab1e754) and Exact 3 `55ff8f57`. Keep the three product identities and the connected CRM experiment separate. Verify network permissions, signed emulator APKs or simulator application identities and all six package digests per platform using [the recovery procedure](./native-recovery.md). Keep private build reports outside the source repository.

Record three launches in the same disposable profile per product and platform. Seed with the current client, install the previous client in place, then return to the current client. Check the preserved data on both replacements. Do not erase, uninstall, or reuse another session’s device.

| Product         | Required evidence                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Connected Todos | The pending operation keeps its ID through both replacements. Replay against a synthetic workspace produces one receipt.                  |
| Notes           | Save the entry before leaving. Recover its exact content and reject an incompatible future schema without modifying it.                   |
| Offline CRM     | Recover both a saved contact note and a newer unsent draft in the right workspace. Pause editing on a client that cannot preserve drafts. |

Use the [private Apple and Android kits](./native-recovery.md#build-and-collect) for installation checks. Check iPhone, iPad, Duo at 0°, 130°, 180° and closed again, then the Android emulator via Rex on the lab Mac. Log the revision of each result. Compiler checks, session previews, historical recovery, and current standalone installations are separate evidence.

### Results

The local browser runs on `23dc41aa` passed `test-web` for Todos, Notes and CRM. With `CRM_RESTORE_EXACT3` set to the approved v1.0 SDK, `crm-native:test-restore-web` passed both rollback paths. The approved app and the earlier `277d5f36` client each preserved the two current slots on return.

Run the paired browser checks with the verified [Go fixture](./service-recovery.md) in `VX_API_OUTPUT` and the approved SDK in `CRM_RESTORE_EXACT3`.

```sh
pnpm nx run @vx:test:recovery-web --skipNxCache
pnpm nx run @vx:check:recovery-sources --skipNxCache
```

The browser rehearsal passed. Todos recovered one pending edit after a lost reply. Two identical submissions produced one change. Notes recovered saved edits in both directions, excluded unsaved text and left an unsupported future database intact. The source check verified all 18 product, platform and client combinations. It cannot attest to an installation.

### Standalone results on 1 January 2027

Xcode Cloud build 22 on `23dc41aa` completed both actions. The provider logs, both archive digests, six entries per index, client inputs, platform identities and native modules matched. The two actions shared a build ID and had distinct action IDs. The kits contain the [previous client sources](./native-recovery.md) compiled with the current host. They exercise replacement across client versions. They cannot establish compatibility with an unmodified old runtime.

| Platform                         | Result | Observations                                                                                                                                                                                                                       |
| -------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web                              | Passed | Chromium browser recovery for all three products. CRM also returned from the approved v1.0 client.                                                                                                                                 |
| macOS                            | Passed | 16 launches and 81 steps using private copies. Todos passed the lost reply and replay case. Notes kept two edits in the same database. CRM recovered both slots, excluded the legacy edit and retained the discard after relaunch. |
| iPhone 17 Pro, iOS 26.3          | Passed | 10 launches, 11 checks. All three products survived both replacements. CRM discard survived reopen.                                                                                                                                |
| iPad Pro 11-inch M5, iPadOS 26.3 | Passed | 10 launches, 11 checks. Same six clients and observer as iPhone, separate simulator and storage.                                                                                                                                   |
| Duo, iOS 27.3                    | Passed | 10 launches, 14 checks. The same CRM process kept the draft at 0°, 130°, 180° and 0°. Widths were 466, 951, 951 and 466 points. Discard survived a separate launch.                                                                |
| Android arm64, API 36            | Passed | 9 launches, 9 checks. Both queued tasks synced, both notes reopened, and the restored contact retained its saved note and draft. Discard removed only the draft.                                                                   |

On the Apple simulators, the two pending Todos entries synced to revision 2 with an empty queue. Notes retained one entry from each client. CRM kept the newer draft separate from the saved note. The Mac trial checked replay after a lost response independently. Use [the mobile report verifier](./native-recovery.md#verify-a-mobile-trial) to check the launches against the original provider receipt.

The first private Android run exhausted the disposable runner's disk while compiling CRM. The follow-up workflow `38bd21d7` removes unused toolchains only on a GitHub-hosted Linux runner. The frontend and Exact pins, one disposable key and all six package checks are unchanged.

Private GitHub Actions run `53171221076`, attempt 1, passed. All APKs used the same disposable certificate. Installed APK digests matched the provider receipt. The emulator ran one app version at a time in the same read-only AVD session, with no uninstall between versions. Two earlier runs stopped at window focus and workspace selection. On a fresh emulator, wait for boot animation to finish, confirm the expected window and process on consecutive reads, then re-read control bounds before tapping. Preserve the original failure. Never repeat a write just because a read timed out.

The standalone mobile reports cover 39 launches and 45 checks across four targets. The iOS simulator receipts include a separate reopen after draft discard. Android verified the discard in the same launch. The Android and Apple proofs use a synthetic workspace and a local Go fixture. These results qualify the three client pairs for internal review only. They do not change the approved recovery baseline, promote a release or cover physical devices, production sign-in or distribution.

## Native Playground

Use the existing [native controls](./controls.md) in an internal, disposable component showcase. Include editing, validation, dates, selection, confirmation, lists, tables, status feedback and workspace controls. Use the host appearance, adapt to narrow and wide screens, and keep English and Tamil labels alongside the existing catalog's Arabic regression coverage. Test with synthetic records only.

[HeroUI Native dialogs](https://heroui.com/en/docs/native/components/dialog), [HeroUI Pro Segment](https://heroui.pro/docs/react/components/segment), [DataGrid](https://heroui.pro/docs/react/components/data-grid) and [EmptyState](https://heroui.pro/docs/react/components/empty-state) inform the interaction design. Keep control behavior in Contract and use the platform controls supplied by Exact. No Pro source, production identity, runtime grants or customer records belong in the showcase.

### Use the Playground

Open `dist/native-playground/index.html` after running the preview target. No server, account or product registration is required. Reload to clear the examples. Use the Form to validate, pin and save a task. Sort People and select a row. Use States to recover from an error. Switch Account offline, change the language and return to the Form to check that the task survived. Reset clears the example.

```sh
pnpm nx run @vx/native:preview-playground
pnpm nx run @vx/native:test-playground --skipNxCache
pnpm nx run native-go:test-playground-mac --skipNxCache
```

The shared [Contract patterns](../../../packages/vx/native/exact3/patterns.contract) are `ExampleTab`, `SegmentOption`, `StatusChip`, `FieldLabel` and `FeedbackPanel`. The caller supplies labels, selection and actions. Keep product state, translation and data access outside these controls. The Playground is a test fixture with no separate app identity. It does not replace the component catalog.

### Repeat the mobile checks

Use the [isolated interaction procedure](./crm.md#repeat-the-interaction-checks) with these changes.

1. Stage a new directory and preserve it for verification.

   ```sh
   export VX_LAB_REGISTERED=playground VX_LAB_TITLE='Native Playground'
   export VX_INTERACTION_DIR="$(mktemp -d)"
   pnpm nx run native-go:prepare-playground --skipNxCache
   ```

2. Compare the transferred archive checksum. On the lab Mac, repeat the export for the name and title, set `VX_LAB_ADDRESS=127.0.0.1` and `VX_LAB_PORT=49341`, and use `playground-derived` as the observer build directory. For Xcode Cloud kits set `VX_XCODE_BUILD_ID` and `VX_REVIEWED_COMMIT` from the trusted build. Keep both full-width and fold checks enabled on Duo. Run the matching Apple or Android runner with `--interactions` only when the lab is idle.
3. Transfer each successful report and its four screenshots. Under `VX_INTERACTION_REPORTS` use `<family>.json` for the report and `<family>-<phase>.png` for each of `editor`, `people`, `feedback` and `returned`. Keep failures separately. On the original Mac, export the three trusted receipt hashes as `VX_IOS_RECEIPT_SHA256`, `VX_DUO_RECEIPT_SHA256` and `VX_ANDROID_RECEIPT_SHA256`. With the original directory and title still selected, run `pnpm nx run native-go:verify-playground --skipNxCache`. A pass requires the recorded interactions, matching screenshots and a fresh Notes preview in the same process.

### Local results

The Contract checks passed on all four compiler targets. Chromium passed the light and dark examples at 1024 and 375 pixels, keyboard and resize checks and eight automated accessibility scans. The macOS AppKit host passed editing, selection, Tamil labels, retry, workspace state, draft retention and reset. Automated accessibility results leave hands-on screen reader review open.

### Mobile Playground results

On 1 January 2027 the lab used the published Native Go host at `97ff1224` with local Playground packets and the observer through `7a274cd5`. The host came from Xcode Cloud build 21 for Apple and GitHub Actions run `53138697568` for Android. The standalone recovery kits above are separate builds.

| Dedicated target                 | Layout                                                               | Result |
| -------------------------------- | -------------------------------------------------------------------- | ------ |
| iPhone 17 Pro, iOS 26.3          | 402 × 874 points, compact tabs                                       | 4/4    |
| iPad Pro 11-inch M5, iPadOS 26.3 | 834 × 1210 points, side navigation                                   | 4/4    |
| Duo, iOS 27.3                    | 466 × 678 at 0°, 951 × 669 at 130° and 180°, 466 × 678 after closing | 4/4    |
| Medium Phone, Android API 36.1   | Compact tabs, arm64 emulator                                         | 4/4    |

The uncached verifier matched the trusted host receipts, staged packets, phase reports, 16 screenshots and the return to a fresh Notes preview in each host process. The Duo used the available width at every angle and kept the task while the controls moved between compact and split layouts.

Early runs found a missed pin or field focus on Apple, a covered Save action on the closed Duo and transient Android focus and accessibility reads. The final tests pin before typing. The Apple observer targets the editable text field and sends Return to end single-line editing before Save. All three Apple targets passed with that observer. Android passed with the existing tree checks and no repeated taps. Failed attempts are excluded from the pass counts.
