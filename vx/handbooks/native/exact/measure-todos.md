# Measure connected Todos on Exact 3

Run this [local comparison](../../../../apps/todos-native/exact3/connected/measure.mjs)
on a quiet Apple silicon Mac. It exercises the Exact 3 Contract and
shared TypeScript in Chromium and AppKit against a disposable Go service.
The earlier [React and Mac test](../connected-todos.md#measure-offline-catch-up)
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

Keep virtualization for the pilot. Profile fast scrolling on an optimized
Mac build before setting a release threshold. Use a frame trace with
ordinary pointer input to assess smoothness.

## Reading the measurements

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

For AppKit, scroll p95 measures the [control socket](../../../tools/native/exact3-control.mjs)
command round trip. Editor p95 includes posting accumulated text and
observing that text in the host scene. Memory is the peak process RSS
from macOS `time -l`. These timings do not measure physical display latency.

Keep [release approval](../rollout.md#10-release-and-roll-back-the-first-cohort)
open. Establish platform budgets with the product owners and repeat on
optimized builds and supported mobile targets before approving a cohort.
