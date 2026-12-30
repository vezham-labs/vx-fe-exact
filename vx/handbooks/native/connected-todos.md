# Connected Todos reference

For the separate Exact 3 pilot, follow the [SQLite and IndexedDB recovery rehearsal](./exact/connected-todos.md) and [signed-in workspace checks](./exact/connected-todos.md#signed-in-workspace-recovery). The original connected targets below remain on the pinned Exact 2 host.

Use this design for the [connected milestone](./rollout.md#5-add-a-connected-todo-variant).
Use the [in-memory Todos app](./exact/README.md#how-todos-works-today) for
fast checks of edits, remaining counts and Native Go switching. Keep it
runnable without a server. The connected variant adds durable writes and
cross-client sync in a dedicated product build.

## What to reuse

| Reference revision                                           | Keep                                                                                                                   | Change for Vezham Native                                                                                                                                                                                       |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `27-vx-fe` at `6a4d578`, `packages/todo-sync/src/index.ts`   | Overlay queued edits on confirmed rows, hide deleted rows, merge only newer versions and resume from a cursor.         | Move the pure rules into [`@vx/todos`](../../../packages/vx/products/todos/src/index.ts). The original module opens IndexedDB and a BroadcastChannel at import time. Keep browser dependencies in the web app. |
| `27-vx-fe`, `apps/todo` and `apps/todo-e2e`                  | IndexedDB transactions, cross-tab notifications, a single sync writer, offline shell and Playwright failure scenarios. | Use `@vezham/react` and local CSS. Adapt the generated service worker configuration to cache the versioned app shell and exclude API responses. Exercise the production PWA offline.                           |
| `27-vx-be` at `693463e`, `apps/todo-api`                     | Go mutation handler, atomic record and change feed writes, replay detection, pagination and race tests.                | Keep the Go service in the backend repo. Use SQLite as the local test fixture. Add a versioned API, authentication and workspace boundaries before sharing a service.                                          |
| `vx-ark` at `2eebd886`, `apps/todo-apple` and `preview/todo` | SwiftUI layout, toolbars, editor continuity, atomic local saves and Swift smoke scenarios.                             | Use Swift as the Apple behavior reference. Express product UI in Contract and share the TypeScript rules with React. Keep native storage and platform controls behind adapters.                                |

The Apple checkout was named `27-vx-apple`. The source, tests, 15 preview
images and license are recoverable from the pinned Ark revision even after
the app leaves its default branch. Keep a separate archive before pruning
history. The Swift app uses test bundle IDs, a loopback URL and its own OS
minimums. Keep the [Vezham product manifest](../../../apps/todos-native/app.json)
authoritative for Exact builds.

The default loopback example serves one unauthenticated workspace.
For account switching use the [v1 workspace fixture](#exercise-disposable-identities-on-web-and-macos).
Keep both modes on disposable test data.

## Separate product rules from runtime access

- **Product team** — Keep title validation, completion, remaining counts,
  draft versions, optimistic changes and conflict decisions in `@vx/todos`.
  Inject IDs, timestamps and I/O. Keep numeric fixture IDs local to the
  in-memory example. Connected records use permanent UUIDs.
- **Web team** — Open IndexedDB on the client, scope it per account and
  workspace, coordinate tabs with Web Locks and notify them after commit.
  Trigger sync on a save, reconnect or foreground transition. Keep manual
  refresh and show local storage errors separately from a failed upload.
- **Native team** — Let `app.ts` connect the Contract view to the same rules.
  Prove the storage adapter can atomically commit confirmed rows, pending
  edits, conflicts and cursor across restart. Use a platform store if the
  available Exact storage cannot guarantee this. Resume sync on foreground.
- **Platform team** — Keep Native Go on synthetic data. Its
  [catalog](../../../apps-internals/native-go/tools/catalog.mjs) transfers
  the Contract, `app.ts` and one optional product entry. Its
  [receipt check](../../../apps-internals/native-go/tools/previews.mjs)
  requires empty grants. Use a dedicated build for networking, persistence
  and account tests. Verify a reachable test service from each host. On
  the mini, loopback points back to the mini itself.
- **Service team** — Generate client types and methods from the Go service's
  [OpenAPI contract](./README.md#client-and-service-contracts). Keep platform
  transport separate. Enforce membership and permissions on every read,
  write and replay. Scope records, operation receipts and feed cursors to
  their workspace. Prevent a pending upload from crossing an account switch.

## Sync protocol

1. Persist the edit before reporting a local save. Assign a stable
   `resource_id` to the task and a new `operation_id` to each intentional
   change. Keep the original payload and operation ID for retries. Serialize
   dependent writes per task and allow unrelated tasks to progress.
2. Send `POST /api/mutations` with `base_version` zero on creation. For
   updates, check the revision captured when editing began. Preserve queued
   predecessors when several offline edits depend on one another.
3. In one server transaction, validate the revision, store the updated row
   or deletion marker, append the change and record the operation digest
   and response. Return the original response for an identical replay.
   The reference returns `422` when the same operation ID carries different
   data and `409` with the current row for a stale write or deleted task.
4. On acknowledgement, remove only the acknowledged operation and merge
   newer versions. Pause a conflicting task and keep the draft available.
   Offer the server version or an explicit reviewed edit with a fresh
   operation ID. Create a new resource for a replacement task.
5. Fetch `GET /api/changes?after=<cursor>` until `more` is false. Commit each
   page and its cursor together. Retain deletion markers so an offline client
   cannot restore removed tasks. Bound retries for transport failures and
   surface permanent validation failures without blocking the whole queue.

### Stale drafts in the original web and Swift references

Open a title at revision 1. While the editor stays open, receive revision 2
from another client. Saving the old draft must preserve both versions for
review. The web reference reads the latest local version in `edit` and the
Swift store does the same in `save`. Both can label a stale edit as current,
so the server's revision check alone cannot protect the newer title.

Capture the editor's initial revision and pending operation identity. Compare
them with current state in the local write transaction. If the underlying task changed,
retain the draft and surface the conflict before enqueueing. An acknowledgement
of the same pending edit alone should preserve the draft. Repeat with a
remote deletion and with a second local tab. Send a still-valid base version
to the server to cover changes that have yet to arrive locally.

### Review a rejected change

When the server rejects a write, that task stops uploading. Other tasks
can still sync. React and Contract both read the last queued change and
the latest shared version from the active account and workspace. A local
deletion hides the normal row, so its review appears separately and the
empty message stays hidden. The review survives a restart.

Choose **Discard local changes** to remove only the queued edits for that
task. The client checks the first rejected operation ID and shared revision
again inside the store update. If either changed, the old decision has no
effect. Review the current versions before trying again. A successful
discard keeps the shared task or its deletion marker and sends no replacement
write. To apply a different change, start a new edit on the current task.

## Repeat the TypeScript and Go check

The in-memory smoke app remains independent. The connected queue lives in
[`@vx/todos/connected`](../../../packages/vx/products/todos/src/connected.ts).
With Node 24, the sibling Go checkout at `20838e7`, Go 1.25 and SQLite's
C compiler dependencies available, run these commands from this repository.

```sh
scratch=$(mktemp -d)
(cd ../27-vx-be/apps/todo-api && go test -mod=readonly -count=1 -race ./... && go build -mod=readonly -o "$scratch/todo-api" .)
TODO_API_BIN="$scratch/todo-api" pnpm nx run @vx/todos:test-connected-go --skip-nx-cache
```

Only supply a trusted local executable. The test starts the service on
loopback and removes its disposable SQLite database when it exits. It
serializes the two Node clients' snapshots and restarts the Go server
to exercise replay. The API does not authenticate these clients.

On 16 December 2026 (IST), the Go race tests and two consecutive client
runs passed. They verified a single insert after a lost response, rejection
of modified replays, stale draft recovery, conflict review, deletion and
convergence after two pages of 100 and 1 entries.

The shared `syncTodos` loop also passed against the Go reference. It read
the two pages, lost a creation receipt and retried the same operation
after a client and server restart. The clients converged at cursor 107.
All 23 product tests passed, including edits arriving during upload, a
late receipt after sign-out and a failed page commit.

Run one loop per account and workspace under a single writer lock. Supply
a session check that becomes false permanently when that session ends.
Each store update must read the latest state and commit the transform in
one transaction. The default cycle allows 32 writes and 32 pages. Schedule
a follow-up when the result has `more` set. A network failure leaves
unacknowledged entries available for retry with their original IDs.

## Run the connected web preview

Set `TODO_API_BIN` to the absolute path of the trusted Go binary from the
previous section. With Chromium installed for Playwright, run the checks
or open a local workspace.

```sh
export TODO_API_BIN="$scratch/todo-api"
pnpm nx run todos-e2e:test-connected --skip-nx-cache
pnpm nx run todos-e2e:serve-connected
```

The `serve-connected` target prints a loopback URL ending in `/connected`. Stop it
with Control-C. Both commands use the production web build and a fresh
disposable Go database. Use synthetic data in a private browser window.
The server removes its database on shutdown. Close the private window to
discard local storage. The regular session-only example remains at `/`.

The browser stores one snapshot per account and workspace in IndexedDB.
A Web Lock serializes sync cycles, and BroadcastChannel tells other tabs
to reload committed state. Only the public shell and hashed assets are
cached by the scoped service worker. The test server supplies the asset
list. An offline edit that fails with HTTP 409 remains visible for review
after reload. The user can discard the local chain. An open draft made
stale by a refresh can instead be saved as a new task.

The status element reports `data-offline-ready="true"` only while the
activated service worker for the loaded connected module controls this
tab. A previous build can still control a tab after registration succeeds.
The eighth browser check keeps the page open, switches to a worker with a
different build identifier and verifies that readiness turns off. It then
restores the original worker and verifies that readiness returns. This flag
tracks the web shell. The sync status separately describes unsent edits.

On 16 December 2026 (IST), Chromium passed all six scenarios against the
Go reference. These covered offline creation and reload, a lost response
and retry, a remote completion during editing, deletion after restart,
conflict review after reload, and a second tab at 360 pixels. The two
browser contexts had separate storage. They used a single unauthenticated
workspace.

On 26 December 2026 revision `6d4b368` passed seven Chromium scenarios.
The added case deleted a completed task offline while the second browser
renamed it. After reload, the first browser showed both versions and kept
the shared title and completed status on discard. The server cursor did
not advance. [The Mac rehearsal](./connected-mobile.md#rehearse-the-todos-scenario-on-macos)
also checked isolation during account and workspace switches.

## Rehearse a web rollback

Use the **restore client at `edfbce6`** and the **migration at `ffe6dc8`**.
The connected web preview upgrades `vx.todos.lab` from IndexedDB 1 to 2.
It adds a unique `byScope` index on the account and workspace without
changing primary keys, cursors, rows or queued operations. The restore
client creates version 1 on first use and can reopen version 2 after a
rollback. Earlier clients that request version 1 cannot open version 2.

Build the two trusted revisions separately with their frozen dependencies.
Set `evidence` to the same absolute directory outside both checkouts.
For each revision run the following from its checkout, setting `slot` to
`previous` for the restore client and `candidate` for the migration.

```sh
mkdir -p "${evidence:?Set evidence}/${slot:?Set slot}"
test ! -e "$evidence/$slot/todos" &&
  NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1 \
    pnpm nx run todos:build --skipNxCache &&
  cp -R apps/todos/.output/public "$evidence/$slot/todos"
```

Run the test from the **candidate** checkout with `TODO_API_BIN` set as
above. It rejects identical connected modules, links and leaked compiler
output. It serves the two public directories on one loopback origin and
uses disposable Chromium profiles and a temporary Go database.

```sh
export TODO_ROLLBACK_PUBLIC="$evidence/previous/todos"
export TODO_CANDIDATE_PUBLIC="$evidence/candidate/todos"
pnpm nx run todos-e2e:test-rollback --skipNxCache
```

1. Seed a task on version 1. Leave a draft open in that tab. Load the
   candidate in a new tab, verify its route and worker, and check the
   version 2 index and original snapshot. The old tab stops syncing and
   displays its unsaved text for copying.
2. Save an edit offline and reload. The complete queue must survive and
   the server cursor must stay at one.
3. Switch back to the restore client without clearing storage. Drop one
   successful mutation response. Check that the client retries the same
   operation ID, the server advances once and the empty queue and version
   2 index survive another restart.
4. With separate profiles, check that a blocking tab, a mismatched scope,
   a missing index or a future database version leaves the queued edit
   untouched and sends no API request.

### Verify the retry after a lost response

The [Nx target](../../../apps/todos-e2e/project.json) runs the full
upgrade and restore twice, sequentially, with fresh browser profiles
and Go databases. Both tests let the server commit before interrupting
its reply. The first closes a fresh connection before sending headers.
The second permits connection reuse and sends only the first byte of
the receipt with its original content length.

The [observer](../../../apps/todos-e2e/tools/rollback.mjs) requires two
browser fetches. The first must fail and the second must return HTTP 200.
Both must carry the same body and operation ID. The fixture also checks
both requests on the server, a single change to the feed, an empty queue
and the saved edit after reopening. The service worker must control the
expected route with one versioned cache and no waiting replacement.

On 29 December 2026 four of twelve original restores at `3d2ee167`
timed out. A trace found two complete caches with the restore worker
installed but waiting. On a reused socket Chromium could send two writes
to the server for a single browser fetch. That did not demonstrate a retry
by the app. The new observer rejected this case in a separate control.
Each revised failure mode passed six exploratory profiles and all eight
checks in its Nx run. The same 16-second worker limit applies. Keep the
browser's waiting state separate from proof of a client retry. The tests
do not establish what caused Chromium to delay activation.

### Web migration evidence

On 20 December 2026 the migration and restore passed against Go
`436aef2`. The six connected browser scenarios passed on a rebuilt candidate.
Each public directory contained 50 files. The normalized SHA-256 values
below ignore only [prerender times](./rollout.md#local-web-release-rehearsal).

| Client              | Normalized SHA-256                                                 |
| ------------------- | ------------------------------------------------------------------ |
| Restore `edfbce6`   | `3b86b9280a8eb4f51b378399af753ff5a52de8667e0f9f27ebe08dae731a4632` |
| Candidate `ffe6dc8` | `c659d80b11af94e68b0576f94414994e3dc6ffc72577891aa194a1340a75a19a` |

The test rejected a different client at `9ce7d8b` that stayed on version 1.
The earlier 19 December rehearsal from `9ce7d8b` to `58172f6` covered only
version 1. Never use that restore target for upgraded profiles.

If a legacy tab blocks the migration, copy unsaved text, close the earlier
tabs and reload. For a schema or scope mismatch, stop promotion and preserve
the profile for recovery. Never erase a profile to make the check pass.
This covers the loopback web path. See [macOS recovery](#rehearse-sqlite-recovery-on-macos)
for the separate native test.

## Cross-client Mac check

With the same `TODO_API_BIN`, set `EXACT` to the absolute path of the pinned
Exact checkout. Use a Mac with the Exact build prerequisites and Chromium.
Run the following target from the repository root.

```sh
pnpm nx run todos-e2e:test-connected-mac --skip-nx-cache
```

The target builds a [dedicated client](../../../apps/todos-native/connected/)
with its own ID, `app.vezham.todos.lab`. It grants SQLite access to one app
database and fetch access to the temporary loopback port. The build shares
the Todos compilation cache. It has a distinct crate name. Each run starts
a fresh named agent session and reopens the same storage for two restarts.
The bundled address expires with the test server. Keep this client local.

On 16 December 2026 the target passed all six browser scenarios and the
cross-client check against Go revisions `693463e` and `c517f88` in demo mode.
The web app created a task
at cursor 7. The standalone Mac client queued a completion in SQLite and
restarted before uploading it. The server remained at 7 until Sync advanced
it to 8. Chromium observed completion and deleted the task. After relaunch
the Mac reached cursor 9 and the task disappeared.

Both runs used disposable data. The [isolation checks](#workspace-isolation-proof)
use separate identities and the versioned API. The [connected mobile run](./connected-mobile.md#verification-on-17-december-2026)
verified the standalone clients and draft retention on Duo.

## Rehearse SQLite recovery on macOS

The connected Todos client at `71abffe` upgrades SQLite from
`user_version` 0 to 1 inside one transaction. The new `scope_key`
column derives the account and workspace from each stored snapshot.
A database constraint rejects a different row key. A rejected upgrade
leaves the old schema and queued edits intact. The restore client can
still read and write the original `id` and `body` columns.

Use Node 24 on Apple silicon, the pinned Exact checkout, the Go test
binary at `20838e7` from the [workspace test](#workspace-isolation-proof)
and a trusted, signed **development** build of `Connected Todos.app`
that still creates schema 0. Use a retained output of the
[Mac cross-client check](#cross-client-mac-check) from `2f596f6` or
an equivalent verified artifact. The restore app must grant only
`app:/data/connected.db` and its exact loopback API origin. Its port
must be free. Keep the native app and the matching `exact-js-bake`
compiler available outside the test's scratch directory.

From the candidate checkout, point the environment variables at those
trusted local files. For example, a previous checkout can provide the
cached compiler under `apps/todos-native/target/host-dev/exact-js-bake`.

```sh
export EXACT="/absolute/path/to/exact"
export TODO_API_BIN="/absolute/path/to/todo-api"
export TODO_RESTORE_MAC="/absolute/path/to/Connected Todos.app"
export TODO_MAC_BAKER="/absolute/path/to/exact-js-bake"
pnpm nx run todos-native:exact2-test-rollback-mac --skipNxCache
```

The [runner](../../../apps/todos-native/connected/rollback.mjs) verifies
the app signature, target, development trust and grants. It compiles
the candidate into two fresh directories, compares four files and
boots the tested plan using Exact's `EXACT_PLAN` option. Removing that
option on restart selects the original embedded client. The executable
digest must remain unchanged. The relay uses two synthetic identities
against the local Go workspace API. All SQLite inspections happen after
the native process exits, using named scratch storage.

On 20 December 2026, all eleven checks passed. A queued row from the
old client survived upgrade and restore byte for byte. A separate offline
edit from the new client reached the server once even though the relay
withheld the first successful response and the original client retried
the operation after another restart. Invalid scopes and future schemas
retained their data. The second member's edit, completion, reopening,
deletion and final empty state also passed.

| Tested input       | SHA-256                                                            |
| ------------------ | ------------------------------------------------------------------ |
| Restore executable | `af4967b1cc470bcadd03438fc1c217d63f50db56dfb273d7b97748890014f54b` |
| Exact compiler     | `5c712debe4e16794853a28a1377ddd94ca9f95cb0f60a2b82519909d53f08009` |
| Go reference       | `cf71f4bf44961dc6a9b8487a4d2fc53f5c6c54234dd1e1dfb2e352fd6e62c5ac` |
| app.plan           | `aa2dcff6802a2173e7fec8f5b0c2e9d14a5b0cac799aa3c7b5e335a7dafd2a64` |
| app.hbc            | `88691426fe3596a2b5ee51e36cd09953a71151007b349d51f2f3824622167ffa` |
| app.js             | `353dbedeb213f8f333402aca31d08aa7f1bb9fa4babc3627f9ca0e83ea934bdc` |
| app.module.json    | `8b5628d5d8dddfe4e96fe8164d259030b597dd354b52a2909d3cbaa2a6ac7e66` |

The two bakes used the same Mac, compiler and loopback origin. A different
port can change the payload. This evidence covers a data module rollback
within that host. Before rollout, repeat with independently built release
binaries, real test-tenant sign-in and each supported mobile target.
Preserve an incompatible database for recovery. Do not reset or downgrade
its version to force a restore.

## Verify the Go workspace contract

Use the existing Go server in `27-vx-be/apps/todo-api` for the pilot.
The [local session helper](../../../vx/tools/native/workspace-fixture.mjs)
issues temporary tickets, checks expiry and publishes grants to the
loopback service. Go checks the token and current workspace permissions
for every read, write and replay. Removing a grant revokes access.
Use synthetic data on loopback.

### Local ticket expiry

Use the local `27-vx-be` branch `codex/feat-todos-workspaces` at
`20838e7319809c28a0d01d0107966126615210e0` with these test helpers.
The private access file now requires `expires_at_ms`, the original Unix
deadline in milliseconds. Issuing another ticket preserves that deadline.
The OpenAPI routes and generated client are unchanged. Pair the old
`436aef2` server with its original helpers for archived runs. Mixing
versions fails because each version rejects the other grant format.

Go checks the ticket on arrival, after reading a write, before committing
to SQLite and before returning a private response. Expiry returns HTTP
401 even if the helper stops. Revoked workspace membership returns 403.
A deadline after commit can suppress the reply. Reopen the same account
and workspace with a fresh ticket and retry the original operation ID.
An access file update and a SQLite commit remain separate operations.

On 29 December 2026, all ten Go tests passed with the race detector and
all six broker tests passed. The seventh workspace integration case kept
the file unchanged while a ticket expired. Go denied the feed, receipt
replay and new write. A fresh session recovered two queued operations at
cursor 2 and sent no additional write on its next sync. The React browser
workspace and rollback targets passed. The cached `106f0d33` Mac client
also passed 166 steps across 30 launches against this API. That local
compatibility check left its original release report and payload intact.
New mobile runs and a real tenant are still required.

On 28 December 2026 the installed and freshly compiled servers both
reported a clean `436aef2` checkout and Go 1.25.14. Their executable
hashes differed. Keep the original executable with its matching rollback
archives. The fresh server passed all four Go race tests and the six
TypeScript integration scenarios below. The generated client matched the
OpenAPI schema. These tests cover local grants. To verify a real Vezham
account, use the approved sign-in service and test credential renewal,
secure storage and revocation against a non-production workspace.

The Go service owns `apps/todo-api/openapi.v1.json`. React and Exact 3
share one [generated client](../../../packages/vx/products/todos/src/generated/workspace.generated.ts).
Keep its [reviewed OpenAPI copy](../../../packages/vx/products/todos/src/generated/openapi.v1.json)
with it. Neither file contains tokens or tenant settings.

| Available inputs       | Nx target for `@vx/todos` | What it checks                                                                                                                                                                                 |
| ---------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend checkout      | `test-workspace-contract` | Run six contract tests, regenerate from the reviewed copy in a temporary directory and compare TypeScript bytes. [QA](../../../.github/workflows/qa.yml) runs this without a backend checkout. |
| Frontend and Go source | `check-workspace`         | Compare the Go document with the reviewed JSON, then regenerate from that document and check the client.                                                                                       |
| Local Go binary        | `test-workspace-go`       | Exercise the generated client against disposable workspaces. Verify read and write permissions, replay, revocation, expiry, response bodies and pagination.                                    |

Run the source check whenever the service changes. Frontend QA alone cannot
detect a newer backend revision. With a cold cache, pnpm needs access to
`openapi-typescript@7.10.1`. Set `TODO_OPENAPI_BIN` to that executable
for offline generation. Use Node 24.

```sh
pnpm nx run @vx/todos:test-workspace-contract
pnpm nx run @vx/todos:check-workspace
```

If the source differs, inspect the change in Go first. For an approved
update, run `pnpm nx run @vx/todos:generate-workspace`. Review the two
generated files together and rerun both checks and the local Go tests.
The [contract checks](../../../packages/vx/products/todos/tools/workspace-contract.mjs)
also apply when writing. They check the bearer requirement on both
operations, workspace syntax, title and page limits, lowercase UUIDs,
safe integers and expected responses. Update the affected transports,
offline validation and tests together if these requirements change.

On 28 December 2026 the Go schema at `436aef2` matched the reviewed copy.
Seven deliberate changes left the TypeScript unchanged. The checks rejected
anonymous access to either route, a different authentication scheme, a
broader workspace pattern, a negative cursor, a larger page and a longer
title. An isolated generation test also rejected a stale client.

## Workspace isolation proof

Use the local `codex/feat-todos-workspaces` branch of `27-vx-be` at
`20838e7`. Its `apps/todo-api/openapi.v1.json` defines the two v1 routes.
Build the binary into the same temporary location as above. Set
`TODO_OPENAPI` to select a different local source file for the
[Go contract check](#verify-the-go-workspace-contract).

```sh
pnpm nx run @vx/todos:check-workspace
TODO_API_BIN="$scratch/todo-api" pnpm nx run @vx/todos:test-workspace-go
```

The [Go integration test](../../../packages/vx/products/todos/tools/check-workspace-go.mjs)
also uses a 63-character workspace ID. Anonymous reads and writes must
return HTTP 401. A 201-character title must leave the feed empty.
The writer then syncs 101 tasks including a 200-character Unicode title.
The reader must see 100 tasks followed by one, with identical IDs in order.
A repeated write must return its receipt. A different payload using the
same operation ID must return HTTP 422. An edit based on a stale version
must return HTTP 409. The final cursor must still be 101.

The generated client takes the workspace ID and an account-bound transport.
Create both from the same authenticated session. Capture the original identity
in `send` and set a request timeout. Avoid a callback that looks up whichever
account happens to be active when the request runs.

```ts
import { workspaceSync } from '@vx/todos/connected'
import { todoWorkspaceClient } from '@vx/todos/workspace'

const client = todoWorkspaceClient(scope.workspaceId, { accountId, send })
const worker = workspaceSync(store, scope, client, expiresAt)
await worker.sync()
```

Use a store for that account and workspace only. Pass the session expiry
as Unix milliseconds. Concurrent calls share a sync pass. On a switch, stop
scheduling work, await `worker.close()` and close the old store before opening
another. If a write reached the service just before closing, the old store
keeps the unacknowledged operation. Reopen that same scope and retry the
same operation ID to recover its receipt.

HTTP 401, HTTP 403 and local expiry stop the worker. Recheck identity and
permissions before starting a new worker. Transient transport failures permit
a retry. The host manages credentials and sign-out. Keep credentials out of
queue entries, generated code and Native Go payloads.

On 16 December 2026 Go race tests, vet and the two Nx targets passed.
Two workspaces independently stored the same task and operation IDs.
A reader could see their workspace and could not edit it. A nonmember
could neither read nor replay a write. Revocation prevented a queued
upload and left the edit in the original account. The test also verified
that a client for another account or workspace rejected the edit.
The unversioned routes were disabled while the server used the access file.

On 19 December 2026 the regenerated client matched the Go schema at
`436aef2`. The loopback integration rejected a client bound to a different
account in the same workspace. Removing a credential returned 401. Removing
only workspace membership returned 403. Restoring access did not reactivate
either stopped worker. The server accepted a write before a simulated
switch, and retrying in the original scope produced exactly one feed entry.
Unit tests also exercised expiry before dispatch and during a write.

## Check a browser session with the Go API

The React route `/connected#account/north` uses a same-origin account
server. The workspace in the URL names the requested data. Only the
server determines the account and grants access. This is separate from
`#workspaces`, which issues local test tickets directly to the lab client.

Run these checks with Node 24, Playwright Chromium and the trusted
[local Go binary](#workspace-isolation-proof) built from `27-vx-be`
revision `b7f656f`. Both runs use disposable data. The reserved HTTPS
hostnames are intercepted locally. No provider, deployment or secret is required.

```sh
export TODO_API_BIN="$scratch/todo-api"
export NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1
V_TODOS_ACCOUNT_ORIGIN=https://todos-stage.invalid pnpm nx run todos-e2e:test-account --skipNxCache
unset V_TODOS_ACCOUNT_ORIGIN
pnpm nx run todos-e2e:test-account --skipNxCache
```

The first run checks that only the configured origin can reach sign-in
outside loopback. The second leaves a default build with remote account
access disabled. Nx includes the public origin in the build inputs.
Never put an API token, client secret or account identifier in this setting.
The [fixture](../../../apps/todos-e2e/tools/account-fixture.mjs) supplies
synthetic identities only. Keep it out of deployed servers.

### Verify the Go sign-in flow

Use Go 1.25 with CGO, Node 24 and Playwright Chromium. The local
`27-vx-be` proof branch at `f4cd990` supplies the server. Start in the
frontend workspace. Keep the two worktrees side by side.

```sh
scratch=$(mktemp -d)
export TODO_API_BIN="$scratch/todo-api"
(
  cd ../27-vx-be/apps/todo-api &&
  go mod verify && go test -mod=readonly -race ./... &&
    go build -mod=readonly -o "$TODO_API_BIN" .
)
unset V_TODOS_ACCOUNT_ORIGIN
NODE_ENV=production V_IS_DEBUG=false pnpm nx run todos-e2e:test-oidc --skipNxCache
```

The [provider fixture](../../../apps/todos-e2e/tools/oidc-provider.mjs)
creates a temporary signing key and two synthetic subjects. Chromium
uses a localhost site and visits a separate 127.0.0.1 issuer. Go discovers
the issuer, exchanges a code with PKCE and validates a signed ID token.
Only the Go service decides the local account and its current workspace
membership. The test supplies no developer credentials, does not read a
tenant configuration and never signs into an external service.

The [browser checks](../../../apps/todos-e2e/tools/oidc-check.mjs) exercise
the production React bundle against Go. The older `test-account` target
still uses a JavaScript account fixture for interrupted responses and
tab switches. Keep both checks.

For an approved test deployment, see the backend's
`apps/todo-api/README.md` section on OpenID Connect. Set
`V_TODOS_ACCOUNT_ORIGIN` at build time to the exact public HTTPS origin,
with no path or trailing slash. Point the same site's `/auth/` and
`/api/v1/workspaces/` paths at the Go service. Register
`<origin>/auth/callback` with the provider and keep the confidential
client's secret in the private backend configuration. Preserve Host,
Origin and fetch metadata through the proxy. Do not cache these routes
or log authorization parameters, cookies or session headers.

Store one issuer and tenant per origin. Keep the account bindings with
the workspace databases during restore. Go reloads membership for every
read and write. Local sign-out removes the app session. Provider logout,
provider-side revocation, key rotation and restart recovery still need
verification on the deployed service. The current Go mode stores sessions in
one process. Restarting it signs everyone out. Never enable its
`test_loopback` option for a real provider.

### Verify provider logout

Run the [provider logout test](../../../apps/todos-e2e/tools/oidc-logout.mjs)
with a local build of the Go proof branch at `f4cd990`. Use the
[same prerequisites](#verify-the-go-sign-in-flow) and keep
`V_TODOS_ACCOUNT_ORIGIN` unset. This target creates its own issuer, keys,
browser profiles, API process and database. It waits for an idle tab to
notice logout without a refresh.

```sh
export TODO_API_BIN="$scratch/todo-api"
NODE_ENV=production V_IS_DEBUG=false pnpm nx run todos-e2e:test-oidc-logout --skipNxCache
```

The Go service enables the endpoint when discovery advertises
`backchannel_logout_supported`. For an approved tenant, register
`<origin>/auth/backchannel-logout` as the provider's
[back-channel logout URI](https://openid.net/specs/openid-connect-backchannel-1_0.html).
Allow HTTPS form posts from the provider to that path without cookies.
Keep the posted token out of logs and caches. The service validates it
with [go-oidc](https://pkg.go.dev/github.com/coreos/go-oidc/v3/oidc#IDTokenVerifier.VerifyLogout).
Keep the private `.oidc-logout.sqlite` file with the workspace databases
across restarts. This service currently owns sessions in one process.

An event naming a subject ends all matching sessions. An event naming
a session ID affects only that session. If the event includes both,
both must match. When Go returns `Vx-Session-Recheck: 1`, the browser
also checks the login during each [workspace access check](#idle-workspace-access).
Keep this header on the proxy. Offline tabs can still show local content
until their existing deadline. On reconnect the editor must prove
access again before uploading. The app's **Sign out** action ends the
local session. It does not end the provider's single sign-on session.

On 29 December 2026 the local run at `e5d8315a` passed four scenarios.

- Go refused eleven invalid notifications. A valid notification with
  mismatched selectors left all three sessions intact.
- Signing out one of Alice's two sessions closed the idle editor while
  her other session and Bob's remained active.
- A subject logout blocked Alice's pending offline edit before upload.
  Bob retained access. Alice recovered her original edit after sign-in.
- Repeating a logout after restarting Go left the new session intact.
  The test found one change, one receipt and no pending edit.

All 19 Go tests passed with race detection. A logout during a paused
upload prevented a commit. A sign-in already in progress could not
recreate the revoked session. Results are local to one Mac. Test
actual delivery, key rotation, renewal and revocation with the approved
tenant before closing v0.9. The generated report is
`dist/release/e5d8315abe9940b0ba125187c6d43a472536a7d6/provider-logout.json`.

### Idle workspace access

A valid login can outlast a workspace membership. While a signed-in tab
is visible and online, Todos checks the workspace every 30 seconds, even
if the provider has no logout callback. It reads the changes feed using
a separate in-memory cursor. This read cannot upload a queued edit,
advance the saved sync cursor or extend the original session deadline.
A network interruption leaves the draft alone until access can be checked
again or the session expires.

On 29 December 2026, before the fix, an idle editor still showed a
private task 41 seconds after a downgrade. With React `76f58f7d`, Go
`1e56b85` and a local issuer, `todos-e2e:test-oidc` closed that editor,
then hid the reader after membership removal. Neither check changed
the local database or sent a write. `todos-e2e:test-oidc-logout` also
confirmed that an unaffected editor kept its unsaved input. Verify these
cases against the deployed tenant before inviting a cohort.

### Local OpenID Connect results on 29 December 2026

With React at `9a4e5324`, Go rejected eight attempts involving a mismatched
state, signature, issuer, audience, authorized party or nonce, an expired
token or an unknown subject. No session cookie was issued in those cases.
A successful redirect returned Alice to South, then a later login returned
her to North. Bob could not see or send Alice's offline change. Removing
Alice's North membership prevented upload. Restoring it and losing the
first reply led to two identical submissions and one SQLite receipt.
A six-second session closed the editor offline and expired on the server.

The backend passed 15 Go tests with race detection. A role change or
sign-out while a request body was still arriving prevented the write.
The TypeScript integration tests passed with both the anonymous and
ticket-based API. The [browser rollback](#rehearse-a-browser-account-rollback) used
the JavaScript session fixture and the previous client at `feef6afc` to
check queue compatibility. That run covered a single Go version.
The ignored report is
`dist/release/9a4e532440922da5f167b0f2eefcf399fcc419bd/browser-oidc.json`.

### Rehearse a Go and browser rollback

Roll out Go before the browser. When reverting, restore the browser
first. Go keeps sign-ins in memory, so plan for a fresh sign-in on each
process restart. Preserve the workspace databases, account mappings and
browser site data. A newer browser on an older service will ask to check
the session because the service cannot confirm a workspace role.
The previous browser lacks a reader view. Keep readers on the newer pair
if they need access. The API enforces the write restriction in both versions.

Use these **local revisions** for the 29 December 2026 rehearsal. The Go
revisions live on the proof branch in `27-vx-be`. The newer browser
includes the reader view from `9bb5b8d8`.

| Build                      | Previous   | Candidate  |
| -------------------------- | ---------- | ---------- |
| React Todos and test tools | `9a4e5324` | `b76203e5` |
| Go Todo API                | `b7f656f`  | `5c7cff5`  |

Use the [web build steps](#rehearse-a-web-rollback) with these revisions
and `V_TODOS_ACCOUNT_ORIGIN` unset. For each matching Go checkout, use the
same absolute `evidence` directory and `slot` (`previous` or `candidate`).
Run this from the backend root with Go 1.25 and CGO available.

```sh
(
  cd apps/todo-api &&
  go mod verify &&
  go test -mod=readonly -race ./... &&
  go build -mod=readonly -o "${evidence:?}/${slot:?}/todo-api" .
)
```

Run the [rehearsal](../../../apps/todos-e2e/tools/oidc-rollback.mjs)
from the candidate frontend checkout. Use only trusted local binaries.
The target checks that both executable hashes and both web routes differ.
It runs the services on loopback with a disposable database, one test
issuer and one Chromium profile. It never needs a real account.

```sh
export TODO_PREVIOUS_API_BIN="$evidence/previous/todo-api"
export TODO_API_BIN="$evidence/candidate/todo-api"
export TODO_ROLLBACK_PUBLIC="$evidence/previous/todos"
export TODO_CANDIDATE_PUBLIC="$evidence/candidate/todos"
pnpm nx run todos-e2e:test-oidc-rollback --skipNxCache
```

The local run passed all five checks.

1. After the Go upgrade the previous client required a fresh sign-in.
2. Alice saved offline on the new client. After both builds rolled back,
   Bob could neither see nor upload her pending edit.
3. A newer browser on the old Go process withheld the editor and left
   the pending edit intact.
4. The old service fetched the test issuer's rotated key. Alice's first
   submission committed, then the proxy returned a simulated 503.
5. After upgrading again and signing back in, the browser replayed the
   identical request. SQLite contained one change and one receipt.
   The queue was empty at cursor 1.

This checks recovery with an unchanged database schema on one Mac.
The deployed provider, its revocation behavior, production routing and
native sign-in remain open. The local report is
`dist/release/b76203e50fd3ad20d4c9140a3aafc28aabdc1ca1/oidc-rollback.json`.

### Account server requirements

The [React transport](../../../apps/todos/src/pages/connected/account-session.ts)
uses the same-origin subset of [Exact 3 web cookie sessions](https://github.com/expo/exact/blob/c4ad19469dad4a860ec2389223e894a86c683187/contract/reference/APP-JSON.md#web-cookie-sessions).
An approved test deployment must serve the account and workspace routes
on the same HTTPS origin as the page. Use a host-only `Secure`, `HttpOnly`,
`SameSite=Lax` cookie and keep Go bearer tokens on the server. Follow
[OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

- `GET /auth/session` returns `state`, `subject` and `error`. Map the
  provider identity to a stable Go account ID. Never reuse an ID for
  another person or tenant on that origin.
- A signed-in session reply includes `Vx-Session-Remaining-Ms` as a
  decimal integer from 1 through 900000. The browser deducts the time
  spent fetching the session. A missing or invalid value closes the editor.
- For [provider logout](#verify-provider-logout), preserve
  `Vx-Session-Recheck: 1` on signed-in responses. A background check
  must never extend the local session deadline.
- `POST /auth/sign-in` includes `X-Vx-Workspace` for the return screen.
  The server accepts only a workspace name and constructs the return URL.
  Membership is checked separately.
- `POST /auth/sign-in` and `POST /auth/sign-out` check the exact origin,
  the `X-Exact-Account` action and the current login. If sign-in needs
  a browser redirect, use a same-origin `/auth/` path. A new login must
  receive a new generation, even for the same person.
- Return `Cache-Control: no-store` and `Exact-Login` on session, action and
  workspace replies. Use `none` when signed out. Before any account action
  or v1 request, reject a missing or stale generation with an empty 409
  and `Exact-Login: changed`. A normal edit conflict keeps its incoming
  generation. Omit cookies, generations and bearer values from logs.
- Return `Vx-Workspace-Role` on each successful cookie-authenticated
  change feed read. Accept only `reader` and `editor`. A missing, invalid
  or changed role closes the view. The server checks permissions again
  for each write.

A [reader](../../../apps/todos/src/pages/connected/reader-tasks.tsx)
sees the server list and remaining count. Refresh, reconnect or return
to the tab to check access and reload the list. This view reads pages
in memory. It leaves any pending local edits with their owner. If an
editor loses write access offline, the first read on reconnect stops the
upload. Use **Check session** to reopen with the current role.

The editor validates the first page before opening `vx.todos.account`.
Its snapshots, cursors and unsent writes are keyed by account and
workspace. Signing out clears the editor and retains that owner's queue.
The local view expires at the server deadline or sooner. A provider change
outside the app may remain undetected while offline until a request,
visibility change, peer notification or the local timeout. Same-origin
IndexedDB data remains on disk. These checks do not establish encrypted
storage or authorize customer data.

### Local account results on 29 December 2026

At `3cf64203` both builds passed all ten [Chromium checks](../../../apps/todos-e2e/tools/account-check.mjs).
A stale tab held Alice's offline edit when Bob signed in. Only Alice's next
session could send it. One reply was dropped. The retry reused the same
operation ID and the Go database held exactly two receipts for two edits.
Another tab preserved the editor under the same login and cleared it on
sign-out. A new generation for the same subject, revoked membership,
missing headers and a changed reply all triggered a fresh check.

The [shared accessibility check](../../tools/release/inspect-page.mjs)
also ran on the sign-in screen with a 63-character workspace name,
the empty list, an offline draft, a synced task, a changed login and
denied access. The sign-in button initially measured 3.58:1. The local
[Todos styles](../../../apps/todos/src/pages/home/todos.css) now darken
the primary button. The [account styles](../../../apps/todos/src/pages/connected/connected.css)
wrap long identifiers. The six screens passed
at 320 and 1,366 pixels in both color schemes with no automated violations,
incomplete results or horizontal overflow. The 32 existing home and offline
checks run separately. These checks do not replace screen reader testing.

These results cover React and the disposable Go reference. Verify the
approved tenant, its callback and expiry, deployed v1 authorization and
native credential stores separately before opening a cohort.

### Rehearse a browser account rollback

Use two trusted builds that support `/connected#account/north`. Keep
`V_TODOS_ACCOUNT_ORIGIN` unset. Follow the [web rollback build steps](#rehearse-a-web-rollback)
to save each public directory separately. For this rehearsal use
`feef6afc` as the previous client and `578ad5e2` as the candidate. Run
the [account rehearsal](../../../apps/todos-e2e/tools/account-rollback.mjs)
from `d91a36d7` or a later checkout containing the test. Set `evidence` to the absolute
directory holding the two builds. Use the same Go binary as above.

```sh
export TODO_API_BIN="$scratch/todo-api"
export TODO_ROLLBACK_PUBLIC="$evidence/previous/todos"
export TODO_CANDIDATE_PUBLIC="$evidence/candidate/todos"
pnpm nx run todos-e2e:test-account-rollback --skipNxCache
```

The target never rebuilds either directory. Chromium uses one browser
profile, one loopback origin and one Go process per run. It checks the
downloaded route against each build's SHA-256 and rejects an identical
route or an active service worker. Both clients use version 2 of
`vx.todos.account`. The [older schema rehearsal](#web-migration-evidence)
covers version 1 of the separate lab database.

On 29 December 2026 the following sequence passed locally.

1. Alice signed in on the previous client, opened the candidate and saved
   an edit offline. Closing the tab kept the queued operation.
2. Bob signed in before the previous client reopened. He saw an empty list.
   The browser made no mutation request and Alice's stored record remained
   unchanged.
3. Alice signed in again on the previous client. The proxy returned 503
   after Go accepted the write. The browser retried the same request body
   and operation ID. SQLite held one change and one receipt.
4. Reopening the candidate showed the saved task, cursor 1 and an empty
   queue. The client issued no further write.

The candidate checks the workspace change feed at the saved cursor before
the first write in each sync batch. The extra read does not advance the
cursor. A malformed page postpones upload. A changed login or revoked
membership closes the editor and retains the queue. The server still
checks the login and edit permission on every write. The older client
lacks this extra read. Use it only to rehearse recovery with local test data.
The anonymous example and lab ticket client both omit browser cookies.

### Check the standalone Apple sign-in adapter

This is a local integration check for Connected Todos. The normal Contract
app still offers disposable accounts. The [staging code](../../../apps/todos-native/exact3/connected/native-account/stage.mjs)
selects the [Swift account adapter](../../../apps/todos-native/exact3/connected/native-account/Account.swift)
only in a temporary copy. It keeps the original SQLite methods, generated
Exact calls and TypeScript sync logic. The test uses a pipe for calls and
a [local issuer](../../tools/native/host-tests/account-issuer.mjs) for the
browser callback. Native Go never receives a token.

Use the [Apple provider prerequisites](./exact/migration.md#check-the-apple-storage-providers),
Node 24 and Go 1.25 with CGO. Check out `1e56b85` in the sibling
`27-vx-be` proof repository. Run from the frontend root.

```sh
scratch=$(mktemp -d)
export TODO_API_BIN="$scratch/todo-api"
(
  cd ../27-vx-be/apps/todo-api &&
  go test -mod=readonly -race ./... &&
  go build -mod=readonly -o "$TODO_API_BIN" .
)
pnpm nx run @vx:test:exact3-apple-account --skipNxCache
```

The target compiles and links the [system sign-in implementation](../../../apps/todos-native/exact3/connected/native-account/AppleLogin.swift)
for arm64 with deployment targets of macOS 14 and iOS 17 Simulator. A separate macOS process
runs the test with synthetic accounts. It accepts only loopback fixture
endpoints. All issuer settings and test credentials are temporary.
The test does not launch an Apple sign-in sheet, boot a simulator,
write to Keychain or make a provisioned app.

**Local results on 29 December 2026.** At `98d88c1a` with Go `76808d1`, the [account checks](../../tools/native/host-tests/apple-check.mjs)
rejected unsolicited sign-in, canceled login, incorrect callback path,
state or issuer, duplicated code, a fragment and a redirected token request.
A mismatched account, absent membership, reader grant or missing write
scope left the editor closed. That earlier probe supplied an expected identity.
The [workspace screen](#exercise-the-apple-workspace-screen) uses the provider identity directly.
Go maps the provider subject and decides membership. Require a successful
initial feed read before loading cached tasks.

An issuer outage kept the queued edit for retry. Revocation and a scope
downgrade each closed the editor. Signing out canceled an in-flight read
before the issuer acknowledged revocation. Sign-out also hid local data
when the revocation endpoint failed. The access token can remain valid
at the provider until expiry if revocation fails. After restart, only the
owner could replay the queued edit. The teammate then received one
server change. A short session expired locally. The test checked bridge
replies and the local database for the synthetic credentials.

The ignored report is `dist/release/98d88c1a63dae0e830d58feb9e2f34db0ad1a14d/native-account.json`.
It also records 21 Go race tests, the workspace and SQLite regressions,
and the React sign-in, provider logout and rollback checks against the
same Go binary. The browser tests ran with native routes disabled.

**Before provisioned testing**

1. Register a public client for the standalone app. The [Apple host](../../../apps/todos-native/exact3/connected/native-account/Host.swift)
   expects bundle ID `app.vezham.todos.exact3.connected` and the exact
   callback `app.vezham.todos.exact3.connected:/oauth`. Register the URL
   scheme with the app and the redirect with the provider. Set
   `VxIssuer`, `VxResourceOrigin`, `VxPublicClientID` and
   `VxKeychainGroup` in the signed app's Info.plist. Use the full
   provisioned app identifier for the group. It must contain the
   ten-character App ID prefix, a dot and the exact bundle ID. The app
   checks the format before sign-in and the system enforces group access
   on the Keychain operation. The adapter expects HTTPS origins without
   paths, issuer endpoints `/authorize`, `/token` and `/revoke`, and
   a callback containing only `code`, `state` and [`iss`](https://datatracker.ietf.org/doc/html/rfc9207).
2. Configure the private Go policy using the native section in
   `27-vx-be/apps/todo-api/README.md`. Only Go holds the separate
   [introspection](https://datatracker.ietf.org/doc/html/rfc7662) secret.
   The [native authorization flow](https://datatracker.ietf.org/doc/html/rfc8252)
   uses S256 PKCE and a resource of `VxResourceOrigin` plus `/api/v1`.
   Issue short-lived bearer grants of up to 900 seconds with `todos.read`
   and `todos.write`. The pilot refuses refresh tokens. Review the
   [Keychain checks](#verify-apple-credential-storage) before packaging.
   Restart always requires a fresh login.
   Test [access-token revocation](https://datatracker.ietf.org/doc/html/rfc7009)
   separately from browser back-channel logout.
3. Package the [workspace screen](#exercise-the-apple-workspace-screen) with
   the system browser. Enable the Mac sandbox and check the
   [standalone app's data directory](#verify-standalone-apple-databases)
   on each host before importing any existing data.
   Check [ASWebAuthenticationSession](https://developer.apple.com/documentation/authenticationservices/aswebauthenticationsession)
   presentation, cancellation, two windows and expiry on the packaged
   client. Verify the policy for retained local data, secure storage and
   recovery before enabling persistent credentials or production access.

For rollback, restore the existing ticket client for isolated tests,
disable the native client at the provider and revoke outstanding grants.
Remove the optional `native` policy object before starting the older Go
service. Preserve account bindings and SQLite files. The browser rollback
suite covers browser data recovery. A signed native rollback remains open.

### Prepare a standalone Apple account build

Use a clean frontend checkout, the [Exact 3 toolchain](./exact/migration.md#run-the-local-pilot)
at `c4ad1946`, Node 24 and Xcode. This is an opt-in Todos variant. It uses
the system login and credential implementations. The lab variant and Native
Go still use disposable identities. Never put tenant credentials in them.

Create a **public settings** JSON file outside the checkout. The example
uses deliberately unusable values. Replace the four values with those
for an approved test deployment before sign-in. Use the App ID prefix
from provisioning, which can differ from the Team ID.

```json
{
  "issuer": "https://login.example.invalid",
  "origin": "https://api.example.invalid",
  "client": "todos-apple",
  "prefix": "TESTTEAM01"
}
```

Use canonical HTTPS origins without a path or trailing slash. Register
`app.vezham.todos.exact3.connected:/oauth` with the issuer. Check the
[Go client list](#configure-separate-client-registrations). Only Go receives
the introspection secret. The [staging code](../../../apps/todos-native/exact3/connected/native-account/stage.mjs)
accepts exactly four public fields. They are readable inside the bundle.

```sh
export VX_TODOS_APPLE_CONFIG="$HOME/path/to/public-settings.json"
out=$(mktemp -d)
VX_TODOS_APPLE_OUTPUT="$out/mac" pnpm nx run @vx:prepare-exact3-apple-account:macos
VX_TODOS_APPLE_OUTPUT="$out/phone" pnpm nx run @vx:prepare-exact3-apple-account:ios
```

Use a fresh output path outside both checkouts for each run. Each
successful [preparation](../../tools/release/prepare-apple-account.mjs)
writes only `source/` and `source.json`. The receipt records the input
digests, platform, build flavor and revisions. Keep it alongside the
original input. The Mac plan targets an unsigned release. The iOS plan
targets an arm64 development device for iPhone and iPad. Send that source
to a trusted build worker separately. These commands do not sign, install,
upload or start the app.

To build the Mac sample from the prepared inputs, use the pinned CLI.
These are test version numbers.

```sh
(
  cd "$out/mac/source" &&
  "$EXACT3/target/debug/exact" build macos --release --unsigned \
    --version 1.0.0 --build-number 1 --out "$out/payload" --json
)
export VX_TODOS_APPLE_BUNDLE="$out/payload/ConnectedTodos.app"
pnpm nx run @vx:inspect-exact3-apple-account:macos-unsigned
```

**The direct iOS release route is blocked at this pin.** To check the direct release route
independently, run the next command. The plan can exit zero with a
`blocked` state. The Nx target refuses that result and writes no prepared
output. The pinned [release command](https://github.com/expo/exact/blob/c4ad19469dad4a860ec2389223e894a86c683187/cli/src/ops/release.rs#L917-L930)
requires a separate catalogue link for this app. Use the
[iOS worker rehearsal](./exact/ios-archive.md) to check unsigned device
archives on GitHub. Verify the signed package separately before release.

```sh
VX_TODOS_APPLE_OUTPUT="$out/release" pnpm nx run @vx:prepare-exact3-apple-account:ios-release
```

#### Inspect an already signed app

Supply the expected Team ID independently in `VX_TODOS_APPLE_TEAM` and
point `VX_TODOS_APPLE_BUNDLE` at the corresponding signed `.app`.
Keep the same public settings. Run the matching inspection.

```sh
pnpm nx run @vx:inspect-exact3-apple-account:macos
pnpm nx run @vx:inspect-exact3-apple-account:ios
```

The [inspector](../../tools/release/inspect-apple-account.mjs) checks the
callback, four settings, module operations and the `auth.redirect` grant.
The signed checks also require the expected signing team, an Apple
signature chain, the [app's private Keychain group](https://developer.apple.com/documentation/security/sharing-access-to-keychain-items-among-a-collection-of-apps)
and no debugger entitlement. The Mac host additionally requires
[App Sandbox](https://developer.apple.com/documentation/security/app-sandbox)
and [outgoing network connections](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.network.client).
Test provisioning, installation, browser callbacks, Keychain access and
rollback in the signed app separately. The inspector does not modify
the app or issue a release approval.

#### Local packaging results on 29 December 2026

The [preparation target](../../tools/release/prepare-apple-account.mjs)
at `ec992489` produced 12 files per platform. All matched the original
compiler inputs byte for byte. One Mac build used the real Swift host
with synthetic public settings. Its arm64 executable and dSYM had the
same UUID. The [inspection](../../tools/release/inspect-apple-account.mjs)
at `a5445a2f` verified the four settings, callback, seven operations and
one grant. A temporary copy failed inspection after changing the issuer,
removing the grant or removing the sign-in operation. The unsigned
sample also failed the signed-app check as expected.

The local iOS result at `a5445a2f` covers source preparation, a compiler check and a device
development plan. It provides no iOS executable. The direct release plan
remained blocked, and the preparation command left its destination absent.
The local report is
`dist/release/a5445a2faf8b194f69ae31ef2f36437429643186/apple-package.json`.
Two [hosted workers](./exact/ios-archive.md#matching-files-in-separate-runs-on-29-december-2026)
later built identical unsigned device executables at `6e3806cc` in separate runs.
Keep signed-app verification and independent build comparison open.

### Exercise the Apple workspace screen

Run this after changing the sign-in view, workspace selection or the
Apple provider. Prepare `TODO_API_BIN` and the Exact checkout with the
[adapter instructions](#check-the-standalone-apple-sign-in-adapter).
The window check also needs a signed-in macOS desktop session for AppKit.

```sh
pnpm nx run @vx:test:exact3-apple-window --skipNxCache
pnpm nx run @vx:test:release --skipNxCache
```

The [standalone view](../../../apps/todos-native/exact3/connected/native-account/workspace.contract)
asks for a workspace ID. A press calls `present enter(workspace: string)`
directly from [Contract](../../../apps/todos-native/exact3/connected/native-account/signin.contract).
Exact checks for a foreground user gesture. Go maps the provider subject
to the account and checks current editor membership. The app passes an
opaque session ID to [TypeScript](../../../apps/todos-native/exact3/connected/native-account/confirm.ts.template),
which validates the first change page before opening that account's local
snapshot. Neither the form nor its module operation accepts an account name.

The [window runner](../../tools/native/host-tests/window-check.mjs) builds
a disposable development app under a temporary directory. Only that copy
uses a [test browser](../../tools/native/host-tests/FixtureHost.swift) that
accepts loopback endpoints. The system browser stays in the separate SDK
link check. Never distribute this test binary. The ordinary lab targets
retain their sample account picker and ticket transport.

| Local check on 29 December 2026        | Verified result                                                                                                                                                                                                                                                             |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exact 3 at `c4ad1946`                  | Both Apple targets passed the compiler and two Contract cases each. They cover a single sign-in while pending and hiding the editor during sign-out.                                                                                                                        |
| AppKit at `bacf5124` with Go `76808d1` | 11 launches, 88 scripted steps and zero missed steps. The [window tests](../../tools/native/host-tests/apple-window.mjs) rejected malformed IDs, canceled login, missing membership and read-only access.                                                                   |
| Same-window account switch             | Alba queued a task and typed a second draft. Bob opened the same workspace with no draft, no private task and an empty queue.                                                                                                                                               |
| Expiry, restart and retry              | The queue survived expiry. Alba reopened and synced twice. Go returned one revision. Bob then saw the shared task. A failed revocation request closed the editor with a warning.                                                                                            |
| Source isolation at `f1165ae9`         | All 151 release tests passed. Two new cases repeat each Apple source export and compare normalized manifests. They exclude the fixture, web implementation and sample selectors. The ordinary Todos and Notes inputs matched `9528454b` across web, macOS, iOS and Android. |

The local report and screenshots are under
`dist/release/bacf5124da4548ffd3d2999c16070e227558d60d/`. Open
`apple-window.json` for the build and test revisions. This earlier run covered synthetic
sign-in with memory-only credentials. Repeat with the system sheet, a
provisioned build, platform credential storage and an approved tenant before
enabling this flow. The iOS results cover the compiler, Contract engine and
library link only. Independent release binaries and signed rollback still
need separate verification.

### Verify Apple credential storage

The standalone [Apple adapter](../../../apps/todos-native/exact3/connected/native-account/Account.swift)
checks the configured group name before opening the sign-in sheet.
Go must confirm editor membership before the [credential store](../../../apps/todos-native/exact3/connected/native-account/Credential.swift)
writes a token. The store runs on a separate Swift actor, verifies the
write by reading it back and refuses access if the item is missing,
inaccessible or corrupt. Profile, SQLite, ID generation and sync all
check the current session. A failed credential read ends the session.
If a read fails while locked, sign in again after unlocking.

Each login gets an opaque item name and its own temporary wrapping key.
The item holds [AES-GCM](https://developer.apple.com/documentation/cryptokit/aes/gcm)
ciphertext. Only the session holds the wrapping key. The item stays
in the app's [private access group](https://developer.apple.com/documentation/security/sharing-access-to-keychain-items-among-a-collection-of-apps)
in the [data protection Keychain](https://developer.apple.com/documentation/technotes/tn3137-on-mac-keychains).
It is [available only while unlocked on this device](https://developer.apple.com/documentation/security/ksecattraccessiblewhenunlockedthisdeviceonly).
Synchronization is off. A new login cannot reopen another session's item.

Sign-out closes access and cancels outstanding workspace requests before
it attempts deletion and provider revocation. If deletion fails, the UI
reports incomplete cleanup. A failed delete or abrupt exit can leave
unreadable ciphertext behind. There is no broad cleanup of other windows'
items. If the provider cannot revoke the token, the grant may remain
active until expiry. Module teardown, expiry and loss of access all
clear the local session and schedule deletion. None of these events
deletes queued edits. Sign in again as the owner to recover them.

**Local verification on 29 December 2026.** Run the
[account](#check-the-standalone-apple-sign-in-adapter) and
[window](#exercise-the-apple-workspace-screen) commands above.
Revision `01c78e13` and [tests](../../tools/native/host-tests/apple-credentials.mjs)
at `832771e5` used Go `76808d1`. The test probe reads input
asynchronously so the expiry timer can clear the item before another
profile request. Both Apple libraries linked the system
Keychain calls. The account test checked that the probe executable
had no direct references to those calls. Its in-memory substitute
validated the query attributes and exercised missing entitlements,
duplicate items, locked and corrupt reads, a failed delete, a credential
swap across two modules and teardown. The AppKit window test used the
same substitute. The report is `dist/release/01c78e13de67b8adcd95cf658f1f2918e8c03431/apple-credentials.json`.

**Provisioned checks still required.** Verify the system sheet and real
Keychain on a signed app with an approved test tenant. Check lock,
unlock, relaunch, two windows, deletion, provider revocation and an
update signed for the same app. Confirm a different identity cannot read
the item. Inspect for stale items after interrupted cleanup. Validate
the retained SQLite data policy separately. The earlier credential run
used a database file supplied by the test harness.
Keep Native Go and ordinary lab builds on disposable accounts.

### Verify standalone Apple databases

The [standalone Apple host](../../../apps/todos-native/exact3/connected/native-account/Host.swift)
uses the app's [Application Support directory](https://developer.apple.com/documentation/foundation/using-the-file-system-effectively).
The Mac app requires the [App Sandbox entitlement](https://developer.apple.com/documentation/security/app-sandbox)
before sign-in. The signed app also needs outgoing network access for
the issuer and API. Provide the [Keychain settings](#check-the-standalone-apple-sign-in-adapter)
before building. The packaged provider takes no database path from
TypeScript, a URL, the environment or Native Go. The existing lab app
still uses `VX_TODO_DATABASE` for disposable migration exercises.

**Selecting the store.** The [database actor](../../../apps/todos-native/exact3/connected/native-account/Database.swift)
prepares storage after a successful workspace grant, initial feed and
credential check. It hashes the issuer, API origin, OAuth client ID,
account and workspace together to select a directory below the bundle
ID. Each directory has a single `todos.sqlite`. The hash names a
partition. Authorization still depends on the current grant and access to
the session's Keychain item. A change of issuer, origin or client ID
selects new storage. Plan a reviewed handoff for unsynced edits before
changing any of those settings.

**First use and recovery.** The app creates a private directory with
mode `0700` and a database with mode `0600`. It uses the
[migration tool's schema](../../../apps/todos-native/exact3/connected/migrate.mjs)
and publishes the entire directory with an exclusive rename. A concurrent
opener uses the winning store. The session is checked again after
preparation. Reads and writes check the database marker, schema and
workspace inside the transaction. A missing main file in an existing
partition, a legacy schema, an unexpected account or a linked file
stops access. Never reset the directory to make the editor open.

- Preserve the original with its journals. Follow the [closed-copy procedure](./exact/connected-todos.md#convert-and-roll-back-a-disposable-copy)
  only for an isolated single-workspace export. A multi-workspace lab
  database cannot be installed as a single user's store.
- Keep active clients closed during conversion. Check the owner's
  account, workspace, queued operation IDs, review state and cursor on
  the copy. Reopen with the same trusted configuration. Review the
  server cursor and pending count after replay.
- The database contains task data in SQLite format. The Keychain stores
  credentials. File modes and partition names do not encrypt task data.
  On iOS the provider requests [complete file protection](https://developer.apple.com/documentation/uikit/encrypting-your-app-s-files)
  and checks it on the main file and existing journal files. Test lock,
  unlock, write interruption, sandbox access and backup restoration on
  the provisioned builds. Decide retention and backup policy before rollout.

**Local results on 29 December 2026.** The [recovery tests](../../tools/native/host-tests/account-recovery.mjs)
at `c35c69d3` used the provider from `0cc33389` and Go `76808d1`.
The fixture supplies a temporary root with no prior Todos store, synthetic
credentials and a loopback API. The Swift provider creates the files.
To reproduce, run the [account](#check-the-standalone-apple-sign-in-adapter)
and [window](#exercise-the-apple-workspace-screen) targets, followed by
`pnpm nx run todos-native:test-exact3-migration --skipNxCache`.
The 33 migration tests passed. The [connected web checks](./exact/connected-todos.md)
also passed for React replay, restoration and interrupted handoffs.

The AppKit checks ran 88 steps in 11 launches. A signed-out launch and
failed sign-ins left the storage directory absent. Two users in North
and a separate Design Team workspace used three files. The two North
copies finished at server cursor one with empty queues. Two probe processes
opened a fresh partition and a stale insert failed. A closed copy went
from schema 2 to 1 and back. Replaying the pending operation from both
copies produced one server change. The app refused malformed, linked
and misplaced databases and preserved their contents. The local report is `dist/release/0cc3338952254872d60d0817e1d3b3bbb46d1369/apple-database.json`.

Keep signed app rollback, real Apple file protection, Keychain access and
the deployed API open. The iOS checks cover compilation, library linking
and Contract behavior only.

### Verify one workspace across web, Apple and Android

Use this check when changing account mapping, sign-in, policy or retry
behavior. Prepare the [Go binary and Apple tools](#check-the-standalone-apple-sign-in-adapter)
at Go revision `1e56b85` or a compatible successor. Set `TODO_API_BIN`,
use Exact 3 at `c4ad1946` and prepare the [Android JVM dependencies](./exact/android-providers.md#run-the-checks).
Use an Apple silicon Mac with Playwright Chromium installed. From the
frontend root, run the following uncached target.

```sh
pnpm nx run todos-e2e:test-oidc-native --skipNxCache
```

The [test](../../../apps/todos-e2e/tools/oidc-native.mjs) uses one temporary
issuer and one Go service. React runs in Chromium. Swift runs in a macOS
process and Kotlin runs on the JVM. Both providers exercise the shared
TypeScript task logic and their own SQLite stores. The native browser
callbacks and key stores use test substitutes. The iOS library is linked
for Simulator. This check requires no tenant, simulator or device.

**Local result on 29 December 2026.** Revision `554e5e0e` passed with two
browser sign-ins and six native code exchanges. The three server changes
have distinct receipts.

| Revision | Action                                     | What the test verified                                                                                                                                                |
| -------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | Bob added a task in Chromium.              | Both native clients read it as Alice. Removing her editor role blocked both editors and kept her queued Mac edit hidden when Bob signed in.                           |
| 2        | Alice regained access and synced her edit. | Go committed before the response was lost. Restarting Go and Swift and replaying the same bytes produced one change for that operation.                               |
| 3        | Alice completed the task from Kotlin.      | Swift and the reauthenticated browser saw the completion. Revoking the Android grant left Swift and the browser usable. Signing out of Swift left the browser usable. |

The local report is `dist/release/554e5e0e3041736fe9f901149a0bcc8eef7f59d1/shared-issuer.json`.
Keep packaged sign-in, real system credential storage and deployment checks
open. Keep credentials out of Native Go.

#### Configure separate client registrations

- In the private Go policy, keep the browser registration at the top level.
  For two public registrations, set `native.client_ids` to
  `["todos-apple", "todos-android"]` using the actual registered IDs.
  A single registration can still use `native.client_id`. Choose one field.
  Keep the resource server ID and introspection secret on the server.
- In an approved test tenant, sign the same disposable user into all three
  clients. Confirm the same issuer and subject map to one account.
  [Pairwise subject identifiers](https://openid.net/specs/openid-connect-core-1_0.html#SubjectIDTypes)
  can differ across sectors. Stop on a mismatch and review the issuer
  configuration. Never join accounts by email or replace existing bindings.
- Confirm that [token introspection](https://datatracker.ietf.org/doc/html/rfc7662#section-2.2)
  returns the requesting public client's ID in `client_id` and the API
  resource in `aud`. Go requires an exact allowed ID. Check that an
  unlisted client cannot read or write. Test token revocation separately
  from browser logout and workspace removal.
- Upgrade Go before enabling the list. Restart with the new private policy.
  A running server rejects changed client settings until restarted. For a
  downgrade, restore the single-client policy and the compatible binary
  together. Preserve the databases and account bindings. The second client
  loses access until the multi-client policy is restored.

**Separate API rollback rehearsal.** With one temporary database, Go
`11edaa0` accepted the Apple write and denied Android. On `1e56b85`,
the Android client replayed the same operation for the same user and got
the original receipt. Restoring the prior binary and policy denied Android
again. Repeating the upgrade restored both clients at cursor 1. An unlisted
registration could neither read nor write in any phase. This was a local
test of API binaries and policies. Signed mobile app rollback remains open.

The local evidence folder includes `policy-replay.mjs`. To repeat the
rehearsal from the frontend root, set `PREVIOUS_TODOS` to a trusted Go
binary built at `11edaa0` and `TODO_API_BIN` to the build at `1e56b85`.
Run `node "$evidence/policy-replay.mjs"` with `evidence` set to the
directory containing the report. The script creates its own temporary
policy and database. The Nx target above exercises the current binary
only and requires no previous build.

### Verify standalone Android sign-in

The [Android account host](../../../apps/todos-native/exact3/connected/native-account/android/Host.kt)
is an opt-in source variant for Connected Todos. The default lab and
Native Go keep their existing test identities. Keep real credentials out
of both. To reproduce the local test, set `TODO_API_BIN` to the same
[Go proof binary](#check-the-standalone-apple-sign-in-adapter) at `1e56b85`
and prepare the [pinned Android libraries](./exact/android-providers.md#run-the-checks)
with the `jvm` configuration. Use Node 24, JDK 17 and Exact `c4ad1946`.

```sh
pnpm nx run @vx:test:exact3-android-account --skipNxCache
```

The [test runner](../../tools/native/host-tests/android-check.mjs) stages
the standalone screen twice, checks the Android Contract and compiles the
Kotlin entry points against Android and desktop SQLite classes. It runs
the provider and SQLite on the JVM. A pipe carries the app's TypeScript
calls. A local issuer, a simulated browser result, a disposable wrapping
key and temporary files stand in for Android services. It uses the real
Go workspace and mutation handlers with disposable accounts.

**Local results on 29 December 2026.** Provider `064b1c4a` and tests
`3d452169` passed both Android Contract cases and the
[shared account scenarios](../../tools/native/host-tests/account-flow.mjs).
A reader, an unassigned user and an editor without write scope could
not open the database. The provider canceled a pending request before
revoking access. Missing, locked or replaced keys ended local access.
The issuer checked a fresh S256 proof for every exchanged code.
Invalid lifetimes, the wrong token type, an unexpected refresh token and
failed credential readback caused revocation attempts.

The [recovery suite](../../tools/native/host-tests/account-recovery.mjs)
raced two JVM processes against a new partition. They opened one store
and rejected a stale write. A queued edit survived a schema 2 to 1 to 2
round trip. Replaying the original and restored copies left the server
at cursor 1. Malformed, linked, overly permissive and misplaced files
were refused without changing the original. The local report lives at
`dist/release/064b1c4ab9218155ce15aab564094e142392cbdb/android-account.json`.

### Concurrent first sign-in

Use Go `11edaa0` or a later build with the account binding fix for both
standalone providers. On `76808d1`, two first sign-ins for the same user
could race. A request could observe an empty binding and get HTTP 403
even with valid credentials and membership. The Go adapter now writes
the complete binding to a private temporary file and links it into place
without overwriting an existing owner. The server's workspace storage
must support hard links. Preserve private permissions and original
bindings on restore. A broken or mismatched binding must fail closed.

In a loopback comparison, each of 12 fresh workspaces received 16
simultaneous requests for a first grant from one user. The original API
rejected two of the 192 requests. The fixed API returned the expected
editor grant for all 192. The competing-user test also verified that
exactly one subject can claim a new local account. All 24 Go tests
passed under the race detector. Repeat the focused tests from the
sibling `27-vx-be/apps/todo-api` directory.

```sh
go test -mod=readonly -race -count=20 -run 'TestConcurrentFirstBinding|TestCompetingAccountBindings' .
```

With the fixed server, both provider suites passed. The
[browser login](#verify-the-go-sign-in-flow), [logout](#verify-provider-logout)
and [rollback](#rehearse-a-go-and-browser-rollback) checks also passed.
Reverting the browser and server to the older pair, then upgrading
again, left one SQLite receipt and no duplicate edit. The development
AppKit fixture passed 88 steps in 11 launches with a synthetic callback.
These results cover local workspaces and test identities.

### Verify the packaged Android sign-in flow

**Before an Android rollout** use the standalone build path, keep the
identity provider separate from Native Go, and verify the following.

1. Register `app.vezham.todos.exact3.connected:/oauth` for a public client.
   Supply `stageAndroidAccount(directory, { issuer, origin, client })` in
   [source staging](../../../apps/todos-native/exact3/connected/native-account/stage.mjs)
   with a fresh directory, the canonical HTTPS issuer and Go API origins,
   and the public client ID. The issuer must serve `/authorize`, `/token`
   and `/revoke`. The Go policy must agree on the client and API resource.
   Configure the issuer's introspection credentials on the server only.
2. Verify the [Auth Tab](https://developer.chrome.com/docs/android/custom-tabs/guide-auth-tab)
   handoff on a supported browser. The [Kotlin code](../../../apps/todos-native/exact3/connected/native-account/android/Authorization.kt)
   uses [native authorization code flow](https://datatracker.ietf.org/doc/html/rfc8252)
   with S256, state, an exact callback and the issuer response parameter.
   Try canceling, losing the activity and returning a stale callback.
   A missing presentation result must leave the editor closed.
3. Verify [Android Keystore](https://developer.android.com/privacy-and-security/keystore)
   readback and device locking. The wrapping key can survive a restart.
   The encrypted bearer stays in process memory and a new process requires
   another sign-in. The host checks the device lock before key access.
   Test screen lock during sync, process death, key loss and revocation
   with an offline queue. A failed revocation still ends local access.
4. Confirm that private task files in `noBackupFilesDir` meet the product's
   retention policy. SQLite content is not encrypted by the wrapping key.
   Recheck the owner-only replay and binary rollback with packaged builds
   against an approved tenant. JVM results do not cover the Android runtime,
   HTTPS deployment, browser interoperability or hardware protection.

### Native sign-in requirements at the Exact 3 pin

The browser test covers a server-managed session. The simulator and
emulator kits use disposable loopback grants. The [iOS archive](./exact/ios-archive.md)
and [Android comparison](./exact/android-compare.md#check-the-standalone-inputs)
use standalone account hosts with reserved test origins. Keep all real
credentials out of Native Go and out of the shared snapshots.

- **iOS and iPadOS.** Check the [host account flow](https://github.com/expo/exact/blob/c4ad19469dad4a860ec2389223e894a86c683187/docs/site/pages/sign-in.md#configure-sign-in)
  with the standalone app's callback, Keychain access and real API grant.
  Confirm that signing out cancels old requests and hides the old queue.
- **macOS.** The [account host](https://github.com/expo/exact/blob/c4ad19469dad4a860ec2389223e894a86c683187/docs/site/pages/sign-in.md#try-sign-in-on-macos)
  requires a provisioned signature for Keychain access. The ad hoc pilot
  and its rollback replays cannot verify this. Recheck cancellation, a
  relaunch and sign-out across two windows on the provisioned app.
- **Android.** The [built-in browser flow](https://github.com/expo/exact/blob/c4ad19469dad4a860ec2389223e894a86c683187/docs/site/pages/sign-in.md#sign-in-on-android)
  discards its token after UserInfo. A displayed profile does not prove
  authenticated sync. The [separate device store](https://github.com/expo/exact/blob/c4ad19469dad4a860ec2389223e894a86c683187/docs/site/pages/typescript.md#keep-a-secret)
  supports Keystore-backed values. The [standalone adapter](#verify-standalone-android-sign-in)
  authorizes the v1 calls in the JVM rehearsal. Test activity recreation,
  system key access and revocation with a queued edit on Android.

## Exercise disposable identities on web and macOS

Use Node 24, the local Go binary from [the workspace test](#workspace-isolation-proof)
and the two trusted Mac inputs from the [SQLite recovery test](#rehearse-sqlite-recovery-on-macos).
The browser check needs Chromium installed for Playwright. The Mac target also
runs the browser suite against the same fresh server. It loads a new Contract
plan and TypeScript module into the signed development app. It verifies the
app signature, identity, target, SQLite permission and exact loopback origin
before launch. It leaves the original executable in place.

```sh
export TODO_API_BIN="$scratch/todo-api"
export NODE_ENV=production V_IS_DEBUG=false RAYON_NUM_THREADS=1
pnpm nx run todos-e2e:test-workspaces --skipNxCache
pnpm nx run todos-e2e:test-workspaces-mac --skipNxCache
pnpm nx run todos-e2e:serve-workspaces
```

For a manual check, open the printed loopback URL ending in
`/connected#workspaces`. Start as Alice in North, go offline, save a task
and sign out. Reconnect and choose South. The draft and unsent North task
stay out of South. Bob in North sees the task only after Alice returns to
North and syncs it. On the Mac, use **Sync now** to pull remote changes.
Stopping the server discards the database and access file. Use a disposable
browser profile to discard the local IndexedDB data too.

**Test data only.** Any local tester can choose these sample accounts. The
fixture issues a fresh random ticket for one account and workspace. The Go
access file contains the ticket digest, deadline, membership and role.
The browser and Mac keep tickets in memory. The broker and the Go API
both enforce [ticket expiry](#local-ticket-expiry).
Sign-out hides the draft and closes the worker. Offline sign-out can leave a
server ticket valid until expiry. A fresh sign-in can issue a new test grant
after simulated revocation. The real identity provider must determine who
can sign in and when access can be restored.

### Leave during sign-in

The [React workspace test](../../../apps/todos-e2e/tools/workspaces.mjs)
pauses Alice's North sign-in twice, once after the broker issues a
ticket and once during the first read. In each case it leaves the
workspace screen, opens South and types a draft before releasing the
response. Run `pnpm nx run todos-e2e:test-workspaces --skipNxCache`
with the local service settings above.

Before `66d3ba03` both cases left a North grant active. The
[workspace screen](../../../apps/todos/src/pages/connected/index.tsx)
now cancels reads when the user navigates away. It lets ticket issuance
finish so it can return a late ticket to the broker. The test confirmed
that a late ticket caused no North read, and a read already in progress
caused no further reads. Only South retained access. Sync preserved
the South draft and sign-out left zero grants.

This check covers navigation within a connected tab. If the browser
closes or loses the network before returning a ticket, the broker's
expiry still limits its lifetime.

### When access ends during sync

Run `node --test vx/tools/native/workspace-fixture.test.mjs` from the
frontend root. The [six broker tests](../../../vx/tools/native/workspace-fixture.test.mjs)
use a controlled clock and simulated Go responses. They check that a
second login preserves the first ticket's deadline. They also check
access after the last upload chunk and after reading the upstream reply.

| When access ends                              | Expected result                                                                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| During upload                                 | An expired ticket returns HTTP 401. Go receives no write.                                                                                   |
| While waiting for a feed, receipt or conflict | The broker returns an empty HTTP 401 for a closed session or HTTP 403 for lost membership. Even an upstream 409 can contain a private task. |
| Before the next login                         | A fresh ticket applies only to the selected account and workspace. The previous ticket stays invalid.                                       |

A missing receipt leaves the outcome uncertain. Keep the queued payload
and operation ID. Once the owner signs back into the same workspace,
retry that operation so Go can return an existing receipt.

A separate loopback run at `d766130d` split one HTTP request across the
ticket deadline. Before the fix, the service accepted the late write.
After the fix, the cursor stayed at zero until the owner retried. The
retry produced one task at revision 1. Revoking access during each of
the three reply types also withheld the private body. The service still
had one task and one change after the retries.

### Results on 23 December 2026

The generated client matched the Go schema at `436aef2`. The test suite
used the shared session module from `9c45031`, browser flow from `9ecb42f`
and paired Mac check from `9532d64`.

| Check           | Result                                                                                                                                                                                             |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local API       | Rejected a foreign origin, wrong workspace, signed-out ticket and expired ticket.                                                                                                                  |
| Browser         | Passed offline saves, account switches, membership loss, reload, expiry and a 360-pixel layout. Three account/workspace snapshots kept separate cursors and queues.                                |
| Mac and browser | The Mac reopened an unacknowledged edit, retried its original operation ID and produced one task in Bob's browser. HTTP 401, HTTP 403 and the simulated expiry deadline cleared the Mac workspace. |
| Persistence     | Three SQLite snapshots and three IndexedDB snapshots passed scope and ticket checks. All 11 prior Mac rollback checks and six legacy browser checks passed.                                        |

The paired test used fresh payloads on one Mac host. The default
`/connected` demo and the embedded Mac restore client still use the legacy
test transport. [Connected simulator builds](./connected-mobile.md#rehearse-the-todos-scenario-on-macos)
use the versioned Todos workspace client. The separate [Exact 3 Todos pilot](./exact/mobile-lab.md#hosted-recovery-totals)
passed its local identity checks on all four mobile targets. Before
v0.9 closes, repeat with the
approved sign-in provider, a non-production tenant and real credential
storage, including offline sign-out, renewal and server-side revocation.

### Recover a signed-in workspace

Use two trusted web bundles that both support the loopback workspace picker.
Follow the [browser build steps](#rehearse-a-web-rollback) with `9532d64` as
previous and `cea932e` as candidate. Keep the service and Mac inputs from
[the paired test](#exercise-disposable-identities-on-web-and-macos).
Run the two tests in sequence.

```sh
export TODO_ROLLBACK_PUBLIC="$evidence/previous/todos"
export TODO_CANDIDATE_PUBLIC="$evidence/candidate/todos"
pnpm nx run todos-e2e:test-workspace-rollback --skipNxCache
pnpm nx run todos-e2e:test-workspaces-mac --skipNxCache
```

Both tests passed on 23 December 2026 with the Go fixture at `436aef2`.

- **Chromium** loaded the previous client, candidate, previous client and
  candidate in one profile. It verified the controlling service worker and
  route module on each switch. The normalized bundle hashes began with
  `7235912bb05f` and `87c059033d23`. After offline reload, Alice's North
  queue stayed hidden from Bob and from Alice in South. The previous
  client retried the same operation after a dropped reply. Bob saw one
  task. Returning to the candidate sent no extra writes.
- **macOS** temporarily opened the same SQLite database with the original
  embedded demo after a server commit and lost reply. The demo displayed
  no private tasks. The three snapshot rows were unchanged byte for byte,
  the schema stayed at version 1 and SQLite integrity checks passed.
  Returning to the workspace module required a new login. The original
  operation ID produced one task in Bob's browser.

On 26 December 2026 the same signed-in checks passed using `8bd8bb1`
for the previous web client and `6d4b368` for the candidate. Chromium
loaded the expected route and service worker on each of the four visits.
The pending edit remained private, the retry reused its operation ID and
the last upgrade sent no new write. Both builds used the same installed
dependencies. Their normalized web digests started with `87c059033d23`
and `94bd0cae95a9` respectively. The Mac rehearsal used the existing
signed development host and the candidate's local workspace module.

These are application rollback checks with disposable credentials.
Replacing a signed host binary and restoring platform credentials still
need separate verification.

For a larger workspace, [check 1,000 tasks and repeat both browser rollbacks](./exact/measure-web-list.md).
The signed-in restore client must support the workspace picker.

### Measure offline catch-up

With the same Mac host, Go fixture and environment as above, stop any
manual preview on the host's loopback port. Run the following target.

```sh
pnpm nx run todos-e2e:measure-catch-up --skipNxCache
```

Alice queues 68 new tasks in Chromium. Bob queues another 33 in the Mac app.
The test reconnects Chromium first, then runs two manual Mac syncs and one
final browser pull. After the first Mac sync, one write must still be pending
because the worker handles 32 writes per pass. The test checks 101 distinct
operation IDs, identical task IDs on both clients, cursor 101 and empty queues.

All three runs on 23 December 2026 passed with fresh stores each time.

| Timed operation                            |  Run 1 |    Run 2 |    Run 3 |
| ------------------------------------------ | -----: | -------: | -------: |
| Reconnect Chromium and flush 68 writes     | 929 ms | 5,873 ms | 1,666 ms |
| Sync the Mac twice, including remote reads | 943 ms | 4,185 ms | 1,419 ms |
| Pull Bob's edits into Chromium             | 161 ms | 1,514 ms |   482 ms |

Times include local UI and test driver overhead. They exclude composing
the tasks. These loopback measurements vary with load and cannot establish
a service latency budget or predict mobile performance.

## What the reference checks establish

A Chromium check of the original TypeScript sync module with simulated HTTP
responses retained the queued edit through reload and retried the identical
payload after a dropped response. It also reproduced the stale edit. The
draft opened at revision 1, the client received revision 2, and the queued
write used base 2 with no conflict. This check isolated the client. The
Go service and native editor require the integration tests below.

## Acceptance evidence

| Test                   | Passing result                                                                                                                                                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared TypeScript      | Web and native agree on blank titles, the 200 Unicode scalar limit, emoji, completion, deletion, pending edits and remaining counts. Cover the different length units used by HTML and Go.                                                                                                  |
| Go service             | Run `pnpm nx run todo-api:test` in `27-vx-be` with Go 1.25, CGO and a C compiler. Concurrent retries and replay after restart produce one change. Reused IDs with altered data fail. A 101-row feed returns 100 rows then one.                                                              |
| Production PWA         | Adapt `apps/todo-e2e/src/app.test.ts`. Add offline, reload, restore connectivity, lose the first acknowledgement and retry. Verify one record and one creation event.                                                                                                                       |
| Cross-client           | Adapt `cross-client.test.ts` and `Tests/Smoke.swift`. Create on web, complete in a running Exact app, observe completion on web, delete there and verify removal after native restart. Require the native step in CI. The original browser test skips it when `TODO_SWIFT_SMOKE` is absent. |
| Conflict and isolation | Run the stale-editor cases above, interrupt a page commit and retry after restart. A user in another workspace cannot read, change or replay the first workspace's data. Sign-out clears scoped state and prevents queued writes leaking into the next session.                             |
| Apple continuity       | Open an unsaved editor, resize, rotate and change text size. On Duo cycle Closed → Partially Open → Open → Closed. Keep the same draft and reachable Save action. Save once and confirm the same resource advances once on the second client.                                               |

Record the client and API revisions, target, runtime, test data scope and
observed result. The Swift verification record covers its own Duo and browser
checks. Exact needs a separate run on each target.
