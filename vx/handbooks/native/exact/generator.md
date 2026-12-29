# Generate a standalone Exact 3 app

Use the local Vx Native CLI at `d33696c` or a compatible later revision.
Follow the [Exact 3 setup](./migration.md#run-the-local-pilot) first.
The pinned compiler has no `new` command. With `--exact3`, Nx writes
the sources and [the workspace runner](../../../tools/native/exact3-product.mjs)
checks them. Exact 2 stays on hold. The default generator still targets
the older Native Go catalog.

## Generate a pair

From the frontend root, point the link target at your local CLI checkout.
Run the generator check first. It uses a temporary Nx workspace, checks
the dry run and rejects overwrites. It also checks that generating a grouped
native app leaves an existing product package intact.

```sh
VX_NATIVE_CLI=/absolute/path/to/vx-fe-cli pnpm nx run native-go:link-cli
pnpm nx run @vx:test:exact3-generator --skipNxCache
pnpm nx g @vx-cli/native:app check-ins --exact3 --withWeb --displayName="Team Check Ins" --no-interactive --dry-run
```

Choose a new name and inspect the proposed paths before generating.
Omit `--withWeb` when the web app exists. Use the team's usual registry
access to install workspace dependencies.

```sh
pnpm nx g @vx-cli/native:app check-ins --exact3 --withWeb --displayName="Team Check Ins" --no-interactive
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
pnpm nx run check-ins-native:test-exact3-web
pnpm nx run check-ins-native:test-exact3-mac
pnpm nx run check-ins-native:check-exact3-ios
pnpm nx run check-ins-native:check-exact3-android
```

The React suite exercises the product site. The separate Contract web target
runs engine cases and repeats them in a browser. The Mac target builds a
development app, checks its signature and bundle ID, then exercises AppKit
controls. iOS and Android run strict compiler and engine checks only.
They provide no simulator, emulator or device evidence.

This starter has no live Native Go registration, storage, sign-in,
server integration, mobile packaging or distribution credentials.
Qualify those separately before adding a product to the release cohort.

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
