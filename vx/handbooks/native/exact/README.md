# Exact integration

[Vezham Native](../README.md) uses Exact to render Contract screens. Follow
the shared TypeScript rules from the Todo reducer into both views, then use
the same behavior checks to evaluate an engine or renderer change.

## How Todos works today

| Responsibility           | Files                                                                                                                                                                                              | How it works                                                                                                                        |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Shared rules             | [Reducer](../../../../packages/vx/todos-core/src/index.ts) and [tests](../../../../packages/vx/todos-core/__tests__/todos.test.ts)                                                                 | `createList`, `updateList` and `remaining` define the list. Trim titles, ignore blanks and address duplicates by stable ID.         |
| React web                | [Root](../../../../apps/todos/src/routes/__root.tsx), [page](../../../../apps/todos/src/pages/home/index.tsx) and [CSS](../../../../apps/todos/src/pages/home/todos.css)                           | `AppFrame` provides the shell. The page uses `useReducer` and imports the core through [pnpm](../../../../apps/todos/package.json). |
| Exact native             | [View](../../../../apps-native/todos-native/app.contract) and [data module](../../../../apps-native/todos-native/app.ts)                                                                           | Contract holds draft text and binds the controls. `app.ts` owns the session list and maps actions to the same reducer.              |
| Native source resolution | [Manifest](../../../../apps-native/todos-native/app.json) and [TypeScript config](../../../../apps-native/todos-native/tsconfig.json)                                                              | `typescript.sources` includes the core source. The TypeScript path resolves `@vx/todos-core` to that same source.                   |
| Behavior checks          | [React tests](../../../../apps/todos/__tests__/app.test.tsx), [Playwright](../../../../apps/todos-e2e/src/app.test.ts) and [Contract test](../../../../apps-native/todos-native/app.test.contract) | Run browser interactions in Playwright and drive native controls with Exact's agent.                                                |

**Trace one change.** Checking a task dispatches `check` in React. Contract calls
`setDone`, which sends the same action to `updateList` in `app.ts`. Both views read
the count from `remaining`. A new rule belongs in the core with a unit test,
followed by tests of the user action in each view.

The lists live in separate sessions. A page refresh or a fresh app launch clears the list.
Sequential IDs are sufficient for this demo. A synchronized product needs durable IDs,
storage, retry handling and a policy for conflicting edits.

### Verification baseline

The reference run passed the core and React tests, the production web build,
three Chromium tests and the same Contract test on macOS, iPhone 18 Pro Simulator
and iPad (A16) Simulator. Both simulators used a longer driver connection timeout.
Run simulators one at a time on constrained machines. See the [run guide](../../../../apps/todos/README.md#tests)
for commands. A build checks compilation. Record a behavior pass only after driving the app.

Android, iPhone Duo folds, physical devices, persistence and cross-device sync
remain unverified. Keep this distinction when evaluating the next product.

## Moving the Todos project

The [project layout](../README.md#project-layout-and-nx-commands) puts
`todos-native` alongside `todos` and `todos-e2e`. Plan the move from
`apps-native/todos-native` to `apps/todos-native` as one repository change.

1. Keep the project name, bundle ID and shared source mapping. Update the
   importer in the pnpm lockfile and links to the old directory. Both folders
   are already covered by the [workspace globs](../../../../pnpm-workspace.yaml).
2. Update the TypeScript plugin exclusion in [nx.json](../../../../nx.json),
   native output rules in [.nxignore](../../../../.nxignore) and exclusions in
   [ESLint](../../../../eslint.config.mjs). Cover the new native directory
   without excluding the React projects. Regenerate local build outputs.
3. Verify that `pnpm nx show project todos-native --json` reports one project
   at `apps/todos-native` with the same targets. Run the core, web and native
   checks in the [Todos guide](../../../../apps/todos/README.md#tests).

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
