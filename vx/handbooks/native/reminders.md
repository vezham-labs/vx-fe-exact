# Shared reminders pilot

**Exact 2 reference.** For current setup, see [Reminders on Exact 3](./exact/defaults.md#source-and-storage).
Run `pnpm nx run reminders-native:test-live-mac` to check the current watcher.

The generated pilot lives in [apps/reminders-native](../../../apps/reminders-native/).
The app ID is `app.vezham.reminders`. The pilot uses local test data and the
private [Contract controls](../../../packages/vx/native/index.contract). Its
TypeScript module imports the rules from [@vx/reminders](../../../packages/vx/products/reminders/src/index.ts).

## Run the pilot

Use the existing Native Go Mac host. Install the frozen workspace lockfile
and point `EXACT` at the same pinned checkout as Native Go.

```sh
pnpm nx run reminders-native:exact2-check-native
pnpm nx run @vx/reminders:test
pnpm nx run reminders-native:exact2-test-preview-mac
pnpm nx run reminders-native:exact2-test-live-mac
pnpm nx run reminders-native:exact2-preview:macos
```

The test uses a temporary copy of the Mac host and checks its signature,
plan and module digests. The live worker stages only the local
`@vx/native` manifest and its single exported Contract file. The remote
source channel still carries only the app view, data adapter and product
rules. Restart the worker after upgrading the controls.

Quick entry creates a reminder in memory. Open its title to add notes,
a due date and optionally a time and daily repeat. Times follow the
viewer's local zone. An all-day reminder becomes overdue the following day.
Undated reminders stay out of the overdue count. The host refreshes the
clock every minute. Completing a daily reminder creates a single successor
on the next calendar day. A repeated completion of the same occurrence
cannot create another successor in this process. Test invalid dates,
cancellation, reopening, search by note, filtering and deleting.

## Live preview regression

The list must keep the same resource identity as time advances. Updating
the clock inside the list resource previously let a Contract refresh
preserve a visible note but drop its underlying reminder before Save.
The stable board now feeds a separate deadline calculation.

The live test pairs a single Mac process, opens a note, changes width
through 390, 619, 620, 880 and 390 points and edits a disposable copy of
the Contract. Saving the draft after that update must persist its text in
the list. The test searches by note, completes and deletes the reminder,
changes the shared TypeScript count and restores both source files. It
checks the original hashes and process identity. The four expected labels
are `0 left`, `1 open`, `7 open` and `0 left`. Seven is a temporary test
offset applied only in the disposable workspace.

For mobile verification, prepare the [paired simulator lab](./internal-preview.md)
with the matching runner. Enable `VX_LAB_TEXT_SIZE=1` on the mini to exercise
the iPad accessibility text size. From the development Mac, run one target
at a time.

```sh
VX_LAB_VERIFY=1 pnpm nx run reminders-native:exact2-preview:iphone
VX_LAB_VERIFY=1 pnpm nx run reminders-native:exact2-preview:ipad
VX_LAB_VERIFY=1 pnpm nx run reminders-native:exact2-preview:android
VX_LAB_VERIFY=1 pnpm nx run reminders-native:exact2-preview:duo
```

## Evidence and limits

On 16 December 2026, the Mac Contract suite passed 51 steps and 20
assertions. Sixteen product tests covered scope changes, queued edits,
date validation, leap days,
two offsets at the year boundary, overdue semantics, repeat retries,
stale edits and permission rules. The host suite passed 51 tests.
TypeScript checks and lint passed. The live preview grants no access
to personal reminders, storage, notifications or accounts.

Live verification also passed on Mac, iPhone 17 Pro and iPad Pro 11-inch
(M5). The mini used the existing Native Go simulator build from
[run 49374985877](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49374985877).
Both Apple targets ran iOS 26.3 and accepted four revisions with the same
source hashes as the Mac. The phone showed one pane at 402 points. The
iPad at 834 points switched from two panes to one at accessibility-large
and back after restoring the original text size. The draft and Save action
remained available. Both targets shut down after testing.

Android 16 also passed all four revisions on the mini using
`Medium_Phone_API_36.1` and the APK from
[run 49371831262](https://github.com/vezham-labs/vx-fe-exact/actions/runs/49371831262).
The emulator used a read-only session and one pane at 411.43 points.
The source hashes matched the Mac run. The editor saved the retained note
and the emulator shut down.

The dedicated [Vezham Native Go Duo](./internal-preview.md#dedicated-duo-on-a-shared-mini)
passed on iOS 27.3 with the same Apple build and the same four source
revisions. The first simulator initialization reported a migration
failure. A second boot succeeded. The editor retained the note and an
enabled Save action through closed (382 points), partially open (867),
open (867) and closed (382). The partially open reading was 133.78°
for a 130° request. After the Contract edit the saved note appeared
on the list. The dedicated Duo shut down and the other Duo stayed booted.

## Connected Mac pilot

Run this separately from the previews above. The [dedicated Mac app](../../../apps/reminders-native/connected/)
uses the same TypeScript list rules through [@vx/reminders/workspace](../../../packages/vx/products/reminders/src/workspace.ts).
The [shared test driver](../../../vx/tools/native/connected-mac.mjs) builds
`app.vezham.reminders.lab` with a separate crate and reuses the existing
Todos Cargo cache. It verifies the signature, opens an isolated SQLite
database and grants access to a single short-lived loopback origin.

Use the local `codex/feat-todos-workspaces` branch of `27-vx-be` at
`436aef2`. Start from the root of `vx-fe-exact` with the same pinned
Exact checkout as the other Mac checks, Node 24, Go 1.25 and CGO enabled.

```sh
scratch=$(mktemp -d)
(cd ../27-vx-be/apps/todo-api && go test -race ./... && go vet ./... && go build -o "$scratch/todo-api" .)
TODO_API_BIN="$scratch/todo-api" pnpm nx run reminders-native:exact2-test-sharing-mac --skip-nx-cache
```

The harness starts a local service with two disposable identities.
It creates one list per person and grants an editor access to the team
list. A local relay sends requests as Alice to the two test lists. It can
simulate an offline response and hide an acknowledgement after the server
commits. Bob acts through an independent HTTP client. The app never
receives the test tokens. The harness closes the service and deletes
its temporary files after the run.

The test app has the ID `app.vezham.reminders.lab`. Its module manifest
on 16 December 2026 listed only `app:/data/shared-reminders.db` and the
test relay on loopback. The bytecode digest matched the module manifest.
Treat the bundle as a local test artifact. The relay exists only during
the test.

The pilot uses a whole-list revision and allows one pending change per
account, workspace and list. A transport outage keeps the pending operation
in SQLite. A 409 displays both the unsent note and the current list.
While access remains valid, an explicit discard removes the conflicting draft. A 401 or 403
clears the active list's local snapshot, including any pending change,
at the next sync. This is a deliberate test policy. Decide how to
handle expired sessions and recover unsent changes before production.

### Verification on 16 December 2026

- Go race tests and vet passed. Eight simultaneous retries and a server
  restart produced one successor on leap day. Separate workspaces could
  use the same list ID. Access checks ran before replaying a receipt.
- The owner shared the personal list with an editor, changed access to
  viewer and stopped sharing. The other client confirmed each change.
- Opening item `1` from the shared list and from `/lists/team/1` selected
  the same reminder. A different list also had item `1`. An unknown
  list and a revoked list showed no item. A navigation request during
  editing left the pending note intact.
- An offline note survived relaunch. After the second client changed the
  item, the conflict and both versions survived another relaunch. The
  tester could discard the local version explicitly.
- A lost response followed by a cold retry created a single 29 February
  2028 reminder. Viewer controls prevented editing. Revocation stopped
  a queued change and the list stayed empty after a restart.

### Remaining work

The Native Go preview runs as an owner and clears its list on restart.
The connected Mac and [mobile checks](./connected-mobile.md#verification-on-17-december-2026)
use synthetic members and manual sync. They exercise in-app navigation.
OS link association, real sign-in, background sync, notifications and
release bundles still require separate checks. No Apple Reminders data is used.
The pilot does not establish production readiness for a portfolio rollout.
