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

## Evidence and limits

On 16 December 2026, the Mac Contract suite passed 51 steps and 20
assertions. Eleven product tests covered date validation, leap days,
two offsets at the year boundary, overdue semantics, repeat retries,
stale edits and permission rules. The host suite passed 49 tests.
TypeScript checks and lint passed. The live preview grants no access
to personal reminders, storage, notifications or accounts.

A preview runs as an owner. Viewer and removal behavior currently have
unit coverage only. Restarting the preview clears its list. Connected
workspace sharing, persisted edits, server-side recurrence, deep links,
notification delivery and a standalone release build need separate
evidence before rollout. The [connected Todos proof](./connected-todos.md)
does not establish those results for this product.
