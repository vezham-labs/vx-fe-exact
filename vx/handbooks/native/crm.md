# CRM component pilot · v0.9.8

For real Go synchronization, use the [connected CRM workflow in v0.9.9](./connected-crm.md). The component exercises below keep their synthetic data and local conflict controls.

Use CRM to try the shared controls in a larger directory before adopting them in another product. All contact names, companies, roles and competing revisions are synthetic. Use test notes only.

## Run it

Run these from the workspace root with the [pinned Exact 3 checkout](./exact/migration.md). The CRM projects are already generated and registered.

| Task                                                      | Nx target                                                                  |
| --------------------------------------------------------- | -------------------------------------------------------------------------- |
| Develop the React app on port 3008                        | `pnpm nx run crm:dev`                                                      |
| Preview Contract with Native Go for Mac                   | `pnpm nx run crm-native:dev`                                               |
| Build and open the standalone Mac app                     | `pnpm nx run crm-native:mac`                                               |
| Test the shared rules                                     | `pnpm nx run @vx/crm:test`                                                 |
| Run the four Contract scenarios in the engine and browser | `pnpm nx run crm-native:test-web`                                          |
| Run the standalone AppKit script                          | `pnpm nx run crm-native:test-mac`                                          |
| Run the platform engine checks                            | `pnpm nx run-many -p crm-native -t test-ios test-android --parallel=1`     |
| Verify the React app                                      | `NODE_ENV=production V_IS_DEBUG=false pnpm nx run crm-e2e:e2e --retries=0` |

The browser target builds the React app before starting a private Vite preview on localhost port 8088. Run the build and preview with matching production settings so React loads the same JSX runtime for both. Playwright owns the server and closes it when the tests finish. Keep the production flags on that one command. For React unit tests, run `pnpm nx run crm:test` in the normal test environment so the test library can use React’s `act` helper.

Use the [paired lab procedure](./exact/native-go.md) with `VX_LAB_REGISTERED=crm` and `VX_LAB_TITLE='Vezham CRM'` on both sides. Run the dedicated simulators separately. Keep the exported private keys, kit receipts, live invitations and test bundles outside the repository.

For device-level interaction checks, [prepare the test payload and verify the results](#repeat-the-interaction-checks) using the two CRM Nx targets.

## What to try

1. In **North**, try a company search for `Canopy`. With **Leads** selected, 667 contacts match. Clear the filter and search. Sort by descending ID and open contact 10000. Try the previous and next buttons.
2. Open Mira Rao, enter **Send quote**, select **Save offline**, then **Attach .txt**. Select **Test conflict**. Both the local and simulated remote note must be visible. Choose **Use remote**. Check the history and verify the text attachment still contains **Send quote**. Repeat with **Keep mine**.
3. Switch to **South**. The viewer can browse and cannot write. Contact 1 is Sam Lee. Return to **North** to recover the saved edit. Switch between English and Spanish. Resize the page until the list and detail become separate screens.
4. In React, try `/#/north/1` and reload during a conflict. Open `brief.txt` to download the saved snapshot. **Share or save** uses browser file sharing when supported and otherwise downloads the file. Invalid links leave the directory open.

## Reuse in the next product

- Generate with `pnpm nx g @vx-cli/native:app <product> --withWeb --no-interactive --dry-run`. Inspect and repeat without the dry run. Register with `@vx-cli/native:register` following the same review. Choose separate web ports. Run `pnpm nx sync` and inspect its project references.
- Put product rules in a private package under `packages/vx/products/<product>`. [CRM rules](../../../packages/vx/products/crm/src/index.ts) page through 10,000 synthetic contact IDs per workspace. They compute matching positions in the repeating fixture and materialize eight visible contacts. This tests page boundaries and filtering. It does not measure a production database or a 10,000-row native view.
- Declare `"@vx/native": "workspace:*"` in the native project. Both the generated-product runner and the registered preview stage the same [controls](./controls.md). The [Contract](../../../apps/crm-native/exact3/app.contract) owns layout, selected contact, form state and the preview snapshot. The [TypeScript adapter](../../../apps/crm-native/exact3/app.ts) delegates edits to the same rules as React. No product-specific host code or CI jobs are required.
- The [React screen](../../../apps/crm/src/pages/home/index.tsx) uses the Vezham app frame, React v3 buttons and local styling. The Exact browser run separately exercises the Contract. Both presentations use the same rules for role checks, paging, activity and conflict choices.

## Scope

The pilot uses an editor workspace and a viewer workspace. A role here exercises UI and rule behavior. Real membership and authorization still belong on the server. The simulated sync action never transmits a note. A text attachment is a snapshot of a note. The activity list shows the latest 12 actions for that contact.

React keeps edits for the browser tab in session storage. Native Go retains drafts during navigation within a preview and resets them on project change. Device-level links, native file sharing, automatic locale selection and reconciliation with a live service need separate checks.

## Offline drafts

[Standalone CRM](../../../apps/crm-native/vezham.json) uses `app.vezham.crm`. The [stager](../../tools/native-kit/exact3-stage.mjs) enables two Exact settings slots for this identity. They hold the saved contact snapshot and up to 16 unsent drafts of 240 characters each, keyed by workspace and contact. Save commits that contact’s note. Discard removes only its draft. A full list blocks another draft without evicting any existing one. A size check rejects an oversized snapshot and leaves the prior save and newer draft intact.

Use synthetic data on a private device or browser profile. Exact settings belong to that profile. Anyone using it can reopen the editor. The workspace switch demonstrates isolation in the UI and grants no server access. Keep the two slot names and types stable across upgrades. Treat a change to either as a migration.

Run the [browser recovery test](../../../apps/crm-native/lab/draft-restore.mjs) from a full clone with Chromium. On `timeline` set `EXACT3` to the [v1.1 SDK](./exact/migration.md#run-the-local-pilot) and `CRM_RESTORE_EXACT3` to the separate v1.0 checkout built at `c4ad19469dad4a860ec2389223e894a86c683187`. The test checks both original manifest digests before opening either historical site. For archived builds supply `CRM_STABLE_WEB` for the durable v1.0 client and `CRM_RESTORE_WEB` for the older client instead. Missing either archived site fails the check unless the original SDK can rebuild it.

```sh
pnpm nx run crm-native:test-restore-web --skipNxCache
```

The test reconstructs the previous client from `277d5f36`, checks the paths and SHA-256 of all seven inputs before compiling and verifies the file manifest before serving it on loopback. A shallow checkout should supply both archived sites. The old client cannot read drafts. Its temporary edits disappear after reopening. The new client must recover the original saved note and the newer draft after returning from the old one. The [native recovery runs](./qualification.md#same-id-mac-rehearsal) verified relaunch. Under the [v1.0 internal approval](./qualification.md#internal-approval), pause edits during rollback and restore the durable client before resuming work.

## Verification on 31 December 2026

| Surface                     | What passed                                                                                                                                                                                                                                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Generation and registration | Generated and registered CRM using `@vx-cli/native`. Five registration tests passed, including staging shared controls from a pending Nx manifest before it reaches disk.                                                                                                                                                   |
| Shared logic                | Six [product tests](../../../packages/vx/products/crm/__tests__/index.test.ts) passed. The three [Contract scenarios](../../../apps/crm-native/exact3/app.test.contract) passed in the web, macOS, iOS and Android engines.                                                                                                 |
| Browser                     | All three Exact browser scenarios passed after moving pagination above the rows. The separate React production preview passed 28 Playwright cases with retries disabled. Compact and wide screenshots had no horizontal overflow.                                                                                           |
| macOS                       | The standalone AppKit probe passed 12 steps, including saving, attaching and resolving a conflicting edit. After moving pagination, Native Go opened contacts 9 and 1, resolved the conflict, showed the viewer workspace without the editor’s note and retained the attachment after switching back and changing language. |
| Mobile lab                  | The iPhone 17 Pro and iPad Pro 11-inch (M5) on iOS 26.3, Duo on 27.3 and the Android emulator each accepted seven live revisions in one process. The sixth showed **Vezham CRM** and the seventh returned to Notes. All four recovered a dropped update.                                                                    |

The iPhone and iPad used the kit from [run 52736022185](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52736022185). Android used [run 52736029201](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52736029201). The Duo used the lab’s Xcode 27 kit from `5b9b6e05`. These are host revisions. The lab loaded CRM from the local workspace. Its checks covered registration, rendering the heading and switching projects. Run the Contract scenarios for directory rules and the interaction checks for actual taps and typing.

The Duo host changed width from 466 to 951 points and back across 0°, 130°, 180° and 0° while showing Todos. The separate [CRM interaction run](#crm-interaction-checks) below measured these transitions while editing a contact. No physical device, production account or real CRM service participated.

## CRM interaction checks

On 31 December 2026, the mini ran the [Apple XCTest observer](../../../apps/crm-native/lab/Observe.swift) and the [Android accessibility driver](../../../apps/crm-native/lab/android.mjs) against the locally compiled CRM Contract and TypeScript. Each device completed four phases and returned to Notes in the same Native Go process. The app used the 10,000-contact synthetic directory. The UI check is separate from the earlier live reload and reconnect run.

| Target                          | Layout                            | Result    |
| ------------------------------- | --------------------------------- | --------- |
| iPhone 17 Pro, iOS 26.3         | 402 × 874 pt, compact             | 4/4       |
| iPad Pro 11-inch (M5), iOS 26.3 | 834 × 1210 pt, split detail       | 4/4 twice |
| iPhone Duo, iOS 27.3            | Compact → split → split → compact | 4/4       |
| Android API 36.1                | 1080 × 2400 px, compact           | 4/4       |

| Phase     | CRM check on each target                                                                                                                                  | Duo hinge | Duo window   | Usable width |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------ | ------------ |
| Directory | Open contact 9, go back, sort and open 10000. Filter 3,334 leads to 667 Canopy matches. Switch workspaces, open North contact 1 and type **Send quote**.  | 0°        | 466 × 678 pt | 382 pt       |
| Conflict  | Keep the draft visible while unfolding, save offline, attach `brief.txt` and compare the local and competing notes.                                       | 130°      | 951 × 669 pt | 867 pt       |
| Resolved  | Choose **Use remote**, check the new note and keep the original text in the attachment.                                                                   | 180°      | 951 × 669 pt | 867 pt       |
| Returned  | Refold, check the South viewer cannot see North’s note or write, return to North, switch Spanish and English, then choose **Keep mine** for another edit. | 0°        | 466 × 678 pt | 382 pt       |

Duo used the full active panel at each measured stop. The 84-point right safe area accounts for the difference between window and usable width. Each screenshot came from the active display. Refolding restored the original geometry. This run covers one continuous editing session at these four stops in the simulator’s default orientation.

The first iPad attempt stayed on page one after **Next**. Both the unchanged repeat and a separate fresh iPad completed all phases. Android’s first attempt also saw page one. The Android driver now checks that the first page is present and the button bounds are stable, taps once and waits for the expected row before proceeding. The original missed inputs have no confirmed root cause. No change to CRM business rules or rendering was required.

The verifier checked four reports and 16 screenshots against the two preview files and the three host receipts. The mini retains the original 17 XCTest bundles, including the first failed iPad test, in its private CRM results directory. Server authorization, durable offline sync, system language changes, OS links, native attachment sharing and physical devices remain outside this check.

## Repeat the interaction checks

1. Use the bundled [Duo driver](./exact/native-go-ios.md#optional-duo-fold-check). Run from the workspace root with Exact 3 available.

   ```sh
   export VX_LAB_REGISTERED=crm VX_LAB_TITLE="Vezham CRM"
   export VX_INTERACTION_DIR="$(mktemp -d)"
   pnpm nx run crm-native:prepare-interactions
   ```

   This checks the Contract and stages two compiled previews per platform, the test tools and a dedicated XCTest observer. Privately transfer that directory, preserving its layout, and compare the archive checksum on both Macs. Keep the original for verification. Use the [iOS simulator kits](./exact/native-go-ios.md) and the [Android kit](./exact/native-go-android.md) separately. Compare each `build.json` SHA-256 with the previously trusted receipt before use.

2. On the mini, work from the transferred directory. Use a dedicated, shut-down simulator for each Apple target. Wait for other lab sessions to finish. Build the test observer once with the selected Xcode.

   ```sh
   export VX_LAB_REGISTERED=crm VX_LAB_TITLE="Vezham CRM"
   export VX_LAB_ADDRESS=127.0.0.1
   TOOLS=apps-internals/native-go/tools/exact3
   xcodebuild build-for-testing -scheme Observe \
     -project vx/tools/native/ios-draft/Observe.xcodeproj \
     -destination 'generic/platform=iOS Simulator' -configuration Release \
     -derivedDataPath "$PWD/crm-derived" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES
   ```

   The shared runner validates a private address. Loopback is sufficient because `--interactions` reads local packets and never opens the live bridge. Run the existing seven-update test separately for pairing and recovery.

3. Keep the common exports above. In a separate subshell per target, set `VX_KIT_DIR` to its verified kit. For Apple set `VX_LAB_FAMILY` to `iphone`, `ipad` or `duo`, `EXACT_SIM` to the dedicated simulator UDID and `VX_IOS_RECEIPT_SHA256` to that kit’s receipt. For Duo also use the [private Xcode 27 build](./exact/native-go-ios.md#private-xcode-27-comparison-on-the-mini) with its `VX_PRIVATE_IOS_COMMIT`, `VX_PRIVATE_IOS_INPUT`, `VX_LAB_FOLDS=1` and `VX_LAB_FULL_WIDTH=1`. Run `node "$TOOLS/ios-mini.mjs" --interactions`.

   For Android, put `adb` and `emulator` on PATH, set `VX_ANDROID_RECEIPT_SHA256` and run `node "$TOOLS/android-mini.mjs" --interactions`. The runner uses a read-only instance of `Medium_Phone_API_36.1` on port 5584. Verify shutdown after each target. If a phase fails, inspect its log and preserve that attempt separately.

4. For each successful run, copy `interactions.json` and the four PNGs from the reported work directory to one private folder on the developer Mac. Use `<family>.json` and `<family>-<phase>.png`, with phases `directory`, `conflict`, `resolved` and `returned`. Keep the original XCTest bundles on the mini. Set `VX_INTERACTION_REPORTS` to the folder and export `VX_IOS_RECEIPT_SHA256` for the shared iPhone/iPad kit, `VX_DUO_RECEIPT_SHA256` for Duo and `VX_ANDROID_RECEIPT_SHA256` for Android.

   ```sh
   pnpm nx run crm-native:verify-interactions
   ```

   The verifier checks the four reports against the original inputs, receipts, image hashes and dimensions. It also checks the Duo geometry and the final Notes generation and process. Review the captures for clipping. Keep test reports, images, builds and pairing files out of Git.
