# Notes on Exact 3

The [Vezham Notes](../notes.md) compatibility pilot runs locally under
`app.vezham.notes.exact3`. It keeps a single notebook on each device.
The [connected Todos converter](./connected-todos.md) understands workspace
snapshots and sync queues. Never use it with a Notes database.

## What survives a rollback

Use **Save** before switching clients. The [browser rehearsal](../qualification.md#browser-rollback)
recovered a saved offline edit and a second edit made in the previous client.
The notebook excluded text left in the editor without saving. Keeping that
text visible during a resize tests the editor within a single running app.

The [Mac rehearsal](../qualification.md#same-id-mac-rehearsal) recovered two
titles and bodies in one SQLite notebook. The [mobile rehearsal](../qualification.md#mobile-recovery-on-1-january-2027)
recovered both saved titles on iPhone, iPad, Duo and the Android emulator.
The earlier view used current storage bindings. Use the separate [schema
checks](#how-recovery-works) for evidence about earlier SQLite versions.

## Reproduce the checks

Use the pinned [Exact 3 development setup](./migration.md#run-the-local-pilot).
Start in the frontend repository. Use the existing Node 24 workspace and run
the targets in order. The browser check needs the built React app and the
pinned esbuild executable. Run Vitest in its normal test environment.

```sh
pnpm nx run-many -t test,typecheck,lint -p @vx/notes,@vx/react,notes --parallel=1 --skipNxCache
NODE_ENV=production V_IS_DEBUG=false pnpm nx run notes:build --skipNxCache
pnpm nx run notes-native:test-exact3-web --skipNxCache
```

For macOS, select a trusted cached development bundle from the earlier
[Mac recovery rehearsal](../notes.md#rehearse-notes-recovery). The test
checks its local signature, app ID, platform, grant and receipt. It uses
the embedded client and never invokes the previous compiler.

```sh
export NOTES_MAC_APP="/absolute/path/to/Vezham Notes.app"
pnpm nx run notes-native:test-exact3-mac --skipNxCache
```

The [runner](../../../../apps/notes-native/exact3/run.mjs) stages the
[product rules](../../../../packages/vx/products/notes/src/index.ts) and
[controls](../../../../packages/vx/native/exact3/index.contract) beneath
`apps/notes-native/target/exact3`. Each host has its own `check.json`.
The Mac also writes `build.json`. The two hosts share the
[Contract editor](../../../../apps/notes-native/exact3/app.contract) and
[named sources](../../../../apps/notes-native/exact3/app.ts).
Both have a Move to Trash button. The Apple host adds a row swipe and
renders Markdown natively. The browser module bundles the React
[Markdown preview](../../../../packages/vx/react/src/markdown.tsx).
It skips HTML and renders neither links nor remote images.

For the full unsigned package comparison, use the [Mac release check](./mac-release.md)
with the `notes` configuration. To test recovery on the optimized binary
as well, follow the [Notes release rollback procedure](./mac-release.md#rehearse-a-notes-release-rollback).

The heading stays in the page on all hosts. The
[editor case](../../../../apps/notes-native/exact3/controls.test.contract)
starts a note at 390 points, opens the split layout at 1,024 points and
returns to the narrow editor before saving. It checks that the title and
body survive, the library reappears and the save happens once. The
[iOS engine check](./migration.md#check-the-ios-controls-locally)
uses fixture replies. Use the [standalone recovery kits](../native-recovery.md)
to check installed apps and the browser and Mac procedures below to check
the corresponding stores.

On 28 December 2026 both local development targets passed at `b4b17a2`.
The editor case passed on both hosts. Chromium completed four recovery
scenarios. AppKit completed 73 steps across 12 launches, including a
follow-up edit after the cached client reopened the database. The original
SQLite source remained unchanged.

The [Apple provider checks](./migration.md#check-the-apple-storage-providers)
and [Android provider checks](./android-providers.md) share the schema 0
read, failed upgrade and legacy edit scenarios. Each uses a disposable
store and tests the same TypeScript adapter.

## Large notebooks

Follow the [Notes measurement procedure](./measure-notes.md) for
1,000-note runs in Chromium and on the optimized Mac app. It verifies
the complete saved notebook after reopening and records timing and
memory separately for each host. Use the targets above for compatibility
with earlier clients.

## How recovery works

- **Browser** — The [test](../../../../apps/notes-native/exact3/web-test.mjs)
  serves React and Exact in turn at one disposable loopback origin. Both
  read the IndexedDB database `app.vezham.notes`, store `notebooks`, key
  `personal`. A write compares the previous notebook and saves the new one
  inside one read/write transaction. Close the browser context to discard
  its data. Service workers are blocked during this check.
- **Mac** — The [test](../../../../apps/notes-native/exact3/mac-test.mjs)
  lets the cached app create a schema-0 SQLite database in a temporary
  home. It closes the writer and checkpoints its WAL before copying.
  `VX_NOTES_DATABASE` points at the isolated copy. Opening it preserves
  schema 0. The first validated edit adds the generated revision column
  and saves the new notebook in the same transaction. The
  [SQLite module](../../../../apps/notes-native/exact3/modules/notebook/macos/Notebook.swift)
  compares the exact saved bytes under a write lock. A skipped write
  leaves the editor open. The old client can reopen schema 1 and update
  the body, so a rollback keeps edits made after the upgrade.
- **Scope** — These checks use synthetic notes. Do not point the override
  at an installed notebook. This pilot has no account service or cloud sync.
  The private mobile builds cover simulators and the Android emulator.
  Distribution remains outside the review. The original Native Go adapter
  stays pinned.

## Optimized Mac recovery

The SQLite provider checks the notebook table, primary key, column types
and virtual revision. The previous client writes only the ID and body,
so a writable revision column could fall out of sync. A database with
an unrelated user table such as `sqliteDrafts` must also show a storage
error. Treat either error as a reason to preserve the file for recovery.

The [test runner](../../../../apps/notes-native/exact3/mac-test.mjs)
requires a successful WAL checkpoint on the closed test notebook. It
makes separate copies for the success and failure paths. A trigger that
skips the first write must leave the draft visible, schema at version 0
and original body intact. A successful edit upgrades to schema 1. The
previous client then pins that note and the optimized app must reopen
it with the saved body and pin. A skipped later write must preserve that
version. Future and incompatible schemas must remain byte-identical.

On 28 December 2026 both [optimized builds](./mac-release.md#two-clean-notes-builds)
passed the expanded 73 steps in 12 launches. All four browser recovery
scenarios passed again. The earlier 59-step result below used the
development app before these extra checks.

### Current header check

On 28 December 2026 the header in `app.contract` at `a04b7b5b` had
`appearance="none"`. The previous `ba7ef17` Mac bundle predates this
change. The [local replay command](./mac-release.md#replay-a-local-rollback-without-compiling)
refused it before launch. The fresh Mac build stopped for disk space,
so the 73-step result above applies only to the earlier source.

At `9447766a` the cached **development** app matched all eight staged
inputs, including the current header. The signature, plan, module and
Contract control passed verification. AppKit passed 73 steps in 12
launches against disposable notebooks. The rollback client read the
converted copy and the original SQLite bytes were unchanged. The
[optimized build and replay](./mac-release.md#current-notes-header-and-both-optimized-mac-replays)
later passed the same 73 steps at `69a18011` and `50372792`.

On web, the Contract control and all four recovery checks passed with
the updated header. The compact draft survived resizing. The browser
saved offline, rolled back to React, upgraded again and preserved the
pin. Competing drafts, Trash, restore and rejection of a future schema
also passed. All 46 React production files matched the `837e4f68`
manifest before and after the run.

For hosted verification of the optimized app, use the [protected
Notes workflow](./mac-release.md#compare-two-builds-and-test-recovery-on-the-first).
It requires the reviewed private restore client and a separate build
of the same source.

## Check the lab handoff

Follow the [closed-copy rehearsal](./mobile-lab.md#rehearse-notes-with-closed-sqlite-copies)
to verify five clean launches using one disposable notebook. The
[AppKit target](./mobile-lab.md#repeat-the-notes-checks-on-macos)
checks the visible result of each action. The helper simulates a legacy
pin with SQL. Run the full recovery suite separately to exercise the
previous app itself.

## Local evidence on 28 December 2026

The browser exercised the compact editor, offline save, React recovery,
a pin made in React, folder and text filters, two competing drafts,
saving a separate copy, Trash, restore and refusal of a future notebook.
The Mac verification included an offline edit, a pin from the cached
client, readback in the new client, a simulated skipped write, rejection
of a future schema, creation, Trash and restore. The original SQLite
file matched the bytes saved before upgrading the copy.

Both Exact 3 Nx targets passed on Apple silicon. The browser completed
four recovery checks against the local React build. AppKit ran 59 steps
across nine launches, including a 390 × 640 preview of an unsaved draft.
The React suite passed all 14 end-to-end cases without retries.
All eight local unit tests across the product, React controls and web
app passed. The workspace audit reported 91.5 for maintainability and
100 for React Doctor. All 33 release tooling tests passed. See the later
[mobile evidence](./mobile-lab.md#standalone-app-results-on-28-december-2026)
and [independent build checks](./mac-release.md#hosted-samples-on-28-december-2026)
before considering distribution.
