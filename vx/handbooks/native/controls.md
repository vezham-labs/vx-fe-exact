# Vezham Native controls on Exact 3

Use the private [`@vx/native` package](../../../packages/vx/native/package.json) for shared Contract views. Start with [the catalog](../../../packages/vx/native/exact3/catalog/app.contract) and run `pnpm nx run @vx/native:test-catalog` from the workspace root. On an Apple silicon Mac, `pnpm nx run @vx/native:test-catalog-mac` also builds and probes a temporary AppKit catalog. Use the [Exact 3 toolchain](./exact/defaults.md) and the workspace Chromium installation. The catalog uses sample data and needs no account, network service or simulator. See the [v0.9.5 results](./stabilization.md#initial-design-system-review-on-31-december-2026) for the full product and lab checks.

For an interactive example, run `pnpm nx run @vx/native:preview-playground` and open `dist/native-playground/index.html`. The [Native Playground](./playground.md#use-the-playground) combines the same controls with a task editor, contact selection, error recovery, workspace actions and English and Tamil labels. Use its [interaction checks](./playground.md#repeat-the-mobile-checks) when changing the shared patterns.

## What belongs in a product

- [Todos](../../../apps/todos-native/exact3/app.contract) supplies task titles, counts, completion and rename actions. Its [connected view](../../../apps/todos-native/exact3/connected/app.contract) owns workspace switching, conflict resolution and sync decisions.
- [Notes](../../../apps/notes-native/exact3/app.contract) supplies the folder list, query, edit state, recovery actions and preview. The pinned and trash filters remain product choices.
- [CRM](./crm.md) supplies the contact directory, paging, localized labels, viewer restrictions and resolution of competing notes. Use the catalog to test one control and the pilot to test how the controls work together.
- Keep the reducer in `packages/vx/products/<product>`. Pass values, stable identifiers, localized names, pending flags and callbacks to the [controls](../../../packages/vx/native/exact3/index.contract). Use a unique accessible name for every repeated destructive action. Keep a visible button alongside swipe actions. A reversible move to Trash and permanent deletion have different confirmation needs.
- Keep the React app in its web project with local CSS and `@vezham/react`. The Exact browser target is a separate host. Changes to `@vezham/react-v3` and `@vezham/styles-v3` can ship independently. Three pilots give us a basis for reviewing the API. Publishing `@vezham/native` still needs an explicit release decision.

## Integrate another product

Declare `"@vx/native": "workspace:*"` in the native app. The [generated product runner](../../tools/native/exact3-product.mjs) stages the controls for you. [Native Go registration](../../../apps-internals/native-go/tools/exact3/projects.mjs) reads the same dependency for live previews. See [CRM](./crm.md) for an example. For a custom standalone build call [`stageNativeUI(dir, target)`](../../tools/native-kit/exact3-stage.mjs) before running Exact. It copies the package entry as `ui.contract`, the native fallback as `controls.contract` and the browser style file for web. Keep both native files in the receipt and include them in preview sources. Native Go uses [a separate, permission-free preview adapter](../../../apps-internals/native-go/tools/exact3/source.mjs). A product that reads from SQLite needs a preview adapter with test data.

```contract
use PrimaryAction, LiveCount from "./ui.contract"

component Submit(label: string, status: string, locked: bool, save: action()):
  view:
    row gap=12 align-items="center":
      LiveCount(identifier="status", label=status)
      PrimaryAction(identifier="save", label=label, disabled=locked, perform=save)
```

## Control guide

| Need                 | Start with                                                            | Check in the product                                                                                                                                                      |
| -------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page and groups      | Canvas, Screen, Surface, Toolbar, PageTitle, SectionTitle, Supporting | Keep a scrollable Collection inside a bounded frame. Let titles wrap and shrink.                                                                                          |
| Actions              | PrimaryAction, QuietAction, DangerAction                              | Keep the primary action disabled while invalid or pending. Pass a contextual name for destructive actions.                                                                |
| Entry and search     | Field, TextField, DateField, SearchField                              | Use Field on an input that needs its own submit action, focus target or shortcut. Keep the stored date separate from localized presentation.                              |
| Selection            | Selection, FilterAction                                               | iOS uses a pressed button. Other hosts use the native checkbox. A filter reports pressed state. Pass the next boolean to the product once.                                |
| Navigation and lists | ListEntry, Item, EmptyState                                           | Provide a row title, optional supporting detail and an open action. Let the accessible name include both lines. Keep the destination and navigation stack in the product. |
| Data                 | DetailTable                                                           | Give each row a unique label and both columns a heading. The catalog uses a compact summary below 620 points or at accessibility text sizes.                              |
| Confirmation         | ConfirmAction                                                         | Use one dialog per screen. Test Cancel, Escape and focus return.                                                                                                          |
| Feedback             | LiveCount, Notice, Problem                                            | Use a polite live region for counts and status. Reserve alerts for actionable failures.                                                                                   |
| Workspace            | AccountRow, ConnectionState                                           | Use one account header. Pass read-only display text and an explicit sign-out action. Test real sign-out and replay in connected Todos.                                    |

The [native style file](../../../packages/vx/native/exact3/controls.contract) keeps native input, press and destructive behavior. The [browser variant](../../../packages/vx/native/exact3/controls.web.contract) uses Exact's platform import, visible keyboard focus and light and dark colors. To change a shared value, update a named style first. Keep per-product colors and copy out of runtime and bridge code.

## Reference review

| Reference                                                          | Pattern considered                                                                                                     |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| [HeroUI Native 1.1.2](https://heroui.com/en/docs/native/releases)  | [Grouped lists](https://heroui.com/en/docs/native/components/list-group), field labels, selection and disabled buttons |
| [HeroUI Native Pro 1.1.1](https://heroui.pro/docs/native/releases) | [Date entry](https://heroui.pro/docs/native/components/date-picker), confirmation and compact editing                  |
| [HeroUI React 3.2.9](https://heroui.com/en/docs/react/releases)    | Search, validation, keyboard focus and [checkbox semantics](https://heroui.com/en/docs/react/components/checkbox)      |
| [HeroUI React Pro 1.1.1](https://heroui.pro/docs/react/releases)   | [Empty states](https://heroui.pro/docs/react/components/empty-state), list and table density, and contextual actions   |

These are interaction references. The package contains original Contract code and uses the existing Exact hosts. No HeroUI Pro source, React Native dependency or Expo client ships with these controls.

## Review a change

1. Run `pnpm nx run @vx/native:test-catalog`. Three [Contract scenarios](../../../packages/vx/native/exact3/catalog/controls.test.contract) run in each of four engines. Chromium reruns them and checks the accessibility tree, keyboard focus, modal cancellation, validation, date editing and selected state. It runs axe-core against the light, dark, compact RTL and dialog views. It samples five text and background pairs at a minimum 4.5 to 1 contrast in both appearances and checks the Arabic direction at 320 pixels with 24 pixel type and reduced motion.
2. Run `pnpm nx run-many -p todos-native notes-native -t test-web test-mac`. For connected data, run `pnpm nx run-many -p todos-native -t test-connected-web test-connected-mac` with the trusted rollback fixtures described in the [migration guide](./exact/migration.md). Use `--parallel=1` for Mac checks on small machines.
3. Run `pnpm nx run-many -p todos-native notes-native -t check-ios check-android` using the pinned [Android libraries](./exact/android-providers.md). Check the local Apple and Android plans before [pairing Native Go](./exact/native-go.md#verify-another-project-on-mobile). Restart the developer process after changing its source list.
4. Exercise Notes, Todos, a view change, a shared TypeScript change and Reminders through the [iOS](./exact/native-go-ios.md) and [Android](./exact/native-go-android.md) workers. Use the Xcode 27 host for the four Duo positions. Keep the 49,152 byte limit and check the last of the 950 synthetic rows in the stress run. Inspect the live preview and the standalone app separately.
5. On platform upgrades record the screens tested and the number that pass unchanged. Aim for at least 90% unchanged. Audit names, reading order, keyboard navigation, VoiceOver and TalkBack with assistive technology users before external release. Programmatic role and focus tests cover only part of that review.

## RC.5 internal checks

The platform team owns the shared controls and preview runner. Run `pnpm nx run-many -p @vx/native -t test-catalog test-catalog-mac --parallel=1 --skipNxCache` and `pnpm nx run native-go:test-host --skipNxCache`.

- The [catalog probe](../../../packages/vx/native/exact3/catalog/verify.mjs) exercises selection, errors, dialog focus, keyboard navigation, large text, dark mode, contrast, reduced motion and compact Arabic input. It checks browser formatting of decimal strings for INR, JPY and KWD and a day rollover in Kolkata and Los Angeles. Keep amounts and calendar dates in product data independent of their display format. Products own accounting and time-zone policy.
- The current catalog checks passed in Chromium and the AppKit edit and language probes passed on macOS 27.2. The iOS and Android Contract engine checks cover behavior only. Automated roles, contrast and axe checks cannot establish VoiceOver or TalkBack usability. Product accessibility owners must review those interactions on each supported runtime before broader rollout.
- The [preview diagnostic](../../../apps-internals/native-go/tools/exact3/diagnostic.mjs) identifies a source, compilation, reload or handoff failure and gives one recovery step. The preview handlers omit exception text, addresses, file paths, draft contents and pairing data from those messages. Reproduce locally with the corresponding Nx check. Share the stage, product version and reviewed commit. Keep raw build logs private.

No telemetry service, customer data or extra platform permissions are required for these checks.
