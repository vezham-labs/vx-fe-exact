# Connected Todos on Exact 3

## Scope

Use this local rehearsal of the [Exact 3 migration](./migration.md) with
disposable data and the single loopback workspace in the Go Todo API.
The [signed-in workspace checks](../connected-todos.md#workspace-isolation-proof)
remain a separate release gate. Keep the existing Exact 2 checkout, app IDs,
preview kits and mobile builders pinned. The only Exact 2 process the Mac
test opens is a previously built development client with a temporary home.
It never starts the old compiler or runs the old client's sync action.

| Component                                                                                               | Responsibility                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Contract](../../../../apps/todos-native/exact3/connected/app.contract)                                 | Render tasks, queue length, cursor and conflicting changes. Save locally and sync on demand.                                                                                  |
| [Named TypeScript sources](../../../../apps/todos-native/exact3/connected/app.ts)                       | Adapt host operations to [the shared sync rules](../../../../packages/vx/products/todos/src/connected.ts). A save compares the snapshot it read with the latest stored value. |
| [Mac provider](../../../../apps/todos-native/exact3/connected/modules/todo-store/macos/TodoStore.swift) | Open a migrated SQLite file under a separate app ID, `app.vezham.todos.exact3.connected`. Refuse a missing path, wrong app marker or wrong schema.                            |
| [Web provider](../../../../apps/todos-native/exact3/connected/modules/todo-store/web/index.mjs)         | Keep the working database in IndexedDB under `vx.todos.exact3`. A single read/write transaction protects each compare and write.                                              |
| [Web transfer](../../../../apps/todos-native/exact3/connected/web-copy.mjs)                             | Move snapshots between fresh browser contexts and the offline SQLite converter. The React database remains `vx.todos.lab` version 2.                                          |
| [Database converter](../../../../apps/todos-native/exact3/connected/migrate.mjs)                        | Read a closed legacy store, validate every workspace and publish a separate verified database. Rollback exports the current state into another new database.                  |

Exact 3 does not supply an importer for Exact 2 SQLite. The Mac uses
Apple's SQLite library in a local Exact module. The browser keeps using
IndexedDB. The Node 24 test harness performs the SQLite conversion on
the same Mac as Chromium. Nothing uploads database files to Go.

The shared package keeps UUID-keyed JSON records on disk and uses
`Map` for dynamic lookups in memory. Editing checks the base revision
and operation ID. A rejected deletion stays reviewable when its normal
row is hidden. Discarding a conflict applies only to the operation and
remote revision shown to the user.

## Reproduce locally

Start at the frontend root. Follow the [pinned host setup](./migration.md#run-the-local-pilot)
and keep its shell exports, including Chrome. Use the API built from the sibling backend checkout with Go 1.25
and CGO. The developer Mac needs no simulator.

```sh
scratch=$(mktemp -d)
export TODO_API_BIN="$scratch/todo-api"
(
  cd ../27-vx-be/apps/todo-api &&
  go build -mod=readonly -o "$TODO_API_BIN" .
)
pnpm nx run todos-native:test-exact3-migration --skipNxCache
V_IS_DEBUG=false NODE_ENV=production pnpm nx run todos:build --skipNxCache
pnpm nx run todos-native:test-exact3-connected-web --skipNxCache
```

The browser test uses the production React shell from
`apps/todos/.output/public`. It blocks service workers in the isolated
contexts to keep both client builds independent. Run the original
[offline PWA checks](../connected-todos.md#rehearse-a-web-rollback)
separately for shell caching.

For the Mac, use a trusted cached development bundle with ID
`app.vezham.todos.lab`. Its local signature and receipt are checked
before launch. Select the bundle you want to exercise explicitly.

```sh
find apps/todos-native/target/clients -name 'Connected Todos.app' -type d
export TODO_RESTORE_MAC="/absolute/path/to/Connected Todos.app"
pnpm nx run todos-native:test-exact3-connected-mac --skipNxCache
```

The [runner](../../../../apps/todos-native/exact3/connected/run.mjs)
stages the actual shared source in the ignored target directory, checks
the pinned Exact revision and builds the selected hosts locally. The Mac
test also builds the Exact web site for the cross-client check. The two
tests use separate loopback servers, random ports, fresh browser contexts
and private temporary directories. They stop their own services and remove
their test stores on exit. The first Swift module build can require a
separate native host build even after the in-memory pilot passes.

The Mac executable expects `VX_TODO_DATABASE` to be an absolute path to
the migrated copy. `VX_TODO_PORT` selects a loopback port above 1023.
The test runner sets both. Starting the development binary by itself
does not select an installed user database. The web module calls relative
API URLs. Its database is scoped to the test origin.

## Convert and roll back a disposable copy

Stop all writers. Use a consistent SQLite backup. Do not copy only the
main file while writes are still in a WAL. Keep the source and every output
under a private local directory. Do not commit databases or browser state.

```sh
tool=apps/todos-native/exact3/connected/migrate.mjs
node "$tool" upgrade "$scratch/legacy.db" "$scratch/connected-v2.db"
node "$tool" rollback "$scratch/connected-v2.db" "$scratch/restored-v1.db"
```

Here `v2` refers to SQLite schema 2. It is independent of the Exact
runtime version. Upgrade accepts legacy schemas 0 and 1. Both store
`snapshots(id, body)`. Schema 1 also has a generated scope key. Schema 2
uses a strict table and a Todos application marker. The converter checks
integrity, account/workspace keys, UUIDs, operation chains, cursor and
blocked edits. It creates a new sibling file in a transaction, reopens it
for verification, compares every stored body and refuses to overwrite
an existing destination.

To undo an upgrade after editing, stop the new app and export the latest
candidate using `rollback`. Use that schema-1 copy in an isolated restore
client. Reopen it and compare the queue, operation IDs, remote versions,
blocked changes and cursor. Re-upgrade the restored copy into a new
destination. Reverting to the original pre-upgrade file would lose later
offline edits. A local rollback does not undo writes already accepted by Go.

## Local acceptance on 28 December 2026

The frontend changes are in `370ed32`, `0889af5` and `d17e20d`.
The checks used Exact 3 `c4ad19469dad4a860ec2389223e894a86c683187`,
Go 1.25.14 with `27-vx-be` at `436aef2d70545b6f29c71dc23f401c8f8e3b458e`,
Node 24, Chrome and Apple silicon. The frozen Exact 2 checkout remained at
`539a36b928b688ac3ec1ad776ac3521ba900d3c0`. Both local signatures verified.
The cached Mac restore executable kept SHA-256 `af4967b1cc470bcadd03438fc1c217d63f50db56dfb273d7b97748890014f54b`.

| Check                                                                        | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Converter                                                                    | All five tests passed. Legacy versions 0 and 1 retained two scoped rows, ordered edits, rejection state and cursor. A scope mismatch, a future version and a duplicate insert failed without publishing a destination.                                                                                                                                                                                                                                                                  |
| Shared logic                                                                 | 35 shared tests, two React tests and both type checks passed. Go replay and conflict checks passed, including two pages through cursor 107.                                                                                                                                                                                                                                                                                                                                             |
| [Web rehearsal](../../../../apps/todos-native/exact3/connected/web-test.mjs) | The browser check passed with the earlier and rebuilt React clients. The offline React edit reached Exact 3 through SQLite. An interrupted acknowledgement retried with the same payload after reload and produced one change. The restored React client retained a blocked deletion and another pending task. Sync, second upgrade, explicit conflict resolution and deletion ended at cursor 4 with no pending writes.                                                                |
| [Mac rehearsal](../../../../apps/todos-native/exact3/connected/mac-test.mjs) | All 55 scripted steps passed across 12 AppKit launches. A real schema-0 client created an offline task. AppKit recovered it, retried a lost acknowledgement and completed the task. Chromium reopened it. The Mac reviewed a stale deletion and kept the shared version. The old client opened the schema-1 rollback, retained an offline task and added one more. The next upgrade replayed both edits once. A final restart kept three active tasks, zero queued writes and cursor 5. |
| Original React PWA                                                           | The production build and seven scenarios passed, including a cold offline reload, another tab, conflict review and stale-draft protection.                                                                                                                                                                                                                                                                                                                                              |

This covers a single disposable workspace and a local application downgrade
with the clients closed. It does not authorize a production store upgrade,
change the preview protocol or establish an account credential migration.
Next, qualify signed-in workspace isolation and revocation across a rollback
before using real customer data.
