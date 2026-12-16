# Shared reminders pilot

The first generated product lives in [apps/reminders-native](../../../apps/reminders-native/).
The app ID is `app.vezham.reminders`. The pilot uses local test data and the
private [Contract controls](../../../packages/vx/native/index.contract). Its
TypeScript module imports the rules from [@vx/reminders](../../../packages/vx/products/reminders/src/index.ts).

## Run the pilot

Use the existing Native Go Mac host. Install the frozen workspace lockfile
and point `EXACT` at the same pinned checkout as Native Go.

```sh
pnpm nx run reminders-native:check-native
pnpm nx run @vx/reminders:test
pnpm nx run reminders-native:test-preview-mac
pnpm nx run reminders-native:test-live-mac
pnpm nx run reminders-native:preview:macos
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
VX_LAB_VERIFY=1 pnpm nx run reminders-native:preview:iphone
VX_LAB_VERIFY=1 pnpm nx run reminders-native:preview:ipad
VX_LAB_VERIFY=1 pnpm nx run reminders-native:preview:android
VX_LAB_VERIFY=1 pnpm nx run reminders-native:preview:duo
```

## Evidence and limits

On 16 December 2026, the Mac Contract suite passed 51 steps and 20
assertions. Eleven product tests covered date validation, leap days,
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

A preview runs as an owner. Viewer and removal behavior currently have
unit coverage only. Restarting the preview clears its list. Connected
workspace sharing, persisted edits, server-side recurrence, deep links,
notification delivery and a standalone release build need separate
evidence before rollout. The [connected Todos proof](./connected-todos.md)
does not establish those results for this product.
