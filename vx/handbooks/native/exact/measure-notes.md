# Measure Notes on Exact 3

Use these local checks to investigate a regression before setting release
budgets. The [Notes pilot](./notes.md) stores one notebook per device. Use
[connected Todos](./measure-todos.md) for offline sync and queue catch-up.

## Repeat the measurements

Use the [pinned tools](./migration.md#run-the-local-pilot), Node 24 and
Chrome. Start from a clean frontend checkout on Apple silicon with the
matching Exact 3 checkout. Run one target at a time. The optimized build
needs Xcode and free space for the compiler and debug symbols. The
[Mac runner](../../../tools/release/exact3-mac.mjs) removes its own
intermediates before measurement. Neither target needs a previous app,
a test account, a signing identity or an installed simulator.

```sh
pnpm nx run notes-native:test-exact3-measure --skipNxCache
pnpm nx run notes-native:measure-exact3-web --skipNxCache
reports=$(mktemp -d)
cp apps/notes-native/target/exact3/web/performance.json "$reports/web.json"
VX_MAC_REPORT="$reports/performance.json" pnpm nx run notes-native:measure-exact3-release --skipNxCache
```

The browser target replaces its previous measurement. Preserve the
report from a successful run before starting another. The Mac target
writes only to a new absolute path when `VX_MAC_REPORT` is set. Check
the frontend and Exact revisions in both reports, reject a dirty web
sample and keep the full JSON reports outside Git. Mac measurements
are in `performance`. The [rollback run](./mac-release.md#rehearse-a-notes-release-rollback)
is a separate check.

### Reuse an existing Mac archive

After selecting the [verified Mac archives](./mac-release.md#test-the-archived-client-against-a-newer-go-service)
and the matching `NOTES_MAC_APP` restore client, run the following
commands from the clean frontend root. Use a new private report
directory. The archive target checks its original inputs and unsigned
payload before and after running a temporary copy. The web target
replaces the generated report, so keep previous results separately.

```sh
umask 077
reports="$(mktemp -d)"
VX_MAC_ARCHIVE="$VX_NOTES_MAC_ARCHIVE" \
VX_MAC_ARCHIVE_SHA256="$VX_NOTES_MAC_ARCHIVE_SHA256" \
VX_MAC_REPORT="$reports/notes.json" \
  pnpm nx run notes-native:measure-exact3-archive --skipNxCache &&
pnpm nx run notes-native:measure-exact3-web --skipNxCache &&
cp apps/notes-native/target/exact3/web/performance.json "$reports/notes-web.json"
```

See the [December 31 results](../rollout.md#full-list-recovery-on-31-december-2026)
for this run with the archived Notes app.

## Workload and correctness

The [fixture](../../../../apps/notes-e2e/tools/fixture.mjs) also feeds
the React Notes benchmark. Each host first opens 100 notes to warm up,
then opens three fresh stores with 1,000 notes each. Results below
exclude the warm-up. Each run must reach the oldest note after scrolling,
show only a window of rows, append 20 characters to the newest note,
save, reopen and match every note in the expected order. Only note 1,000
and the notebook revision advance to 1,001 in the full-size samples.

The [Chromium driver](../../../../apps/notes-native/exact3/measure-web.mjs)
uses a fresh browser context with a 1366 × 850 viewport, blocks service
workers and limits requests to the disposable loopback origin. Readiness
runs from navigation to the second animation frame after the list has
an enabled editor button and the ready marker. Scrolling samples 60
frame intervals. Each key must produce the expected text before the next
one. Input timing ends on the second animation frame after that input
event. The browser goes offline to save and comes back online before
reload. Four RSS readings sum the browser and its child processes.
Shared pages can be counted more than once and brief peaks can be missed.

The [Mac driver](../../../../apps/notes-native/exact3/measure-mac.mjs)
runs a verified temporary ad hoc copy of the unsigned optimized app.
Each sample uses four background processes and one disposable SQLite
store. The first launch reports Exact's first frame and an external time
from process invocation through the list-ready checks, probe and exit.
The second sends 60 scroll commands and verifies the oldest note.
The third dispatches Edit, 20 cumulative text replacements and Save.
The last reopens the saved note. SQLite must stay at schema 0 through
scrolling and upgrade to schema 1 only on save. The driver checks database
integrity, the generated revision and the full notebook after both save
and restart.

Mac dispatch timings cover the host's handling of scripted actions.
They do not measure frame delivery or physical keyboard latency.
Peak RSS uses the largest of four process high-water marks from
`/usr/bin/time -l`. Compare each metric within its own host and build
type. The browser and Mac use different timing and memory boundaries.

## Local measurements on 28 December 2026

One Apple silicon Mac ran `0dc8543` with Exact `c4ad194`,
Chrome `159.0.8154.113` and Node `v24.20.0`. Values are individual
runs and the median of the three values in each row. Each p95 comes
from one run.

| Metric                                          | Run 1 | Run 2 | Run 3 | Median |
| ----------------------------------------------- | ----: | ----: | ----: | -----: |
| Web ready (ms)                                  |  84.9 |  81.5 |  90.5 |   84.9 |
| Web scroll frame p95 (ms)                       |  16.8 |  16.8 |  16.8 |   16.8 |
| Web input to second frame p95 (ms)              |  28.5 |  27.9 |  28.2 |   28.2 |
| Browser process tree, highest sampled RSS (MiB) | 781.6 | 783.2 | 785.2 |  783.2 |
| Mac first frame (ms)                            | 199.5 | 201.5 | 218.4 |  201.5 |
| Mac ready probe including exit (ms)             | 302.3 | 301.1 | 319.7 |  302.3 |
| Mac scroll dispatch p95 (ms)                    | 0.288 | 0.654 | 0.268 |  0.288 |
| Mac editor action dispatch p95 (ms)             | 0.013 | 0.012 | 0.012 |  0.012 |
| Mac process peak RSS (MiB)                      | 107.7 | 107.7 | 107.7 |  107.7 |

The first 100-note warm-up took 1,284.7 ms to reach the Mac first frame
and 105.6 ms to reach web readiness. The 1,000-note launches used fresh
stores and processes on Mac and fresh contexts on web, with system caches
already warm. Do not use the medians above as cold-start estimates.
At the top and bottom respectively, Chromium mounted seven and eight rows.
The Mac probes reported eight and six note titles.

The Mac sample's eight staged input files, five unsigned app files and
executable UUID matched the [earlier recovery build](./mac-release.md#two-clean-notes-builds).
This comparison covers one machine. A change to the frontend commit
also changes the build digest. Performance observations sit outside that
digest. Use the separate report hashes to check the saved files.

| Evidence             | SHA-256                                                            |
| -------------------- | ------------------------------------------------------------------ |
| Web payload manifest | `73e3ac0f9b1af9401ca847f0f967af24f87db510bb1f7884e17b0443803d254f` |
| Web JSON             | `d8221ec7fbde7d6c16070d0eb63a169fa488076177480b79ef9483aa43639ab9` |
| Mac build digest     | `dc8513db20566463d2ad8729b583b6ad55b9834f9efeaab706157de7db209476` |
| Mac JSON             | `265bdc9307d0e802950063100c8af2a43015f89541223a1af6eda768d426e7b4` |

Before rollout, agree on thresholds with the product owner, profile
Mac input through presentation, repeat cold starts under controlled
conditions and measure the supported mobile hosts independently.
