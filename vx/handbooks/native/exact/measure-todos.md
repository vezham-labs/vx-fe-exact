# Measure connected Todos on Exact 3

For the optimized app, follow [Measure the optimized Mac client](#measure-the-optimized-mac-client).
The first comparison below uses the development build.

## Measure the development clients

Run this [local comparison](../../../../apps/todos-native/exact3/connected/measure.mjs)
on a quiet Apple silicon Mac. It exercises the Exact 3 Contract and
shared TypeScript in Chromium and AppKit against a disposable Go service.
The earlier [React and Mac test](./connected-todos.md#measure-sync-and-long-lists)
used a different sync trigger and renderer. Measure the two workloads separately.

Follow [the connected client setup](./connected-todos.md#reproduce-locally)
for the pinned compiler, `CHROME` and `TODO_API_BIN`. Start with clean
checkouts. This target builds both clients from the same revision. It can
run without a React build, an old Mac app, a simulator or a hosted account.

```sh
pnpm nx run todos-native:test-exact3-migration --skipNxCache
pnpm nx run todos-native:measure-exact3-catch-up --skipNxCache
```

Read `apps/todos-native/target/exact3/connected-measure/performance.json`.
The uncached target starts three browser processes, three Mac processes
and three independent Go stores in sequence. It removes the previous
report at startup and writes a new one after all three samples pass. The
report includes the revisions, development app and web manifests, Go
executable digest and timing data. Keep it with the reviewed revision.
Rerun from a clean checkout if `dirty` is true.

## What one sample proves

1. Alice and Bob open North. The local broker returns HTTP 503. Alice
   adds 68 tasks in Chromium and Bob adds 33 on Mac. A manual sync on
   each host leaves every change pending and sends no write to Go.
2. Reconnect. Three Sync presses in Chromium write 32, 32 and 4 edits.
   Two on Mac write 32 and 1. The Mac must retain exactly the final
   pending edit at revision 100. Chromium pulls the other 33 changes.
3. [Compare the stores](../../../../apps/todos-native/exact3/connected/recovery.mjs).
   Check both snapshots, every actor-bound receipt, the ordered change
   log and saved server rows. Each client must reach revision 101 with
   an empty queue and no conflicts. Require another successful read from
   revision 101 on each host and compare again. Three negative tests
   cover substituted data, a receipt owned by the wrong account and
   duplicate submissions or changes.
4. Add 899 tasks through the signed-in loopback API. Each client fetches
   nine pages, starting at revisions 101 through 901 in increments of 100.
   Compare all 1,000 stored tasks and all 1,000 rendered titles.
5. [Exercise the list and editor](../../../../apps/todos-native/exact3/connected/interactions.mjs).
   Require forward movement on all 60 scroll steps, reach the end,
   return to the start and check 20 successive input updates.

## Before virtualization on 28 December 2026

All three runs passed on Apple silicon with Darwin 27.2.0,
Node v24.20.0 and Chromium 159.0.8154.113. The frontend was
`a2173bb` with a clean checkout. The Exact revision was `c4ad19469dad`.
Each run used the same app, browser assets and Go executable. The local
report SHA-256 was `836214e1a69725c7cbea401ddec51f5aad7f2614472438f1298c510df185a5ae`.

| Measurement                              | Run 1 | Run 2 | Run 3 |
| ---------------------------------------- | ----: | ----: | ----: |
| Chromium process to picker, ms           | 14754 |  1210 |  2512 |
| Chromium navigation to picker, ms        |   121 |   101 |   169 |
| Mac process to picker, ms                |  1792 |   593 |   754 |
| Chromium sync, 68 writes, ms             |   575 |   892 |   591 |
| Mac sync, 33 writes and remote reads, ms |   867 |  1510 |  1217 |
| Chromium final pull, ms                  |    48 |    71 |    51 |
| Chromium nine-page pull, ms              |   306 |   265 |   202 |
| Mac nine-page pull, ms                   |  3073 |  4594 |  7066 |
| Chromium scroll frames, p95 ms           |  16.8 |  16.8 |  16.8 |
| Mac scroll commands, p95 ms              |   2.4 |   4.2 |   4.7 |
| Chromium editor to second frame, p95 ms  |  25.7 |  23.7 |    27 |
| Mac editor round trip, p95 ms            |   8.1 |    15 |  15.4 |
| Chromium largest sampled RSS sum, MiB    | 609.6 | 664.4 | 654.7 |
| Mac peak RSS, MiB                        | 293.0 | 265.7 | 250.4 |

## With virtualized rows on 28 December 2026

A separate diagnostic sample with the original list spent about 25 ms
in the local proxy and Go during a 2,581 ms Mac pull. The Mac mounted
3,010 views. About 2.35 seconds elapsed between the last database write
and the completed check. This helped locate the delay without changing
the store or skipping page commits.

The [updated view](../../../../apps/todos-native/exact3/connected/app.contract)
mounts the task rows near the viewport. Conflict reviews remain in a
bounded scroll area. Mac supports the row delete action and both clients
retain a visible Delete button. The tests exercise that button.
A physical swipe remains unverified.

After the timed run, the [coverage check](../../../../apps/todos-native/exact3/connected/visit.mjs)
walks overlapping viewports and checks every expected task ID and title.
Each client completes and deletes the last task and verifies the two
unsent operations in its own store. The synthetic changes are discarded
with that sample.

All three runs passed on Apple silicon with Darwin 27.2.0,
Node v24.20.0 and Chromium 159.0.8154.113. The frontend was
`0a4317e` with a clean checkout. The Exact revision was `c4ad19469dad`.
Each run used the same app, browser assets and Go executable. The local
report SHA-256 was `a7eed38cec13af867fb29da48d0e6603729d62b12cc3fd60cc49d46422b4522d`.

| Measurement                              | Run 1 | Run 2 | Run 3 |
| ---------------------------------------- | ----: | ----: | ----: |
| Chromium process to picker, ms           | 10844 |   965 |   856 |
| Chromium navigation to picker, ms        |    93 |    98 |    89 |
| Mac process to picker, ms                |  1966 |   283 |   282 |
| Chromium sync, 68 writes, ms             |   584 |   532 |   507 |
| Mac sync, 33 writes and remote reads, ms |   490 |   466 |   479 |
| Chromium final pull, ms                  |    40 |    48 |    51 |
| Chromium nine-page pull, ms              |   159 |   117 |   119 |
| Mac nine-page pull, ms                   |   326 |   319 |   326 |
| Chromium scroll frames, p95 ms           |  16.8 |  16.8 |  16.8 |
| Mac scroll commands, p95 ms              |  24.6 |  24.9 |  24.7 |
| Chromium editor to second frame, p95 ms  |  28.4 |  27.2 |    28 |
| Mac editor round trip, p95 ms            |   1.2 |   1.2 |   1.7 |
| Chromium largest sampled RSS sum, MiB    | 627.6 | 711.5 | 706.9 |
| Mac peak RSS, MiB                        | 101.0 |  97.5 | 102.9 |
| Chromium maximum mounted titles          |    12 |    12 |    12 |
| Mac maximum mounted titles               |    25 |    25 |    25 |
| Mac views after editor test              |    87 |    87 |    87 |

## Interpreting the change

Across three samples per revision the median nine-page pull went from
4,594 to 326 ms on Mac and from 265 to 119 ms in Chromium. Median peak
Mac RSS dropped from 265.7 to 101.0 MiB. The Mac had 87 views after
editing. The largest windows contained 25 Mac titles and 12 web titles.
All six samples checked the full set of 1,000 titles.

The Mac traded lower memory use and faster list loading for more work
on each scroll. The median of its three p95 command times rose from
4.2 to 24.7 ms. In Chromium the scroll frame interval stayed at 16.8 ms,
editor p95 rose from 25.7 to 28.0 ms and the largest sampled RSS sum
rose from 654.7 to 706.9 MiB, comparing medians. These short runs are
sensitive to machine load. Keep the first process launch in each set
visible, including the slow Chromium starts.

A separate Mac diagnostic opened the two verified development bundles
with identical synthetic SQLite data. Each launch used a fresh database,
1,000 single-line tasks and a local Bob session in North. It sent 60
scroll commands at each distance, reset to the top between distances and
verified the offsets. It ran the builds in the order original, updated,
updated, original, original, updated. The table shows the median of three
p95 command times for each build.

| Vertical distance per command | Original | Virtualized |
| ----------------------------- | -------: | ----------: |
| 36 points                     |   2.2 ms |      6.3 ms |
| 216 points                    |   2.2 ms |     10.1 ms |
| 880 points                    |   2.2 ms |     24.8 ms |

Keep virtualization for the pilot. Use a display trace with ordinary
pointer input to assess smoothness. The optimized script below measures
the time the host takes to dispatch each command.

## Reading the development measurements

The process measurements end at the signed-out account picker. Chromium
starts with a fresh context and AppKit with a temporary home. The OS can
reuse cached files. The navigation measurement begins after Chromium
starts. The sync intervals include the UI driver and local proxy. They
exclude the time spent entering edits and creating the 899 extra tasks.

For the browser, scroll p95 measures animation frame intervals. Editor p95
runs from the input event to the second animation frame. Memory is the
largest of three summed resident memory samples across this Chromium
instance after login, after loading the list and after editing. It can
include shared pages more than once and miss short peaks.

For AppKit, scroll p95 measures the [control socket](../../../tools/native-kit/exact3-control.mjs)
command round trip. Editor p95 includes posting accumulated text and
observing that text in the host scene. Memory is the peak process RSS
from macOS `time -l`. These timings do not measure physical display latency.

Keep [release approval](../rollout.md#10-release-and-roll-back-the-first-cohort)
open. Establish platform budgets with the product owners and repeat on
supported mobile targets before approving a cohort.

## Measure the optimized Mac client

Use the [pinned Mac tools](./mac-release.md#rehearse-locally), Chrome and
the disposable [Go fixture](./connected-todos.md#reproduce-locally).
Start from a clean frontend and Exact 3 checkout. Pick a fresh path for
each report. The runner refuses to overwrite an earlier report.
Allow several GiB of free space for the Rust and Swift build directories.

```sh
pnpm nx run todos-native:test-exact3-migration --skipNxCache
reports=$(mktemp -d)
VX_MAC_REPORT="$reports/performance.json" pnpm nx run todos-native:measure-exact3-release --skipNxCache
```

The [release target](../../../tools/release/exact3-mac.mjs) compiles the
Mac app with optimizations enabled, checks the bundle and symbols and runs
a temporary ad hoc copy. It checks the original unsigned files again on
exit. The [measurement driver](../../../../apps/todos-native/exact3/connected/measure-release.mjs)
uses a fresh Go database, Chromium process, browser context and native
SQLite file for each of three runs. It needs no previous client or
credentials. The earlier [development measurements](#what-one-sample-proves)
use the same offline queue, receipt and paging checks.

### Reading the optimized measurements

- Alice queues 68 browser edits and Bob queues 33 Mac edits. Go receives
  exactly one change per operation. Each host reads again at revision 101,
  then fetches nine more pages to reach revision 1,000.
- Each run times 11 background Mac processes. The first reports the
  launch time to Exact's first frame with an empty store. Each subsequent
  launch signs Bob in again. The extra read at cursor zero proves access.
  It does not replace a pull from the saved cursor.
- Mac sync intervals include process startup and shutdown, the access
  check, a 150 ms wait after each Sync press and UI checks. Each of the
  two write batches uses its own launch. The timer includes reading
  SQLite between them and stops before comparing both final stores.
  Browser sync runs in one process. Compare each host with its own
  past results using the same runner.
- Each Mac scroll probe sends 60 absolute offsets in steps of 36, 216
  or 880 points. The final windows must contain known tasks, advance
  at each distance and reach the last tenth of the list. Chromium visits
  all 1,000 titles. A separate Mac launch scrolls to the final task,
  marks it complete and deletes it. SQLite must hold both unsent edits
  for that ID in order. At this checkpoint Go must still show 1,000
  mutations. The [final task check](#retry-the-last-task-on-a-full-list)
  then delivers the pending edits.
- The Mac reports the p95 for timed actions within a script. That includes
  the sign-in press and the 60 scroll commands or 20 editor replacements.
  It excludes waits. The editor must show the final 20 characters.
  Chromium records frame intervals. Mac dispatch time does not establish
  when pixels appeared. The development socket timings include work
  outside that interval.
- The Mac RSS figure is the largest high-water mark of those 11 processes.
  Chromium sums resident memory at three points and may count shared pages
  more than once. These runs use fresh processes with OS caches available.
  Repeat with controlled cold starts and display traces before setting
  limits for the product.

### Retry the last task on a full list

Use the [verified archives and compatibility report](./mac-release.md#recovery-with-go-04cbfb0)
to repeat the check without compiling a new Mac app. Set the archive
paths, report hashes, previous and current Go executables and restore
app as in the [Mac compatibility check](./mac-release.md#test-the-archived-client-against-a-newer-go-service).
Set `VX_MAC_API_REPORT` to the absolute path of the compatibility report
and `REVIEWED_SHA256` to its separately recorded digest. Use a new output
path for each measurement. The comparison requires the previous Go binary
when checking the archived report. Only the new Go service runs.

```sh
export VX_MAC_API_REPORT_SHA256="${REVIEWED_SHA256:?Set the trusted compatibility report digest}"
reports="$(mktemp -d)"
VX_MAC_ARCHIVE="$VX_TODOS_MAC_ARCHIVE" \
VX_MAC_ARCHIVE_SHA256="$VX_TODOS_MAC_ARCHIVE_SHA256" \
VX_MAC_REPORT="$reports/todos.json" \
  pnpm nx run todos-native:measure-exact3-current-api --skipNxCache
```

The [recovery check](../../../../apps/todos-native/exact3/connected/recovery.mjs)
opens Go's SQLite store read-only and compares the client records with
the stored changes and Bob's receipts.

1. Go accepts Bob's completion for task 1,000. The test service returns
   503 in place of the reply. Both edits must remain in Bob's Mac queue.
   Alice syncs in Chromium and sees the completed task at cursor 1,001.
2. The Mac app restarts, retries the same operation ID and sends the
   deletion. Both clients must reach cursor 1,002 with empty queues and
   999 tasks left. The stored deletion retains the task ID and version 3.
3. The Mac app restarts and syncs again. The test requires three write
   attempts for the two edits. Go must contain 1,002 changes and 1,002
   receipts, with no extra writes or changes to unrelated tasks.

These extra launches leave the original timing and peak memory sample
unchanged. Historical reports predate the new `replay` checks.

### Optimized results on 28 December 2026

On one Apple silicon Mac, `todos-native:measure-exact3-release` passed
at `6dfc7a9` with Exact `c4ad19469dad`, Node `v24.20.0` and
Chromium `159.0.8154.113`. All three samples recovered 101 offline
edits with matching receipts and reached the same 1,000 tasks. The
880-point script reached the final task each time. The last column
is the median of the three values in that row, including rows where
each run reports its own p95.

| Measurement                                 |   Run 1 |  Run 2 |  Run 3 | Median |
| ------------------------------------------- | ------: | -----: | -----: | -----: |
| Chromium process to picker, ms              |    2176 |    797 |    798 |    798 |
| Chromium navigation to picker, ms           |   128.8 |   91.1 |     73 |   91.1 |
| Mac launch to first frame, ms               | 1227.94 | 188.56 | 185.56 | 188.56 |
| Chromium replay of 68 writes, ms            |     588 |    568 |    557 |    568 |
| Mac replay of 33 writes in two launches, ms |    1485 |   1480 |   1463 |   1480 |
| Chromium final pull, ms                     |      45 |     50 |     51 |     50 |
| Chromium nine-page pull, ms                 |     133 |    135 |    137 |    135 |
| Mac nine-page pull with launch, ms          |     856 |    852 |    860 |    856 |
| Mac scroll script p95 at 36 pt, ms          |    0.48 |    0.5 |   0.49 |   0.49 |
| Mac scroll script p95 at 216 pt, ms         |    0.58 |    0.6 |   0.59 |   0.59 |
| Mac scroll script p95 at 880 pt, ms         |    0.88 |   0.89 |   0.99 |   0.89 |
| Mac input script p95, ms                    |    0.03 |   0.02 |   0.02 |   0.02 |
| Chromium scroll frame p95, ms               |    16.8 |   16.8 |   16.8 |   16.8 |
| Chromium input to second frame p95, ms      |    26.7 |   27.7 |   26.4 |   26.7 |
| Mac process high-water mark, MiB            |   82.39 |  82.34 |  82.38 |  82.38 |
| Chromium largest sampled RSS sum, MiB       |  695.83 | 791.17 | 791.92 | 791.17 |

The disk guard stopped two earlier builds. The second produced a linked
app and symbols. Its output passed a separate local inspection and three
timing runs. It had no completed Nx report. A temporary monitor on the
final run removed only intermediate Rust libraries and metadata from
that run's private directory after Cargo produced its archive. This
space-saving step is specific to the workstation.

All eight staged inputs, five unsigned Mac files, the symbol UUID and
the Go executable matched between the inspected output and the completed
run. The [external symbol archives](./mac-release.md#review-the-evidence)
had different ZIP hashes. The five web files had identical paths,
sizes and content hashes.
The inspected run wrote them with mode `0644` and the final run used
`0600` under a private file creation mask. This comparison covers web
content only.

Both retained app copies passed the [rollback suite](./mac-release.md#rehearse-a-todos-release-rollback)
in a separate test with 163 steps across 29 launches. The suite used
a cached previous Mac client to read the restored schema. The Exact 2
compiler stayed on hold. For independent release verification, use the
[two-runner comparison](./mac-release.md#independent-builds).

The local reports are in `apps/todos-native/target/exact3/reports/`
under the full frontend commit. The Nx target writes the performance
report. A separate local invocation of the recovery driver tested a
copy of the same app and recorded the performance report’s SHA-256.
For future runs, the standard rollback target builds its own copy.

| Evidence                            | Value                                                              |
| ----------------------------------- | ------------------------------------------------------------------ |
| Frontend                            | `6dfc7a9d5a46e010fc6122f93446ef3483090ca5`                         |
| Nx build ID                         | `ca118cc7-af92-4127-a73b-8aba946f54d4`                             |
| Build digest                        | `4a4f55a923cd995d3a42328b94fd951beefa89f47b9cbe21ee7dee92914dceea` |
| arm64 UUID                          | `42139392-3E8C-3F0C-8C12-D33E557FC1BE`                             |
| `performance.json` SHA-256          | `f16c4a789d0613fef401ac0629012a48e2b1c5aaa9025ce774678a6b8966e0c6` |
| `nx-measured-recovery.json` SHA-256 | `a2ad7da5c452fe2f81685fec68fac2935d3528bc82e81b37d9422126143e8cf5` |

### After enabling snapshot checks

On 28 December 2026 the measurement driver ran against a copy of the
[optimized rollback build](./mac-release.md#todos-queue-integrity) at
`106f0d33`. All three runs recovered 101 edits, matched every receipt
and reached 1,000 tasks. All five browser assets matched the web tests
by path, length and SHA-256. The Mac payload stayed unchanged.

| Measurement                                 | Run 1 | Run 2 | Run 3 | Median |
| ------------------------------------------- | ----: | ----: | ----: | -----: |
| Chromium replay of 68 writes, ms            |   608 |   585 |   593 |    593 |
| Mac replay of 33 writes in two launches, ms |  1513 |  1519 |  1507 |   1513 |
| Chromium nine-page pull, ms                 |   152 |   154 |   152 |    152 |
| Mac nine-page pull with launch, ms          |   956 |   960 |   952 |    956 |
| Mac 880-point script p95, ms                |  0.89 |  0.92 |  0.89 |   0.89 |
| Chromium scroll frame p95, ms               |  16.8 |  16.8 |  16.8 |   16.8 |
| Mac peak RSS, MiB                           | 83.09 | 83.12 | 83.09 |  83.09 |

The median nine-page pull increased from 135 to 152 ms in Chromium and
from 856 to 956 ms on Mac compared with `6dfc7a9` above. The new client
validates snapshots on read and before commit. Both runs used the same
toolchain, browser and Go binary on one Mac. These measurements include
the driver and local service. They cannot isolate the validation cost.

The local `measured-rollback.json` report has SHA-256
`ef89577b42f352c3d8ec3b124db8ba85106114f863907fd4038f04686bd3fdb7`.
Its `rollbackFile` field must match the SHA-256 of `rollback.json`
from the same full revision. The two reports cover one binary.
