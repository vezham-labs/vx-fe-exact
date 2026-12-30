# Todos

[React web](src/pages/home/index.tsx) and [Exact Contract](../todos-native/exact3/app.contract)
share the [`@vx/todos` reducer](../../packages/vx/products/todos/src/index.ts). Add a task with Add
or Enter, check or reopen it, or delete it. Each session has its own in-memory list.
Reloading the main page or restarting the native demo starts a fresh list.
The [connected preview](../../vx/handbooks/native/connected-todos.md#run-the-connected-web-preview)
uses a separate local route and durable browser storage for synthetic test data.

## Web

Use Node 24 and the workspace's pnpm 12.14.0. Run these from the repository root.
The build generates route and metadata files and uses production React for server rendering.

```sh
pnpm install --frozen-lockfile
pnpm nx run todos:build
HOST=127.0.0.1 PORT=8767 NODE_ENV=production node apps/todos/.output/server/index.mjs
```

Open [the web app](http://127.0.0.1:8767). For development, use `pnpm nx run todos:dev`.
The [app stylesheet](src/app/global.css) loads workspace styles before [local CSS](src/pages/home/todos.css).

## macOS

Use [Exact 3](../../vx/handbooks/native/exact/defaults.md) and the
[pinned compiler setup](../../vx/handbooks/native/exact/migration.md#run-the-local-pilot).
Run `pnpm nx run todos-native:dev --output-style=stream` for the live
in-memory preview. Run `pnpm nx run todos-native:mac` to launch the
[connected Mac client](../../vx/handbooks/native/exact/connected-todos.md).

Use `pnpm nx run todos-native:build-mac` for a build without launching.
On a low-memory machine, set `CARGO_BUILD_JOBS=2` and `EXACT_SWIFT_JOBS=1` and run builds one at a time.

## Tests

Run after the web build. The browser check below reuses the local server above.

```sh
pnpm nx run @vx/todos:test
pnpm nx run todos:test
pnpm exec playwright install chromium --only-shell
BASE_URL=http://127.0.0.1:8767 pnpm nx run todos-e2e:e2e --excludeTaskDependencies --skipNxCache --args=--project=chromium
pnpm nx run todos-native:check-native
pnpm nx run todos-native:test-mac
```

`pnpm nx run todos-native:test-ios` and `pnpm nx run todos-native:test-android`
exercise the compiler and Contract engine. Follow the [mobile lab guide](../../vx/handbooks/native/exact/mobile-lab.md)
for installed-app tests.
