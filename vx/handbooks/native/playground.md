# Vezham Native v1.2

Two workstreams share the [v1.1 engine and host](./upgrades.md). Keep the [v1.0 acceptance record](./qualification.md) and its recovery kits available. Performance, production rollout, physical devices and the ExactBot experiment are outside this work.

## Development lock

**2 January 2027.** Use v1.2 for internal development and design review. The [lock record](./v1.2-development.json) pins the reviewed source commit, its Git tree, the engine, both generators and the tested inputs. The review covered all 25 commits in `23dc41aa..6c9a6971` and three fixes through `b03406a6`. The updated lock through `c2779a92` includes follow-up checks for Mac archive extraction, browser recovery, Apple keyboard dismissal and Android selection. The app sources and both preview packets are unchanged. The [v1.0 approval](./v1.0-internal.json) still governs Todos, Notes and offline CRM. No new product, distribution channel or production identity is approved. Performance remains deferred.

- Generate every web app with `@vx-cli/react:app`, use the Vezham React packages and keep CSS local. The Exact browser preview is a Contract test surface.
- Share the examples and save rules through `@vx/playground`. Each view owns its draft. Changing just the due date or the pin enables **Account → Clear draft**. Clearing restores the original date and removes the pin. The title limit no longer affects the native layout width.
- Keep the React site for [Mac review](./mac-review.md) on loopback. Exclude hidden paths, symlinks and source maps from the snapshot. Expiry closes active transfers.
- Keep the [Go build verifier](../../tools/release/recovery-binaries.mjs) in release tooling. Both CRM and the browser recovery rehearsal call it. This keeps the Nx project graph acyclic.

### Check the lock

Start from a full clone containing the lock record. Set `EXACT3` to the [development SDK](./exact/migration.md#run-the-local-pilot) and install the [pinned native generator](./exact/generator.md#generate-a-pair). Run the checks at the workspace root. The Git tree identifies the tested source before the handbook-only lock commit. Compare the digest printed by the Mac plan with `playground.macInputsSha256` in the record. This plan runs locally without connecting to the mini.

```sh
(
  set -e
  lock=./vx/handbooks/native/v1.2-development.json
  rev=$(node -p "require('$lock').frontend.commit")
  tree=$(node -p "require('$lock').frontend.tree")
  test "$(git rev-parse "$rev^{tree}")" = "$tree"
  git diff --exit-code "$rev" HEAD -- . ':(exclude)vx/handbooks/**'
  pnpm nx run native-go:doctor --skipNxCache
  pnpm nx run @vx/native-kit:review-mac --product=playground --plan --skipNxCache --output-style=static
  pnpm nx run @vx/native-kit:test-review-mac --skipNxCache
  pnpm nx run native-go:test-host --skipNxCache
  pnpm nx run native-go:test-launchers --skipNxCache
  pnpm nx run @vx:test:release --skipNxCache
)
```

### Verification on the locked source

| Area               | Results                                                                                                                                                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Project graph      | Native Go doctor passed with 11 workflows and eight Exact checkouts. Lint and type checks passed for the shared examples, React app and end-to-end tests.                                                                                              |
| React and Contract | Two unit tests and seven browser tests passed. The paired checks covered both views in English and Tamil at 1,040 and 375 pixels per pane, including draft reset and both sides of the 96-character limit.                                             |
| Native controls    | Three Contract cases passed on each of web, macOS, iOS and Android. The native browser preview passed eight automated accessibility scans. The paired review passed 20 more.                                                                           |
| AppKit             | The native Mac app cleared an untitled pinned draft before the next save. Contact selection, Tamil labels, retry, sign-out, draft retention and reset passed.                                                                                          |
| Mac review         | All 13 local review tests passed. The dry run selected React Playground and the expected native fixture. See [the earlier live tiling evidence](./mac-review.md) for Notes and Todos.                                                                  |
| Recovery           | All 18 current and previous source checks passed across macOS, iOS and Android. The browser rehearsals recovered Todos, Notes and CRM. The [local Go rehearsal](./service-recovery.md) and separate CRM service test retained one receipt after retry. |
| Framework          | All 74 host, eight launcher and 233 release tests passed.                                                                                                                                                                                              |
| Mobile Playground  | The Mac and mini produced identical packets for both platforms. All [16 phases and captures](#mobile-playground-results) passed on the locked inputs.                                                                                                  |

To qualify a new mobile revision, repeat the [lab checks](#repeat-the-mobile-checks) on that revision. Physical devices, production sign-in, distribution and hands-on screen reader testing are still outside this lock.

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

Run the paired browser checks with the verified [Go fixture](./service-recovery.md) in `VX_API_OUTPUT` and the approved SDK in `CRM_RESTORE_EXACT3`. Notes uses the TypeScript tools directory resolved by the pinned SDK for esbuild. The source check also needs the [pinned Android libraries](./exact/android-providers.md). Prepare them once in an external cache.

```sh
pnpm nx run @vx:test:recovery-web --skipNxCache
export VX_EXACT3_LIBS="$HOME/Library/Caches/vezham/exact3-libs"
pnpm nx run @vx:prepare:exact3-android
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

### Compare React and the AppKit app

```sh
pnpm nx run @vx/native-kit:review-mac --product=playground --output-style=stream
```

The [Mac review target](./mac-review.md) sends the staged Playground to the mini through Rex. It verifies the returned app and opens it alongside React Playground in Ark. Leave Nx running for the local web page. No local Exact checkout is needed for this path.

### Compare React and Native Playground

The [React Playground](../../../apps-internals/react-playground) is the web client. It was generated with `@vx-cli/react:app` in the internal category. It uses TanStack Start, `AppFrame` from `@vezham/react`, the workspace stylesheet and [local CSS](../../../apps-internals/react-playground/src/pages/home/playground.css).

Use the [web component conventions](../cli-template-baseline.md) when extending the examples. The page composes `@vezham/react-v3` tabs, fields, buttons, checkbox, confirmation dialog, search, table, cards and alerts. Feedback uses `Segment` from Vezham React Pro (`@vezham/react-pro-v3/segment` here). Keep layout and branding local. Add a custom control only if the shared packages lack the required behavior.

The Native Playground is a Contract fixture. Its browser renderer is a way to inspect native behavior alongside React. It has no web deployment target.

```sh
pnpm nx run react-playground:dev
```

For a comparison, first follow the [Exact 3 setup](./exact/migration.md#run-the-local-pilot). The review target builds both clients and serves a snapshot on loopback. Open [the paired review](http://127.0.0.1:8099/review) for two independent panes. Use the header links for full-size views. Restart the target after source edits. Stop it with Ctrl+C.

```sh
pnpm nx run react-playground:review
```

Both panes use the same [TypeScript examples](../../../packages/vx/playground/src/index.ts) and [save function](../../../packages/vx/playground/src/save.ts) from private `@vx/playground`. The [staging adapter](../../../packages/vx/native/exact3/playground/inputs.mjs) prepares fixtures and the mutation for the Contract compiler and Native Go. Change the shared source once. The React controls handle keyboard navigation and focus. As in Todos, wait for TanStack hydration before accepting input so the initial render cannot overwrite an early edit. Contract owns native presentation and event handling. Keep independent, temporary sessions so trying an example in one pane cannot change the other.

- **Form** rejects blank and overlong names. Save a task with repeated spaces, a date and a pin, then cancel and confirm clearing it.
- **People** filters and sorts three synthetic contacts. Select Maya, switch languages and resize.
- **States** shows loading, empty, failure and success. Retry an error and try creating a task from the empty state.
- **Account** simulates going offline and signing out. Return to Form to check the draft. Try changing only the date or the pin, then use **Clear draft** in Account. Reload to clear temporary data.

```sh
pnpm nx run-many -t lint typecheck test -p @vx/playground react-playground react-playground-e2e
pnpm nx run react-playground-e2e:e2e --skipNxCache
pnpm nx run react-playground:test-pair --skipNxCache
```

The paired test uses an ephemeral port and writes captures under `apps-internals/react-playground/test-output/review/`. It exercises both builds at 1,040 and 375 pixels per pane in Chromium, including English, Tamil, separate drafts and automated accessibility checks. Browser evidence and AppKit evidence are separate from the earlier simulator runs.

### Use the Native Playground on its own

Open `dist/native-playground/index.html` after running the preview target. No server, account or product registration is required. Reload to clear the examples. Use the Form to validate, pin and save a task. Sort People and select a row. Use States to recover from an error. Switch Account offline, change the language and return to the Form to check that the task survived. Reset clears the example.

```sh
pnpm nx run @vx/native:preview-playground
pnpm nx run @vx/native:test-playground --skipNxCache
pnpm nx run native-go:test-playground-mac --skipNxCache
```

The shared [Contract patterns](../../../packages/vx/native/exact3/patterns.contract) are `ExampleTab`, `SegmentOption`, `StatusChip`, `FieldLabel` and `FeedbackPanel`. The caller supplies labels, selection and actions. Keep product state, translation and data access outside these controls. The Playground is a test fixture with no separate app identity. It does not replace the component catalog.

### Repeat the mobile checks

Use the [isolated interaction procedure](./crm.md#repeat-the-interaction-checks) with these changes.

1. Use a separate shell for staging and verification. Keep the directory for the final comparison. Close the shell before running general host tests so they use the default project registry.

   ```sh
   export VX_LAB_REGISTERED=playground VX_LAB_TITLE='Native Playground'
   export VX_INTERACTION_DIR="$(mktemp -d)"
   pnpm nx run native-go:prepare-playground --skipNxCache
   ```

2. Compare the transferred archive checksum. On the lab Mac, repeat the export for the name and title, set `VX_LAB_ADDRESS=127.0.0.1` and `VX_LAB_PORT=49341`, and use `playground-derived` as the observer build directory. For Xcode Cloud kits set `VX_XCODE_BUILD_ID` and `VX_REVIEWED_COMMIT` from the trusted build. Keep both full-width and fold checks enabled on Duo. Run the matching Apple or Android runner with `--interactions` only when the lab is idle.
3. Transfer each successful report and its four screenshots. Under `VX_INTERACTION_REPORTS` use `<family>.json` for the report and `<family>-<phase>.png` for each of `editor`, `people`, `feedback` and `returned`. Keep failures separately. On the original Mac, export the three trusted receipt hashes as `VX_IOS_RECEIPT_SHA256`, `VX_DUO_RECEIPT_SHA256` and `VX_ANDROID_RECEIPT_SHA256`. With the original directory and title still selected, run `pnpm nx run native-go:verify-playground --skipNxCache`. A pass requires the recorded interactions, matching screenshots and a fresh Notes preview in the same process.

### Earlier local results

The Contract checks passed on all four compiler targets. Chromium passed the light and dark examples at 1024 and 375 pixels, keyboard and resize checks and eight automated accessibility scans. The macOS AppKit host passed editing, selection, Tamil labels, retry, workspace state, draft retention and reset. Automated accessibility results leave hands-on screen reader review open.

### Mobile Playground results

On 2 January 2027 we verified the locked Playground on `vezham-lab-mini` through Rex. We regenerated the two packet files with the pinned Exact compiler and checked their hashes against the development lock. The retained Native Go host at `97ff1224` came from Xcode Cloud build 21 and GitHub Actions run `53138697568`, attempt 1. The mini rebuilt the Playground XCTest observer with Xcode 27.3. This run exercised the Playground and a fresh Notes preview in Native Go. The standalone recovery runs above remain tied to their earlier revision.

| Dedicated target                 | Layout                                                               | Result |
| -------------------------------- | -------------------------------------------------------------------- | ------ |
| iPhone 17 Pro, iOS 26.3          | 402 × 874 points, compact tabs                                       | 4/4    |
| iPad Pro 11-inch M5, iPadOS 26.3 | 834 × 1210 points, side navigation                                   | 4/4    |
| Duo, iOS 27.3                    | 466 × 678 at 0°, 951 × 669 at 130° and 180°, 466 × 678 after closing | 4/4    |
| Medium Phone, Android API 36.1   | 1080 × 2400 pixels, compact tabs, arm64 emulator                     | 4/4    |

The uncached verifier matched the trusted host receipts, staged packets, phase reports, 16 screenshots and the return to a fresh Notes preview in each host process. The Duo used the available width at every angle and kept the task while the controls moved between compact and split layouts.

On each target we saved a pinned task, reversed the directory sort, selected Maya Ravi and retried a failed save. We went offline and switched to Tamil and back to English. We verified the draft survived navigation, reset the editor and switched to Notes. The [lock record](./v1.2-development.json) contains the packet, host receipt, observer and final report hashes for both platforms. Each report identifies its four screenshots. Keep captures and raw reports private.

#### Notes on reruns

Only the final complete runs count toward the table.

- On the closed Duo, sending the title and newline together left Save behind the keyboard twice. The observer now finishes text entry separately, taps Done or Return when available and waits for the keyboard to disappear before tapping Save.
- An earlier iPad attempt timed out after tapping People. A complete repeat passed before the observer change. All three Apple targets then passed with the rebuilt observer.
- On Android, the first run saved an unpinned task. A second instance returned no app accessibility tree before the first tap. The passing run verified a stable checkbox position, tapped once, confirmed the checked state and then saved.

The 1 January run used the same host with Playground sources through `7a274cd5`. Its evidence remains separate under `earlierMobileEvidence`.
