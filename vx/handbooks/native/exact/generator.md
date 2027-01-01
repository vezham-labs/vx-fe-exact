# Generate a standalone Exact 3 app

Use Vx Native CLI `27.2.0` with the RC.3 generator changes.
Follow the [Exact 3 setup](./migration.md#run-the-local-pilot) first.
The pinned compiler has no `new` command. Nx writes
the sources and [the workspace runner](../../../tools/native/exact3-product.mjs)
checks them. Generators support only Exact 3.

## Select a template

The default `--template=local` generates a Contract screen with `@vx/native` controls, a shared TypeScript model, test drivers and schema 2 release metadata. Pass `--withWeb` to delegate the React app and browser test to `@vx-cli/react:app`. Keep `@vezham/react` and local CSS in that app. Follow the [web creation policy](../../cli-template-baseline.md#web-apps-in-vx-fe-exact). Use `--owner=finance` to assign the product team. The default owner is `vezham-native`.

For a new model, `--template=connected` also generates a typed storage and sync interface and a replay test. Run `pnpm nx run @vx/expenses:test` after installing workspace dependencies. The sample screen stays local until the team wires the host. A template cannot authorize network, identity or production storage. Review a standalone adapter separately. Existing models must opt in through a reviewed integration.

```sh
pnpm nx g @vx-cli/native:app expenses --directory=finance --owner=finance --template=connected --withWeb --no-interactive --dry-run
```

Review the output, then repeat without `--dry-run`. Pass `--directory=finance` to `register` and `migrate`. Registration and migration can be repeated. Repeating creation refuses an existing app. Migration upgrades an unmodified schema 1 manifest in place and stops on custom release or capability settings. It does not rewrite screens.

## Generate a pair

On a new Mac, start in a clean frontend checkout with Node 24, Git, the workspace pnpm and the team's package registry access. The setup command reads [the pinned Vx Native CLI source](https://github.com/vezham-labs/vx-fe-cli/tree/ccb36da030eb92e65756affad62df98fa144d8b4/packages/cli/native). It installs the generator files under the ignored `node_modules/@vx-cli/native` path. It never executes the CLI repository's install scripts. A second run checks the files and preserves a different installation or a developer link.

```sh
pnpm install --frozen-lockfile
pnpm nx run native-go:setup-cli
pnpm nx run native-go:doctor
pnpm nx run @vx:test:exact3-generator --skipNxCache
```

Repeat `native-go:setup-cli` if a dependency refresh removes the package. Only developers editing the CLI need a separate source checkout. In that case, use `VX_NATIVE_CLI="$PWD/../vx-fe-cli" pnpm nx run native-go:link-cli` in a fresh workspace instead of `setup-cli`. Keep the GitHub commit in `apps-internals/native-go/tools/setup-cli.mjs` and the tested version in `vx/tools/native-kit/exact3-runtime.mjs` together when upgrading. The generator check uses a temporary Nx workspace and verifies dry runs, grouped apps, collision handling and preservation of product rules.

```sh
pnpm nx g @vx-cli/native:app check-ins --withWeb --displayName="Team Check Ins" --no-interactive --dry-run
```

Choose a new name and inspect the proposed paths before generating.
Omit `--withWeb` when the web app exists. Use the team's usual registry
access to install workspace dependencies.

```sh
pnpm nx g @vx-cli/native:app check-ins --withWeb --displayName="Team Check Ins" --no-interactive
pnpm install
```

| Location                         | Responsibility                                                                          |
| -------------------------------- | --------------------------------------------------------------------------------------- |
| `packages/vx/products/check-ins` | Private `@vx/check-ins` package with the shared increment function.                     |
| `apps/check-ins`                 | React page, local CSS and web state.                                                    |
| `apps/check-ins-e2e`             | Playwright checks for the React site.                                                   |
| `apps/check-ins-native/exact3`   | Contract view, TypeScript session, host configuration, Contract tests and AppKit steps. |

Both new clients call the same function. Each session starts from zero.
When a rules package already exists, the native sample counts locally
until you connect its adapter to the existing API. The runner stages
the imported product's TypeScript sources in a temporary directory.
Keep the product entry point at `src/index.ts` and imports between
its modules relative. Update `app.test.contract` and `macos.test.json`
when the controls change.

## Verify the generated projects

```sh
pnpm nx run-many -p @vx/check-ins check-ins check-ins-e2e -t typecheck test lint --parallel=1
NODE_ENV=production V_IS_DEBUG=false pnpm nx run check-ins:build
pnpm nx run check-ins-e2e:e2e
pnpm nx run check-ins-native:test-web
pnpm nx run check-ins-native:test-mac
pnpm nx run check-ins-native:check-ios
pnpm nx run check-ins-native:check-android
```

The React suite exercises the product site. The separate Contract web target
runs engine cases and repeats them in a browser. The Mac target builds a
development app, checks its signature and bundle ID, then exercises AppKit
controls. iOS and Android run strict compiler and engine checks only.
They provide no simulator, emulator or device evidence.

Generating a standalone app leaves the Native Go project list unchanged.
The starter has no storage, sign-in, server integration, mobile packaging
or distribution credentials.
Qualify those separately before adding a product to the release cohort.

## Preview a generated product on the Mac

Generate the app first. Only register trusted projects that can run without
persistence, authentication, networking or native extensions. Run these
from the workspace root after inspecting the app and its private rules.

```sh
pnpm nx g @vx-cli/native:register check-ins --no-interactive --dry-run
pnpm nx g @vx-cli/native:register check-ins --no-interactive
pnpm nx run native-go:inventory --skipNxCache
pnpm nx run check-ins-native:dev --output-style=stream
```

Supply the same `--category` and `--directory` used at generation for
a grouped app. Review the native package and
[project list](../../../../apps-internals/native-go/exact3-projects.json)
together. Registration checks both manifests, preserves the standalone
targets and updates the project locations used by the [shared registry](../registry.md). Repeating the
same registration makes no change.

Inspect the [inventory](../compatibility.md#check-the-product-inventory) before launching. Confirm the project path, matching web app when present, shared package and standalone IDs. The CLI rejects a reserved ID before writing the catalog or changing the host. The inventory also checks the actual Nx dependencies and preview commands after registration.

The Mac reads the list once per launch. Use a product name without the
`-native` suffix to switch in the terminal. The watcher reloads changes
to `exact3/app.contract`, `exact3/app.ts` and the imported product's
TypeScript rules. It replaces the app manifest with the development
host identity. The product keeps its own bundle ID for standalone builds.
A successful update resets preview state. Use `retry` after a failed
compilation or `quit` to close.

The [registration helper](../../../../apps-internals/native-go/tools/exact3/projects.mjs)
accepts 126 generated products in addition to Todos and Notes.
Restart the host after editing the list. When you remove a product,
remove its `dev`, `preview` and `dev-exact3-mac` scripts and Nx targets together.

The [Apple silicon Mac](./native-go.md) reads the registered catalog on launch.
For [iOS and Android](./native-go.md#verify-another-project-on-mobile), select
one additional registered offline project alongside Todos and Notes. Use
the same `VX_LAB_REGISTERED` and `VX_LAB_TITLE` on both Macs. Start a new
session to change the selected project. Keep customer data, credentials
and unreviewed code out of previews.

### Verify the registration

```sh
pnpm nx run native-go:test-host --skipNxCache
pnpm nx run @vx:test:exact3-generator --skipNxCache
pnpm nx run @vx:test:exact3-preview --skipNxCache
```

The last target uses the pinned compiler, Chromium and AppKit. It creates
an isolated Nx workspace, runs real generators with dry runs first,
checks Nx target discovery and exercises the generated app before and
after shared rule changes. It never adds example rows to the team's list.

## Default generation on 30 December 2026

Local Vx Native CLI `3b929d1` passed 13 tests. With the old SDK unavailable
and both version flags omitted, the workspace generated Check Ins and
Calendar, verified the dry runs and rejected an overwrite. Both Check Ins
cases passed in the engine and Chromium. The same Mac host ran six revisions
across Check Ins, Calendar, Todos and Notes, including a Contract change,
a shared TypeScript change and a deliberately refused update.

## Mac registration on 29 December 2026

Local CLI `8719d0b` passed 13 tests. The frontend at `c68fc013` used an
isolated Nx workspace. Check Ins passed two engine cases and both cases in
Chromium. A second app, Calendar, kept its existing shared package in a
grouped project. Both registration dry runs left the workspace unchanged.
Nx discovered both development targets and a second registration changed
neither file.

The [Mac host test](./native-go.md#registered-projects-on-29-december-2026)
opened four projects. A separate catalog test checked 50 synthetic names.
The 50 entries did not each run in AppKit. The team project list was empty
at the time. The [current inventory](../compatibility.md#check-the-product-inventory) includes
Reminders and CRM alongside the two built-in adapters.

## Verification on 29 December 2026

The temporary Check Ins pair used local CLI `d33696c` and the runner in
`af5076cc`. The final generator matched 12 tested inputs, including
the React page, TypeScript configuration, product rules and native tests.
The CLI passed 12 tests. The frontend passed 145 release tests.
The temporary project stayed outside the product catalog.

| Target                 | Result                                                                                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| React and shared rules | Lint, types, three React tests, one shared rules test and the production build passed. Playwright passed 21 cases across seven profiles.                         |
| Contract web           | Two engine cases and the same two cases in Chrome passed.                                                                                                        |
| AppKit                 | Both engine cases and four steps against the built development app passed. Two presses reached a count of two.                                                   |
| iOS and Android        | Both targets passed strict checks and two engine cases each. The Todos and Notes pilot checks also passed for both targets after the Android tool setup changed. |

The generated web project now prepares metadata and routes for tests
and type checks, including the TanStack Start types before the first build.
The local web exercise used a prepared HeroUI Pro dependency. Check a
clean install with team registry access before wider use.
