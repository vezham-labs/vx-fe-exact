# Exact integration

[Vezham Native](../README.md) uses Exact to render Contract screens. Follow
the shared TypeScript rules from the Todo reducer into both views, then use
the same behavior checks to evaluate an engine or renderer change.

For the [default commands](./defaults.md) and their acceptance checks, see the [Exact 3 migration](./migration.md),
[Native Go on Mac](./native-go.md), [Native Go on Android Emulator](./native-go-android.md),
[Native Go on iOS Simulator](./native-go-ios.md), [connected Todos](./connected-todos.md), [Notes recovery](./notes.md),
[Android storage and sync](./android-providers.md) and the
[standalone simulator workflow](./mobile-lab.md). See the
[Apple simulator](./measure-ios-start.md) and [Android emulator](./measure-android-start.md)
startup measurements for repeat runs. Use the [mobile draft checks](./mobile-drafts.md)
to verify text entry, action state and unchanged storage after closing an unsaved edit.

For the React product, [measure the 1,000-task list](./measure-web-list.md)
and repeat the service worker rollback after changing the editor.

Use the [unsigned Mac build comparison](./mac-release.md),
[Todos and Notes iOS archive rehearsal](./ios-archive.md) and
[Android release comparison](./android-compare.md) to verify packaged
pilots separately from host automation tests.

## How Todos works today

Use the [Exact 3 reference implementations](./defaults.md#source-and-storage).
The Mac watcher uses the [in-memory view](../../../../apps/todos-native/exact3/app.contract)
and its [snapshot adapter](../../../../apps/todos-native/exact3/app.ts). Standalone Mac
builds use [Connected Todos](./connected-todos.md). Use the
[product generator](./generator.md) to start another client.

## Archived Exact 2 baseline

The file map, commands and launcher settings below refer to the original SDK.
Use the explicit rollback targets on the current branch.

| Responsibility           | Files                                                                                                                                                                                       | How it works                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Shared rules             | [Reducer](../../../../packages/vx/products/todos/src/index.ts) and [tests](../../../../packages/vx/products/todos/__tests__/todos.test.ts)                                                  | `createList`, `updateList` and `remaining` define the list. Trim titles, ignore blanks and address duplicates by stable ID.            |
| React web                | [Root](../../../../apps/todos/src/routes/__root.tsx), [page](../../../../apps/todos/src/pages/home/index.tsx) and [CSS](../../../../apps/todos/src/pages/home/todos.css)                    | `AppFrame` provides the shell. The page uses `useReducer` and imports `@vx/todos` through [pnpm](../../../../apps/todos/package.json). |
| Exact native             | [View](../../../../apps/todos-native/app.contract) and [data module](../../../../apps/todos-native/app.ts)                                                                                  | Contract holds draft text and binds the controls. `app.ts` owns the session list and maps actions to the same reducer.                 |
| Native source resolution | [Manifest](../../../../apps/todos-native/app.json) and [TypeScript config](../../../../apps/todos-native/tsconfig.json)                                                                     | `typescript.sources` includes the product source. The TypeScript path resolves `@vx/todos` to that same source.                        |
| Behavior checks          | [React tests](../../../../apps/todos/__tests__/app.test.tsx), [Playwright](../../../../apps/todos-e2e/src/app.test.ts) and [Contract test](../../../../apps/todos-native/app.test.contract) | Run browser interactions in Playwright and drive native controls with Exact's agent.                                                   |

**Trace one change.** Checking a task dispatches `check` in React. Contract calls
`setDone`, which sends the same action to `updateList` in `app.ts`. Both views read
the count from `remaining`. A new rule belongs in `@vx/todos` with a unit test,
followed by tests of the user action in each view.

The lists live in separate sessions. A page refresh or a fresh app launch clears the list.
Sequential IDs are sufficient for this demo. A synchronized product needs durable IDs,
storage, retry handling and a policy for conflicting edits.

### Editing and live state

Selecting a task on Apple opens a native rename prompt. It uses a Contract
`dialog role="alertdialog"` with a single field, Cancel and Save. This
form works in the original Native Go simulator kit. A multi-field iOS
sheet needs the ExactDialogs module in the host. Keep the title and task
identity above the changing list layout. A blank title cannot be saved.
Renaming a completed task keeps it completed.

On Android the editor replaces the composer until Save or Cancel. The
stock client did not present the Apple prompt. Other row actions are
disabled during editing. The existing composer draft returns afterwards.

At 620 points and above, active and completed tasks appear side by side
when both groups have entries. Accessibility text sizes stack the groups.
The New todo action focuses the composer and advertises Mod+N.

A live Contract edit can retain the visible resource while recreating the
TypeScript module. Its first write seeds the list from that snapshot,
including the next unused ID. Subsequent writes use the current list so
an older queued snapshot cannot overwrite newer edits. This behavior is
limited to the demo session. See [connected Todos](../connected-todos.md)
for durable operations and conflict handling.

### Verification baseline

The reference run passed the product and React tests, the production web build,
three Chromium tests and the same Contract test on macOS, iPhone 18 Pro Simulator
and iPad (A16) Simulator. Both simulators used a longer driver connection timeout.
Run simulators one at a time on constrained machines. See the [run guide](../../../../apps/todos/README.md#tests)
for commands. A build checks compilation. Record a behavior pass only after driving the app.

The [original Native Go lab](../live-simulators.md) verified live Todos edits
on the emulator. For Exact 3, use the [Android preview results](./native-go-android.md)
and the [iOS preview procedure](./native-go-ios.md). The
[standalone app results](./mobile-lab.md) cover separate installed clients,
including Android storage and Duo folds. Physical devices and production
cross-device sync remain outside these checks.

## Native project configuration

[Todos](../../../../apps/todos-native/package.json) follows the
[standard layout](../README.md#project-layout-and-nx-commands). The existing
[workspace glob](../../../../pnpm-workspace.yaml) includes `apps/*`.
Keep the app name, Nx project and lockfile importer aligned with the directory.
Resolve `@vx/todos` from `../../packages/vx/products/todos/src` in the native
TypeScript configuration. The manifest's `typescript.sources.core` includes
the same directory when Exact bundles the app. This keeps the native worker
independent of the web app's pnpm installation.

- [Nx](../../../../nx.json) skips the Exact app's TypeScript config during
  target inference. Run `pnpm nx run todos-native:check-native` to regenerate
  the Contract types and type-check the data module.
- [.nxignore](../../../../.nxignore) keeps the linked checkout, build cache
  and generated types out of project discovery. [ESLint](../../../../eslint.config.mjs),
  [Oxlint](../../../../.oxlintrc.json) and [Prettier](../../../../.prettierignore)
  skip the generated launcher.
- Use `pnpm nx show project todos-native --json` to inspect the resolved root
  and targets. Follow the [Todos guide](../../../../apps/todos/README.md#tests)
  for product, web and native checks.

When relocating a project, start with a fresh `target/` at its destination.
Cargo dependency records include absolute paths. Exact rejects records from
the old root and can reuse compatible crates from its machine cache. Keep
generated outputs out of Git and rerun the native build and test targets.

## Native rendering

Share Contract screens and the TypeScript client API across native platforms. Isolate
platform-specific choices inside the shared native packages and host.

| Platform                    | Decision                                                                                                                                                                  | What to verify                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| iPhone, iPhone Duo and iPad | Use UIKit for the primary interface. Select SwiftUI for specialized features.                                                                                             | Preserve input, selection and navigation when folding, rotating, resizing or switching columns.                                       |
| macOS                       | Use AppKit for windows, controls, toolbars and keyboard behavior. Host SwiftUI where useful.                                                                              | Check keyboard navigation, shortcuts, focus, window resizing and VoiceOver.                                                           |
| Android today               | Establish a baseline with [stock Exact](https://github.com/expo/exact#android). It draws much of Material 3 through Canvas and hosts Android views for selected controls. | Check text input, large lists, predictive Back, TalkBack and rendering on physical devices.                                           |
| Android target              | Evaluate Jetpack Compose Material 3 as the primary renderer for standard controls. Keep Canvas for custom graphics and fallback.                                          | Promote only after the same Contract and TypeScript pass the [renderer comparison](../rollout.md#6-compare-compose-with-stock-exact). |

Use [Apple's Liquid Glass guidance](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass)
to prepare for major SDK changes. For example, a product declares a primary action
or a destructive action. The platform supplies the shape and material. Where a
native button is essential, use `appearance="auto"` so unsupported styling fails
during compilation. Check that wrappers preserve the route, header, toolbar and
list structure Exact requires. Test older supported systems with fallback materials.
A HeroUI glass theme controls web styling independently.

### Android implementation boundary

Start with [hosted Compose views](https://github.com/expo/exact/blob/main/host/android/HOSTED-VIEWS.md#compose-module-views)
for specific controls. Making ordinary Contract elements render through Compose
requires additional host work. A package alias cannot make that switch.

If measurements justify a presenter, send structured node IDs, roles, properties,
layout bounds and events to Kotlin before Exact converts them to Canvas drawing
operations. Keep product state in TypeScript. Let Exact own node identity, routing and outer CSS layout.
Let Compose own control internals, focus, interaction feedback and accessibility
within its subtree. Send changes back as Contract events. Assign a single owner for
scrolling, virtualization, Back and accessibility announcements on each surface.
Keep a tested route back to the stock renderer.
