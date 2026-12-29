# Connected Todos on Exact 3

## Scope

Use this local rehearsal of the [Exact 3 migration](./migration.md) with
disposable data. Each run covers an anonymous workspace and
[signed-in recovery](#signed-in-workspace-recovery) against the local
Go API. Keep the existing Exact 2 checkout, app IDs,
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

## Recovery results on 28 December 2026

All 31 SQLite and recovery tests and all 15 connected web checks passed.
The browser moved the offline queue from React through SQLite into
Exact 3 IndexedDB, survived a lost acknowledgement and returned to React.
A later upgrade preserved each workspace's pending edits. Interrupted
conversion left both originals intact. The browser ignored a delayed reply
after sign-out. Only the original account could retry the pending edit.

On macOS, `89ef4add` verified the retained `106f0d33` build against
the current app inputs. [Full rollback](./mac-release.md#repeat-the-checks)
passed 166 AppKit steps across 30 launches. The separate
[private service check](./mobile-lab.md#test-the-private-package-on-macos)
passed 46 steps across six launches. Two requests with the same
operation ID produced one Go change and one receipt. Both runs used
temporary copies. Neither required a rebuild or a production account.

After the web build identity checks changed, we ran all 31 local
recovery tests and all 15 browser checks again. At `d3696918` the
[web launch check](./measure-web-start.md) ran both Todos clients
with empty profiles. On macOS the [archive replay](./mac-release.md#replay-a-local-rollback-without-compiling)
at the same revision matched all 166 steps across 30 launches.
The replay report SHA-256 was
`b7383112c5000c3d6d80c9c0afc236740abf413889706530dd1fef618a6c5381`.
The replay used the original `106f0d33` app and a cached legacy client
for rollback. It adds no independent build.

These runs cover local test identities, the loopback API and disposable
data. Keep Exact 2 on hold. [Installed mobile recovery](./mobile-lab.md#hosted-recovery-totals)
passed on all four test targets. Real tenant access and independent
Mac release builds remain open.

## Reproduce locally

Start at the frontend root. Follow the [pinned host setup](./migration.md#run-the-local-pilot)
and keep its shell exports, including Chrome. Use the API built from the sibling backend checkout with Go 1.25
and CGO. Use [the matching local service](../connected-todos.md#local-ticket-expiry)
at `f4cd990` for the latest local run. Preserve older binaries
with their original evidence. The developer Mac needs no simulator.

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

The two local web builders [select a directory for the current filesystem](./measure-web-start.md#repeat-builds-after-a-remount).
Rerun the web targets after a remount. Keep older sites with their original
receipts.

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

For an optimized Mac build use the [release rollback target](./mac-release.md#rehearse-a-todos-release-rollback).

The [runner](../../../../apps/todos-native/exact3/connected/run.mjs)
stages the actual shared source in the ignored target directory, checks
the pinned Exact revision and builds the selected hosts locally. The Mac
test also builds the Exact web site for the cross-client check. The two
tests use separate loopback servers, random ports, fresh browser contexts
and private temporary directories. They stop their own services and remove
their test stores on exit. The first Swift module build can require a
separate native host build even after the in-memory pilot passes.

The [standalone account build](../connected-todos.md#verify-standalone-apple-databases)
creates a separate database per environment, account and workspace.
The following path overrides apply only to the disposable lab app.

The lab Mac executable expects `VX_TODO_DATABASE` to be the resolved absolute
path to the migrated copy. The Swift module opens SQLite with
`SQLITE_OPEN_NOFOLLOW`. The runner resolves the private directory before
launching the app. For a manual probe, resolve the whole path with
`realpath`, including a possible `/var` or `/tmp` alias.
`VX_TODO_PORT` selects a loopback port above 1023. The test runner sets
both. Starting the development binary by itself
does not select an installed user database. The web module calls relative
API URLs. Its database is scoped to the test origin.

The [Android rehearsal](./android-providers.md) exercises the same
signed-in TypeScript adapter with Kotlin, AndroidX SQLite and Go.
It keeps the database under a temporary path and verifies ownership of
a retried operation after rollback.

## Check task controls across hosts

The [shared Contract](../../../../apps/todos-native/exact3/connected/app.contract)
uses a checkbox on web and Mac. Exact's UIKit host rejects that input.
The iOS branch uses a 44-point pressed button with the task title as its
accessible name. It sends the new completion flag and the same workspace
epoch, task ID, base version and pending operation as the checkbox.
The visible Delete action remains available on each host.

The [control case](../../../../apps/todos-native/exact3/connected/controls.test.contract)
checks complete, reopen, delete, locked rows and the period while a save
is pending. It runs before the web and Mac recovery scenarios and in
the [iOS engine check](./migration.md#check-the-ios-controls-locally).
Use the recovery scenarios for database and network evidence.

On 28 December 2026 the uncached checks at `b4b17a2` passed on this Mac.

| Check    | Result                                                                                                                                                                                             |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SQLite   | All 21 migration and recovery checks passed, including refusal of open journals and changes to the source during conversion.                                                                       |
| Chromium | The control case and 11 recovery scenarios passed. The client retried one identical operation after a lost acknowledgement and preserved the queued edit through React rollback and re-upgrade.    |
| AppKit   | The control case and 163 development steps across 29 launches passed. A browser reopened a completed Mac task. Both private queues survived rollback and only the original accounts replayed them. |

The test used the local Go API and disposable identities. The cached client
opened the old schema for comparison. The Exact 2 compiler stayed on hold.
The [optimized build comparison](./mac-release.md#repeatable-todos-rollback)
applies to its recorded revision. Repeat it before promoting this change.

At `f18bd9b` the 21 SQLite checks passed again. All eight web inputs and
all eight Mac inputs matched the builds tested above. The Mac bundle
still exposed the expected seven operations. The [mobile build checks](./mobile-lab.md)
use the same TypeScript rules. The [installed simulator runs](./mobile-lab.md#standalone-app-results-on-28-december-2026) cover recovery separately.

## Measure sync and long lists

The [Exact 3 performance rehearsal](./measure-todos.md) checks two accounts,
101 offline edits, repeated sync and a 1,000-task list. The migration
target now runs seventeen converter tests, three recovery checks that reject
inconsistent data even when client counts match and an ordered launch
check for the optimized Mac rollback. Two more tests validate the
scroll windows and reject incomplete timing reports. All 23 passed at
`6dfc7a9`. On the same revision Chromium passed the control case and
all 11 recovery scenarios. The optimized Mac client passed the 163
recovery steps across 29 launches.

All three [optimized samples](./measure-todos.md#optimized-results-on-28-december-2026)
passed. To repeat the rollback path separately, use
the [Mac recovery target](./mac-release.md#rehearse-a-todos-release-rollback)
and the web target in [Reproduce locally](#reproduce-locally).

The virtualized task list shares the same keyed rows on both platforms.
Review conflicts in the separate scroll area above the tasks. Use the
visible Delete button on either host. The [staging helper](../../../tools/native/exact3-stage.mjs)
also maps the same guarded operation to a Mac row swipe. The browser
compiler does not accept that attribute. The automated check completes
and deletes the final task after scrolling through all 1,000 titles and
verifies the task ID and both base versions in each queue.

## Convert and roll back a disposable copy

Close all clients and keep them stopped until the copy finishes. Use a
consistent SQLite backup in a private local directory. Keep journals,
write-ahead logs and shared-memory files together with their original
database. If any remain, let the owning client recover the store and
produce a clean backup before retrying. Deleting a journal or copying
only the main file can lose committed changes. Keep databases and
browser state out of Git.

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

Use a regular source file with a single link and a fresh destination.
The converter rejects a journal, WAL or shared-memory file at either
path. It opens a private snapshot so SQLite can create any required
WAL files away from the original. It checks the source's file identity,
size and timestamps after copying and again just before publishing.
A change aborts the transfer. These checks cannot lock out a writer
that starts later. Keep the clients closed. On macOS the new file is
private to its owner (mode `0600`) from creation.
The converter checks the source bytes for UTF-8 loss before parsing a
snapshot, rejects incorrect generated scope values, and requires a
strict snapshots table with the expected column constraints for schema 2.

To undo an upgrade after editing, stop the new app and export the latest
candidate using `rollback`. Use that schema-1 copy in an isolated restore
client. Reopen it and compare the queue, operation IDs, remote versions,
blocked changes and cursor. Re-upgrade the restored copy into a new
destination. Reverting to the original pre-upgrade file would lose later
offline edits. A local rollback does not undo writes already accepted by Go.

### Recover after the converter stops

A stopped converter can leave two names for the same verified database.
For example, `connected-v2.db` and `connected-v2.db.<uuid>.partial` can
both point to one file. Normal upgrade and rollback refuse hard links
because a write through the other name could hide a pending journal.

Close all clients and preserve both names and any SQLite sidecars.
Use the published name as input to `recover`. Choose a **new** output.
For an interrupted upgrade, run this from the frontend root.

```sh
tool=apps/todos-native/exact3/connected/migrate.mjs
node "$tool" recover "$scratch/connected-v2.db" "$scratch/recovered-v2.db"
```

For an interrupted rollback, use `restored-v1.db` as input and a fresh
`recovered-v1.db` as output. Recovery keeps the published schema.
Check the reported version and workspace count, then verify the tasks,
pending operations, conflicts and cursor in the recovered copy before
resuming sync. Continue from that copy. Both original names stay intact.

| What is present                                          | Next step                                                                                                 |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Only a partial file                                      | Keep it aside. Retry the original conversion from the last verified closed source into a new destination. |
| A complete single-link file                              | Verify the store normally. A successful conversion usually leaves this state.                             |
| The published file and one matching temporary hard link  | Use `recover`. It checks both names before copying and again before publishing.                           |
| A journal, WAL or shared-memory file beside either name  | Stop. Let the owning SQLite client recover its transaction. Preserve all sidecars.                        |
| Other links, an invalid database or an unexpected schema | Keep the files for investigation. Use a verified backup and reconcile pending edits.                      |

The [interruption test](../../../../apps/todos-native/exact3/connected/interrupted.mjs)
exits a child process after SQLite has committed and the converter has
published the new file, before it removes the temporary name. At `1355fc18`,
28 migration and recovery checks passed, including a live writer using
the temporary name. Recovery refused the active transaction and read
the latest cursor after commit. The 15 web checks covered both directions
with a lost acknowledgement and three snapshots. The [Mac replay](./mac-release.md#interrupted-conversion)
also exercised both directions. The test covers a process exit on
disposable data. Power loss and damaged storage require separate testing.

## Check a browser transfer

Use a disposable browser profile for each client. Close other tabs and
stop writes before exporting. Select the origin and profile that last
held the edits. The [transfer tool](../../../../apps/todos-native/exact3/connected/web-copy.mjs)
accepts these IndexedDB stores.

| Client  | Database          | Version | Value and index                                                              |
| ------- | ----------------- | ------: | ---------------------------------------------------------------------------- |
| Exact 3 | `vx.todos.exact3` |       1 | JSON text with no secondary index                                            |
| React   | `vx.todos.lab`    |       2 | Object with a unique `byScope` index on account and workspace, in that order |

Both require a single `snapshots` store with explicit keys. Export
refuses a missing source and leaves the origin unchanged. A valid,
empty store still exports zero rows. If the source is missing, check
the selected profile and origin before opening the app. Opening the
app can create a new empty database.

Import into an empty destination. The tool checks for duplicate
workspaces, reads every key and value back in the same write transaction
and aborts the entire batch on a mismatch. It then reopens the store
and compares all decoded snapshots. A blocked upgrade stops the
transfer. Close the other tabs and retry from the preserved copy.

On 28 December 2026, Chromium reproduced two false successes. Exporting
a missing Exact database created an empty one. Restoring to a React
database without `byScope` wrote a row that the client could not open.
At `f8b2b09b` the [transfer checks](../../../../apps/todos-native/exact3/connected/transfer-check.mjs)
confirmed both refusals. An interrupted upgrade left version 1 intact.
A deliberately corrupted second write left zero rows in the destination.
All 13 browser checks and 23 migration and recovery tests passed.
The independent cases ran concurrently at `9dd84ee5`. All 13 checks
passed again. The workspace audit passed and React Doctor reported
zero errors and zero warnings.

### Repeat the handoff after a sign-in change

On 28 December 2026 at `66d3ba03` all 23 migration and recovery tests
and all 13 Exact web checks passed with the updated React client.
The [workspace navigation tests](../connected-todos.md#leave-during-sign-in)
passed before the handoff. In a separate [PWA rollback](../connected-todos.md#recover-a-signed-in-workspace)
to `4ee77cd`, only the owner could replay the queued edit. The restored
client retried the original operation once and upgrading again sent no
new write. The candidate and restored web payloads had normalized digest
prefixes `df699a97bf98` and `a7bc8c76b42e` respectively.

The [local Mac replay](./mac-release.md#replay-a-local-rollback-without-compiling)
matched all eight staged inputs to the optimized `106f0d33` app. It
passed 166 steps across 30 launches. Both private queues survived
SQLite rollback and each owner replayed only their own edits. This
reused the verified binary. Independent compilation remains open.

## Recognize a damaged store

A successful conversion checks a particular file at a particular time.
The Mac app checks the current layout again inside the transaction that
reads or writes the snapshot. It checks the application marker, version,
encoding, strict table and column layout, including the virtual scope
key. It reads the full byte count and refuses invalid UTF-8, embedded
zero bytes and empty bodies. A successful write must read back under
the same key and generated scope before commit.

The [shared snapshot reader](../../../../packages/vx/products/todos/src/connected.ts)
checks the scope, cursor, task IDs, versions, times, pending edits and
rejections before the client uses a stored record. Operation IDs must be
unique across pending edits and confirmed receipts in that workspace.
Each later edit must follow the previous version for its task. An edit
awaiting conflict review can still refer to an older shared version.

A missing key starts an empty workspace. For an existing record, an
invalid value stops the operation. React checks the record during the
IndexedDB upgrade and at each read and write. Exact 3 uses the same
rules in [its adapter](../../../../apps/todos-native/exact3/connected/app.ts).
Stop sync and close the clients before investigating a storage error.
Keep the original file or browser profile. Restore a verified backup
to a separate location and reconcile any pending operations before
resuming sync. Assigning a new operation ID can duplicate a write the
server already accepted.

### Duplicate operation recovery on 28 December 2026

With two disposable tasks sharing an operation ID, the previous Exact
web and React clients each sent two mutations. Each fresh Go database
recorded one change. The converter already rejected the damaged record.
The client fix in `bc85b64` covers damage that occurs after conversion.

The [browser test](../../../../apps/todos-native/exact3/connected/damaged.mjs)
writes directly into seven fresh IndexedDB contexts. It covers blank
and null values in Exact, null and undefined values in React, and a
repeated operation in Exact and both React schema versions. The damaged
version 1 store stays at version 1. Each case must hide editing and
Sync, preserve the stored value and make zero API requests.

An eighth case at `837e4f68` damages the React store while a user is
typing. The test verifies that Sync stops before its next API request.
The error screen hides stored titles and keeps the unsaved text visible
for copying. Copy that text before closing the tab. The browser test
reads the damaged record back and confirms it has not changed.

The [Mac test](../../../../apps/todos-native/exact3/connected/mac-test.mjs)
modifies five separate SQLite copies after conversion. It checks an
extra user table, a plain column in place of the generated key,
trailing data after a zero byte, invalid UTF-8 and the repeated
operation. The client must show the storage error and hide the draft
and Sync. Each file must match its original test bytes after exit.

At `106f0d33` all 44 shared tests, 23 migration and recovery target tests
and 64 release tests passed. Chromium passed the controls and 11 recovery
scenarios. The React PWA passed seven connected and four signed-in checks.
The generated TypeScript client matched the Go schema at `436aef2`.
The [optimized Mac run](./mac-release.md#todos-queue-integrity) covered
the two private queues with disposable local identities. The iOS compiler
and control checks passed. Later [mobile tests](./mobile-lab.md#hosted-recovery-totals)
covered SQLite recovery with local accounts. Production sign-in remains open.

## Two accounts across Mac and web

Run the [connected targets](#reproduce-locally) with the local Go fixture.
The Mac target also opens Chromium. It tests one transfer in a disposable
directory, separate from the standalone web scenarios.

1. Alice creates a task offline on Mac. Go accepts it in North, but the
   response is dropped. Alice's queue still holds the original operation ID.
2. [Chromium](../../../../apps/todos-native/exact3/connected/workspace-web.mjs)
   imports the Mac snapshots into a fresh IndexedDB store. Bob signs in
   to an empty North view and sees the shared task only after pulling it
   from Go. He adds a second task while offline.
3. The [Mac test](../../../../apps/todos-native/exact3/connected/workspace-mac.mjs)
   exports the three scoped snapshots into a new SQLite file. The cached
   client opens a schema-1 rollback without showing any private titles.
   The next upgrade must reproduce all three bodies and require sign-in.
4. Alice retries her operation. Her restart must leave Bob's queue intact.
   Bob signs in and syncs his browser draft. His restart must issue no
   further writes. Alice's South snapshot must stay unchanged.
5. [Check the service database](../../../../apps/todos-native/exact3/connected/recovery.mjs).
   North must have exactly two rows, two ordered changes and two receipts.
   Each receipt must match the original account, operation ID and saved
   task. Check that the original Mac snapshot, browser export and
   rollback copy each retain their own contents.

### Storage checks on 28 December 2026

The web change in `43d5454` and the Mac changes in `2bef8aa`
passed 21 migration and recovery tests and 50 release tests. The
[damaged-store cases](#recognize-a-damaged-store) are part of the
connected targets. Chromium passed all nine scenarios, including
rollback to React and recovery after a lost acknowledgement.

The development and optimized Mac clients each passed 159 scripted
steps in 28 launches. Four storage failures account for 12 steps.
The remaining 147 cover anonymous and signed-in migration, offline
edits, conflict resolution, two-account sync and rollback. The
[optimized run](./mac-release.md#todos-storage-checks) used a fresh
local build. The Go fixture used disposable identities and data.

### Local verification on 28 December 2026

The migration guard at `4fbec9e` and the two-account test at `b5a6e59`
passed against the pinned Exact 3 checkout and the local Go service.
Before the fix, a pending SQLite write could leave the destination at
cursor 1 while the source committed cursor 2. Both directions now refuse
the open journal and pick up the latest commit on retry.

| Check                  | Result                                                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| SQLite and recovery    | 20 passed, including six new cases for pending writes in both directions, WAL handling, linked files and a late commit.                  |
| Shared rules and React | 35 shared tests, two React tests and both type checks passed. Nx project references passed `pnpm nx sync:check`.                         |
| Go                     | The generated client matched the API schema. Replay through cursor 107, scoped receipts, access revocation and account switching passed. |
| Web                    | All eight anonymous and signed-in scenarios passed in Chromium.                                                                          |
| macOS                  | Each build passed the same 147 steps across 24 launches, with 55 anonymous steps and 92 signed-in steps.                                 |

These checks reused the development app and a temporary ad hoc copy of
the [optimized app from `0a8c9e7`](./mac-release.md#local-evidence-on-28-december-2026)
on one Mac. All eight staged app inputs matched current source in both
builds. The optimized executable, symbols and original bundle were
verified again. The converter and browser checks ran from the working
tree. The first manual development probe used the unresolved macOS
temporary path and timed out. The full run passed with the resolved
path used by Nx. Earlier results below describe the suites at the time.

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

The initial checks above used a single anonymous workspace and closed
clients during the database transfer. Keep customer stores untouched.

## Signed-in workspace recovery

The same two Nx targets run the reference case first and then start a
fresh Go process with a separate database and access file. The browser
uses `/reference` for anonymous data. The Mac test selects the same
behavior with `VX_TODO_REFERENCE=1`. The default Exact 3 screen presents
Alice in North, Alice in South and Bob in North. These identities belong
only to the [loopback fixture](../../../../vx/tools/native/workspace-fixture.mjs).

Check the [workspace contract](../connected-todos.md#verify-the-go-workspace-contract)
against the backend before running the two host targets. Keep the tool and binary exports from [the setup](#reproduce-locally).

```sh
pnpm nx run @vx/todos:test-workspace-contract --skipNxCache
pnpm nx run @vx/todos:check-workspace --skipNxCache
pnpm nx run @vx/todos:test --skipNxCache
pnpm nx run @vx/todos:test-connected-go --skipNxCache
pnpm nx run @vx/todos:test-workspace-go --skipNxCache
pnpm nx run todos-native:test-exact3-connected-web --skipNxCache
pnpm nx run todos-native:test-exact3-connected-mac --skipNxCache
```

The [generated client](../../../../packages/vx/products/todos/src/generated/workspace.generated.ts)
builds every workspace route. The web and Swift providers keep a short-lived
ticket in memory for one session. Each login also gets a new identifier
that cannot authenticate a request. Contract passes that identifier back
with every edit. The provider checks it again before returning a response
or changing the store. A new login must prove read access to Go before it
can display local tasks. Sign-out clears the displayed draft and detaches
the ticket even when the server cannot be reached. It preserves unsent edits
under the original account and workspace.

The local test broker can issue a fresh grant to a previously revoked test
account. The 401 and 403 cases check that the old session stops and a new
sign-in is required. They do not establish production identity policy,
token renewal or removal of local data from a shared device.

### Go service compatibility on 29 December 2026

The [local setup](#reproduce-locally) passed with the Go proof branch at
`f4cd990`, Exact `c4ad1946` and the React Todos production bundle from
`e5d8315a`. All 33 migration tests passed. Both Contract suites completed,
reopened and deleted a task. Web verified cross-client transfer, rejected
invalid snapshots before sync and recovered pending writes after rollback.
The macOS development run recorded 166 AppKit steps in 30 launches.
It exercised workspace changes, expiry, denial and recovery through SQLite.
Keep `AR` unset for the default archiver or point it to a working archiver
executable if your build environment sets it.

Only the [React provider test](../connected-todos.md#verify-provider-logout)
used OpenID Connect. These Exact hosts used local tickets. The latest
service still needs native credential and mobile testing. The existing
optimized archive remains paired with its original Go binary.

### Recheck access during sync

Run the [broker tests](../connected-todos.md#when-access-ends-during-sync)
alongside the host checks when changing the session lifecycle. Expiry
before dispatch and revocation after Go commits a write can both leave
an edit in the queue. The owner should retry with the same operation ID.

On 28 December 2026 at `d766130d`, the client check against the Go schema,
44 shared TypeScript tests and 28 migration and recovery tests passed.
Chromium passed 15 Exact 3 checks and 13 React checks. The
[optimized Mac replay](./mac-release.md#replay-a-local-rollback-without-compiling)
used the verified archive from `106f0d33`. It passed 166 steps across
30 launches, including the browser handoff, rollback and restart.
This run reused the binary and exercised disposable local accounts.

### Validate access before showing cached tasks

On sign-in the [shared client](../../../../packages/vx/products/todos/src/connected.ts)
requests the first page from Go before opening the workspace. This check
does not advance the stored cursor. An empty page must keep the requested
cursor and report no further pages. A nonempty page must advance by at
least the number of returned tasks. The client checks the page, every task
and conflict responses against the expected fields, including both creation
times on server rows. A successful write also has to match the queued
task's ID, version, title, flags and original client creation time. A
malformed reply leaves the operation available for retry under the same ID.

To exercise the failure, the local fixture returns a negative cursor on
one successful read after the owner has saved a private task offline.
The picker must stay visible, the task must stay hidden and the stored
queue must remain unchanged. The server must receive no write during
that attempt. The next valid session can resume work.

On 28 December 2026 the shared client (`b6ed681`) and host checks
(`bc72ee4`) passed with local identities and the pinned Go fixture.
Both Go integration targets and the generated client check passed.
Chromium passed 11 connected scenarios, including the invalid first page
in Exact 3 and after rollback to React. The separate React PWA tests
covered a cold offline reload and account switching. The
[optimized Mac check](./mac-release.md#todos-sign-in-and-rollback)
ran the same access failure with a private edit in SQLite. The failure
is synthetic and tests client behavior. The Go service still has to
authorize every request.

### Evidence from 28 December 2026

The signed-in checks used frontend `4978a0d` and the same pinned Exact and Go revisions as the anonymous run.

- **Go** — The schema check and four workspace scenarios passed. They
  covered role enforcement, denied reads, repeated operation IDs in
  different workspaces and switching during an accepted write.
- **[Browser](../../../../apps/todos-native/exact3/connected/workspace-web.mjs)** —
  Four signed-in checks passed alongside the four anonymous checks.
  An unsent North task stayed hidden from Bob and from Alice in South.
  HTTP 403, HTTP 401, automatic expiry and reload all returned to the
  picker. The React restore read three scoped snapshots and replayed a
  lost receipt under the original operation ID. A separate check delayed
  an accepted response until sign-out. Only Alice in South could retry
  that write, and the server cursor advanced once.
- **[Mac](../../../../apps/todos-native/exact3/connected/workspace-mac.mjs)** —
  The signed-in suite passed 78 scripted steps over ten launches.
  The cached anonymous client opened a schema-1 copy without showing
  private tasks. Every snapshot body matched after closing it. The
  upgraded Mac required a new login and retried the same pending write
  once. Bob saw one shared North task in Chromium and no South task.
  The original 55 steps over 12 launches also passed.
- **Build comparison** — Both local targets independently assembled the web
  preview. A third build used a clean export of the eight build inputs
  from the same commit. All five file names and contents matched without
  normalization. All three builds shared this Mac and toolchain.
  Independent release runners still need to verify distribution artifacts.
- **Privacy assertion** — The [migration tests](../../../../apps/todos-native/exact3/connected/migrate.test.mjs)
  now reject an empty private fixture and any restored view containing a
  pending or confirmed title. All six tests passed.

### Additional migration checks

On 28 December 2026 all nine migration tests passed. The three additional
cases covered access permissions and stale SQLite files, invalid UTF-8 in
a title, and misleading schema markers or generated scope keys. The
invalid input retained its original bytes and produced no output file.
The browser replay and restore checks passed again with these guards.

A tenth regression check covers user tables such as `sqliteDrafts`. The
converter ignores only SQLite's reserved `sqlite_` prefix. An unexpected
table now stops both upgrade and rollback before any output is created.
Both source files remained byte-identical in the test.

### Repeat on the shared Exact 3 runner

The [workspace runner](../../../tools/native/exact3.mjs) now checks the
same pinned checkout and JSON reports for both products. On 28 December
2026 the connected browser passed all eight scenarios and the rebuilt
Mac app passed 133 scripted steps in 22 launches. The Mac build started
before the converter change. A second full run against the same app
and the converter from `c70c16b` passed all 133 steps. Both runs used
fresh stores and isolated test accounts.

The five files in both connected web outputs matched the earlier clean
source export. The two local Mac development executables had the same
size (46,033,888 bytes) but different SHA-256 digests. Treat this as
functional verification only. Investigate the native build differences
and compare release artifacts independently before promotion.

After the staging refactor in `ef8aea2` and the schema check in
`2db15f4`, all three uncached Nx targets passed again. The ten converter
tests and eight browser scenarios passed. The rebuilt AppKit client
completed 55 anonymous steps across 12 launches and 78 signed-in steps
across ten launches. Both sets of five web files matched the clean
export. The earlier Mac client used isolated, disposable stores for rollback.

[Two optimized Mac builds](./mac-release.md#two-clean-builds-with-rollback)
at `03081bc` matched all app files and passed the same 133 steps each.
The [later comparison](./mac-release.md#repeatable-todos-rollback) at
`5930ca1` also covered the second queue, damaged stores and failed
sign-in. Both copies passed 163 steps each on one Mac.

The separate in-memory browser test timed out once while Chrome was
creating its first context during a concurrent build. Both engine cases
and both browser cases passed when the target ran separately.

Keep the [release gates](../rollout.md#9-verify-signed-in-workspaces)
open for a real non-production tenant, platform credential storage,
renewal and revocation through the approved provider, and standalone
mobile builds. No production accounts, signing changes or installed
databases are required for this rehearsal.
