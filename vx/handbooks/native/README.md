# Vezham Native

**[v1.0 build review](./v1-builds.md)** · [v0.9.9 connected CRM](./connected-crm.md) · [v0.9.8 CRM pilot](./crm.md) · [v0.9.5 functional review](./stabilization.md) · [Shared controls and checks](./controls.md)

Use [Todos](../../../apps/todos/README.md) as the reference for 50+ SaaS products
in `vx-fe-exact`. Each product pairs a React website with a Vezham Native app
and shares its TypeScript rules across both. Product teams release independently.
The platform team maintains the runtime, CLI and build infrastructure.
Check [pilot compatibility](./compatibility.md) for version pins, verified
combinations and the remaining release checks.

**Exact 3 is the default.** See the [verification results](./exact/migration.md#verified-migration-on-30-december-2026). Start with [daily commands and rollback](./exact/defaults.md).
Native Go previews use fresh session state. The standalone Mac build of
Todos uses the connected SQLite adapter. The basic Todos smoke tests
exercise the separate in-memory view. The web
client supports IndexedDB. [Vezham Notes](./notes.md) uses IndexedDB
on web and SQLite in the standalone native app. Both products passed the
[Mac rehearsal](./ios-builds.md#rehearse-both-suites-on-macos).
For the earlier Exact 2 baseline, the [central iPhone simulator build](./ios-builds.md) passed on Mac 2. The
[Native Go client](./native-go.md) passed project switching on macOS,
iPhone and iPad simulators and the stock Android emulator. The
[simulator lab](./live-simulators.md) verified live Contract and shared
TypeScript edits on iPhone, iPad and Android. [Live Notes](./notes.md#live-notes-on-26-december-2026)
also passed on Duo after refolding. The [report checker](./notes.md#replay-the-four-reports)
can run offline. Collect physical device feedback after launch.
The [connected simulator checks](./connected-mobile.md) passed
on iPhone, iPad, Duo and Android against a disposable Go workspace on
17 December. The newer [workspace checks](./connected-mobile.md#rehearse-the-todos-scenario-on-macos)
and [rollback tests](./connected-todos.md#recover-a-signed-in-workspace) passed
locally with test identities. The updated Todos mobile run, production
sign-in and release verification are pending. The [CRM mobile rerun](./connected-crm.md#connected-mobile-rerun)
passed on all four lab targets with Go `04cbfb0`.

| Guide                                                                       | What to look up                                               |
| --------------------------------------------------------------------------- | ------------------------------------------------------------- |
| [Windows and Linux](#desktop-platform-policy)                               | PWA coverage and the criteria for a native exception          |
| [Project layout and Nx commands](#project-layout-and-nx-commands)           | Where a product lives and which targets work today            |
| [Names](#names-and-identifiers) and [package ownership](#package-ownership) | Framework, tools, package names and app identities            |
| [Exact integration](./exact/README.md)                                      | Todo files, verification results, Apple and Android rendering |
| [Native Go](./native-go.md)                                                 | Run the local client, pair and test switching                 |
| [Vx Native CLI](./internal-preview.md#create-a-native-product)              | Create, register and preview an Exact app                     |
| [Nx previews](./internal-preview.md#daily-previews-on-vezham-lab-mini)      | Run a registered app on `vezham-lab-mini` through Rex         |
| [Simulator lab](./live-simulators.md#native-go-v01-verification)            | Native Go v0.1 results and automatic pairing checks           |
| [Remote iPhone installation](./adhoc.md)                                    | Sign an Ad Hoc IPA and issue a private invitation             |
| [Stock Android](./android.md)                                               | Build centrally and verify the downloaded APK                 |
| [Centralized mobile builds](./exact/defaults.md#mobile-builds)              | How to choose and request a simulator or emulator kit         |
| [Connected Todos](./connected-todos.md)                                     | Offline sync rules, service protocol and acceptance tests     |
| [Rollout](./rollout.md)                                                     | Implementation phases, exit criteria and release checks       |

## Desktop platform policy

**Use the React PWA first on Windows and Linux.** Every product supports the
browser. Offer standalone installation where the browser supports it. Keep
macOS on the Apple native path. Leave Windows and Linux native builds out of
the default Vx Native CLI template, Native Go and the release matrix.

Test keyboard navigation, accessibility, installation, relaunch, updates and
network loss on the browsers each product supports. For offline workflows, test
that edits survive a restart and synchronize after reconnecting. A manifest and
offline page alone do not guarantee that behavior. [Todos](./exact/README.md#how-todos-works-today)
still keeps its list in memory.

A product team can request a native build for one OS when a required workflow
fails in the PWA. Examples include unattended file synchronization, integration
with a specific POS device or a managed desktop service. Document the failing
scenario, customer need and browser tests. Pilot that workflow on the relevant
[Exact host](https://github.com/expo/exact#readme), reuse the shared TypeScript
rules and measure the result on real hardware.

Approve the exception only for that product and OS when the pilot meets the
requirement and the team owns packaging, signing, updates, accessibility tests
and support. Keep other products on the PWA. Add shared desktop adapters only
when another product needs the same integration.

## Project layout and Nx commands

For a standard product, put the web, E2E and native projects together in `apps/`.
Follow the [application category rules](../application-categories.md#names-folders-and-repositories).
The category determines the parent folder. Add `-native` once to the product name
and keep the folder basename, Nx project name and app package name aligned.

| Role         | Standard path                    | Todos Nx project |
| ------------ | -------------------------------- | ---------------- |
| React web    | `apps/<product>`                 | `todos`          |
| Web E2E      | `apps/<product>-e2e`             | `todos-e2e`      |
| Native       | `apps/<product>-native`          | `todos-native`   |
| Shared logic | `packages/vx/products/<product>` | `@vx/todos`      |

The [workspace glob](../../../pnpm-workspace.yaml) includes
`packages/vx/products/*`. Give each product a private `@vx/<product>` package
with a TypeScript entry point at `src/index.ts`. In Nx, `todos` names the
React app and [`@vx/todos`](../../../packages/vx/products/todos/package.json) names the
rules shared across its web and native clients. Reserve `packages/vx/core/`
for infrastructure shared across products.

The [native project](../../../apps/todos-native/package.json) lives at
`apps/todos-native` alongside `apps/todos` and `apps/todos-e2e`. Follow the
[Exact 3 guide](./exact/defaults.md) for sources and project setup.

From the workspace root, use `pnpm nx run <project>:<target>`.

| Project and target                                        | Purpose                                                            |
| --------------------------------------------------------- | ------------------------------------------------------------------ |
| `todos:dev`                                               | Start the React site                                               |
| `@vx/todos:test`                                          | Test shared rules                                                  |
| `todos-native:dev`                                        | Watch the in-memory Todos view in Native Go on Mac                 |
| `todos-native:mac`                                        | Open standalone Connected Todos on Mac                             |
| `todos-native:test-mac`                                   | Exercise the in-memory Mac app                                     |
| `todos-native:test-connected-mac`                         | Exercise the standalone Mac client                                 |
| `todos-native:test-ios`                                   | Run the iOS compiler and engine checks locally                     |
| `native-go:inventory`                                     | List the current Mac previews                                      |
| `reminders-native:test-live-mac`                          | Exercise live Contract and TypeScript edits and switching          |
| `native-go:build-ios-ci` or `native-go:build-android-ci`  | Request the corresponding simulator or emulator kit                |
| `native-go:preview:iphone`, `:ipad`, `:duo` or `:android` | Serve the verified Todos and Notes sequence to a paired lab client |

See [mobile setup](./exact/defaults.md#mobile-builds) before pairing a kit.
The [Exact 2 archive](./internal-preview.md) covers the earlier host and
its private installation procedure. Keep the two sets of builds separate.

## Names and identifiers

Use **Vezham** for products and **Vx** for tooling. Capitalize **CLI** and
use `@vx-cli/*` for CLI packages. These names follow the [brand guide](../brand.md).

| Name                   | Purpose                                                 | Package or usage                                                                                  |
| ---------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Vezham Native          | Framework for Apple and Android apps                    | Exact is the underlying engine.                                                                   |
| Vezham Native UI       | Product-facing Contract components                      | `@vezham/native`                                                                                  |
| Vezham Native SDK      | Versioned set of compatible APIs, bindings and tooling  | Publish the supported versions together.                                                          |
| Vezham Native Go       | Internal mobile preview client                          | Home screen label **Native Go**, internal project `native-go`, client package `@vezham/native-go` |
| Vezham Native DevTools | Session logs, inspection and diagnostics                | Access through the client and CLI.                                                                |
| Vx CLI                 | Umbrella for developer tools                            | `@vx-cli/*` used through Nx                                                                       |
| Vx React CLI           | React web projects                                      | `@vx-cli/react`                                                                                   |
| Vx Apple CLI           | Standalone SwiftUI and XcodeGen projects                | `@vx-cli/apple`                                                                                   |
| Vx Native CLI          | Exact app creation, registration and Nx preview targets | `@vx-cli/native`                                                                                  |
| Vx Dev CLI             | Shared session tooling behind Nx targets                | `@vx-cli/dev`                                                                                     |

As an [internal tool](../application-categories.md#category-order-and-purpose),
Native Go lives in [apps-internals/native-go](../../../apps-internals/native-go).
Use `native-go` as its Nx project name and reserve `@vezham/native-go` for
the reusable client package. Product apps follow the `-native` convention above.

Reserve `app.vezham.native.go` for the Native Go bundle ID and
`vezham-native-go://` for its development links. New products get their own
`app.vezham.*` identities. The [Todos manifest](../../../apps/todos-native/app.json)
uses `app.vezham.todos` for both `id` and `app.id` on iOS and macOS.
Preserve existing IDs during generation and upgrades.

## Target architecture

```text
React page (web)                       Contract view (native)
@vezham/react + local CSS              @vezham/native
       |                                       |
React hook and adapters                app.ts and adapters
       |                                       |
       +------- Shared client packages --------+
                 |                         |
           @vx/<product>            Typed API client
        Pure TypeScript rules              |
                                     HTTP / OpenAPI
                                           |
                                 Go service and storage
```

Both clients call the same pure functions. Each client owns its state, storage
and network adapters. A Go service owns authorization, tenant isolation, durable
writes and final validation. A product can ship local-only features without a service.

React owns the website, including server rendering and hydration. Vezham Native
uses Exact to render the native screens. Edit a product rule once in the shared package and test both
clients. Each platform can present the rule differently.

| Owner              | Owns                                                                           | Boundary                                                                                |
| ------------------ | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Product team       | Web routes, native screens, product rules, copy, tests                         | Keep UI imports and platform APIs out of the product package.                           |
| Design system team | Vezham components, brand tokens, accessibility conventions                     | Share semantic names and behavior. Respect platform layout, typography and interaction. |
| Platform team      | Generators, native integrations, Exact revision, build and test infrastructure | Solve platform issues once. Keep renderer changes out of product repositories.          |
| Service team       | Go service, OpenAPI document, tenant rules, data migrations                    | Preserve compatibility with installed clients during upgrades.                          |

## Package ownership

Preserve [Vezham and Vx naming](../brand.md). Keep private product logic under
`@vx/*` in this workspace. Develop reusable `@vezham/*` packages in the shared
`vx-fe-pkgs` repository and consume their published interfaces here. Use the
[CLI baseline](../cli-template-baseline.md#products-with-a-react-site-and-an-exact-app)
for project layout and generation.

### Starting another product

Use `@vx-cli/react:app` for the React and TanStack site. Keep site metadata,
navigation and hosting in `vx.app.yaml`, `vx.nav.yaml` and `vx.deploy.yaml`.
Use [Vx Native CLI](./internal-preview.md#create-a-native-product) to generate
the Exact client and register it with Native Go. From the workspace root,
run `pnpm nx g @vx-cli/native:app field-notes --no-interactive`. For a client
that already exists, use `@vx-cli/native:register` with the same product name.
Keep `@vx-cli/apple:app` for standalone SwiftUI projects.

### Web packages

| Stable import          | Today                                                                                      | Long-term direction                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `@vezham/react`        | Vezham's own implementations, including the app shell, navigation and workspace components | Keep Vezham responsible for product-facing behavior and composition.          |
| `@vezham/react-v3`     | npm alias to `@heroui/react` v3                                                            | Repoint the same alias to Vezham's OSS React fork after compatibility checks. |
| `@vezham/styles-v3`    | npm alias to `@heroui/styles` v3                                                           | Move to the matching Vezham OSS styles fork together with the React alias.    |
| `@vezham/react-pro-v3` | npm alias to `@heroui-pro/react`                                                           | Retain licensed web use separately from the OSS forks.                        |

[Root dependencies](../../../package.json) select the implementations. Preserve app imports
when the aliases change. Test both forks together for component exports, peer dependencies,
theme variables, focus behavior, server rendering and hydration.
[Global CSS](../../../apps/todos/src/app/global.css) loads the [workspace styles](../../../packages/vx/styles/index.css)
before app-local CSS. Keep product-specific styles in the app.

### Native packages

Today the [Exact 3 design system](./controls.md) lives in the private
`@vx/native` workspace package. Todos, Notes and the [CRM pilot](./crm.md) use it.
Use `pnpm nx run @vx/native:test-catalog` when changing shared controls.

Use `@vezham/native` as the public component API and keep engine details behind
`@vezham/exact`. The table describes the target packages. Todos currently uses
Exact directly. No package below is required to run the reference app.

| Package                                             | Responsibility                                                                                                                                    |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@vezham/native`                                    | Vezham Native UI, including `AppFrame`, `ActionsHeader`, `WorkspaceNavigation` and `EmptyState`. Start with Exact's built-in controls.            |
| `@vezham/native-styles`                             | Native theme values and Forma generation from semantic tokens. Version styles with the components that use them.                                  |
| `@vezham/exact`                                     | Internal integration with the pinned Exact engine, including plan loading and compatibility checks. Product screens import the public components. |
| `@vezham/native-apple` and `@vezham/native-android` | Swift and Kotlin integrations for platform capabilities.                                                                                          |
| `@vezham/native-go`                                 | Shared client code for the internal Native Go app. Product releases exclude the launcher and project switcher.                                    |

Use [Contract package exports](https://exact.expo.dev/learn/contract-for-humans/files-indentation-and-literals)
for reusable `.contract` components. A future product could write the following.

```contract
use EmptyState from "@vezham/native"
```

HeroUI Native and Pro inform design decisions. Author native components independently.
Keep Pro source and assets out of reusable packages and OSS forks. See the
[HeroUI Pro terms](https://heroui.pro/terms) and the team's applicable agreement.
The default mobile stack excludes React Native and the Expo SDK. Exact supplies the
native runtime.

Share role names for brand accents, status colours, icons and content hierarchy.
Use a shared token source (proposed `@vezham/tokens`) to generate web CSS and
native `app.forma` values. Keep product overrides in each app. Let the OS choose
system colours, text scaling, focus, motion, safe areas and control metrics.

## Client and service contracts

TypeScript remains the default across React and Exact. Keep product rules portable
between the browser and Hermes. Inject network and storage adapters at the app
boundary. Keep service credentials and privileged decisions on the server.

For the proposed connected version of Todos, follow the
[web, Go and Swift reuse plan](./connected-todos.md) and the
[delivery milestones](./rollout.md#delivery-order-after-v01).

1. The Go service publishes one versioned OpenAPI document. Generate TypeScript
   request and response types and client methods from it. Keep generated files
   separate from handwritten adapters. Reuse the same document
   for [Vx API documentation](../vx-config.md#openapi). Reject stale generated output in CI.
2. A client dispatches `check` locally and sends the intended value, task ID,
   operation ID and known revision. The service checks tenant membership, permission
   and revision before writing. It returns the stored task and new revision.
   Other devices fetch changes when they reconnect or refresh.
3. Persist pending changes across restarts. Retry with the same operation ID so
   the server can deduplicate writes.
   Resolve a stale revision by fetching the current task and offering a retry.
   Revert rejected changes and surface the reason. Keep cached data scoped to the
   signed-in workspace and clear it on sign-out.

**Use Rust for measured bottlenecks.** Profile a representative workload first.
For expensive search, parsing or calculation, compare a TypeScript baseline with
a small Rust implementation. Include startup, memory, web download size, binding
overhead and build time. Require a measured gain against a stated product budget,
matching output tests and a reviewer who can maintain the code. Keep a TypeScript
fallback during rollout. Exact can [mix Rust and TypeScript data sources](https://exact.expo.dev/docs/reference/developer/rust-data-sources).
A React consumer needs separate WebAssembly bindings. This policy covers application
logic. Exact's existing Rust runtime is part of the platform.
