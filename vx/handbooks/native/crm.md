# CRM component pilot · v0.9.8

Use CRM to try the shared controls in a larger directory before adopting them in another product. All contact names, companies, roles and competing revisions are synthetic. Use test notes only.

## Run it

Run these from the workspace root with the [pinned Exact 3 checkout](./exact/migration.md). The CRM projects are already generated and registered.

| Task                                                       | Nx target                                                                  |
| ---------------------------------------------------------- | -------------------------------------------------------------------------- |
| Develop the React app on port 3008                         | `pnpm nx run crm:dev`                                                      |
| Preview Contract with Native Go for Mac                    | `pnpm nx run crm-native:dev`                                               |
| Build and open the standalone Mac app                      | `pnpm nx run crm-native:mac`                                               |
| Test the shared rules                                      | `pnpm nx run @vx/crm:test`                                                 |
| Run the three Contract scenarios in the engine and browser | `pnpm nx run crm-native:test-web`                                          |
| Run the standalone AppKit script                           | `pnpm nx run crm-native:test-mac`                                          |
| Run the platform engine checks                             | `pnpm nx run-many -p crm-native -t test-ios test-android --parallel=1`     |
| Verify the React app                                       | `NODE_ENV=production V_IS_DEBUG=false pnpm nx run crm-e2e:e2e --retries=0` |

The browser target builds the React app before starting a private Vite preview on localhost port 8088. Run the build and preview with matching production settings so React loads the same JSX runtime for both. Playwright owns the server and closes it when the tests finish. Keep the production flags on that one command. For React unit tests, run `pnpm nx run crm:test` in the normal test environment so the test library can use React’s `act` helper.

Use the [paired lab procedure](./exact/native-go.md) with `VX_LAB_REGISTERED=crm` and `VX_LAB_TITLE='Vezham CRM'` on both sides. Run the dedicated simulators separately. Keep the exported private keys, kit receipts, live invitations and test bundles outside the repository.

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

React keeps edits for the browser tab in session storage. Native Go keeps them only in the current preview session. Changing a workspace clears unsaved form input. Changing the preview resets the native session. Device-level URL handling, native file sharing, OS locale selection, durable offline storage and reconciliation with a live service need separate checks before shipping these capabilities.

## Verification on 31 December 2026

| Surface                     | What passed                                                                                                                                                                                                                                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Generation and registration | Generated and registered CRM using `@vx-cli/native`. Five registration tests passed, including staging shared controls from a pending Nx manifest before it reaches disk.                                                                                                                                                   |
| Shared logic                | Six [product tests](../../../packages/vx/products/crm/__tests__/index.test.ts) passed. The three [Contract scenarios](../../../apps/crm-native/exact3/app.test.contract) passed in the web, macOS, iOS and Android engines.                                                                                                 |
| Browser                     | All three Exact browser scenarios passed after moving pagination above the rows. The separate React production preview passed 28 Playwright cases with retries disabled. Compact and wide screenshots had no horizontal overflow.                                                                                           |
| macOS                       | The standalone AppKit probe passed 12 steps, including saving, attaching and resolving a conflicting edit. After moving pagination, Native Go opened contacts 9 and 1, resolved the conflict, showed the viewer workspace without the editor’s note and retained the attachment after switching back and changing language. |
| Mobile lab                  | The iPhone 17 Pro and iPad Pro 11-inch (M5) on iOS 26.3, Duo on 27.3 and the Android emulator each accepted seven live revisions in one process. The sixth showed **Vezham CRM** and the seventh returned to Notes. All four recovered a dropped update.                                                                    |

The iPhone and iPad used the kit from [run 52736022185](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52736022185). Android used [run 52736029201](https://github.com/vezham-labs/vx-fe-exact/actions/runs/52736029201). The Duo used the lab’s Xcode 27 kit from `5b9b6e05`. These are host revisions. The lab loaded CRM from the local workspace. Its checks covered registration, rendering the heading and switching projects. Run the Contract scenarios separately for directory behavior.

The Duo host changed width from 466 to 951 points and back across 0°, 130°, 180° and 0° while showing Todos. CRM still needs its own fold interaction checks. No physical device, production account or real CRM service participated.
